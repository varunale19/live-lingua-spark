import React, { useState } from "react";
import { LANGUAGES } from "../../config/languages";

export const LanguagesSection = () => {
  const [activeTab, setActiveTab] = useState("All");

  const displayedLanguages = LANGUAGES.filter((l) => {
    if (activeTab === "All") return true;
    return l.region === activeTab;
  });

  return (
    <section id="languages" className="py-20 bg-slate-50/60 border-t border-slate-100">
      <div className="mx-auto max-w-[1260px] px-6">
        <div className="text-center max-w-2xl mx-auto">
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
                onClick={() => setActiveTab(tab)}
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
          {displayedLanguages.map((lang) => (
            <div
              key={lang.code}
              className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs hover:border-blue-300 hover:shadow-sm transition-all"
            >
              <span className="text-2xl shrink-0">{lang.flag}</span>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-slate-900 truncate">{lang.name}</h4>
                <p className="text-[11px] text-slate-500 truncate">{lang.nativeName}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
