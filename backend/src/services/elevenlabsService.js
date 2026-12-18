import dotenv from "dotenv";
import { ElevenLabsClient } from "elevenlabs";
import { tryNormalizeLanguage } from "../config/languages.js";
import { generateBhashiniVoice } from "./bhashiniService.js";
import { generateGeminiVoice } from "./geminiService.js";

dotenv.config();

const TTS_TIMEOUT_MS = 14000;
const DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb";
const ELEVENLABS_QUOTA_COOLDOWN_MS = 120000;
let elevenLabsCooldownUntil = 0;

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function synthesizeWithElevenLabs({ text, langObj, apiKey }) {
  const voiceId = DEFAULT_VOICE_ID;
  const modelId = langObj.elevenLabsModel;

  // eleven_v3 handles 43 languages via explicit ISO 639-1 language_code over REST v1.
  if (modelId === "eleven_v3") {
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TTS_TIMEOUT_MS);
      try {
        const response = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
          {
            method: "POST",
            headers: {
              "xi-api-key": apiKey.trim(),
              "Content-Type": "application/json",
              Accept: "audio/mpeg",
            },
            body: JSON.stringify({
              text: text.trim(),
              model_id: "eleven_v3",
              language_code: langObj.elevenLabsCode,
              voice_settings: {
                stability: 0.5,
                similarity_boost: 0.75,
              },
            }),
            signal: controller.signal,
          }
        );
        clearTimeout(timer);

        if (response.ok) {
          const buffer = Buffer.from(await response.arrayBuffer());
          if (buffer.length > 0) {
            return { audioBase64: buffer.toString("base64"), mimeType: "audio/mpeg", error: null };
          }
          lastError = "ElevenLabs v3 returned empty audio buffer";
        } else {
          const errBody = await response.text().catch(() => "");
          lastError = `HTTP ${response.status}: ${errBody.substring(0, 180)}`;
          const isTransient = response.status === 429 || response.status >= 500;
          if (isTransient && attempt === 0) {
            await new Promise((r) => setTimeout(r, 350));
            continue;
          }
          break;
        }
      } catch (err) {
        clearTimeout(timer);
        lastError = err?.name === "AbortError"
          ? `ElevenLabs v3 (${langObj.name}) timed out after ${TTS_TIMEOUT_MS}ms`
          : err?.message || String(err);
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
      }
    }
    return { audioBase64: "", mimeType: "audio/mpeg", error: lastError };
  }

  // eleven_multilingual_v2 native support (29 verified languages)
  const client = new ElevenLabsClient({ apiKey: apiKey.trim() });
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const audioStream = await withTimeout(
        client.textToSpeech.convert(voiceId, {
          text: text.trim(),
          model_id: modelId,
          optimize_streaming_latency: 3,
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
          },
        }),
        TTS_TIMEOUT_MS,
        `ElevenLabs TTS (${langObj.name})`
      );

      const buffer = await withTimeout(
        (async () => {
          const chunks = [];
          for await (const chunk of audioStream) {
            chunks.push(chunk);
          }
          return Buffer.concat(chunks);
        })(),
        TTS_TIMEOUT_MS,
        `ElevenLabs stream read (${langObj.name})`
      );

      if (buffer.length > 0) {
        return { audioBase64: buffer.toString("base64"), mimeType: "audio/mpeg", error: null };
      }
      lastError = "ElevenLabs returned empty audio buffer";
    } catch (err) {
      lastError = err?.message || String(err);
      const status = err?.statusCode || err?.status || 0;
      const isTransient = status === 429 || status >= 500 || /timeout|ECONNRESET|network/i.test(lastError);
      if (isTransient && attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      break;
    }
  }

  return { audioBase64: "", mimeType: "audio/mpeg", error: lastError };
}

/**
 * Provider-verified Text-to-Speech router:
 * 1. Bhashini for Indian regional languages when Bhashini credentials are configured
 * 2. ElevenLabs (eleven_multilingual_v2 or eleven_v3 with language_code) only for languages it supports
 * 3. Google Gemini TTS for Odia (unsupported by ElevenLabs) and as verified fallback
 */
