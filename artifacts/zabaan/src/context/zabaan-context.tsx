import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { localIntent, snapshot, type EngineProof } from '@/lib/engineProof';
import { z } from 'zod';
import { demoScenarios } from '@/data/demoScenarios';
import { parseTranscript, englishSummary, editDraft, detectVoiceLockCommand, type DraftPatch } from '@/lib/parser';
import { canLock, isMicCheck } from '@/lib/rulesEngine';
import { canonicalPayload, sha256 } from '@/lib/cryptoHash';
import type { ReceiptTier } from '@/lib/sponsorMatcher';
import {
  confirmationChime,
  localeFor,
  primeAudioElement,
  refereeAudio,
  setCloudTtsAvailable,
  speak,
  stopAudio,
} from '@/lib/audioEngine';
import { microphoneMessage, type Recognition, type SpeechWindow } from '@/lib/microphone';
import {
  extractDealWithCloud,
  fetchVoiceConfig,
  MAX_RECORDING_MS,
  MIN_AUDIO_BYTES,
  NO_SPEECH_MESSAGE,
  pickRecorderMimeType,
  transcribeRecording,
  type ExtractionEngine,
  type VoiceProviderName,
} from '@/lib/voiceClient';
import {
  applyExtractedDeal,
  dealTermsToPreviousPayload,
  languageFromDetectedCode,
} from '@/lib/neuroSymbolic';
import { nativeAuditPrompt, englishAuditPrompt } from '@/lib/bilingual';
import { toast } from 'sonner';
import { rupees, type DealTerms, type DemoScenario, type Language, type PaymentStatus, type SavedDeal, type Trade } from '@/types/deal';

export type VoiceStatus = 'idle' | 'listening' | 'transcribing' | 'auditing';
const EMPTY_DEAL_MESSAGE = "Didn't catch the deal. Speak the job and amount clearly.";

const savedSchema = z.array(
  z.object({
    id: z.string(),
    tradeInferred: z.boolean().optional(),
    transcript: z.string(),
    timestamp: z.string(),
    hash: z.string(),
    payload: z.string(),
    language: z.enum(['tenglish', 'hinglish']),
    terms: z.object({
      homeownerName: z.string(),
      contractorName: z.string(),
      ownerPhone: z.string().optional(),
      trade: z.enum([
        'Painting',
        'Plumbing',
        'Electrical',
        'Carpentry',
        'AC Repair',
        'Civil Work',
        'Auto / Cab',
        'Domestic Help',
        'Tailoring',
        'Catering',
        'Delivery',
        'Other',
      ]),
      scope: z.string(),
      totalAmount: z.number().finite().positive(),
      materialOwner: z.enum(['Homeowner', 'Contractor', 'Split']).nullable(),
      materialsNotApplicable: z.boolean().optional(),
      detectedLanguage: z.string().optional(),
      deadline: z.string(),
      resolvedDeadline: z.string().optional(),
      resolvedDeadlineIso: z.string().optional(),
      milestones: z
        .array(
          z.object({
            id: z.string(),
            label: z.string(),
            amount: z.number().finite().positive(),
            status: z.enum(['Pending', 'Paid', 'Completed']),
          }),
        )
        .min(1),
    }),
  }),
);

