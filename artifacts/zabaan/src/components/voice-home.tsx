import { useRef, useState } from 'react';
import { ArrowUpRight, Check, ChevronRight, HardHat, Mic, Paintbrush, Play, ShieldCheck, Square, Waves, Wrench, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useZabaan } from '@/context/zabaan-context';
import { rupees, type Trade } from '@/types/deal';
import { hindiHomeDemos, homeDemoPairs } from '@/data/home-demos';
import { parseTranscript } from '@/lib/parser';
import { auditTerms } from '@/lib/rulesEngine';
import { VoiceWaveform } from '@/components/voice-waveform';
const trades = [{ name: 'Painting', icon: Paintbrush }, { name: 'Plumbing', icon: Wrench }, { name: 'Electrical', icon: Zap }, { name: 'Civil Work', icon: HardHat }] as const;
export function VoiceHome() {
 const { trade, setTrade, recording, voiceStatus, startRecording, stopRecording, transcript, liveTranscript, english, playDemo, demoPlaying, demo, setFallback, language } = useZabaan();
 const [pairIndex, setPairIndex] = useState(0);
 const transcriptPreview = useRef<HTMLDivElement>(null);
 const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null); const held = useRef(false);
 const processingVoice = voiceStatus === 'transcribing' || voiceStatus === 'auditing';
 const micHeadline = demoPlaying
  ? 'Playing your demo deal…'
  : voiceStatus === 'transcribing'
   ? 'Transcribing...'
   : voiceStatus === 'auditing'
    ? 'Auditing...'
    : recording
     ? 'Listening...'
     : 'Tap or hold to record your deal';
 return <>
  <section className="px-6 pt-7">
   <div className="mb-4 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[1.5px] text-primary"><span className="h-1.5 w-1.5 rounded-full bg-primary" /> A handshake. Now, on record.</div>
   <h1 className="text-[36px] font-extrabold leading-[1.2]">Your word.<br /><span className="text-primary">Their promise.</span></h1>
   <p className="mt-3 text-[15px] font-medium">{language === 'tenglish' ? 'మాట మీదే. భరోసా మాదే.' : 'आपकी ज़बान। हमारा भरोसा।'}</p>
   <p className="mt-2 text-[13px] leading-5 text-muted-foreground">Speak your deal. Catch the gaps.<br />Lock the promise, pay as work gets done.</p>
   <div className="mt-6 grid min-w-0 grid-cols-4 gap-1.5" aria-label="Select trade">
    {trades.map(({ name, icon: Icon }) => <Button key={name} variant={trade === name ? 'default' : 'outline'} size="sm" className="h-9 min-w-0 gap-1 rounded-full px-1.5 text-[9px] min-[400px]:text-[10px]" onClick={() => setTrade(name as Trade)} aria-pressed={trade === name}><Icon className="size-3 shrink-0" />{name}</Button>)}
   </div>
  </section>
  <section className={`px-6 text-center ${recording || demoPlaying || processingVoice ? 'recording' : ''}`}>
   <div className="mic-area mt-3">
    <div className="mic-orbit" aria-hidden="true" />
    <Button className="mic-button" disabled={processingVoice} aria-label={recording ? 'Stop recording' : processingVoice ? micHeadline : 'Record deal'} onPointerDown={() => { if (processingVoice) return; held.current = false; holdTimer.current = setTimeout(() => { held.current = true; startRecording(); }, 250); }} onPointerUp={() => { if (holdTimer.current) clearTimeout(holdTimer.current); if (held.current) stopRecording(); }} onPointerCancel={() => { if (holdTimer.current) clearTimeout(holdTimer.current); if (held.current) stopRecording(); }} onClick={() => { if (!held.current && !processingVoice) startRecording(); }}>
     {recording ? <Square /> : <Mic />}
    </Button>
   </div>
   <h2 className="text-base font-bold" aria-live="polite">{micHeadline}</h2>
   <p className="mt-1.5 text-xs text-muted-foreground">{language === 'tenglish' ? 'తెలుగులో చెప్పండి · Speak in Tenglish' : 'हिंदी में बोलिए · Speak in Hinglish'}</p>
   <div ref={transcriptPreview} className="mt-5 flex min-h-12 min-w-0 items-center gap-3 rounded-lg border bg-card px-3 py-3 text-left" aria-live="polite">
    <VoiceWaveform active={recording || processingVoice} />
    <div className="min-w-0 break-words">{liveTranscript || transcript ? <><p className="text-xs leading-5">{liveTranscript || transcript}</p><p className="mt-1 border-t pt-1 text-xs text-muted-foreground">{voiceStatus === 'transcribing' ? 'Transcribing...' : voiceStatus === 'auditing' ? 'Auditing...' : recording ? 'Listening...' : english || 'English terms appear after recording.'}</p></> : <p className="text-[11px] text-muted-foreground">{voiceStatus === 'transcribing' ? 'Transcribing...' : voiceStatus === 'auditing' ? 'Auditing...' : recording ? 'Listening...' : 'Your words will appear here, in both languages.'}</p>}</div>
   </div>
   <Button variant="link" size="sm" className="mt-1 h-7 text-[10px]" onClick={() => setFallback(true)}>Test Live Parser with Custom Text <ArrowUpRight className="size-3" /></Button>
  </section>
  <section className="mt-6 min-w-0 border-t px-6 pt-5">
   <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="min-w-0 text-sm font-bold">Try a real job-site deal</h2><Button variant={pairIndex === 1 ? 'soft' : 'ghost'} size="sm" className="h-8 gap-1 px-2 text-[10px]" aria-label="More demos" aria-pressed={pairIndex === 1} onClick={() => setPairIndex(index => (index + 1) % homeDemoPairs.length)}>More demos <ChevronRight className="size-3" /></Button></div>
   <p className="sr-only" role="status">Demo pair {pairIndex + 1} of {homeDemoPairs.length}</p>
   <div className="mt-3 grid w-full min-w-0 grid-cols-1 gap-2.5">
    {(language === 'hinglish' ? hindiHomeDemos : homeDemoPairs[pairIndex]!).map(({ scenario, contractor }) => { const Icon = trades.find(t => t.name === scenario.trade)?.icon ?? Waves; const terms = parseTranscript(scenario.spoken, scenario.trade); const gaps = auditTerms(terms).filter(check => !check.passed).length; return <Button variant="outline" className="demo-tile" key={scenario.id} data-active={demoPlaying && demo?.id === scenario.id} onClick={() => { playDemo(scenario, true); transcriptPreview.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); }} aria-label={`Play ${scenario.location} demo`}>
     <span className="flex min-w-0 items-center gap-1.5 text-[10px] text-muted-foreground"><Icon className="size-3.5 shrink-0 text-primary" />{scenario.location} · {scenario.language === 'tenglish' ? 'TENGLISH' : 'हिन्दी / HINGLISH'}</span>
     <div className="min-w-0"><h3 className="break-words text-[13px] font-bold">{scenario.title}</h3><p className="mt-1 break-words text-[11px] text-muted-foreground">{rupees(terms.totalAmount)} · {contractor}</p></div>
     <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]"><span className="flex items-center gap-1 text-warning"><ShieldCheck className="size-3" />{gaps} hidden {gaps === 1 ? 'gap' : 'gaps'}</span><span className="flex items-center gap-1 font-semibold text-primary"><Play className="size-3 fill-current" /> Play deal</span></div>
    </Button>; })}
   </div>
  </section>
  <div className="mx-6 mt-6 flex items-center justify-between border-y py-3 text-[10px] font-medium text-muted-foreground">{['Speak it', 'Check it', 'Lock it'].map((label, i) => <div key={label} className="flex items-center gap-2"><span className="grid h-5 w-5 place-items-center rounded-full bg-accent text-[9px] text-primary">{i === 2 ? <Check className="size-3" /> : `0${i + 1}`}</span>{label}</div>)}</div>
 </>;
}
