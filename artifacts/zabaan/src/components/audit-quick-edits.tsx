import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useZabaan } from '@/context/zabaan-context';

export function ContractorEdit() {
 const { terms, updateDraft, busy } = useZabaan(); const [editing, setEditing] = useState(false);
 if (!terms) return null;
 return <div className="mt-2 flex min-w-0 items-center gap-1">
  <Button variant="ghost" size="sm" className="h-7 px-1 text-[10px] text-muted-foreground" aria-label="Edit contractor name" aria-expanded={editing} disabled={busy} onClick={() => setEditing(!editing)}><Pencil className="size-3" />{editing ? 'Done' : 'Edit contractor'}</Button>
  {editing && <Input aria-label="Contractor name" className="h-8 min-w-0 flex-1 text-xs" autoFocus value={terms.contractorName === 'Local Contractor' ? '' : terms.contractorName} placeholder="Local Contractor" maxLength={100} onChange={event => updateDraft({ contractorName: event.target.value || 'Local Contractor' })} />}
 </div>;
}

export function AuditQuickEdits({ row }: { row: 'math' | 'materials' | 'deadline' }) {
 const { terms, updateDraft, busy } = useZabaan(); const [editingAmounts, setEditingAmounts] = useState(false);
 if (!terms) return null;
 const pill = 'h-auto min-h-7 max-w-full whitespace-normal rounded-full px-2 py-1 text-[9px] leading-4 aria-[pressed=false]:hover:bg-muted';
 if (row === 'math') {
  const changeAmount = (id: string, label: string, amount: number) => {
   const next = terms.milestones.map(m => ({ ...m }));
   const milestone = next.find(m => m.id === id);
   if (milestone) milestone.amount = amount;
   else next.push({ id, label, amount, status: 'Pending' });
   updateDraft({ milestones: next });
  };
  return <div className="mt-2">
   <Button variant="ghost" size="sm" className="h-7 px-1 text-[10px] text-muted-foreground" aria-label="Edit amounts" aria-expanded={editingAmounts} disabled={busy} onClick={() => setEditingAmounts(!editingAmounts)}><Pencil className="size-3" />{editingAmounts ? 'Done' : 'Edit'}</Button>
   {editingAmounts && <fieldset className="mt-2 grid min-w-0 grid-cols-3 gap-2" disabled={busy}><legend className="sr-only">Edit payment amounts in rupees</legend>
    {[
     { label: 'Total', value: terms.totalAmount, onChange: (amount: number) => updateDraft({ totalAmount: amount }) },
     { label: 'Advance', value: terms.milestones.find(m => m.id === 'advance')?.amount, onChange: (amount: number) => changeAmount('advance', 'Advance', amount) },
     { label: 'Balance', value: terms.milestones.find(m => m.id === 'on-completion')?.amount, onChange: (amount: number) => changeAmount('on-completion', 'On completion', amount) },
    ].map(field => <label key={field.label} className="min-w-0 text-[10px] text-muted-foreground">{field.label}<Input type="number" inputMode="decimal" min="0" step="0.01" aria-label={`${field.label} amount`} className="mt-1 h-8 min-w-0 px-1 text-xs" value={field.value ?? ''} onChange={event => field.onChange(Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : 0)} /></label>)}
   </fieldset>}
  </div>;
 }
 if (row === 'materials') return <div className="mt-2 flex min-w-0 flex-wrap gap-1.5">
  <Button className={pill} size="sm" variant={terms.materialOwner === 'Homeowner' ? 'soft' : 'outline'} aria-pressed={terms.materialOwner === 'Homeowner'} disabled={busy} onClick={() => updateDraft({ materialOwner: 'Homeowner' })}>Owner buys (Labour only)</Button>
  <Button className={pill} size="sm" variant={terms.materialOwner === 'Contractor' ? 'soft' : 'outline'} aria-pressed={terms.materialOwner === 'Contractor'} disabled={busy} onClick={() => updateDraft({ materialOwner: 'Contractor' })}>Contractor includes</Button>
 </div>;
 return <div className="mt-2 min-w-0">
  <div className="flex flex-wrap gap-1.5">{['Tomorrow', 'This Sunday', 'In 3 Days', 'In 7 Days'].map(value => <Button key={value} className={pill} size="sm" variant={terms.deadline === value ? 'soft' : 'outline'} aria-pressed={terms.deadline === value} disabled={busy} onClick={() => updateDraft({ deadline: value })}>{value}</Button>)}</div>
  <Input aria-label="Completion deadline" placeholder="Or type a short deadline…" className="mt-2 h-8 min-w-0 text-xs" maxLength={100} disabled={busy} value={terms.deadline} onChange={event => updateDraft({ deadline: event.target.value })} />
 </div>;
}
