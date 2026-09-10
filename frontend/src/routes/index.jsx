import { useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Play, Zap } from "lucide-react";

import heroPeople from "@/assets/hero-people.jpg";
import { Navbar } from "@/components/landing/Navbar";
import { SpeechCard } from "@/components/landing/SpeechCard";

import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { HowItWorksSection } from "@/components/landing/HowItWorksSection";
import { LanguagesSection } from "@/components/landing/LanguagesSection";
import { AboutSection } from "@/components/landing/AboutSection";
import { DemoPreviewModal } from "@/components/landing/DemoPreviewModal";
import { useAuth } from "../context/AuthContext";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LinguaLive AI — Real-Time AI Voice Translation" },
      {
        name: "description",
        content:
          "Speak in your language, hear in theirs. LinguaLive AI delivers instant, natural real-time voice and video translation for global conversations.",
      },
      { property: "og:title", content: "LinguaLive AI — Real-Time AI Voice Translation" },
      {
        property: "og:description",
        content:
          "Real conversations, no language limits. Instant, accurate and natural AI voice translation.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  const { user, openAuthModal } = useAuth();
  const navigate = useNavigate();

  const tiltFrameRef = useRef(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [isDemoOpen, setIsDemoOpen] = useState(false);

  const handleGetStarted = () => {
    if (user) {
      navigate({ to: "/dashboard" });
    } else {
      openAuthModal("register");
    }
  };

  const handleTiltMove = (e) => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const frame = tiltFrameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: py * -8, y: px * 10 });
  };

  const handleTiltLeave = () => setTilt({ x: 0, y: 0 });

  return (
    <div id="top" className="min-h-screen bg-background">
      <Navbar />

      <main>
        <section className="relative overflow-hidden bg-slate-50/40">
          {/* Animated mesh / blob backdrop */}
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              className="absolute inset-0 opacity-60"
              style={{
                backgroundImage:
                  "radial-gradient(38% 45% at 78% 8%, oklch(0.727 0.146 254.6 / 0.28), transparent 70%), radial-gradient(32% 38% at 8% 30%, oklch(0.596 0.164 148.3 / 0.10), transparent 70%), radial-gradient(30% 32% at 60% 85%, oklch(0.701 0.188 44.1 / 0.12), transparent 70%)",
              }}
            />
            <div className="absolute -top-24 right-[6%] h-[420px] w-[420px] rounded-full bg-blue-400/25 blur-[100px] animate-blob-drift" />
            <div
              className="absolute top-[38%] -left-24 h-[360px] w-[360px] rounded-full bg-violet-400/20 blur-[100px] animate-blob-drift"
              style={{ animationDelay: "-5s" }}
            />
            <div
              className="absolute bottom-[-10%] right-[22%] h-[280px] w-[280px] rounded-full bg-amber-300/15 blur-[90px] animate-blob-drift"
              style={{ animationDelay: "-10s" }}
            />
            <div className="absolute inset-x-0 top-0 h-[560px] bg-dot-grid opacity-40 [mask-image:radial-gradient(60%_60%_at_60%_10%,black,transparent_75%)]" />
          </div>

          <div className="relative mx-auto grid max-w-[1260px] items-center gap-10 px-6 pb-8 pt-12 lg:grid-cols-[43%_57%] lg:pt-16">
            <div className="animate-fade-up">
              <span className="inline-flex items-center gap-2 rounded-full border border-blue-200/70 bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-blue-700 shadow-sm shadow-blue-500/5 ring-1 ring-blue-100/60 backdrop-blur-md">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500 opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-blue-600" />
                </span>
                Real-time AI Voice Translation
              </span>

              <h1 className="mt-5 text-[2.75rem] font-extrabold leading-[1.05] tracking-tight sm:text-[3.25rem] lg:text-[3.75rem] text-slate-900">
                Real Conversations.
                <br />
                <span className="bg-gradient-to-r from-[#2563eb] via-[#3b82f6] to-violet-500 bg-clip-text text-transparent">
                  No Language Limits.
                </span>
              </h1>

              <p className="mt-5 max-w-md text-base sm:text-lg font-medium leading-relaxed text-slate-600">
                Speak in your language, hear in theirs.
                <br />
                Instantly. Accurately. Naturally.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  onClick={handleGetStarted}
                  className="group relative rounded-xl bg-[#2563eb] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition-all hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-500/40 active:translate-y-0 cursor-pointer"
                >
                  <span className="absolute inset-0 rounded-xl bg-gradient-to-r from-blue-500 to-violet-500 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                  <span className="relative">{user ? "Go to Dashboard" : "Get Started Free"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDemoOpen(true)}
                  className="inline-flex items-center gap-2.5 rounded-xl border border-blue-200 bg-white/80 px-6 py-3.5 text-sm font-semibold text-[#2563eb] shadow-sm backdrop-blur-md transition-all hover:-translate-y-0.5 hover:bg-blue-50/70 hover:shadow-md cursor-pointer"
                >
                  Watch Demo
                  <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[#2563eb] text-[#2563eb]">
                    <Play size={10} className="fill-current translate-x-[0.5px]" />
                  </span>
                </button>
              </div>
            </div>

            <div className="animate-fade-up relative" style={{ animationDelay: "0.15s" }}>
              <div className="relative mx-auto max-w-[620px]">
                {/* Depth glows behind the glass frame */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-tr from-blue-400/30 via-violet-400/20 to-transparent blur-2xl animate-glow-pulse"
                />

                <div
                  ref={tiltFrameRef}
                  onMouseMove={handleTiltMove}
                  onMouseLeave={handleTiltLeave}
                  className="animate-float-slow relative rounded-[2rem] border border-white/70 bg-white/50 p-2.5 shadow-2xl shadow-blue-900/10 backdrop-blur-xl transition-transform duration-300 ease-out will-change-transform"
                  style={{
                    transform: `perspective(1200px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
                  }}
                >
                  <img
                    src={heroPeople}
                    alt="Two professionals wearing wireless earbuds having a translated conversation"
                    width={1200}
                    height={1008}
                    className="w-full rounded-[1.6rem] object-cover [mask-image:linear-gradient(to_bottom,black_85%,transparent_100%)]"
                  />

                  <div
                    aria-hidden
                    className="pointer-events-none absolute left-[50%] top-[34%] flex h-24 -translate-x-1/2 -translate-y-1/2 items-center gap-[3px] opacity-30"
                  >
                    {Array.from({ length: 28 }).map((_, i) => {
                      const h = 20 + Math.abs(Math.sin(i * 1.3)) * 70 * (1 - Math.abs(i - 13.5) / 20);
                      return (
                        <span
                          key={i}
                          className="animate-wave w-[3px] rounded-full bg-primary/60"
                          style={{ height: `${h}%`, animationDelay: `${i * 0.06}s` }}
                        />
                      );
                    })}
                  </div>
                </div>

                <div
                  className="absolute left-[28%] top-[14%] sm:left-[30%] animate-float-soft"
                  style={{ animationDelay: "0.5s" }}
                >
                  <SpeechCard flag="🇺🇸" text="How are you?" tone="blue" />
                </div>

                <div
                  className="absolute left-[44%] top-[50%] sm:left-[46%] animate-float-soft"
                  style={{ animationDelay: "2.1s" }}
                >
                  <SpeechCard flag="🇩🇪" text="Wie geht es dir?" tone="purple" delay="1.5s" />
                </div>
              </div>
            </div>
          </div>
        </section>

        <FeaturesSection />
        <HowItWorksSection />
        <LanguagesSection />
        <AboutSection />
      </main>

      <DemoPreviewModal
        open={isDemoOpen}
        onClose={() => setIsDemoOpen(false)}
        onGetStarted={() => {
          setIsDemoOpen(false);
          handleGetStarted();
        }}
      />
    </div>
  );
}
