import React, { useEffect, useState } from "react";
import { X, Mic, Brain, Languages, Volume2, CheckCircle2, Sparkles } from "lucide-react";
import { FlagIcon } from "./FlagIcon";

const SCRIPT = [
  {
    speakerFlag: "🇺🇸",
    speakerName: "Alex",
    speakerLang: "English",
    text: "How are you today?",
    listenerFlag: "🇮🇳",
    listenerName: "Priya",
    listenerLang: "Telugu",
    translated: "మీరు ఈరోజు ఎలా ఉన్నారు?",
  },
  {
    speakerFlag: "🇩🇪",
    speakerName: "Lukas",
    speakerLang: "German",
    text: "Where should we meet?",
    listenerFlag: "🇪🇸",
    listenerName: "Sofia",
    listenerLang: "Spanish",
    translated: "¿Dónde deberíamos encontrarnos?",
  },
  {
    speakerFlag: "🇯🇵",
    speakerName: "Yuki",
    speakerLang: "Japanese",
    text: "The project looks great.",
    listenerFlag: "🇫🇷",
    listenerName: "Marie",
    listenerLang: "French",
    translated: "Le projet a l'air excellent.",
  },
];

const PHASES = [
  { key: "LISTENING", label: "Listening...", icon: Mic, duration: 1300 },
  { key: "UNDERSTANDING", label: "Understanding speech...", icon: Brain, duration: 1100 },
  { key: "TRANSLATING", label: "Translating...", icon: Languages, duration: 1300 },
  { key: "SPEAKING", label: "Speaking translation...", icon: Volume2, duration: 1900 },
  { key: "DONE", label: "Delivered", icon: CheckCircle2, duration: 900 },
];

export const DemoPreviewModal = ({ open, onClose, onGetStarted }) => {
  const [scriptIndex, setScriptIndex] = useState(0);
  const [phaseIndex, setPhaseIndex] = useState(0);

  useEffect(() => {
    if (!open) return undefined;

    let cancelled = false;
    let timer;

    const runPhase = (sIdx, pIdx) => {
      if (cancelled) return;
      setScriptIndex(sIdx);
      setPhaseIndex(pIdx);
      timer = setTimeout(() => {
        const nextPhase = (pIdx + 1) % PHASES.length;
        const nextScript = nextPhase === 0 ? (sIdx + 1) % SCRIPT.length : sIdx;
        runPhase(nextScript, nextPhase);
      }, PHASES[pIdx].duration);
    };

    runPhase(0, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  const current = SCRIPT[scriptIndex];
  const phase = PHASES[phaseIndex];
  const PhaseIcon = phase.icon;
  const hasTranslation = phaseIndex >= 2; // TRANSLATING, SPEAKING, DONE
  const isSpeaking = phase.key === "SPEAKING";
  const isListening = phase.key === "LISTENING";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Live translation demo preview"
    >
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity duration-300" onClick={onClose} />

      <div className="relative w-full max-w-[640px] rounded-3xl border border-white/70 bg-white/90 p-6 sm:p-8 shadow-2xl backdrop-blur-xl transition-all duration-300 z-10 my-auto animate-fade-up">
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-x-10 -top-16 h-48 bg-[radial-gradient(50%_100%_at_50%_0%,var(--primary-soft),transparent_75%)] opacity-80 rounded-3xl"
        />

        <div className="relative flex items-start justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-600 border border-blue-100">
              <Sparkles size={12} /> Live Preview
            </span>
            <h2 className="mt-3 text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              See LinguaLive AI in Action
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 max-w-sm">
              A simulated look at how your speech becomes natural conversation in someone else's language — automatically.
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Close demo preview"
          >
            <X size={20} />
          </button>
        </div>

        <div className="relative mt-7 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-4 sm:gap-3 items-stretch">
          {/* Speaker */}
          <div className="rounded-2xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50/70 p-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                <FlagIcon flag={current.speakerFlag} className="h-full w-full object-cover" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 truncate">{current.speakerName}</p>
                <p className="text-[10px] text-slate-500">Speaking {current.speakerLang}</p>
              </div>
              {isListening && (
                <span className="relative ml-auto flex h-2 w-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500 opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-blue-600" />
                </span>
              )}
            </div>
            <div className="mt-3 rounded-xl bg-blue-50/70 border border-blue-100 px-3 py-2.5 text-xs font-semibold text-slate-800">
              "{current.text}"
            </div>
          </div>

          {/* Pipeline status */}
          <div className="flex sm:flex-col items-center justify-center gap-2 py-2 sm:py-0 sm:px-1">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-md transition-colors duration-300 ${
                isSpeaking
                  ? "bg-gradient-to-br from-emerald-500 to-emerald-600"
                  : "bg-gradient-to-br from-blue-500 to-violet-500"
              }`}
            >
              <PhaseIcon size={18} className={phase.key === "TRANSLATING" ? "animate-pulse" : ""} />
            </div>
            <p className="text-[10px] font-bold text-slate-500 text-center sm:max-w-20 order-first sm:order-none">
              {phase.label}
            </p>
            <div className="flex sm:flex-col gap-1">
              {PHASES.map((p, i) => (
                <span
                  key={p.key}
                  className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
                    i <= phaseIndex ? "bg-blue-600" : "bg-slate-200"
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Listener */}
          <div className="rounded-2xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50/70 p-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                <FlagIcon flag={current.listenerFlag} className="h-full w-full object-cover" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 truncate">{current.listenerName}</p>
                <p className="text-[10px] text-slate-500">Hearing {current.listenerLang}</p>
              </div>
              {isSpeaking && <Volume2 size={14} className="ml-auto shrink-0 text-emerald-600 animate-pulse" />}
            </div>
            <div className="mt-3 rounded-xl bg-emerald-50/70 border border-emerald-100 px-3 py-2.5 text-xs font-semibold text-slate-800 min-h-[38px] flex items-center">
              {hasTranslation ? (
                <span className="animate-fade-up">"{current.translated}"</span>
              ) : (
                <span className="text-slate-400 font-medium">Waiting for translation…</span>
              )}
            </div>
          </div>
        </div>

        <div className="relative mt-7 flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-blue-50/50 px-5 py-4">
          <p className="text-xs font-semibold text-slate-700 text-center sm:text-left">
            Ready to try it with your own conversations?
          </p>
          <button
            onClick={onGetStarted}
            className="w-full sm:w-auto shrink-0 rounded-xl bg-[#2563eb] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-blue-500/20 transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-blue-500/30 cursor-pointer"
          >
            Get Started Free
          </button>
        </div>
      </div>
    </div>
  );
};
