import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { demoScenarios } from '@/data/demoScenarios';
import { parseTranscript, englishSummary, editDraft, type DraftPatch } from '@/lib/parser';
import { canLock, auditTerms } from '@/lib/rulesEngine';
import { canonicalPayload, sha256 } from '@/lib/cryptoHash';
import { confirmationChime, localeFor, refereeAudio, speak, stopAudio } from '@/lib/audioEngine';
import { isMicCheck } from '@/lib/rulesEngine';
import { microphoneMessage, type Recognition, type SpeechWindow } from '@/lib/microphone';
import { nativeAuditPrompt, englishAuditPrompt } from '@/lib/bilingual';
import { toast } from 'sonner';
import type { DealTerms, DemoScenario, Language, PaymentStatus, SavedDeal, Trade } from '@/types/deal';
const savedSchema = z.array(z.object({
 id: z.string(), transcript: z.string(), timestamp: z.string(), hash: z.string(), payload: z.string(), language: z.enum(['tenglish', 'hinglish']),
 terms: z.object({
  homeownerName: z.string(), contractorName: z.string(), ownerPhone: z.string().optional(), trade: z.enum(['Painting', 'Plumbing', 'Electrical', 'Civil Work']),
  scope: z.string(), totalAmount: z.number().finite().positive(), materialOwner: z.enum(['Homeowner', 'Contractor', 'Split']).nullable(), deadline: z.string(),
  milestones: z.array(z.object({ id: z.string(), label: z.string(), amount: z.number().finite().positive(), status: z.enum(['Pending', 'Paid', 'Completed']) })).min(1),
 }),
}));
interface ZabaanState {
 language: Language; setLanguage: (value: Language) => void; trade: Trade; setTrade: (value: Trade) => void;
 terms: DealTerms | null; transcript: string; english: string; demo: DemoScenario | null; saved: SavedDeal[]; locked: SavedDeal | null;
 recording: boolean; speechAvailable: boolean; fallback: boolean; setFallback: (value: boolean) => void; error: string; busy: boolean;
  embedded: boolean; micBlocked: boolean; liveTranscript: string;
 playDemo: (demo: DemoScenario, preview?: boolean) => void; demoPlaying: boolean; applyFix: () => void; processText: (text: string) => void; startRecording: () => void; stopRecording: () => void;
 lockDeal: () => Promise<void>; newDeal: () => void; reopen: (deal: SavedDeal) => void; advanceMilestone: (id: string) => void;
 setMilestoneStatus: (id: string, status: PaymentStatus) => boolean;
 deleteDeal: (id: string) => boolean;
 updateDraft: (patch: DraftPatch) => void;
}
const ZabaanContext = createContext<ZabaanState | null>(null);
const storageKey = 'zabaan-deals-v1';
export function ZabaanProvider({ children }: { children: ReactNode }) {
 const [language, setLanguage] = useState<Language>('tenglish'); const [trade, setTrade] = useState<Trade>('Painting');
 const [terms, setTerms] = useState<DealTerms | null>(null); const [transcript, setTranscript] = useState(''); const [english, setEnglish] = useState('');
 const [demo, setDemo] = useState<DemoScenario | null>(null); const [saved, setSaved] = useState<SavedDeal[]>([]); const [locked, setLocked] = useState<SavedDeal | null>(null);
 const [recording, setRecording] = useState(false); const [speechAvailable, setSpeechAvailable] = useState(false); const [fallback, setFallback] = useState(false); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [embedded, setEmbedded] = useState(false); const [micBlocked, setMicBlocked] = useState(false); const [liveTranscript, setLiveTranscript] = useState('');
 const recognition = useRef<Recognition | null>(null); const latestSpeech = useRef(''); const lockInFlight = useRef(false);
 const commitText = useRef<(text: string) => void>(() => {});
 const draftRef = useRef<DealTerms | null>(null);
 const demoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
 const [demoPlaying, setDemoPlaying] = useState(false);
 function cancelDemoPreview() { if (demoTimer.current !== null) clearTimeout(demoTimer.current); demoTimer.current = null; setDemoPlaying(false); }
 function setDraft(next: DealTerms | null) { draftRef.current = next; setTerms(next); }
 const finishRecording = useRef<(() => void) | null>(null);
  function abortRecording() { finishRecording.current = null; if (recognition.current) { recognition.current.onend = null; recognition.current.onerror = null; recognition.current.onresult = null; recognition.current.abort(); recognition.current = null; } setRecording(false); setLiveTranscript(''); }
 useEffect(() => {
  const browser = window as SpeechWindow; setSpeechAvailable(Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition));
   setEmbedded(window.self !== window.top);
  try { const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); const parsed = savedSchema.safeParse(data); if (parsed.success) setSaved(parsed.data); else setError('Saved deals could not be read. Existing storage has not been overwritten.'); } catch { setError('Your saved deals could not be read on this browser.'); }
   return () => { if (demoTimer.current !== null) clearTimeout(demoTimer.current); if (recognition.current) { recognition.current.onend = null; recognition.current.abort(); } stopAudio(); };
 }, []);
 function persist(next: SavedDeal[]): boolean {
  try { localStorage.setItem(storageKey, JSON.stringify(next)); setSaved(next); return true; } catch { setError('Device storage is full or unavailable. This deal has not been saved.'); return false; }
 }
 function auditPrompt(next: DealTerms, scenario?: DemoScenario) {
   if (canLock(next) || isMicCheck(next)) return;
    void refereeAudio(scenario?.id, scenario ? (language === 'tenglish' ? scenario.teSpeechText : scenario.hiSpeechText) : nativeAuditPrompt(next, language), englishAuditPrompt(next), language);
 }
 function processText(text: string) {
  if (!text.trim()) return;
   cancelDemoPreview();
   const draft = draftRef.current;
   const previous = draft && !isMicCheck(draft) ? draft : undefined;
   const next = parseTranscript(text, trade, previous);
   setDraft(next); setTranscript(current => previous ? `${current}\n${text}` : text); setEnglish(englishSummary(next)); setFallback(false); setError(''); setDemo(null); auditPrompt(next);
 }
 function updateDraft(patch: DraftPatch) {
  if (!draftRef.current || locked || busy) return;
  const next = editDraft(draftRef.current, patch);
  setDraft(next); setEnglish(englishSummary(next)); setDemo(null); setError('');
 }
 commitText.current = processText;
 function playDemo(scenario: DemoScenario, preview = false) {
   cancelDemoPreview(); abortRecording(); stopAudio(); setLocked(null); setLanguage(scenario.language); setTrade(scenario.trade); setDemo(scenario);
  setTranscript(scenario.spoken); setEnglish(scenario.english); setError('');
  const audit = () => {
   demoTimer.current = null; setDemoPlaying(false);
   const next = parseTranscript(scenario.spoken, scenario.trade); setDraft(next);
   const audioId = demoScenarios.some(demo => demo.id === scenario.id) ? scenario.id : undefined;
   void refereeAudio(audioId, scenario.language === 'tenglish' ? scenario.teSpeechText : scenario.hiSpeechText, englishAuditPrompt(next), scenario.language);
  };
  if (preview) { setDraft(null); setDemoPlaying(true); demoTimer.current = setTimeout(audit, 1000); }
  else audit();
 }
 function applyFix() {
  if (!demo || !terms) return;
  const next = parseTranscript(demo.fix, trade, draftRef.current ?? terms); setDraft(next); setTranscript(previous => `${previous}\n${demo.fix}`); setEnglish(demo.fixEnglish);
   void speak(language === 'tenglish' ? demo.teFixText : demo.hiFixText, localeFor(language), demo.fixEnglish); auditPrompt(next);
 }
 function stopRecording() {
  try { recognition.current?.stop(); } catch { /* Some browsers already stopped after their last result. */ }
  finally { finishRecording.current?.(); }
 }
 function startRecording() {
  cancelDemoPreview();
  if (recording) { stopRecording(); return; }
   stopAudio(); setError(''); setLiveTranscript('');
  const browser = window as SpeechWindow; const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
   if (!Constructor) { setMicBlocked(true); setError('Live voice is unavailable in this browser. Please use Custom Text or Preset Demos below.'); return; }
   abortRecording();
  let instance: Recognition;
  try { instance = new Constructor(); } catch { setMicBlocked(true); setError(microphoneMessage('unavailable')); return; }
  recognition.current = instance; latestSpeech.current = '';
  instance.lang = localeFor(language); instance.continuous = true; instance.interimResults = true;
  const chunks: string[] = [];
  instance.onresult = event => {
    if (recognition.current !== instance) return;
    chunks.length = event.results.length;
    for (let i = event.resultIndex ?? 0; i < event.results.length; i++) chunks[i] = event.results[i]?.[0]?.transcript.trim() ?? '';
    const text = chunks.filter(Boolean).join(' ');
    if (text) latestSpeech.current = text;
    setLiveTranscript(text || latestSpeech.current);
  };
  let failed = false; let committed = false;
  const finish = () => {
   if (committed || recognition.current !== instance) return;
   committed = true; finishRecording.current = null;
   instance.onresult = null; instance.onend = null; instance.onerror = null;
   setRecording(false); setLiveTranscript(''); recognition.current = null;
   if (!failed && latestSpeech.current.trim()) commitText.current(latestSpeech.current);
  };
  finishRecording.current = finish;
   instance.onerror = event => { failed = true; finish(); if (event.error !== 'aborted') { const message = microphoneMessage(event.error); setError(message); setMicBlocked(event.error === 'not-allowed' || event.error === 'service-not-allowed' || embedded); toast.error(message); } };
   instance.onend = finish;
   try { instance.start(); setRecording(true); setMicBlocked(false); } catch { failed = true; finish(); const message = microphoneMessage('not-allowed'); setMicBlocked(true); setError(message); toast.error(message); }
 }
 async function lockDeal() {
  if (!terms || !canLock(terms) || lockInFlight.current) return;
  lockInFlight.current = true; setBusy(true); setError(''); stopAudio(); void confirmationChime();
  try {
   const timestamp = new Date().toISOString(); const payload = canonicalPayload(terms, transcript, timestamp); const hash = await sha256(payload);
   const deal: SavedDeal = { id: hash.slice(0, 16), terms, transcript, timestamp, hash, payload, language };
   if (persist([deal, ...saved])) setLocked(deal);
  } catch { setError('Verification is unavailable. Please open Zabaan in a secure HTTPS browser.'); } finally { setBusy(false); lockInFlight.current = false; }
 }
  function newDeal() { cancelDemoPreview(); abortRecording(); stopAudio(); setLocked(null); setDraft(null); setDemo(null); setTranscript(''); setEnglish(''); setError(''); }
 function reopen(deal: SavedDeal) { newDeal(); setLocked(deal); setLanguage(deal.language); setTrade(deal.terms.trade); }
 function advanceMilestone(id: string) {
  if (!locked) return;
  const next: SavedDeal = { ...locked, terms: { ...locked.terms, milestones: locked.terms.milestones.map(m => m.id !== id ? m : { ...m, status: m.status === 'Pending' ? 'Paid' : m.status === 'Paid' ? 'Completed' : 'Pending' }) } };
  if (persist(saved.map(deal => deal.id === next.id ? next : deal))) setLocked(next);
 }
 // Payment status is outside the hashed payload, so updating it never alters the proof.
 function setMilestoneStatus(id: string, status: PaymentStatus): boolean {
  if (!locked) return false;
  const next: SavedDeal = { ...locked, terms: { ...locked.terms, milestones: locked.terms.milestones.map(m => m.id === id ? { ...m, status } : m) } };
  if (!persist(saved.map(deal => deal.id === next.id ? next : deal))) return false;
  setLocked(next); return true;
 }
 function deleteDeal(id: string): boolean {
  if (!persist(saved.filter(deal => deal.id !== id))) return false;
  if (locked?.id === id) newDeal();
  return true;
 }
  return <ZabaanContext.Provider value={{ language, setLanguage, trade, setTrade, terms, transcript, english, demo, saved, locked, recording, speechAvailable, fallback, setFallback, error, busy, embedded, micBlocked, liveTranscript, playDemo, demoPlaying, applyFix, processText, startRecording, stopRecording, lockDeal, newDeal, reopen, advanceMilestone, setMilestoneStatus, deleteDeal, updateDraft }}>{children}</ZabaanContext.Provider>;
}
export function useZabaan() { const context = useContext(ZabaanContext); if (!context) throw new Error('ZabaanProvider is required'); return context; }
export { demoScenarios };
