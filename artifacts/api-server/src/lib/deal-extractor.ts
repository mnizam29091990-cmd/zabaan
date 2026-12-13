export type ExtractedLanguageCode = "te-IN" | "hi-IN" | "en-IN";
export type ExtractedTrade =
  | "painting"
  | "plumbing"
  | "electrical"
  | "carpentry"
  | "ac_repair"
  | "civil"
  | "auto_cab"
  | "domestic_help"
  | "tailoring"
  | "catering"
  | "events_services"
  | "delivery"
  | "other";
export type ExtractedMaterialsOwnership = "homeowner" | "contractor" | null;

const SERVICE_ONLY_TRADES = new Set<ExtractedTrade>([
  "auto_cab",
  "delivery",
  "domestic_help",
]);

export interface DeadlineTemporal {
  relativeDays: number | null;
  targetWeekday: 0 | 1 | 2 | 3 | 4 | 5 | 6 | null;
  weekOffset: 0 | 1 | null;
  explicitMonthDay: string | null;
  time24: string | null;
}

export type UtteranceIntent =
  | "new_deal"
  | "correction"
  | "lock_command"
  | "mic_check"
  | "non_deal_noise";

export interface ExtractedDeal {
  utteranceIntent: UtteranceIntent;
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
  materialsNotApplicable: boolean;
  voiceLockRequested: boolean;
  deadline: string | null;
  deadlineTemporal: DeadlineTemporal | null;
}

export type ExtractDealResult =
  | { fallback: true; extractionEngine: "stage0-fallback" }
  | { fallback: false; extractionEngine: "sarvam-105b"; deal: ExtractedDeal };

export const SARVAM_CHAT_URL = "https://api.sarvam.ai/v1/chat/completions";
export const SARVAM_EXTRACTOR_MODEL = "sarvam-105b-conversations";
export const EXTRACT_TIMEOUT_MS = 7_000;

