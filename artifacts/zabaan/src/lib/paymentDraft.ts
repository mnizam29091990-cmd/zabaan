import type { DealTerms, Milestone } from '@/types/deal';
import { markCalculatedRemainder } from './rulesEngine';

// Draft provenance is shared across cloud, fallback and inline edits, never serialized.
export interface Evidence { inferredTotal: boolean; inferred: Set<string>; percent?: number }
export const evidence = new WeakMap<DealTerms, Evidence>();
export const inferredBalance = (terms?: DealTerms) => Boolean(terms && evidence.get(terms)?.inferred.has('on-completion'));

export function balanceDraft(terms: DealTerms, source: Evidence, derive: boolean) {
  if (derive) {
    terms.milestones = terms.milestones.filter(m => m.id !== 'on-completion');
    source.inferred.delete('on-completion');
    const deducted = terms.milestones.reduce((sum, m) => sum + Math.round(m.amount * 100), 0);
    const remainder = Math.round(terms.totalAmount * 100) - deducted;
    if (remainder > 0) {
      const completion = remainder / 100;
      terms.milestones.push({ id: 'on-completion', label: 'On completion', amount: completion, status: 'Pending' });
      source.inferred.add('on-completion');
      if (deducted > 0) markCalculatedRemainder(terms, { total: terms.totalAmount, deducted: deducted / 100, completion });
    }
  }
  evidence.set(terms, source);
}

export function mergePayments(terms: DealTerms, previous: DealTerms | undefined, delta: {
  advance: number | null; midWork: number | null; completion: number | null; completionIsRelativeRemainder?: boolean;
}) {
  const inferred = new Set(evidence.get(previous ?? terms)?.inferred);
  const milestones: Milestone[] = previous?.milestones.map(m => ({ ...m })) ?? [];
  function put(id: string, label: string, amount: number | null) {
    if (amount == null) return;
    inferred.delete(id);
    const existing = milestones.find(m => m.id === id);
    if (existing) existing.amount = amount;
    else milestones.push({ id, label, amount, status: 'Pending' });
  }
  const mid = milestones.find(m => m.id !== 'advance' && m.id !== 'on-completion');
  put('advance', 'Advance', delta.advance);
  put(mid?.id ?? 'mid-work', 'Mid-work', delta.midWork);
  put('on-completion', 'On completion', delta.completion);
  const rank = (m: Milestone) => m.id === 'advance' ? 0 : m.id === 'on-completion' ? 2 : 1;
  terms.milestones = milestones.sort((a,b) => rank(a) - rank(b));
  const singleAdvance = milestones.length === 1 && milestones[0]?.id === 'advance';
  const derive = delta.completion == null && (delta.completionIsRelativeRemainder === true ||
    inferredBalance(previous) || !milestones.length || singleAdvance);
  balanceDraft(terms, { inferred, inferredTotal: false }, derive);
}
