import { useEffect, useRef, useState } from 'react';
import { RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { sha256 } from '@/lib/cryptoHash';
import { rupees, type MaterialOwner, type SavedDeal } from '@/types/deal';

interface EditableFields {
  totalAmount: number;
  contractorName: string;
  scope: string;
  materialOwner: MaterialOwner | null;
  deadline: string;
}

function readOriginalFields(payload: string, fallback: SavedDeal): EditableFields {
  try {
    const parsed = JSON.parse(payload) as { terms?: Partial<EditableFields> };
    return {
      totalAmount: parsed.terms?.totalAmount ?? fallback.terms.totalAmount,
      contractorName: parsed.terms?.contractorName ?? fallback.terms.contractorName,
      scope: parsed.terms?.scope ?? fallback.terms.scope,
      materialOwner: parsed.terms?.materialOwner ?? fallback.terms.materialOwner,
      deadline: parsed.terms?.deadline ?? fallback.terms.deadline,
    };
  } catch {
    return {
      totalAmount: fallback.terms.totalAmount,
      contractorName: fallback.terms.contractorName,
      scope: fallback.terms.scope,
      materialOwner: fallback.terms.materialOwner,
      deadline: fallback.terms.deadline,
    };
  }
}

export function TamperVerifyDialog({
  open,
  onOpenChange,
  deal,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deal: SavedDeal;
}) {
  const original = readOriginalFields(deal.payload, deal);
  const [fields, setFields] = useState<EditableFields>(original);
  const [currentHash, setCurrentHash] = useState<string>(deal.hash);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  useEffect(() => {
    if (open) {
      setFields(readOriginalFields(deal.payload, deal));
      setCurrentHash(deal.hash);
      setError('');
    }
  }, [open, deal.id, deal.payload, deal.hash]);

  useEffect(() => {
    if (!open) return;
    const id = ++requestId.current;
    let candidate = deal.payload;
    try {
      const copy = JSON.parse(deal.payload);
      if (copy?.terms) {
        copy.terms.totalAmount = fields.totalAmount;
        copy.terms.contractorName = fields.contractorName;
        copy.terms.scope = fields.scope;
        copy.terms.materialOwner = fields.materialOwner;
        copy.terms.deadline = fields.deadline;
        candidate = JSON.stringify(copy);
      }
    } catch {
      candidate = deal.payload;
    }

    sha256(candidate)
      .then((digest) => {
        if (requestId.current === id) {
          setCurrentHash(digest);
          setError('');
        }
      })
      .catch(() => {
        if (requestId.current === id) {
          setError('Verification unavailable. Please open this app over HTTPS.');
        }
      });
  }, [open, deal.payload, fields]);

  const matches = currentHash === deal.hash;
  const quickTamperAmount = original.totalAmount === 22000 ? 18000 : Math.max(1000, original.totalAmount - 4000);

  function restoreOriginal() {
    setFields(readOriginalFields(deal.payload, deal));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Test Tamper / Verify Seal</DialogTitle>
        <DialogDescription>
          Edit any field below to simulate tampering in memory. Your saved deal is never modified.
        </DialogDescription>

        <div aria-live="polite">
          {matches ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md border border-primary/30 bg-accent p-3 text-xs font-semibold text-primary"
            >
              <ShieldCheck className="size-4 shrink-0" />
              <span>VERIFIED — Original deal intact (0 bytes altered)</span>
            </div>
          ) : (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs font-bold text-destructive"
            >
              <ShieldAlert className="size-4 shrink-0" />
              <span>TAMPERED — Hash Mismatch</span>
            </div>
          )}
        </div>

        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="tamper-total" className="font-semibold text-foreground">
              Total Amount (₹)
            </label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[11px]"
              onClick={() => setFields((prev) => ({ ...prev, totalAmount: quickTamperAmount }))}
            >
              Try {rupees(quickTamperAmount)}
            </Button>
          </div>
          <Input
            id="tamper-total"
            type="number"
            inputMode="decimal"
            min="0"
            className="h-10 text-base"
            value={Number.isFinite(fields.totalAmount) ? fields.totalAmount : ''}
            onChange={(event) =>
              setFields((prev) => ({
                ...prev,
                totalAmount: Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : 0,
              }))
            }
          />

          <div>
            <label htmlFor="tamper-contractor" className="font-semibold text-foreground">
              Contractor
            </label>
            <Input
              id="tamper-contractor"
              className="mt-1 h-10 text-base"
              value={fields.contractorName}
              onChange={(event) => setFields((prev) => ({ ...prev, contractorName: event.target.value }))}
            />
          </div>

          <div>
            <label htmlFor="tamper-scope" className="font-semibold text-foreground">
              Work scope
            </label>
            <Input
              id="tamper-scope"
              className="mt-1 h-10 text-base"
              value={fields.scope}
              onChange={(event) => setFields((prev) => ({ ...prev, scope: event.target.value }))}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="tamper-materials" className="font-semibold text-foreground">
                Materials
              </label>
              <select
                id="tamper-materials"
                className="mt-1 h-10 w-full rounded-md border bg-card px-2 text-base"
                value={fields.materialOwner ?? ''}
                onChange={(event) =>
                  setFields((prev) => ({
                    ...prev,
                    materialOwner: (event.target.value || null) as MaterialOwner | null,
                  }))
                }
              >
                <option value="Homeowner">Homeowner</option>
                <option value="Contractor">Contractor</option>
                <option value="Split">Split</option>
              </select>
            </div>
            <div>
              <label htmlFor="tamper-deadline" className="font-semibold text-foreground">
                Finish by
              </label>
              <Input
                id="tamper-deadline"
                className="mt-1 h-10 text-base"
                value={fields.deadline}
                onChange={(event) => setFields((prev) => ({ ...prev, deadline: event.target.value }))}
              />
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}

        <div className="grid min-w-0 gap-2 rounded-md border bg-muted/40 p-3 text-xs">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Expected SHA-256
            </p>
            <code className="proof-code mt-1 block break-all font-mono text-[11px] text-primary">
              {deal.hash}
            </code>
          </div>
          <div className="min-w-0 border-t pt-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Current SHA-256
            </p>
            <code
              className={`proof-code mt-1 block break-all font-mono text-[11px] ${
                matches ? 'text-primary' : 'text-destructive font-semibold'
              }`}
            >
              {currentHash}
            </code>
          </div>
        </div>

        <Button
          type="button"
          variant={matches ? 'outline' : 'default'}
          className="h-10 w-full text-xs"
          onClick={restoreOriginal}
        >
          <RotateCcw className="size-3.5" /> Restore Original Deal
        </Button>
      </DialogContent>
    </Dialog>
  );
}
