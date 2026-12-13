import { ReceiptFooter, ReceiptTierControl } from './receipt-tier';
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  Download,
  Fingerprint,
  MessageCircle,
  Phone,
  Plus,
  QrCode,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { useZabaan } from '@/context/zabaan-context';
import { sha256 } from '@/lib/cryptoHash';
import { nativeSummary, nativeAudioSummary, englishAudioSummary } from '@/lib/bilingual';
import { VoiceIndicator } from '@/components/voice-indicator';
import { englishSummary } from '@/lib/parser';
import { refereeAudio } from '@/lib/audioEngine';
import { rupees, type Milestone } from '@/types/deal';
import {
  displayScope,
  formatIndianPhone,
  formatIST,
  isValidIndianPhone,
  normalizeIndianPhone,
} from '@/lib/display';
import { formatDeadlineDisplay } from '@/lib/deadlineResolver';
import { UpiPayDialog } from '@/components/upi-pay-dialog';
import { ProofSimulation } from '@/components/proof-simulation';
import { TamperVerifyDialog } from '@/components/tamper-verify-dialog';
import { downloadReceipt, generateReceiptArtifact, receiptFilename } from '@/lib/receipt';

type HashCheck = 'idle' | 'checking' | 'verified' | 'altered' | 'unavailable';

function CopyProof({ proof }: { proof: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const field = useRef<HTMLTextAreaElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(proof);
      setStatus('copied');
    } catch {
      setStatus('manual');
      // A repeated failure won't remount the autofocus field.
      field.current?.focus();
      field.current?.select();
    }
  }

  return (
    <>
      <Button variant="outline" className="h-auto w-full whitespace-normal py-2" onClick={copy}>
        <Copy />
        {status === 'copied' ? 'Copied hash & payload' : 'Copy hash & payload'}
      </Button>
      {status === 'manual' && (
        <>
          <p role="status" className="text-xs text-muted-foreground">
            Clipboard unavailable. Copy the selected proof with Ctrl+C, ⌘C, or your device’s Copy menu.
          </p>
          <Textarea
            ref={field}
            aria-label="Hash and canonical agreement payload"
            readOnly
            autoFocus
            spellCheck={false}
            rows={5}
            className="min-w-0 select-text font-mono text-xs md:text-xs"
            value={proof}
            onFocus={(event) => event.currentTarget.select()}
            onClick={(event) => event.currentTarget.select()}
          />
        </>
      )}
    </>
  );
}

