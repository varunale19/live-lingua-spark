import dotenv from "dotenv";
import { tryNormalizeLanguage } from "../config/languages.js";

dotenv.config();

let isConnectedLogged = false;

/**
 * Speech-to-Text using Deepgram Nova-2 API
 * Accepts audio buffer, automatically detects spoken language, and returns transcript & language.
 */
export async function transcribeAudioChunk(audioBuffer, mimeType = "audio/webm") {
  const apiKey = process.env.DEEPGRAM_API_KEY;

  if (!apiKey || apiKey.trim().length <= 5) {
    console.error("[Deepgram STT] ❌ ERROR: DEEPGRAM_API_KEY is missing or invalid in backend .env");
    return { transcript: "", detectedLanguage: "English" };
  }

  if (!isConnectedLogged) {
    console.log("[Deepgram STT] Initializing Deepgram Nova-2 Multilingual Engine...");
    isConnectedLogged = true;
  }

  const startTime = Date.now();

  try {
    const uint8 = new Uint8Array(audioBuffer);
    const cleanMimeType = mimeType ? mimeType.split(";")[0] : "audio/webm";

    console.log(`[Deepgram STT] Transcribing audio chunk (${Math.round(uint8.byteLength / 1024)}KB, mime: ${cleanMimeType})...`);

    // Deepgram Nova-2 with detect_language is the documented multilingual
    // configuration. NOTE: Deepgram does NOT support STT for Telugu, Tamil,
    // Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, Assamese
    // or Urdu — for those the caller falls back to Gemini audio transcription.
    const apiUrl = `https://api.deepgram.com/v1/listen?model=nova-2&smart_formatting=true&punctuate=true&detect_language=true&language_hint=en&language_hint=hi`;

    let response;
    try {
      response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          Authorization: `Token ${apiKey.trim()}`,
          "Content-Type": cleanMimeType,
        },
        body: uint8,
      });
    } catch (e) {
      console.warn(`[Deepgram STT] Fetch exception: ${e?.message || e}`);
    }

    if (response && response.ok) {
      const data = await response.json();
      const alt = data?.results?.channels?.[0]?.alternatives?.[0];
      const transcript = alt?.transcript;
      const detectedLangCode = alt?.languages?.[0] || data?.results?.channels?.[0]?.detected_language || "en";

      const langObj = tryNormalizeLanguage(detectedLangCode) || tryNormalizeLanguage(data?.results?.channels?.[0]?.detected_language);
      // If Deepgram's detected code isn't one of our languages, keep the raw
      // name rather than guessing — wrong guesses corrupt translation.
      const detectedLanguage = langObj ? langObj.name : (detectedLangCode || "Unknown");
      const elapsed = Date.now() - startTime;

      if (transcript && transcript.trim().length > 0) {
        const cleanTranscript = transcript.trim();
        console.log(`[Deepgram STT Received] (${elapsed}ms)`);
        console.log(`  Spoken Speech: "${cleanTranscript}"`);
        console.log(`  Detected Language: ${detectedLanguage} (${detectedLangCode})\n`);
        return { transcript: cleanTranscript, detectedLanguage, detectedLangCode };
      } else {
        console.log(`[Deepgram STT] Audio processed in ${elapsed}ms: No words recognized (silence/ambient sound)`);
      }
    } else if (response) {
      const errText = await response.text().catch(() => "");
      console.warn(`[Deepgram STT Warning]: HTTP ${response.status} ${response.statusText} - ${errText.substring(0, 150)}`);
    }
  } catch (err) {
    console.error("[Deepgram STT Exception]:", err?.message || err);
  }

  return { transcript: "", detectedLanguage: "English" };
}
