import { describe, expect, it } from 'vitest';
import { normalizeSpeech, parseTranscript } from '@/lib/parser';
import { auditTerms, canLock, isMicCheck } from '@/lib/rulesEngine';
import { nativeAudioSummary } from '@/lib/bilingual';
import { microphoneMessage } from '@/lib/microphone';

describe('Multiscript spoken amounts', () => {
 it.each([
  ['22 వేలు', '22000'], ['22k', '22000'], ['22 हज़ार', '22000'], ['5 वेలు', '5000'],
  ['1 లక్ష', '100000'], ['1 lakh', '100000'], ['1 लाख', '100000'], ['వెయ్యి', '1000'], ['వేయి', '1000'],
  ['ఐదు వేలు', '5000'], ['పది వేలు', '10000'], ['పదిహేడు వేలు', '17000'], ['ఇరవై రెండు వేలు', '22000'],
  ['पांच हज़ार', '5000'], ['पाँच हज़ार', '5000'], ['ఐదు వేల', '5000'], ['दस हज़ार', '10000'], ['₹२२,०००', '22000'], ['₹౨౨,౦౦౦', '22000'],
 ])('normalizes %s', (input, expected) => expect(normalizeSpeech(input).trim()).toBe(expected));
 it.each([
  'రమేష్ గారు పెయింటింగ్. మొత్తం ఇరవై రెండు వేలు. అడ్వాన్స్ ఐదు వేలు, బ్యాలెన్స్ పదిహేడు వేలు. మెటీరియల్ మాది. ఆదివారం.',
  'रमेश भैया पेंटिंग। कुल बाईस हज़ार। एडवांस पांच हज़ार, बाकी सत्रह हज़ार। सामग्री हम देंगे। रविवार तक।',
  'Ramesh garu painting. Total 22k. Advance 5k, balance 17k. Material maade. Sunday lopala.',
  'Ramesh sir painting. Final 22000. Advance 5000. Remaining 17000. Labour only. Sunday.',
 ])('locks equivalent ₹22,000 deals: %s', input => {
  const terms = parseTranscript(input, 'Painting');
  expect(terms.totalAmount).toBe(22000); expect(terms.milestones.map(m => m.amount)).toEqual([5000, 17000]);
  expect(terms.materialOwner).toBe('Homeowner'); expect(canLock(terms)).toBe(true);
 });
 it('supports amount-first milestones and a final price after the keyword', () => {
  const terms = parseTranscript('టోటల్ 22 వేలు ఫైనల్. 5 వేలు అడ్వాన్స్. 17 వేలు బ్యాలెన్స్. మెటీరియల్ తో. రేపు.', 'Painting');
  expect(terms.totalAmount).toBe(22000); expect(terms.milestones.map(m => m.amount)).toEqual([5000, 17000]); expect(canLock(terms)).toBe(true);
 });
 it('does not confuse a room count with an earlier deal price', () => {
  const terms = parseTranscript('Paint 2 rooms. Final 22000. Advance 5000. Balance 17000.', 'Painting');
  expect(terms.totalAmount).toBe(22000); expect(terms.milestones.map(m => m.amount)).toEqual([5000, 17000]);
 });
 it('keeps an uncued deal price and flags mismatched explicit payment amounts', () => {
  expect(parseTranscript('22000. Advance 5000. Balance 17000.', 'Painting').totalAmount).toBe(22000);
  const mismatch = parseTranscript('22000. Advance 5000. Balance 16000.', 'Painting');
  expect(mismatch.totalAmount).toBe(22000); expect(auditTerms(mismatch)[0]?.passed).toBe(false);
 });
 it('keeps three Hindi electrical payment stages separate', () => {
  const terms = parseTranscript('कुल 35 हज़ार। अभी 10 हज़ार। वायरिंग के बाद 15 हज़ार। खत्म होने पर 10 हज़ार। मटेरियल के साथ। अगले हफ्ते।', 'Electrical');
  expect(terms.milestones.map(m => m.amount)).toEqual([10000, 15000, 10000]); expect(canLock(terms)).toBe(true);
 });
 it('merges only spoken corrections without wiping the prior deal', () => {
  const original = parseTranscript('Suresh garu waterproofing. Material needhe. Total 18000. Advance 6000. Balance 10000.', 'Civil Work');
  const patch = parseTranscript('balance 12,000, Friday lopala', 'Civil Work', original);
  expect(patch.totalAmount).toBe(18000); expect(patch.scope).toBe(original.scope); expect(patch.contractorName).toBe('Suresh');
  expect(patch.materialOwner).toBe('Contractor'); expect(patch.milestones.map(m => m.amount)).toEqual([6000, 12000]); expect(patch.deadline).toBe('Friday'); expect(canLock(patch)).toBe(true);
  expect(original.milestones.map(m => m.amount)).toEqual([6000, 10000]);
  expect(parseTranscript('మెటీరియల్ మాది', 'Civil Work', patch).materialOwner).toBe('Homeowner');
 });
 it.each(['మాది', 'మాదే', 'మాదె', 'మేము', 'లేబర్ మాత్రమే', 'only labour', 'हमारा', 'मेरा', 'सिर्फ लेबर'])('recognizes homeowner: %s', input => expect(parseTranscript(input, 'Painting').materialOwner).toBe('Homeowner'));
 it.each(['మీది', 'మీదే'])('recognizes owner buying materials: %s', input => expect(parseTranscript(input, 'Painting').materialOwner).toBe('Homeowner'));
 it.each(['నీదే', 'మెటీరియల్ తో', 'with material', 'included', 'आपका', 'तुम्हारा', 'मटेरियल के साथ'])('recognizes contractor: %s', input => expect(parseTranscript(input, 'Painting').materialOwner).toBe('Contractor'));
 it.each(['ఎల్లుండి', 'వచ్చే వారం', '5 రోజుల్లో లోపల', 'कल', 'परसों', 'अगले हफ्ते', '5 दिन तक', 'tomorrow', 'next week', '5 days lopala', 'by 28/11/2026'])('keeps an explicit deadline: %s', input => expect(parseTranscript(input, 'Painting').deadline).not.toBe(''));
 it('never treats boundary words alone as a completion date', () => expect(parseTranscript('లోపల lopala तक tak', 'Painting').deadline).toBe(''));
 it('extracts names before honorifics or a leading comma', () => {
  expect(parseTranscript('హలో నా మాట వినిపిస్తుందా', 'Painting').contractorName).toBe('Local Contractor');
  expect(parseTranscript('Ramesh Kumar garu, paint this house.', 'Painting').contractorName).toBe('Ramesh Kumar');
  expect(parseTranscript('రమేష్ గారు, పెయింటింగ్.', 'Painting').contractorName).toBe('రమేష్');
  expect(parseTranscript('Ravi, plumbing.', 'Plumbing').contractorName).toBe('Ravi');
 });
});
describe('No-price and microphone guards', () => {
 it('classifies non-deal speech without presenting zero-price math', () => {
  const terms = parseTranscript('హలో నా మాట వినిపిస్తుందా', 'Painting');
  expect(isMicCheck(terms)).toBe(true); expect(canLock(terms)).toBe(false);
  expect(auditTerms(terms)[0]?.detail.includes('₹0')).toBe(false);
 });
 it('turns a price without payment milestones into a single completion payment', () => {
  const terms = parseTranscript('Total 22000', 'Painting');
  expect(terms.totalAmount).toBe(22000); expect(terms.milestones.map(m => m.amount)).toEqual([22000]); expect(isMicCheck(terms)).toBe(false); expect(auditTerms(terms)[0]?.passed).toBe(true);
 });
 it('keeps native audio summaries in the selected language', () => {
  const terms = parseTranscript('Total 22000. Advance 5000. Balance 17000. Material maadhi. Sunday.', 'Painting');
  expect(nativeAudioSummary(terms, 'tenglish')).toContain('మొత్తం 22000 రూపాయలు');
  expect(nativeAudioSummary(terms, 'hinglish')).toContain('कुल 22000 रुपये');
 });
 it('provides distinct permission, no-speech and connection recovery guidance', () => {
  expect(new Set(['not-allowed', 'no-speech', 'network'].map(microphoneMessage)).size).toBe(3);
 });
});
