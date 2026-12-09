import { describe, expect, it } from 'vitest';
import {
  formatDeadlineDisplay,
  parseDeadlineTemporal,
  resolveDeadline,
} from '@/lib/deadlineResolver';
import { editDraft, parseTranscript } from '@/lib/parser';
import { canonicalPayload } from '@/lib/cryptoHash';

describe('Deterministic IST calendar date & optional time resolution', () => {
  const WED_DEC_9 = '2026-12-09';
  const SUN_DEC_13 = '2026-12-13';

  it('1) Wed Dec 9 + "next week Tuesday" (targetWeekday: 2, weekOffset: 1) -> "Tue, 15 Dec 2026"', () => {
    const res = resolveDeadline(
      { relativeDays: null, targetWeekday: 2, weekOffset: 1, explicitMonthDay: null, time24: null },
      WED_DEC_9,
    );
    expect(res).toEqual({
      display: 'Tue, 15 Dec 2026',
      isoDate: '2026-12-15',
      isExplicitDate: false,
    });
    expect(formatDeadlineDisplay('next week Tuesday', res?.display)).toBe(
      'next week Tuesday · Tue, 15 Dec 2026',
    );
  });

  it('2) Sun Dec 13 + "next week Tuesday" (targetWeekday: 2, weekOffset: 1) -> "Tue, 15 Dec 2026"', () => {
    const res = resolveDeadline(
      { relativeDays: null, targetWeekday: 2, weekOffset: 1, explicitMonthDay: null, time24: null },
      SUN_DEC_13,
    );
    expect(res).toEqual({
      display: 'Tue, 15 Dec 2026',
      isoDate: '2026-12-15',
      isExplicitDate: false,
    });
  });

  it('3) Wed Dec 9 + "This Sunday" (targetWeekday: 0, weekOffset: 0) -> "Sun, 13 Dec 2026"', () => {
    const res = resolveDeadline(
      { relativeDays: null, targetWeekday: 0, weekOffset: 0, explicitMonthDay: null, time24: null },
      WED_DEC_9,
    );
    expect(res).toEqual({
      display: 'Sun, 13 Dec 2026',
      isoDate: '2026-12-13',
      isExplicitDate: false,
    });
  });

  it('4) Sun Dec 13 + "Sunday" (targetWeekday: 0, weekOffset: 0) -> "Sun, 20 Dec 2026"', () => {
    const res = resolveDeadline(
      { relativeDays: null, targetWeekday: 0, weekOffset: 0, explicitMonthDay: null, time24: null },
      SUN_DEC_13,
    );
    expect(res).toEqual({
      display: 'Sun, 20 Dec 2026',
      isoDate: '2026-12-20',
      isExplicitDate: false,
    });
  });

  it('5) Wed Dec 9 + tomorrow + "17:00" -> "Thu, 10 Dec 2026 · 5:00 PM"', () => {
    const res = resolveDeadline(
      { relativeDays: 1, targetWeekday: null, weekOffset: null, explicitMonthDay: null, time24: '17:00' },
      WED_DEC_9,
    );
    expect(res).toEqual({
      display: 'Thu, 10 Dec 2026 · 5:00 PM',
      isoDate: '2026-12-10',
      isExplicitDate: false,
    });
  });

  it('6) Wed Dec 9 + explicit "12-22" -> "Tue, 22 Dec 2026" without duplicating December 22', () => {
    const res = resolveDeadline(
      { relativeDays: null, targetWeekday: null, weekOffset: null, explicitMonthDay: '12-22', time24: null },
      WED_DEC_9,
    );
    expect(res).toEqual({
      display: 'Tue, 22 Dec 2026',
      isoDate: '2026-12-22',
      isExplicitDate: true,
    });
    expect(formatDeadlineDisplay('December 22', res?.display)).toBe('Tue, 22 Dec 2026');
  });

  it('parses multilingual relative & timed deadlines cleanly in Stage 0 lightweight parser', () => {
    const hiEvening = parseDeadlineTemporal('कल शाम 6 बजे', WED_DEC_9);
    expect(resolveDeadline(hiEvening, WED_DEC_9)?.display).toBe('Thu, 10 Dec 2026 · 6:00 PM');

    const teEvening = parseDeadlineTemporal('రేపు సాయంత్రం 6', WED_DEC_9);
    expect(resolveDeadline(teEvening, WED_DEC_9)?.display).toBe('Thu, 10 Dec 2026 · 6:00 PM');

    const teNextWeekTue = parseDeadlineTemporal('వచ్చే వారం మంగళవారం', WED_DEC_9);
    expect(resolveDeadline(teNextWeekTue, WED_DEC_9)?.display).toBe('Tue, 15 Dec 2026');

    const quickIn3 = parseDeadlineTemporal('In 3 Days', WED_DEC_9);
    expect(resolveDeadline(quickIn3, WED_DEC_9)?.display).toBe('Sat, 12 Dec 2026');
  });

  it('re-resolves on quick chips, clears stale resolvedDeadline on unrecognized manual edit, and seals resolvedDeadline in SHA-256 payload', () => {
    const base = parseTranscript(
      '2BHK painting 22000 total, 5000 advance, 17000 balance, owner buys paint, Sunday',
      'Painting',
    );
    expect(base.resolvedDeadline).toBeTruthy();
    expect(base.resolvedDeadlineIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Quick chip updates resolvedDeadline
    const tomorrowChip = editDraft(base, { deadline: 'Tomorrow' });
    expect(tomorrowChip.deadline).toBe('Tomorrow');
    expect(tomorrowChip.resolvedDeadline).toBeTruthy();

    // Unrecognized free text clears stale resolvedDeadline
    const freeText = editDraft(tomorrowChip, { deadline: 'After housewarming ceremony' });
    expect(freeText.deadline).toBe('After housewarming ceremony');
    expect(freeText.resolvedDeadline).toBeUndefined();
    expect(freeText.resolvedDeadlineIso).toBeUndefined();

    // Canonical SHA-256 payload changes when resolvedDeadline is tampered
    const p1 = canonicalPayload(base, 't', '2026-12-09T10:00:00.000Z');
    const tampered = { ...base, resolvedDeadline: 'Fri, 25 Dec 2026', resolvedDeadlineIso: '2026-12-25' };
    const p2 = canonicalPayload(tampered, 't', '2026-12-09T10:00:00.000Z');
    expect(p1).not.toBe(p2);
  });
});
