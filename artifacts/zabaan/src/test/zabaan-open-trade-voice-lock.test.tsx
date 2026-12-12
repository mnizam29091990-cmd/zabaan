import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeExtractedDeal } from '../../../api-server/src/lib/deal-extractor';
import { applyExtractedDeal, type ExtractedDeal } from '@/lib/neuroSymbolic';
import { auditTerms, canLock } from '@/lib/rulesEngine';
import { detectVoiceLockCommand, parseTranscript } from '@/lib/parser';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { DealAudit } from '@/components/deal-audit';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Open-trade support, single-payment deals, empty-audio guardrail & hands-free voice-to-lock', () => {
  it('(a) single-payment AC repair (zero advance) passes 3/3 with clean completion math label', () => {
    const extracted = sanitizeExtractedDeal({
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
      deadlineTemporal: null,
    });
    expect(extracted?.trade).toBe('ac_repair');
    expect(extracted?.materialsNotApplicable).toBe(false);

    const terms = applyExtractedDeal(extracted!, 'Painting');
    expect(terms.trade).toBe('AC Repair');
    expect(terms.scope).toBe('AC gas refill');
    expect(terms.milestones).toHaveLength(1);
    expect(terms.milestones[0]?.amount).toBe(1500);

    const checks = auditTerms(terms);
    expect(checks.filter(c => c.passed)).toHaveLength(3);
    expect(checks.find(c => c.id === 'math')?.detail).toBe('₹1,500 on completion = ₹1,500');
    expect(canLock(terms)).toBe(true);
  });

  it('(b) auto fare with materialsNotApplicable=true passes 3/3 with service-only label', () => {
    const extracted = sanitizeExtractedDeal({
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
      voiceLockRequested: false,
      deadline: 'Today',
      deadlineTemporal: null,
    });
    expect(extracted?.materialsNotApplicable).toBe(true);

    const terms = applyExtractedDeal(extracted!, 'Painting');
    expect(terms.trade).toBe('Auto / Cab');
    expect(terms.materialsNotApplicable).toBe(true);
    const checks = auditTerms(terms);
    expect(checks.filter(c => c.passed)).toHaveLength(3);
    expect(checks.find(c => c.id === 'materials')?.detail).toBe('Service-only deal (No materials needed)');
    expect(canLock(terms)).toBe(true);

    // Stage 0 offline parity for auto fare
    const offline = parseTranscript('Auto to Electronic City 450 today', 'Painting');
    expect(offline.trade).toBe('Auto / Cab');
    expect(offline.materialsNotApplicable).toBe(true);
    expect(canLock(offline)).toBe(true);
  });

  it('(c) pure English carpentry bad math fails red and shows clean "Your words" header without Telugu/Hindi', async () => {
    const badCarpentry: ExtractedDeal = {
      detectedLanguage: 'en-IN',
      trade: 'carpentry',
      workScope: 'Wardrobe repair',
      contractorName: 'Mohan',
      ownerPhone: null,
      total: 20000,
      advance: 5000,
      midWork: null,
      completion: 10000,
      completionIsRelativeRemainder: false,
      materialsOwnership: 'homeowner',
      materialsNotApplicable: false,
      voiceLockRequested: false,
      deadline: 'Sunday',
      deadlineTemporal: null,
    };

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
          return new Response(JSON.stringify({ fallback: false, deal: badCarpentry }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ fallback: true }), { status: 200 });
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
      current?.processText('Wardrobe repair total 20000 advance 5000 balance 10000 owner buys materials Sunday');
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.terms?.trade).toBe('Carpentry'));
    expect(auditTerms(current!.terms!).find(c => c.id === 'math')?.passed).toBe(false);
    expect(canLock(current!.terms!)).toBe(false);

    const summary = screen.getByText('Your words');
    expect(summary.textContent).toBe('Your words');
    expect(summary.textContent).not.toContain('మీ మాటలు');
    expect(summary.textContent).not.toContain('आपकी बात');
  });

  it('(d) empty/noise extraction stays on capture screen with inline retry message instead of opening ₹0 Step 02 card', async () => {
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
          return new Response(
            JSON.stringify({
              fallback: false,
              deal: {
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
      current?.processText('uh hmm');
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(current?.error).toBe("Didn't catch the deal. Speak the job and amount clearly."),
    );
    expect(current?.terms).toBeNull();
  });

  it('(e) voiceLockRequested auto-locks on 3/3 pass and strictly blocks on failed audit', async () => {
    expect(detectVoiceLockCommand('Owner buys paint, lock the deal')).toBe(true);
    expect(detectVoiceLockCommand('डील लॉक करो')).toBe(true);
    expect(detectVoiceLockCommand('ఖరారు చేయి')).toBe(true);
    expect(detectVoiceLockCommand('2BHK painting 22000 Sunday')).toBe(false);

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
            // Missing materials + voiceLockRequested: true -> MUST REFUSE TO LOCK
            return new Response(
              JSON.stringify({
                fallback: false,
                deal: {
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
                  voiceLockRequested: true,
                  deadline: 'Sunday',
                  deadlineTemporal: null,
                },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }
          // Follow-up provides materials + lock the deal -> 3/3 pass -> MUST AUTO-LOCK
          return new Response(
            JSON.stringify({
              fallback: false,
              deal: {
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
                materialsOwnership: 'homeowner',
                materialsNotApplicable: false,
                voiceLockRequested: true,
                deadline: 'Sunday',
                deadlineTemporal: null,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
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

    // Attempt 1: Missing materials -> Safety Gate blocks auto-lock
    await act(async () => {
      current?.processText('2BHK painting 22000, 5000 advance, 17000 balance, Sunday, lock the deal');
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.terms?.totalAmount).toBe(22000));
    expect(current?.locked).toBeNull();
    expect(canLock(current!.terms!)).toBe(false);

    // Attempt 2: Clarify materials + lock the deal -> Auto-locks with SHA-256 seal
    await act(async () => {
      current?.processText('Owner buys paint, lock the deal');
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.locked).not.toBeNull());
    expect(current?.locked?.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(current?.locked?.terms.materialOwner).toBe('Homeowner');
  });
});
