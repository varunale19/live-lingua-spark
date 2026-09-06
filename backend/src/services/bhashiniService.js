import dotenv from "dotenv";

dotenv.config();

/**
 * Text-to-Speech using ULCA / Bhashini Indian Language API
 * Supports Indian regional languages: Telugu (te), Hindi (hi), Tamil (ta), Kannada (kn),
 * Malayalam (ml), Bengali (bn), Marathi (mr), Gujarati (gu), Punjabi (pa), Odia (or), Urdu (ur), Assamese (as).
 */
export async function generateBhashiniVoice(text, targetLanguageCode) {
  if (!text || text.trim().length === 0) {
    return { audioBase64: "", mimeType: "audio/wav" };
  }

  const userId = process.env.BHASHINI_USER_ID;
  const apiKey = process.env.BHASHINI_API_KEY;
  const inferenceApiKey = process.env.BHASHINI_INFERENCE_API_KEY;

  if (!apiKey && !inferenceApiKey) {
    // Bhashini credentials not configured, return empty gracefully for fallback
    return { audioBase64: "", mimeType: "audio/wav" };
  }

  console.log(`[Bhashini TTS] Generating ${targetLanguageCode} voice audio for: "${text.substring(0, 40)}..."`);

  try {
    const pipelineUrl = "https://dhruva-api.bhashini.gov.in/services/inference/pipeline";

    const payload = {
      pipelineTasks: [
        {
          taskType: "tts",
          config: {
            language: {
              sourceLanguage: targetLanguageCode,
            },
            gender: "female",
            samplingRate: 22050,
          },
        },
      ],
      inputData: {
        input: [
          {
            source: text,
          },
        ],
      },
    };

    const headers = {
      "Content-Type": "application/json",
    };

    if (inferenceApiKey) {
      headers["Authorization"] = inferenceApiKey.trim();
    } else if (apiKey) {
      headers["apiKey"] = apiKey.trim();
      if (userId) headers["userId"] = userId.trim();
    }

    const response = await fetch(pipelineUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      const data = await response.json();
      const audioContent = data?.pipelineResponse?.[0]?.audio?.[0]?.audioContent;
      if (audioContent && audioContent.length > 50) {
        console.log(`[Bhashini TTS] ✅ Audio generated (${Math.round(audioContent.length / 1024)}KB)`);
        return { audioBase64: audioContent, mimeType: "audio/wav" };
      }
    } else {
      const errText = await response.text().catch(() => "");
      console.warn(`[Bhashini TTS Warning]: ${response.status} ${response.statusText} ${errText}`);
    }
  } catch (err) {
    console.error("[Bhashini TTS Exception]:", err?.message || err);
  }

  return { audioBase64: "", mimeType: "audio/wav" };
}
