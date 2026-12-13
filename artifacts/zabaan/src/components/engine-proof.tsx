import { ReceiptTierControl } from './receipt-tier';
import { useState } from 'react';
import { CheckCircle2, CircleDashed, Copy, Cpu, ShieldCheck, WifiOff } from 'lucide-react';
import { useZabaan } from '@/context/zabaan-context';
import { Button } from './ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from './ui/sheet';
import { Switch } from './ui/switch';
import { Textarea } from './ui/textarea';

function CheckRow({ label, result, pass, fail }: { label: string; result: boolean | null; pass: string; fail: string }) {
  const Icon = result ? CheckCircle2 : CircleDashed;
  return <div className="flex items-center justify-between gap-2 py-3">
    <dt>{label}</dt>
    <dd className="flex items-center gap-1 font-mono text-[11px] font-semibold"><Icon size={14} />{result === null ? 'N/A' : result ? pass : fail}</dd>
  </div>;
}

function AuditCopy({ json }: { json: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  async function copy() {
    if (!json) return;
    try {
      await navigator.clipboard.writeText(json);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <Button size="sm" variant="outline" disabled={!json} onClick={copy}><Copy />Copy Audit JSON</Button>
    <span role="status" className="text-xs text-muted-foreground">
      {status === 'copied' && 'Audit copied'}
      {status === 'manual' && 'Clipboard unavailable. Copy the selected JSON with Ctrl+C, ⌘C, or your device’s Copy menu.'}
    </span>
    {status === 'manual' && <Textarea
      aria-label="Audit JSON" readOnly autoFocus spellCheck={false} rows={9}
      className="select-text font-mono text-xs md:text-xs" value={json}
      onFocus={event => event.currentTarget.select()}
      onClick={event => event.currentTarget.select()}
    />}
  </div>;
}

export function EngineProofDrawer() {
  const { proof, offline, setOffline, voiceStatus, busy, demoPlaying } = useZabaan();
  const dot = offline || proof?.extractionEngine === 'stage0-fallback' ? 'bg-amber-500' : proof ? 'bg-emerald-600' : 'bg-muted-foreground/50';
  const pending = voiceStatus !== 'idle' || busy || demoPlaying;
  const json = proof ? JSON.stringify(proof, null, 2) : '';
  return <Sheet>
    <SheetTrigger className="mx-auto mt-3 flex min-h-8 items-center gap-2 rounded-full border px-3 text-[11px] font-medium text-muted-foreground hover:bg-card hover:text-foreground">
      <span className={`size-1.5 rounded-full ${dot}`} />Engine Proof
      {offline && <span className="font-mono text-[10px] text-amber-800">Offline</span>}
    </SheetTrigger>
    <SheetContent className="w-full max-w-[26rem] space-y-5 overflow-y-auto p-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:max-w-[26rem]">
      <header>
        <SheetTitle className="flex items-center gap-2 font-display text-xl font-bold"><Cpu size={20} />Engine Proof</SheetTitle>
        <SheetDescription className="mt-1 text-xs">Last completed turn · This session only</SheetDescription>
      </header>
      <section className="rounded-xl border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <label className="text-xs font-semibold" htmlFor="offline-proof">Simulate Offline Mode (Zero-API Proof)</label>
          <Switch id="offline-proof" disabled={pending} checked={offline} onCheckedChange={setOffline} className="data-[state=checked]:bg-amber-600" />
        </div>
        <p className="mt-2 text-[11px] leading-4 text-muted-foreground">{pending ? 'Switch modes after the current turn finishes.' : 'Bypass cloud services for the next turns. Use Custom Text if on-device speech is unavailable. Resets on reload.'}</p>
        {offline && <div role="status" className="mt-3 flex items-center gap-2 rounded-md bg-amber-50 p-2 text-[11px] font-semibold text-amber-900"><WifiOff size={14} />Offline Zero-API Simulation Active</div>}
      </section>
      <ReceiptTierControl />
      {proof ? <>
        <dl className="divide-y rounded-xl border bg-card px-4 text-xs [&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:justify-between [&>div]:gap-2 [&>div]:py-3 [&_dd]:font-mono [&_dd]:font-semibold [&_dt]:text-muted-foreground">
          <div><dt>Active Engine</dt><dd>{proof.extractionEngine}</dd></div>
          {proof.fallbackReason && <div><dt>Fallback reason</dt><dd>{proof.fallbackReason}</dd></div>}
          <div><dt>Processing Latency</dt><dd>{proof.latencyMs.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ms</dd></div>
          <div><dt>Routed Intent</dt><dd>{proof.intent ?? 'Not returned'}</dd></div>
        </dl>
        <section>
          <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold"><ShieldCheck size={16} />Deterministic Harness Verification</h3>
          <dl className="divide-y rounded-xl border bg-card px-4 text-xs">
            <CheckRow label="Financial Math Verification" result={proof.financialMathVerified} pass="Passed" fail="Not passed" />
            <CheckRow label="IST Deadline Resolution" result={proof.istDeadlineResolved} pass="Resolved" fail="Unresolved" />
            <CheckRow label="SHA-256 Seal Readiness" result={proof.sha256SealReady} pass="Ready" fail="Not ready" />
          </dl>
        </section>
      </> : <p className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">Speak or type a deal to see its extraction results here.</p>}
      <AuditCopy key={json} json={json} />
    </SheetContent>
  </Sheet>;
}
