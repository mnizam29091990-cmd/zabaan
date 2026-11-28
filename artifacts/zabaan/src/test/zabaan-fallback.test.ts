import { afterEach, describe, expect, it, vi } from 'vitest';
import { refereeAudio, speak, stopAudio, getVoiceLabel } from '@/lib/audioEngine';
import { nativeAudioSummary, englishAudioSummary, nativeAuditPrompt, englishAuditPrompt } from '@/lib/bilingual';
import { romanize } from '@/lib/transliterate';
import { parseTranscript } from '@/lib/parser';
import type { DealTerms, Language } from '@/types/deal';

const scripts = /[\u0c00-\u0c7f\u0900-\u097f]/;
const terms: DealTerms = { contractorName: 'రమేష్', homeownerName: 'Homeowner', trade: 'Painting', scope: 'గోడ పెయింటింగ్', totalAmount: 22000, materialOwner: null, deadline: 'ఆదివారం', milestones: [{ id: 'advance', label: 'Advance', amount: 5000, status: 'Pending' }, { id: 'on-completion', label: 'Balance', amount: 17000, status: 'Pending' }] };
function mockSpeech(lang: string) {
 const output = vi.fn();
 vi.stubGlobal('speechSynthesis', { getVoices: () => [{ lang }], speak: output, cancel: vi.fn() });
 vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} });
 return output;
}
afterEach(() => { stopAudio(); vi.unstubAllGlobals(); });
describe('English speech fallback', () => {
 it('transliterates names, dates, conjuncts and numbers without dropping the words', () => {
  expect(romanize('రమేష్')).toBe('ramesh');
  expect(romanize('ఆదివారం')).toBe('aadivaaram');
  expect(romanize('रमेश रविवार')).toBe('ramesh ravivaar');
  expect(romanize('క్ష १२३ ౧౨౩')).toBe('ksha 123 123');
 });
 it.each<Language>(['tenglish', 'hinglish'])('speaks full %s locked summary and audit with English fallback', async language => {
  const output = mockSpeech('en-IN');
  const deal = language === 'hinglish' ? { ...terms, contractorName: 'रमेश', scope: 'दीवार पेंटिंग', deadline: 'रविवार' } : terms;
  const summary = englishAudioSummary(deal);
  await refereeAudio(undefined, nativeAudioSummary(deal, language), summary, language);
  const utterance = output.mock.calls[0]![0];
  expect(utterance.text).not.toMatch(scripts);
  expect(utterance.text).toContain('ramesh');
  expect(utterance.text).toContain('Zabaan locked. ramesh will complete');
  expect(utterance.text).toContain('Materials by not specified. Finish by Sunday.');
  expect(utterance.text).not.toMatch(/cheyyalsina|ka kaam|Oka nimisham|Ek minute/);
  expect(utterance.text).toContain('Advance 5000 rupees, balance 17000 rupees');
  expect(utterance.lang).toBe('en-IN');
  expect(getVoiceLabel()).toBe('English audio fallback (use Edge or mobile for native Telugu/Hindi voice)');
  const alert = englishAuditPrompt(deal);
  await refereeAudio(undefined, nativeAuditPrompt(deal, language), alert, language);
  expect(output.mock.calls[1]![0].text).not.toMatch(scripts);
  expect(output.mock.calls[1]![0].text).toBe('One moment. Who will provide the materials, the homeowner or the contractor? Please confirm.');
 });
 it.each(['te-IN', 'hi-IN'])('preserves native text only with matching %s voice', async locale => {
  const output = mockSpeech(locale);
  const text = locale === 'te-IN' ? 'రమేష్ ఆదివారం' : 'रमेश रविवार';
  await speak(text, locale, 'Romanized fallback');
  expect(output.mock.calls[0]![0].text).toBe(text);
 });
 it('transliterates live text without an explicit fallback on English voices', async () => {
  const output = mockSpeech('en-US');
  await speak('రమేష్ ఆదివారం रमेश रविवार', 'te-IN');
  expect(output.mock.calls[0]![0].text).not.toMatch(scripts);
  expect(output.mock.calls[0]![0].text).toContain('ramesh');
 });
});
describe('English summaries', () => {
 it('uses the requested locked summary template', () => {
  expect(englishAudioSummary({ ...terms, contractorName: 'Ramesh', scope: 'painting two rooms', materialOwner: 'Homeowner', deadline: 'Sunday' })).toBe(
   'Zabaan locked. Ramesh will complete painting two rooms. Materials by homeowner. Finish by Sunday. Total 22000 rupees. Advance 5000 rupees, balance 17000 rupees.',
  );
 });
 it('explains mismatched math and missing deadlines with concrete amounts', () => {
  const alert = englishAuditPrompt({ ...terms, totalAmount: 24000, deadline: '' });
  expect(alert).toContain('payments add up to 22000 rupees, but the total is 24000 rupees');
  expect(alert).toContain('Please state when the work must be completed.');
 });
 it('distinguishes missing price from missing milestones', () => {
  expect(englishAuditPrompt({ ...terms, totalAmount: 0 })).toContain('Please state the total price and payment milestones.');
  expect(englishAuditPrompt({ ...terms, milestones: [] })).toContain('The total is 22000 rupees. Please state the advance and balance payments.');
 });
});
describe('Comma-led contractor names', () => {
 it.each(['Suresh', 'రమేష్', 'रमेश', 'Suresh Kumar'])('extracts %s without an honorific', name => {
  expect(parseTranscript(`${name}, rendu bathrooms waterproofing cheyyali.`, 'Civil Work').contractorName).toBe(name);
 });
 it.each(['Total', 'Advance', 'Sorry', 'Material', 'Hello', 'Hi', 'Please'])('excludes %s as a contractor', word => {
  expect(parseTranscript(`${word}, rendu bathrooms waterproofing cheyyali.`, 'Civil Work').contractorName).toBe('Local Contractor');
 });
});
