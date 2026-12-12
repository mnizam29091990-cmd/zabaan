import { rupees, type DealTerms } from '@/types/deal';
import { formatDeadlineDisplay } from '@/lib/deadlineResolver';
export interface AuditCheck { id: 'math' | 'materials' | 'deadline'; title: string; passed: boolean; detail: string; note?: string }
export interface CalculatedRemainderNote { total: number; deducted: number; completion: number }
const calculatedRemainders = new WeakMap<DealTerms, CalculatedRemainderNote>();
export function markCalculatedRemainder(terms: DealTerms, note: CalculatedRemainderNote) {
  calculatedRemainders.set(terms, note);
}
export function getCalculatedRemainder(terms: DealTerms): CalculatedRemainderNote | undefined {
  return calculatedRemainders.get(terms);
}
export function auditTerms(terms: DealTerms): AuditCheck[] {
  const sum = terms.milestones.reduce((total, m) => total + m.amount, 0);
  const validMoney = Number.isFinite(terms.totalAmount) && terms.milestones.every(m => Number.isFinite(m.amount) && m.amount > 0);
  const mathPassed = validMoney && terms.totalAmount > 0 && terms.milestones.length > 0 && Math.round(sum * 100) === Math.round(terms.totalAmount * 100);
  const isSinglePaymentOnCompletion =
    mathPassed &&
    terms.milestones.length === 1 &&
    terms.milestones[0]?.id === 'on-completion';
  const mathDetail = !validMoney
    ? 'Please state valid positive payment amounts.'
    : terms.totalAmount <= 0
      ? (terms.milestones.length ? 'Payment amounts noted. Please state the total deal price.' : 'No deal price detected yet. State total price and payment milestones.')
      : terms.milestones.length === 0
        ? `Total ${rupees(terms.totalAmount)} noted, but advance and balance milestones were not stated.`
        : isSinglePaymentOnCompletion
          ? `${rupees(terms.milestones[0]!.amount)} on completion = ${rupees(sum)}`
          : `${terms.milestones.map(m => rupees(m.amount)).join(' + ')} = ${rupees(sum)}${mathPassed ? '' : ` ≠ ${rupees(terms.totalAmount)}`}`;
  const remainderNote = mathPassed ? calculatedRemainders.get(terms) : undefined;
  const mathNote = remainderNote && Math.round(remainderNote.total * 100) === Math.round(terms.totalAmount * 100)
    ? `remaining balance calculated from ${rupees(remainderNote.total)} − ${rupees(remainderNote.deducted)}`
    : undefined;
  const materialsPassed = terms.materialOwner !== null || terms.materialsNotApplicable === true;
  const materialsDetail =
    terms.materialsNotApplicable === true && terms.materialOwner === null
      ? 'Service-only deal (No materials needed)'
      : terms.materialOwner === 'Homeowner'
        ? 'Homeowner provides materials (Labour only)'
        : terms.materialOwner === 'Contractor'
          ? 'Contractor includes materials'
          : terms.materialOwner === 'Split'
            ? 'Both parties share materials'
            : 'Who pays for materials? Not stated.';
  return [
    { id: 'math', title: 'Milestone math', passed: mathPassed, detail: mathDetail, ...(mathNote ? { note: mathNote } : {}) },
    { id: 'materials', title: 'Materials ownership', passed: materialsPassed, detail: materialsDetail },
    { id: 'deadline', title: 'Completion deadline', passed: Boolean(terms.deadline.trim()), detail: terms.deadline.trim() ? formatDeadlineDisplay(terms.deadline, terms.resolvedDeadline) : 'Completion date not stated.' },
  ];
}
export const canLock = (terms: DealTerms) => auditTerms(terms).every(check => check.passed);
export const isMicCheck = (terms: DealTerms) => terms.totalAmount === 0 && terms.milestones.length === 0 && terms.materialOwner === null && !terms.deadline.trim()
  && terms.contractorName === 'Local Contractor'
  && !/paint|plumb|wiring|electrical|waterproof|civil work|పెయింటింగ్|ప్లంబింగ్|వైరింగ్|వాటర్|पेंटिंग|प्लंबिंग|वायरिंग/i.test(terms.scope);
