import express, { Router, type IRouter, type Request, type Response } from "express";
import {
  getVoiceConfig,
  normalizeTtsLanguage,
  synthesizeSpeech,
  transcribeAudio,
  VoiceProviderError,
} from "../lib/voice-provider";
import { extractDealFromTranscript } from "../lib/deal-extractor";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const MIN_AUDIO_BYTES = 200;
const NO_SPEECH_MESSAGE = "No speech detected. Hold the mic and speak your deal.";

router.get("/voice-config", (_req: Request, res: Response) => {
  res.json(getVoiceConfig());
});

router.post(
  "/transcribe",
  express.raw({
    type: (req) => {
      const contentType = req.headers["content-type"] ?? "";
      return contentType.toLowerCase().startsWith("multipart/form-data");
    },
    limit: "15mb",
  }),
  async (req: Request, res: Response) => {
    const contentType = req.headers["content-type"] ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data") || !Buffer.isBuffer(req.body)) {
      res.status(400).json({ error: NO_SPEECH_MESSAGE });
      return;
    }

    let formData: FormData;
    try {
      const parsed = new globalThis.Response(new Uint8Array(req.body), {
        headers: { "content-type": contentType },
      });
      formData = await parsed.formData();
    } catch {
      res.status(400).json({ error: NO_SPEECH_MESSAGE });
      return;
    }

    const audioField = formData.get("audio");
    if (!(audioField instanceof Blob) || audioField.size < MIN_AUDIO_BYTES) {
      res.status(400).json({ error: NO_SPEECH_MESSAGE });
      return;
    }

    try {
      const audioBuffer = await audioField.arrayBuffer();
      const result = await transcribeAudio(audioBuffer, audioField.type);
      res.json(result);
    } catch (error) {
      if (error instanceof VoiceProviderError) {
        logger.warn({ statusCode: error.statusCode }, "Voice transcription failed");
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      logger.error({ message: error instanceof Error ? error.message : "Unknown error" }, "Unexpected transcription error");
      res.status(502).json({ error: "Voice transcription service is temporarily unavailable." });
    }
  },
);

router.post("/tts", async (req: Request, res: Response) => {
  const body = req.body as { text?: unknown; language_code?: unknown } | undefined;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) {
    res.status(400).json({ error: "Text is required for speech synthesis." });
    return;
  }

  const languageCode = normalizeTtsLanguage(body?.language_code);

  try {
    const result = await synthesizeSpeech(text, languageCode);
    res.json(result);
  } catch (error) {
    if (error instanceof VoiceProviderError) {
      logger.warn({ statusCode: error.statusCode }, "Voice synthesis failed");
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    logger.error({ message: error instanceof Error ? error.message : "Unknown error" }, "Unexpected TTS error");
    res.status(502).json({ error: "Voice synthesis service is temporarily unavailable." });
  }
});

router.post("/extract-deal", async (req: Request, res: Response) => {
  const body = req.body as
    | { transcript?: unknown; language_code?: unknown; existingDeal?: unknown; previousDeal?: unknown }
    | undefined;
  const transcript = typeof body?.transcript === "string" ? body.transcript.trim() : "";
  if (!transcript) {
    res.json({ fallback: true, extractionEngine: "stage0-fallback", fallbackReason: "empty_input" });
    return;
  }

  try {
    let fallbackReason: string | undefined;
    const result = await extractDealFromTranscript({
      transcript,
      language_code: typeof body?.language_code === "string" ? body.language_code : undefined,
      existingDeal: body?.existingDeal ?? body?.previousDeal,
    }, fetch, reason => { fallbackReason = reason; });
    res.json(result.fallback ? { ...result, fallbackReason } : result);
  } catch {
    logger.warn("Semantic deal extraction failed; falling back to Stage 0 parser");
    res.json({ fallback: true, extractionEngine: "stage0-fallback", fallbackReason: "server_error" });
  }
});

export default router;
