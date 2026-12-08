export type VoiceProviderName = "sarvam" | "wispr" | "webspeech";

export interface VoiceConfig {
  cloudSttAvailable: boolean;
  cloudTtsAvailable: boolean;
  provider: VoiceProviderName;
}

export interface TranscribeResult {
  transcript: string;
  language_code: string;
  provider: VoiceProviderName;
}

export interface SynthesizeResult {
  audioBase64: string;
  mimeType: "audio/mpeg";
}

export type TtsLanguageCode = "te-IN" | "hi-IN" | "en-IN";

export const SARVAM_KEYTERMS = [
  "2BHK",
  "3BHK",
  "Asian Paints",
  "Apex",
  "putty",
  "primer",
  "advance",
  "balance",
  "painting",
  "plumbing",
  "electrical",
  "waterproofing",
  "civil",
  "final",
  "Sunday",
  "Monday",
  "homeowner",
  "contractor",
  "maalik",
  "thekedar",
  "paint",
  "material",
] as const;

export const SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text";
export const SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech";
export const STT_TIMEOUT_MS = 12_000;
export const TTS_TIMEOUT_MS = 8_000;

export class VoiceProviderError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = "VoiceProviderError";
    this.statusCode = statusCode;
  }
}

function readSecret(name: "SARVAM_API_KEY" | "WISPR_API_KEY"): string {
  return process.env[name]?.trim() ?? "";
}

export function getVoiceConfig(): VoiceConfig {
  const sarvamKey = readSecret("SARVAM_API_KEY");
  const wisprKey = readSecret("WISPR_API_KEY");
  const requested = process.env.VOICE_PROVIDER?.trim().toLowerCase();

  if (requested === "webspeech") {
    return {
      cloudSttAvailable: false,
      cloudTtsAvailable: false,
      provider: "webspeech",
    };
  }

  if (requested === "wispr") {
    if (wisprKey) {
      return {
        cloudSttAvailable: true,
        cloudTtsAvailable: Boolean(sarvamKey),
        provider: "wispr",
      };
    }
    if (sarvamKey) {
      return {
        cloudSttAvailable: true,
        cloudTtsAvailable: true,
        provider: "sarvam",
      };
    }
    return {
      cloudSttAvailable: false,
      cloudTtsAvailable: false,
      provider: "webspeech",
    };
  }

  if (requested === "sarvam") {
    if (sarvamKey) {
      return {
        cloudSttAvailable: true,
        cloudTtsAvailable: true,
        provider: "sarvam",
      };
    }
    return {
      cloudSttAvailable: false,
      cloudTtsAvailable: false,
      provider: "webspeech",
    };
  }

  if (sarvamKey) {
    return {
      cloudSttAvailable: true,
      cloudTtsAvailable: true,
      provider: "sarvam",
    };
  }

  return {
    cloudSttAvailable: false,
    cloudTtsAvailable: false,
    provider: "webspeech",
  };
}

export function normalizeAudioMime(rawMime: string | undefined): {
  mimeType: string;
  filename: string;
} {
  const base = (rawMime ?? "").split(";")[0]?.trim().toLowerCase() ?? "";

  if (base === "audio/mp4" || base === "audio/m4a" || base === "audio/x-m4a" || base === "video/mp4") {
    return { mimeType: "audio/mp4", filename: "recording.mp4" };
  }
  if (base === "audio/webm" || base === "video/webm") {
    return { mimeType: "audio/webm", filename: "recording.webm" };
  }
  if (base === "audio/wav" || base === "audio/x-wav" || base === "audio/wave") {
    return { mimeType: "audio/wav", filename: "recording.wav" };
  }
  if (base === "audio/ogg") {
    return { mimeType: "audio/ogg", filename: "recording.ogg" };
  }
  if (base === "audio/mpeg" || base === "audio/mp3") {
    return { mimeType: "audio/mpeg", filename: "recording.mp3" };
  }
  return { mimeType: "audio/webm", filename: "recording.webm" };
}

