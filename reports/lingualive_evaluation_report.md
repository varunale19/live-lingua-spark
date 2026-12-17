# LinguaLive AI — Comprehensive Multilingual Translation Quality Evaluation (BLEU & ROUGE)

**Evaluation Date (UTC):** 2026-12-16T18:35:42.836940+00:00
**Dataset:** Meta FLORES-200 (devtest split, human-translated and human-verified) — 5 human-verified parallel sentences per pair (`devtest` lines 50, 200, 420, 550, 820)
**System Evaluated:** `translateWithGemini` (`backend/src/services/geminiService.js` — untouched production pipeline)
**Coverage:** 44 / 44 languages · 88 distinct `(source -> target)` pairs · 440 / 440 completed translations (failed: 0)

## 1. Overall Results

| Aggregation Method | BLEU | ROUGE-1 | ROUGE-2 | ROUGE-L | Scope |
|---|---:|---:|---:|---:|---|
| **Macro-Average (Across 88 Language Pairs)** | **19.97** | **52.61** | **28.09** | **47.42** | Arithmetic mean of 88 pair scores |
| **Macro-Average (Across 44 Target Languages)** | **20.38** | **52.61** | **28.09** | **47.42** | Arithmetic mean of 44 language corpus BLEU + ROUGE |
| **Micro / Corpus-Level Average** | **22.61** | **52.61** | **28.09** | **47.42** | Single SacreBLEU corpus + sample ROUGE mean (440 samples) |

### Regional & Track Breakdown
- **Indian Languages (12):** BLEU `11.50` | ROUGE-1 `43.12` | ROUGE-2 `18.62` | ROUGE-L `37.83`
- **International Languages (32):** BLEU `23.71` | ROUGE-1 `56.17` | ROUGE-2 `31.64` | ROUGE-L `51.02`
- **Pivot-Source Pairs (44):** BLEU `25.02` | ROUGE-1 `57.09` | ROUGE-2 `33.09` | ROUGE-L `52.76`
- **Cross-Lingual Non-English Pairs (44):** BLEU `14.92` | ROUGE-1 `48.12` | ROUGE-2 `23.09` | ROUGE-L `42.09`

## 2. Individual Language Results (All 44 Languages)

