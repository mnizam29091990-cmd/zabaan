import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import type { Recognition, SpeechResult } from '@/lib/microphone';
import { canLock } from '@/lib/rulesEngine';
import { demoScenarios } from '@/data/demoScenarios';
class MockRecognition implements Recognition {
 static current: MockRecognition | undefined;
 lang = ''; continuous = false; interimResults = false;
 onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null = null;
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
