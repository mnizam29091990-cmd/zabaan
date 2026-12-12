export interface DeadlineTemporal {
  relativeDays: number | null;
  targetWeekday: 0 | 1 | 2 | 3 | 4 | 5 | 6 | null;
  weekOffset: 0 | 1 | null;
  explicitMonthDay: string | null; // "MM-DD"
  time24: string | null; // "HH:mm"
}

export interface ResolvedDeadline {
  display: string; // e.g. "Tue, 15 Dec 2026" or "Tue, 15 Dec 2026 · 6:00 PM"
  isoDate: string; // e.g. "2026-12-15"
  isExplicitDate: boolean;
}

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

export function todayIstIsoDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function parseIsoDate(isoDate: string): { year: number; month: number; day: number } | null {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return { year, month, day };
}

function formatTime12(time24: string | null | undefined): string | null {
  if (!time24) return null;
  const match = time24.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = match[2]!;
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const period = hour < 12 ? 'AM' : 'PM';
  return `${hour12}:${minute} ${period}`;
}

export function resolveDeadline(
  temporal: DeadlineTemporal | null | undefined,
  referenceIsoDate?: string,
): ResolvedDeadline | null {
  if (!temporal) return null;
  const ref = parseIsoDate(referenceIsoDate ?? todayIstIsoDate());
  if (!ref) return null;

  const refMs = Date.UTC(ref.year, ref.month - 1, ref.day);
  const refDay = new Date(refMs).getUTCDay();
  let targetMs: number | null = null;
  let isExplicitDate = false;

  if (
    typeof temporal.relativeDays === 'number' &&
    Number.isInteger(temporal.relativeDays) &&
    temporal.relativeDays >= 0 &&
    temporal.relativeDays <= 3650
  ) {
    targetMs = Date.UTC(ref.year, ref.month - 1, ref.day + temporal.relativeDays);
  } else if (typeof temporal.explicitMonthDay === 'string' && temporal.explicitMonthDay.trim()) {
    const md = temporal.explicitMonthDay.trim().match(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
    if (md) {
      const m = Number(md[1]);
      const d = Number(md[2]);
      const candidate = new Date(Date.UTC(ref.year, m - 1, d));
      if (candidate.getUTCMonth() === m - 1 && candidate.getUTCDate() === d) {
        if (candidate.getTime() < refMs) {
          const nextYear = new Date(Date.UTC(ref.year + 1, m - 1, d));
          if (nextYear.getUTCMonth() === m - 1 && nextYear.getUTCDate() === d) {
            targetMs = nextYear.getTime();
          }
        } else {
          targetMs = candidate.getTime();
        }
        isExplicitDate = true;
      }
    }
  } else if (
    typeof temporal.targetWeekday === 'number' &&
    Number.isInteger(temporal.targetWeekday) &&
    temporal.targetWeekday >= 0 &&
    temporal.targetWeekday <= 6
  ) {
    const refMonIdx = (refDay + 6) % 7;
    const targetMonIdx = (temporal.targetWeekday + 6) % 7;
    const daysToAdd =
      temporal.weekOffset === 1
        ? (7 - refMonIdx) + targetMonIdx
        : (temporal.targetWeekday - refDay + 7) % 7 || 7;
    targetMs = Date.UTC(ref.year, ref.month - 1, ref.day + daysToAdd);
  }

  if (targetMs === null) return null;

  const target = new Date(targetMs);
  const year = target.getUTCFullYear();
  const month = target.getUTCMonth();
  const day = target.getUTCDate();
  const dow = target.getUTCDay();

  const isoDate = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const baseDate = `${SHORT_DAYS[dow]}, ${day} ${SHORT_MONTHS[month]} ${year}`;
  const time12 = formatTime12(temporal.time24);
  const display = time12 ? `${baseDate} · ${time12}` : baseDate;

  return { display, isoDate, isExplicitDate };
}

function extractTime24(text: string): string | null {
  const ampm = text.match(/(?<!\d)(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)\b/iu);
  if (ampm) {
    let h = Number(ampm[1]);
    const mm = ampm[2] ?? '00';
    const isPm = ampm[3]!.toLowerCase().startsWith('p');
    if (h >= 1 && h <= 12) {
      if (isPm && h !== 12) h += 12;
      if (!isPm && h === 12) h = 0;
      return `${String(h).padStart(2, '0')}:${mm}`;
    }
  }

  const periodFirst = text.match(
    /(?:evening|night|afternoon|shaam|sham|raat|dopahar|शाम|दोपहर|रात|సాయంత్రం|రాత్రి|మధ్యాహ్నం)\s*(?:at\s+|by\s+|around\s+)?(\d{1,2})(?::([0-5]\d))?(?:\s*(?:baje|बजे|గంటలకు|గంటలకి))?(?!\d)/iu,
  );
  if (periodFirst) {
    let h = Number(periodFirst[1]);
    const mm = periodFirst[2] ?? '00';
    if (h >= 1 && h <= 12) {
      if (h < 12) h += 12;
      return `${String(h).padStart(2, '0')}:${mm}`;
    }
  }

  const morningFirst = text.match(
    /(?:morning|subah|सुबह|ఉదయం)\s*(?:at\s+|by\s+|around\s+)?(\d{1,2})(?::([0-5]\d))?(?:\s*(?:baje|बजे|గంటలకు|గంటలకి))?(?!\d)/iu,
  );
  if (morningFirst) {
    let h = Number(morningFirst[1]);
    const mm = morningFirst[2] ?? '00';
    if (h >= 1 && h <= 12) {
      if (h === 12) h = 0;
      return `${String(h).padStart(2, '0')}:${mm}`;
    }
  }

  const bajeWithPeriod = text.match(
    /(?<!\d)(\d{1,2})(?::([0-5]\d))?\s*(?:baje|बजे|గంటలకు|గంటలకి)\s*(?:evening|shaam|शाम|సాయంత్రం)/iu,
  );
  if (bajeWithPeriod) {
    let h = Number(bajeWithPeriod[1]);
    const mm = bajeWithPeriod[2] ?? '00';
    if (h >= 1 && h <= 12) {
      if (h < 12) h += 12;
      return `${String(h).padStart(2, '0')}:${mm}`;
    }
  }

  return null;
}

export function parseDeadlineTemporal(
  text: string,
  referenceIsoDate?: string,
): DeadlineTemporal | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const time24 = extractTime24(trimmed);

  // 1. Explicit day/month formats: "December 22", "22 Dec", "22/12", "22-12"
  const monthFirst = trimmed.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/iu,
  );
  if (monthFirst) {
    const m = MONTH_MAP[monthFirst[1]!.toLowerCase()];
    const d = Number(monthFirst[2]);
    if (m && d >= 1 && d <= 31) {
      return {
        relativeDays: null,
        targetWeekday: null,
        weekOffset: null,
        explicitMonthDay: `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        time24,
      };
    }
  }

  const dayFirst = trimmed.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/iu,
  );
  if (dayFirst) {
    const d = Number(dayFirst[1]);
    const m = MONTH_MAP[dayFirst[2]!.toLowerCase()];
    if (m && d >= 1 && d <= 31) {
      return {
        relativeDays: null,
        targetWeekday: null,
        weekOffset: null,
        explicitMonthDay: `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        time24,
      };
    }
  }

  const slashDate = trimmed.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-]\d{2,4})?\b/);
  if (slashDate) {
    const d = Number(slashDate[1]);
    const m = Number(slashDate[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return {
        relativeDays: null,
        targetWeekday: null,
        weekOffset: null,
        explicitMonthDay: `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        time24,
      };
    }
  }

  const tarikh = trimmed.match(/\b(\d{1,2})\s*(?:तारीख|tarikh)\b|(?:तारीख|tarikh)\s*(\d{1,2})\b/iu);
  if (tarikh) {
    const day = Number(tarikh[1] ?? tarikh[2]);
    const ref = parseIsoDate(referenceIsoDate ?? todayIstIsoDate());
    if (ref && day >= 1 && day <= 31) {
      let m = ref.month;
      if (day < ref.day) {
        m = ref.month === 12 ? 1 : ref.month + 1;
      }
      return {
        relativeDays: null,
        targetWeekday: null,
        weekOffset: null,
        explicitMonthDay: `${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        time24,
      };
    }
  }

  // 2. Relative days: day after tomorrow / tomorrow / today / in N days / N weeks
  if (/(?<![\p{L}\p{M}])(?:day\s+after\s+tomorrow|ellundi|ఎల్లుండి|parson|parso|परसों)(?![\p{L}\p{M}])/iu.test(trimmed)) {
    return { relativeDays: 2, targetWeekday: null, weekOffset: null, explicitMonthDay: null, time24 };
  }
  if (/(?<![\p{L}\p{M}])(?:tomorrow|repu|రేపు|kal|कल)(?![\p{L}\p{M}])/iu.test(trimmed)) {
    return { relativeDays: 1, targetWeekday: null, weekOffset: null, explicitMonthDay: null, time24 };
  }
  if (/(?<![\p{L}\p{M}])(?:today|eroju|ee\s+roju|ఈరోజు|ఈ\s+రోజు|aaj|आज|on\s+arrival|on\s+delivery|on\s+drop|same\s+day)(?![\p{L}\p{M}])/iu.test(trimmed)) {
    return { relativeDays: 0, targetWeekday: null, weekOffset: null, explicitMonthDay: null, time24 };
  }

  const inDays = trimmed.match(/(?:in\s+|within\s+)?(\d{1,3})\s*(?:days?|రోజుల్లో|రోజు|दिनों|दिन)(?![\p{L}\p{M}])/iu);
  if (inDays) {
    const n = Number(inDays[1]);
    if (Number.isInteger(n) && n >= 0 && n <= 365) {
      return { relativeDays: n, targetWeekday: null, weekOffset: null, explicitMonthDay: null, time24 };
    }
  }

  const inWeeks = trimmed.match(/(?:in\s+|within\s+)?(\d{1,2})\s*(?:weeks?|हफ्ते|వారాలు)(?![\p{L}\p{M}])/iu);
  if (inWeeks) {
    const n = Number(inWeeks[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 52) {
      return { relativeDays: n * 7, targetWeekday: null, weekOffset: null, explicitMonthDay: null, time24 };
    }
  }

  // 3. Weekday (+ optional "next week" offset)
  const weekdayPatterns: Array<[RegExp, 0 | 1 | 2 | 3 | 4 | 5 | 6]> = [
    [/(?<![\p{L}\p{M}])(?:sunday|itva+r|itwa+r|ఆదివారం|रविवार|इतवार)(?![\p{L}\p{M}])/iu, 0],
    [/(?<![\p{L}\p{M}])(?:monday|సోమవారం|सोमवार)(?![\p{L}\p{M}])/iu, 1],
    [/(?<![\p{L}\p{M}])(?:tuesday|మంగళవారం|मंगलवार)(?![\p{L}\p{M}])/iu, 2],
    [/(?<![\p{L}\p{M}])(?:wednesday|బుధవారం|बुधवार)(?![\p{L}\p{M}])/iu, 3],
    [/(?<![\p{L}\p{M}])(?:thursday|గురువారం|गुरुवार)(?![\p{L}\p{M}])/iu, 4],
    [/(?<![\p{L}\p{M}])(?:friday|శుక్రవారం|शुक्रवार)(?![\p{L}\p{M}])/iu, 5],
    [/(?<![\p{L}\p{M}])(?:saturday|శనివారం|शनिवार)(?![\p{L}\p{M}])/iu, 6],
  ];

  const hasNextWeek = /(?<![\p{L}\p{M}])(?:next\s+week|వచ్చే\s+వారం|अगले\s+हफ्ते|agle\s+hafte)(?![\p{L}\p{M}])/iu.test(trimmed);
  for (const [pattern, dow] of weekdayPatterns) {
    if (pattern.test(trimmed)) {
      return {
        relativeDays: null,
        targetWeekday: dow,
        weekOffset: hasNextWeek ? 1 : 0,
        explicitMonthDay: null,
        time24,
      };
    }
  }

  if (hasNextWeek) {
    return { relativeDays: 7, targetWeekday: null, weekOffset: null, explicitMonthDay: null, time24 };
  }
  if (/(?<![\p{L}\p{M}])(?:this\s+weekend)(?![\p{L}\p{M}])/iu.test(trimmed)) {
    return { relativeDays: null, targetWeekday: 0, weekOffset: 0, explicitMonthDay: null, time24 };
  }

  return null;
}

export function isExplicitCalendarDeadline(deadline: string): boolean {
  const trimmed = deadline.trim();
  return (
    /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}\b/iu.test(trimmed) ||
    /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/iu.test(trimmed) ||
    /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/.test(trimmed)
  );
}

export function formatDeadlineDisplay(deadline: string, resolvedDeadline?: string): string {
  const cleanDeadline = deadline.trim();
  const cleanResolved = resolvedDeadline?.trim();
  if (!cleanResolved) return cleanDeadline;
  if (!cleanDeadline) return cleanResolved;
  if (cleanDeadline.toLowerCase() === cleanResolved.toLowerCase()) return cleanResolved;
  if (isExplicitCalendarDeadline(cleanDeadline)) return cleanResolved;
  return `${cleanDeadline} · ${cleanResolved}`;
}
