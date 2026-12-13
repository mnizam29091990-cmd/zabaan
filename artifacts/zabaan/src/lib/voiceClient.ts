import type { ExtractedDeal, PreviousDealPayload } from '@/lib/neuroSymbolic';

export type VoiceProviderName = 'sarvam' | 'wispr' | 'webspeech';

export type ExtractionEngine = 'sarvam-105b' | 'stage0-fallback';

export type ExtractDealResponse =
  | { fallback: true; extractionEngine: 'stage0-fallback'; fallbackReason: string }
  | { fallback: false; extractionEngine: 'sarvam-105b'; deal: ExtractedDeal };

export const EXTRACT_DEAL_TIMEOUT_MS = 7_000;

export interface VoiceConfig {
  fallbackReason?: string;
  cloudSttAvailable: boolean;
  cloudTtsAvailable: boolean;
  provider: VoiceProviderName;
}

export interface TranscribeResponse {
  transcript: string;
  language_code: string;
  provider: VoiceProviderName;
}

export interface CloudTtsResponse {
  audioBase64: string;
  mimeType: string;
}

export const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  cloudSttAvailable: false,
  cloudTtsAvailable: false,
  provider: 'webspeech',
};

export const RECORDER_MIME_CANDIDATES = [
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
] as const;

export const MAX_RECORDING_MS = 28_000;
export const MIN_AUDIO_BYTES = 200;
export const NO_SPEECH_MESSAGE = 'No speech detected. Hold the mic and speak your deal.';

