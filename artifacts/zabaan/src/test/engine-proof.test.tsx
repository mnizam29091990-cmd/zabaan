import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { EngineProofDrawer } from '@/components/engine-proof';
import { TextFallback } from '@/components/app-overlays';
import { demoScenarios } from '@/data/demoScenarios';
import * as audio from '@/lib/audioEngine';
import { extractDealWithCloud, EXTRACT_DEAL_TIMEOUT_MS } from '@/lib/voiceClient';

const text = 'Painting total 22000 advance 5000 balance 17000';
let state: ReturnType<typeof useZabaan>;
function Probe() {
  state = useZabaan();
  return <><EngineProofDrawer /><TextFallback /></>;
}
async function mount() {
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ provider: 'sarvam', cloudSttAvailable: true, cloudTtsAvailable: true }));
  vi.stubGlobal('fetch', fetcher);
  const view = render(<ZabaanProvider><Probe /></ZabaanProvider>);
  await waitFor(() => expect(state.cloudSttAvailable).toBe(true));
  fetcher.mockClear();
  return { fetcher, ...view };
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('times cloud extraction, reports the router intent and copies only audit metadata', async () => {
  const { fetcher } = await mount();
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
  let now = 3;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  fetcher.mockImplementationOnce(async () => {
    now += 47.5;
    return Response.json({ fallback: false, extractionEngine: 'sarvam-105b', deal: {
      utteranceIntent: 'new_deal', detectedLanguage: 'en-IN', trade: 'painting', workScope: 'Private work',
      contractorName: 'Private name', total: 22000, advance: 5000, completion: 17000,
      materialsOwnership: 'homeowner', deadline: 'tomorrow',
    } });
  });
  await act(async () => state.processText(text));
  expect(state.proof).toEqual({ extractionEngine: 'sarvam-105b', fallbackReason: null, intent: 'new_deal', latencyMs: 47.5,
    financialMathVerified: true, istDeadlineResolved: true, sha256SealReady: !!window.crypto.subtle?.digest });
  fireEvent.click(screen.getByText('Engine Proof'));
  expect(screen.getByText('47.5 ms')).toBeVisible();
  fireEvent.click(screen.getByText('Copy Audit JSON'));
  await screen.findByText('Audit copied');
  expect(JSON.parse(writeText.mock.calls[0]![0])).toEqual(state.proof);
});

it('selects only audit metadata for manual copying when clipboard permission is denied', async () => {
  const { fetcher } = await mount();
  const writeText = vi.fn().mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'))
    .mockResolvedValueOnce(undefined);
  vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
  fetcher.mockResolvedValueOnce(new Response('private error detail', { status: 503 }));
  await act(async () => state.processText(text));
  expect(state.terms?.totalAmount).toBe(22000);
  fireEvent.click(screen.getByText('Engine Proof'));
  const copy = screen.getByText('Copy Audit JSON');
  fireEvent.click(copy);
  const field = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Audit JSON' });
  expect(screen.getByText(/Clipboard unavailable/)).toBeVisible();
  expect(field).toHaveFocus();
  expect(field.readOnly).toBe(true);
  const selected = () => field.value.slice(field.selectionStart, field.selectionEnd);
  expect(selected()).toBe(writeText.mock.calls[0]![0]);
  expect(JSON.parse(selected())).toEqual({
    extractionEngine: 'stage0-fallback', fallbackReason: 'http_503', latencyMs: expect.any(Number),
    intent: 'new_deal', financialMathVerified: true, istDeadlineResolved: false, sha256SealReady: false,
  });
  field.setSelectionRange(0, 0);
  fireEvent.click(field);
  expect(selected()).toBe(field.value);
  fireEvent.click(copy);
  await screen.findByText('Audit copied');
  expect(field).not.toBeInTheDocument();
});

it('includes the failed request in fallback latency and reports actual local parser output', async () => {
  const { fetcher } = await mount();
  let now = 10;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  fetcher.mockImplementationOnce(async () => {
    now += 113;
    return new Response('private error detail', { status: 503 });
  });
  await act(async () => state.processText(text));
  expect(state.terms?.totalAmount).toBe(22000);
  expect(state.proof).toMatchObject({ extractionEngine: 'stage0-fallback', fallbackReason: 'http_503', latencyMs: 113,
    intent: 'new_deal', financialMathVerified: true, istDeadlineResolved: false, sha256SealReady: false });
});

it('bypasses all API calls for offline turns and resets on a fresh mount without writing storage', async () => {
  const { fetcher, unmount } = await mount();
  const writes = vi.spyOn(Storage.prototype, 'setItem');
  fireEvent.click(screen.getByText('Engine Proof'));
  const toggle = screen.getByRole('switch');
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(toggle).toBeChecked();
  expect(screen.getByText('Offline Zero-API Simulation Active')).toBeVisible();
  await act(async () => state.processText(text));
  expect(state.terms?.totalAmount).toBe(22000);
  expect(state.proof).toMatchObject({ extractionEngine: 'stage0-fallback', fallbackReason: 'manual_offline' });
  expect(screen.getByText('manual_offline')).toBeVisible();
  await act(async () => state.processText('finish by tomorrow'));
  expect(state.proof?.intent).toBe('correction');
  expect(fetcher).not.toHaveBeenCalled();
  expect(writes).not.toHaveBeenCalled();
  unmount();
  await mount();
  expect(state.offline).toBe(false);
  expect(state.proof).toBeNull();
});