const SYSTEM_PROMPT = `You extract structured informal service/construction agreement fields from messy, code-mixed Indian speech (English, Hindi, Telugu, Hinglish, Tenglish, Tamil, Kannada, Marathi).

Rules:
1. Intent routing ("utteranceIntent"):
   - "new_deal": speaker is stating a new job/service/fare agreement.
   - "correction": follow-up utterance modifying or adding fields to an existingDeal.
   - "lock_command": follow-up utterance primarily confirming/locking an existingDeal.
   - "mic_check": speaker is testing the microphone ("hello testing", "check 1 2 3", "can you hear me").
   - "non_deal_noise": filler/chatter with no job, service, or deal terms.
2. Spoken numbers & open-trade scope:
   - Convert spoken numbers in any Indian language to exact numeric rupees ("four fifty" -> 450, "eighteen hundred" -> 1800, "twenty two thousand" -> 22000, "बाईस हजार" -> 22000, "ఇరవై రెండు వేలు" -> 22000). NEVER confuse room counts, coats, or durations ("two BHK", "three coats", "five days") with rupee amounts.
   - Classify "trade" into: "painting", "plumbing", "electrical", "carpentry", "ac_repair", "civil", "auto_cab", "domestic_help", "tailoring", "catering", "delivery", "events_services", "other".
   - Photography, videography, decoration and event work belong to events_services. Use catering or tailoring for those specific event services. Passenger transport is auto_cab.
   - A bare quoted number is the price even WITHOUT ₹ or currency words. Extract it into total, not just workScope or completion. Examples: Auto fare 450 to Electronic City -> total 450; charge 250 -> total 250; total 3500 -> total 3500; bathroom tap and pipe replacement 2,400, spares extra, tomorrow 6 PM -> total 2400. Never count 2BHK, 6 PM, addresses, phone digits or quantities. Return quotedPrice as independent evidence of the stated overall quote only (never advance, split payment, or an unchanged prior total).
   - NEVER default unknown trades to "Painting Work". Extract a concise 2-6 word "workScope" stripping greetings, prices, and fillers (e.g., "AC gas refill", "Auto to Electronic City", "Wardrobe repair"). For mic_check/non_deal_noise return workScope: "" and total: null.
3. Self-corrections & repeated mentions (LATEST-WINS):
   - "₹25,000 no wait ₹22,000" -> total: 22000. Repeating "₹1,000 advance" three times -> advance: 1000, NOT 3000.
4. Classify the pricing of parts, supplies or materials, not who physically goes shopping. This MUST be decided even if the word 'materials' is absent.
   - "owner_buys" = customer bears extra charges or provides materials. Examples: spares extra, parts separate, labour only, material alag se, మెటీరియల్ మాదే, owner buys, sirf mazdoori. "Bathroom tap and pipe replacement 2,400, spares extra, finish tomorrow by 6 PM" -> materialsOwnership: "owner_buys", total: 2400, relativeDays: 1, time24: "18:00". 'Extra' is explicit exclusion, NOT unknown.
   - "contractor_includes" = included in quote or contractor provides: material included, with paint, samaan sahit, owner नहीं लेगा मैं ले लूँगा मेरे तरफ से, owner kaadu paint nene thestha. Respect corrections and negations.
   - null ONLY when no inclusion, exclusion or ownership is expressed. For physical jobs with unstated ownership set materialsNotApplicable false.
   - ONLY for pure transport/service trades ("auto_cab", "delivery", "domestic_help", or service-only events_services such as photography or videography without supplies) when materials are unmentioned, set "materialsOwnership": null and "materialsNotApplicable": true.
5. Explicit completion vs. relative remainder (ZERO LLM MATH):
   - A single advance is NOT the total. For total 3500, 1000 advance today return total 3500, advance 1000, completion null. For AC gas refill 3000 total, 4000 advance keep both as spoken even if impossible. On an advance correction NEVER echo the old balance.
   - NEVER invent or fix bad arithmetic. If an explicit completion/balance number is stated and not retracted, return that exact number in "completion" and "completionIsRelativeRemainder": false.
   - If the speaker states a relative remainder ("మిగతా amount", "बाकी पैसा", "bacha hua", "remaining amount", "rest of the amount") OR retracts a misspoken balance number with "sorry"/"नहीं"/"కాదు" followed by a remainder phrase, DISCARD the retracted number (do NOT put it in "midWork" or "completion"), set "completion": null and "completionIsRelativeRemainder": true.
6. Phone number tail correction: if a 10-digit Indian mobile number is followed by corrected ending digits with "sorry" (e.g., "9105622888 ... 228888 sorry"), apply the tail correction ("9105228888").
7. Semantic deadline & structured temporal extraction:
   - For a same-day ride, payment on reaching the destination (pay on arrival, on arrival, దిగినప్పుడు ఇస్తాను, diginappudu, pahunchne par, पहुँचने पर) means deadline: "on arrival", deadlineTemporal.relativeDays: 0. Preserve any explicitly different travel date.
   - Map other immediate completion terms ("on delivery", "on drop", "same day", "today", "aaj", "eroju") to deadline: "today" with deadlineTemporal.relativeDays: 0.
   - Return deadline: null and deadlineTemporal: null for vague terms like "on completion" on multi-day jobs.
   - Always keep the spoken deadline text in "deadline" alongside "deadlineTemporal". NEVER calculate calendar dates or guess the current year.
8. Semantic lock intent ("voiceLockRequested"):
   - Understand ASR spacing and punctuation: Lockit., lock it, lock chey, lock cheyy, lock చేయి, lock kar do are affirmative commands even at the end of a new quote. Retain all agreement fields, use new_deal and voiceLockRequested true. Never lock for negations, questions or hypothetical commands.
   - Set "voiceLockRequested": true ONLY when the speaker naturally commands to lock/seal/confirm/finalize the deal in any language ("lock it", "lock the deal", "seal it", "pakka karo", "पक्का करो", "लॉक करो", "lock cheyyi", "ఖరారు చేయి", etc.). Otherwise false.
9. Non-destructive Step 02 follow-up extraction:
   - When an existingDeal JSON is provided, extract ONLY the fields explicitly added or changed in the new utterance, leaving all unmentioned fields as null (and workScope: "", trade: "other" if unchanged). If the follow-up introduces a new deadline, populate the new deadline and deadlineTemporal completely.
10. Return ONLY valid JSON with these exact keys (no spokenReply or extra keys):
{
  "utteranceIntent": "new_deal" | "correction" | "lock_command" | "mic_check" | "non_deal_noise",
  "detectedLanguage": "te-IN" | "hi-IN" | "en-IN",
  "trade": "painting" | "plumbing" | "electrical" | "carpentry" | "ac_repair" | "civil" | "auto_cab" | "domestic_help" | "tailoring" | "catering" | "delivery" | "events_services" | "other",
  "workScope": string,
  "contractorName": string | null,
  "ownerPhone": "10 digits only if spoken, else null",
  "total": number | null,
  "quotedPrice": number | null,
  "advance": number | null,
  "midWork": number | null,
  "completion": number | null,
  "completionIsRelativeRemainder": boolean,
  "materialsOwnership": "owner_buys" | "contractor_includes" | null,
  "materialsNotApplicable": boolean,
  "voiceLockRequested": boolean,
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

const VALID_TRADES = new Set<ExtractedTrade>([
  "painting",
  "plumbing",
  "electrical",
  "carpentry",
  "ac_repair",
  "civil",
  "auto_cab",
  "domestic_help",
  "tailoring",
  "catering",
  "delivery",
  "events_services",
  "other",
]);

function sanitizeTrade(value: unknown): ExtractedTrade {
  if (typeof value !== "string") return "other";
  const normalized = value.trim().toLowerCase().replace(/[\s/-]+/g, "_");
  if (VALID_TRADES.has(normalized as ExtractedTrade)) {
    return normalized as ExtractedTrade;
  }
  if (new Set(["photography", "videography", "events", "decoration"]).has(normalized)) return "events_services";
  if (normalized === "transport") return "auto_cab";
  if (normalized === "civil_work") return "civil";
  if (normalized === "ac" || normalized === "ac_service") return "ac_repair";
  if (normalized === "auto" || normalized === "cab" || normalized === "taxi") return "auto_cab";
  if (normalized === "maid" || normalized === "househelp") return "domestic_help";
  return "other";
}

function sanitizeMaterialsOwnership(value: unknown): ExtractedMaterialsOwnership {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "homeowner" || normalized === "owner" || normalized === "owner_buys") return "homeowner";
  if (normalized === "contractor" || normalized === "contractor_includes") return "contractor";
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

const VALID_INTENTS = new Set<UtteranceIntent>([
  "new_deal",
  "correction",
  "lock_command",
  "mic_check",
  "non_deal_noise",
]);

function sanitizeUtteranceIntent(
  value: unknown,
  hasDealSignal: boolean,
  voiceLockRequested: boolean,
): UtteranceIntent {
  if (typeof value === "string" && VALID_INTENTS.has(value as UtteranceIntent)) {
    return value as UtteranceIntent;
  }
  if (voiceLockRequested && !hasDealSignal) return "lock_command";
  return hasDealSignal ? "new_deal" : "non_deal_noise";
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

  const trade = sanitizeTrade(obj.trade);
  const materialsOwnership = sanitizeMaterialsOwnership(obj.materialsOwnership);
  const materialsNotApplicable =
    materialsOwnership === null &&
    (SERVICE_ONLY_TRADES.has(trade) || (trade === "events_services" &&
      (obj.materialsNotApplicable === true || obj.trade === "photography" || obj.trade === "videography")));
  const total = sanitizePositiveNumber(obj.total) ?? sanitizePositiveNumber(obj.quotedPrice)
    ?? sanitizePositiveNumber(obj.totalAmount) ?? sanitizePositiveNumber(obj.fare) ?? sanitizePositiveNumber(obj.charge);
  const advance = sanitizePositiveNumber(obj.advance);
  const midWork = sanitizePositiveNumber(obj.midWork);
  const completion = sanitizePositiveNumber(obj.completion);
  const completionIsRelativeRemainder =
    completion === null && obj.completionIsRelativeRemainder === true;
  const voiceLockRequested = obj.voiceLockRequested === true;
  const deadline = sanitizeString(obj.deadline, 80);
  const deadlineTemporal = sanitizeDeadlineTemporal(obj.deadlineTemporal);
  const hasDealSignal = Boolean(
    workScope ||
    total !== null ||
    advance !== null ||
    midWork !== null ||
    completion !== null ||
    materialsOwnership !== null ||
    deadline ||
    deadlineTemporal,
  );
  const utteranceIntent = sanitizeUtteranceIntent(
    obj.utteranceIntent,
    hasDealSignal,
    voiceLockRequested,
  );

  return {
    utteranceIntent,
    detectedLanguage: sanitizeLanguage(obj.detectedLanguage, languageHint),
    trade,
    workScope,
    contractorName: sanitizeString(obj.contractorName, 80),
    ownerPhone: sanitizePhone(obj.ownerPhone),
    total,
    advance,
    midWork,
    completion,
    completionIsRelativeRemainder,
    materialsOwnership,
    materialsNotApplicable,
    voiceLockRequested,
    deadline,
    deadlineTemporal,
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
  existingDeal?: unknown;
  previousDeal?: unknown;
}

export async function extractDealFromTranscript(
  input: ExtractDealInput,
  fetchImpl: typeof fetch = fetch,
  reportFallback?: (reason: string) => void,
): Promise<ExtractDealResult> {
  function fallback(reason: string): ExtractDealResult {
    reportFallback?.(reason);
    return { fallback: true, extractionEngine: "stage0-fallback" };
  }
  const apiKey = process.env.SARVAM_API_KEY?.trim() ?? "";
  const voiceProvider = process.env.VOICE_PROVIDER?.trim().toLowerCase();
  if (!apiKey || voiceProvider === "webspeech") {
    return fallback(voiceProvider === "webspeech" ? "cloud_disabled" : "cloud_unconfigured");
  }

  const transcript = typeof input.transcript === "string" ? input.transcript.trim() : "";
  if (!transcript) {
    return fallback("empty_input");
  }

  const languageHint = typeof input.language_code === "string" ? input.language_code.trim() : undefined;
  const priorDeal = input.existingDeal ?? input.previousDeal;
  const existingDealBlock =
    priorDeal && typeof priorDeal === "object"
      ? `\nExisting deal JSON (extract ONLY fields explicitly added or changed in this follow-up utterance; leave unmentioned fields null):\n${JSON.stringify(priorDeal)}\n`
      : "";

  const userContent = [
    languageHint ? `STT language hint: ${languageHint}` : "",
    existingDealBlock,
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
        temperature: 0,
        max_tokens: 600,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userContent },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return fallback(`provider_http_${response.status}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    const sanitized = parseAndSanitizeModelContent(content, languageHint, transcript);
    if (!sanitized) {
      return fallback("invalid_model_output");
    }

    return { fallback: false, extractionEngine: "sarvam-105b", deal: sanitized };
  } catch (error) {
    return fallback(controller.signal.aborted ? "provider_timeout" : error instanceof SyntaxError ? "invalid_provider_json" : "provider_error");
  } finally {
    clearTimeout(timer);
  }
}
