import dotenv from "dotenv";
import { tryNormalizeLanguage } from "../config/languages.js";

dotenv.config();

const DEFAULT_TIMEOUT_MS = 10000;
const TRANSIENT_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const TTS_RATE_LIMIT_COOLDOWN_MS = 15_000;
const TTS_QUOTA_EXHAUSTED_COOLDOWN_MS = 120_000;
const ttsModelCooldownUntil = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Performs fetch with AbortController timeout and bounded retries on transient 429/5xx/network errors.
 */
async function fetchWithRetry(url, options, { timeoutMs = DEFAULT_TIMEOUT_MS, maxRetries = 1 } = {}) {
  let lastErr = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (response.ok) {
        return { response, error: null };
      }

      const errText = await response.text().catch(() => "");
      const errMsg = `HTTP ${response.status} ${response.statusText}: ${errText.substring(0, 180)}`;

      if (TRANSIENT_STATUS_CODES.has(response.status) && attempt < maxRetries) {
        await sleep(350 * (attempt + 1));
        continue;
      }

      return { response: null, status: response.status, error: errMsg };
    } catch (err) {
      clearTimeout(timer);
      const isAbort = err?.name === "AbortError";
      lastErr = isAbort ? `Request timeout after ${timeoutMs}ms` : err?.message || String(err);

      if (attempt < maxRetries) {
        await sleep(350 * (attempt + 1));
        continue;
      }
      return { response: null, status: 0, error: lastErr };
    }
  }

  return { response: null, status: 0, error: lastErr || "Unknown network error" };
}

/**
 * Extracts text safely from a Gemini generateContent JSON payload.
 */
function extractGeminiCandidateText(data) {
  const candidate = data?.candidates?.[0];
  if (!candidate) return "";
  const parts = candidate?.content?.parts;
  if (Array.isArray(parts)) {
    const textParts = parts
      .map((p) => p?.text || p?.audioTranscription?.text || "")
      .filter(Boolean);
    if (textParts.length > 0) {
      return textParts.join(" ").trim();
    }
  }
  return "";
}

/**
 * Deterministic Unicode script check for fast, zero-latency primary language detection.
 * Excludes shared scripts (Latin, Devanagari, Bengali-Assamese without Assamese-unique letters,
 * Cyrillic, and generic Arabic) so close language pairs go to the classifier.
 */
function detectUnambiguousScript(text) {
  if (!text) return null;

  // Japanese uses Kana alongside Kanji; even one Kana character distinguishes Japanese from Chinese.
  if (/[\u3040-\u30FF]/.test(text)) {
    return { language: "Japanese", languageCode: "ja", confidence: "high" };
  }

  // Assamese-exclusive letters (ৰ / ৱ) distinguish Assamese from Bengali within U+0980..U+09FF.
  if (/[\u09F0\u09F1]/.test(text)) {
    return { language: "Assamese", languageCode: "as", confidence: "high" };
  }

  // Urdu-exclusive Perso-Arabic letters distinguish Urdu from Arabic.
  if (/[\u0679\u0688\u0691\u06BA\u06BE\u06C1\u06D2\u067E\u0686\u0698\u06AF]/.test(text)) {
    return { language: "Urdu", languageCode: "ur", confidence: "high" };
  }

  const scriptRules = [
    { regex: /[\u0C00-\u0C7F]/g, name: "Telugu", code: "te" },
    { regex: /[\u0B80-\u0BFF]/g, name: "Tamil", code: "ta" },
    { regex: /[\u0C80-\u0CFF]/g, name: "Kannada", code: "kn" },
    { regex: /[\u0D00-\u0D7F]/g, name: "Malayalam", code: "ml" },
    { regex: /[\u0A80-\u0AFF]/g, name: "Gujarati", code: "gu" },
    { regex: /[\u0A00-\u0A7F]/g, name: "Punjabi", code: "pa" },
    { regex: /[\u0B00-\u0B7F]/g, name: "Odia", code: "or" },
    { regex: /[\u0590-\u05FF]/g, name: "Hebrew", code: "he" },
    { regex: /[\u0E00-\u0E7F]/g, name: "Thai", code: "th" },
    { regex: /[\u0370-\u03FF]/g, name: "Greek", code: "el" },
    { regex: /[\uAC00-\uD7AF]/g, name: "Korean", code: "ko" },
    { regex: /[\u4E00-\u9FFF]/g, name: "Chinese", code: "zh" },
  ];

  let best = null;
  let bestCount = 0;

  for (const rule of scriptRules) {
    const matches = text.match(rule.regex);
    const count = matches ? matches.length : 0;
    if (count > bestCount) {
      bestCount = count;
      best = rule;
    }
  }

  if (best && bestCount >= 2) {
    return {
      language: best.name,
      languageCode: best.code,
      confidence: "high",
    };
  }

  return null;
}

