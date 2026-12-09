export type ExtractedLanguageCode = "te-IN" | "hi-IN" | "en-IN";
export type ExtractedTrade = "painting" | "plumbing" | "electrical" | "civil" | "other";
export type ExtractedMaterialsOwnership = "homeowner" | "contractor" | null;

export interface DeadlineTemporal {
  relativeDays: number | null;
  targetWeekday: 0 | 1 | 2 | 3 | 4 | 5 | 6 | null;
  weekOffset: 0 | 1 | null;
  explicitMonthDay: string | null;
  time24: string | null;
}

export interface ExtractedDeal {
  detectedLanguage: ExtractedLanguageCode;
  trade: ExtractedTrade;
  workScope: string;
  contractorName: string | null;
  ownerPhone: string | null;
  total: number | null;
  advance: number | null;
  midWork: number | null;
  completion: number | null;
  completionIsRelativeRemainder: boolean;
  materialsOwnership: ExtractedMaterialsOwnership;
  deadline: string | null;
  deadlineTemporal: DeadlineTemporal | null;
}

export type ExtractDealResult =
  | { fallback: true }
  | { fallback: false; deal: ExtractedDeal };

export const SARVAM_CHAT_URL = "https://api.sarvam.ai/v1/chat/completions";
export const SARVAM_EXTRACTOR_MODEL = "sarvam-105b-conversations";
export const EXTRACT_TIMEOUT_MS = 8_000;

const SYSTEM_PROMPT = `You extract structured home-repair/construction agreement fields from messy, code-mixed Indian speech (Telugu, Tenglish, Hindi, Hinglish, Tamil, Kannada, Marathi, English).

Rules:
1. Handle mid-sentence self-corrections and repeated mentions using LATEST-WINS semantics:
   - If the speaker says ₹25,000 then corrects to ₹22,000, total is 22000.
   - If the speaker repeats ₹1,000 advance three times, advance is 1000, NOT 3000.
2. Handle negated and first-person materials ownership accurately:
   - "owner नहीं लेगा, मैं ले लूँगा मेरे तरफ से" / "owner kaadu, paint nene thestha" -> "contractor".
   - "owner buys" / "labour only" / "sirf mazdoori" / "coolie matrame" / "saman maalik layega" -> "homeowner".
3. CRITICAL GUARDRAIL: If materials/paint/wiring/parts ownership is NOT explicitly mentioned anywhere in the transcript, return "materialsOwnership": null. NEVER guess or default it.
4. CRITICAL GUARDRAIL: Explicit completion numbers vs. relative remainder:
   - Do NOT invent or fix bad arithmetic. If the speaker states an explicit numeric completion/balance amount and does NOT retract it, extract that exact number in "completion" and set "completionIsRelativeRemainder": false (e.g., "total 20000, advance 5000, balance 10000" MUST return total: 20000, advance: 5000, completion: 10000, completionIsRelativeRemainder: false).
   - If the speaker refers to the final payment as a relative remainder without stating an explicit number—OR retracts a misspoken balance number with "sorry" / "no wait" / "नहीं" / "కాదు" followed by a remainder phrase ("మిగతా amount", "migatha", "బాకీ", "baaki", "बाकी पैसा", "बचा हुआ", "bacha hua", "remaining amount", "balance amount", "rest of the amount", "ఎంత ఉంటుందో అంత")—DISCARD the retracted number completely (do NOT put it in "midWork" or "completion"), set "completion": null, and set "completionIsRelativeRemainder": true. Only set "midWork" when an explicit mid-stage milestone (like halfway, 50% work, after primer, after wiring, after putty) is stated.
5. Phone number self-correction: If a speaker gives a 10-digit Indian mobile number and then corrects the ending digits with "sorry" (e.g., "9105622888 ... 228888 sorry"), replace the last N digits of the 10-digit number with the corrected digits (e.g., "9105228888") in "ownerPhone".
6. Structured temporal extraction ("deadlineTemporal"):
   - Always keep the spoken deadline text in "deadline" (e.g. "next week Tuesday", "Sunday", "tomorrow") alongside "deadlineTemporal".
   - Do NOT calculate calendar dates or guess the current year—ONLY extract the structured fields in "deadlineTemporal" (or null if no deadline is mentioned):
     * "relativeDays": integer or null (0 = today/aaj/eroju, 1 = tomorrow/kal/repu, 2 = day after/parson/ellundi, N = "in N days")
     * "targetWeekday": 0|1|2|3|4|5|6 or null (0=Sunday ... 6=Saturday)
     * "weekOffset": 0 | 1 | null (0 = upcoming/this week; 1 = explicitly "next week" / "వచ్చే వారం" / "अगले हफ्ते")
     * "explicitMonthDay": "MM-DD" or null if an explicit date like "December 22" or "22 tarikh" is spoken
     * "time24": "HH:mm" ONLY if a specific time is spoken ("evening 6 PM"/"సాయంత్రం 6"/"शाम 6 बजे" -> "18:00"); else null
7. If a previous deal JSON is provided for a follow-up correction, preserve all unchanged fields from the previous deal and update ONLY fields explicitly modified or added in the new utterance. If the follow-up correction introduces a new deadline, OVERWRITE the previous "deadlineTemporal" completely so old dates/times do not leak.
8. Return ONLY valid JSON with these exact keys:
{
  "detectedLanguage": "te-IN" | "hi-IN" | "en-IN",
  "trade": "painting" | "plumbing" | "electrical" | "civil" | "other",
  "workScope": "concise 2-6 word scope, strip greetings, prices, and fillers, e.g. '2BHK Painting' or 'Fan repair & wiring'",
  "contractorName": string | null,
  "ownerPhone": "10 digits only if spoken, else null",
  "total": number | null,
  "advance": number | null,
  "midWork": number | null,
  "completion": number | null,
  "completionIsRelativeRemainder": boolean,
  "materialsOwnership": "homeowner" | "contractor" | null,
  "deadline": string | null,
  "deadlineTemporal": {
    "relativeDays": number | null,
    "targetWeekday": 0 | 1 | 2 | 3 | 4 | 5 | 6 | null,
    "weekOffset": 0 | 1 | null,
    "explicitMonthDay": "MM-DD" | null,
    "time24": "HH:mm" | null
  } | null
}`;

function sanitizePositiveNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  let num: number;
  if (typeof value === "number") {
    num = value;
  } else if (typeof value === "string") {
    const cleaned = value.replace(/[₹,\s]/g, "");
    if (!cleaned || !/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
    num = Number(cleaned);
  } else {
    return null;
  }
  if (!Number.isFinite(num) || num <= 0 || num > 999_999_999) return null;
  return Math.round(num * 100) / 100;
}

function sanitizeString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function sanitizePhone(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  let digits = String(value).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits.length === 10 ? digits : null;
}

function sanitizeLanguage(value: unknown, fallbackHint?: string): ExtractedLanguageCode {
  if (value === "te-IN" || value === "hi-IN" || value === "en-IN") return value;
  if (fallbackHint === "te-IN" || fallbackHint === "hi-IN" || fallbackHint === "en-IN") {
    return fallbackHint;
  }
  return "en-IN";
}

function sanitizeTrade(value: unknown): ExtractedTrade {
  if (typeof value !== "string") return "other";
  const normalized = value.trim().toLowerCase();
  if (
    normalized === "painting" ||
    normalized === "plumbing" ||
    normalized === "electrical" ||
    normalized === "civil" ||
    normalized === "other"
  ) {
    return normalized;
  }
  if (normalized === "civil work") return "civil";
  return "other";
}

function sanitizeMaterialsOwnership(value: unknown): ExtractedMaterialsOwnership {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "homeowner" || normalized === "owner") return "homeowner";
  if (normalized === "contractor") return "contractor";
  return null;
}

function sanitizeDeadlineTemporal(raw: unknown): DeadlineTemporal | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  let relativeDays: number | null = null;
  if (typeof obj.relativeDays === "number" && Number.isInteger(obj.relativeDays) && obj.relativeDays >= 0 && obj.relativeDays <= 3650) {
    relativeDays = obj.relativeDays;
  }

  let targetWeekday: 0 | 1 | 2 | 3 | 4 | 5 | 6 | null = null;
  if (typeof obj.targetWeekday === "number" && Number.isInteger(obj.targetWeekday) && obj.targetWeekday >= 0 && obj.targetWeekday <= 6) {
    targetWeekday = obj.targetWeekday as 0 | 1 | 2 | 3 | 4 | 5 | 6;
  }

  let weekOffset: 0 | 1 | null = null;
  if (obj.weekOffset === 0 || obj.weekOffset === 1) {
    weekOffset = obj.weekOffset;
  }

  let explicitMonthDay: string | null = null;
  if (typeof obj.explicitMonthDay === "string") {
    const trimmed = obj.explicitMonthDay.trim();
    if (/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(trimmed)) {
      explicitMonthDay = trimmed;
    }
  }

  let time24: string | null = null;
  if (typeof obj.time24 === "string") {
    const trimmed = obj.time24.trim();
    if (/^([01]\d|2[0-3]):([0-5]\d)$/.test(trimmed)) {
      time24 = trimmed;
    }
  }

  if (
    relativeDays === null &&
    targetWeekday === null &&
    explicitMonthDay === null &&
    time24 === null
  ) {
    return null;
  }

  return {
    relativeDays,
    targetWeekday,
    weekOffset,
    explicitMonthDay,
    time24,
  };
}

