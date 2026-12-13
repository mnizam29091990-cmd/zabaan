import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { EngineProofDrawer } from '@/components/engine-proof';
import { extractDealWithCloud, EXTRACT_DEAL_TIMEOUT_MS } from '@/lib/voiceClient';

const text = 'Painting total 22000 advance 5000 balance 17000';
let state: ReturnType<typeof useZabaan>;
function Probe() {
  state = useZabaan();
  return <EngineProofDrawer />;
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
