import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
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
    <DialogContent className="max-h-[90dvh] w-[calc(100%-32px)] max-w-sm overflow-y-auto rounded-lg">
      {milestone && <>
        <DialogTitle>Pay {rupees(milestone.amount)} via UPI</DialogTitle>
        <DialogDescription>{milestone.label} · {contractor}. Scan with any UPI app, or open one on this phone.</DialogDescription>
        <div className="mx-auto grid size-[212px] place-items-center rounded-lg border bg-white p-3" aria-label="UPI payment QR code">
          {valid ? <QRCodeSVG value={uri} size={184} level="M" marginSize={0} title={`UPI QR for ${rupees(milestone.amount)}`} /> : <p className="px-4 text-center text-xs text-warning">Enter a valid UPI ID to show the QR code.</p>}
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
    </DialogContent>
  </Dialog>;
}
