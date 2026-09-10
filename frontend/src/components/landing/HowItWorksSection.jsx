import React from "react";
import { Mic, Cpu, Volume2 } from "lucide-react";
import { useInView } from "../../hooks/useInView";

const steps = [
  {
    icon: Mic,
    title: "1. Speak Naturally",
    description: "Speak in Telugu, English, Hindi, or any combination of languages during the call.",
    chip: "bg-gradient-to-br from-blue-500 to-blue-600",
    hoverBorder: "hover:border-blue-300/80",
    hoverShadow: "hover:shadow-blue-500/15",
    numberTint: "text-blue-600/20",
  },
  {
    icon: Cpu,
    title: "2. Understood & Translated",
    description: "Your speech gets understood and instantly translated into each listener's preferred language.",
    chip: "bg-gradient-to-br from-violet-500 to-violet-600",
    hoverBorder: "hover:border-violet-300/80",
    hoverShadow: "hover:shadow-violet-500/15",
    numberTint: "text-violet-600/20",
  },
  {
    icon: Volume2,
    title: "3. Hear It Naturally",
    description: "Each listener hears a natural voice speaking their language, played automatically as you talk.",
    chip: "bg-gradient-to-br from-emerald-500 to-emerald-600",
    hoverBorder: "hover:border-emerald-300/80",
    hoverShadow: "hover:shadow-emerald-500/15",
    numberTint: "text-emerald-600/20",
  },
];

export const HowItWorksSection = () => {
  const [sectionRef, inView] = useInView();

  return (
    <section id="how-it-works" className="py-20 bg-white">
      <div ref={sectionRef} className="mx-auto max-w-[1260px] px-6">
        <div
          className={`text-center max-w-2xl mx-auto transition-all duration-700 ease-out ${
            inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
          }`}
        >
          <span className="text-xs font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-3 py-1 rounded-full border border-blue-100">
            Simple 3-Step Flow
          </span>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            How Real-Time Translation Works
          </h2>
          <p className="mt-3 text-sm sm:text-base font-medium text-slate-600">
            No complex setup. Just select what language you want to hear and speak naturally.
          </p>
        </div>

        <div className="relative mt-14">
          {/* Connecting flow line (desktop only) — sits behind the cards, visible only in the gutters */}
          <div
            aria-hidden
            className="hidden md:block absolute left-[16.5%] right-[16.5%] top-14 h-px bg-gradient-to-r from-blue-300 via-violet-300 to-emerald-300"
          />

          <div className="relative grid gap-8 md:grid-cols-3">
            {steps.map((step, i) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className={`group relative rounded-3xl border border-slate-200/80 bg-gradient-to-b from-slate-50/70 to-white p-8 shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:shadow-xl ${step.hoverBorder} ${step.hoverShadow} ${
                    inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                  }`}
                  style={{
                    transitionDelay: inView ? `${i * 150}ms` : "0ms",
                    transitionProperty: "opacity, transform, box-shadow, border-color",
                  }}
                >
                  <span className={`text-4xl font-extrabold ${step.numberTint} absolute top-6 right-6`}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl ${step.chip} text-white font-bold shadow-md mb-6 transition-transform duration-300 ease-out group-hover:scale-110 group-hover:-rotate-3`}
                  >
                    <Icon size={22} />
                  </div>
                  <h3 className="text-lg font-extrabold text-slate-900">{step.title}</h3>
                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">{step.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
