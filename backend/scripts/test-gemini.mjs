/**
 * Standalone Gemini STT + Translation test.
 * Usage: node scripts/test-gemini.mjs [path-to-wav-file]
 *
 * - With a WAV file arg: transcribes it via gemini-3.8-flash and prints
 *   { transcript, language, languageCode }.
 * - Without args: generates a 2s 440Hz tone WAV (proves API/model/audio path
 *   work — expect empty transcript, NOT a 404), then runs translation tests.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { transcribeAudioWithGemini, translateWithGemini } from "../src/services/geminiService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });

function makeToneWav(seconds = 2, freq = 440, sampleRate = 16000) {
  const numSamples = Math.floor(seconds * sampleRate);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  writeStr(0, "RIFF"); view.setUint32(4, 36 + numSamples * 2, true); writeStr(8, "WAVE");
  writeStr(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); writeStr(36, "data"); view.setUint32(40, numSamples * 2, true);
  for (let i = 0; i < numSamples; i++) {
    const s = Math.sin((2 * Math.PI * freq * i) / sampleRate) * 0.3;
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return Buffer.from(buffer);
}

const wavArg = process.argv[2];

if (wavArg) {
  const file = path.resolve(wavArg);
  const buf = fs.readFileSync(file);
  console.log(`\n=== STT TEST: ${file} (${buf.length} bytes) ===`);
  const result = await transcribeAudioWithGemini(buf, "audio/wav");
  console.log("RESULT:", JSON.stringify(result, null, 2));
} else {
  console.log("\n=== STT API PATH TEST (2s tone — expect empty transcript, HTTP 200) ===");
  const tone = makeToneWav();
  const result = await transcribeAudioWithGemini(tone, "audio/wav");
  console.log("RESULT:", JSON.stringify(result, null, 2));
}

console.log("\n=== TRANSLATION TESTS ===");
const cases = [
  ["అన్నం తిన్నావా?", "Tamil", "Telugu"],
  ["అన్నం తిన్నావా?", "Hindi", "Telugu"],
  ["Hello, how are you?", "Hindi", "English"],
  ["नमस्ते, आप कैसे हैं?", "English", "Hindi"],
];
for (const [text, target, source] of cases) {
  const out = await translateWithGemini(text, target, source);
  console.log(`[${source} → ${target}] "${text}"  =>  "${out}"`);
}
