import { webcrypto } from 'node:crypto';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { sanitizeExtractedDeal } from '../../../api-server/src/lib/deal-extractor';
import { useZabaan, ZabaanProvider } from '@/context/zabaan-context';
import { applyExtractedDeal, dealTermsToPreviousPayload } from '@/lib/neuroSymbolic';
import { parseTranscript, englishSummary, editDraft } from '@/lib/parser';
import { auditTerms, canLock } from '@/lib/rulesEngine';
import { todayIstIsoDate } from '@/lib/deadlineResolver';
import { receiptFooter } from '@/lib/sponsorMatcher';
import { renderReceipt } from '@/lib/receipt';
import type { DealTerms } from '@/types/deal';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });
const amounts = (terms: DealTerms) => terms.milestones.map(m => m.amount);
const turn = (fields: object, previous?: DealTerms) => applyExtractedDeal(sanitizeExtractedDeal(fields)!, 'Painting', previous);
const ride = { trade: 'auto_cab', workScope: 'Auto to Electronic City', total: null, quotedPrice: '450', deadline: 'on arrival', voiceLockRequested: true };
const painting = { trade: 'painting', total: 18000, advance: 5000, deadline: 'Sunday', materialsOwnership: 'contractor_includes' };

it('Auto fare 450 to Electronic City pay on arrival, Lockit. seals only after 3/3 pass', async () => {
  vi.stubGlobal('crypto', webcrypto);
  let state!: ReturnType<typeof useZabaan>;
  function Probe() { state = useZabaan(); return null; }
  const text = 'Auto fare 450 to Electronic City pay on arrival, Lockit.';
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ provider: 'sarvam', cloudSttAvailable: true }))
    .mockResolvedValueOnce(Response.json({ extractionEngine: 'sarvam-105b', fallback: false, deal: sanitizeExtractedDeal(ride) }));
  vi.stubGlobal('fetch', fetcher);
  render(<ZabaanProvider><Probe /></ZabaanProvider>);
  await waitFor(() => expect(state.cloudSttAvailable).toBe(true));
  await act(async () => state.processText(text));
  await waitFor(() => expect(state.locked).not.toBeNull());
  const terms = state.locked!.terms;
  expect(terms).toMatchObject({ totalAmount: 450, deadline: 'on arrival', resolvedDeadlineIso: todayIstIsoDate() });
  expect(englishSummary(terms)).toContain('Materials: Service-only');
  expect(auditTerms(terms).filter(c => c.passed)).toHaveLength(3);
  expect(state.proof?.financialMathVerified).toBe(true);
});

it('Stage 0 respects bare fare and charge cues, not units or times', () => {
  expect(parseTranscript('Auto fare 450 to Electronic City pay on arrival, Lockit.', 'Painting').totalAmount).toBe(450);
  expect(parseTranscript('charge 250', 'Painting').totalAmount).toBe(250);
  expect(parseTranscript('charge 2000', 'Painting').totalAmount).toBe(2000);
  expect(parseTranscript('2BHK painting by 6 PM', 'Painting').totalAmount).toBe(0);
  expect(turn({ total: '2BHK', quotedPrice: '6 PM' }).totalAmount).toBe(0);
});

it('Make advance 6000 rebalances only calculated money across cloud, inline and fallback edits', () => {
  const prior = turn(painting);
  expect(amounts(prior)).toEqual([5000,13000]);
  const updated = turn({ advance: 6000 }, turn({ contractorName: 'Ravi' }, prior));
  expect(amounts(updated)).toEqual([6000,12000]);
  expect(canLock(updated)).toBe(true);
  expect(amounts(turn({ total: 20000 }, updated))).toEqual([6000,14000]);
  expect(amounts(editDraft(updated, { totalAmount: 19000 }))).toEqual([6000,13000]);
  expect(amounts(parseTranscript('Make advance 6000', 'Painting', prior))).toEqual([6000,12000]);
  const explicit = turn({ advance: 6000 }, turn({ ...painting, completion: 13000 }));
  expect(amounts(explicit)).toEqual([6000,13000]);
  expect(canLock(explicit)).toBe(false);
});

it('Bathroom tap and pipe replacement 2,400, spares extra, finish tomorrow by 6 PM', () => {
  const terms = turn({ trade: 'plumbing', total: '2,400', materialsOwnership: 'owner_buys', deadline: 'tomorrow by 6 PM', deadlineTemporal: { relativeDays: 1, time24: '18:00' } });
  expect(terms).toMatchObject({ totalAmount: 2400, materialOwner: 'Homeowner' });
  expect(auditTerms(terms).filter(c => c.passed)).toHaveLength(3);
});

it('Fan repair plus inverter wiring total 3500. 1000 advance today. derives 2500, but AC overpayment fails', () => {
  const fan = turn({ trade: 'electrical', total: 3500, advance: 1000 });
  expect(amounts(fan)).toEqual([1000,2500]);
  expect(auditTerms(fan)[0]?.passed).toBe(true);
  const ac = turn({ trade: 'ac_repair', total: 3000, advance: 4000, deadline: 'today', materialsOwnership: 'owner_buys', voiceLockRequested: true });
  expect(auditTerms(ac)[0]?.detail).toContain('₹4,000 ≠ ₹3,000');
  expect(canLock(ac)).toBe(false);
  expect(canLock(parseTranscript('AC gas refill 3,000 total, 4,000 advance, balance 1000, labour only, Sunday', 'Painting'))).toBe(false);
});

it('దిగినప్పుడు ఇస్తాను resolves today and Function hall photography is an event service', () => {
  expect(turn({ ...ride, detectedLanguage: 'te-IN' }).resolvedDeadlineIso).toBe(todayIstIsoDate());
  const terms = turn({ trade: 'events_services', workScope: 'Function hall photography', total: 12000, materialsNotApplicable: true, deadline: 'Sunday' });
  expect(dealTermsToPreviousPayload(terms, 'tenglish').trade).toBe('events_services');
  expect(receiptFooter({ terms }, 'Free').text).toContain('Merchant Supply Partner');
  expect(englishSummary(terms)).toContain('Materials: Service-only');
  expect(canLock(terms)).toBe(true);
});

it('keeps service-only wording on exported travel receipts', async () => {
  const terms = turn(ride);
  const lines: string[] = [];
  const context = { fillRect: vi.fn(), fillText: (text: string) => lines.push(text),
    measureText: (text: string) => ({ width: text.length * 16 }), save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  await renderReceipt({ terms, transcript: 'Auto fare 450', timestamp: '2026-12-13T04:00:00Z', language: 'tenglish', id: 'ride', payload: '', hash: '' });
  expect(lines).toContain('Materials owner: Service-only');
});