interface ZabaanState {
  tier: ReceiptTier;
  setTier: (tier: ReceiptTier) => void;
  language: Language;
  setLanguage: (value: Language) => void;
  trade: Trade;
  setTrade: (value: Trade) => void;
  terms: DealTerms | null;
  transcript: string;
  english: string;
  demo: DemoScenario | null;
  saved: SavedDeal[];
  locked: SavedDeal | null;
  recording: boolean;
  voiceStatus: VoiceStatus;
  voiceProvider: VoiceProviderName;
  extractionEngine: ExtractionEngine | null;
  proof: EngineProof | null;
  offline: boolean;
  setOffline: (value: boolean) => void;
  cloudSttAvailable: boolean;
  speechAvailable: boolean;
  fallback: boolean;
  setFallback: (value: boolean) => void;
  error: string;
  busy: boolean;
  embedded: boolean;
  micBlocked: boolean;
  liveTranscript: string;
  playDemo: (demo: DemoScenario, preview?: boolean) => void;
  demoPlaying: boolean;
  applyFix: () => void;
  processText: (text: string) => void;
  startRecording: () => void;
  stopRecording: () => void;
  lockDeal: () => Promise<void>;
  newDeal: () => void;
  reopen: (deal: SavedDeal) => void;
  advanceMilestone: (id: string) => void;
  setMilestoneStatus: (id: string, status: PaymentStatus) => boolean;
  deleteDeal: (id: string) => boolean;
  updateDraft: (patch: DraftPatch) => void;
}

const ZabaanContext = createContext<ZabaanState | null>(null);
const storageKey = 'zabaan-deals-v1';

function stopStreamTracks(stream: MediaStream | null) {
  if (!stream) return;
  stream.getTracks().forEach(track => {
    try {
      track.stop();
    } catch {
      // Ignore already-stopped track errors
    }
  });
}

