import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Content as DialogCard } from '@radix-ui/react-dialog';
import { Check, Copy, ExternalLink, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { isValidUpiId, upiUri } from '@/lib/display';
import { rupees, type Milestone } from '@/types/deal';

interface Props {
  milestone: Milestone | null;
  contractor: string;
  onClose: () => void;
  onMarkPaid: (id: string) => boolean;
}

export function UpiPayDialog({ milestone, contractor, onClose, onMarkPaid }: Props) {
  const [upiId, setUpiId] = useState('mestri@upi');
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');
  if (milestone && (!Number.isFinite(milestone.amount) || milestone.amount <= 0)) return null;
  const valid = isValidUpiId(upiId);
  const uri = milestone && valid ? upiUri(upiId, contractor, milestone.amount, milestone.label) : '';

  async function copyId() {
    try { await navigator.clipboard.writeText(upiId.trim()); setCopied(true); setNotice(''); }
    catch { setNotice('Clipboard unavailable. Select the UPI ID and copy it manually.'); }
  }
  function markPaid() {
    if (!milestone) return;
    if (onMarkPaid(milestone.id)) onClose(); else setNotice('Could not save on this device. The status was not changed.');
  }

  return <Dialog open={milestone !== null} onOpenChange={open => { if (!open) { onClose(); setCopied(false); setNotice(''); } }}>
    <DialogPortal><DialogOverlay className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <DialogCard className="upi-payment-modal relative mx-auto grid max-h-[90dvh] w-[92vw] min-w-0 max-w-md gap-3 overflow-y-auto rounded-2xl border bg-background p-5 shadow-lg">
      {milestone && <>
        <DialogTitle className="pr-8">Pay {rupees(milestone.amount)} via UPI</DialogTitle>
        <DialogDescription>{milestone.label} · {contractor}. Scan with any UPI app, or open one on this phone.</DialogDescription>
        <div className="mx-auto my-3 grid h-44 w-44 place-items-center rounded-lg border bg-white p-3" aria-label="UPI payment QR code">
          {valid ? <QRCodeSVG value={uri} size={150} level="M" marginSize={0} title={`UPI QR for ${rupees(milestone.amount)}`} /> : <p className="px-2 text-center text-xs text-warning">Enter a valid UPI ID to show the QR code.</p>}
        </div>
        <div>
          <label htmlFor="upi-id" className="text-xs font-semibold">Recipient UPI ID</label>
          <div className="mt-1.5 flex gap-2">
            <Input id="upi-id" value={upiId} onChange={event => { setUpiId(event.target.value); setCopied(false); }} autoComplete="off" spellCheck={false} aria-invalid={!valid} className="min-w-0 flex-1 font-mono text-sm" />
            <Button type="button" variant="outline" className="shrink-0 text-xs" onClick={() => void copyId()} disabled={!valid}>{copied ? <Check /> : <Copy />}{copied ? 'Copied' : 'Copy UPI ID'}</Button>
          </div>
          <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">Demo ID shown. Replace it with your own to test; verify the name in your UPI app before paying.</p>
        </div>
        {notice && <p className="text-xs text-warning" role="alert">{notice}</p>}
        {valid ? <Button variant="outline" className="h-11 w-full text-xs" asChild><a href={uri}>Open UPI App <ExternalLink /></a></Button> : <Button variant="outline" className="h-11 w-full text-xs" disabled>Open UPI App <ExternalLink /></Button>}
        <Button className="h-11 w-full text-xs" onClick={markPaid} disabled={milestone.status === 'Completed'}><Check />{milestone.status === 'Completed' ? 'Milestone already completed' : 'Mark Milestone Paid'}</Button>
      </>}
      <DialogClose className="absolute right-4 top-4 cursor-pointer rounded-sm opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" /><span className="sr-only">Close</span></DialogClose>
    </DialogCard>
    </DialogOverlay></DialogPortal>
  </Dialog>;
}