export async function generateElevenLabsVoice(text, targetListeningLanguage) {
  const startTime = Date.now();
  if (!text || text.trim().length === 0) {
    return {
      audioBase64: "",
      mimeType: "audio/mpeg",
      provider: "none",
      durationMs: 0,
      error: "Empty text supplied to TTS",
    };
  }

  const langObj = tryNormalizeLanguage(targetListeningLanguage);
  if (!langObj) {
    return {
      audioBase64: "",
      mimeType: "audio/mpeg",
      provider: "none",
      durationMs: 0,
      error: `Unsupported target language for TTS: ${targetListeningLanguage}`,
    };
  }

  const langName = langObj.name;

  // 1. Optional Bhashini primary when credentials exist and language has a Bhashini code
  if (process.env.BHASHINI_API_KEY || process.env.BHASHINI_INFERENCE_API_KEY) {
    if (langObj.bhashiniCode) {
      const bhashiniResult = await generateBhashiniVoice(text, langObj.bhashiniCode);
      if (bhashiniResult && bhashiniResult.audioBase64) {
        return {
          audioBase64: bhashiniResult.audioBase64,
          mimeType: bhashiniResult.mimeType || "audio/wav",
          provider: "bhashini",
          durationMs: Date.now() - startTime,
          error: null,
        };
      }
    }
  }

  // 2. Route to ElevenLabs ONLY if the language is explicitly supported by v2 or v3
  let elevenLabsError = null;
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (langObj.ttsProvider === "elevenlabs" && langObj.elevenLabsCode && langObj.elevenLabsModel) {
    if (Date.now() < elevenLabsCooldownUntil) {
      elevenLabsError = "ElevenLabs quota/auth cooldown active; using Gemini TTS directly";
    } else if (apiKey && apiKey.trim().length > 5) {
      const elResult = await synthesizeWithElevenLabs({ text, langObj, apiKey });
      if (elResult.audioBase64) {
        return {
          audioBase64: elResult.audioBase64,
          mimeType: elResult.mimeType,
          provider: `elevenlabs:${langObj.elevenLabsModel}`,
          durationMs: Date.now() - startTime,
          error: null,
        };
      }
      elevenLabsError = elResult.error || `ElevenLabs TTS failed for ${langName}`;
      if (/401|402|quota_exceeded|invalid_api_key/i.test(elevenLabsError)) {
        elevenLabsCooldownUntil = Date.now() + ELEVENLABS_QUOTA_COOLDOWN_MS;
        console.warn(`[TTS Router] ElevenLabs quota/auth error for ${langName}; enabling ${ELEVENLABS_QUOTA_COOLDOWN_MS / 1000}s Gemini TTS direct bypass`);
      } else {
        console.warn(`[TTS Router] ElevenLabs failed for ${langName} (${langObj.elevenLabsModel}): ${elevenLabsError}`);
      }
    } else {
      elevenLabsError = "ELEVENLABS_API_KEY is not configured in backend .env";
    }
  }

  // 3. Route directly to Google Gemini TTS for Odia (or fallback when ElevenLabs fails)
  if (langObj.geminiTtsSupported) {
    const geminiResult = await generateGeminiVoice(text, langObj.name);
    if (geminiResult.audioBase64) {
      return {
        audioBase64: geminiResult.audioBase64,
        mimeType: geminiResult.mimeType || "audio/wav",
        provider: `gemini:${geminiResult.modelUsed || "tts"}`,
        durationMs: Date.now() - startTime,
        error: null,
      };
    }
    return {
      audioBase64: "",
      mimeType: "audio/wav",
      provider: langObj.ttsProvider || "gemini",
      durationMs: Date.now() - startTime,
      error: [elevenLabsError, geminiResult.error].filter(Boolean).join(" | ") || `TTS generation failed for ${langName}`,
    };
  }

  return {
    audioBase64: "",
    mimeType: "audio/mpeg",
    provider: langObj.ttsProvider || "none",
    durationMs: Date.now() - startTime,
    error: elevenLabsError || `No verified TTS provider configured for ${langName}`,
  };
}
