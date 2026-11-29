import { describe, expect, it } from 'vitest';
import { demoScenarios } from '@/data/demoScenarios';
import { parseTranscript } from '@/lib/parser';
import { auditTerms, canLock } from '@/lib/rulesEngine';
import { canonicalPayload } from '@/lib/cryptoHash';

describe('Zabaan strict agreement gates', () => {
  it('blocks ₹22,000 painting until materials ownership is explicit', () => {
    const demo = demoScenarios[0]; if (!demo) throw new Error('Painting demo missing');
    const terms = parseTranscript(demo.spoken, demo.trade);
    expect(terms.totalAmount).toBe(22000);
    expect(terms.milestones.map(m => m.amount)).toEqual([5000, 17000]);
    expect(terms.materialOwner).toBeNull();
    expect(canLock(terms)).toBe(false);
    const fixed = parseTranscript(demo.fix, demo.trade, terms);
    expect(fixed.materialOwner).toBe('Homeowner');
    expect(canLock(fixed)).toBe(true);
  });
  it('catches both ₹2,000 math shortfall and missing waterproofing deadline', () => {
    const demo = demoScenarios[1]; if (!demo) throw new Error('Waterproofing demo missing');
    const terms = parseTranscript(demo.spoken, demo.trade);
    expect(terms.totalAmount).toBe(18000);
    expect(terms.milestones.map(m => m.amount)).toEqual([6000, 10000]);
    expect(auditTerms(terms).filter(c => !c.passed).map(c => c.id)).toEqual(['math', 'deadline']);
    expect(canLock(terms)).toBe(false);
    const fixed = parseTranscript(demo.fix, demo.trade, terms);
    expect(fixed.milestones.map(m => m.amount)).toEqual([6000, 12000]);
    expect(fixed.deadline).toBe('Friday Evening');
    expect(canLock(fixed)).toBe(true);
  });
  it('keeps all three electrical milestones and requires materials', () => {
    const demo = demoScenarios[2]; if (!demo) throw new Error('Wiring demo missing');
    const terms = parseTranscript(demo.spoken, demo.trade);
    expect(terms.milestones.map(m => m.amount)).toEqual([10000, 15000, 10000]);
    expect(terms.totalAmount).toBe(35000);
    expect(terms.deadline).toBe('Next Wednesday');
    expect(canLock(terms)).toBe(false);
    expect(canLock(parseTranscript(demo.fix, demo.trade, terms))).toBe(true);
  });
  it('uses a single completion milestone but never infers materials or a deadline', () => {
    const terms = parseTranscript('Ravi, plumbing total 10000.', 'Plumbing');
    expect(terms.materialOwner).toBeNull(); expect(terms.deadline).toBe(''); expect(terms.milestones.map(m => m.amount)).toEqual([10000]);
    expect(auditTerms(terms).filter(c => !c.passed).map(c => c.id)).toEqual(['materials', 'deadline']);
    expect(canLock(terms)).toBe(false);
  });
  it('parses arbitrary English terms and patches the balance without changing the total', () => {
    const terms = parseTranscript('Ravi, plumbing. Total 12000. Contractor provides materials. Advance 4000, balance 7000. Finish by Saturday.', 'Plumbing');
    expect(canLock(terms)).toBe(false);
    const patched = parseTranscript('Balance 8000 after completion.', 'Plumbing', terms);
    expect(patched.totalAmount).toBe(12000); expect(patched.milestones.map(m => m.amount)).toEqual([4000, 8000]); expect(canLock(patched)).toBe(true);
  });
  it('canonicalizes payload keys deterministically and includes transcript and timestamp', () => {
    const terms = parseTranscript('Total 12000', 'Painting');
    const payload = canonicalPayload(terms, 'spoken words', '2026-11-27T18:28:00.000Z');
    expect(JSON.parse(payload)).toMatchObject({ terms: { totalAmount: 12000 }, transcript: 'spoken words', timestamp: '2026-11-27T18:28:00.000Z' });
    expect(canonicalPayload({ ...terms, scope: 'changed' }, 'spoken words', '2026-11-27T18:28:00.000Z')).not.toBe(payload);
  });
  it('normalizes Telugu digits and explicit native materials ownership', () => {
    const terms = parseTranscript('ప్లంబింగ్. మొత్తం ౧౨౦౦౦. అడ్వాన్స్ ౪౦౦౦, బ్యాలెన్స్ ౮౦౦౦. మెటీరియల్ మాది. శనివారం.', 'Plumbing');
    expect(terms.totalAmount).toBe(12000);
    expect(terms.milestones.map(m => m.amount)).toEqual([4000, 8000]);
    expect(terms.materialOwner).toBe('Homeowner');
    expect(terms.deadline).toBe('Saturday');
    expect(canLock(terms)).toBe(true);
  });
});