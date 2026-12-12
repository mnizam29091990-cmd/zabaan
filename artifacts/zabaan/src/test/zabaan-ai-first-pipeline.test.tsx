import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { DealAudit } from '@/components/deal-audit';
import { auditTerms, canLock, isMicCheck } from '@/lib/rulesEngine';
import { parseDeadlineTemporal, resolveDeadline } from '@/lib/deadlineResolver';
import { applyExtractedDeal } from '@/lib/neuroSymbolic';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('AI-first neuro-symbolic online voice pipeline & deterministic circuit breaker', () => {
  it('(a) routes spoken-word deal "Auto fare four fifty to Electronic City, pay on arrival, lock it" straight to /api/extract-deal without upfront Mic-is-working block', async () => {
    const extractCalls: Array<Record<string, unknown>> = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('api/voice-config')) {
          return new Response(
            JSON.stringify({ cloudSttAvailable: true, cloudTtsAvailable: false, provider: 'sarvam' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.endsWith('api/extract-deal')) {
          extractCalls.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
          return new Response(
            JSON.stringify({
              fallback: false,
              extractionEngine: 'sarvam-105b',
              deal: {
                utteranceIntent: 'new_deal',
                detectedLanguage: 'en-IN',
                trade: 'auto_cab',
                workScope: 'Auto to Electronic City',
                contractorName: null,
                ownerPhone: null,
                total: 450,
                advance: null,
                midWork: null,
                completion: null,
                completionIsRelativeRemainder: false,
                materialsOwnership: null,
                materialsNotApplicable: true,
                voiceLockRequested: true,
                deadline: 'today',
                deadlineTemporal: {
                  relativeDays: 0,
                  targetWeekday: null,
                  weekOffset: null,
                  explicitMonthDay: null,
                  time24: null,
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ fallback: true, extractionEngine: 'stage0-fallback' }), { status: 200 });
      }),
    );

    let current: ReturnType<typeof useZabaan> | undefined;
    function Capture() {
      current = useZabaan();
      return null;
    }

    render(
      <ZabaanProvider>
        <Capture />
      </ZabaanProvider>,
    );

    await waitFor(() => expect(current?.cloudSttAvailable).toBe(true));

    await act(async () => {
      current?.processText('Auto fare four fifty to Electronic City, pay on arrival, lock it');
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.locked).not.toBeNull());
    expect(extractCalls).toHaveLength(1);
    expect(extractCalls[0]?.transcript).toBe('Auto fare four fifty to Electronic City, pay on arrival, lock it');
    expect(current?.extractionEngine).toBe('sarvam-105b');
    expect(current?.locked?.terms.totalAmount).toBe(450);
    expect(current?.locked?.terms.materialsNotApplicable).toBe(true);
    expect(current?.locked?.terms.resolvedDeadlineIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('(b) routes AI utteranceIntent="mic_check" to "Mic is working!" while "new_deal" opens Step 02', async () => {
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('api/voice-config')) {
          return new Response(
            JSON.stringify({ cloudSttAvailable: true, cloudTtsAvailable: false, provider: 'sarvam' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.endsWith('api/extract-deal')) {
          call += 1;
          if (call === 1) {
            return new Response(
              JSON.stringify({
                fallback: false,
                extractionEngine: 'sarvam-105b',
                deal: {
                  utteranceIntent: 'mic_check',
                  detectedLanguage: 'en-IN',
                  trade: 'other',
                  workScope: '',
                  contractorName: null,
                  ownerPhone: null,
                  total: null,
                  advance: null,
                  midWork: null,
                  completion: null,
                  completionIsRelativeRemainder: false,
                  materialsOwnership: null,
                  materialsNotApplicable: false,
                  voiceLockRequested: false,
                  deadline: null,
                  deadlineTemporal: null,
                },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }
          return new Response(
            JSON.stringify({
              fallback: false,
              extractionEngine: 'sarvam-105b',
              deal: {
                utteranceIntent: 'new_deal',
                detectedLanguage: 'en-IN',
                trade: 'ac_repair',
                workScope: 'AC gas refill',
                contractorName: 'Suresh',
                ownerPhone: null,
                total: 1500,
                advance: null,
                midWork: null,
                completion: null,
                completionIsRelativeRemainder: false,
                materialsOwnership: 'contractor',
                materialsNotApplicable: false,
                voiceLockRequested: false,
                deadline: 'Tomorrow',
                deadlineTemporal: {
                  relativeDays: 1,
                  targetWeekday: null,
                  weekOffset: null,
                  explicitMonthDay: null,
                  time24: null,
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ fallback: true, extractionEngine: 'stage0-fallback' }), { status: 200 });
      }),
    );

    let current: ReturnType<typeof useZabaan> | undefined;
    function Harness() {
      current = useZabaan();
      return <DealAudit />;
    }

    render(
      <ZabaanProvider>
        <Harness />
      </ZabaanProvider>,
    );

    await waitFor(() => expect(current?.cloudSttAvailable).toBe(true));

    await act(async () => {
      current?.processText('Hello testing 1 2 3');
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByText('Mic is working!')).toBeTruthy());
    expect(isMicCheck(current!.terms!)).toBe(true);

    await act(async () => {
      current?.processText('AC gas refill by Suresh 1500 tomorrow contractor brings gas');
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.terms?.totalAmount).toBe(1500));
    expect(isMicCheck(current!.terms!)).toBe(false);
    expect(canLock(current!.terms!)).toBe(true);
  });

  it('(c) non-destructive Step 02 merge updates materials + lock intent WITHOUT wiping total, advance, contractorName, or original transcript', async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    let call = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('api/voice-config')) {
          return new Response(
            JSON.stringify({ cloudSttAvailable: true, cloudTtsAvailable: false, provider: 'sarvam' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.endsWith('api/extract-deal')) {
          call += 1;
          capturedBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
          if (call === 1) {
            return new Response(
              JSON.stringify({
                fallback: false,
                extractionEngine: 'sarvam-105b',
                deal: {
                  utteranceIntent: 'new_deal',
                  detectedLanguage: 'en-IN',
                  trade: 'painting',
                  workScope: '2BHK Painting',
                  contractorName: 'Ramesh',
                  ownerPhone: null,
                  total: 22000,
                  advance: 5000,
                  midWork: null,
                  completion: 17000,
                  completionIsRelativeRemainder: false,
                  materialsOwnership: null,
                  materialsNotApplicable: false,
                  voiceLockRequested: false,
                  deadline: 'Sunday',
                  deadlineTemporal: null,
                },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }
          // AI returns ONLY delta fields (unmentioned fields are null / "" / "other")
          return new Response(
            JSON.stringify({
              fallback: false,
              extractionEngine: 'sarvam-105b',
              deal: {
                utteranceIntent: 'correction',
                detectedLanguage: 'en-IN',
                trade: 'other',
                workScope: '',
                contractorName: null,
                ownerPhone: null,
                total: null,
                advance: null,
                midWork: null,
                completion: null,
                completionIsRelativeRemainder: false,
                materialsOwnership: 'homeowner',
                materialsNotApplicable: false,
                voiceLockRequested: true,
                deadline: null,
                deadlineTemporal: null,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ fallback: true, extractionEngine: 'stage0-fallback' }), { status: 200 });
      }),
    );

    let current: ReturnType<typeof useZabaan> | undefined;
    function Capture() {
      current = useZabaan();
      return null;
    }

    render(
      <ZabaanProvider>
        <Capture />
      </ZabaanProvider>,
    );

    await waitFor(() => expect(current?.cloudSttAvailable).toBe(true));

    await act(async () => {
      current?.processText('Ramesh 2BHK painting 22000 total, 5000 advance, 17000 balance, Sunday');
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.terms?.totalAmount).toBe(22000));

    await act(async () => {
      current?.processText('Owner buys paint, lock the deal');
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.locked).not.toBeNull());
    expect(capturedBodies[1]?.existingDeal).toBeTruthy();
    expect(current?.locked?.terms.totalAmount).toBe(22000);
    expect(current?.locked?.terms.contractorName).toBe('Ramesh');
    expect(current?.locked?.terms.milestones.map(m => m.amount)).toEqual([5000, 17000]);
    expect(current?.locked?.terms.materialOwner).toBe('Homeowner');
    expect(current?.locked?.transcript).toBe(
      'Ramesh 2BHK painting 22000 total, 5000 advance, 17000 balance, Sunday\nOwner buys paint, lock the deal',
    );
  });

  it('(d) HTTP 500 error cleanly fails over to Stage 0 circuit breaker with extractionEngine="stage0-fallback"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('api/voice-config')) {
          return new Response(
            JSON.stringify({ cloudSttAvailable: true, cloudTtsAvailable: false, provider: 'sarvam' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.endsWith('api/extract-deal')) {
          return new Response('Internal server error', { status: 500 });
        }
        return new Response(JSON.stringify({ fallback: true }), { status: 200 });
      }),
    );

    let current: ReturnType<typeof useZabaan> | undefined;
    function Capture() {
      current = useZabaan();
      return null;
    }

    render(
      <ZabaanProvider>
        <Capture />
      </ZabaanProvider>,
    );

    await waitFor(() => expect(current?.cloudSttAvailable).toBe(true));

    await act(async () => {
      current?.processText('2BHK painting total 22000 advance 5000 balance 17000 owner buys paint Sunday');
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.terms?.totalAmount).toBe(22000));
    expect(current?.extractionEngine).toBe('stage0-fallback');
    expect(canLock(current!.terms!)).toBe(true);
  });

  it('(e) post-AI verifier blocks auto-lock on conflicting math even with voiceLockRequested=true, resolves "on arrival" to Today (IST), and keeps vague "on completion" flagged', () => {
    const arrivalTemporal = parseDeadlineTemporal('on arrival', '2026-12-10');
    expect(resolveDeadline(arrivalTemporal, '2026-12-10')).toEqual({
      display: 'Thu, 10 Dec 2026',
      isoDate: '2026-12-10',
      isExplicitDate: false,
    });

    const vagueTerms = applyExtractedDeal(
      {
        utteranceIntent: 'new_deal',
        detectedLanguage: 'en-IN',
        trade: 'painting',
        workScope: '2BHK Painting',
        contractorName: null,
        ownerPhone: null,
        total: 20000,
        advance: 5000,
        midWork: null,
        completion: 10000,
        completionIsRelativeRemainder: false,
        materialsOwnership: 'homeowner',
        materialsNotApplicable: false,
        voiceLockRequested: true,
        deadline: 'on completion',
        deadlineTemporal: null,
      },
      'Painting',
    );
    const checks = auditTerms(vagueTerms);
    expect(checks.find(c => c.id === 'math')?.passed).toBe(false);
    expect(checks.find(c => c.id === 'deadline')?.passed).toBe(false);
    expect(canLock(vagueTerms)).toBe(false);
  });
});
