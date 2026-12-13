import { BadgeCheck } from 'lucide-react';
import { useZabaan } from '@/context/zabaan-context';
import { receiptFooter } from '@/lib/sponsorMatcher';

export function ReceiptTierControl() {
  const { tier, setTier } = useZabaan();
  return <div role="group" aria-label="Receipt tier preview" className="flex items-center justify-between gap-2">
    <span className="text-xs font-semibold">Receipt preview</span>
    <div className="inline-flex rounded-full border bg-muted p-0.5">
      {(['Free', 'Pro'] as const).map(option => <button key={option} type="button" aria-pressed={tier === option}
        onClick={() => setTier(option)} className="h-8 min-w-14 rounded-full px-3 text-xs font-semibold text-muted-foreground aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm">
        {option}
      </button>)}
    </div>
  </div>;
}

export function ReceiptFooter() {
  const { locked, tier } = useZabaan();
  if (!locked) return null;
  const { label, text } = receiptFooter(locked, tier);
  return <div aria-live="polite" className="mt-4">
    {label ? <aside className="rounded-lg border bg-card/70 px-4 py-3">
      <p className="text-[9px] font-bold tracking-[0.13em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-xs leading-5">{text}</p>
    </aside> : <p className="flex items-center justify-center gap-1.5 py-1 text-[11px] font-medium text-primary"><BadgeCheck size={15} />{text}</p>}
  </div>;
}
