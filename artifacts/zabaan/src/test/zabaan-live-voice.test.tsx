import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import type { Recognition, SpeechResult } from '@/lib/microphone';
import { canLock } from '@/lib/rulesEngine';
import { demoScenarios } from '@/data/demoScenarios';
class MockRecognition implements Recognition {
 static current: MockRecognition | undefined;
 lang = ''; continuous = false; interimResults = false;
 onresult: ((event: { resultIndex?: number; results: ArrayLike<SpeechResult> }) => void) | null = null;
 onerror: ((event: { error: string }) => void) | null = null;
 onend: (() => void) | null = null;
 constructor() { MockRecognition.current = this; }
 start() {}
 stop() { this.onend?.(); }
 abort() { this.onend?.(); }
 hear(text: string) { this.onresult?.({ results: [{ isFinal: true, 0: { transcript: text } }] }); }
}
function setup() {
 localStorage.clear();
 vi.stubGlobal('Audio', class { play() { return Promise.reject(new Error('Optional MP3 absent')); } pause() {} removeAttribute() {} load() {} });
 vi.stubGlobal('webkitSpeechRecognition', MockRecognition);
 let current: ReturnType<typeof useZabaan> | undefined;
 function Capture() { current = useZabaan(); return null; }
 render(<ZabaanProvider><Capture /></ZabaanProvider>);
 return () => { if (!current) throw new Error('Context missing'); return current; };
}
function mic() { if (!MockRecognition.current) throw new Error('Mic missing'); return MockRecognition.current; }
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('Live voice clarification state', () => {
 it('Stop & Check Detail merges the exact native Sunday/material clarification and preserves ₹17,000', () => {
  const state = setup();
  const original = 'హాయ్ అండి పెయింటింగ్ టోటల్ 17,000 అడ్వాన్స్ 6,000 బ్యాలెన్స్ 11,000';
  const fix = 'సండే కల్లా. వచ్చేసి నేనే భరిస్తాను అంటే రమేష్ గారు భరిస్తారు. మెటీరియల్ మీదే. సండే కల్లా ఫినిష్ అయిపోతుంది.';
  act(() => state().processText(original));
  const scope = state().terms?.scope;
  act(() => state().startRecording());
  const browser = mic(); browser.stop = () => {};
  act(() => browser.hear(fix));
  expect(state().transcript).toBe(original);
  act(() => state().stopRecording());
  expect(state().terms).toMatchObject({ totalAmount: 17000, contractorName: 'రమేష్', materialOwner: 'Homeowner', deadline: 'Sunday', scope });
  expect(state().terms?.milestones.map(m => m.amount)).toEqual([6000, 11000]);
  expect(canLock(state().terms!)).toBe(true);
  expect(state().transcript).toBe(`${original}\n${fix}`);
 });
 it('replaces interim chunks by result index without repeating final text', () => {
  const state = setup(); act(() => state().startRecording());
  const result = (transcript: string, isFinal: boolean): SpeechResult => ({ isFinal, 0: { transcript } });
  act(() => mic().onresult?.({ resultIndex: 0, results: [result('Total twenty', false)] }));
  act(() => mic().onresult?.({ resultIndex: 0, results: [result('Total 22000.', true)] }));
  act(() => mic().onresult?.({ resultIndex: 1, results: [result('Total 22000.', true), result('Advance 5000.', false)] }));
  act(() => mic().onresult?.({ resultIndex: 1, results: [result('Total 22000.', true), result('Advance 5000.', true)] }));
  act(() => state().stopRecording());
  expect(state().transcript).toBe('Total 22000. Advance 5000.');
  expect(state().terms?.milestones.map(m => m.amount)).toEqual([5000, 17000]);
 });
 it('commits the latest interim once on Stop even if the browser never emits onend', () => {
  const state = setup(); act(() => state().startRecording());
  const browser = mic(); browser.stop = () => {};
  const end = browser.onend;
  act(() => browser.onresult?.({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: 'Total 22000. Sunday. Labour only.' } }] }));
  act(() => state().stopRecording());
  expect(state().transcript).toBe('Total 22000. Sunday. Labour only.');
  expect(state().recording).toBe(false);
  act(() => end?.());
  expect(state().transcript).toBe('Total 22000. Sunday. Labour only.');
 });
 it('gives unsupported browsers a Custom Text and Preset Demos fallback', () => {
  const state = setup(); vi.stubGlobal('webkitSpeechRecognition', undefined);
  act(() => state().startRecording());
  expect(state().error).toContain('Custom Text or Preset Demos');
  expect(state().micBlocked).toBe(true); expect(state().recording).toBe(false);
 });
 it('merges successive text fixes without erasing contractor, scope or payments', () => {
  const state = setup();
  act(() => state().processText('Ramesh garu, painting 2BHK. Total 22000, advance 5000.'));
  const original = state().terms;
  act(() => state().processText('Material maadhi.'));
  act(() => state().processText('By Sunday.'));
  expect(state().terms).toMatchObject({ contractorName: 'Ramesh', scope: original?.scope, totalAmount: 22000, materialOwner: 'Homeowner', deadline: 'Sunday' });
  expect(state().terms?.milestones.map(m => m.amount)).toEqual([5000, 17000]);
 });
 it('preserves work and contractor when the missing price is supplied later', () => {
  const state = setup();
  act(() => state().processText('Ramesh garu, painting 2BHK.'));
  const scope = state().terms?.scope;
  act(() => state().processText('Total 22000.'));
  expect(state().terms).toMatchObject({ contractorName: 'Ramesh', scope, totalAmount: 22000 });
 });
 it('keeps committed transcript intact during a recording and merges a corrected balance', () => {
  const state = setup(); const demo = demoScenarios[1]; if (!demo) throw new Error('Demo missing');
  act(() => state().playDemo(demo));
  const original = state().transcript;
  act(() => state().startRecording()); expect(mic().lang).toBe('te-IN');
  act(() => mic().hear('balance 12,000, Friday lopala'));
  expect(state().transcript).toBe(original); expect(state().liveTranscript).toContain('12,000');
  act(() => state().stopRecording());
  expect(state().terms?.totalAmount).toBe(18000); expect(state().terms?.milestones.map(m => m.amount)).toEqual([6000, 12000]);
  expect(state().transcript).toBe(`${original}\nbalance 12,000, Friday lopala`);
  const terms = state().terms; if (!terms) throw new Error('Terms missing'); expect(canLock(terms)).toBe(true);
 });
 it('replaces a mic-check utterance with a full deal instead of retaining it as work scope', () => {
  const state = setup();
  act(() => state().startRecording()); act(() => mic().hear('హలో నా మాట వినిపిస్తుందా')); act(() => state().stopRecording());
  expect(state().terms?.totalAmount).toBe(0);
  act(() => state().startRecording()); act(() => mic().hear('రమేష్ గారు పెయింటింగ్. మొత్తం 22 వేలు. అడ్వాన్స్ 5 వేలు. బ్యాలెన్స్ 17 వేలు. మెటీరియల్ మాది. ఆదివారం.')); act(() => state().stopRecording());
  expect(state().terms?.totalAmount).toBe(22000); expect(state().terms?.scope).toContain('పెయింటింగ్'); expect(state().transcript).not.toContain('హలో');
 });
 it('does not commit a cancelled recording when a demo replaces it', () => {
  const state = setup(); act(() => state().startRecording()); act(() => mic().hear('Total 99999'));
  const demo = demoScenarios[0]; if (!demo) throw new Error('Demo missing');
  act(() => state().playDemo(demo));
  expect(state().terms?.totalAmount).toBe(22000); expect(state().transcript).toBe(demo.spoken); expect(state().recording).toBe(false);
 });
 it('retains the current deal when permission is refused and leaves text fallback accessible', () => {
  const state = setup(); act(() => state().processText('Total 22000. Advance 5000. Balance 17000. Sunday.'));
  act(() => state().startRecording()); act(() => mic().onerror?.({ error: 'not-allowed' })); act(() => mic().onend?.());
  expect(state().micBlocked).toBe(true); expect(state().recording).toBe(false); expect(state().terms?.totalAmount).toBe(22000); expect(state().fallback).toBe(false);
  act(() => state().setFallback(true)); expect(state().fallback).toBe(true);
 });
});
