import { describe, expect, it } from 'vitest';
import { normalizeSpeech, parseTranscript } from '@/lib/parser';
import { auditTerms, canLock } from '@/lib/rulesEngine';
import { canonicalPayload } from '@/lib/cryptoHash';
import { upiUri } from '@/lib/display';
import { nativeAuditPrompt } from '@/lib/bilingual';

const amounts = (text: string) => parseTranscript(text, 'Painting').milestones.map(m => m.amount);
describe('Currency normalization and exclusions', () => {
 it.each([
  ['₹ 22,000', 22000], ['Rs. 22000', 22000], ['INR 1,20,000', 120000], ['22,000/-', 22000],
  ['22000 rupees', 22000], ['₹ 2000', 2000], ['2000 rupees', 2000], ['2.5k', 2500], ['5k', 5000], ['22 thousand', 22000],
  ['22 hazaar', 22000], ['22 hajar', 22000], ['22 हज़ार', 22000], ['22 हजार', 22000],
  ['22 vela', 22000], ['22 వేలు', 22000], ['22 వేల', 22000], ['1.5 lakh', 150000], ['1.5 lakhs', 150000], ['1.5 lac', 150000],
  ['twenty two thousand', 22000], ['pachis hazaar', 25000], ['iravai vela', 20000],
 ])('detects %s as %i rupees', (text, price) => {
  const terms = parseTranscript(`Total ${text}.`, 'Painting');
  expect(terms.totalAmount).toBe(price);
  expect(terms.milestones.map(m => m.amount)).toEqual([price]);
 });
 it.each(['1BHK', '2BHK', '3BHK', '2 bathrooms', '3 rooms', '2 coats', '4 days', '2 weeks', '500 sqft', '10 bags', '20 litres', 'by 15th', '28 Nov', '2026', '9876543210', '30%'])('does not treat %s as money', text => {
  const terms = parseTranscript(text, 'Painting');
  expect(terms.totalAmount).toBe(0); expect(terms.milestones).toEqual([]);
 });
 it('keeps non-price numbers out of a real deal', () => {
  const terms = parseTranscript('Ramesh garu, 2BHK, 2 bathrooms, 3 rooms, 2 coats, 500 sqft, 10 bags, 20 litres. Total ₹ 22,000. Advance 5k. In 3 days, by 28 Nov 2026. Phone 9876543210.', 'Painting');
  expect(terms.totalAmount).toBe(22000);
  expect(terms.milestones.map(m => m.amount)).toEqual([5000, 17000]);
 });
 it('only normalizes spoken counts when they have price context', () => {
  expect(normalizeSpeech('two rooms and three coats')).toBe('two rooms and three coats');
  expect(normalizeSpeech('total twenty two thousand')).toContain('22000');
 });
 it.each([
  ['one', 1], ['ninety', 90], ['ek', 1], ['do', 2], ['teen', 3], ['chaar', 4], ['paanch', 5],
  ['das', 10], ['pandrah', 15], ['bees', 20], ['pachis', 25], ['tees', 30], ['chaalis', 40], ['pachaas', 50],
  ['oka', 1], ['rendu', 2], ['moodu', 3], ['naalugu', 4], ['aidu', 5], ['padi', 10],
  ['iravai', 20], ['mupphai', 30], ['nalabhai', 40], ['yabhai', 50],
 ])('recognizes price word %s', (word, value) => {
  expect(parseTranscript(`Total ${word} thousand`, 'Painting').totalAmount).toBe(Number(value) * 1000);
 });
});
describe('Milestone roles, inference, and explicit corrections', () => {
 it.each(['total', 'final', 'full', 'deal', 'package', 'quote', 'estimate', 'rate', 'cost', 'budget', 'mottam', 'mottham', 'poora', 'kul'])('recognizes total cue %s', cue => {
  expect(parseTranscript(`${cue} 20000, advance 5000`, 'Painting').totalAmount).toBe(20000);
 });
 it.each(['advance', 'token', 'booking', 'initial', 'upfront', 'first', 'ippudu', 'mundu', 'abhi', 'pehle', 'starting'])('recognizes advance cue %s', cue => {
  expect(amounts(`total 20000, ${cue} 5000`)).toEqual([5000, 15000]);
 });
 it.each(['balance', 'remaining', 'rest', 'after', 'completion', 'later', 'work ayyaka', 'taruvatha', 'kaam ke baad', 'baad mein', 'last'])('recognizes balance cue %s', cue => {
  expect(amounts(`total 20000, advance 5000, ${cue} 14000`)).toEqual([5000, 14000]);
 });
 it('infers total from advance and balance', () => {
  const terms = parseTranscript('Advance 5000, balance 17000.', 'Painting');
  expect(terms.totalAmount).toBe(22000); expect(terms.milestones.map(m => m.amount)).toEqual([5000, 17000]);
 });
 it('computes percentage advance and residual balance', () => {
  expect(amounts('Total 20,000, 30% advance')).toEqual([6000, 14000]);
  expect(amounts('Total 20,000, 100% advance')).toEqual([20000]);
  expect(auditTerms(parseTranscript('Total 20,000, 120% advance', 'Painting'))[0]?.passed).toBe(false);
 });
 it('supports a single-price deal with only one positive completion milestone', () => {
  const terms = parseTranscript('2BHK painting 22,000 by Sunday. Labour only.', 'Painting');
  expect(terms.totalAmount).toBe(22000); expect(terms.milestones).toEqual([{ id: 'on-completion', label: 'On completion', amount: 22000, status: 'Pending' }]);
  expect(canLock(terms)).toBe(true);
  expect(canonicalPayload(terms, 'raw words', '2026-11-29T00:00:00.000Z')).not.toMatch(/NaN|undefined|"amount":0/);
 });
 it('never repairs an explicitly mismatched balance', () => {
  const terms = parseTranscript('Total 18000, advance 6000, balance 10000.', 'Painting');
  expect(terms.milestones.map(m => m.amount)).toEqual([6000, 10000]);
  expect(auditTerms(terms)[0]?.passed).toBe(false);
 });
 it('lets the latest same-role correction win, including amount-first corrections', () => {
  expect(amounts('Total 18000. Advance 6000, taruvatha 10000. Sorry, balance 12000.')).toEqual([6000, 12000]);
  expect(amounts('Total 22000. Advance 6000. Actually 5000 advance.')).toEqual([5000, 17000]);
  expect(parseTranscript('Total 22000, actually total 24000, advance 5000', 'Painting').totalAmount).toBe(24000);
 });
 it('preserves explicit fields while recomputing only inferred fields during clarification', () => {
  const original = parseTranscript('Suresh, waterproofing. Total 18000. Advance 6000.', 'Civil Work');
  const fixed = parseTranscript('Material needhe. Friday.', 'Civil Work', original);
  expect(fixed).toMatchObject({ contractorName: 'Suresh', scope: original.scope, totalAmount: 18000, materialOwner: 'Contractor', deadline: 'Friday' });
  expect(fixed.milestones.map(m => m.amount)).toEqual([6000, 12000]);
  const corrected = parseTranscript('Actually 5000 advance.', 'Civil Work', fixed);
  expect(corrected.milestones.map(m => m.amount)).toEqual([5000, 13000]);
  expect(original.milestones.map(m => m.amount)).toEqual([6000, 12000]);
 });
 it('can add advance to a previously single-price deal', () => {
  const original = parseTranscript('Total 22000.', 'Painting');
  expect(parseTranscript('Advance 5000.', 'Painting', original).milestones.map(m => m.amount)).toEqual([5000, 17000]);
 });
 it('does not mistake a finish-by deadline for a payment role', () => {
  expect(amounts('Painting 22000 finish by Sunday.')).toEqual([22000]);
 });
 it.each([0, NaN, Infinity, -500])('rejects unsafe payment amount %s before hashing or making a UPI link', amount => {
  const terms = parseTranscript('Total 22000.', 'Painting');
  terms.milestones[0]!.amount = amount;
  expect(canLock(terms)).toBe(false);
  expect(() => canonicalPayload(terms, 'raw', '2026-11-29T00:00:00.000Z')).toThrow();
  expect(() => upiUri('mestri@upi', 'Ramesh', amount, 'Advance')).toThrow();
 });
});
describe('Entities in live deals', () => {
 it.each(['Ramesh garu', 'Suresh bhai', 'Ravi anna', 'Sharma ji', 'Suresh,', 'to Ramesh', 'with Ramesh', 'for Ramesh'])('extracts contractor from %s', prefix => {
  expect(parseTranscript(`${prefix} painting total 22000.`, 'Painting').contractorName).toBe(prefix.split(/[ ,]/)[0]!.match(/^(to|with|for)$/) ? 'Ramesh' : prefix.split(/[ ,]/)[0]);
 });
 it.each(['Total', 'Advance', 'Balance', 'Material', 'Sorry', 'Hello', 'Hi', 'Please', 'Actually'])('excludes %s as a contractor', word => {
  expect(parseTranscript(`${word}, painting.`, 'Painting').contractorName).toBe('Local Contractor');
 });
  it.each(['material maadhi', 'homeowner buys paint', 'owner brings materials', 'paint mera', 'mera paint', 'without material', 'labour only', 'सिर्फ मजदूरी'])('recognizes homeowner phrase %s', phrase => {
  expect(parseTranscript(phrase, 'Painting').materialOwner).toBe('Homeowner');
 });
  it.each(['material needhe', 'contractor brings paint', 'with material', 'including material', 'material included', 'paint thekedar', 'material ke saath'])('recognizes contractor phrase %s', phrase => {
  expect(parseTranscript(phrase, 'Painting').materialOwner).toBe('Contractor');
 });
  it.each(['homeowner', 'owner', 'client', 'मेरा', 'मेरा बात', 'हमारा', 'मैं', 'my', 'I', 'hum denge', 'contractor', 'aapka', 'tumhara'])('does not infer materials ownership from generic mention %s', phrase => {
   expect(parseTranscript(phrase, 'Painting').materialOwner).toBeNull();
  });
 it.each(['today', 'tomorrow', 'Sunday', 'Saturday', 'next week', 'this weekend', 'in 3 days', 'within 4 days', 'repu', 'ellundi', 'ee varam', 'kal', 'parso', 'agle hafte', 'by 15th'])('recognizes deadline %s', phrase => {
  expect(parseTranscript(phrase, 'Painting').deadline).not.toBe('');
 });
 it('does not infer materials from the exact Hindi self-correction mic-check transcript', () => {
  const terms = parseTranscript(
   'Hello, समझ में आ रहा है ना मेरा बात? एक minute हिंदी में बोलूंगा। भैया, 2BHK painting ₹25,000, नहीं नहीं, ₹22,000 final। अभी ₹5,000 advance, Sunday ₹17,000।',
   'Painting',
  );
  expect(terms.totalAmount).toBe(22000);
  expect(terms.milestones.find(m => m.id === 'advance')?.amount).toBe(5000);
  expect(terms.milestones.find(m => m.id === 'on-completion')?.amount).toBe(17000);
  expect(terms.materialOwner).toBeNull();
  expect(terms.scope).toBe('2BHK Painting');
  expect(terms.scope).not.toContain('25,000');
  expect(terms.scope).not.toContain('नहीं नहीं');
  expect(terms.scope).not.toContain('₹22,000');

  const checks = auditTerms(terms);
  expect(checks.filter(check => check.passed)).toHaveLength(2);
  expect(checks.find(check => check.id === 'materials')?.passed).toBe(false);
  expect(canLock(terms)).toBe(false);
  expect(nativeAuditPrompt(terms, 'hinglish')).toContain('सामान कौन लाएगा');
 });
});
