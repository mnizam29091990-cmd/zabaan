import { useState } from 'react';
import { ChevronRight, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useZabaan } from '@/context/zabaan-context';
import { rupees } from '@/types/deal';

export function SavedDealsDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
 const { saved, reopen, deleteDeal } = useZabaan(); const [error, setError] = useState('');
 return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="w-[90%] overflow-y-auto">
  <SheetTitle>Saved Deals <span className="text-primary">({saved.length})</span></SheetTitle>
  <SheetDescription className="mt-2">Your promises, kept on this device. Deleting removes this device’s saved copy.</SheetDescription>
  {error && <p role="alert" className="mt-3 text-xs text-destructive">{error}</p>}
  <div className="mt-6 space-y-3">{saved.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">No promises locked yet.</p> : saved.map(deal => {
   const paid = deal.terms.milestones.filter(m => m.status !== 'Pending').length;
   return <article key={deal.id} className="min-w-0 rounded-lg border bg-card p-4">
    <Button variant="ghost" className="h-auto w-full min-w-0 flex-col items-stretch gap-3 whitespace-normal p-0 text-left hover:bg-transparent" onClick={() => { reopen(deal); onOpenChange(false); }}>
     <div className="flex items-center justify-between"><span className="rounded bg-accent px-2 py-1 text-[10px] text-primary">{deal.terms.trade}</span><ChevronRight className="size-4" /></div>
     <h3 className="break-words text-sm font-bold">{deal.terms.contractorName} · {rupees(deal.terms.totalAmount)}</h3>
     <p className="break-words text-xs text-muted-foreground">{deal.terms.scope}</p>
     <progress aria-label="Paid milestones" className="h-1.5 w-full accent-primary" value={paid} max={deal.terms.milestones.length} />
     <p className="text-[10px] text-muted-foreground">{paid} paid · {deal.terms.milestones.length - paid} pending</p>
    </Button>
    <Button variant="ghost" size="sm" className="mt-2 h-8 text-[10px] text-destructive" aria-label={`Delete deal with ${deal.terms.contractorName}`} onClick={() => {
     if (!window.confirm(`Delete the saved deal with ${deal.terms.contractorName}? This removes its local copy and cannot be undone.`)) return;
     setError(deleteDeal(deal.id) ? '' : 'Could not delete this deal. Your saved copy is unchanged.');
    }}><Trash2 className="size-3" />Delete</Button>
   </article>;
  })}</div>
 </SheetContent></Sheet>;
}
