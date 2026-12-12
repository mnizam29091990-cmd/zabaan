import { ArrowLeft, Check, CircleCheck, LockKeyhole, Mic, Phone, Play, ShieldAlert, ShieldCheck, TriangleAlert, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useZabaan } from '@/context/zabaan-context';
import { auditTerms, canLock, isMicCheck } from '@/lib/rulesEngine';
import { demoScenarios } from '@/data/demoScenarios';
import { VoiceIndicator } from '@/components/voice-indicator';
import { refereeAudio } from '@/lib/audioEngine';
import { nativeAuditPrompt, englishAuditPrompt } from '@/lib/bilingual';
import { formatIndianPhone, isValidIndianPhone, normalizeIndianPhone } from '@/lib/display';
import { rupees } from '@/types/deal';
import { VoiceWaveform } from '@/components/voice-waveform';
import { AuditQuickEdits, ContractorEdit } from '@/components/audit-quick-edits';
export function DealAudit() {
 const { terms, transcript, liveTranscript, english, demo, language, applyFix, startRecording, stopRecording, recording, voiceStatus, lockDeal, busy, newDeal, setFallback, playDemo, updateDraft } = useZabaan();
 const processingVoice = voiceStatus === 'transcribing' || voiceStatus === 'auditing';
 const voiceStatusLabel = voiceStatus === 'transcribing' ? 'Transcribing...' : voiceStatus === 'auditing' ? 'Auditing...' : 'Listening...';
 if (!terms) return null;
 if (isMicCheck(terms)) return <main className="px-6 pt-5" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 24px) + 140px)' }}>
  <Button variant="ghost" size="sm" className="-ml-3 mb-5 text-muted-foreground" onClick={newDeal}><ArrowLeft />Back to recording</Button>
  <section role="status" className="rounded-lg border border-primary/20 bg-accent p-4">
   <h1 className="flex items-center gap-2 text-base font-bold text-primary"><Mic className="size-5" />Mic is working!</h1>
   <p className="mt-3 break-words text-sm leading-6">Heard: ‘{transcript}’. Now speak a full deal (work, total ₹, advance, balance, materials, deadline) or pick a 1-Tap Demo.</p>
   <Button className="mt-4 w-full text-xs" disabled={processingVoice} onClick={recording ? stopRecording : startRecording}><Mic />{processingVoice ? voiceStatusLabel : recording ? 'Stop & Check Deal' : 'Record Full Deal'}</Button>
   {(recording || processingVoice) && <div className="mt-3 flex min-w-0 items-center gap-3"><VoiceWaveform active={recording || processingVoice} /><p className="min-w-0 break-words text-xs text-primary" aria-live="polite">{voiceStatusLabel} {liveTranscript}</p></div>}
  </section>
  <div className="mt-5 space-y-2">{demoScenarios.map(scenario => <Button key={scenario.id} variant="outline" className="w-full text-xs" onClick={() => playDemo(scenario)}><Play />{scenario.location} · {scenario.title}</Button>)}</div>
  <Button variant="link" className="mt-3 h-auto w-full whitespace-normal text-[10px]" onClick={() => setFallback(true)}>Test Live Parser with Custom Text</Button>
 </main>;
 const checks = auditTerms(terms); const ready = canLock(terms); const failures = checks.filter(c => !c.passed);
 return <main className="px-6 pt-5" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 24px) + 140px)' }}>
  <Button variant="ghost" size="sm" className="-ml-3 mb-5 text-muted-foreground" onClick={newDeal}><ArrowLeft /> Back to recording</Button>
  <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[1.5px] text-primary"><ShieldCheck className="size-3.5" /> Step 02 · Check the promise</div>
  <h1 className="mt-3 text-[28px] font-extrabold">{ready ? 'Every detail. Agreed.' : 'Good words. Clear terms.'}</h1>
  <p className="mt-2 text-sm text-muted-foreground">{ready ? 'No loose ends. Your Zabaan is ready to lock.' : 'Let’s make sure nothing gets left unsaid.'}</p>
  <div className="mt-6 flex items-end justify-between border-b pb-4"><div className="min-w-0 break-words"><span className="text-[10px] uppercase tracking-[1px] text-muted-foreground">{terms.trade} · {terms.contractorName}</span><p className="mt-1 text-sm font-medium">{terms.scope}</p></div>{terms.totalAmount > 0 && <span className="ml-3 shrink-0 font-display text-xl font-extrabold">{rupees(terms.totalAmount)}</span>}</div>
  <ContractorEdit />
  <details className="mt-4 rounded-lg border bg-card px-3 py-3 text-xs"><summary className="cursor-pointer font-semibold">{terms.detectedLanguage === 'te-IN' ? 'Your words · మీ మాటలు' : terms.detectedLanguage === 'hi-IN' ? 'Your words · आपकी बात' : terms.detectedLanguage ? 'Your words' : language === 'hinglish' || /\p{Script=Devanagari}/u.test(transcript) ? 'Your words · आपकी बात' : 'Your words · మీ మాటలు'}</summary><p className="mt-3 leading-5">{transcript}</p><p className="mt-3 border-t pt-3 leading-5 text-muted-foreground">{english}</p></details>
  <Button variant="outline" className="mt-4 h-10 w-full bg-card text-xs" disabled={processingVoice} onClick={recording ? stopRecording : startRecording}><Mic />{processingVoice ? voiceStatusLabel : recording ? 'Stop & Check Detail' : ready ? 'Speak a Correction' : 'Speak Missing Detail'}</Button>
  <p className="mt-1.5 text-center text-[10px] text-muted-foreground">Tip: Say “Owner buys paint, lock the deal” to seal hands-free.</p>
  {(recording || processingVoice) && <div className="mt-3 flex min-w-0 items-center gap-3"><VoiceWaveform active={recording || processingVoice} /><p className="min-w-0 break-words text-xs text-primary" aria-live="polite">{voiceStatusLabel} {liveTranscript}</p></div>}
  <section className="mt-6"><div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-bold">Deterministic Audit Checks</h2><span className={`text-[10px] font-semibold ${ready ? 'text-primary' : 'text-warning'}`}>{checks.filter(c => c.passed).length}/3 passed</span></div>
   <div className="divide-y border-y">{checks.map(check => <div key={check.id} className="flex items-start gap-3 py-4">{check.passed ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-primary" /> : <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" />}<div className="min-w-0 flex-1"><h3 className="text-xs font-bold">{check.title}</h3><p className={`mt-1 text-[11px] leading-5 ${check.passed ? 'text-muted-foreground' : 'text-warning'} ${check.id === 'math' ? 'font-mono' : ''}`}>{check.detail}{check.passed && check.id === 'math' ? ' ✓' : ''}{check.note ? <span className="ml-1 font-sans text-[10px] text-muted-foreground">({check.note})</span> : null}</p><AuditQuickEdits row={check.id} /></div></div>)}</div>
  </section>
  {!ready ? <section className="mt-5 rounded-lg border border-warning/30 bg-warning-soft p-4">
   <h2 className="flex items-center gap-2 text-sm font-bold text-warning"><ShieldAlert className="size-5" />Loophole Caught <span className="ml-auto text-xs">{failures.length} hidden {failures.length > 1 ? 'gaps' : 'gap'}</span></h2>
   <p className="mt-3 text-xs leading-6">{demo?.followup ?? failures.map(c => c.detail).join(' ')}</p>
   <p className="mt-2 text-xs leading-5 text-muted-foreground">{demo?.followupEnglish ?? 'Clarify the missing terms before you lock your deal.'}</p>
   <Button variant="ghost" size="sm" className="mt-2 h-8 text-[10px]" onClick={() => void refereeAudio(demo?.id, demo ? (language === 'tenglish' ? demo.teSpeechText : demo.hiSpeechText) : nativeAuditPrompt(terms, language), englishAuditPrompt(terms), language, terms.detectedLanguage)}><Volume2 />{terms.detectedLanguage === 'en-IN' ? 'Listen in English' : language === 'tenglish' ? 'Listen in Telugu' : 'Listen in Hindi'}</Button>
   <VoiceIndicator />
   {demo && <Button className="mt-2 h-10 w-full text-xs" onClick={applyFix}><Play />Play 5-Sec Voice Fix</Button>}
  </section> : <div className="mt-5 flex items-start gap-3 rounded-lg border border-primary/20 bg-accent p-4"><Check className="size-5 shrink-0 text-primary" /><div><h2 className="text-sm font-semibold text-primary">A promise with no gaps.</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">{language === 'tenglish' ? 'అన్ని వివరాలు ఖరారు.' : 'सभी शर्तें तय हैं।'} All three checks passed.</p></div></div>}
  <div className="mt-4 rounded-lg border bg-card p-3">
   <label htmlFor="audit-owner-phone" className="flex items-center gap-1.5 text-xs font-semibold">
    <Phone className="size-3.5 text-primary" />Owner / Customer WhatsApp Number <span className="font-normal text-muted-foreground">(optional)</span>
   </label>
   <div className="mt-2 flex items-center gap-2">
    <span className="shrink-0 rounded-md border bg-muted px-2.5 py-2 text-sm font-semibold text-foreground">+91</span>
    <Input
     id="audit-owner-phone"
     type="tel"
     inputMode="numeric"
     autoComplete="tel-national"
     placeholder="98765 43210"
     maxLength={14}
     disabled={busy}
     className="h-10 min-w-0 flex-1 text-base"
     value={terms.ownerPhone ?? ''}
     onChange={event => {
      const digits = normalizeIndianPhone(event.target.value);
      updateDraft({ ownerPhone: digits || undefined });
     }}
    />
   </div>
   {terms.ownerPhone && (
    <p className={`mt-1.5 text-[11px] ${isValidIndianPhone(terms.ownerPhone) ? 'text-primary' : 'text-muted-foreground'}`}>
     {isValidIndianPhone(terms.ownerPhone)
      ? `Formatted: ${formatIndianPhone(terms.ownerPhone)} · Direct WhatsApp ready`
      : 'Enter a 10-digit Indian mobile number'}
    </p>
   )}
  </div>
  <Button variant="link" className="mt-2 h-auto w-full whitespace-normal text-[10px]" onClick={() => setFallback(true)}>Test Live Parser with Custom Text</Button>
  <Button className="mt-5 h-auto min-h-12 w-full whitespace-normal py-3 text-xs" disabled={!ready || busy} onClick={() => void lockDeal()}><LockKeyhole />{busy ? 'Verifying & saving…' : 'Both Parties Confirm & Lock Zabaan'}</Button>
  <p className="mt-3 text-center text-[10px] leading-5 text-muted-foreground">{ready ? 'By tapping, you confirm both parties agree to these terms.' : 'All 3 checks must pass before your promise can be locked.'}</p>
 </main>;
}
