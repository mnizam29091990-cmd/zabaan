import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseTranscript, normalizeSpeech } from '@/lib/parser';
import { normalizeNativeScript } from '@/lib/native-script';
import { moneyMentions } from '@/lib/money';
import { auditTerms, canLock } from '@/lib/rulesEngine';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { DealAudit } from '@/components/deal-audit';
import { nativeAudioSummary } from '@/lib/bilingual';

const initial = 'హాయ్ అండి పెయింటింగ్ టోటల్ 17,000 అడ్వాన్స్ 6,000 బ్యాలెన్స్ 11,000';
const followup = 'సండే కల్లా. వచ్చేసి నేనే భరిస్తాను అంటే రమేష్ గారు భరిస్తారు. మెటీరియల్ మీదే. సండే కల్లా ఫినిష్ అయిపోతుంది.';
const apartment = 'హలో. ఈ త్రీ బి హెచ్ కె అపార్ట్మెంట్ అన్నది సో దానికి పెయింటింగ్ వేయించాలి. టోటల్ కాస్ట్ రెండు 17,000 అవుతుంది. ఇంట్లో ట్వెల్వ్ 1000. ఇప్పుడు ఇచ్చేయండి. మీరే తెచ్చుకోండి నేను ఓన్లీ లేబర్ ప్రొవైడ్ చేస్తాను';
const prices = (text: string) => parseTranscript(text, 'Painting');
const amounts = (text: string) => prices(text).milestones.map(m => m.amount);
beforeEach(() => {
 localStorage.clear();
 vi.stubGlobal('Audio', class { play() { return Promise.reject(new Error('Optional audio absent')); } pause() {} load() {} removeAttribute() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Real native-script voice regressions', () => {
 it('parses the exact ₹17,000 utterance without using the greeting as a name or title', () => {
  const terms = prices(initial);
  expect(terms).toMatchObject({ totalAmount: 17000, contractorName: 'Local Contractor' });
  expect(terms.scope).not.toMatch(/హాయ్|అండి/);
  expect(terms.milestones.map(m => m.amount)).toEqual([6000, 11000]);
  expect(auditTerms(terms)[0]?.passed).toBe(true);
 });
 it('merges the exact Sunday/material self-correction without losing the amounts or scope', () => {
  const original = prices(initial); const next = parseTranscript(followup, 'Painting', original);
  expect(next).toMatchObject({ totalAmount: 17000, contractorName: 'రమేష్', materialOwner: 'Homeowner', deadline: 'Sunday', scope: original.scope });
  expect(next.milestones.map(m => m.amount)).toEqual([6000, 11000]);
  expect(auditTerms(next).filter(check => check.passed)).toHaveLength(3);
  expect(original.materialOwner).toBeNull();
 });
 it('parses the exact apartment/ట్వెల్వ్ 1000 utterance with inferred ₹5,000 balance', () => {
  const terms = prices(apartment);
  expect(terms).toMatchObject({ totalAmount: 17000, contractorName: 'Local Contractor', materialOwner: 'Homeowner', scope: '3BHK Apartment Painting' });
  expect(terms.milestones.map(m => m.amount)).toEqual([12000, 5000]);
  expect(auditTerms(terms)[0]?.passed).toBe(true);
 });
});
describe('Native normalization and amount sanity', () => {
 it('does not turn a Telugu work verb containing వేయి into a bogus ₹1,000 amount', () => {
  expect(normalizeSpeech('పెయింటింగ్ వేయించాలి')).toBe('పెయింటింగ్ వేయించాలి');
  expect(prices('పెయింటింగ్ వేయించాలి').totalAmount).toBe(0);
 });
 it.each(['11,000', '11, 000', '11 వేలు', '11 thousand', 'ట్వెల్వ్ 1000', 'ట్వెల్వ్ . 1000', 'ఎలెవన్ వేలు', 'సెవెంటీన్ thousand', 'ఫైవ్ thousand', 'సిక్స్ thousand', 'నైన్టీ thousand', 'ఇరవై నాలుగు వేలు', 'पचास हजार', 'उनचास हज़ार'])('does not split the amount %s', text => {
  const normalized = normalizeSpeech(`total ${text}`);
  const value = prices(`టోటల్ ${text}`).totalAmount;
  expect(value).toBeGreaterThanOrEqual(5000);
  expect(moneyMentions(normalized).filter(m => m.kind === 'total')).toHaveLength(1);
 });
 it('ignores small fragments but preserves small explicitly currency-prefixed milestones and percentages', () => {
  expect(amounts('Total 2 17000, advance 6000, balance 11000')).toEqual([6000, 11000]);
  expect(amounts('Total 1000, advance ₹50, balance 950')).toEqual([50, 950]);
  expect(amounts('Total 1000, advance Rs 50, balance 950')).toEqual([50, 950]);
  expect(amounts('Total 10000, 30% advance')).toEqual([3000, 7000]);
 });
 it('recovers a corrupted total but never hides a genuine explicitly conflicting total', () => {
  expect(prices('Total 11, advance 6000, balance 11000').totalAmount).toBe(17000);
  expect(prices('Total ₹11, advance 6000, balance 11000').totalAmount).toBe(17000);
  expect(prices('Total 200, advance 6000, balance 11000').totalAmount).toBe(17000);
  const conflict = prices('Total 18000, advance 6000, balance 11000');
  expect(conflict.totalAmount).toBe(18000); expect(auditTerms(conflict)[0]?.passed).toBe(false);
 });
 it('deduplicates repeated totals without undoing later same-role corrections', () => {
  expect(prices('Total 17000 total 17000 advance 6000 balance 11000').totalAmount).toBe(17000);
  expect(moneyMentions('total 17000 total 17000').filter(m => m.kind === 'total')).toHaveLength(1);
  expect(prices('Total 17000, total 18000, actually total 17000').totalAmount).toBe(17000);
 });
 it.each(['హాయ్ అండి', 'హలో అండి', 'నమస్తే అండి', 'హలో', 'హాయ్', 'నమస్తే', 'నమస్కారం', 'అండి', 'సారీ', 'సో', 'हेलो जी', 'नमस्ते जी', 'हेलो', 'नमस्ते', 'हाय', 'hello', 'hi', 'hey'])('strips the greeting %s before entity extraction', greeting => {
  expect(normalizeNativeScript(`${greeting}. Ramesh garu, painting.`)).toBe('Ramesh garu, painting.');
  expect(prices(`${greeting}. Ramesh garu, painting.`).contractorName).toBe('Ramesh');
 });
 it.each(['రమేష్ గారు', 'రమేష్ అన్న', 'రమేష్ భాయ్', 'रमेश जी', 'रमेश भाई'])('extracts a native contractor from %s', name => {
  expect(prices(`హలో. ${name} painting.`).contractorName).toBe(name.split(' ')[0]);
 });
 it.each(['మెటీరియల్ మీదే', 'మెటీరియల్ మీది', 'మీదే', 'మీరే తెచ్చుకోండి', 'మీరు తెచ్చుకోండి', 'నేను ఓన్లీ లేబర్', 'ఓన్లీ లేబర్', 'లేబర్ మాత్రమే', 'మెటీరియల్ మాది', 'మాది', 'labour only', 'only labour', 'without material', 'सिर्फ लेबर', 'मटेरियल आपका'])('recognizes homeowner cue %s', text => expect(prices(text).materialOwner).toBe('Homeowner'));
 it.each(['మెటీరియల్ నాదే', 'నేనే భరిస్తాను', 'గారు భరిస్తారు', 'నేనే తెస్తాను', 'విత్ మెటీరియల్', 'మెటీరియల్ తో', 'with material', 'including material', 'मटेरियल के साथ'])('recognizes contractor cue %s', text => expect(prices(text).materialOwner).toBe('Contractor'));
 it('uses the last explicit ownership cue in either direction and across scripts', () => {
  expect(prices('with material. Actually labour only.').materialOwner).toBe('Homeowner');
  expect(prices('మాది. నేనే భరిస్తాను').materialOwner).toBe('Contractor');
  expect(prices('मटेरियल आपका। मटेरियल के साथ').materialOwner).toBe('Contractor');
 });
 it.each([['సండే కల్లా','Sunday'], ['సండే లోపల','Sunday'], ['ఆదివారం కల్లా','Sunday'], ['మండే','Monday'], ['సాటర్డే','Saturday'], ['రేపు','Tomorrow'], ['ఎల్లుండి','Day after tomorrow'], ['ఈరోజు','Today'], ['రవివార్','Sunday'], ['रविवार तक','Sunday'], ['कल','Tomorrow']])('normalizes deadline %s', (text, value) => {
  const terms = prices(text); expect(terms.deadline).toBe(value);
  expect(nativeAudioSummary(terms, 'tenglish')).not.toMatch(/[a-z]/i);
  expect(nativeAudioSummary(terms, 'hinglish')).not.toMatch(/[a-z]/i);
 });
});

function setup() {
 let current: ReturnType<typeof useZabaan> | undefined;
 function Capture() { current = useZabaan(); return <DealAudit />; }
 render(<ZabaanProvider><Capture /></ZabaanProvider>);
 return () => { if (!current) throw new Error('Missing draft'); return current; };
}
describe('Inline audit edits and merge state', () => {
 it('supports all inline fields, live audit transitions and preserves the original transcript', () => {
  const state = setup(); act(() => state().processText(initial));
  fireEvent.click(screen.getByRole('button', { name: 'Edit amounts' }));
  expect(screen.getByRole('spinbutton', { name: 'Total amount' })).toHaveValue(17000);
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Balance amount' }), { target: { value: '10000' } });
  expect(auditTerms(state().terms!)[0]?.passed).toBe(false);
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Advance amount' }), { target: { value: '7000' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Total amount' }), { target: { value: '18000' } });
  expect(auditTerms(state().terms!)[0]?.passed).toBe(false);
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Balance amount' }), { target: { value: '11000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Owner buys (Labour only)' }));
  for (const deadline of ['Tomorrow', 'This Sunday', 'In 3 Days', 'In 7 Days']) {
   fireEvent.click(screen.getByRole('button', { name: deadline })); expect(state().terms?.deadline).toBe(deadline);
  }
  fireEvent.change(screen.getByRole('textbox', { name: 'Completion deadline' }), { target: { value: 'Friday afternoon' } });
  for (const deadline of ['Tomorrow', 'This Sunday', 'In 3 Days', 'In 7 Days']) expect(screen.getByRole('button', { name: deadline })).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Contractor includes' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit contractor name' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Contractor name' }), { target: { value: 'Ramesh' } });
  expect(state().terms).toMatchObject({ contractorName: 'Ramesh', materialOwner: 'Contractor', deadline: 'Friday afternoon', totalAmount: 18000 });
  expect(screen.getByText('3/3 passed')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Both Parties Confirm & Lock Zabaan' })).toBeEnabled();
  expect(state().transcript).toBe(initial);
 });
 it('merges immediately successive utterances without stale state and does not mutate earlier drafts', () => {
  const state = setup();
  act(() => { state().processText(initial); state().processText(followup); });
  expect(canLock(state().terms!)).toBe(true);
  expect(state().transcript).toBe(`${initial}\n${followup}`);
  const before = state().terms;
  act(() => state().updateDraft({ contractorName: 'Ramesh' }));
  expect(before?.contractorName).toBe('రమేష్');
  act(() => state().processText('Friday.'));
  expect(state().terms).toMatchObject({ contractorName: 'Ramesh', totalAmount: 17000, deadline: 'Friday' });
 });
});
