import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { checkProof } from '@/lib/proof';

export function ProofSimulation({ payload, hash }: { payload: string; hash: string }) {
 const [result, setResult] = useState<Awaited<ReturnType<typeof checkProof>>>();
 const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
 const request = useRef(0);
 useEffect(() => () => { request.current++; }, []);
 async function verify(tamper: boolean) {
  const id = ++request.current; setBusy(true); setError('');
  try { const next = await checkProof(payload, hash, tamper); if (request.current === id) setResult(next); }
  catch { if (request.current === id) setError('Verification unavailable. Please open this app over HTTPS.'); }
  finally { if (request.current === id) setBusy(false); }
 }
 return <section className="min-w-0 space-y-3 border-t pt-3">
  <p className="text-[10px] leading-5 text-muted-foreground">Demo only: change the total by ₹1,000 in memory. Your saved agreement is never changed.</p>
  <div className="flex flex-col gap-2">
   <Button variant="outline" size="sm" className="h-auto w-full whitespace-normal py-2 text-xs" disabled={busy} onClick={() => void verify(true)}>Simulate ₹1,000 Tamper</Button>
   {result && <Button variant="soft" size="sm" className="h-auto w-full whitespace-normal py-2 text-xs" disabled={busy} onClick={() => void verify(false)}>Restore Original</Button>}
  </div>
  {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  {result && <div aria-live="polite">
   <p role={result.matches ? 'status' : 'alert'} className={`rounded border p-2 text-xs font-semibold ${result.matches ? 'bg-accent text-primary' : 'border-destructive/30 bg-destructive/10 text-destructive'}`}>{result.matches ? '✓ Cryptographically verified on-device (0 bytes altered)' : 'Integrity Mismatch Detected'}</p>
   <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
    <div className="min-w-0"><p className="mb-1 text-[10px] text-muted-foreground">Original locked hash</p><code className="proof-code block break-all font-mono text-xs">{result.originalHash}</code></div>
    <div className="min-w-0"><p className="mb-1 text-[10px] text-muted-foreground">Recalculated hash</p><code className="proof-code block break-all font-mono text-xs">{result.computedHash}</code></div>
   </div>
  </div>}
 </section>;
}
