import dotenv from "dotenv";
import { normalizeLanguage } from "../config/languages.js";

dotenv.config();

/**
 * Natural language translation using Google Gemini API
 * Translates from auto-detected spoken language into receiver's target language.
 */
export async function translateWithGemini(text, targetListeningLanguage, spokenLanguageHint = "Auto") {
  if (!text || text.trim().length === 0) {
    return "";
  }

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey.trim().length <= 5) {
    console.error("[Gemini] Error: GEMINI_API_KEY is missing or invalid in backend .env");
    return "";
  }

  const targetLangObj = normalizeLanguage(targetListeningLanguage);
  const targetLangName = targetLangObj.geminiName || targetLangObj.name;

  const sourceLangObj = spokenLanguageHint !== "Auto" ? normalizeLanguage(spokenLanguageHint) : null;
  const sourceLangName = sourceLangObj ? sourceLangObj.geminiName || sourceLangObj.name : "Auto-detected";

  // If source and target language are already identical, return original text
  if (sourceLangObj && sourceLangObj.code === targetLangObj.code) {
    return text.trim();
  }

  console.log(`[Gemini] Translating: "${text.substring(0, 40)}..." (${sourceLangName} → ${targetLangName})`);

  const prompt = `You are LinguaLive AI, a real-time speech translation engine.
Translate the following spoken sentence into fluent, natural conversational ${targetLangName}.
The spoken speech was detected as ${sourceLangName}.
Do NOT translate word-by-word; produce natural, spoken-style ${targetLangName} suitable for Text-to-Speech voice synthesis.
Return ONLY the final translated sentence, without any explanations, prefixes, markdown, or quotation marks.

Spoken Speech: "${text}"`;

  const modelsToTry = ["gemini-2.5-flash", "gemini-1.5-flash", "gemini-flash-latest"];

  for (const model of modelsToTry) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey.trim()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 250 },
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const translated = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (translated && translated.trim().length > 0) {
          const cleanTranslation = translated.trim().replace(/^["']|["']$/g, "");
          console.log(`[Gemini] ✅ Translation (${targetLangName}): "${cleanTranslation}"`);
          return cleanTranslation;
        }
      } else {
        const errText = await response.text().catch(() => "");
        console.warn(`[Gemini API Warning (${model})]: ${response.status} ${response.statusText} ${errText}`);
      }
    } catch (err) {
      console.error(`[Gemini Translation Exception (${model})]:`, err?.message || err);
    }
  }

  console.warn(`[Gemini] Failed to translate - returning original text`);
  return text;
}
