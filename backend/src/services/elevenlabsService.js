import dotenv from "dotenv";
import { ElevenLabsClient } from "elevenlabs";
import { normalizeLanguage } from "../config/languages.js";
import { generateBhashiniVoice } from "./bhashiniService.js";

dotenv.config();

/**
 * Intelligent Text-to-Speech service using ElevenLabs with Bhashini fallback for Indian regional languages
 */
export async function generateElevenLabsVoice(text, targetListeningLanguage) {
  if (!text || text.trim().length === 0) {
    return { audioBase64: "", mimeType: "audio/mp3" };
  }

  const langObj = normalizeLanguage(targetListeningLanguage);
  const langName = langObj.name;
  const langCode = langObj.code;

  console.log(`\n[TTS Request] Text: "${text.substring(0, 50)}..." | Target: ${langName} (${langCode})`);

  // 1. If Indian regional language with preferred Bhashini provider, try Bhashini first
  if (langObj.ttsProvider === "bhashini" && langObj.bhashiniCode) {
    console.log(`[TTS] Trying Bhashini for Indian language: ${langName}`);
    const bhashiniResult = await generateBhashiniVoice(text, langObj.bhashiniCode);
    if (bhashiniResult.audioBase64) {
      console.log(`[TTS] ✅ Bhashini TTS generated successfully for ${langName}`);
      return bhashiniResult;
    }
    console.log(`[TTS] Bhashini unavailable or not configured, attempting ElevenLabs...`);
  }

  // 2. Try ElevenLabs Multilingual V2
  const apiKey = process.env.ELEVENLABS_API_KEY;

  if (apiKey && apiKey.trim().length > 5 && langObj.elevenLabsCode) {
    const voiceId = "JBFqnCBsd6RMkjVDRZzb"; // Multilingual voice compatible across tiers
    const modelId = "eleven_multilingual_v2";

    try {
      const client = new ElevenLabsClient({ apiKey: apiKey.trim() });
      const audioStream = await client.textToSpeech.convert(voiceId, {
        text: text,
        model_id: modelId,
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
        },
      });

      const chunks = [];
      for await (const chunk of audioStream) {
        chunks.push(chunk);
      }
      const buffer = Buffer.concat(chunks);

      if (buffer.length > 0) {
        console.log(`[TTS] ✅ ElevenLabs TTS generated successfully (${Math.round(buffer.length / 1024)}KB) for ${langName}`);
        const audioBase64 = buffer.toString("base64");
        return { audioBase64, mimeType: "audio/mp3" };
      }
    } catch (err) {
      const errMsg = err?.message || String(err);
      console.warn(`[TTS] ElevenLabs warning for ${langName}:`, errMsg);
    }
  }

  // 3. If ElevenLabs failed or not configured, and Bhashini hasn't been tried yet, try Bhashini
  if (langObj.bhashiniCode) {
    console.log(`[TTS] Falling back to Bhashini for ${langName}...`);
    const bhashiniResult = await generateBhashiniVoice(text, langObj.bhashiniCode);
    if (bhashiniResult.audioBase64) {
      console.log(`[TTS] ✅ Bhashini fallback TTS generated successfully for ${langName}`);
      return bhashiniResult;
    }
  }

  if (!langObj.ttsSupported) {
    console.log(`[TTS] Notice: Voice synthesis not currently supported for ${langName}; delivering text translation only.`);
  } else {
    console.log(`[TTS] TTS unavailable for ${langName} - delivering text translation without audio.`);
  }

  return { audioBase64: "", mimeType: "audio/mp3" };
}