export function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1]!.trim() : trimmed;
}

export function sanitizeExtractedDeal(
  raw: unknown,
  languageHint?: string,
): ExtractedDeal | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const workScope = sanitizeString(obj.workScope, 120) ?? "";

  const completion = sanitizePositiveNumber(obj.completion);
  const completionIsRelativeRemainder =
    completion === null && obj.completionIsRelativeRemainder === true;

  return {
    detectedLanguage: sanitizeLanguage(obj.detectedLanguage, languageHint),
    trade: sanitizeTrade(obj.trade),
    workScope,
    contractorName: sanitizeString(obj.contractorName, 80),
    ownerPhone: sanitizePhone(obj.ownerPhone),
    total: sanitizePositiveNumber(obj.total),
    advance: sanitizePositiveNumber(obj.advance),
    midWork: sanitizePositiveNumber(obj.midWork),
    completion,
    completionIsRelativeRemainder,
    materialsOwnership: sanitizeMaterialsOwnership(obj.materialsOwnership),
    deadline: sanitizeString(obj.deadline, 80),
    deadlineTemporal: sanitizeDeadlineTemporal(obj.deadlineTemporal),
  };
}

function applyTranscriptPhoneTailCorrection(
  ownerPhone: string | null,
  transcript?: string,
): string | null {
  if (!ownerPhone || !transcript) return ownerPhone;
  const idx = transcript.indexOf(ownerPhone);
  if (idx < 0) return ownerPhone;
  const after = transcript.slice(idx + ownerPhone.length, Math.min(transcript.length, idx + ownerPhone.length + 80));
  const tailMatch =
    after.match(/(?<!\d)(\d{4,8})\s*,?\s*(?:sorry|no\s+wait|కాదు|नहीं)/iu) ??
    after.match(/(?:sorry|no\s+wait|కాదు|नहीं)\s*,?\s*(\d{4,8})(?!\d)/iu);
  if (!tailMatch?.[1]) return ownerPhone;
  const tail = tailMatch[1];
  return `${ownerPhone.slice(0, 10 - tail.length)}${tail}`;
}

export function parseAndSanitizeModelContent(
  content: unknown,
  languageHint?: string,
  transcript?: string,
): ExtractedDeal | null {
  if (typeof content !== "string" || !content.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(stripJsonCodeFences(content));
    const sanitized = sanitizeExtractedDeal(parsed, languageHint);
    if (!sanitized) return null;
    sanitized.ownerPhone = applyTranscriptPhoneTailCorrection(sanitized.ownerPhone, transcript);
    return sanitized;
  } catch {
    return null;
  }
}

export interface ExtractDealInput {
  transcript: string;
  language_code?: string;
  previousDeal?: unknown;
}

export async function extractDealFromTranscript(
  input: ExtractDealInput,
  fetchImpl: typeof fetch = fetch,
): Promise<ExtractDealResult> {
  const apiKey = process.env.SARVAM_API_KEY?.trim() ?? "";
  const voiceProvider = process.env.VOICE_PROVIDER?.trim().toLowerCase();
  if (!apiKey || voiceProvider === "webspeech") {
    return { fallback: true };
  }

  const transcript = typeof input.transcript === "string" ? input.transcript.trim() : "";
  if (!transcript) {
    return { fallback: true };
  }

  const languageHint = typeof input.language_code === "string" ? input.language_code.trim() : undefined;
  const previousDealBlock =
    input.previousDeal && typeof input.previousDeal === "object"
      ? `\nPrevious agreed deal JSON (preserve unchanged fields, update only changed fields):\n${JSON.stringify(input.previousDeal)}\n`
      : "";

  const userContent = [
    languageHint ? `STT language hint: ${languageHint}` : "",
    previousDealBlock,
    `Transcript:\n${transcript.slice(0, 4000)}`,
  ]
    .filter(Boolean)
    .join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EXTRACT_TIMEOUT_MS);

  try {
    const response = await fetchImpl(SARVAM_CHAT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model: SARVAM_EXTRACTOR_MODEL,
        temperature: 0.1,
        max_tokens: 550,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userContent },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { fallback: true };
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    const sanitized = parseAndSanitizeModelContent(content, languageHint, transcript);
    if (!sanitized) {
      return { fallback: true };
    }

    return { fallback: false, deal: sanitized };
  } catch {
    return { fallback: true };
  } finally {
    clearTimeout(timer);
  }
}
