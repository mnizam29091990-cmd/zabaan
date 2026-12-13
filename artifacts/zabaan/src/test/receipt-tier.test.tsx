import { webcrypto } from 'node:crypto';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LockedCard } from '@/components/locked-card';
import { EngineProofDrawer } from '@/components/engine-proof';
import { useZabaan, ZabaanProvider } from '@/context/zabaan-context';
import { canonicalPayload, sha256 } from '@/lib/cryptoHash';
import { parseTranscript } from '@/lib/parser';
import { renderReceipt } from '@/lib/receipt';
import { receiptFooter, sponsorOffer, type TradeCategory } from '@/lib/sponsorMatcher';
import type { SavedDeal, Trade } from '@/types/deal';

const transcript = 'Ramesh garu, 2BHK painting, total 22000, advance 5000, balance 17000, labour only, Sunday';
const timestamp = '2026-11-29T06:00:00.000Z';
let deal: SavedDeal;
let app: ReturnType<typeof useZabaan>;
const label = 'SPONSORED · FREE TIER';
const badge = 'Zabaan Pro · Ad-Free Verified Receipt';
function Probe() {
  app = useZabaan();
  return <><LockedCard /><EngineProofDrawer /></>;
}
function mount() { return render(<ZabaanProvider><Probe /></ZabaanProvider>); }
beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ provider: 'webspeech' })));
  const terms = parseTranscript(transcript, 'Painting');
  const payload = canonicalPayload(terms, transcript, timestamp);
  const hash = await sha256(payload);
  deal = { id: hash.slice(0,16), terms, payload, hash, transcript, timestamp, language: 'tenglish' };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const examples: [TradeCategory, Trade, string][] = [
  ['painting', 'Painting', 'Asian Paints Partner · Up to 8% off verified material bills'],
  ['home_repair', 'AC Repair', 'Hardware & Spares Partner · 5% UPI cashback on fittings'],
  ['transport', 'Auto / Cab', 'Trip Protect & Fuel Partner · Micro-cover + fuel cashback'],
  ['events_services', 'Catering', 'Merchant Supply Partner · Instant GST bill & supply discount'],
  ['general', 'Other', 'Zabaan Verified Partner · Zero-fee UPI & micro-insurance offer'],
];
it.each(examples)('maps %s only by exact structured key', (category, trade, text) => {
  expect(sponsorOffer(category).text).toBe(text);
  const terms = { ...deal.terms, trade, scope: 'auto-pay for cabinet repair' };
  expect(receiptFooter({ terms }, 'Free')).toEqual({ label, text });
});

it('uses general for absent, unexpected or untrusted trade values', () => {
  for (const input of [undefined, null, 'auto-pay for cabinet repair', '__proto__', 'constructor', 'Transport', {}, 1]) {
    expect(sponsorOffer(input)).toEqual(sponsorOffer('general'));
  }
  expect(receiptFooter({ ...deal, tradeInferred: true }, 'Free').text).toBe(sponsorOffer('general').text);
});

it('does not target inferred offline trades, even after reopening', async () => {
  const view = mount();
  await act(async () => app.setOffline(true));
  act(() => app.processText('Auto-pay for cabinet repair, total 22000, advance 5000, balance 17000, labour only, Sunday'));
  await act(async () => app.lockDeal());
  expect(screen.getByText(sponsorOffer('general').text)).toBeVisible();
  view.unmount();
  mount();
  act(() => app.reopen(app.saved[0]!));
  expect(screen.getByText(sponsorOffer('general').text)).toBeVisible();
});

it('shares the tier between both controls without storing it or changing a single sealed byte', async () => {
  const view = mount();
  act(() => app.reopen(deal));
  const writes = vi.spyOn(Storage.prototype, 'setItem');
  expect(screen.getByText(label).closest('article')).toBeNull();
  expect(screen.getByText(sponsorOffer('painting').text)).toBeVisible();
  const digest = async () => {
    const locked = app.locked!;
    const serialized = canonicalPayload(locked.terms, locked.transcript, locked.timestamp);
    expect(serialized).toBe(deal.payload);
    return sha256(serialized);
  };
  const free = await digest();
  fireEvent.click(screen.getByRole('button', { name: 'Pro' }));
  expect(screen.getByText(badge)).toBeVisible();
  expect(screen.queryByText(label)).toBeNull();
  expect(screen.queryByText(sponsorOffer('painting').text)).toBeNull();
  expect(await digest()).toBe(free);
  expect(app.locked?.hash).toBe(free);
  fireEvent.click(screen.getByText('Engine Proof'));
  const drawer = within(screen.getByRole('dialog'));
  expect(drawer.getByText('Pro')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(drawer.getByText('Free'));
  expect(screen.getByText(label)).toBeInTheDocument();
  fireEvent.click(drawer.getByText('Pro'));
  expect(writes).not.toHaveBeenCalled();
  view.unmount();
  mount();
  expect(app.tier).toBe('Free');
});

it.each(['Free','Pro'] as const)('reserves footer space below the seal in the %s PNG/PDF canvas', async tier => {
  const calls: [string,number][] = [];
  const ctx = { fillRect: vi.fn(), fillText: (text:string, _x:number, y:number) => calls.push([text,y]),
    measureText: (s:string) => ({ width:s.length*16 }), save:vi.fn(), restore:vi.fn(), translate:vi.fn(), scale:vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  const canvas = await renderReceipt(deal,tier);
  const texts = calls.map(([s]) => s);
  const seal = calls.find(([s]) => s.startsWith('SHA-256'))!;
  expect(seal[0]).toContain(deal.hash.slice(0,28));
  expect(texts.at(-1)).toBe(tier === 'Free' ? sponsorOffer('painting').text : badge);
  expect(texts.indexOf(label) >= 0).toBe(tier === 'Free');
  expect(texts.indexOf(sponsorOffer('painting').text) >= 0).toBe(tier === 'Free');
  expect(calls.at(-1)![1]).toBeGreaterThan(seal[1]+80);
  expect(calls.at(-1)![1]).toBeLessThan(canvas.height-30);
});