export function normalizeTtsLanguage(value: unknown): TtsLanguageCode {
  if (value === "te-IN" || value === "hi-IN" || value === "en-IN") {
    return value;
  }
  return "en-IN";
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callSarvamStt(audioBuffer: ArrayBuffer, rawMime: string | undefined): Promise<TranscribeResult> {
  const apiKey = readSecret("SARVAM_API_KEY");
  if (!apiKey) {
    throw new VoiceProviderError("Cloud speech-to-text is not configured.", 503);
  }

  const { mimeType, filename } = normalizeAudioMime(rawMime);
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const formData = new FormData();
    const blob = new Blob([audioBuffer], { type: mimeType });
    formData.append("file", blob, filename);
    formData.append("model", "saaras:v4");
    formData.append("mode", "codemix");
    formData.append("language_code", "unknown");
    formData.append("keyterms", JSON.stringify(SARVAM_KEYTERMS));

    let response: Response;
    try {
      response = await fetchWithTimeout(
        SARVAM_STT_URL,
        {
          method: "POST",
          headers: {
            "api-subscription-key": apiKey,
          },
          body: formData,
        },
        STT_TIMEOUT_MS,
      );
    } catch {
      if (attempt < maxAttempts) {
        continue;
      }
      throw new VoiceProviderError(
        "Voice transcription timed out or failed to connect. Please try again.",
        504,
      );
    }

    if (response.status >= 500 && attempt < maxAttempts) {
      continue;
    }

    if (!response.ok) {
      const statusCode = response.status >= 500 ? 502 : 400;
      throw new VoiceProviderError(
        statusCode === 400
          ? "Could not understand the recording. Please hold the mic and speak clearly."
          : "Voice transcription service is temporarily unavailable.",
        statusCode,
      );
    }

    let data: { transcript?: unknown; language_code?: unknown };
    try {
      data = (await response.json()) as { transcript?: unknown; language_code?: unknown };
    } catch {
      throw new VoiceProviderError("Invalid response from transcription service.", 502);
    }

    return {
      transcript: typeof data.transcript === "string" ? data.transcript.trim() : "",
      language_code: typeof data.language_code === "string" ? data.language_code : "unknown",
      provider: "sarvam",
    };
  }

  throw new VoiceProviderError("Voice transcription service is temporarily unavailable.", 502);
}

async function callSarvamTts(text: string, languageCode: TtsLanguageCode): Promise<SynthesizeResult> {
  const apiKey = readSecret("SARVAM_API_KEY");
  if (!apiKey) {
    throw new VoiceProviderError("Cloud text-to-speech is not configured.", 503);
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      SARVAM_TTS_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          text: text.slice(0, 500),
          target_language_code: languageCode,
          model: "bulbul:v3",
          speaker: "priya",
          pace: 1.0,
          output_audio_codec: "mp3",
        }),
      },
      TTS_TIMEOUT_MS,
    );
  } catch {
    throw new VoiceProviderError("Voice synthesis timed out.", 504);
  }

  if (!response.ok) {
    throw new VoiceProviderError("Voice synthesis service is temporarily unavailable.", 502);
  }

  let data: { audios?: unknown };
  try {
    data = (await response.json()) as { audios?: unknown };
  } catch {
    throw new VoiceProviderError("Invalid response from voice synthesis service.", 502);
  }

  const audioBase64 =
    Array.isArray(data.audios) && typeof data.audios[0] === "string" ? data.audios[0] : "";
  if (!audioBase64) {
    throw new VoiceProviderError("Voice synthesis returned empty audio.", 502);
  }

  return {
    audioBase64,
    mimeType: "audio/mpeg",
  };
}

export async function transcribeAudio(
  audioBuffer: ArrayBuffer,
  rawMime: string | undefined,
): Promise<TranscribeResult> {
  const config = getVoiceConfig();
  if (!config.cloudSttAvailable) {
    throw new VoiceProviderError("Cloud speech-to-text is not configured.", 503);
  }

  if (config.provider === "sarvam") {
    return callSarvamStt(audioBuffer, rawMime);
  }

  if (config.provider === "wispr") {
    throw new VoiceProviderError("Wispr STT adapter is not yet enabled on this server.", 501);
  }

  throw new VoiceProviderError("Cloud speech-to-text is not enabled.", 503);
}

export async function synthesizeSpeech(
  text: string,
  languageCode: TtsLanguageCode,
): Promise<SynthesizeResult> {
  const config = getVoiceConfig();
  if (!config.cloudTtsAvailable) {
    throw new VoiceProviderError("Cloud text-to-speech is not configured.", 503);
  }

  return callSarvamTts(text, languageCode);
}
