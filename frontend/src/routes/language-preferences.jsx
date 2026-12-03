import { useState, useEffect, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Volume2, Sparkles, Check, Mic, ArrowDown, Search, Globe, Filter } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { useRequireAuth } from "../hooks/useRequireAuth";
import { DashboardLayout } from "../components/dashboard/DashboardLayout";
import { NotificationBell } from "../components/dashboard/NotificationBell";
import { LANGUAGES, normalizeLanguage, filterLanguages } from "../config/languages";
import { API_BASE_URL } from "../config/api";

export const Route = createFileRoute("/language-preferences")({
  head: () => ({
    meta: [
      { title: "Language Preferences — LinguaLive AI" },
      { name: "description", content: "Choose the language you want to hear during conversations." },
    ],
  }),
  component: LanguagePreferencesPage,
});

function LanguagePreferencesPage() {
  const { user, updateUser } = useAuth();
  const { loading: authLoading } = useRequireAuth();
  const [selectedLanguage, setSelectedLanguage] = useState(user?.listeningLanguage || "Telugu");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRegion, setSelectedRegion] = useState("All"); // "All", "Indian", "International"
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (user?.listeningLanguage) {
      setSelectedLanguage(user.listeningLanguage);
    }
  }, [user]);

  const activeLangObj = useMemo(() => {
    return LANGUAGES.find((l) => l.name === selectedLanguage) || LANGUAGES[0];
  }, [selectedLanguage]);

  const filteredLanguages = useMemo(() => {
    return filterLanguages(LANGUAGES, searchQuery, selectedRegion);
  }, [searchQuery, selectedRegion]);

  const handleSelect = async (langObj) => {
    setSelectedLanguage(langObj.name);
    try {
      const response = await fetch(`${API_BASE_URL}/api/user/listening-language`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ listeningLanguage: langObj.name }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to save language preference.");
      updateUser({ listeningLanguage: langObj.name });
      setSaved(true);
      toast.success(`Listening language updated to ${langObj.name} (${langObj.nativeName})`);
      setTimeout(() => setSaved(false), 2500);
    } catch (error) {
      console.error("Update language error:", error);
      toast.error("Failed to update language preference");
    }
  };

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-400">
        Loading…
      </div>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-6 md:p-10 space-y-8 max-w-5xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-100">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3.5 py-1 text-xs font-bold text-blue-600 border border-blue-100 mb-2">
              <Volume2 size={13} />
              Output Audio Preference
            </span>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Language Preferences</h1>
            <p className="mt-1 text-sm text-slate-600">
              Choose the language you want to hear during conversations. The system automatically detects what others speak.
            </p>
          </div>

          <div className="flex items-center gap-3 self-end sm:self-auto">
            <NotificationBell />
          </div>
        </div>

        {/* Current Active Language Banner */}
        <div className="rounded-3xl border border-blue-100 bg-gradient-to-r from-blue-50/80 via-white to-indigo-50/80 p-6 shadow-sm">
          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
            Language I want to hear
          </label>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="text-4xl">{activeLangObj?.flag || "🇮🇳"}</span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-2xl font-extrabold text-slate-900">{activeLangObj?.name}</h2>
                  <span className="text-xs font-mono text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded-md font-bold">
                    {activeLangObj?.code?.toUpperCase()}
                  </span>
                  <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                    {activeLangObj?.region}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-600 mt-0.5">
                  {activeLangObj?.nativeName} — All incoming speech will be translated & spoken in this language
                </p>
              </div>
            </div>

            {saved && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3.5 py-1.5 text-xs font-bold text-emerald-800 animate-pulse shrink-0">
                <Check size={15} /> Saved Preference
              </span>
            )}
          </div>

          <p className="mt-4 text-xs text-slate-600 leading-relaxed border-t border-slate-200/60 pt-3">
            You can speak naturally in any language or mix multiple languages. LinguaLive automatically detects the spoken language and translates it independently for each participant into their selected listening language.
          </p>
        </div>

        {/* Real-Time Processing Concept Card */}
        <div className="rounded-3xl border border-slate-200 bg-white p-7 shadow-md relative overflow-hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-600">
              <Sparkles size={16} />
              <span>Real-Time Per-Receiver Speech Translation</span>
            </div>
            <span className="rounded-full bg-blue-50 px-3 py-0.5 text-[11px] font-bold text-blue-700 border border-blue-100">
              Zero source-language selection required
            </span>
          </div>

          <div className="mt-6 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex-1 w-full rounded-2xl border border-slate-200 bg-slate-50 p-5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 mb-2">
                <span className="flex items-center gap-1.5 text-slate-700">
                  <Mic size={14} className="text-blue-600" /> Speaker Speech
                </span>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-800 font-bold">
                  Auto-detected
                </span>
              </div>
              <p className="text-base font-bold text-slate-900 font-serif italic leading-snug">
                "Where are you going tomorrow for the meeting?"
              </p>
              <p className="mt-2 text-[11px] text-slate-500">(Speaker speaks English)</p>
            </div>

            <div className="flex flex-col items-center gap-1 text-blue-600 shrink-0">
              <span className="text-[11px] font-bold bg-blue-600 text-white px-3 py-1 rounded-full shadow-sm">
                AI Pipeline
              </span>
              <ArrowDown size={20} className="text-blue-500 animate-bounce mt-1" />
            </div>

            <div className="flex-1 w-full rounded-2xl border border-blue-200 bg-blue-50/70 p-5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 mb-2">
                <span className="flex items-center gap-1.5 text-blue-700">
                  <Volume2 size={14} /> Language I want to hear: {activeLangObj?.name}
                </span>
                <span className="text-lg">{activeLangObj?.flag}</span>
              </div>
              <p className="text-base font-bold text-slate-900 font-serif italic leading-snug">
                {activeLangObj?.code === "hi"
                  ? "आप कल बैठक के लिए कहाँ जा रहे हैं?"
                  : activeLangObj?.code === "te"
                  ? "మీరు రేపు మీటింగ్ కోసం ఎక్కడికి వెళ్తున్నారు?"
                  : activeLangObj?.code === "ta"
                  ? "நாளை கூட்டத்திற்கு எங்கு செல்கிறீர்கள்?"
                  : activeLangObj?.code === "es"
                  ? "¿A dónde vas mañana para la reunión?"
                  : activeLangObj?.code === "fr"
                  ? "Où allez-vous demain pour la réunion ?"
                  : activeLangObj?.code === "de"
                  ? "Wohin gehst du morgen zum Treffen?"
                  : `Delivered in ${activeLangObj?.name} audio voice`}
              </p>
              <p className="mt-2 text-[11px] text-blue-600 font-semibold">
                Delivered in {activeLangObj?.name} ({activeLangObj?.nativeName}) audio
              </p>
            </div>
          </div>
        </div>

        {/* Search & Language Selection Section */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">Supported Listening Languages</h3>
              <p className="text-xs text-slate-500">
                Click any language below to set as your default listening language ({filteredLanguages.length} available)
              </p>
            </div>

            {/* Region Filter Buttons */}
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl shrink-0">
              {["All", "Indian", "International"].map((region) => (
                <button
                  key={region}
                  type="button"
                  onClick={() => setSelectedRegion(region)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                    selectedRegion === region
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {region} {region === "All" ? `(${LANGUAGES.length})` : region === "Indian" ? "(12)" : "(32)"}
                </button>
              ))}
            </div>
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by English name, native script (తెలుగు, हिन्दी, தமிழ்...), or language code (te, hi, es)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-11 pr-4 text-sm font-medium text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 shadow-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-700 bg-slate-100 px-2 py-1 rounded-md cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          {/* Languages Grid */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-2">
            {filteredLanguages.map((lang) => {
              const isSelected = activeLangObj?.code === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleSelect(lang)}
                  className={`flex items-center justify-between rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                    isSelected
                      ? "border-blue-600 bg-blue-600 text-white shadow-md shadow-blue-500/20"
                      : "border-slate-200/80 bg-white text-slate-900 hover:border-blue-300 hover:shadow-sm"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-2xl shrink-0">{lang.flag}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-sm font-bold truncate">{lang.name}</h4>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.2 rounded uppercase ${
                            isSelected ? "bg-blue-700 text-blue-100" : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {lang.code}
                        </span>
                      </div>
                      <p className={`text-xs truncate ${isSelected ? "text-blue-100" : "text-slate-500"}`}>
                        {lang.nativeName}
                      </p>
                    </div>
                  </div>

                  {isSelected && <Check size={18} className="text-white shrink-0 ml-2" />}
                </button>
              );
            })}
          </div>

          {filteredLanguages.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-500">
              <Globe size={32} className="mx-auto text-slate-400 mb-2" />
              <p className="text-sm font-bold text-slate-700">No languages found</p>
              <p className="text-xs text-slate-500 mt-1">Try searching with another language name or code.</p>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="mt-3.5 inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 bg-blue-50 border border-blue-200 px-3.5 py-1.5 rounded-xl hover:bg-blue-100 transition-colors cursor-pointer"
                >
                  Clear search
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