/**
 * Identifies the primary spoken language of a transcript using Unicode script analysis
 * followed by a fast Gemini text classification call for multi-language scripts (Latin, Devanagari, etc.).
 */
async function detectLanguageFromTranscript(transcript, apiKey) {
  const clean = (transcript || "").trim();
  if (!clean) {
    return { language: "", languageCode: "", confidence: "low" };
  }

  // 1. Fast unambiguous script detection (e.g. Telugu, Tamil, Kannada, Telugu+English mixed)
  const scriptHit = detectUnambiguousScript(clean);
  if (scriptHit) {
    return scriptHit;
  }

  // 2. Fast text language classification for shared scripts (Latin, Devanagari, Bengali/Assamese, Arabic/Urdu, Cyrillic)
  const langIdPrompt = `Identify the primary language of this spoken transcript. If code-switched, identify the main matrix language. Carefully distinguish closely related script pairs (e.g. Hindi vs Marathi, Bengali vs Assamese, Arabic vs Urdu, Russian vs Ukrainian vs Bulgarian, Indonesian vs Malay, Czech vs Slovak, Norwegian vs Danish vs Swedish).
Respond ONLY with JSON: {"language":"<full English language name>","languageCode":"<ISO 639-1 code>","confidence":"high|medium|low"}

Transcript: "${clean}"`;

  const models = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-lite-latest"];
  for (const model of models) {
    const body = {
      contents: [{ parts: [{ text: langIdPrompt }] }],
      generationConfig: {
        maxOutputTokens: 60,
        responseMimeType: "application/json",
      },
    };
    if (model.startsWith("gemini-3")) {
      body.generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
    }

    const { response } = await fetchWithRetry(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey.trim()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      { timeoutMs: 5000, maxRetries: 0 }
    );

    if (!response) continue;

    try {
      const data = await response.json();
      const raw = extractGeminiCandidateText(data);
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) continue;
      const parsed = JSON.parse(match[0]);
      const langObj =
        tryNormalizeLanguage(parsed.languageCode) ||
        tryNormalizeLanguage(parsed.language);
      if (langObj) {
        return {
          language: langObj.name,
          languageCode: langObj.code,
          confidence: parsed.confidence || "high",
        };
      }
      if (parsed.language) {
        return {
          language: String(parsed.language).trim(),
          languageCode: String(parsed.languageCode || "").trim(),
          confidence: parsed.confidence || "medium",
        };
      }
    } catch {
      continue;
    }
  }

  return { language: "Unknown", languageCode: "", confidence: "low" };
}

/**
 * Resolves the primary matrix language of a merged multi-chunk utterance,
 * ensuring code-switched Indian+English text preserves the Indian matrix language.
 */
