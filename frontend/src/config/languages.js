/**
 * Centralized Provider-Aware Language Configuration for LinguaLive AI Frontend
 * Matches backend configuration for seamless UI selection, searching, and display.
 */

export const LANGUAGES = [
  // --- Indian Languages ---
  {
    code: "te",
    name: "Telugu",
    nativeName: "తెలుగు",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "te",
    geminiName: "Telugu",
    elevenLabsCode: "te",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: "te",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "hi",
    name: "Hindi",
    nativeName: "हिन्दी",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "hi",
    geminiName: "Hindi",
    elevenLabsCode: "hi",
    elevenLabsModel: "eleven_multilingual_v2",
    bhashiniCode: "hi",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "ta",
    name: "Tamil",
    nativeName: "தமிழ்",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "ta",
    geminiName: "Tamil",
    elevenLabsCode: "ta",
    elevenLabsModel: "eleven_multilingual_v2",
    bhashiniCode: "ta",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "kn",
    name: "Kannada",
    nativeName: "ಕನ್ನಡ",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "kn",
    geminiName: "Kannada",
    elevenLabsCode: "kn",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: "kn",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "ml",
    name: "Malayalam",
    nativeName: "മലയാളം",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "ml",
    geminiName: "Malayalam",
    elevenLabsCode: "ml",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: "ml",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "bn",
    name: "Bengali",
    nativeName: "বাংলা",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "bn",
    geminiName: "Bengali",
    elevenLabsCode: "bn",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: "bn",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "mr",
    name: "Marathi",
    nativeName: "मराठी",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "mr",
    geminiName: "Marathi",
    elevenLabsCode: "mr",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: "mr",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "gu",
    name: "Gujarati",
    nativeName: "ગુજરાતી",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "gu",
    geminiName: "Gujarati",
    elevenLabsCode: "gu",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: "gu",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "pa",
    name: "Punjabi",
    nativeName: "ਪੰਜਾਬੀ",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "pa",
    geminiName: "Punjabi",
    elevenLabsCode: "pa",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: "pa",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "or",
    name: "Odia",
    nativeName: "ଓଡ଼ିଆ",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "or",
    geminiName: "Odia",
    elevenLabsCode: null,
    elevenLabsModel: null,
    bhashiniCode: "or",
    ttsProvider: "gemini",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "ur",
    name: "Urdu",
    nativeName: "اردو",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "ur",
    geminiName: "Urdu",
    elevenLabsCode: "ur",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: "ur",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "as",
    name: "Assamese",
    nativeName: "অসমীয়া",
    flag: "🇮🇳",
    region: "Indian",
    deepgramCode: "as",
    geminiName: "Assamese",
    elevenLabsCode: "as",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: "as",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },

  // --- Major International Languages ---
  {
    code: "en",
    name: "English",
    nativeName: "English",
    flag: "🇬🇧",
    region: "International",
    deepgramCode: "en",
    geminiName: "English",
    elevenLabsCode: "en",
    bhashiniCode: "en",
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "es",
    name: "Spanish",
    nativeName: "Español",
    flag: "🇪🇸",
    region: "International",
    deepgramCode: "es",
    geminiName: "Spanish",
    elevenLabsCode: "es",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "fr",
    name: "French",
    nativeName: "Français",
    flag: "🇫🇷",
    region: "International",
    deepgramCode: "fr",
    geminiName: "French",
    elevenLabsCode: "fr",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "de",
    name: "German",
    nativeName: "Deutsch",
    flag: "🇩🇪",
    region: "International",
    deepgramCode: "de",
    geminiName: "German",
    elevenLabsCode: "de",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "it",
    name: "Italian",
    nativeName: "Italiano",
    flag: "🇮🇹",
    region: "International",
    deepgramCode: "it",
    geminiName: "Italian",
    elevenLabsCode: "it",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "pt",
    name: "Portuguese",
    nativeName: "Português",
    flag: "🇵🇹",
    region: "International",
    deepgramCode: "pt",
    geminiName: "Portuguese",
    elevenLabsCode: "pt",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "ja",
    name: "Japanese",
    nativeName: "日本語",
    flag: "🇯🇵",
    region: "International",
    deepgramCode: "ja",
    geminiName: "Japanese",
    elevenLabsCode: "ja",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "zh",
    name: "Chinese",
    nativeName: "中文 (Mandarin)",
    flag: "🇨🇳",
    region: "International",
    deepgramCode: "zh",
    geminiName: "Chinese (Mandarin)",
    elevenLabsCode: "zh",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "ko",
    name: "Korean",
    nativeName: "한국어",
    flag: "🇰🇷",
    region: "International",
    deepgramCode: "ko",
    geminiName: "Korean",
    elevenLabsCode: "ko",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "ar",
    name: "Arabic",
    nativeName: "العربية",
    flag: "🇸🇦",
    region: "International",
    deepgramCode: "ar",
    geminiName: "Arabic",
    elevenLabsCode: "ar",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "ru",
    name: "Russian",
    nativeName: "Русский",
    flag: "🇷🇺",
    region: "International",
    deepgramCode: "ru",
    geminiName: "Russian",
    elevenLabsCode: "ru",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "tr",
    name: "Turkish",
    nativeName: "Türkçe",
    flag: "🇹🇷",
    region: "International",
    deepgramCode: "tr",
    geminiName: "Turkish",
    elevenLabsCode: "tr",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "nl",
    name: "Dutch",
    nativeName: "Nederlands",
    flag: "🇳🇱",
    region: "International",
    deepgramCode: "nl",
    geminiName: "Dutch",
    elevenLabsCode: "nl",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "pl",
    name: "Polish",
    nativeName: "Polski",
    flag: "🇵🇱",
    region: "International",
    deepgramCode: "pl",
    geminiName: "Polish",
    elevenLabsCode: "pl",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "sv",
    name: "Swedish",
    nativeName: "Svenska",
    flag: "🇸🇪",
    region: "International",
    deepgramCode: "sv",
    geminiName: "Swedish",
    elevenLabsCode: "sv",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "id",
    name: "Indonesian",
    nativeName: "Bahasa Indonesia",
    flag: "🇮🇩",
    region: "International",
    deepgramCode: "id",
    geminiName: "Indonesian",
    elevenLabsCode: "id",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "vi",
    name: "Vietnamese",
    nativeName: "Tiếng Việt",
    flag: "🇻🇳",
    region: "International",
    deepgramCode: "vi",
    geminiName: "Vietnamese",
    elevenLabsCode: "vi",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "fil",
    name: "Filipino",
    nativeName: "Filipino (Tagalog)",
    flag: "🇵🇭",
    region: "International",
    deepgramCode: "fil",
    geminiName: "Filipino",
    elevenLabsCode: "fil",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "uk",
    name: "Ukrainian",
    nativeName: "Українська",
    flag: "🇺🇦",
    region: "International",
    deepgramCode: "uk",
    geminiName: "Ukrainian",
    elevenLabsCode: "uk",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "el",
    name: "Greek",
    nativeName: "Ελληνικά",
    flag: "🇬🇷",
    region: "International",
    deepgramCode: "el",
    geminiName: "Greek",
    elevenLabsCode: "el",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "cs",
    name: "Czech",
    nativeName: "Čeština",
    flag: "🇨🇿",
    region: "International",
    deepgramCode: "cs",
    geminiName: "Czech",
    elevenLabsCode: "cs",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "fi",
    name: "Finnish",
    nativeName: "Suomi",
    flag: "🇫🇮",
    region: "International",
    deepgramCode: "fi",
    geminiName: "Finnish",
    elevenLabsCode: "fi",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "ro",
    name: "Romanian",
    nativeName: "Română",
    flag: "🇷🇴",
    region: "International",
    deepgramCode: "ro",
    geminiName: "Romanian",
    elevenLabsCode: "ro",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "da",
    name: "Danish",
    nativeName: "Dansk",
    flag: "🇩🇰",
    region: "International",
    deepgramCode: "da",
    geminiName: "Danish",
    elevenLabsCode: "da",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "bg",
    name: "Bulgarian",
    nativeName: "Български",
    flag: "🇧🇬",
    region: "International",
    deepgramCode: "bg",
    geminiName: "Bulgarian",
    elevenLabsCode: "bg",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "ms",
    name: "Malay",
    nativeName: "Bahasa Melayu",
    flag: "🇲🇾",
    region: "International",
    deepgramCode: "ms",
    geminiName: "Malay",
    elevenLabsCode: "ms",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "hu",
    name: "Hungarian",
    nativeName: "Magyar",
    flag: "🇭🇺",
    region: "International",
    deepgramCode: "hu",
    geminiName: "Hungarian",
    elevenLabsCode: "hu",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "no",
    name: "Norwegian",
    nativeName: "Norsk",
    flag: "🇳🇴",
    region: "International",
    deepgramCode: "no",
    geminiName: "Norwegian",
    elevenLabsCode: "no",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "sk",
    name: "Slovak",
    nativeName: "Slovenčina",
    flag: "🇸🇰",
    region: "International",
    deepgramCode: "sk",
    geminiName: "Slovak",
    elevenLabsCode: "sk",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "hr",
    name: "Croatian",
    nativeName: "Hrvatski",
    flag: "🇭🇷",
    region: "International",
    deepgramCode: "hr",
    geminiName: "Croatian",
    elevenLabsCode: "hr",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "he",
    name: "Hebrew",
    nativeName: "עברית",
    flag: "🇮🇱",
    region: "International",
    deepgramCode: "he",
    geminiName: "Hebrew",
    elevenLabsCode: "he",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
  {
    code: "th",
    name: "Thai",
    nativeName: "ไทย",
    flag: "🇹🇭",
    region: "International",
    deepgramCode: "th",
    geminiName: "Thai",
    elevenLabsCode: "th",
    elevenLabsModel: "eleven_v3",
    bhashiniCode: null,
    ttsProvider: "elevenlabs",
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
  },
];

export function normalizeLanguage(identifier) {
  if (!identifier) return LANGUAGES.find((l) => l.code === "te");
  const query = String(identifier).trim().toLowerCase();

  const match = LANGUAGES.find(
    (l) =>
      l.code.toLowerCase() === query ||
      l.name.toLowerCase() === query ||
      l.nativeName.toLowerCase() === query ||
      l.geminiName.toLowerCase() === query,
  );

  return match || LANGUAGES.find((l) => l.code === "te");
}

export function getLanguageByCode(code) {
  return LANGUAGES.find((l) => l.code === code) || null;
}

export function getLanguageByName(name) {
  return LANGUAGES.find((l) => l.name.toLowerCase() === String(name).toLowerCase()) || null;
}

export function getAllLanguages() {
  return LANGUAGES;
}

export function getSupportedListeningLanguages() {
  return LANGUAGES.filter((l) => l.translationSupported);
}

export const LANGUAGE_ALIASES = {
  te: ["tel", "telugu"],
  hi: ["hin", "hindi", "हिंदी", "हिन्दी"],
  ta: ["tam", "tamil"],
  kn: ["kan", "kannada"],
  ml: ["mal", "malayalam"],
  bn: ["ben", "bng", "bengali", "bangla"],
  mr: ["mar", "marathi"],
  gu: ["guj", "gujarati"],
  pa: ["pan", "pun", "punjabi"],
  or: ["ori", "odi", "odia", "oriya", "ଓଡିଆ", "ଓଡ଼ିଆ"],
  ur: ["urd", "urdu"],
  as: ["asm", "assamese", "asamiya"],
  en: ["eng", "english"],
  es: ["spa", "spanish", "espanol", "español", "castellano"],
  fr: ["fra", "fre", "french", "francais", "français"],
  de: ["deu", "ger", "german", "deutsch"],
  it: ["ita", "italian", "italiano"],
  pt: ["por", "portuguese", "portugues", "português"],
  ja: ["jap", "jpn", "japanese", "nihongo"],
  zh: ["chi", "zho", "chinese", "mandarin", "putonghua", "zhongwen"],
  ko: ["kor", "korean", "hangul"],
  ar: ["ara", "arabic", "arabi"],
  ru: ["rus", "russian", "russkiy"],
  tr: ["tur", "turkish", "turkce", "türkçe"],
  nl: ["dut", "nld", "dutch", "nederlands"],
  pl: ["pol", "polish", "polski"],
  sv: ["swe", "swedish", "svenska"],
  id: ["ind", "indonesian", "bahasa"],
  vi: ["vie", "vietnamese", "tieng viet", "tiếng việt"],
  fil: ["tgl", "filipino", "tagalog", "pilipino"],
  uk: ["ukr", "ukrainian", "ukrayinska"],
  el: ["gre", "ell", "greek", "ellinika"],
  cs: ["cze", "ces", "czech", "cestina", "čeština"],
  fi: ["fin", "finnish", "suomi"],
  ro: ["rum", "ron", "romanian", "romana", "română"],
  da: ["dan", "danish", "dansk"],
  bg: ["bul", "bulgarian", "bulgarski"],
  ms: ["may", "msa", "malay", "melayu"],
  hu: ["hun", "hungarian", "magyar"],
  no: ["nor", "norwegian", "norsk"],
  sk: ["slo", "slk", "slovak", "slovencina", "slovenčina"],
  hr: ["cro", "hrv", "croatian", "hrvatski"],
  he: ["heb", "hebrew", "ivrit"],
  th: ["tha", "thai"],
};

function normalizeText(str) {
  if (!str) return "";
  return String(str).trim().toLowerCase().normalize("NFC");
}

function foldDiacritics(str) {
  if (!str) return "";
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function splitWords(str) {
  return normalizeText(str).split(/[\s,()\-/\.]+/).filter(Boolean);
}

/**
 * Accurately scores and verifies genuine language search matches.
 * Prioritizes:
 * 1. Exact language name match (100) / exact native name (98) / exact code (96) / exact alias (95)
 * 2. Language name starts with query (80) / main words start with query (78)
 * 3. Native name starts with query (70) / native words start with query (68)
 * 4. Language code starts with query (60) / aliases start with query (55, q.length >= 3)
 * 5. Valid substring match for longer queries q.length >= 4 (35 - 40)
 * Returns 0 if there is no genuine match (rejects false positives).
 */
export function searchLanguageMatch(lang, query) {
  const q = normalizeText(query);
  if (!q) return 0;
  const qFold = foldDiacritics(q);

  const name = normalizeText(lang.name);
  const nameFold = foldDiacritics(name);
  const nativeName = normalizeText(lang.nativeName);
  const nativeFold = foldDiacritics(nativeName);
  const code = normalizeText(lang.code);
  const aliases = (LANGUAGE_ALIASES[lang.code] || []).map(normalizeText);

  // Priority 1: Exact matches
  if (name === q || nameFold === qFold) return 100;
  if (nativeName === q || nativeFold === qFold) return 98;
  if (code === q) return 96;
  if (aliases.includes(q) || aliases.some((a) => foldDiacritics(a) === qFold)) return 95;

  // Priority 2: Language name starts with the search query
  if (name.startsWith(q) || nameFold.startsWith(qFold)) return 80;

  const nameWords = splitWords(name);
  if (nameWords.length > 0 && (nameWords[0].startsWith(q) || foldDiacritics(nameWords[0]).startsWith(qFold))) {
    return 78;
  }
  if (q.length >= 3 && nameWords.slice(1).some((w) => w.startsWith(q) || foldDiacritics(w).startsWith(qFold))) {
    return 75;
  }

  // Priority 3: Native name starts with the search query
  if (nativeName.startsWith(q) || nativeFold.startsWith(qFold)) return 70;
  const nativeWords = splitWords(nativeName);
  if (nativeWords.length > 0 && (nativeWords[0].startsWith(q) || foldDiacritics(nativeWords[0]).startsWith(qFold))) {
    return 68;
  }
  if (q.length >= 3 && nativeWords.slice(1).some((w) => w.startsWith(q) || foldDiacritics(w).startsWith(qFold))) {
    return 65;
  }

  // Priority 4: Language code starts with the search query
  if (code.startsWith(q)) return 60;

  // Aliases starting with the search query (requires q.length >= 3 to avoid 1-2 char false positives)
  if (q.length >= 3 && aliases.some((a) => a.startsWith(q) || foldDiacritics(a).startsWith(qFold))) return 55;

  // Priority 5: Valid substring matches (only for meaningful queries of length >= 4)
  if (q.length >= 4) {
    if (name.includes(q) || nameFold.includes(qFold)) return 40;
    if (nativeName.includes(q) || nativeFold.includes(qFold)) return 38;
    if (aliases.some((a) => a.includes(q) || foldDiacritics(a).includes(qFold))) return 35;
  }

  return 0;
}

/**
 * Filter and sort languages by search query and category (All, Indian, International).
 * Guaranteed to only return genuine matches, ranked by priority.
 */
export function filterLanguages(languages, query, region = "All") {
  const trimmed = (query || "").trim();
  const targetRegion = (region || "All").trim().toLowerCase();

  return languages
    .filter((l) => {
      if (targetRegion && targetRegion !== "all") {
        if (l.region.toLowerCase() !== targetRegion) return false;
      }
      return true;
    })
    .map((l) => {
      if (!trimmed) return { lang: l, score: 1 };
      const score = searchLanguageMatch(l, trimmed);
      return { lang: l, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.lang.name.localeCompare(b.lang.name);
    })
    .map((item) => item.lang);
}
