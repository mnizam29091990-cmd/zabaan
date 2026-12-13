import { EngineProofDrawer } from './engine-proof';
import { useState } from 'react';
import { ArrowUpRight, Code2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useZabaan } from '@/context/zabaan-context';
import { localeFor } from '@/lib/audioEngine';
import { sha256 } from '@/lib/cryptoHash';
import { SavedDealsDrawer } from '@/components/saved-deals-drawer';
import { ProofSimulation } from '@/components/proof-simulation';
export function AppHeader() {
 const { language, setLanguage, saved } = useZabaan(); const [history, setHistory] = useState(false);
 return <><header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-1 border-b bg-background px-3 min-[400px]:px-5" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))', paddingBottom: '0.75rem' }}>
  <a href="/" className="flex shrink-0 items-center gap-2" aria-label="Zabaan home"><span className="brand-symbol"><span className="font-display text-xl font-extrabold">z</span></span><span><span className="block font-display text-[19px] font-extrabold leading-6">Zabaan <span className="text-primary">|</span> <span className="text-[15px] font-semibold">మాట</span></span><span className="block text-[7px] font-semibold tracking-[1.4px] text-muted-foreground">YOUR WORD IS YOUR BOND</span></span></a>
  <div className="flex min-w-0 items-center gap-1"><div className="flex rounded-full border bg-card p-0.5" aria-label="Language"><Button variant={language === 'tenglish' ? 'soft' : 'ghost'} size="sm" className="h-7 rounded-full px-2 text-[9px]" title="Telugu / Tenglish" aria-pressed={language === 'tenglish'} onClick={() => setLanguage('tenglish')}>తెలుగు</Button><Button variant={language === 'hinglish' ? 'soft' : 'ghost'} size="sm" className="h-7 rounded-full px-2 text-[9px]" title="Hindi / Hinglish" aria-pressed={language === 'hinglish'} onClick={() => setLanguage('hinglish')}>हिन्दी / Hinglish</Button></div>{saved.length > 0 && <Button variant="outline" size="sm" className="h-7 shrink-0 rounded-full px-2 text-[9px]" aria-label={`Saved Deals (${saved.length})`} title="Saved Deals" onClick={() => setHistory(true)}>Saved ({saved.length})</Button>}</div>
 </header>
 <SavedDealsDrawer open={history} onOpenChange={setHistory} />
 </>;
}
export function AppFooter() {
 const { language, locked } = useZabaan(); const [inspector, setInspector] = useState(false); const [verified, setVerified] = useState('No locked agreement yet.');
 async function inspect() { setInspector(true); if (locked) { try { setVerified(await sha256(locked.payload) === locked.hash ? 'VERIFIED · SHA-256 payload match' : 'MISMATCH · Payload was altered'); } catch { setVerified('Verification unavailable'); } } else setVerified('No locked agreement yet.'); }
 return <footer className="px-6 pb-5 pt-5"><div className="flex items-center justify-center gap-4 text-[9px] text-muted-foreground"><span className="flex items-center gap-1"><LockKeyhole className="size-3 text-primary" />Private on your device</span><span className="flex items-center gap-1"><ShieldCheck className="size-3 text-primary" />No sign-in. No API keys.</span></div><EngineProofDrawer /><Button variant="ghost" className="mx-auto mt-3 flex h-6 text-[9px] text-muted-foreground" onClick={() => void inspect()}><Code2 className="size-3" />Zero-Key Engine Inspector <ArrowUpRight className="size-3" /></Button>
  <Dialog open={inspector} onOpenChange={setInspector}><DialogContent><DialogTitle>Zero-Key Engine Inspector</DialogTitle><DialogDescription>Browser-native voice. Code-only checks. On-device proof.</DialogDescription><dl className="space-y-4 text-xs"><div><dt className="text-muted-foreground">Active Web Speech API locale</dt><dd className="mt-1 font-mono font-semibold">{localeFor(language)}</dd></div><div><dt className="text-muted-foreground">Storage</dt><dd className="mt-1 font-mono">localStorage · zabaan-deals-v1</dd></div><div><dt className="text-muted-foreground">Deterministic rules</dt><dd><pre className="proof-code mt-2 break-words whitespace-pre-wrap rounded border bg-card p-3 text-xs">{'sum(milestones.amount) === totalAmount\nmaterialOwner !== null\ndeadline.trim().length > 0\n\nlock = allChecksPassed\nproof = SHA256(canonicalJSON(terms,\n  transcript, ISO_timestamp))'}</pre></dd></div><div><dt className="text-muted-foreground">SHA-256 verification</dt><dd className="mt-1 break-all font-mono text-primary">{verified}</dd></div></dl>
   {locked && <ProofSimulation key={locked.id} payload={locked.payload} hash={locked.hash} />}
   <p className="border-t pt-3 text-[10px] leading-5 text-muted-foreground">No backend, API keys, accounts, or AI math. Your browser’s speech provider may process voice online. Local records can be cleared with browser data. This proof detects edits; it is not an identity signature or payment receipt.</p></DialogContent></Dialog>
 </footer>;
}
export function TextFallback() {
 const { fallback, setFallback, processText } = useZabaan(); const [text, setText] = useState('');
 return <Dialog open={fallback} onOpenChange={setFallback}><DialogContent><DialogTitle>Test Live Parser with Custom Text</DialogTitle><DialogDescription>Mic not available? Paste or type the spoken terms. The same deterministic checks apply.</DialogDescription><label htmlFor="custom-terms" className="text-xs font-semibold">Spoken deal or missing detail</label><textarea id="custom-terms" className="min-h-36 w-full min-w-0 max-w-full rounded-md border bg-card p-3 text-sm focus:outline-primary" value={text} onChange={event => setText(event.target.value)} placeholder="Ramesh, paint our 2BHK. Total 22000, advance 5000, balance 17000. Homeowner provides materials. Finish by Sunday." /><Button className="w-full" disabled={!text.trim()} onClick={() => { processText(text); setText(''); }}>Check these terms <ArrowUpRight /></Button></DialogContent></Dialog>;
}