export function resolveMatrixLanguage(transcript, candidateLang = "", candidateCode = "") {
  const scriptHit = detectUnambiguousScript(transcript || "");
  if (scriptHit) {
    const norm = tryNormalizeLanguage(scriptHit.code);
    return {
      language: norm ? norm.name : scriptHit.language,
      languageCode: norm ? norm.code : scriptHit.languageCode,
    };
  }
  const candNorm = tryNormalizeLanguage(candidateCode) || tryNormalizeLanguage(candidateLang);
  if (candNorm) {
    return { language: candNorm.name, languageCode: candNorm.code };
  }
  return {
    language: candidateLang || "Unknown",
    languageCode: candidateCode || "",
  };
}

/**
 * Filters out known STT non-speech artifacts/hallucinations (e.g. timestamps or filler noise tags).
 */
function isLikelyNonSpeechArtifact(transcript, confidence) {
  const clean = (transcript || "").trim();
  if (!clean) return true;
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(clean)) return true; // e.g. "00:00"
  if (/^[\[\(].*[\]\)]$/.test(clean) && clean.length < 30) return true; // e.g. "[silence]", "(music)"
  if (confidence === "low" && clean.length <= 2) return true;
  return false;
}

/**
 * Speech-to-Text + spoken-language identification using Google Gemini audio understanding.
 *
 * @param {Buffer|Uint8Array} audioBuffer - valid encoded audio (wav, webm, mp3, etc.)
 * @param {string} mimeType - MIME type matching the audio payload (default "audio/wav")
 * @param {string} previousContext - optional trailing transcript context from an active continuous utterance
 * @returns {Promise<{transcript:string, detectedLanguage:string, detectedLangCode:string, confidence:string, provider:string, modelUsed:string, durationMs:number, error:string|null}>}
 */