export function LockedCard() {
  const { locked, tier, newDeal, advanceMilestone, setMilestoneStatus } = useZabaan();
  const [proofOpen, setProofOpen] = useState(false);
  const [tamperOpen, setTamperOpen] = useState(false);
  const [verification, setVerification] = useState('');
  const [hashCheck, setHashCheck] = useState<HashCheck>('idle');
  const [paying, setPaying] = useState<Milestone | null>(null);

  const [ownerPhone, setOwnerPhone] = useState(() => locked?.terms.ownerPhone ?? '');
  const [ownerPromptVisible, setOwnerPromptVisible] = useState(false);
  const ownerInputRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState<{ deal: typeof locked; tier: typeof tier; file: File; url: string } | null>(null);
  const current = preview?.deal === locked && preview.tier === tier ? preview : null;
  const receiptFile = current?.file;
  const receiptPreviewUrl = current?.url;
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    setOwnerPhone(locked?.terms.ownerPhone ?? '');
  }, [locked?.id, locked?.terms.ownerPhone]);

  // Pre-generate the PNG receipt immediately when a deal locks (or milestone status updates)
  // so iOS Safari native share runs directly inside the click handler without async canvas work.
  useEffect(() => {
    if (!locked) return;
    let active = true;
    let createdUrl = '';
    setExportError('');

    generateReceiptArtifact(locked, tier)
      .then((artifact) => {
        if (!active) {
          URL.revokeObjectURL(artifact.previewUrl);
          return;
        }
        createdUrl = artifact.previewUrl;
        setPreview({ deal: locked, tier, file: artifact.file, url: createdUrl });
      })
      .catch(() => { if (active) setPreview(null); });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [locked, tier]);

  if (!locked) return null;

  const { terms, timestamp, language, hash, payload, transcript } = locked;
  const telugu = language === 'tenglish';
  const native = nativeSummary(terms, language);
  const lockedAt = formatIST(timestamp);
  const milestoneLines = terms.milestones
    .map((m) => {
      if (telugu) return `${m.label}: ${rupees(m.amount)}`;
      const hiLabel =
        m.id === 'advance' ? 'एडवांस / Advance' : m.id === 'on-completion' ? 'बाकी भुगतान / On completion' : m.label;
      return `${hiLabel}: ${rupees(m.amount)}`;
    })
    .join('\n');
  const whatsapp = `ZABAAN LOCKED | ${telugu ? 'మాట ఖరారు' : 'ज़बान पक्की'}\n\n${native}\n\n${englishSummary(terms)}\n\n${milestoneLines}\n\nLocked: ${lockedAt}\nSHA-256: ${hash}`;

  const ownerDigits = normalizeIndianPhone(ownerPhone);
  const hasValidOwnerPhone = isValidIndianPhone(ownerDigits);
  const directWhatsappUrl = `https://wa.me/91${ownerDigits}?text=${encodeURIComponent(whatsapp)}`;
  const pickContactWhatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsapp)}`;
  const downloadFilename = receiptFilename(terms.contractorName || 'deal');

  const canShareReceiptFile = Boolean(
    receiptFile &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      (() => {
        try {
          return navigator.canShare({ files: [receiptFile] });
        } catch {
          return false;
        }
      })(),
  );

  // Recompute the digest of the stored payload (raw ISO timestamp included) and compare.
  async function verifyHash() {
    setHashCheck('checking');
    try {
      setHashCheck((await sha256(payload)) === hash ? 'verified' : 'altered');
    } catch {
      setHashCheck('unavailable');
    }
  }

  async function verify() {
    try {
      setVerification(
        (await sha256(payload)) === hash
          ? 'Verified — payload matches the SHA-256 proof.'
          : 'Mismatch — the payload does not match.',
      );
    } catch {
      setVerification('Verification unavailable in this browser.');
    }
  }

  function handleShareReceiptPhoto() {
    if (!receiptFile || !canShareReceiptFile) return;
    setExportError('');
    // Call navigator.share directly inside the tap handler with files ONLY
    // so iOS Safari preserves user-gesture context and shows inline WhatsApp photo + Save Image.
    void navigator
      .share({ files: [receiptFile] })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (error instanceof Error && error.name === 'AbortError') return;
        setExportError('Sharing was cancelled or unavailable. You can save the receipt image below.');
      });
  }

  async function handleFallbackDownload(format: 'png' | 'pdf' = 'png') {
    if (!locked) return;
    setExportError('');
    try {
      await downloadReceipt(locked, tier, format);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Receipt export failed. Please try again.');
    }
  }

  return (
    <main className="px-5 pb-6 pt-6">
      <div className="mb-5 text-center">
        <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-accent text-primary">
          <CheckCheck className="size-6" />
        </div>
        <h1 className="text-2xl font-extrabold">A promise, made solid.</h1>
        <p className="mt-2 text-xs text-muted-foreground">Saved on your device. Ready to share.</p>
      </div>

      <article className="contract-card">
        <header className="bg-primary p-5 text-primary-foreground">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5" />
            <h2 className="text-[13px] font-bold">
              ZABAAN LOCKED | {telugu ? 'మాట ఖరారు' : 'ज़बान पक्की'}
            </h2>
          </div>
          <p className="mt-2 text-[10px] opacity-80">
            <time dateTime={timestamp}>{lockedAt}</time>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="proof"
              size="sm"
              className="text-[10px]"
              onClick={() => {
                setProofOpen(true);
                void verify();
              }}
            >
              <Fingerprint className="size-3" />
              {hash.slice(0, 14)}… <Copy className="size-3" />
              <span className="sr-only">Copy Hash &amp; Verify</span>
            </Button>
            <Button
              variant="proof"
              size="sm"
              className="text-[10px]"
              onClick={() => void verifyHash()}
              disabled={hashCheck === 'checking'}
            >
              <ShieldCheck className="size-3" />
              {hashCheck === 'checking' ? 'Verifying…' : 'Verify Hash'}
            </Button>
          </div>
          <div aria-live="polite">
            {hashCheck === 'verified' && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary-foreground px-2.5 py-1 text-[10px] font-semibold text-primary">
                ✓ Cryptographically verified on-device (0 bytes altered)
              </p>
            )}
            {hashCheck === 'altered' && (
              <p className="mt-3 inline-flex rounded-full bg-primary-foreground px-2.5 py-1 text-[10px] font-semibold text-destructive">
                ✗ Mismatch — this record was altered after locking
              </p>
            )}
            {hashCheck === 'unavailable' && (
              <p className="mt-3 text-[10px] opacity-90">
                Verification needs a secure HTTPS browser.
              </p>
            )}
          </div>
        </header>

        <div className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-[1px] text-muted-foreground">
              {terms.trade} contract
            </span>
            <span className="rounded-full bg-accent px-2 py-1 text-[9px] font-semibold text-primary">
              3/3 VERIFIED
            </span>
          </div>
          <div className="my-4 border-b pb-4">
            <span className="text-xs text-muted-foreground">
              Total value · {telugu ? 'మొత్తం' : 'कुल राशि'}
            </span>
            <p className="mt-1 font-display text-[32px] font-extrabold">{rupees(terms.totalAmount)}</p>
          </div>
          <p className="text-sm leading-7">{native}</p>
          <div className="mt-4 rounded-md border bg-muted/40 p-3">
            <span className="text-[10px] font-semibold uppercase tracking-[1px] text-muted-foreground">
              Your words · verbatim
            </span>
            <p className="mt-1.5 whitespace-pre-line break-words text-xs leading-5">{transcript}</p>
          </div>
          <dl className="mt-4 space-y-3 border-t pt-4 text-xs">
            {[
              ['Contractor', terms.contractorName],
              ['Work scope', displayScope(terms, transcript)],
              ['Materials owner', terms.materialOwner ?? (terms.materialsNotApplicable ? 'Service-only' : 'Not specified')],
              ['Finish by', formatDeadlineDisplay(terms.deadline, terms.resolvedDeadline)],
            ].map(([label, value]) => (
              <div key={label} className="grid grid-cols-[100px_1fr] gap-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>

          {/* Cryptographic Seal (SHA-256) + 1-Tap Tamper Verification */}
          <section className="mt-5 rounded-lg border border-primary/25 bg-accent/50 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-primary">
                  <Fingerprint className="size-4 shrink-0" />
                  Cryptographic Seal (SHA-256)
                </h3>
                <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
                  Digital fingerprint — altering even ₹1 breaks this seal.
                </p>
              </div>
            </div>
            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <code className="proof-code min-w-0 flex-1 break-all rounded border bg-card px-2.5 py-2 font-mono text-[11px] text-foreground">
                {hash}
              </code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-auto min-h-9 shrink-0 whitespace-normal border-primary/30 bg-card px-3 py-2 text-xs font-semibold text-primary hover:bg-accent"
                onClick={() => setTamperOpen(true)}
              >
                <ShieldAlert className="size-3.5" />
                Test Tamper / Verify Seal
              </Button>
            </div>
          </section>

          <Button
            variant="outline"
            className="mt-5 h-auto min-h-10 w-full whitespace-normal py-2 text-xs"
            onClick={() =>
              void refereeAudio(
                `${locked.id}-summary`,
                nativeAudioSummary(terms, language),
                englishAudioSummary(terms),
                language,
              )
            }
          >
            <Volume2 />
            {telugu ? 'తెలుగులో వినండి / Listen in Telugu' : 'हिंदी में सुनें / Listen in Hindi'}
          </Button>
          <VoiceIndicator />
        </div>

        <section className="border-t bg-muted/40 p-5">
          <h3 className="text-sm font-bold">Milestone UPI Payment Tracker</h3>
          <p className="mt-1 text-[10px] leading-4 text-muted-foreground">
            Payment status is marked by you, not verified by a bank.
          </p>
          <div className="mt-4 space-y-4">
            {terms.milestones.map((milestone, i) => (
              <div key={milestone.id} className="border-b pb-4 last:border-0 last:pb-0">
                <div className="flex items-center gap-3">
                  <span
                    className={`grid size-7 shrink-0 place-items-center rounded-full text-[10px] ${
                      milestone.status === 'Completed'
                        ? 'bg-accent text-primary'
                        : 'border bg-card text-muted-foreground'
                    }`}
                  >
                    {milestone.status === 'Completed' ? <Check className="size-3" /> : `0${i + 1}`}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-semibold">{milestone.label}</h4>
                    <p className="mt-0.5 text-sm font-bold">{rupees(milestone.amount)}</p>
                  </div>
                  <Button
                    variant={milestone.status === 'Pending' ? 'secondary' : 'soft'}
                    size="sm"
                    className="h-7 rounded-full text-[10px]"
                    onClick={() => advanceMilestone(milestone.id)}
                    aria-label={`Change ${milestone.label} status: ${milestone.status}`}
                  >
                    {milestone.status}
                  </Button>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="ml-10 mt-2 h-8 text-[10px]"
                  onClick={() => setPaying(milestone)}
                >
                  Pay {rupees(milestone.amount)} via UPI <QrCode className="size-3" />
                </Button>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[9px] leading-4 text-muted-foreground">
            Demo UPI ID: mestri@upi. Verify the recipient in your UPI app before paying.
          </p>
        </section>

      </article>
      <ReceiptFooter />
      <section className="mt-4 overflow-hidden rounded-lg border bg-card">
        <div className="px-4 py-3"><ReceiptTierControl /></div>
        {/* Pre-generated Receipt PNG Preview */}
        {receiptPreviewUrl && (
          <section className="border-t bg-card p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold">Locked Receipt Image (PNG)</h3>
              <span className="text-[10px] text-muted-foreground">Long-press to Save to Photos</span>
            </div>
            <img
              src={receiptPreviewUrl}
              alt="Zabaan Locked Receipt"
              className="w-full rounded-md border object-contain"
            />
          </section>
        )}
      </section>

      {/* Owner WhatsApp Number + Direct Sharing Actions */}
      <section className="mt-5 rounded-lg border bg-card p-3.5">
        <label htmlFor="locked-owner-phone" className="flex items-center gap-1.5 text-xs font-semibold">
          <Phone className="size-3.5 text-primary" />
          Owner / Customer WhatsApp Number <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <div className="mt-2 flex items-center gap-2">
          <span className="shrink-0 rounded-md border bg-muted px-2.5 py-2 text-sm font-semibold text-foreground">
            +91
          </span>
          <Input
            ref={ownerInputRef}
            id="locked-owner-phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="98765 43210"
            maxLength={14}
            className="h-10 min-w-0 flex-1 text-base"
            value={ownerPhone}
            onChange={(event) => {
              setOwnerPhone(normalizeIndianPhone(event.target.value));
              setOwnerPromptVisible(false);
            }}
          />
        </div>
        {hasValidOwnerPhone ? (
          <p className="mt-1.5 text-[11px] font-medium text-primary">
            Opens direct chat with {formatIndianPhone(ownerDigits)}
          </p>
        ) : ownerPromptVisible ? (
          <p className="mt-1.5 text-[11px] text-warning">
            Enter a 10-digit Indian mobile number above, or tap “Skip &amp; Pick Contact in WhatsApp” below.
          </p>
        ) : null}

        {hasValidOwnerPhone ? (
          <Button className="mt-3 h-12 w-full" asChild>
            <a href={directWhatsappUrl} target="_blank" rel="noreferrer">
              <MessageCircle /> Send Direct to Owner on WhatsApp
              <span className="sr-only"> (Share on WhatsApp)</span>
            </a>
          </Button>
        ) : (
          <>
            <Button
              type="button"
              className="mt-3 h-12 w-full"
              onClick={() => {
                setOwnerPromptVisible(true);
                ownerInputRef.current?.focus();
              }}
            >
              <MessageCircle /> Send Direct to Owner on WhatsApp
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="mt-1.5 h-9 w-full text-xs text-muted-foreground"
              asChild
            >
              <a href={pickContactWhatsappUrl} target="_blank" rel="noreferrer">
                Skip &amp; Pick Contact in WhatsApp
                <span className="sr-only"> (Share on WhatsApp)</span>
              </a>
            </Button>
          </>
        )}

        {canShareReceiptFile ? (
          <Button
            type="button"
            variant="outline"
            className="mt-2 h-auto min-h-11 w-full whitespace-normal py-2 text-xs"
            onClick={handleShareReceiptPhoto}
          >
            <Share2 /> Share Receipt Photo
          </Button>
        ) : receiptPreviewUrl ? (
          <Button
            variant="outline"
            className="mt-2 h-auto min-h-11 w-full whitespace-normal py-2 text-xs"
            asChild
          >
            <a href={receiptPreviewUrl} download={downloadFilename}>
              <Download /> Download PNG
            </a>
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="mt-2 h-auto min-h-11 w-full whitespace-normal py-2 text-xs"
            onClick={() => void handleFallbackDownload()}
          >
            <Download /> Download PNG
          </Button>
        )}

        <Button type="button" variant="outline" className="mt-2 min-h-11 w-full text-xs" onClick={() => void handleFallbackDownload('pdf')}>
          <Download /> Download PDF
        </Button>
        {exportError && (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {exportError}
          </p>
        )}
      </section>

      <Button variant="outline" className="mt-3 h-11 w-full" onClick={newDeal}>
        <Plus /> New Deal
      </Button>

      <Dialog open={proofOpen} onOpenChange={setProofOpen}>
        <DialogContent>
          <DialogTitle>Copy Hash &amp; Verify</DialogTitle>
          <DialogDescription>
            Your immutable agreement and its genuine SHA-256 proof. Payment tracking does not change
            the original agreement.
          </DialogDescription>
          <p className="text-xs font-medium text-primary">{verification}</p>
          <code className="proof-code min-w-0 break-all rounded border bg-card p-3 font-mono text-xs">
            {hash}
          </code>
          <CopyProof proof={`${hash}\n${payload}`} />
          <ProofSimulation payload={payload} hash={hash} />
          <details className="min-w-0">
            <summary className="cursor-pointer text-xs font-semibold">
              Canonical agreement payload
            </summary>
            <pre className="proof-code mt-3 min-w-0 max-w-full break-words whitespace-pre-wrap rounded border bg-card p-3 text-xs">
              {payload}
            </pre>
          </details>
        </DialogContent>
      </Dialog>

      <TamperVerifyDialog open={tamperOpen} onOpenChange={setTamperOpen} deal={locked} />
      <UpiPayDialog
        milestone={paying}
        contractor={terms.contractorName}
        onClose={() => setPaying(null)}
        onMarkPaid={(id) => setMilestoneStatus(id, 'Paid')}
      />
    </main>
  );
}
