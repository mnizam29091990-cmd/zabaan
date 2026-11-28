import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { demoScenarios } from '@/data/demoScenarios';
import { parseTranscript, englishSummary } from '@/lib/parser';
import { canLock, auditTerms } from '@/lib/rulesEngine';
import { canonicalPayload, sha256 } from '@/lib/cryptoHash';
import { confirmationChime, localeFor, refereeAudio, speak, stopAudio } from '@/lib/audioEngine';
import { isMicCheck } from '@/lib/rulesEngine';
import { microphoneMessage, type Recognition, type SpeechWindow } from '@/lib/microphone';
import { nativeAuditPrompt } from '@/lib/bilingual';
import { toast } from 'sonner';
import type { DealTerms, DemoScenario, Language, PaymentStatus, SavedDeal, Trade } from '@/types/deal';
const savedSchema = z.array(z.object({ id: z.string(), transcript: z.string(), timestamp: z.string(), hash: z.string(), payload: z.string(), language: z.enum(['tenglish', 'hinglish']), terms: z.object({ homeownerName: z.string(), contractorName: z.string(), trade: z.enum(['Painting', 'Plumbing', 'Electrical', 'Civil Work']), scope: z.string(), totalAmount: z.number(), materialOwner: z.enum(['Homeowner', 'Contractor', 'Split']).nullable(), deadline: z.string(), milestones: z.array(z.object({ id: z.string(), label: z.string(), amount: z.number(), status: z.enum(['Pending', 'Paid', 'Completed']) })) }) }));
interface ZabaanState {
 language: Language; setLanguage: (value: Language) => void; trade: Trade; setTrade: (value: Trade) => void;
 terms: DealTerms | null; transcript: string; english: string; demo: DemoScenario | null; saved: SavedDeal[]; locked: SavedDeal | null;
 recording: boolean; speechAvailable: boolean; fallback: boolean; setFallback: (value: boolean) => void; error: string; busy: boolean;
  embedded: boolean; micBlocked: boolean; liveTranscript: string;
 playDemo: (demo: DemoScenario) => void; applyFix: () => void; processText: (text: string) => void; startRecording: () => void; stopRecording: () => void;
 lockDeal: () => Promise<void>; newDeal: () => void; reopen: (deal: SavedDeal) => void; advanceMilestone: (id: string) => void;
 setMilestoneStatus: (id: string, status: PaymentStatus) => boolean;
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
  function abortRecording() { if (recognition.current) { recognition.current.onend = null; recognition.current.onerror = null; recognition.current.onresult = null; recognition.current.abort(); recognition.current = null; } setRecording(false); setLiveTranscript(''); }
 useEffect(() => {
  const browser = window as SpeechWindow; setSpeechAvailable(Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition));
   setEmbedded(window.self !== window.top);
  try { const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); const parsed = savedSchema.safeParse(data); if (parsed.success) setSaved(parsed.data); else setError('Saved deals could not be read. Existing storage has not been overwritten.'); } catch { setError('Your saved deals could not be read on this browser.'); }
   return () => { if (recognition.current) { recognition.current.onend = null; recognition.current.abort(); } stopAudio(); };
 }, []);
 function persist(next: SavedDeal[]): boolean {
  try { localStorage.setItem(storageKey, JSON.stringify(next)); setSaved(next); return true; } catch { setError('Device storage is full or unavailable. This deal has not been saved.'); return false; }
 }
 function auditPrompt(next: DealTerms, scenario?: DemoScenario) {
   if (canLock(next) || isMicCheck(next)) return;
  const missing = auditTerms(next).filter(c => !c.passed).map(c => c.detail).join(' ');
   void refereeAudio(scenario?.id, scenario ? (language === 'tenglish' ? scenario.teSpeechText : scenario.hiSpeechText) : nativeAuditPrompt(next, language), scenario?.followupEnglish ?? missing, language);
 }
 function processText(text: string) {
  if (!text.trim()) return;
   const previous = terms && !isMicCheck(terms) ? terms : undefined;
   const next = parseTranscript(text, trade, previous);
   setTerms(next); setTranscript(previous ? `${transcript}\n${text}` : text); setEnglish(englishSummary(next)); setFallback(false); setError(''); setDemo(null); auditPrompt(next);
 }
 function playDemo(scenario: DemoScenario) {
   abortRecording(); stopAudio(); setLocked(null); setLanguage(scenario.language); setTrade(scenario.trade); setDemo(scenario);
  setTranscript(scenario.spoken); setEnglish(scenario.english); setError('');
  const next = parseTranscript(scenario.spoken, scenario.trade); setTerms(next);
   void refereeAudio(scenario.id, scenario.language === 'tenglish' ? scenario.teSpeechText : scenario.hiSpeechText, scenario.followupEnglish, scenario.language);
 }
 function applyFix() {
  if (!demo || !terms) return;
  const next = parseTranscript(demo.fix, trade, terms); setTerms(next); setTranscript(previous => `${previous}\n${demo.fix}`); setEnglish(demo.fixEnglish);
   void speak(language === 'tenglish' ? demo.teFixText : demo.hiFixText, localeFor(language)); auditPrompt(next);
 }
 function stopRecording() { recognition.current?.stop(); }
 function startRecording() {
  if (recording) { stopRecording(); return; }
   stopAudio(); setError(''); setLiveTranscript('');
  const browser = window as SpeechWindow; const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
   if (!Constructor) { setMicBlocked(true); setError('Live voice is unavailable in this browser. Open Zabaan in Chrome, or use a demo or custom text.'); return; }
   abortRecording();
  const instance = new Constructor(); recognition.current = instance; latestSpeech.current = '';
  instance.lang = localeFor(language); instance.continuous = true; instance.interimResults = true;
  instance.onresult = event => {
    const text = Array.from(event.results).map(result => result[0].transcript).join(' '); latestSpeech.current = text; setLiveTranscript(text);
  };
  let failed = false;
   instance.onerror = event => { failed = true; setRecording(false); setLiveTranscript(''); if (event.error !== 'aborted') { const message = microphoneMessage(event.error); setError(message); setMicBlocked(event.error === 'not-allowed' || event.error === 'service-not-allowed' || embedded); toast.error(message); } };
   instance.onend = () => { setRecording(false); setLiveTranscript(''); recognition.current = null; if (!failed && latestSpeech.current.trim()) processText(latestSpeech.current); };
   try { instance.start(); setRecording(true); setMicBlocked(false); } catch { const message = microphoneMessage('not-allowed'); setRecording(false); setMicBlocked(true); setError(message); toast.error(message); }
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
  function newDeal() { abortRecording(); stopAudio(); setLocked(null); setTerms(null); setDemo(null); setTranscript(''); setEnglish(''); setError(''); }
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
  return <ZabaanContext.Provider value={{ language, setLanguage, trade, setTrade, terms, transcript, english, demo, saved, locked, recording, speechAvailable, fallback, setFallback, error, busy, embedded, micBlocked, liveTranscript, playDemo, applyFix, processText, startRecording, stopRecording, lockDeal, newDeal, reopen, advanceMilestone, setMilestoneStatus }}>{children}</ZabaanContext.Provider>;
}
export function useZabaan() { const context = useContext(ZabaanContext); if (!context) throw new Error('ZabaanProvider is required'); return context; }
export { demoScenarios };
