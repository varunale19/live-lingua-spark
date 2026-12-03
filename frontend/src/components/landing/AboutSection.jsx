import React from "react";
import {
  MapPin,
  ExternalLink,
  Sparkles,
  Compass,
  Linkedin,
  Github,
} from "lucide-react";
import aleVarunImg from "@/assets/ale-varun.jpg";

// Official LeetCode Vector Icon
const LeetCodeIcon = ({ className = "w-5 h-5" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M16.102 17.93l-2.697 2.607c-.466.467-1.111.662-1.823.662s-1.357-.195-1.824-.662l-4.332-4.363c-.467-.467-.702-1.15-.702-1.863s.235-1.357.702-1.824l4.319-4.38c.467-.467 1.125-.645 1.837-.645s1.357.195 1.823.662l2.697 2.606c.514.515 1.365.497 1.9-.038.535-.536.553-1.387.039-1.901l-2.609-2.636a5.216 5.216 0 0 0-3.85-1.488c-1.42 0-2.83.567-3.85 1.587L3.415 10.97C2.41 11.976 1.87 13.31 1.87 14.731c0 1.421.54 2.756 1.545 3.76l4.333 4.364c1.02 1.02 2.43 1.587 3.85 1.587 1.42 0 2.83-.567 3.85-1.587l2.609-2.636c.514-.514.496-1.365-.039-1.901-.535-.535-1.386-.553-1.9-.038h-.016z"
      fill="#FFA116"
    />
    <path
      d="M20.811 13.01H10.59a1.35 1.35 0 0 1-1.35-1.35 1.35 1.35 0 0 1 1.35-1.35h10.221c.745 0 1.35.605 1.35 1.35 0 .745-.605 1.35-1.35 1.35z"
      fill="#4A5568"
    />
  </svg>
);

// Subtle Dotted World Map Background Component
const DottedWorldMap = () => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden opacity-25 select-none"
    >
      <svg
        viewBox="0 0 1000 480"
        fill="none"
        className="h-full w-full object-cover text-blue-500/40"
      >
        <defs>
          <radialGradient id="hyderabad-glow-map" cx="68%" cy="44%" r="8%">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Global Dotted Continent Clusters */}
        <g fill="currentColor">
          {/* North America */}
          <circle cx="160" cy="120" r="2.5" />
          <circle cx="180" cy="110" r="2.5" />
          <circle cx="200" cy="115" r="2.5" />
          <circle cx="220" cy="125" r="2.5" />
          <circle cx="150" cy="140" r="2.5" />
          <circle cx="170" cy="135" r="2.5" />
          <circle cx="190" cy="140" r="2.5" />
          <circle cx="210" cy="145" r="2.5" />
          <circle cx="230" cy="140" r="2.5" />
          <circle cx="250" cy="135" r="2.5" />
          <circle cx="170" cy="160" r="2.5" />
          <circle cx="190" cy="165" r="2.5" />
          <circle cx="210" cy="170" r="2.5" />
          <circle cx="230" cy="165" r="2.5" />
          <circle cx="250" cy="160" r="2.5" />
          <circle cx="180" cy="185" r="2.5" />
          <circle cx="200" cy="190" r="2.5" />
          <circle cx="220" cy="190" r="2.5" />
          <circle cx="240" cy="185" r="2.5" />
          <circle cx="190" cy="215" r="2.5" />
          <circle cx="210" cy="220" r="2.5" />
          <circle cx="225" cy="240" r="2.5" />

          {/* South America */}
          <circle cx="270" cy="270" r="2.5" />
          <circle cx="290" cy="285" r="2.5" />
          <circle cx="310" cy="290" r="2.5" />
          <circle cx="280" cy="310" r="2.5" />
          <circle cx="300" cy="320" r="2.5" />
          <circle cx="320" cy="325" r="2.5" />
          <circle cx="290" cy="345" r="2.5" />
          <circle cx="310" cy="355" r="2.5" />
          <circle cx="300" cy="380" r="2.5" />
          <circle cx="305" cy="410" r="2.5" />

          {/* Europe */}
          <circle cx="480" cy="110" r="2.5" />
          <circle cx="500" cy="105" r="2.5" />
          <circle cx="520" cy="100" r="2.5" />
          <circle cx="470" cy="130" r="2.5" />
          <circle cx="490" cy="125" r="2.5" />
          <circle cx="510" cy="125" r="2.5" />
          <circle cx="530" cy="120" r="2.5" />
          <circle cx="550" cy="115" r="2.5" />
          <circle cx="480" cy="150" r="2.5" />
          <circle cx="500" cy="145" r="2.5" />
          <circle cx="520" cy="145" r="2.5" />
          <circle cx="540" cy="140" r="2.5" />
          <circle cx="490" cy="170" r="2.5" />
          <circle cx="510" cy="165" r="2.5" />
          <circle cx="530" cy="165" r="2.5" />

          {/* Africa */}
          <circle cx="490" cy="205" r="2.5" />
          <circle cx="510" cy="200" r="2.5" />
          <circle cx="530" cy="205" r="2.5" />
          <circle cx="550" cy="210" r="2.5" />
          <circle cx="480" cy="230" r="2.5" />
          <circle cx="500" cy="230" r="2.5" />
          <circle cx="520" cy="235" r="2.5" />
          <circle cx="540" cy="240" r="2.5" />
          <circle cx="560" cy="245" r="2.5" />
          <circle cx="510" cy="265" r="2.5" />
          <circle cx="530" cy="270" r="2.5" />
          <circle cx="550" cy="275" r="2.5" />
          <circle cx="520" cy="300" r="2.5" />
          <circle cx="540" cy="305" r="2.5" />
          <circle cx="530" cy="335" r="2.5" />
          <circle cx="540" cy="360" r="2.5" />

          {/* Asia & Middle East */}
          <circle cx="580" cy="120" r="2.5" />
          <circle cx="600" cy="115" r="2.5" />
          <circle cx="630" cy="110" r="2.5" />
          <circle cx="660" cy="110" r="2.5" />
          <circle cx="700" cy="115" r="2.5" />
          <circle cx="740" cy="120" r="2.5" />
          <circle cx="780" cy="130" r="2.5" />
          <circle cx="580" cy="145" r="2.5" />
          <circle cx="610" cy="140" r="2.5" />
          <circle cx="640" cy="135" r="2.5" />
          <circle cx="670" cy="140" r="2.5" />
          <circle cx="710" cy="145" r="2.5" />
          <circle cx="750" cy="150" r="2.5" />
          <circle cx="790" cy="160" r="2.5" />
          <circle cx="820" cy="165" r="2.5" />
          <circle cx="590" cy="175" r="2.5" />
          <circle cx="620" cy="170" r="2.5" />
          <circle cx="650" cy="170" r="2.5" />
          <circle cx="690" cy="170" r="2.5" />
          <circle cx="730" cy="180" r="2.5" />
          <circle cx="770" cy="190" r="2.5" />
          <circle cx="800" cy="195" r="2.5" />
          <circle cx="600" cy="205" r="2.5" />
          <circle cx="630" cy="205" r="2.5" />

          {/* India Focus */}
          <circle cx="670" cy="195" r="2.5" />
          <circle cx="660" cy="215" r="2.5" />
          <circle cx="680" cy="215" r="2.5" />
          <circle cx="670" cy="235" r="3" fill="#2563eb" />
          <circle cx="675" cy="255" r="2.5" />

          {/* South East Asia & Australia */}
          <circle cx="720" cy="225" r="2.5" />
          <circle cx="750" cy="235" r="2.5" />
          <circle cx="740" cy="265" r="2.5" />
          <circle cx="770" cy="275" r="2.5" />
          <circle cx="800" cy="305" r="2.5" />
          <circle cx="780" cy="335" r="2.5" />
          <circle cx="810" cy="335" r="2.5" />
          <circle cx="840" cy="340" r="2.5" />
          <circle cx="790" cy="365" r="2.5" />
          <circle cx="820" cy="370" r="2.5" />
          <circle cx="850" cy="375" r="2.5" />
          <circle cx="810" cy="395" r="2.5" />
          <circle cx="835" cy="400" r="2.5" />
        </g>

        {/* Pulse Beacon on Hyderabad, Telangana */}
        <circle cx="670" cy="235" r="22" fill="url(#hyderabad-glow-map)" className="animate-pulse" />
        <circle cx="670" cy="235" r="4.5" fill="#2563eb" />
        <circle cx="670" cy="235" r="8" stroke="#3b82f6" strokeWidth="1.5" strokeOpacity="0.7" className="animate-ping" />
      </svg>
    </div>
  );
};