export async function transcribeAudioWithGemini(
  audioBuffer,
  mimeType = "audio/wav",
  previousContext = ""
) {
  const apiKey = process.env.GEMINI_API_KEY;
  const startedAt = Date.now();
  const baseEmpty = {
    transcript: "",
    detectedLanguage: "",
    detectedLangCode: "",
    confidence: "low",
    provider: "gemini",
    modelUsed: "",
    durationMs: 0,
    error: null,
  };

  if (!apiKey || apiKey.trim().length <= 5) {
    return {
      ...baseEmpty,
      error: "GEMINI_API_KEY is missing or invalid in backend .env",
    };
  }

  if (!audioBuffer || audioBuffer.length < 100) {
    return {
      ...baseEmpty,
      error: "Audio buffer is empty or corrupted",
    };
  }

  const cleanMime = (mimeType || "audio/wav").split(";")[0].trim();
  const audioBytes = Buffer.from(audioBuffer);
  const base64Audio = audioBytes.toString("base64");
  const cleanPrev = (previousContext || "").trim().slice(-220);
  const contextClause = cleanPrev
    ? `\nContinuity context (already transcribed from earlier in this continuous utterance — DO NOT repeat these earlier words unless actually spoken again at the start of this clip; use only to disambiguate cut words/language): "${cleanPrev}"`
    : "";

  const verbatimPrompt =
    `Transcribe the supplied audio exactly as spoken. Automatically identify the language or languages. Preserve the original language, script, and code-switching. Do not translate, summarize, rewrite, or guess missing words. Return an empty transcript when no intelligible speech exists.${contextClause}`;

  const jsonPrompt = `${verbatimPrompt}

Transcribe in the spoken language's native script (for example: Telugu in తెలుగు, Hindi/Marathi in देवनागरी, Tamil in தமிழ், Kannada in ಕನ್ನಡ, Odia in ଓଡ଼ିଆ, Bengali in বাংলা, Assamese in অসমীয়া, Urdu in اردو, Arabic in العربية) without transliterating into another script. If the speaker mixes an Indian language with English words (e.g. Telugu-English, Hindi-English, Tamil-English, Kannada-English), preserve both scripts naturally and report the primary matrix language (not "en").
When identifying languages sharing a script or similar phonetics (e.g. Hindi vs Marathi, Bengali vs Assamese, Odia vs Bengali/Punjabi, Arabic vs Urdu, Russian vs Ukrainian vs Bulgarian, Czech vs Slovak, Indonesian vs Malay, Norwegian vs Danish vs Swedish), use the actual spoken words and phonetics.
Respond ONLY with JSON in this exact format:
{"transcript":"...","language":"<full English language name, e.g. Telugu, Hindi, Tamil, Kannada, English>","languageCode":"<ISO 639-1 code, e.g. te, hi, ta, kn, en>","confidence":"high|medium|low"}
If there is no intelligible human speech, return {"transcript":"","language":"","languageCode":"","confidence":"low"}.`;

  const sttPipeline = [
    { model: "gemini-3.5-flash-lite", jsonMode: true },
    { model: "gemini-flash-lite-latest", jsonMode: true },
    { model: "gemini-3.8-flash", jsonMode: true },
    { model: "gemini-3.1-flash-lite", jsonMode: true },
    { model: "gemini-3.5-transcribe", jsonMode: false },
    { model: "gemini-3-flash-preview", jsonMode: true },
    { model: "gemini-3.5-flash", jsonMode: true },
  ];

  let lastError = null;

  for (const entry of sttPipeline) {
    const generationConfig = {
      maxOutputTokens: 450,
    };

    if (entry.jsonMode) {
      generationConfig.responseMimeType = "application/json";
    }
    if (entry.model.startsWith("gemini-3.") && entry.model !== "gemini-3.5-transcribe") {
      generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
    } else if (entry.model === "gemini-3-flash-preview") {
      generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
    }

    const requestBody = {
      contents: [
        {
          parts: [
            { inline_data: { mime_type: cleanMime, data: base64Audio } },
            { text: entry.jsonMode ? jsonPrompt : verbatimPrompt },
          ],
        },
      ],
      generationConfig,
    };

    const { response, error } = await fetchWithRetry(
      `https://generativelanguage.googleapis.com/v1beta/models/${entry.model}:generateContent?key=${apiKey.trim()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      },
      { timeoutMs: 12000, maxRetries: 0 }
    );

    if (!response) {
      lastError = `${entry.model}: ${error}`;
      console.warn(`[Gemini STT] ${lastError}`);
      continue;
    }

    try {
      const data = await response.json();
      const rawText = extractGeminiCandidateText(data);

      if (!entry.jsonMode) {
        const cleanTranscript = rawText.trim();
        if (!cleanTranscript || isLikelyNonSpeechArtifact(cleanTranscript, "high")) {
          return {
            ...baseEmpty,
            modelUsed: entry.model,
            durationMs: Date.now() - startedAt,
          };
        }

        const langInfo = await detectLanguageFromTranscript(cleanTranscript, apiKey);
        const resolved =
          tryNormalizeLanguage(langInfo.languageCode) ||
          tryNormalizeLanguage(langInfo.language);

        return {
          transcript: cleanTranscript,
          detectedLanguage: resolved ? resolved.name : langInfo.language || "Unknown",
          detectedLangCode: resolved ? resolved.code : langInfo.languageCode || "",
          confidence: langInfo.confidence || "high",
          provider: "gemini",
          modelUsed: entry.model,
          durationMs: Date.now() - startedAt,
          error: null,
        };
      }

      // JSON-mode model parsing
      if (!rawText) {
        return {
          ...baseEmpty,
          modelUsed: entry.model,
          durationMs: Date.now() - startedAt,
        };
      }

      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        lastError = `${entry.model}: returned non-JSON output`;
        console.warn(`[Gemini STT] ${lastError}`);
        continue;
      }

      const parsed = JSON.parse(jsonMatch[0]);
      const transcript = (parsed.transcript || "").trim();
      const confidence = (parsed.confidence || "medium").toLowerCase();

      if (!transcript || isLikelyNonSpeechArtifact(transcript, confidence)) {
        return {
          ...baseEmpty,
          modelUsed: entry.model,
          durationMs: Date.now() - startedAt,
        };
      }

      const scriptOverride = detectUnambiguousScript(transcript);
      let resolved =
        tryNormalizeLanguage(parsed.languageCode) ||
        tryNormalizeLanguage(parsed.language) ||
        scriptOverride;

      // Code-switching guard: if model labeled mixed Indic+English speech as English ("en"),
      // promote the matrix Indian/non-Latin language so English listeners still receive translation.
      if (resolved && resolved.code === "en") {
        if (scriptOverride) {
          resolved = tryNormalizeLanguage(scriptOverride.code) || scriptOverride;
        } else if (/[\u0900-\u097F]{2,}/.test(transcript)) {
          const devLang = await detectLanguageFromTranscript(transcript, apiKey);
          const normDev = tryNormalizeLanguage(devLang.languageCode) || tryNormalizeLanguage(devLang.language);
          if (normDev) resolved = normDev;
        }
      }

      return {
        transcript,
        detectedLanguage: resolved
          ? resolved.name || resolved.language
          : (parsed.language || "Unknown").trim(),
        detectedLangCode: resolved
          ? resolved.code || resolved.languageCode
          : (parsed.languageCode || "").trim(),
        confidence,
        provider: "gemini",
        modelUsed: entry.model,
        durationMs: Date.now() - startedAt,
        error: null,
      };
    } catch (parseErr) {
      lastError = `${entry.model}: response parse error (${parseErr?.message || parseErr})`;
      console.warn(`[Gemini STT] ${lastError}`);
      continue;
    }
  }

  return {
    ...baseEmpty,
    durationMs: Date.now() - startedAt,
    error: lastError || "All Gemini STT models failed",
  };
}

/**
 * Natural language translation using Google Gemini API.
 * Translates from auto-detected spoken language into receiver's selected listening language.
 * Never returns untranslated source text as a fallback when translation fails.
 */
export async function translateWithGemini(
  text,
  targetListeningLanguage,
  spokenLanguageHint = "Auto",
  sourceConfidence = "high"
) {
  if (!text || text.trim().length === 0) {
    return { translatedText: "", modelUsed: "", durationMs: 0, skipped: true, error: null };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length <= 5) {
    return {
      translatedText: "",
      modelUsed: "",
      durationMs: 0,
      skipped: false,
      error: "GEMINI_API_KEY is missing or invalid in backend .env",
    };
  }

  const targetLangObj = tryNormalizeLanguage(targetListeningLanguage);
  if (!targetLangObj) {
    return {
      translatedText: "",
      modelUsed: "",
      durationMs: 0,
      skipped: false,
      error: `Unsupported target listening language: ${targetListeningLanguage}`,
    };
  }
  const targetLangName = targetLangObj.geminiName || targetLangObj.name;

  // Treat uncertain/low-confidence detection safely as Auto-detect
  const canTrustHint =
    sourceConfidence !== "low" &&
    spokenLanguageHint &&
    spokenLanguageHint !== "Auto" &&
    spokenLanguageHint !== "Unknown";

  const sourceLangObj = canTrustHint ? tryNormalizeLanguage(spokenLanguageHint) : null;
  const sourceLangName = sourceLangObj
    ? sourceLangObj.geminiName || sourceLangObj.name
    : "Auto-detected (identify from the utterance itself)";

  // Return unchanged ONLY when source and target languages match AND utterance has no mixed-script need
  // Wait: even if a speaker says pure English to an English listener, skip translation cleanly.
  if (sourceLangObj && sourceLangObj.code === targetLangObj.code) {
    return {
      translatedText: text.trim(),
      modelUsed: "identical-language-bypass",
      durationMs: 0,
      skipped: true,
      error: null,
    };
  }

  const startTime = Date.now();
  const prompt = `You are a real-time meeting translator. Translate the following spoken utterance from ${sourceLangName} into natural, conversational ${targetLangName}.

Rules:
- Preserve the exact meaning, tone, names, numbers, and technical terms.
- If the utterance mixes two languages (code-switching), translate the complete meaning accurately into ${targetLangName}.
- Do NOT summarize, explain, or add quotation marks or extra text.
- If the utterance is already entirely in ${targetLangName}, return it unchanged.
- Return ONLY the translated text.

Utterance: ${text.trim()}`;

  const modelsToTry = [
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite",
    "gemini-3.8-flash",
    "gemini-3-flash-preview",
  ];

  let lastError = null;

  for (const model of modelsToTry) {
    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        maxOutputTokens: 400,
      },
    };
    if (model.startsWith("gemini-3")) {
      body.generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
    }

    const { response, error } = await fetchWithRetry(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey.trim()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      { timeoutMs: 9000, maxRetries: 0 }
    );

    if (!response) {
      lastError = `${model}: ${error}`;
      console.warn(`[Gemini Translation] ${lastError}`);
      continue;
    }

    try {
      const data = await response.json();
      const translated = extractGeminiCandidateText(data);
      if (translated && translated.trim().length > 0) {
        const cleanTranslation = translated.trim().replace(/^["']|["']$/g, "");
        return {
          translatedText: cleanTranslation,
          modelUsed: model,
          durationMs: Date.now() - startTime,
          skipped: false,
          error: null,
        };
      }
      lastError = `${model}: empty translation response`;
    } catch (err) {
      lastError = `${model}: parse error (${err?.message || err})`;
    }
  }

  return {
    translatedText: "",
    modelUsed: "",
    durationMs: Date.now() - startTime,
    skipped: false,
    error: lastError || "All Gemini translation models failed",
  };
}

/**
 * Wraps raw signed 16-bit little-endian PCM bytes into a standard RIFF/WAVE header
 * so both browsers and STT services can decode Gemini TTS output cleanly.
 */
function pcmToWavBuffer(pcmBuffer, sampleRate = 24000, numChannels = 1, bitsPerSample = 16) {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const wavHeader = Buffer.alloc(44);

  wavHeader.write("RIFF", 0);
  wavHeader.writeUInt32LE(36 + dataSize, 4);
  wavHeader.write("WAVE", 8);
  wavHeader.write("fmt ", 12);
  wavHeader.writeUInt32LE(16, 16);
  wavHeader.writeUInt16LE(1, 20);
  wavHeader.writeUInt16LE(numChannels, 22);
  wavHeader.writeUInt32LE(sampleRate, 24);
  wavHeader.writeUInt32LE(byteRate, 28);
  wavHeader.writeUInt16LE(blockAlign, 32);
  wavHeader.writeUInt16LE(bitsPerSample, 34);
  wavHeader.write("data", 36);
  wavHeader.writeUInt32LE(dataSize, 40);

  return Buffer.concat([wavHeader, pcmBuffer]);
}

/**
 * Generates spoken audio via Google Gemini TTS models (primary for Odia and verified fallback).
 * Returns WAV audio (converted from 24kHz PCM when Gemini returns audio/L16 or audio/pcm).
 */
export async function generateGeminiVoice(text, targetListeningLanguage) {
  const startTime = Date.now();
  if (!text || text.trim().length === 0) {
    return {
      audioBase64: "",
      mimeType: "audio/wav",
      provider: "gemini",
      modelUsed: "",
      durationMs: 0,
      error: "Empty text supplied to Gemini TTS",
    };
  }

  const langObj = tryNormalizeLanguage(targetListeningLanguage);
  if (!langObj) {
    return {
      audioBase64: "",
      mimeType: "audio/wav",
      provider: "gemini",
      modelUsed: "",
      durationMs: 0,
      error: `Unsupported target language for Gemini TTS: ${targetListeningLanguage}`,
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length <= 5) {
    return {
      audioBase64: "",
      mimeType: "audio/wav",
      provider: "gemini",
      modelUsed: "",
      durationMs: 0,
      error: "GEMINI_API_KEY is missing or invalid in backend .env",
    };
  }

  const now = Date.now();
  const baseTtsModels = [
    "gemini-3.8-flash-lite-tts",
    "gemini-3.8-flash-tts",
    "gemini-2.5-flash-preview-tts",
    "gemini-3.1-flash-tts-preview",
  ];
  const ttsModels = [
    ...baseTtsModels.filter((m) => (ttsModelCooldownUntil.get(m) || 0) <= now),
    ...baseTtsModels.filter((m) => (ttsModelCooldownUntil.get(m) || 0) > now),
  ];

  const requestBody = {
    contents: [
      {
        parts: [
          {
            text: text.trim(),
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: "Kore",
          },
        },
      },
    },
  };

  let lastError = null;
  let hadRateLimit = false;
  const nonDailyExhausted = [];

  const tryTtsModel = async (model) => {
    const { response, status, error } = await fetchWithRetry(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey.trim()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      },
      { timeoutMs: 18000, maxRetries: 0 }
    );

    if (!response) {
      if (status === 429) {
        hadRateLimit = true;
        const isHardExhausted = /limit:\s*0|PerDay|per\s*day/i.test(error || "");
        ttsModelCooldownUntil.set(
          model,
          Date.now() + (isHardExhausted ? TTS_QUOTA_EXHAUSTED_COOLDOWN_MS : TTS_RATE_LIMIT_COOLDOWN_MS)
        );
        if (!isHardExhausted) {
          nonDailyExhausted.push(model);
        }
      }
      lastError = `${model}: ${error}`;
      console.warn(`[Gemini TTS] ${lastError}`);
      return null;
    }

    try {
      const data = await response.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const audioPart = parts.find((p) => p?.inlineData?.data || p?.inline_data?.data);
      const inline = audioPart?.inlineData || audioPart?.inline_data;

      if (inline?.data) {
        ttsModelCooldownUntil.delete(model);
        const rawMime = (inline.mimeType || inline.mime_type || "audio/L16;codec=pcm;rate=24000").trim();
        const rawBuf = Buffer.from(inline.data, "base64");

        if (/audio\/(l16|pcm)/i.test(rawMime)) {
          const rateMatch = rawMime.match(/rate=(\d+)/i);
          const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
          const wavBuf = pcmToWavBuffer(rawBuf, sampleRate, 1, 16);
          return {
            audioBase64: wavBuf.toString("base64"),
            mimeType: "audio/wav",
            provider: "gemini",
            modelUsed: model,
            durationMs: Date.now() - startTime,
            error: null,
          };
        }

        return {
          audioBase64: rawBuf.toString("base64"),
          mimeType: rawMime.split(";")[0] || "audio/wav",
          provider: "gemini",
          modelUsed: model,
          durationMs: Date.now() - startTime,
          error: null,
        };
      }

      lastError = `${model}: no audio data returned (${langObj.name})`;
    } catch (err) {
      lastError = `${model}: parse error (${err?.message || err})`;
    }
    return null;
  };

  for (const model of ttsModels) {
    const result = await tryTtsModel(model);
    if (result) return result;
  }

  // If transient RPM 429s occurred on non-daily-exhausted models, pause briefly and retry them once.
  if (hadRateLimit && nonDailyExhausted.length > 0) {
    await sleep(1400);
    for (const model of [...new Set(nonDailyExhausted)]) {
      const result = await tryTtsModel(model);
      if (result) return result;
    }
  }

  return {
    audioBase64: "",
    mimeType: "audio/wav",
    provider: "gemini",
    modelUsed: "",
    durationMs: Date.now() - startTime,
    error: lastError || `Gemini TTS failed for ${langObj.name}`,
  };
}