| # | Language | Code | Region | Samples | Source Pairs Evaluated | BLEU | ROUGE-1 | ROUGE-2 | ROUGE-L | Tokenizer |
|---:|---|---|---|---:|---|---:|---:|---:|---:|---|
| 1 | Telugu (తెలుగు) | `te` | Indian | 10 | English (en) & Japanese (ja) | 10.64 | 43.37 | 19.75 | 38.75 | `sacrebleu:intl` |
| 2 | Hindi (हिन्दी) | `hi` | Indian | 10 | English (en) & Chinese (zh) | 15.19 | 45.19 | 20.84 | 37.29 | `sacrebleu:intl` |
| 3 | Tamil (தமிழ்) | `ta` | Indian | 10 | English (en) & Korean (ko) | 5.39 | 40.79 | 13.44 | 32.03 | `sacrebleu:intl` |
| 4 | Kannada (ಕನ್ನಡ) | `kn` | Indian | 10 | English (en) & Arabic (ar) | 10.74 | 43.81 | 15.78 | 41.35 | `sacrebleu:intl` |
| 5 | Malayalam (മലയാളം) | `ml` | Indian | 10 | English (en) & Russian (ru) | 9.39 | 42.98 | 12.57 | 37.49 | `sacrebleu:intl` |
| 6 | Bengali (বাংলা) | `bn` | Indian | 10 | English (en) & Turkish (tr) | 8.08 | 36.15 | 16.63 | 31.13 | `sacrebleu:intl` |
| 7 | Marathi (मराठी) | `mr` | Indian | 10 | English (en) & Dutch (nl) | 5.90 | 37.78 | 12.80 | 32.80 | `sacrebleu:intl` |
| 8 | Gujarati (ગુજરાતી) | `gu` | Indian | 10 | English (en) & Polish (pl) | 13.22 | 45.86 | 18.93 | 40.24 | `sacrebleu:intl` |
| 9 | Punjabi (ਪੰਜਾਬੀ) | `pa` | Indian | 10 | English (en) & Swedish (sv) | 21.88 | 55.91 | 34.06 | 52.79 | `sacrebleu:intl` |
| 10 | Odia (ଓଡ଼ିଆ) | `or` | Indian | 10 | English (en) & Indonesian (id) | 7.05 | 28.94 | 11.72 | 26.71 | `sacrebleu:intl` |
| 11 | Urdu (اردو) | `ur` | Indian | 10 | English (en) & Vietnamese (vi) | 26.49 | 63.80 | 36.82 | 52.79 | `sacrebleu:intl` |
| 12 | Assamese (অসমীয়া) | `as` | Indian | 10 | English (en) & Filipino (fil) | 4.04 | 32.91 | 10.12 | 30.56 | `sacrebleu:intl` |
| 13 | English (English) | `en` | International | 10 | Hindi (hi) & Japanese (ja) | 26.84 | 62.51 | 35.85 | 53.44 | `sacrebleu:intl` |
| 14 | Spanish (Español) | `es` | International | 10 | English (en) & Ukrainian (uk) | 23.55 | 55.44 | 30.16 | 51.41 | `sacrebleu:intl` |
| 15 | French (Français) | `fr` | International | 10 | English (en) & Greek (el) | 46.25 | 71.90 | 50.82 | 70.10 | `sacrebleu:intl` |
| 16 | German (Deutsch) | `de` | International | 10 | English (en) & Czech (cs) | 22.16 | 53.04 | 30.42 | 45.62 | `sacrebleu:intl` |
| 17 | Italian (Italiano) | `it` | International | 10 | English (en) & Finnish (fi) | 10.96 | 39.85 | 22.26 | 35.97 | `sacrebleu:intl` |
| 18 | Portuguese (Português) | `pt` | International | 10 | English (en) & Romanian (ro) | 38.37 | 73.20 | 48.15 | 69.11 | `sacrebleu:intl` |
| 19 | Japanese (日本語) | `ja` | International | 10 | English (en) & Danish (da) | 19.28 | 60.35 | 31.88 | 51.79 | `icu_word_preseg+sacrebleu:none` |
| 20 | Chinese (中文 (Mandarin)) | `zh` | International | 10 | English (en) & Bulgarian (bg) | 32.32 | 61.30 | 37.13 | 57.26 | `sacrebleu:zh` |
| 21 | Korean (한국어) | `ko` | International | 10 | English (en) & Malay (ms) | 1.68 | 31.07 | 4.20 | 28.14 | `sacrebleu:intl` |
| 22 | Arabic (العربية) | `ar` | International | 10 | English (en) & Hungarian (hu) | 21.39 | 51.72 | 26.70 | 51.34 | `sacrebleu:intl` |
| 23 | Russian (Русский) | `ru` | International | 10 | English (en) & Norwegian (no) | 27.11 | 57.08 | 40.89 | 51.33 | `sacrebleu:intl` |
| 24 | Turkish (Türkçe) | `tr` | International | 10 | English (en) & Slovak (sk) | 25.93 | 60.34 | 35.64 | 57.09 | `sacrebleu:intl` |
| 25 | Dutch (Nederlands) | `nl` | International | 10 | English (en) & Croatian (hr) | 27.76 | 62.56 | 33.78 | 52.91 | `sacrebleu:intl` |
| 26 | Polish (Polski) | `pl` | International | 10 | English (en) & Hebrew (he) | 19.13 | 44.03 | 22.28 | 38.91 | `sacrebleu:intl` |
| 27 | Swedish (Svenska) | `sv` | International | 10 | English (en) & Thai (th) | 29.85 | 58.57 | 37.05 | 57.87 | `sacrebleu:intl` |
| 28 | Indonesian (Bahasa Indonesia) | `id` | International | 10 | English (en) & Telugu (te) | 26.55 | 63.83 | 36.38 | 57.23 | `sacrebleu:intl` |
| 29 | Vietnamese (Tiếng Việt) | `vi` | International | 10 | English (en) & Hindi (hi) | 30.02 | 64.55 | 40.04 | 55.70 | `sacrebleu:intl` |
| 30 | Filipino (Filipino (Tagalog)) | `fil` | International | 10 | English (en) & Tamil (ta) | 20.71 | 58.60 | 28.94 | 51.59 | `sacrebleu:intl` |
| 31 | Ukrainian (Українська) | `uk` | International | 10 | English (en) & Kannada (kn) | 17.67 | 50.16 | 25.40 | 42.57 | `sacrebleu:intl` |
| 32 | Greek (Ελληνικά) | `el` | International | 10 | English (en) & Malayalam (ml) | 18.23 | 55.11 | 29.93 | 50.56 | `sacrebleu:intl` |
| 33 | Czech (Čeština) | `cs` | International | 10 | English (en) & Bengali (bn) | 18.27 | 48.89 | 25.64 | 46.08 | `sacrebleu:intl` |
| 34 | Finnish (Suomi) | `fi` | International | 10 | English (en) & Marathi (mr) | 13.42 | 36.72 | 16.86 | 34.03 | `sacrebleu:intl` |
| 35 | Romanian (Română) | `ro` | International | 10 | English (en) & Gujarati (gu) | 28.92 | 65.27 | 41.42 | 62.70 | `sacrebleu:intl` |
| 36 | Danish (Dansk) | `da` | International | 10 | English (en) & Punjabi (pa) | 38.78 | 62.91 | 40.59 | 59.47 | `sacrebleu:intl` |
| 37 | Bulgarian (Български) | `bg` | International | 10 | English (en) & Odia (or) | 18.80 | 55.31 | 26.02 | 44.30 | `sacrebleu:intl` |
| 38 | Malay (Bahasa Melayu) | `ms` | International | 10 | English (en) & Urdu (ur) | 25.25 | 65.09 | 37.35 | 59.89 | `sacrebleu:intl` |
| 39 | Hungarian (Magyar) | `hu` | International | 10 | English (en) & Assamese (as) | 11.48 | 43.26 | 16.10 | 36.56 | `sacrebleu:intl` |
| 40 | Norwegian (Norsk) | `no` | International | 10 | English (en) & Spanish (es) | 29.20 | 60.45 | 34.98 | 58.58 | `sacrebleu:intl` |
| 41 | Slovak (Slovenčina) | `sk` | International | 10 | English (en) & French (fr) | 26.91 | 62.87 | 40.62 | 59.06 | `sacrebleu:intl` |
| 42 | Croatian (Hrvatski) | `hr` | International | 10 | English (en) & German (de) | 22.94 | 56.01 | 30.69 | 49.40 | `sacrebleu:intl` |
| 43 | Hebrew (עברית) | `he` | International | 10 | English (en) & Italian (it) | 11.95 | 43.86 | 18.61 | 41.23 | `sacrebleu:intl` |
| 44 | Thai (ไทย) | `th` | International | 10 | English (en) & Portuguese (pt) | 26.94 | 61.48 | 35.73 | 51.47 | `icu_word_preseg+sacrebleu:none` |

