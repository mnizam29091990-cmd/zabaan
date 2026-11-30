import { webcrypto } from 'node:crypto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canonicalPayload, sha256 } from '@/lib/cryptoHash';
import { checkProof } from '@/lib/proof';
import { renderReceipt, receiptFilename } from '@/lib/receipt';
import { parseTranscript } from '@/lib/parser';
import { ProofSimulation } from '@/components/proof-simulation';
import { VoiceWaveform } from '@/components/voice-waveform';
import { AppHeader } from '@/components/app-overlays';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import type { SavedDeal } from '@/types/deal';

let deal: SavedDeal;
beforeEach(async () => {
 localStorage.clear(); vi.stubGlobal('crypto', webcrypto);
 const terms = parseTranscript('Ramesh garu, painting. Total 22000. Advance 5000. Balance 17000. Labour only. Sunday.', 'Painting');
 const transcript = 'Original spoken agreement'; const timestamp = '2026-11-29T06:00:00.000Z';
 const payload = canonicalPayload(terms, transcript, timestamp); const hash = await sha256(payload);
 deal = { id: hash.slice(0, 16), terms, transcript, timestamp, payload, hash, language: 'tenglish' };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('Reversible proof demo', () => {
 it('detects a 1000-rupee mutation and restores the original digest without changing the input', async () => {
  const before = JSON.stringify(deal);
  expect((await checkProof(deal.payload, deal.hash)).matches).toBe(true);
  const tampered = await checkProof(deal.payload, deal.hash, true);
  expect(tampered.matches).toBe(false); expect(tampered.computedHash).not.toBe(deal.hash);
  const expected = JSON.parse(deal.payload); expected.terms.totalAmount += 1000;
  expect(tampered.computedHash).toBe(await sha256(JSON.stringify(expected)));
  expect((await checkProof(deal.payload, deal.hash)).matches).toBe(true);
  expect(JSON.stringify(deal)).toBe(before);
 });
 it('shows mismatch, side-by-side hashes, and green restore while leaving localStorage untouched', async () => {
  localStorage.setItem('zabaan-deals-v1', JSON.stringify([deal]));
  const before = localStorage.getItem('zabaan-deals-v1');
  render(<ProofSimulation payload={deal.payload} hash={deal.hash} />);
  expect(screen.getByRole('button', { name: 'Simulate ₹1,000 Tamper' })).toHaveClass('w-full');
  fireEvent.click(screen.getByRole('button', { name: 'Simulate ₹1,000 Tamper' }));
  await screen.findByText('Integrity Mismatch Detected');
  expect(screen.getByRole('button', { name: 'Restore Original' })).toHaveClass('w-full');
  expect(screen.getByText('Original locked hash')).toBeInTheDocument();
  expect(screen.getByText('Recalculated hash')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Restore Original' }));
  await screen.findByText('✓ Cryptographically verified on-device (0 bytes altered)');
  expect(localStorage.getItem('zabaan-deals-v1')).toBe(before);
 });
});

function mountStorage() {
 let state: ReturnType<typeof useZabaan> | undefined;
 function Capture() { state = useZabaan(); return <AppHeader />; }
 const app = render(<ZabaanProvider><Capture /></ZabaanProvider>);
 return { ...app, state: () => { if (!state) throw new Error('State unavailable'); return state; } };
}
describe('Saved deals persistence and deletion', () => {
 it('hides the pill when no deals exist', () => {
  mountStorage(); expect(screen.queryByRole('button', { name: /Saved Deals/ })).not.toBeInTheDocument();
 });
 it('loads, reopens, and preserves Paid status across remounts', async () => {
  localStorage.setItem('zabaan-deals-v1', JSON.stringify([deal]));
  const first = mountStorage();
  fireEvent.click(screen.getByRole('button', { name: 'Saved Deals (1)' }));
  fireEvent.click(await screen.findByRole('button', { name: /Ramesh.*22,000/ }));
  act(() => { first.state().setMilestoneStatus('advance', 'Paid'); });
  expect(first.state().locked?.terms.milestones[0]?.status).toBe('Paid');
  first.unmount();
  const second = mountStorage();
  expect(second.state().saved[0]?.terms.milestones[0]?.status).toBe('Paid');
  fireEvent.click(screen.getByRole('button', { name: 'Saved Deals (1)' }));
  expect(screen.getByText('1 paid · 1 pending')).toBeInTheDocument();
 });
 it('cancels deletion, then deletes only the selected record and persists after remount', async () => {
  const other = { ...deal, id: 'another-deal', terms: { ...deal.terms, contractorName: 'Suresh' } };
  localStorage.setItem('zabaan-deals-v1', JSON.stringify([deal, other]));
  const first = mountStorage();
  fireEvent.click(screen.getByRole('button', { name: 'Saved Deals (2)' }));
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  fireEvent.click(screen.getByRole('button', { name: 'Delete deal with Ramesh' }));
  expect(first.state().saved).toHaveLength(2);
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Delete deal with Ramesh' }));
  expect(first.state().saved.map(d => d.id)).toEqual(['another-deal']);
  first.unmount();
  expect(mountStorage().state().saved.map(d => d.id)).toEqual(['another-deal']);
 });
 it('does not remove a deal from memory if storage fails', () => {
  localStorage.setItem('zabaan-deals-v1', JSON.stringify([deal]));
  const app = mountStorage();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage blocked'); });
  let success = true;
  act(() => { success = app.state().deleteDeal(deal.id); });
  expect(success).toBe(false); expect(app.state().saved).toHaveLength(1);
 });
});
describe('Native receipt export', () => {
 it('renders 1080 by 1350 with bilingual fields, milestone statuses, IST and integrity seal', async () => {
  const texts: string[] = [];
  const context = { fillRect: vi.fn(), fillText: (text: string) => texts.push(text), measureText: (text: string) => ({ width: text.length * 16 }), save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  const canvas = await renderReceipt(deal);
  expect([canvas.width, canvas.height]).toEqual([1080, 1350]);
  expect(texts.join(' ')).toContain('ZABAAN LOCKED | మాట ఖరారు');
  expect(texts.join(' ')).toMatch(/Ramesh.*₹22,000/);
  expect(texts.join(' ')).toContain('Materials owner: Homeowner');
  expect(texts.join(' ')).toContain('Advance: ₹5,000');
  expect(texts.join(' ')).toContain('IST');
  expect(texts.join(' ')).toContain(deal.hash.slice(0, 28));
  expect(receiptFilename('Ramesh / garu')).toBe('zabaan-receipt-Ramesh-garu.png');
 });
});
describe('Microphone level waveform lifecycle', () => {
 it('drives analyser bars and closes the audio graph and tracks on Stop', async () => {
  const stop = vi.fn(); const close = vi.fn().mockResolvedValue(undefined); const disconnect = vi.fn();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) } });
  vi.stubGlobal('AudioContext', class {
   state = 'running'; close = close;
   createAnalyser() { return { frequencyBinCount: 128, fftSize: 256, smoothingTimeConstant: 0, getByteFrequencyData: (data: Uint8Array) => data.fill(128) }; }
   createMediaStreamSource() { return { connect: vi.fn(), disconnect }; }
  });
  vi.stubGlobal('requestAnimationFrame', vi.fn().mockReturnValue(1));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const app = render(<VoiceWaveform active />);
  await waitFor(() => expect(app.container.querySelector('[data-live="true"]')).not.toBeNull());
  expect((app.container.querySelector('.voice-tick') as HTMLElement).style.height).toBe('15px');
  app.rerender(<VoiceWaveform active={false} />);
  expect(stop).toHaveBeenCalledOnce(); expect(disconnect).toHaveBeenCalledOnce(); expect(close).toHaveBeenCalledOnce();
 });
 it('releases tracks when recording ends even if permission resolves late', async () => {
  let grant: (stream: MediaStream) => void = () => {};
  const stop = vi.fn();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise<MediaStream>(resolve => { grant = resolve; }) } });
  vi.stubGlobal('AudioContext', class {});
  const app = render(<VoiceWaveform active />);
  app.rerender(<VoiceWaveform active={false} />);
  await act(async () => { grant({ getTracks: () => [{ stop }] } as unknown as MediaStream); });
  expect(stop).toHaveBeenCalledOnce();
 });
 it('keeps CSS fallback when microphone access is denied', async () => {
  const request = vi.fn().mockRejectedValue(new Error('Denied'));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: request } });
  vi.stubGlobal('AudioContext', class {});
  const app = render(<VoiceWaveform active />);
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(app.container.querySelectorAll('.voice-tick')).toHaveLength(7);
  expect(app.container.querySelector('[data-live]')).toBeNull();
 });
});