it('previews a demo and applies its voice fix without network or narration while offline', async () => {
  const { fetcher } = await mount();
  const demo = demoScenarios.find(scenario => scenario.id === 'vijayawada')!;
  const referee = vi.spyOn(audio, 'refereeAudio');
  const speak = vi.spyOn(audio, 'speak');
  fireEvent.click(screen.getByText('Engine Proof'));
  fireEvent.click(screen.getByRole('switch'));
  expect(state.offline).toBe(true);
  vi.useFakeTimers();

  act(() => state.playDemo(demo, true));
  expect(state.demoPlaying).toBe(true);
  expect(state.terms).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(state.demoPlaying).toBe(false);
  expect(state.terms).toMatchObject({ totalAmount: 22000, materialOwner: null });
  expect(state.proof).toMatchObject({ fallbackReason: 'manual_offline', intent: 'new_deal' });
  expect(fetcher).not.toHaveBeenCalled();
  expect(referee).not.toHaveBeenCalled();

  await act(async () => state.applyFix());
  expect(state.terms).toMatchObject({ totalAmount: 22000, materialOwner: 'Homeowner' });
  expect(state.transcript).toBe(`${demo.spoken}\n${demo.fix}`);
  expect(state.proof).toMatchObject({ fallbackReason: 'manual_offline', intent: 'correction' });
  expect(fetcher).not.toHaveBeenCalled();
  expect(referee).not.toHaveBeenCalled();
  expect(speak).not.toHaveBeenCalled();
});

it.each(['on-device', 'cloud-only', 'unavailable'])(
  'keeps offline voice private with %s recognition and restores cloud uploads when switched off',
  async support => {
    const start = vi.fn();
    let mic: Recognition;
    class Recognition {
      declare processLocally?: boolean;
      onresult?: (event: { results: { transcript: string }[][] }) => void;
      constructor() {
        mic = this;
        if (support === 'on-device') this.processLocally = false;
      }
      start() { start(this.processLocally); }
      stop() {}
    }
    vi.stubGlobal('SpeechRecognition', support === 'on-device' ? Recognition : undefined);
    vi.stubGlobal('webkitSpeechRecognition', support === 'cloud-only' ? Recognition : undefined);

    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [] });
    vi.stubGlobal('navigator', Object.create(navigator, { mediaDevices: { value: { getUserMedia } } }));
    vi.stubGlobal('MediaRecorder', class {
      static isTypeSupported() { return true; }
      state = 'inactive';
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      start() { this.state = 'recording'; }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob([new Uint8Array(512)]) });
        this.onstop?.();
      }
    });

    const { fetcher } = await mount();
    fireEvent.click(screen.getByText('Engine Proof'));
    const toggle = screen.getByRole('switch');
    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    await act(async () => state.startRecording());
    if (support === 'on-device') {
      expect(start).toHaveBeenCalledWith(true);
      expect(state.voiceStatus).toBe('listening');
      expect(toggle).toBeDisabled();
      act(() => mic.onresult?.({ results: [[{ transcript: text }]] }));
      expect(state.liveTranscript).toBe(text);
      await act(async () => state.stopRecording());
      expect(state.terms?.totalAmount).toBe(22000);
      expect(state.proof?.fallbackReason).toBe('manual_offline');
    } else {
      expect(start).not.toHaveBeenCalled();
      expect(state.recording).toBe(false);
      expect(screen.getByRole('dialog', { name: /Custom Text/ })).toBeVisible();
      act(() => state.setFallback(false));
    }
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();

    expect(toggle).toBeEnabled();
    fireEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    let finishTranscription!: (response: Response) => void;
    fetcher.mockReturnValueOnce(new Promise<Response>(resolve => {
      finishTranscription = resolve;
    }));
    await act(async () => state.startRecording());
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(state.voiceStatus).toBe('listening');
    expect(toggle).toBeDisabled();
    await act(async () => state.stopRecording());
    expect(fetcher).toHaveBeenCalledWith(expect.stringMatching(/api\/transcribe$/),
      expect.objectContaining({ method: 'POST', body: expect.any(FormData) }));
    expect(fetcher.mock.calls[0]![1].body.get('audio').size).toBe(512);
    expect(state.voiceStatus).toBe('transcribing');
    expect(toggle).toBeDisabled();
    await act(async () => finishTranscription(Response.json({ transcript: '' })));
    expect(state.voiceStatus).toBe('idle');
    expect(toggle).toBeEnabled();
    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
  },
);

it('distinguishes client timeout from provider timeout and drops arbitrary error details', async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn().mockImplementationOnce((_: string, init: RequestInit) => new Promise((_, reject) => {
    init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  }));
  vi.stubGlobal('fetch', fetcher);
  const turn = () => extractDealWithCloud({ transcript: text });
  const pending = turn();
  await vi.advanceTimersByTimeAsync(EXTRACT_DEAL_TIMEOUT_MS);
  expect(await pending).toMatchObject({ fallbackReason: 'timeout' });
  for (const reason of ['provider_timeout', 'private details']) {
    fetcher.mockResolvedValueOnce(Response.json({ fallback: true, fallbackReason: reason }));
    expect(await turn()).toMatchObject({ fallbackReason: reason === 'provider_timeout' ? reason : 'server_fallback' });
  }
});