## 3. Visualizations

### Overall Average Performance Dashboard
![Overall Performance Dashboard](charts/overall_performance_dashboard.png)

### BLEU Comparison Across All 44 Languages
![BLEU Comparison](charts/bleu_by_language.png)

### ROUGE-1, ROUGE-2 & ROUGE-L Comparison Across All 44 Languages
![ROUGE Comparison](charts/rouge_by_language.png)

## 4. Methodology & Tokenization
- **Human Ground Truth:** All reference translations come directly from Meta **FLORES-200 (`devtest`)**, professionally human-translated and verified across all 44 languages.
- **Fair Paired Sampling:** Every target language is evaluated on the exact same 5 FLORES-200 sentences across 2 source languages (`10` samples per target language): (1) Pivot-Source (`English -> Target`, and `Hindi -> English` for English) and (2) Cross-Lingual Non-English rotation covering every supported language on the source side.
- **Language-Specific Tokenization:**
  - **BLEU:** SacreBLEU `2.6.0` — `intl` (International v14 tokenizer) for 41 space-delimited scripts (European, Indic, Arabic, Hebrew, Cyrillic, Korean, Vietnamese, Malay/Indonesian/Filipino); official `zh` tokenizer for Chinese; ICU/CLDR `Intl.Segmenter(lang, {granularity:'word'})` pre-segmentation + SacreBLEU `none` for unspaced Japanese (`ja`) and Thai (`th`).
  - **ROUGE (F1 x 100):** `rouge_score 0.1.2` with a custom NFC-normalized Unicode/ICU word tokenizer (`Intl.Segmenter`) preserving non-ASCII scripts, Indic combining vowel marks, and unspaced CJK/Thai word boundaries (bypassing `rouge_score`'s default ASCII-only regex which strips non-Latin scripts).