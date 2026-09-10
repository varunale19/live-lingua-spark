import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { LANGUAGES } from "../../config/languages";
import { useInView } from "../../hooks/useInView";
import { FlagIcon } from "./FlagIcon";

const COLLAPSED_COUNT = 10;

// Curated mixed sample (Indian + International, alternating) shown by default in the
// "All" tab so first-time visitors see global variety before expanding to all 44.
const FEATURED_CODES = ["te", "en", "hi", "es", "ta", "fr", "kn", "ja", "bn", "zh"];
const FEATURED_LANGUAGES = FEATURED_CODES.map((code) => LANGUAGES.find((l) => l.code === code)).filter(Boolean);

export const LanguagesSection = () => {
  const [sectionRef, inView] = useInView();
  const [activeTab, setActiveTab] = useState("All");
  const [isExpanded, setIsExpanded] = useState(false);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setIsExpanded(false);
  };

  const displayedLanguages = LANGUAGES.filter((l) => {
    if (activeTab === "All") return true;
    return l.region === activeTab;
  });

  const visibleLanguages = isExpanded
    ? displayedLanguages
    : activeTab === "All"
      ? FEATURED_LANGUAGES
      : displayedLanguages.slice(0, COLLAPSED_COUNT);
  const hasMore = displayedLanguages.length > COLLAPSED_COUNT;

  return (
    <section id="languages" className="relative overflow-hidden py-20 bg-slate-50/60 border-t border-slate-100">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[360px] bg-[radial-gradient(55%_60%_at_50%_100%,var(--primary-soft),transparent_75%)] opacity-60"
      />

      <div ref={sectionRef} className="relative mx-auto max-w-[1260px] px-6">
        <div
          className={`text-center max-w-2xl mx-auto transition-all duration-700 ease-out ${
            inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
          }`}
        >
          <span className="text-xs font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-3 py-1 rounded-full border border-blue-100">
            Global Coverage ({LANGUAGES.length} Languages)
          </span>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Supported Languages
          </h2>
          <p className="mt-3 text-sm text-slate-600">
            Listen to any meeting in your native language with AI translation. Zero source-language selection required.
          </p>

          <div className="mt-6 inline-flex items-center gap-1.5 bg-slate-200/70 p-1 rounded-xl">
            {["All", "Indian", "International"].map((tab) => (
              <button
                key={tab}
                onClick={() => handleTabChange(tab)}
                className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  activeTab === tab
                    ? "bg-white text-blue-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab} {tab === "All" ? `(${LANGUAGES.length})` : tab === "Indian" ? "(12)" : "(32)"}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {visibleLanguages.map((lang, i) => (
            <div
              key={lang.code}
              className={`group flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs transition-all duration-300 ease-out hover:-translate-y-1 hover:border-blue-300/80 hover:shadow-lg hover:shadow-blue-500/10 ${
                inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
              }`}
              style={{
                transitionDelay: inView ? `${Math.min(i, 10) * 40}ms` : "0ms",
                transitionProperty: "opacity, transform, box-shadow, border-color",
              }}
            >
              <span className="flex h-7 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 shadow-xs transition-transform duration-300 group-hover:scale-110">
                <FlagIcon flag={lang.flag} className="h-full w-full object-cover" />
              </span>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-slate-900 truncate">{lang.name}</h4>
                <p className="text-[11px] text-slate-500 truncate">{lang.nativeName}</p>
              </div>
            </div>
          ))}
        </div>

        {hasMore && (
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-white px-5 py-2.5 text-xs font-bold text-blue-700 shadow-xs transition-all hover:-translate-y-0.5 hover:bg-blue-50 hover:shadow-md hover:shadow-blue-500/10 cursor-pointer"
            >
              {isExpanded ? (
                <>
                  Show less
                  <ChevronUp size={14} />
                </>
              ) : (
                <>
                  Show all {displayedLanguages.length} languages
                  <ChevronDown size={14} />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
