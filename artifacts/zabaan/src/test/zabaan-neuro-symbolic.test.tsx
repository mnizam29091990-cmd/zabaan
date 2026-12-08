import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractDealFromTranscript,
  parseAndSanitizeModelContent,
  sanitizeExtractedDeal,
  SARVAM_CHAT_URL,
  SARVAM_EXTRACTOR_MODEL,
} from '../../../api-server/src/lib/deal-extractor';
import {
  applyExtractedDeal,
  dealTermsToPreviousPayload,
  type ExtractedDeal,
} from '@/lib/neuroSymbolic';
import { auditTerms, canLock } from '@/lib/rulesEngine';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';

const originalSarvamKey = process.env.SARVAM_API_KEY;
const originalVoiceProvider = process.env.VOICE_PROVIDER;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (originalSarvamKey === undefined) delete process.env.SARVAM_API_KEY;
  else process.env.SARVAM_API_KEY = originalSarvamKey;
  if (originalVoiceProvider === undefined) delete process.env.VOICE_PROVIDER;
  else process.env.VOICE_PROVIDER = originalVoiceProvider;
});

describe('Backend semantic deal extractor sanitizer & fallback', () => {
  it('sanitizes valid extracted JSON, coerces numbers, strips phone formatting, and rejects invalid enums', () => {
    const sanitized = sanitizeExtractedDeal({
      detectedLanguage: 'hi-IN',
      trade: 'Electrical',
      workScope: '  Fan repair &   wiring change ',
      contractorName: '  Ramesh  ',
      ownerPhone: '+91 98765-43210',
      total: '₹2,000',
      advance: 1000,
      midWork: -50,
      completion: '1000',
      materialsOwnership: 'CONTRACTOR',
      deadline: 'Sunday',
    });

    expect(sanitized).toEqual({
      detectedLanguage: 'hi-IN',
      trade: 'electrical',
      workScope: 'Fan repair & wiring change',
      contractorName: 'Ramesh',
      ownerPhone: '9876543210',
      total: 2000,
      advance: 1000,
      midWork: null,
      completion: 1000,
      materialsOwnership: 'contractor',
      deadline: 'Sunday',
    });

    const invalidEnums = sanitizeExtractedDeal(
      {
        detectedLanguage: 'fr-FR',
        trade: 'carpentry',
        workScope: 'Door fix',
        contractorName: '',
        ownerPhone: '12345',
        total: 0,
        advance: Number.NaN,
        midWork: 'not-a-number',
        completion: Number.POSITIVE_INFINITY,
        materialsOwnership: 'probably-owner',
        deadline: '   ',
      },
      'te-IN',
    );

    expect(invalidEnums).toEqual({
      detectedLanguage: 'te-IN',
      trade: 'other',
      workScope: 'Door fix',
      contractorName: null,
      ownerPhone: null,
      total: null,
      advance: null,
      midWork: null,
      completion: null,
      materialsOwnership: null,
      deadline: null,
    });
  });

  it('parses fenced JSON content and rejects non-JSON or array payloads', () => {
    const fromFence = parseAndSanitizeModelContent(
      '```json\n{"detectedLanguage":"te-IN","trade":"painting","workScope":"2BHK Painting","contractorName":null,"ownerPhone":null,"total":22000,"advance":5000,"midWork":null,"completion":17000,"materialsOwnership":null,"deadline":"Sunday"}\n```',
    );
    expect(fromFence?.total).toBe(22000);
    expect(fromFence?.materialsOwnership).toBeNull();
    expect(parseAndSanitizeModelContent('not json')).toBeNull();
    expect(parseAndSanitizeModelContent('[1, 2, 3]')).toBeNull();
  });

  it('returns { fallback: true } immediately when SARVAM_API_KEY is absent without calling fetch', async () => {
    delete process.env.SARVAM_API_KEY;
    const fetchSpy = vi.fn();
    const result = await extractDealFromTranscript(
      { transcript: '2BHK painting total 22000', language_code: 'hi-IN' },
      fetchSpy as unknown as typeof fetch,
    );
    expect(result).toEqual({ fallback: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('calls sarvam-105b-conversations with json_object format and falls back cleanly on upstream error or invalid JSON', async () => {
    process.env.SARVAM_API_KEY = 'test-sarvam-key';
    delete process.env.VOICE_PROVIDER;

    const okFetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toBe(SARVAM_CHAT_URL);
      expect((init?.headers as Record<string, string>)['api-subscription-key']).toBe('test-sarvam-key');
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.model).toBe(SARVAM_EXTRACTOR_MODEL);
      expect(body.temperature).toBe(0.1);
      expect(body.max_tokens).toBe(400);
      expect(body.response_format).toEqual({ type: 'json_object' });
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  detectedLanguage: 'hi-IN',
                  trade: 'electrical',
                  workScope: 'Fan repair & wiring',
                  contractorName: null,
                  ownerPhone: null,
                  total: 2000,
                  advance: 1000,
                  midWork: null,
                  completion: 1000,
                  materialsOwnership: 'contractor',
                  deadline: 'Sunday',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const okResult = await extractDealFromTranscript(
      { transcript: 'Fan repair 2000, 1000 advance, 1000 after work, material mera side se, Sunday', language_code: 'hi-IN' },
      okFetch as unknown as typeof fetch,
    );
    expect(okResult.fallback).toBe(false);
    if (!okResult.fallback) {
      expect(okResult.deal.total).toBe(2000);
      expect(okResult.deal.materialsOwnership).toBe('contractor');
    }

    const errFetch = vi.fn(async () => new Response('upstream failure', { status: 502 }));
    expect(
      await extractDealFromTranscript({ transcript: 'hello' }, errFetch as unknown as typeof fetch),
    ).toEqual({ fallback: true });

    const timeoutFetch = vi.fn(async () => {
      throw new DOMException('Aborted', 'AbortError');
    });
    expect(
      await extractDealFromTranscript({ transcript: 'hello' }, timeoutFetch as unknown as typeof fetch),
    ).toEqual({ fallback: true });
  });
});

describe('Deterministic 3-point auditor consuming Neuro-Symbolic extracted JSON', () => {
  it('passes 3/3 on self-corrected deal with valid milestone math', () => {
    const extracted: ExtractedDeal = {
      detectedLanguage: 'hi-IN',
      trade: 'painting',
      workScope: '2BHK Painting',
      contractorName: 'Ramesh',
      ownerPhone: '9876543210',
      total: 22000,
      advance: 5000,
      midWork: null,
      completion: 17000,
      materialsOwnership: 'contractor',
      deadline: 'Sunday',
    };
    const terms = applyExtractedDeal(extracted, 'Painting');
    expect(terms.totalAmount).toBe(22000);
    expect(terms.materialOwner).toBe('Contractor');
    expect(auditTerms(terms).filter(c => c.passed)).toHaveLength(3);
    expect(canLock(terms)).toBe(true);
  });

  it('fails materials check (2/3 passed) when materialsOwnership is null', () => {
    const extracted: ExtractedDeal = {
      detectedLanguage: 'hi-IN',
      trade: 'painting',
      workScope: '2BHK Painting',
      contractorName: null,
      ownerPhone: null,
      total: 22000,
      advance: 5000,
      midWork: null,
      completion: 17000,
      materialsOwnership: null,
      deadline: 'Sunday',
    };
    const terms = applyExtractedDeal(extracted, 'Painting');
    const checks = auditTerms(terms);
    expect(checks.filter(c => c.passed)).toHaveLength(2);
    expect(checks.find(c => c.id === 'materials')?.passed).toBe(false);
    expect(canLock(terms)).toBe(false);
  });

  it('fails math check deterministically on genuine arithmetic mismatch (5000 + 10000 != 20000)', () => {
    const extracted: ExtractedDeal = {
      detectedLanguage: 'hi-IN',
      trade: 'painting',
      workScope: '2BHK Painting',
      contractorName: null,
      ownerPhone: null,
      total: 20000,
      advance: 5000,
      midWork: null,
      completion: 10000,
      materialsOwnership: 'homeowner',
      deadline: 'Sunday',
    };
    const terms = applyExtractedDeal(extracted, 'Painting');
    const checks = auditTerms(terms);
    const math = checks.find(c => c.id === 'math');
    expect(math?.passed).toBe(false);
    expect(math?.detail).toContain('₹15,000 ≠ ₹20,000');
    expect(canLock(terms)).toBe(false);
  });

  it('wires ZabaanProvider custom-text and follow-up corrections through /api/extract-deal with previousDeal preservation', async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    let callCount = 0;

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
          callCount += 1;
          capturedBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
          if (callCount === 1) {
            return new Response(
              JSON.stringify({
                fallback: false,
                deal: {
                  detectedLanguage: 'hi-IN',
                  trade: 'painting',
                  workScope: '2BHK Painting',
                  contractorName: 'Rajesh',
                  ownerPhone: null,
                  total: 22000,
                  advance: 5000,
                  midWork: null,
                  completion: 17000,
                  materialsOwnership: null,
                  deadline: 'Sunday',
                },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }
          return new Response(
            JSON.stringify({
              fallback: false,
              deal: {
                detectedLanguage: 'hi-IN',
                trade: 'painting',
                workScope: '2BHK Painting',
                contractorName: 'Rajesh',
                ownerPhone: null,
                total: 22000,
                advance: 5000,
                midWork: null,
                completion: 17000,
                materialsOwnership: 'homeowner',
                deadline: 'Sunday',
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
      current?.processText('राजेश भैया 2BHK painting 25000 नहीं नहीं 22000 final, 5000 advance, 17000 Sunday');
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.terms?.totalAmount).toBe(22000));
    expect(current?.language).toBe('hinglish');
    expect(current?.terms?.materialOwner).toBeNull();
    expect(canLock(current!.terms!)).toBe(false);

    // Follow-up correction must pass previousDeal and preserve agreed fields
    const expectedPrev = dealTermsToPreviousPayload(current!.terms!, 'hinglish');
    await act(async () => {
      current?.processText('सामान मकान मालिक लाएगा');
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.terms?.materialOwner).toBe('Homeowner'));
    expect(capturedBodies[1]?.previousDeal).toEqual(expectedPrev);
    expect(current?.terms?.totalAmount).toBe(22000);
    expect(current?.terms?.contractorName).toBe('Rajesh');
    expect(canLock(current!.terms!)).toBe(true);
  });
});
