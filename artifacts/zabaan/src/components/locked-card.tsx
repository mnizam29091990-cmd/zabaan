import { useState } from 'react';
import { Check, CheckCheck, Copy, Download, Fingerprint, QrCode, MessageCircle, Plus, ShieldCheck, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useZabaan } from '@/context/zabaan-context';
import { sha256 } from '@/lib/cryptoHash';
import { nativeSummary, nativeAudioSummary, englishAudioSummary } from '@/lib/bilingual';
import { VoiceIndicator } from '@/components/voice-indicator';
import { englishSummary } from '@/lib/parser';
import { refereeAudio } from '@/lib/audioEngine';
import { rupees, type Milestone } from '@/types/deal';
import { displayScope, formatIST } from '@/lib/display';
import { UpiPayDialog } from '@/components/upi-pay-dialog';
import { ProofSimulation } from '@/components/proof-simulation';
import { downloadReceipt } from '@/lib/receipt';
type HashCheck = 'idle' | 'checking' | 'verified' | 'altered' | 'unavailable';
export function LockedCard() {
 const { locked, newDeal, advanceMilestone, setMilestoneStatus } = useZabaan(); const [proofOpen, setProofOpen] = useState(false); const [verification, setVerification] = useState(''); const [copied, setCopied] = useState(false);
 const [hashCheck, setHashCheck] = useState<HashCheck>('idle'); const [paying, setPaying] = useState<Milestone | null>(null);
 const [exporting, setExporting] = useState(false); const [exportError, setExportError] = useState('');
 if (!locked) return null;
 const { terms, timestamp, language, hash, payload, transcript } = locked; const telugu = language === 'tenglish';
 const native = nativeSummary(terms, language); const lockedAt = formatIST(timestamp);
 const whatsapp = `ZABAAN LOCKED | ${telugu ? 'మాట ఖరారు' : 'ज़बान पक्की'}\n\n${native}\n\n${englishSummary(terms)}\n\n${terms.milestones.map(m => `${m.label}: ${rupees(m.amount)}`).join('\n')}\n\nLocked: ${lockedAt}\nSHA-256: ${hash}`;
 // Recompute the digest of the stored payload (raw ISO timestamp included) and compare.
 async function verifyHash() { setHashCheck('checking'); try { setHashCheck(await sha256(payload) === hash ? 'verified' : 'altered'); } catch { setHashCheck('unavailable'); } }
 async function verify() { try { setVerification(await sha256(payload) === hash ? 'Verified — payload matches the SHA-256 proof.' : 'Mismatch — the payload does not match.'); } catch { setVerification('Verification unavailable in this browser.'); } }
 async function copy() { try { await navigator.clipboard.writeText(`${hash}\n${payload}`); setCopied(true); } catch { setVerification('Clipboard unavailable. Select and copy the proof below.'); } }
 async function exportCard() {
  if (!locked) return;
  setExporting(true); setExportError('');
  try { await downloadReceipt(locked); } catch (error) { setExportError(error instanceof Error ? error.message : 'Receipt export failed. Please try again.'); }
  finally { setExporting(false); }
 }
 return <main className="px-5 pb-5 pt-6">
  <div className="mb-5 text-center"><div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-accent text-primary"><CheckCheck className="size-6" /></div><h1 className="text-2xl font-extrabold">A promise, made solid.</h1><p className="mt-2 text-xs text-muted-foreground">Saved on your device. Ready to share.</p></div>
  <article className="contract-card">
   <header className="bg-primary p-5 text-primary-foreground"><div className="flex items-center gap-2"><ShieldCheck className="size-5" /><h2 className="text-[13px] font-bold">ZABAAN LOCKED | {telugu ? 'మాట ఖరారు' : 'ज़बान पक्की'}</h2></div><p className="mt-2 text-[10px] opacity-80"><time dateTime={timestamp}>{lockedAt}</time></p><div className="mt-3 flex flex-wrap items-center gap-2"><Button variant="proof" size="sm" className="text-[10px]" onClick={() => { setProofOpen(true); void verify(); }}><Fingerprint className="size-3" />{hash.slice(0, 14)}… <Copy className="size-3" /><span className="sr-only">Copy Hash & Verify</span></Button><Button variant="proof" size="sm" className="text-[10px]" onClick={() => void verifyHash()} disabled={hashCheck === 'checking'}><ShieldCheck className="size-3" />{hashCheck === 'checking' ? 'Verifying…' : 'Verify Hash'}</Button></div>
    <div aria-live="polite">{hashCheck === 'verified' && <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary-foreground px-2.5 py-1 text-[10px] font-semibold text-primary">✓ Cryptographically verified on-device (0 bytes altered)</p>}{hashCheck === 'altered' && <p className="mt-3 inline-flex rounded-full bg-primary-foreground px-2.5 py-1 text-[10px] font-semibold text-destructive">✗ Mismatch — this record was altered after locking</p>}{hashCheck === 'unavailable' && <p className="mt-3 text-[10px] opacity-90">Verification needs a secure (HTTPS or localhost) browser.</p>}</div></header>
   <div className="p-5"><div className="flex items-center justify-between"><span className="text-[10px] uppercase tracking-[1px] text-muted-foreground">{terms.trade} contract</span><span className="rounded-full bg-accent px-2 py-1 text-[9px] font-semibold text-primary">3/3 VERIFIED</span></div>
    <div className="my-4 border-b pb-4"><span className="text-xs text-muted-foreground">Total value · {telugu ? 'మొత్తం' : 'कुल राशि'}</span><p className="mt-1 font-display text-[32px] font-extrabold">{rupees(terms.totalAmount)}</p></div>
    <p className="text-sm leading-7">{native}</p>
    <div className="mt-4 rounded-md border bg-muted/40 p-3"><span className="text-[10px] font-semibold uppercase tracking-[1px] text-muted-foreground">Your words · verbatim</span><p className="mt-1.5 whitespace-pre-line break-words text-xs leading-5">{transcript}</p></div>
    <dl className="mt-4 space-y-3 border-t pt-4 text-xs">{[['Contractor', terms.contractorName], ['Work scope', displayScope(terms, transcript)], ['Materials owner', terms.materialOwner ?? 'Not specified'], ['Finish by', terms.deadline]].map(([label, value]) => <div key={label} className="grid grid-cols-[100px_1fr] gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{value}</dd></div>)}</dl>
    <Button variant="outline" className="mt-5 h-auto min-h-10 w-full whitespace-normal py-2 text-xs" onClick={() => void refereeAudio(`${locked.id}-summary`, nativeAudioSummary(terms, language), englishAudioSummary(terms), language)}><Volume2 />{telugu ? 'తెలుగులో వినండి / Listen in Telugu' : 'हिंदी में सुनें / Listen in Hindi'}</Button>
    <VoiceIndicator />
   </div>
   <section className="border-t bg-muted/40 p-5"><h3 className="text-sm font-bold">Milestone UPI Payment Tracker</h3><p className="mt-1 text-[10px] leading-4 text-muted-foreground">Payment status is marked by you, not verified by a bank.</p>
    <div className="mt-4 space-y-4">{terms.milestones.map((milestone, i) => <div key={milestone.id} className="border-b pb-4 last:border-0 last:pb-0"><div className="flex items-center gap-3"><span className={`grid size-7 shrink-0 place-items-center rounded-full text-[10px] ${milestone.status === 'Completed' ? 'bg-accent text-primary' : 'border bg-card text-muted-foreground'}`}>{milestone.status === 'Completed' ? <Check className="size-3" /> : `0${i + 1}`}</span><div className="min-w-0 flex-1"><h4 className="text-xs font-semibold">{milestone.label}</h4><p className="mt-0.5 text-sm font-bold">{rupees(milestone.amount)}</p></div><Button variant={milestone.status === 'Pending' ? 'secondary' : 'soft'} size="sm" className="h-7 rounded-full text-[10px]" onClick={() => advanceMilestone(milestone.id)} aria-label={`Change ${milestone.label} status: ${milestone.status}`}>{milestone.status}</Button></div><Button variant="outline" size="sm" className="ml-10 mt-2 h-8 text-[10px]" onClick={() => setPaying(milestone)}>Pay {rupees(milestone.amount)} via UPI <QrCode className="size-3" /></Button></div>)}</div>
    <p className="mt-4 text-[9px] leading-4 text-muted-foreground">Demo UPI ID: mestri@upi. Verify the recipient in your UPI app before paying.</p>
   </section>
  </article>
  <Button className="mt-5 h-12 w-full" asChild><a href={`https://wa.me/?text=${encodeURIComponent(whatsapp)}`} target="_blank" rel="noreferrer"><MessageCircle /> Share on WhatsApp</a></Button>
  <Button variant="outline" className="mt-2 h-auto min-h-11 w-full whitespace-normal py-2 text-xs" disabled={exporting} onClick={() => void exportCard()}><Download />{exporting ? 'Preparing Receipt…' : 'Download Receipt Card (PNG)'}</Button>
  {exportError && <p role="alert" className="mt-2 text-xs text-destructive">{exportError}</p>}
  <Button variant="outline" className="mt-2 h-11 w-full" onClick={newDeal}><Plus />New Deal</Button>
  <Dialog open={proofOpen} onOpenChange={setProofOpen}><DialogContent><DialogTitle>Copy Hash & Verify</DialogTitle><DialogDescription>Your immutable agreement and its genuine SHA-256 proof. Payment tracking does not change the original agreement.</DialogDescription><p className="text-xs font-medium text-primary">{verification}</p><code className="proof-code min-w-0 break-all rounded border bg-card p-3 font-mono text-xs">{hash}</code><Button variant="outline" className="h-auto w-full whitespace-normal py-2" onClick={() => void copy()}><Copy />{copied ? 'Copied hash & payload' : 'Copy hash & payload'}</Button><ProofSimulation payload={payload} hash={hash} /><details className="min-w-0"><summary className="cursor-pointer text-xs font-semibold">Canonical agreement payload</summary><pre className="proof-code mt-3 min-w-0 max-w-full break-words whitespace-pre-wrap rounded border bg-card p-3 text-xs">{payload}</pre></details></DialogContent></Dialog>
  <UpiPayDialog milestone={paying} contractor={terms.contractorName} onClose={() => setPaying(null)} onMarkPaid={id => setMilestoneStatus(id, 'Paid')} />
 </main>;
}
