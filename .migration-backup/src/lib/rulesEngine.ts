import { rupees, type DealTerms } from '@/types/deal';
export interface AuditCheck { id: 'math' | 'materials' | 'deadline'; title: string; passed: boolean; detail: string }
export function auditTerms(terms: DealTerms): AuditCheck[] {
  const sum = terms.milestones.reduce((total, m) => total + m.amount, 0);
  const mathPassed = terms.totalAmount > 0 && terms.milestones.length > 0 && sum === terms.totalAmount;
  const mathDetail = terms.totalAmount <= 0 ? 'No deal price detected yet. State total price and payment milestones.' : terms.milestones.length === 0 ? `Total ${rupees(terms.totalAmount)} noted, but advance and balance milestones were not stated.` : `${terms.milestones.map(m => rupees(m.amount)).join(' + ')} = ${rupees(sum)}${mathPassed ? '' : ` ≠ ${rupees(terms.totalAmount)}`}`;
  return [
    { id: 'math', title: 'Milestone math', passed: mathPassed, detail: mathDetail },
    { id: 'materials', title: 'Materials ownership', passed: terms.materialOwner !== null, detail: terms.materialOwner === 'Homeowner' ? 'Homeowner provides materials (Labor only)' : terms.materialOwner === 'Contractor' ? 'Contractor includes materials' : terms.materialOwner === 'Split' ? 'Both parties share materials' : 'Who pays for materials? Not stated.' },
    { id: 'deadline', title: 'Completion deadline', passed: Boolean(terms.deadline.trim()), detail: terms.deadline || 'Completion date not stated.' },
  ];
}
export const canLock = (terms: DealTerms) => auditTerms(terms).every(check => check.passed);
export const isMicCheck = (terms: DealTerms) => terms.totalAmount === 0 && terms.materialOwner === null && !terms.deadline.trim();