export function apiUrl(path: string): string {
  const base = import.meta.env.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${path.replace(/^\/+/, '')}`;
}

export function pickRecorderMimeType(
  recorderCtor: typeof MediaRecorder | undefined = typeof MediaRecorder !== 'undefined' ? MediaRecorder : undefined,
): string | undefined {
  if (!recorderCtor || typeof recorderCtor.isTypeSupported !== 'function') {
    return undefined;
  }
  for (const candidate of RECORDER_MIME_CANDIDATES) {
    try {
      if (recorderCtor.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore unsupported candidate probes
    }
  }
  return undefined;
}

export function normalizeUploadMeta(rawMime: string | undefined): {
  mimeType: string;
  filename: string;
} {
  const base = (rawMime ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (base === 'audio/mp4' || base === 'audio/m4a' || base === 'audio/x-m4a' || base === 'video/mp4') {
    return { mimeType: 'audio/mp4', filename: 'recording.mp4' };
  }
  if (base === 'audio/wav' || base === 'audio/x-wav') {
    return { mimeType: 'audio/wav', filename: 'recording.wav' };
  }
  if (base === 'audio/ogg') {
    return { mimeType: 'audio/ogg', filename: 'recording.ogg' };
  }
  return { mimeType: 'audio/webm', filename: 'recording.webm' };
}

export async function fetchVoiceConfig(): Promise<VoiceConfig> {
  if (typeof fetch !== 'function') return { ...DEFAULT_VOICE_CONFIG, fallbackReason: 'fetch_unavailable' };
  try {
    const response = await fetch(apiUrl('api/voice-config'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return { ...DEFAULT_VOICE_CONFIG, fallbackReason: `config_http_${response.status}` };
    const data = (await response.json()) as Partial<VoiceConfig>;
    const provider: VoiceProviderName =
      data.provider === 'sarvam' || data.provider === 'wispr' || data.provider === 'webspeech'
        ? data.provider
        : 'webspeech';
    return {
      cloudSttAvailable: Boolean(data.cloudSttAvailable),
      cloudTtsAvailable: Boolean(data.cloudTtsAvailable),
      provider,
    };
  } catch (error) {
    return { ...DEFAULT_VOICE_CONFIG, fallbackReason: error instanceof SyntaxError ? 'invalid_config' : 'config_network_error' };
  }
}

export async function transcribeRecording(
  blob: Blob,
  signal?: AbortSignal,
): Promise<TranscribeResponse> {
  const { mimeType, filename } = normalizeUploadMeta(blob.type);
  const uploadBlob = blob.type === mimeType ? blob : new Blob([blob], { type: mimeType });
  const formData = new FormData();
  formData.append('audio', uploadBlob, filename);

  const response = await fetch(apiUrl('api/transcribe'), {
    method: 'POST',
    body: formData,
    signal,
  });

  let data: { transcript?: unknown; language_code?: unknown; provider?: unknown; error?: unknown } = {};
  try {
    data = (await response.json()) as typeof data;
  } catch {
    // Non-JSON response
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : 'Voice transcription failed. Please try again or use Custom Text.';
    throw new Error(message);
  }

  const provider: VoiceProviderName =
    data.provider === 'sarvam' || data.provider === 'wispr' || data.provider === 'webspeech'
      ? data.provider
      : 'sarvam';

  return {
    transcript: typeof data.transcript === 'string' ? data.transcript.trim() : '',
    language_code: typeof data.language_code === 'string' ? data.language_code : 'unknown',
    provider,
  };
}

export async function requestCloudTts(
  text: string,
  languageCode: string,
  signal?: AbortSignal,
): Promise<CloudTtsResponse | null> {
  if (typeof fetch !== 'function' || !text.trim()) return null;
  try {
    const response = await fetch(apiUrl('api/tts'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ text: text.slice(0, 500), language_code: languageCode }),
      signal,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { audioBase64?: unknown; mimeType?: unknown };
    if (typeof data.audioBase64 !== 'string' || !data.audioBase64) return null;
    return {
      audioBase64: data.audioBase64,
      mimeType: typeof data.mimeType === 'string' && data.mimeType ? data.mimeType : 'audio/mpeg',
    };
  } catch {
    return null;
  }
}

function local(fallbackReason: string): ExtractDealResponse {
  return { fallback: true, extractionEngine: 'stage0-fallback', fallbackReason };
}

// Never forward provider text, request bodies or arbitrary error messages to the clipboard.
function safeReason(value: unknown): string {
  return typeof value === 'string' && /^(?:cloud_disabled|cloud_unconfigured|empty_input|provider_http_\d{3}|invalid_model_output|provider_timeout|invalid_provider_json|provider_error|server_error|timeout)$/.test(value)
    ? value : 'server_fallback';
}

export async function extractDealWithCloud(
  params: {
    transcript: string;
    language_code?: string;
    existingDeal?: PreviousDealPayload;
    previousDeal?: PreviousDealPayload;
  },
  signal?: AbortSignal,
): Promise<ExtractDealResponse> {
  if (typeof fetch !== 'function' || !params.transcript.trim()) {
    return local(!params.transcript.trim() ? 'empty_input' : 'fetch_unavailable');
  }
  const controller = new AbortController();
  const onCallerAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      return local('aborted');
    }
    signal.addEventListener('abort', onCallerAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), EXTRACT_DEAL_TIMEOUT_MS);

  const priorDeal = params.existingDeal ?? params.previousDeal;
  try {
    const response = await fetch(apiUrl('api/extract-deal'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        transcript: params.transcript,
        language_code: params.language_code,
        existingDeal: priorDeal,
        previousDeal: priorDeal,
      }),
      signal: controller.signal,
    });
    if (!response.ok) return local(`http_${response.status}`);
    const data = (await response.json()) as {
      fallback?: unknown;
      fallbackReason?: unknown;
      extractionEngine?: unknown;
      deal?: unknown;
    };
    if (data?.fallback !== false || !data.deal || typeof data.deal !== 'object') {
      return local(data?.fallback === true ? safeReason(data.fallbackReason) : 'invalid_response');
    }
    return {
      fallback: false,
      extractionEngine: 'sarvam-105b',
      deal: data.deal as ExtractedDeal,
    };
  } catch (error) {
    return local(signal?.aborted ? 'aborted' : controller.signal.aborted ? 'timeout' : error instanceof SyntaxError ? 'invalid_json' : 'network_error');
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onCallerAbort);
  }
}