export const AboutSection = () => {
  return (
    <section
      id="about"
      className="relative overflow-hidden py-20 bg-gradient-to-b from-white via-blue-50/20 to-slate-50/50 border-t border-slate-100"
    >
      {/* Subtle Dotted World Map */}
      <DottedWorldMap />

      {/* Decorative Abstract Blue Glows & Shapes around edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 left-[8%] h-[360px] w-[360px] rounded-full bg-blue-400/12 blur-[100px] animate-blob-drift"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-6 right-[6%] h-[400px] w-[400px] rounded-full bg-indigo-300/15 blur-[110px] animate-blob-drift"
        style={{ animationDelay: "-6s" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 -left-20 h-56 w-56 rounded-full bg-sky-300/10 blur-[80px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-dot-grid opacity-25 [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,black,transparent_80%)]"
      />

      <div className="relative mx-auto max-w-[1260px] px-6">
        
        {/* Three-Column Portfolio Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          
          {/* ========================================================= */}
          {/* 1. LEFT COLUMN – Profile Photo                            */}
          {/* ========================================================= */}
          <div className="lg:col-span-4 flex flex-col">
            <div className="relative rounded-3xl border border-blue-200/70 bg-white/80 p-6 shadow-xl shadow-blue-500/5 backdrop-blur-xl flex flex-col justify-between h-full transition-all duration-300 hover:border-blue-300 hover:shadow-2xl hover:shadow-blue-500/10">
              
              {/* Decorative Handwritten-Style "Let's Connect!" Sticker */}
              <div className="absolute -top-3.5 -right-2.5 sm:-top-4 sm:-right-3 rotate-6 z-20 select-none">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 py-1.5 text-xs font-serif italic font-bold tracking-wide text-white shadow-lg shadow-blue-500/25 border-2 border-white">
                  <Sparkles size={11} className="text-yellow-300 fill-yellow-300" />
                  Let's Connect!
                </span>
              </div>

              {/* Profile Photo Card */}
              <div>
                <div className="relative overflow-hidden rounded-2xl border-2 border-blue-100 bg-slate-50 shadow-md">
                  <img
                    src={aleVarunImg}
                    alt="Ale Varun - Creator of LinguaLive AI"
                    className="w-full aspect-[4/5] object-cover object-top transition-transform duration-500 ease-out hover:scale-[1.02]"
                  />
                </div>

                {/* Name & Title */}
                <div className="mt-5 text-center">
                  <h3 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center justify-center gap-2">
                    Ale Varun
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white text-[10px] font-bold" title="Verified Creator">
                      ✓
                    </span>
                  </h3>
                  
                  <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-600 px-1">
                    Computer Science Engineering Student | Full-Stack Developer | Problem Solver | AI Enthusiast
                  </p>
                </div>
              </div>

              {/* Location at the Bottom */}
              <div className="mt-6 pt-4 border-t border-slate-100/80 flex justify-center">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50/80 px-4 py-1.5 text-xs font-medium text-blue-700 shadow-2xs">
                  <MapPin size={13} className="text-blue-600 shrink-0" />
                  <span>Hyderabad, Telangana, India</span>
                </div>
              </div>

            </div>
          </div>

          {/* ========================================================= */}
          {/* 2. CENTER COLUMN – About the Creator                      */}
          {/* ========================================================= */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="rounded-3xl border border-blue-200/70 bg-white/80 p-6 sm:p-7 shadow-xl shadow-blue-500/5 backdrop-blur-xl flex flex-col justify-between h-full transition-all duration-300 hover:border-blue-300">
              
              <div>
                {/* Section Header */}
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-blue-50/80 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-700">
                    <Sparkles size={11} className="text-blue-600" />
                    Portfolio Profile
                  </span>
                  
                  <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                    About the Creator
                  </h2>
                  
                  <div className="mt-1 text-sm font-bold bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                    Ale Varun
                  </div>
                </div>

                {/* Introduction Text */}
                <div className="mt-5 space-y-3.5 text-xs sm:text-sm text-slate-600 leading-relaxed font-normal">
                  <p>
                    I'm <strong className="text-slate-900 font-semibold">Ale Varun</strong>, a Computer Science and Engineering student at{" "}
                    <strong className="text-slate-900 font-semibold">Gokaraju Rangaraju Institute of Engineering and Technology (GRIET)</strong>, Hyderabad, pursuing my B.Tech (2024–2028).
                  </p>
                  
                  <p>
                    I'm passionate about software development, problem-solving, artificial intelligence, and building practical solutions that address real-world challenges.
                  </p>
                  
                  <p>
                    I enjoy exploring new technologies, understanding how systems work, and turning ideas into functional applications. My primary programming language is{" "}
                    <span className="font-semibold text-blue-700 bg-blue-50/80 px-1.5 py-0.5 rounded border border-blue-100">Java</span>, and I actively strengthen my Data Structures and Algorithms knowledge through consistent coding practice.
                  </p>
                </div>

                {/* Highlighted Information Card */}
                <div className="mt-6 rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/90 via-white to-blue-50/40 p-4 shadow-sm backdrop-blur-md">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-blue-700">
                    <Compass size={14} className="text-blue-600" />
                    Currently Exploring:
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-slate-800 leading-relaxed">
                    Full-Stack Development, Artificial Intelligence, and Data Structures & Algorithms.
                  </p>
                </div>
              </div>

              {/* Bottom Tagline: Handwritten-style */}
              <div className="mt-8 pt-5 border-t border-slate-100 flex items-center justify-center">
                <div className="text-center">
                  <span className="font-serif italic text-xl sm:text-2xl font-bold tracking-wide bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 bg-clip-text text-transparent">
                    "Dream • Build • Innovate"
                  </span>
                </div>
              </div>

            </div>
          </div>

          {/* ========================================================= */}
          {/* 3. RIGHT COLUMN – Connect With Me                         */}
          {/* ========================================================= */}
          <div className="lg:col-span-3 flex flex-col">
            <div className="rounded-3xl border border-blue-200/70 bg-white/80 p-6 shadow-xl shadow-blue-500/5 backdrop-blur-xl flex flex-col justify-between h-full transition-all duration-300 hover:border-blue-300">
              
              <div>
                {/* Heading */}
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 tracking-tight">
                    Connect With Me
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 font-medium">
                    Find my profiles and projects across platforms.
                  </p>
                </div>

                {/* ONLY LinkedIn, GitHub, LeetCode */}
                <div className="mt-6 space-y-3.5">
                  
                  {/* LinkedIn */}
                  <a
                    href="https://www.linkedin.com/in/varun-ale/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md hover:shadow-blue-500/10 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0A66C2] text-white shadow-xs group-hover:scale-105 transition-transform">
                        <Linkedin size={20} />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                          LinkedIn
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          in/varun-ale
                        </div>
                      </div>
                    </div>
                    <ExternalLink size={14} className="text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" />
                  </a>

                  {/* GitHub */}
                  <a
                    href="https://github.com/varunale19/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-800 hover:shadow-md hover:shadow-slate-500/10 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs group-hover:scale-105 transition-transform">
                        <Github size={20} />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900 group-hover:text-slate-950 transition-colors">
                          GitHub
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          @varunale19
                        </div>
                      </div>
                    </div>
                    <ExternalLink size={14} className="text-slate-400 group-hover:text-slate-900 group-hover:translate-x-0.5 transition-all" />
                  </a>

                  {/* LeetCode */}
                  <a
                    href="https://leetcode.com/u/ALE_VARUN/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md hover:shadow-amber-500/10 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 border border-amber-200/60 shadow-xs group-hover:scale-105 transition-transform">
                        <LeetCodeIcon className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900 group-hover:text-amber-700 transition-colors">
                          LeetCode
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          @ALE_VARUN
                        </div>
                      </div>
                    </div>
                    <ExternalLink size={14} className="text-slate-400 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all" />
                  </a>

                </div>
              </div>

              {/* Status indicator at the bottom of Right Column */}
              <div className="mt-6 pt-4 border-t border-slate-100/80">
                <div className="flex items-center justify-center gap-2 text-[11px] font-semibold text-slate-500">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Available for collaborations</span>
                </div>
              </div>

            </div>
          </div>

        </div>

        {/* Footer Attribution */}
        <div className="mt-14 pt-6 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-medium text-slate-500">
          <div>
            © 2026 LinguaLive AI. All rights reserved. Designed & Built by <strong className="text-slate-800 font-semibold">Ale Varun</strong>.
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span>GRIET, Hyderabad</span>
            <span>•</span>
            <a href="#top" className="hover:text-blue-600 transition-colors font-semibold">
              Back to Top ↑
            </a>
          </div>
        </div>

      </div>
    </section>
  );
};