export function ZabaanProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>('tenglish');
  const [tier, setTier] = useState<ReceiptTier>('Free');
  // Stage 0 can infer a trade from free text or inherit a UI default. Neither is explicit.
  const selectedTrade = useRef<Trade | null>(null);
  const explicitTrade = useRef<Trade | null>(null);
  const [trade, setTrade] = useState<Trade>('Painting');
  const [terms, setTerms] = useState<DealTerms | null>(null);
  const [transcript, setTranscript] = useState('');
  const [english, setEnglish] = useState('');
  const [demo, setDemo] = useState<DemoScenario | null>(null);
  const [saved, setSaved] = useState<SavedDeal[]>([]);
  const [locked, setLocked] = useState<SavedDeal | null>(null);
  const [recording, setRecording] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [voiceProvider, setVoiceProvider] = useState<VoiceProviderName>('webspeech');
  const [proof, setProof] = useState<EngineProof | null>(null);
  const [offline, setOffline] = useState(false);
  const [cloudTts, setCloudTts] = useState(false);
  const configReason = useRef('config_pending');
  useEffect(() => {
    setCloudTtsAvailable(!offline && cloudTts);
    return () => setCloudTtsAvailable(false);
  }, [offline, cloudTts]);
  const [cloudSttAvailable, setCloudSttAvailable] = useState(false);
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [embedded, setEmbedded] = useState(false);
  const [micBlocked, setMicBlocked] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');

  const recognition = useRef<Recognition | null>(null);
  const latestSpeech = useRef('');
  const lockInFlight = useRef(false);
  const extractionInFlightRef = useRef(false);
  const commitText = useRef<(text: string, overrideLanguage?: Language) => void>(() => {});
  const draftRef = useRef<DealTerms | null>(null);
  const transcriptRef = useRef('');
  const savedRef = useRef<SavedDeal[]>([]);
  const demoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [demoPlaying, setDemoPlaying] = useState(false);
  const finishRecording = useRef<(() => void) | null>(null);

  const cloudSttRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordAutoStopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudSessionIdRef = useRef(0);
  const uploadAbortRef = useRef<AbortController | null>(null);

  function cancelDemoPreview() {
    if (demoTimer.current !== null) clearTimeout(demoTimer.current);
    demoTimer.current = null;
    setDemoPlaying(false);
  }

  function setDraft(next: DealTerms | null) {
    draftRef.current = next;
    setTerms(next);
  }

  function clearAutoStopTimer() {
    if (recordAutoStopTimer.current !== null) {
      clearTimeout(recordAutoStopTimer.current);
      recordAutoStopTimer.current = null;
    }
  }

  function abortCloudRecording() {
    cloudSessionIdRef.current += 1;
    clearAutoStopTimer();
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;

    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore recorder stop errors during abort
        }
      }
    }

    stopStreamTracks(mediaStreamRef.current);
    mediaStreamRef.current = null;
  }

  function abortRecording() {
    finishRecording.current = null;
    abortCloudRecording();
    if (recognition.current) {
      recognition.current.onend = null;
      recognition.current.onerror = null;
      recognition.current.onresult = null;
      recognition.current.abort();
      recognition.current = null;
    }
    setRecording(false);
    setVoiceStatus('idle');
    setLiveTranscript('');
  }

  useEffect(() => {
    const browser = window as SpeechWindow;
    const hasWebSpeech = Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition);
    setSpeechAvailable(hasWebSpeech);
    setEmbedded(window.self !== window.top);

    try {
      const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      const parsed = savedSchema.safeParse(data);
      if (parsed.success) {
        savedRef.current = parsed.data;
        setSaved(parsed.data);
      }
      else setError('Saved deals could not be read. Existing storage has not been overwritten.');
    } catch {
      setError('Your saved deals could not be read on this browser.');
    }

    let cancelled = false;
    void fetchVoiceConfig().then(config => {
      if (cancelled) return;
      cloudSttRef.current = config.cloudSttAvailable;
      setCloudSttAvailable(config.cloudSttAvailable);
      setVoiceProvider(config.provider);
      setCloudTts(config.cloudTtsAvailable);
      configReason.current = config.fallbackReason ?? 'cloud_disabled';
      if (
        config.cloudSttAvailable &&
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof MediaRecorder !== 'undefined'
      ) {
        setSpeechAvailable(true);
      }
    });

    return () => {
      cancelled = true;
      if (demoTimer.current !== null) clearTimeout(demoTimer.current);
      abortCloudRecording();
      if (recognition.current) {
        recognition.current.onend = null;
        recognition.current.abort();
      }
      stopAudio();
    };
  }, []);

  function persist(next: SavedDeal[]): boolean {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      savedRef.current = next;
      setSaved(next);
      return true;
    } catch {
      setError('Device storage is full or unavailable. This deal has not been saved.');
      return false;
    }
  }

  function voiceLockConfirmation(termsToLock: DealTerms, activeLanguage: Language, detectedLanguage?: string) {
    const englishText = `Deal locked. Total ${rupees(termsToLock.totalAmount)} agreement is sealed.`;
    if (detectedLanguage === 'en-IN') {
      return { text: englishText, locale: 'en-IN', fallback: englishText };
    }
    if (activeLanguage === 'tenglish') {
      return {
        text: `మాట ఖరారు అయింది. మొత్తం ${rupees(termsToLock.totalAmount)} డీల్ లాక్ చేయబడింది.`,
        locale: 'te-IN',
        fallback: englishText,
      };
    }
    return {
      text: `ज़बान पक्की हो गई है। कुल ${rupees(termsToLock.totalAmount)} का सौदा लॉक हो गया है।`,
      locale: 'hi-IN',
      fallback: englishText,
    };
  }

  async function performLockDeal(
    termsToLock: DealTerms,
    transcriptToLock: string,
    activeLanguage: Language,
    options?: { speakConfirmation?: boolean; detectedLanguage?: string },
  ) {
    if (!canLock(termsToLock) || lockInFlight.current) return;
    lockInFlight.current = true;
    setBusy(true);
    setError('');
    stopAudio();
    if (!offline && !options?.speakConfirmation) {
      void confirmationChime();
    }
    try {
      const timestamp = new Date().toISOString();
      const payload = canonicalPayload(termsToLock, transcriptToLock, timestamp);
      const hash = await sha256(payload);
      const deal: SavedDeal = {
        id: hash.slice(0, 16),
        ...(explicitTrade.current !== termsToLock.trade ? { tradeInferred: true } : {}),
        terms: termsToLock,
        transcript: transcriptToLock,
        timestamp,
        hash,
        payload,
        language: activeLanguage,
      };
      if (persist([deal, ...savedRef.current])) {
        setLocked(deal);
        if (options?.speakConfirmation) {
          const prompt = voiceLockConfirmation(termsToLock, activeLanguage, options.detectedLanguage);
          if (!offline) void speak(prompt.text, prompt.locale, prompt.fallback);
        }
      }
    } catch {
      setError('Verification is unavailable. Please open Zabaan in a secure HTTPS browser.');
    } finally {
      setBusy(false);
      lockInFlight.current = false;
    }
  }

  function auditPrompt(next: DealTerms, scenario?: DemoScenario, overrideLanguage?: Language) {
    if (offline || canLock(next) || isMicCheck(next)) return;
    const activeLanguage = overrideLanguage ?? language;
    void refereeAudio(
      scenario?.id,
      scenario
        ? activeLanguage === 'tenglish'
          ? scenario.teSpeechText
          : scenario.hiSpeechText
        : nativeAuditPrompt(next, activeLanguage),
      englishAuditPrompt(next),
      activeLanguage,
      next.detectedLanguage,
    );
  }

  function applyParsedTerms(
    text: string,
    next: DealTerms,
    previous: DealTerms | undefined,
    detectedLanguage?: Language,
    voiceLockRequested = false,
  ) {
    if (detectedLanguage) setLanguage(detectedLanguage);
    setDraft(next);
    const mergedTranscript = previous ? `${transcriptRef.current}\n${text}` : text;
    transcriptRef.current = mergedTranscript;
    setTranscript(mergedTranscript);
    setEnglish(englishSummary(next));
    setFallback(false);
    setError('');
    setDemo(null);
    if (voiceLockRequested && canLock(next)) {
      const activeLanguage = detectedLanguage ?? language;
      void performLockDeal(next, mergedTranscript, activeLanguage, {
        speakConfirmation: true,
        detectedLanguage: next.detectedLanguage,
      });
      return;
    }
    auditPrompt(next, undefined, detectedLanguage);
  }

  function processTextStage0(text: string, reason: string, start: number, overrideLanguage?: Language) {
    if (!text.trim()) return;
    cancelDemoPreview();
    const detectedLanguage =
      overrideLanguage ??
      (/\p{Script=Devanagari}/u.test(text)
        ? 'hinglish'
        : /\p{Script=Telugu}/u.test(text)
          ? 'tenglish'
          : undefined);
    const draft = draftRef.current;
    const previous = draft && !isMicCheck(draft) ? draft : undefined;
    const next = parseTranscript(text, trade, previous);
    if (!previous) explicitTrade.current = selectedTrade.current;
    const voiceLockRequested = detectVoiceLockCommand(text);
    setProof(snapshot(start, 'stage0-fallback', reason, localIntent(next, previous, voiceLockRequested), next));
    applyParsedTerms(text, next, previous, detectedLanguage, voiceLockRequested);
  }

  async function processWithNeuroSymbolic(
    text: string,
    languageCodeHint?: string,
    overrideLanguage?: Language,
    signal?: AbortSignal,
  ) {
    const trimmed = text.trim();
    if (!trimmed || extractionInFlightRef.current) return;
    const start = performance.now();
    extractionInFlightRef.current = true;
    cancelDemoPreview();

    try {
      const draft = draftRef.current;
      const previous = draft && !isMicCheck(draft) ? draft : undefined;
      const existingDeal = previous ? dealTermsToPreviousPayload(previous, language) : undefined;

      const extraction = await extractDealWithCloud(
        {
          transcript: trimmed,
          language_code: languageCodeHint,
          existingDeal,
          previousDeal: existingDeal,
        },
        signal,
      );

      if (signal?.aborted) return;

      if (!extraction.fallback) {
        const record = (terms?: DealTerms) => setProof(snapshot(start, extraction.extractionEngine, null, extraction.deal.utteranceIntent, terms));

        if (!previous && extraction.deal.utteranceIntent === 'mic_check') {
          const micTerms: DealTerms = {
            homeownerName: 'Homeowner',
            contractorName: 'Local Contractor',
            trade,
            scope: trimmed,
            totalAmount: 0,
            materialOwner: null,
            deadline: '',
            milestones: [],
          };
          record(micTerms);
          setDraft(micTerms);
          transcriptRef.current = trimmed;
          setTranscript(trimmed);
          setEnglish(englishSummary(micTerms));
          setFallback(false);
          setError('');
          setDemo(null);
          return;
        }

        if (
          !previous &&
          (extraction.deal.utteranceIntent === 'non_deal_noise' ||
            ((extraction.deal.total === null || extraction.deal.total <= 0) &&
              !extraction.deal.workScope.trim()))
        ) {
          record();
          setError(EMPTY_DEAL_MESSAGE);
          toast.error(EMPTY_DEAL_MESSAGE);
          return;
        }

        const detectedLanguage =
          languageFromDetectedCode(extraction.deal.detectedLanguage) ??
          overrideLanguage ??
          (/\p{Script=Devanagari}/u.test(trimmed)
            ? 'hinglish'
            : /\p{Script=Telugu}/u.test(trimmed)
              ? 'tenglish'
              : undefined);
        const next = applyExtractedDeal(extraction.deal, trade, previous);
        const voiceLockRequested =
          extraction.deal.voiceLockRequested === true ||
          extraction.deal.utteranceIntent === 'lock_command' ||
          detectVoiceLockCommand(trimmed);
        if (extraction.deal.trade !== 'other') explicitTrade.current = next.trade;
        else if (!previous) explicitTrade.current = selectedTrade.current;
        record(next);
        applyParsedTerms(trimmed, next, previous, detectedLanguage, voiceLockRequested);
        return;
      }

      processTextStage0(trimmed, extraction.fallbackReason, start, overrideLanguage);
    } finally {
      extractionInFlightRef.current = false;
    }
  }

  function processText(text: string, overrideLanguage?: Language) {
    if (!text.trim()) return;
    if (!offline && cloudSttRef.current) {
      setFallback(false);
      setVoiceStatus('auditing');
      const hint =
        overrideLanguage === 'hinglish' || /\p{Script=Devanagari}/u.test(text)
          ? 'hi-IN'
          : overrideLanguage === 'tenglish' || /\p{Script=Telugu}/u.test(text)
            ? 'te-IN'
            : undefined;
      void processWithNeuroSymbolic(text, hint, overrideLanguage).finally(() => {
        setVoiceStatus('idle');
      });
      return;
    }
    processTextStage0(text, offline ? 'manual_offline' : configReason.current, performance.now(), overrideLanguage);
  }

  function updateDraft(patch: DraftPatch) {
    if (!draftRef.current || locked || busy) return;
    const next = editDraft(draftRef.current, patch);
    setDraft(next);
    setEnglish(englishSummary(next));
    setDemo(null);
    setError('');
  }

  commitText.current = processText;

  function playDemo(scenario: DemoScenario, preview = false) {
    cancelDemoPreview();
    abortRecording();
    stopAudio();
    setLocked(null);
    setLanguage(scenario.language);
    setTrade(scenario.trade);
    explicitTrade.current = scenario.trade;
    setDemo(scenario);
    transcriptRef.current = scenario.spoken;
    setTranscript(scenario.spoken);
    setEnglish(scenario.english);
    setError('');
    const audit = () => {
      demoTimer.current = null;
      setDemoPlaying(false);
      const start = performance.now();
      const next = parseTranscript(scenario.spoken, scenario.trade);
      setProof(snapshot(start, 'stage0-fallback', offline ? 'manual_offline' : 'preset_demo', localIntent(next, undefined, false), next));
      setDraft(next);
      if (offline) return;
      const audioId = demoScenarios.some(demoItem => demoItem.id === scenario.id) ? scenario.id : undefined;
      void refereeAudio(
        audioId,
        scenario.language === 'tenglish' ? scenario.teSpeechText : scenario.hiSpeechText,
        englishAuditPrompt(next),
        scenario.language,
      );
    };
    if (preview) {
      setDraft(null);
      setDemoPlaying(true);
      demoTimer.current = setTimeout(audit, 1000);
    } else {
      audit();
    }
  }

  function applyFix() {
    if (!demo || !terms) return;
    const start = performance.now();
    const next = parseTranscript(demo.fix, trade, draftRef.current ?? terms);
    setProof(snapshot(start, 'stage0-fallback', offline ? 'manual_offline' : 'preset_demo', localIntent(next, terms, false), next));
    setDraft(next);
    const mergedFixTranscript = `${transcriptRef.current}\n${demo.fix}`;
    transcriptRef.current = mergedFixTranscript;
    setTranscript(mergedFixTranscript);
    setEnglish(demo.fixEnglish);
    if (!offline) void speak(language === 'tenglish' ? demo.teFixText : demo.hiFixText, localeFor(language), demo.fixEnglish);
    auditPrompt(next);
  }

  function stopRecording() {
    clearAutoStopTimer();
    if (mediaRecorderRef.current) {
      const recorder = mediaRecorderRef.current;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          stopStreamTracks(mediaStreamRef.current);
          mediaStreamRef.current = null;
          mediaRecorderRef.current = null;
          setRecording(false);
          setVoiceStatus('idle');
        }
      }
      return;
    }
    try {
      recognition.current?.stop();
    } catch {
      /* Some browsers already stopped after their last result. */
    } finally {
      finishRecording.current?.();
    }
  }

  async function startCloudRecording() {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicBlocked(true);
      const message = 'Live voice is unavailable in this browser. Please use Custom Text or Preset Demos below.';
      setError(message);
      setVoiceStatus('idle');
      return;
    }

    abortRecording();
    const sessionId = ++cloudSessionIdRef.current;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      if (sessionId !== cloudSessionIdRef.current) return;
      const errName = err instanceof Error ? err.name : '';
      const errorKey =
        errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError'
          ? 'not-allowed'
          : 'unavailable';
      const message = microphoneMessage(errorKey);
      setMicBlocked(true);
      setError(message);
      setRecording(false);
      setVoiceStatus('idle');
      toast.error(message);
      return;
    }

    if (sessionId !== cloudSessionIdRef.current) {
      stopStreamTracks(stream);
      return;
    }

    mediaStreamRef.current = stream;
    const chosenMime = pickRecorderMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        stopStreamTracks(stream);
        mediaStreamRef.current = null;
        const message = microphoneMessage('unavailable');
        setMicBlocked(true);
        setError(message);
        setRecording(false);
        setVoiceStatus('idle');
        toast.error(message);
        return;
      }
    }

    mediaRecorderRef.current = recorder;
    const chunks: Blob[] = [];

    recorder.ondataavailable = event => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onerror = () => {
      if (sessionId !== cloudSessionIdRef.current) return;
      clearAutoStopTimer();
      stopStreamTracks(stream);
      mediaStreamRef.current = null;
      mediaRecorderRef.current = null;
      setRecording(false);
      setVoiceStatus('idle');
      const message = microphoneMessage('unavailable');
      setError(message);
      toast.error(message);
    };

    recorder.onstop = () => {
      clearAutoStopTimer();
      stopStreamTracks(stream);
      if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
      if (mediaRecorderRef.current === recorder) mediaRecorderRef.current = null;

      if (sessionId !== cloudSessionIdRef.current) {
        return;
      }

      setRecording(false);

      const finalMime = recorder.mimeType || chosenMime || 'audio/webm';
      const finalBlob = new Blob(chunks, { type: finalMime });

      if (finalBlob.size < MIN_AUDIO_BYTES) {
        setVoiceStatus('idle');
        setError(NO_SPEECH_MESSAGE);
        toast.error(NO_SPEECH_MESSAGE);
        return;
      }

      setVoiceStatus('transcribing');
      const controller = new AbortController();
      uploadAbortRef.current = controller;

      void transcribeRecording(finalBlob, controller.signal)
        .then(async result => {
          if (sessionId !== cloudSessionIdRef.current) return;
          if (!result.transcript.trim()) {
            uploadAbortRef.current = null;
            setVoiceStatus('idle');
            setError(EMPTY_DEAL_MESSAGE);
            toast.error(EMPTY_DEAL_MESSAGE);
            return;
          }
          setVoiceStatus('auditing');
          const detectedLanguage: Language | undefined =
            result.language_code === 'hi-IN'
              ? 'hinglish'
              : result.language_code === 'te-IN'
                ? 'tenglish'
                : undefined;
          await processWithNeuroSymbolic(
            result.transcript,
            result.language_code,
            detectedLanguage,
            controller.signal,
          );
          if (sessionId !== cloudSessionIdRef.current) return;
          uploadAbortRef.current = null;
          setVoiceStatus('idle');
        })
        .catch(err => {
          if (sessionId !== cloudSessionIdRef.current) return;
          uploadAbortRef.current = null;
          setVoiceStatus('idle');
          if (err instanceof Error && err.name === 'AbortError') return;
          const message =
            err instanceof Error && err.message
              ? err.message
              : 'Voice transcription failed. Please try again or use Custom Text.';
          setError(message);
          toast.error(message);
        });
    };

    try {
      recorder.start();
      setRecording(true);
      setVoiceStatus('listening');
      setMicBlocked(false);
      recordAutoStopTimer.current = setTimeout(() => {
        if (sessionId === cloudSessionIdRef.current && mediaRecorderRef.current === recorder && recorder.state !== 'inactive') {
          stopRecording();
        }
      }, MAX_RECORDING_MS);
    } catch {
      stopStreamTracks(stream);
      mediaStreamRef.current = null;
      mediaRecorderRef.current = null;
      const message = microphoneMessage('not-allowed');
      setMicBlocked(true);
      setError(message);
      setRecording(false);
      setVoiceStatus('idle');
      toast.error(message);
    }
  }

  function startRecording() {
    cancelDemoPreview();
    if (voiceStatus === 'transcribing' || voiceStatus === 'auditing') return;
    if (recording) {
      stopRecording();
      return;
    }

    stopAudio();
    primeAudioElement();
    setError('');
    setLiveTranscript('');

    if (!offline && cloudSttRef.current) {
      void startCloudRecording();
      return;
    }

    const browser = window as SpeechWindow;
    const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Constructor) {
      if (offline) { setFallback(true); return; }
      setMicBlocked(true);
      setError('Live voice is unavailable in this browser. Please use Custom Text or Preset Demos below.');
      return;
    }
    abortRecording();
    let instance: Recognition;
    try {
      instance = new Constructor();
    } catch {
      setMicBlocked(true);
      setError(microphoneMessage('unavailable'));
      return;
    }
    if (offline) {
      if (!('processLocally' in instance)) {
        setFallback(true);
        return;
      }
      instance.processLocally = true;
    }
    recognition.current = instance;
    latestSpeech.current = '';
    instance.lang = localeFor(language);
    instance.continuous = true;
    instance.interimResults = true;
    const chunks: string[] = [];
    instance.onresult = event => {
      if (recognition.current !== instance) return;
      chunks.length = event.results.length;
      for (let i = event.resultIndex ?? 0; i < event.results.length; i++) {
        chunks[i] = event.results[i]?.[0]?.transcript.trim() ?? '';
      }
      const text = chunks.filter(Boolean).join(' ');
      if (text) latestSpeech.current = text;
      setLiveTranscript(text || latestSpeech.current);
    };
    let failed = false;
    let committed = false;
    const finish = () => {
      if (committed || recognition.current !== instance) return;
      committed = true;
      finishRecording.current = null;
      instance.onresult = null;
      instance.onend = null;
      instance.onerror = null;
      setRecording(false);
      setVoiceStatus('idle');
      setLiveTranscript('');
      recognition.current = null;
      if (!failed && latestSpeech.current.trim()) commitText.current(latestSpeech.current);
    };
    finishRecording.current = finish;
    instance.onerror = event => {
      failed = true;
      finish();
      if (event.error !== 'aborted') {
        const message = microphoneMessage(event.error);
        setError(message);
        setMicBlocked(event.error === 'not-allowed' || event.error === 'service-not-allowed' || embedded);
        toast.error(message);
      }
    };
    instance.onend = finish;
    try {
      instance.start();
      setRecording(true);
      setVoiceStatus('listening');
      setMicBlocked(false);
    } catch {
      failed = true;
      finish();
      const message = microphoneMessage('not-allowed');
      setMicBlocked(true);
      setError(message);
      toast.error(message);
    }
  }

  async function lockDeal() {
    if (!terms) return;
    await performLockDeal(terms, transcript, language);
  }

  function newDeal() {
    selectedTrade.current = null;
    explicitTrade.current = null;
    cancelDemoPreview();
    abortRecording();
    stopAudio();
    setLocked(null);
    setDraft(null);
    setDemo(null);
    transcriptRef.current = '';
    setTranscript('');
    setEnglish('');
    setError('');
  }

  function reopen(deal: SavedDeal) {
    newDeal();
    setLocked(deal);
    setLanguage(deal.language);
    setTrade(deal.terms.trade);
  }

  function advanceMilestone(id: string) {
    if (!locked) return;
    const next: SavedDeal = {
      ...locked,
      terms: {
        ...locked.terms,
        milestones: locked.terms.milestones.map(m =>
          m.id !== id
            ? m
            : { ...m, status: m.status === 'Pending' ? 'Paid' : m.status === 'Paid' ? 'Completed' : 'Pending' },
        ),
      },
    };
    if (persist(saved.map(deal => (deal.id === next.id ? next : deal)))) setLocked(next);
  }

  // Payment status is outside the hashed payload, so updating it never alters the proof.
  function setMilestoneStatus(id: string, status: PaymentStatus): boolean {
    if (!locked) return false;
    const next: SavedDeal = {
      ...locked,
      terms: {
        ...locked.terms,
        milestones: locked.terms.milestones.map(m => (m.id === id ? { ...m, status } : m)),
      },
    };
    if (!persist(saved.map(deal => (deal.id === next.id ? next : deal)))) return false;
    setLocked(next);
    return true;
  }

  function deleteDeal(id: string): boolean {
    if (!persist(saved.filter(deal => deal.id !== id))) return false;
    if (locked?.id === id) newDeal();
    return true;
  }

  return (
    <ZabaanContext.Provider
      value={{
        language,
        setLanguage,
        trade,
        tier, setTier,
        setTrade: value => { selectedTrade.current = value; setTrade(value); },
        terms,
        transcript,
        english,
        demo,
        saved,
        locked,
        recording,
        voiceStatus,
        voiceProvider,
        extractionEngine: proof?.extractionEngine ?? null,
        proof, offline, setOffline,
        cloudSttAvailable: !offline && cloudSttAvailable,
        speechAvailable,
        fallback,
        setFallback,
        error,
        busy,
        embedded,
        micBlocked,
        liveTranscript,
        playDemo,
        demoPlaying,
        applyFix,
        processText,
        startRecording,
        stopRecording,
        lockDeal,
        newDeal,
        reopen,
        advanceMilestone,
        setMilestoneStatus,
        deleteDeal,
        updateDraft,
      }}
    >
      {children}
    </ZabaanContext.Provider>
  );
}

export function useZabaan() {
  const context = useContext(ZabaanContext);
  if (!context) throw new Error('ZabaanProvider is required');
  return context;
}

export { demoScenarios };
