import { useRef } from 'react';
import { ArrowUpRight, Check, ChevronRight, HardHat, Mic, Paintbrush, Play, ShieldCheck, Square, Waves, Wrench, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useZabaan, demoScenarios } from '@/context/zabaan-context';
import type { Trade } from '@/types/deal';
const trades = [{ name: 'Painting', icon: Paintbrush }, { name: 'Plumbing', icon: Wrench }, { name: 'Electrical', icon: Zap }, { name: 'Civil Work', icon: HardHat }] as const;
export function VoiceHome() {
 const { trade, setTrade, recording, startRecording, stopRecording, transcript, liveTranscript, english, playDemo, setFallback, language } = useZabaan();
 const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null); const held = useRef(false);
 return <>
  <section className="px-6 pt-7">
   <div className="mb-4 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[1.5px] text-primary"><span className="h-1.5 w-1.5 rounded-full bg-primary" /> A handshake. Now, on record.</div>
   <h1 className="text-[36px] font-extrabold leading-[1.2]">Your word.<br /><span className="text-primary">Their promise.</span></h1>
   <p className="mt-3 text-[15px] font-medium">{language === 'tenglish' ? 'మాట మీదే. భరోసా మాదే.' : 'आपकी ज़बान। हमारा भरोसा।'}</p>
   <p className="mt-2 text-[13px] leading-5 text-muted-foreground">Speak your deal. Catch the gaps.<br />Lock the promise, pay as work gets done.</p>
   <div className="mt-6 flex gap-1.5" aria-label="Select trade">
    {trades.map(({ name, icon: Icon }) => <Button key={name} variant={trade === name ? 'default' : 'outline'} size="sm" className="h-9 flex-1 gap-1.5 rounded-full px-2 text-[10px]" onClick={() => setTrade(name as Trade)} aria-pressed={trade === name}><Icon className="size-3.5" />{name}</Button>)}
   </div>
  </section>
  <section className={`px-6 text-center ${recording ? 'recording' : ''}`}>
   <div className="mic-area mt-3">
    <div className="mic-orbit" aria-hidden="true" />
    <Button className="mic-button" aria-label={recording ? 'Stop recording' : 'Record deal'} onPointerDown={() => { held.current = false; holdTimer.current = setTimeout(() => { held.current = true; startRecording(); }, 250); }} onPointerUp={() => { if (holdTimer.current) clearTimeout(holdTimer.current); if (held.current) stopRecording(); }} onPointerCancel={() => { if (holdTimer.current) clearTimeout(holdTimer.current); stopRecording(); }} onClick={() => { if (!held.current) startRecording(); }}>
     {recording ? <Square /> : <Mic />}
    </Button>
   </div>
   <h2 className="text-base font-bold">{recording ? 'Listening to your deal…' : 'Tap or hold to record your deal'}</h2>
   <p className="mt-1.5 text-xs text-muted-foreground">{language === 'tenglish' ? 'తెలుగులో చెప్పండి · Speak in Tenglish' : 'हिंदी में बोलिए · Speak in Hinglish'}</p>
   <div className="mt-5 flex min-h-12 items-center gap-3 rounded-lg border bg-card px-3 py-3 text-left" aria-live="polite">
    <div className="flex h-6 shrink-0 items-center gap-0.5" aria-hidden="true">{Array.from({ length: 7 }, (_, i) => <span className="voice-tick" key={i} />)}</div>
    <div className="min-w-0">{liveTranscript || transcript ? <><p className="text-xs leading-5">{liveTranscript || transcript}</p><p className="mt-1 border-t pt-1 text-xs text-muted-foreground">{recording ? 'Listening…' : english || 'English terms appear after recording.'}</p></> : <p className="text-[11px] text-muted-foreground">Your words will appear here, in both languages.</p>}</div>
   </div>
   <Button variant="link" size="sm" className="mt-1 h-7 text-[10px]" onClick={() => setFallback(true)}>Test Live Parser with Custom Text <ArrowUpRight className="size-3" /></Button>
  </section>
  <section className="mt-6 border-t pt-5">
   <div className="flex items-center justify-between px-6"><h2 className="text-sm font-bold">Try a real job-site deal</h2><span className="flex items-center gap-1 text-[10px] text-muted-foreground">1-tap demos <ChevronRight className="size-3" /></span></div>
   <div className="demo-strip mt-3 flex gap-3 overflow-x-auto px-6 pb-1">
    {demoScenarios.map((scenario, index) => { const Icon = trades.find(t => t.name === scenario.trade)?.icon ?? Waves; return <Button variant="outline" className="demo-tile" key={scenario.id} onClick={() => playDemo(scenario)} aria-label={`Play ${scenario.location} demo`}>
     <div className="flex items-center justify-between"><span className="flex items-center gap-1.5 text-[10px] text-muted-foreground"><Icon className="size-3.5 text-primary" />{scenario.location}</span><span className="text-[9px] text-muted-foreground">{scenario.language === 'tenglish' ? 'TENGLISH' : 'HINGLISH'}</span></div>
     <div><h3 className="text-[13px] font-bold">{scenario.title}</h3><p className="mt-1 text-[11px] text-muted-foreground">{index === 0 ? '₹22,000 · Ramesh garu' : index === 1 ? '₹18,000 · Suresh' : '₹35,000 · Havells wiring'}</p></div>
     <div className="flex items-center justify-between text-[10px]"><span className="flex items-center gap-1 text-warning"><ShieldCheck className="size-3" />{index === 1 ? '2 hidden gaps' : '1 hidden gap'}</span><span className="flex items-center gap-1 font-semibold text-primary"><Play className="size-3 fill-current" /> Play deal</span></div>
    </Button>; })}
   </div>
  </section>
  <div className="mx-6 mt-6 flex items-center justify-between border-y py-3 text-[10px] font-medium text-muted-foreground">{['Speak it', 'Check it', 'Lock it'].map((label, i) => <div key={label} className="flex items-center gap-2"><span className="grid h-5 w-5 place-items-center rounded-full bg-accent text-[9px] text-primary">{i === 2 ? <Check className="size-3" /> : `0${i + 1}`}</span>{label}</div>)}</div>
 </>;
}
