import React, { useState, useEffect, useRef } from "react";
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  PhoneOff,
  Volume2,
  Sparkles,
  Users,
  MessageSquare,
  Globe,
  Radio,
  Play,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  Settings as SettingsIcon,
  MonitorUp,
  Captions,
  Hand,
  MoreHorizontal,
  PlayCircle,
  Loader2,
  Link2,
  ChevronRight,
  ChevronLeft,
  X,
  Wifi,
  Shield,
  Activity,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
} from "lucide-react";
import { io } from "socket.io-client";
import { useAuth, getAuthToken } from "../context/AuthContext";
import { useRequireAuth } from "../hooks/useRequireAuth";
import { toast } from "sonner";
import { LANGUAGES, normalizeLanguage } from "../config/languages";
import { SOCKET_URL } from "../config/api";
import { authFetch } from "../lib/apiClient";
import {
  getPlaybackAudioContext,
  isPlaybackAudioUnlocked,
  playTranslatedAudio,
  unlockAudioOnUserGesture,
} from "../lib/audioUnlock";

export const Route = createFileRoute("/room")({
  head: () => ({
    meta: [
      { title: "Live Meeting — LinguaLive AI" },
      { name: "description", content: "Real-time multilingual WebRTC video meeting with AI voice translation." },
    ],
  }),
  component: LiveMeetingRoom,
});

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
    { urls: "stun:stun4.l.google.com:19302" },
  ],
  iceCandidatePoolSize: 4,
};

// --- Audio helpers: convert recorded webm/opus chunks to 16kHz mono WAV PCM ---
// Gemini STT officially supports wav/mp3/aac/ogg/flac — NOT webm. Deepgram
// accepts wav too. Sending WAV guarantees both providers receive valid audio.

function encodeWavBlob(pcmFloat32, sampleRate) {
  const numSamples = pcmFloat32.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);          // PCM chunk size
  view.setUint16(20, 1, true);           // PCM format
  view.setUint16(22, 1, true);           // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate (16-bit mono)
  view.setUint16(32, 2, true);           // block align
  view.setUint16(34, 16, true);          // bits per sample
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, pcmFloat32[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

async function blobToWav16kMono(blob) {
  const arrayBuffer = await blob.arrayBuffer();
  const decodeCtx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const decoded = await decodeCtx.decodeAudioData(arrayBuffer);
    const targetRate = 16000;
    const frames = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, frames, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    const pcm = rendered.getChannelData(0);

    // Energy gate: skip near-silent chunks so Gemini never hallucinates a
    // transcript from silence/background noise.
    let sumSq = 0;
    for (let i = 0; i < pcm.length; i++) sumSq += pcm[i] * pcm[i];
    const rms = Math.sqrt(sumSq / pcm.length);
    if (rms < 0.008) {
      console.log(`[Mic] 🔇 Chunk below energy threshold (RMS=${rms.toFixed(4)}) — skipping STT`);
      return null;
    }

    return encodeWavBlob(pcm, targetRate);
  } finally {
    try { await decodeCtx.close(); } catch (_) {}
  }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result?.split(",")?.[1] || "");
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Pipeline status -> visual tone (color / icon / animation)
const STATUS_TONE = {
  LISTENING: { dot: "bg-blue-400", text: "text-blue-300", icon: Mic, spin: false },
  MIC_REQUESTING: { dot: "bg-amber-400", text: "text-amber-300", icon: Mic, spin: false },
  MIC_ACTIVE: { dot: "bg-emerald-400", text: "text-emerald-300", icon: Mic, spin: false },
  CONNECTING: { dot: "bg-cyan-400", text: "text-cyan-300", icon: Loader2, spin: true },
  SPEECH_DETECTED: { dot: "bg-emerald-400", text: "text-emerald-300", icon: Radio, spin: false },
  TRANSCRIBING: { dot: "bg-teal-400", text: "text-teal-300", icon: Loader2, spin: true },
  TRANSLATING: { dot: "bg-violet-400", text: "text-violet-300", icon: Loader2, spin: true },
  SYNTHESIZING: { dot: "bg-purple-400", text: "text-purple-300", icon: Loader2, spin: true },
  COMPLETED: { dot: "bg-emerald-400", text: "text-emerald-300", icon: Volume2, spin: false },
  PLAYING: { dot: "bg-blue-400", text: "text-blue-300", icon: Volume2, spin: false },
  PROCESSING: { dot: "bg-amber-400", text: "text-amber-300", icon: Loader2, spin: true },
  MUTED: { dot: "bg-slate-500", text: "text-slate-400", icon: MicOff, spin: false },
  ERROR: { dot: "bg-red-400", text: "text-red-300", icon: MicOff, spin: false },
};

function StatusIndicator({ aiStatus }) {
  const tone = STATUS_TONE[aiStatus.status] || STATUS_TONE.LISTENING;
  const Icon = tone.icon;
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className="relative flex h-2 w-2 shrink-0">
        <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${tone.dot} opacity-60`} />
        <span className={`relative inline-flex h-2 w-2 rounded-full ${tone.dot}`} />
      </span>
      <Icon size={13} className={`shrink-0 ${tone.text} ${tone.spin ? "animate-spin" : ""}`} />
      <span className="text-[11px] font-semibold text-slate-300 truncate">{aiStatus.message}</span>
    </div>
  );
}

// Participant Video Card Component (Used for remote participants)
function RemoteVideoTile({
  participant,
  stream,
  isSpeaking,
  duckRemoteAudio,
  isHandRaised,
}) {
  const videoRef = useRef(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  // Default raw audio to muted to prevent acoustic feedback loop and allow clean AI translated voice playback
  const [playRawAudio, setPlayRawAudio] = useState(false);

  useEffect(() => {
    if (videoRef.current) {
      // If user enabled raw audio, allow it (or duck if AI is speaking); otherwise mute raw audio so only translated voice is heard
      videoRef.current.muted = !playRawAudio;
      videoRef.current.volume = playRawAudio && !duckRemoteAudio ? 0.8 : 0;
    }
  }, [duckRemoteAudio, playRawAudio, stream]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (videoEl) {
      if (stream) {
        if (videoEl.srcObject !== stream) {
          videoEl.srcObject = stream;
        }
        videoEl.muted = !playRawAudio;
        videoEl.volume = playRawAudio && !duckRemoteAudio ? 0.8 : 0;
        videoEl.play().catch((e) => console.warn("[WebRTC] Remote video play error:", e));
      } else {
        videoEl.srcObject = null;
      }
    }

    if (!stream) {
      setAudioMuted(false);
      setVideoMuted(true);
      return;
    }

    const syncTracks = () => {
      const aTrack = stream.getAudioTracks()[0];
      const vTrack = stream.getVideoTracks()[0];
      setAudioMuted(Boolean(aTrack?.muted));
      // Keep video visible unless video track is absent or ended; handle muted state dynamically
      setVideoMuted(!vTrack || vTrack.readyState === "ended" || vTrack.muted);
      if (videoEl && vTrack && videoEl.paused) {
        videoEl.play().catch(() => {});
      }
    };

    const audioTrack = stream.getAudioTracks()[0];
    const videoTrack = stream.getVideoTracks()[0];

    const onLoadedFrames = () => {
      const vTrack = stream.getVideoTracks()[0];
      if (vTrack && vTrack.readyState === "live" && vTrack.enabled) {
        console.log(`[WebRTC] Rendering video frames for ${participant.name || participant.userName} (${videoEl?.videoWidth}x${videoEl?.videoHeight})`);
        setVideoMuted(false);
      }
    };

    syncTracks();

    audioTrack?.addEventListener("mute", syncTracks);
    audioTrack?.addEventListener("unmute", syncTracks);
    videoTrack?.addEventListener("mute", syncTracks);
    videoTrack?.addEventListener("unmute", syncTracks);
    videoTrack?.addEventListener("ended", syncTracks);
    stream.addEventListener("addtrack", syncTracks);
    stream.addEventListener("removetrack", syncTracks);
    videoEl?.addEventListener("loadeddata", onLoadedFrames);
    videoEl?.addEventListener("playing", onLoadedFrames);

    return () => {
      audioTrack?.removeEventListener("mute", syncTracks);
      audioTrack?.removeEventListener("unmute", syncTracks);
      videoTrack?.removeEventListener("mute", syncTracks);
      videoTrack?.removeEventListener("unmute", syncTracks);
      videoTrack?.removeEventListener("ended", syncTracks);
      stream.removeEventListener("addtrack", syncTracks);
      stream.removeEventListener("removetrack", syncTracks);
      videoEl?.removeEventListener("loadeddata", onLoadedFrames);
      videoEl?.removeEventListener("playing", onLoadedFrames);
    };
  }, [stream, playRawAudio, participant.name, participant.userName]);

  const pName = participant.name || participant.userName || "Participant";
  const hasVideoTrack = Boolean(stream && stream.getVideoTracks().some((t) => t.readyState === "live"));
  const showPlaceholder = !hasVideoTrack || videoMuted;

  return (
    <div
      className={`group relative rounded-2xl sm:rounded-3xl bg-slate-900 border overflow-hidden flex items-center justify-center w-full h-full min-h-0 min-w-0 shadow-2xl transition-all duration-300 ${
        isSpeaking
          ? "border-emerald-400/90 ring-2 ring-emerald-400/70 shadow-[0_0_25px_rgba(52,211,153,0.3)] animate-speaking-ring"
          : "border-white/10 hover:border-white/20"
      }`}
    >
      {/* Video element */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className={`h-full w-full object-cover transition-opacity duration-300 ${
          showPlaceholder ? "opacity-0" : "opacity-100"
        }`}
      />

      {/* Avatar Placeholder when video is off */}
      {showPlaceholder && (
        <div className="absolute inset-0 flex flex-col items-center justify-center space-y-3 bg-gradient-to-br from-slate-900 via-[#0d1424] to-slate-950">
          <div className="flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-full bg-gradient-to-br from-purple-600/30 to-indigo-600/30 text-3xl sm:text-4xl font-extrabold text-purple-300 border-2 border-purple-500/40 shadow-xl shadow-purple-950/40">
            {pName.charAt(0).toUpperCase()}
          </div>
          <span className="text-sm font-bold text-slate-200 tracking-tight">{pName}</span>
        </div>
      )}

      {/* Top right badges: Connection Quality / HD */}
      <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5 z-10">
        <span className="flex items-center gap-1 rounded-full bg-slate-950/70 backdrop-blur-md px-2 py-0.5 text-[10px] font-bold text-emerald-400 border border-emerald-500/30 shadow-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
          HD
        </span>
      </div>

      {/* Hand raised indicator if active */}
      {isHandRaised && (
        <div className="absolute top-3.5 left-3.5 z-10 animate-bounce">
          <span className="flex items-center gap-1 rounded-full bg-amber-500/90 text-white px-2.5 py-1 text-xs font-bold shadow-lg shadow-amber-500/30 border border-white/20">
            ✋ Hand Raised
          </span>
        </div>
      )}

      {/* Bottom gradient scrim */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/95 via-slate-950/50 to-transparent"
      />

      {/* Bottom participant info overlay */}
      <div className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-4 flex items-center justify-between text-xs text-white z-10">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-extrabold text-sm text-slate-100 truncate drop-shadow-md">
            {pName}
          </span>
          {participant.isHost && (
            <span className="rounded-md bg-blue-500/20 text-blue-300 border border-blue-500/40 px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider shrink-0">
              Host
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Listening language badge */}
          <span className="rounded-full bg-white/10 backdrop-blur-md text-purple-200 px-2.5 py-1 text-[10px] font-bold border border-white/15 shadow-sm">
            🎧 {participant.listeningLanguage || "Telugu"}
          </span>

          {/* Audio status */}
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/70 backdrop-blur-md border border-white/10">
            {audioMuted ? (
              <MicOff size={13} className="text-red-400" />
            ) : (
              <span className="flex h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_6px_2px_rgba(16,185,129,0.55)]" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Local Video Card Component
function LocalVideoTile({
  localVideoRef,
  user,
  isVideoOn,
  isMicOn,
  listeningLanguage,
  isSpeaking,
  isHandRaised,
  isHost,
  micVolume = 0,
}) {
  const pName = user?.name || "You";

  useEffect(() => {
    if (localVideoRef?.current) {
      localVideoRef.current.muted = true;
      localVideoRef.current.defaultMuted = true;
      localVideoRef.current.volume = 0;
    }
  }, [localVideoRef]);

  return (
    <div
      className={`group relative rounded-2xl sm:rounded-3xl bg-slate-900 border overflow-hidden flex items-center justify-center w-full h-full min-h-0 min-w-0 shadow-2xl transition-all duration-300 ${
        isSpeaking
          ? "border-emerald-400/90 ring-2 ring-emerald-400/70 shadow-[0_0_25px_rgba(52,211,153,0.3)] animate-speaking-ring"
          : "border-white/10 hover:border-white/20"
      }`}
    >
      {/* Video element (Strictly muted in DOM to prevent microphone loopback) */}
      <video
        ref={(el) => {
          if (el) {
            el.muted = true;
            el.defaultMuted = true;
            el.volume = 0;
          }
          if (localVideoRef) {
            localVideoRef.current = el;
          }
        }}
        autoPlay
        playsInline
        muted
        className={`h-full w-full object-cover transition-opacity duration-300 ${
          isVideoOn ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Avatar Placeholder when camera is off */}
      {!isVideoOn && (
        <div className="absolute inset-0 flex flex-col items-center justify-center space-y-3 bg-gradient-to-br from-slate-900 via-[#0d1424] to-slate-950">
          <div className="flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-full bg-gradient-to-br from-blue-600/30 to-indigo-600/30 text-3xl sm:text-4xl font-extrabold text-blue-300 border-2 border-blue-500/40 shadow-xl shadow-blue-950/40">
            {pName.charAt(0).toUpperCase()}
          </div>
          <span className="text-sm font-bold text-slate-200 tracking-tight">{pName} (You)</span>
          <span className="text-[11px] font-semibold text-slate-400 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">
            Camera Off
          </span>
        </div>
      )}

      {/* Top right badges: HD Indicator */}
      <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5 z-10">
        <span className="flex items-center gap-1 rounded-full bg-slate-950/70 backdrop-blur-md px-2 py-0.5 text-[10px] font-bold text-blue-400 border border-blue-500/30 shadow-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-pulse" />
          Local HD
        </span>
      </div>

      {/* Hand raised indicator if active */}
      {isHandRaised && (
        <div className="absolute top-3.5 left-3.5 z-10 animate-bounce">
          <span className="flex items-center gap-1 rounded-full bg-amber-500/90 text-white px-2.5 py-1 text-xs font-bold shadow-lg shadow-amber-500/30 border border-white/20">
            ✋ Hand Raised
          </span>
        </div>
      )}

      {/* Bottom gradient scrim */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/95 via-slate-950/50 to-transparent"
      />

      {/* Bottom participant info overlay */}
      <div className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-4 flex items-center justify-between text-xs text-white z-10">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-extrabold text-sm text-slate-100 truncate drop-shadow-md">
            {pName} <span className="text-slate-400 font-semibold">(You)</span>
          </span>
          {isHost && (
            <span className="rounded-md bg-blue-500/20 text-blue-300 border border-blue-500/40 px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider shrink-0">
              Host
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Listening language badge */}
          <span className="rounded-full bg-white/10 backdrop-blur-md text-blue-200 px-2.5 py-1 text-[10px] font-bold border border-white/15 shadow-sm">
            🎧 {listeningLanguage}
          </span>

          {/* Audio status & live volume indicator */}
          <div className="flex items-center gap-1.5 h-7 px-2 rounded-full bg-slate-950/70 backdrop-blur-md border border-white/10">
            {isMicOn ? (
              <>
                <span className={`flex h-2 w-2 rounded-full ${isSpeaking ? "bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.8)] animate-pulse" : "bg-emerald-500"}`} />
                {micVolume > 4 && (
                  <div className="w-8 h-1.5 rounded-full bg-slate-700/80 overflow-hidden flex items-center">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-75"
                      style={{ width: `${Math.min(100, micVolume * 2.2)}%` }}
                    />
                  </div>
                )}
              </>
            ) : (
              <MicOff size={13} className="text-red-400" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Adaptive Participant Grid Configuration Calculator
function getParticipantGridClass(count) {
  if (count === 1) {
    // 1 participant: single large centered video
    return "grid grid-cols-1 w-full max-w-5xl h-full max-h-[82vh]";
  }
  if (count === 2) {
    // 2 participants: two large equal videos side by side on desktop, stacked on mobile
    return "grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 w-full max-w-7xl h-full max-h-[84vh] items-center justify-center";
  }
  if (count === 3) {
    // 3 participants: 3 columns on wide screens, 2 cols on tablet/mobile
    return "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 w-full max-w-7xl h-full max-h-[84vh] items-center justify-center";
  }
  if (count === 4) {
    // 4 participants: 2x2 grid
    return "grid grid-cols-2 grid-rows-2 gap-3 sm:gap-4 w-full max-w-6xl h-full max-h-[86vh] items-center justify-center";
  }
  if (count <= 6) {
    // 5-6 participants: 3 columns x 2 rows
    return "grid grid-cols-2 md:grid-cols-3 gap-3 w-full max-w-7xl h-full max-h-[86vh] items-center justify-center";
  }
  if (count <= 9) {
    // 7-9 participants: 3x3 grid
    return "grid grid-cols-2 md:grid-cols-3 gap-2 sm:gap-3 w-full max-w-7xl h-full max-h-[88vh] items-center justify-center";
  }
  // 10+ participants: 4-column adaptive grid with smooth controlled scrolling
  return "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3 w-full h-full max-h-[90vh] overflow-y-auto pr-1";
}

function LiveMeetingRoom() {
  const { user } = useAuth();
  const { loading: authLoading } = useRequireAuth();
  const navigate = useNavigate();

  const search = useSearch({ strict: false });
  const roomId = search?.id || "276-243-823";

  const [listeningLanguage, setListeningLanguage] = useState(user?.listeningLanguage || "Telugu");
  const [isMicOn, setIsMicOn] = useState(true);
  const [isVideoOn, setIsVideoOn] = useState(true);

  const [socket, setSocket] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [roomInfo, setRoomInfo] = useState(null);
  const [role, setRole] = useState("PARTICIPANT"); // "HOST" or "PARTICIPANT"
  const [roomAccessState, setRoomAccessState] = useState("checking"); // "checking" | "needs_password" | "blocked" | "ready"
  const [roomAccessMessage, setRoomAccessMessage] = useState("");
  const [gatePassword, setGatePassword] = useState("");
  const [showGatePassword, setShowGatePassword] = useState(false);
  const [gateError, setGateError] = useState("");
  const [isVerifyingGate, setIsVerifyingGate] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [isMediaReady, setIsMediaReady] = useState(false);
  const currentSocketIdRef = useRef(null);
  const peerConnectionsRef = useRef(new Map());
  const remoteStreamsRef = useRef(new Map());
  const pendingIceCandidatesRef = useRef(new Map()); // targetSocketId -> RTCIceCandidateInit[]
  const makingOfferRef = useRef(new Map()); // targetSocketId -> boolean

  // Pipeline Status State Machine
  const [aiStatus, setAiStatus] = useState({
    status: "LISTENING",
    message: "🎤 Listening for speech...",
  });

  const [translatedLogs, setTranslatedLogs] = useState([]);
  const processedMessagesRef = useRef(new Set());

  // Interactive UI states
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);
  const screenStreamRef = useRef(null);

  // Active speaker indicator & live mic input level
  const [activeSpeaker, setActiveSpeaker] = useState(null);
  const [micLevel, setMicLevel] = useState(0);
  const speakerClearTimeoutRef = useRef(null);
  const analyserIntervalRef = useRef(null);
  const isMicOnRef = useRef(isMicOn);
  useEffect(() => {
    isMicOnRef.current = isMicOn;
  }, [isMicOn]);

  // Always-fresh language for socket emits without re-creating the socket
  const listeningLanguageRef = useRef(listeningLanguage);
  useEffect(() => {
    listeningLanguageRef.current = listeningLanguage;
  }, [listeningLanguage]);

  const localVideoRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const socketRef = useRef(null);
  const audioContextRef = useRef(null);
  const playbackHandleRef = useRef(null);
  const audioQueueRef = useRef([]);
  const queuedMessageIdsRef = useRef(new Set());
  const isPlayingQueueRef = useRef(false);
  const drainAudioQueueRef = useRef(() => {});

  // Presentation & utility state
  const roomContainerRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [elapsedLabel, setElapsedLabel] = useState("--:--");
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuRef = useRef(null);

  const attachLocalTracksToPeer = (pc, stream) => {
    if (!stream || !pc || pc.signalingState === "closed") return false;
    let added = false;
    const senders = pc.getSenders();
    for (const track of stream.getTracks()) {
      const alreadyAttached = senders.some((sender) => sender.track && sender.track.id === track.id);
      if (alreadyAttached) continue;
      pc.addTrack(track, stream);
      added = true;
      console.log(`[WebRTC] Attached local ${track.kind} track (id=${track.id}, state=${track.readyState}, enabled=${track.enabled})`);
    }
    return added;
  };

  const flushPendingIceCandidates = async (targetSocketId, pc) => {
    const queued = pendingIceCandidatesRef.current.get(targetSocketId);
    if (!queued || queued.length === 0 || !pc.remoteDescription) return;
    pendingIceCandidatesRef.current.delete(targetSocketId);
    console.log(`[WebRTC] Flushing ${queued.length} queued ICE candidate(s) for ${targetSocketId}`);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn(`[WebRTC] Failed adding queued ICE candidate for ${targetSocketId}:`, err?.message || err);
      }
    }
  };

  // Non-destructive helper to get or create RTCPeerConnection for a remote participant
  const createPeerConnection = (targetSocketId, s, { forceRecreate = false } = {}) => {
    const existingPc = peerConnectionsRef.current.get(targetSocketId);
    if (existingPc && !forceRecreate && existingPc.signalingState !== "closed" && existingPc.connectionState !== "closed") {
      attachLocalTracksToPeer(existingPc, mediaStreamRef.current);
      return existingPc;
    }

    if (existingPc) {
      try { existingPc.close(); } catch (_) {}
      peerConnectionsRef.current.delete(targetSocketId);
    }

    console.log(`[WebRTC] Initializing RTCPeerConnection for socket: ${targetSocketId}`);
    const pc = new RTCPeerConnection(ICE_SERVERS);

    // Attach active local audio/video tracks if already acquired
    attachLocalTracksToPeer(pc, mediaStreamRef.current);

    pc.onnegotiationneeded = async () => {
      const sock = s || socketRef.current;
      if (!sock?.connected || makingOfferRef.current.get(targetSocketId) || pc.signalingState !== "stable") return;
      try {
        makingOfferRef.current.set(targetSocketId, true);
        console.log(`[WebRTC] Renegotiating tracks with ${targetSocketId} (senders=${pc.getSenders().length})`);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        if (pc.signalingState !== "stable") return;
        await pc.setLocalDescription(offer);
        sock.emit("webrtc-offer", { toSocketId: targetSocketId, offer: pc.localDescription });
      } catch (err) {
        console.error(`[WebRTC] Negotiation error with ${targetSocketId}:`, err);
      } finally {
        makingOfferRef.current.set(targetSocketId, false);
      }
    };

    pc.onicecandidate = (event) => {
      const sock = s || socketRef.current;
      if (event.candidate && sock?.connected) {
        console.log(`[WebRTC] Local ICE candidate (${event.candidate.type || "host"}) -> ${targetSocketId}`);
        sock.emit("webrtc-ice-candidate", {
          toSocketId: targetSocketId,
          candidate: event.candidate,
        });
      }
    };

    pc.oniceconnectionstatechange = () => {
      console.log(`[WebRTC] Peer ${targetSocketId} ICE state: ${pc.iceConnectionState}`);
    };

    pc.ontrack = (event) => {
      const track = event.track;
      console.log(
        `[WebRTC] Received remote track (${track.kind}) from ${targetSocketId}: muted=${track.muted}, readyState=${track.readyState}, enabled=${track.enabled}, streams=${event.streams?.length || 0}`
      );

      // Maintain a stable per-peer MediaStream combining audio + video tracks and wrap with a fresh
      // MediaStream reference so React detects newly arrived tracks (e.g., mobile video arriving after audio)
      const existing = remoteStreamsRef.current.get(targetSocketId);
      const tracks = existing ? [...existing.getTracks()] : [];
      if (event.streams && event.streams[0]) {
        for (const t of event.streams[0].getTracks()) {
          if (!tracks.some((cur) => cur.id === t.id)) tracks.push(t);
        }
      }
      if (!tracks.some((cur) => cur.id === track.id)) {
        tracks.push(track);
      }

      const updatedStream = new MediaStream(tracks);
      remoteStreamsRef.current.set(targetSocketId, updatedStream);
      setRemoteStreams((prev) => ({ ...prev, [targetSocketId]: updatedStream }));

      track.onunmute = () => {
        console.log(`[WebRTC] Remote ${track.kind} track unmuted from ${targetSocketId}`);
        const latest = remoteStreamsRef.current.get(targetSocketId);
        if (latest) {
          setRemoteStreams((prev) => ({ ...prev, [targetSocketId]: new MediaStream(latest.getTracks()) }));
        }
      };
    };

    pc.onconnectionstatechange = () => {
      console.log(`[WebRTC] Peer ${targetSocketId} connection state: ${pc.connectionState}`);
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        remoteStreamsRef.current.delete(targetSocketId);
        pendingIceCandidatesRef.current.delete(targetSocketId);
        setRemoteStreams((prev) => {
          const updated = { ...prev };
          delete updated[targetSocketId];
          return updated;
        });
      }
    };

    peerConnectionsRef.current.set(targetSocketId, pc);
    return pc;
  };

  // Step 0: Fetch Scoped Room Info & Verify Room Access (Link / ID / Password)
  useEffect(() => {
    if (authLoading || !user) return;
    let isCancelled = false;

    async function verifyAndEnterRoom() {
      setRoomAccessState("checking");
      setGateError("");
      try {
        const savedCredentials = sessionStorage.getItem(`lingualive-meeting-${roomId}`);
        const parsedCreds = savedCredentials ? JSON.parse(savedCredentials) : {};
        const savedPassword = parsedCreds.password;
        if (parsedCreds.listeningLanguage) {
          listeningLanguageRef.current = parsedCreds.listeningLanguage;
          setListeningLanguage(parsedCreds.listeningLanguage);
        }

        const headers = {};
        if (savedPassword) headers["x-meeting-password"] = savedPassword;

        const res = await authFetch(`/api/meetings/room-info/${roomId}`, {
          headers,
        });
        const data = await res.json();

        if (isCancelled) return;

        if (!res.ok || !data.success) {
          setRoomAccessState("blocked");
          setRoomAccessMessage(data.message || "Meeting not found.");
          return;
        }

        if (data.meeting?.status === "cancelled" || data.meeting?.status === "completed") {
          setRoomInfo(data.meeting);
          setRoomAccessState("blocked");
          setRoomAccessMessage(`This meeting is ${data.meeting.status}.`);
          return;
        }

        if (data.requiresPassword) {
          setRoomInfo(data.meeting);
          setRoomAccessState("needs_password");
          return;
        }

        setRole(data.role || "PARTICIPANT");
        setRoomInfo(data.meeting);

        // Call join endpoint to mark participant as joined & transition scheduled/upcoming -> live
        const joinRes = await authFetch("/api/meetings/join", {
          method: "POST",
          body: JSON.stringify({
            meetingId: roomId,
            password: savedPassword,
            listeningLanguage: listeningLanguageRef.current,
          }),
        });
        const joinData = await joinRes.json();

        if (isCancelled) return;

        if (!joinRes.ok || !joinData.success) {
          if (joinData.requiresPassword) {
            setRoomAccessState("needs_password");
            return;
          }
          setRoomAccessState("blocked");
          setRoomAccessMessage(joinData.message || "Unable to join this meeting.");
          return;
        }

        setRoomAccessState("ready");
      } catch (err) {
        console.error("Error verifying room access:", err);
        if (!isCancelled) {
          setRoomAccessState("blocked");
          setRoomAccessMessage("Unable to connect to meeting server.");
        }
      }
    }

    verifyAndEnterRoom();

    // Persistent Playback AudioContext & Autoplay Unlock Listeners
    const unlockAudio = async () => {
      const { unlocked, state } = await unlockAudioOnUserGesture();
      if (unlocked) {
        setAutoplayBlocked(false);
        if (audioQueueRef.current.length > 0 && !isPlayingQueueRef.current) {
          console.log(`[AUDIO] Context unlocked (${state}) — resuming ${audioQueueRef.current.length} queued clip(s)`);
          drainAudioQueueRef.current();
        }
      }
    };

    // Attempt immediate resume if already unlocked by the join button gesture
    const existingCtx = getPlaybackAudioContext();
    if (existingCtx && (existingCtx.state === "running" || isPlaybackAudioUnlocked())) {
      unlockAudio();
    }

    window.addEventListener("pointerdown", unlockAudio, { passive: true });
    window.addEventListener("touchstart", unlockAudio, { passive: true });
    window.addEventListener("keydown", unlockAudio);
    return () => {
      isCancelled = true;
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("touchstart", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      try {
        playbackHandleRef.current?.stop?.();
      } catch (_) {}
      playbackHandleRef.current = null;
      audioQueueRef.current = [];
      queuedMessageIdsRef.current.clear();
      isPlayingQueueRef.current = false;
    };
  }, [roomId, authLoading, user]);

  // Step 1: Real Microphone and Camera Initialization (only after room access is verified)
  useEffect(() => {
    if (roomAccessState !== "ready") return;
    let isDisposed = false;

    async function acquireUserMediaWithFallback() {
      const audioCfg = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      };
      const attempts = [
        {
          label: "HD front camera + audio",
          constraints: {
            video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: audioCfg,
          },
        },
        {
          label: "Basic front camera + audio",
          constraints: {
            video: { facingMode: "user" },
            audio: audioCfg,
          },
        },
        {
          label: "Any camera + audio",
          constraints: { video: true, audio: audioCfg },
        },
        {
          label: "Audio-only fallback",
          constraints: { video: false, audio: audioCfg },
        },
      ];

      let lastErr = null;
      for (const attempt of attempts) {
        try {
          console.log(`[Media] Trying getUserMedia (${attempt.label})...`);
          const stream = await navigator.mediaDevices.getUserMedia(attempt.constraints);
          console.log(`[Media] Acquired stream via "${attempt.label}": videoTracks=${stream.getVideoTracks().length}, audioTracks=${stream.getAudioTracks().length}`);
          return stream;
        } catch (err) {
          lastErr = err;
          console.warn(`[Media] "${attempt.label}" failed (${err.name}: ${err.message})`);
        }
      }
      throw lastErr || new Error("Unable to access microphone or camera");
    }

    async function setupMedia() {
      try {
        console.log("[Media] Requesting microphone and camera permissions...");
        setAiStatus({ status: "MIC_REQUESTING", message: "🎤 Requesting permissions..." });

        const stream = await acquireUserMediaWithFallback();
        if (isDisposed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        mediaStreamRef.current = stream;
        setIsMediaReady(true);

        const videoTracks = stream.getVideoTracks();
        const audioTracks = stream.getAudioTracks();
        if (videoTracks.length === 0) {
          setIsVideoOn(false);
          console.warn("[Media] Camera unavailable — continuing in audio-only mode");
        } else {
          const vt = videoTracks[0];
          console.log("[Media] Camera track active:", {
            label: vt.label,
            readyState: vt.readyState,
            enabled: vt.enabled,
            settings: vt.getSettings?.(),
          });
        }

        if (audioTracks.length > 0) {
          const track = audioTracks[0];
          console.log("[Mic] Permission granted, audio initialized");

          if (track.readyState === "live" && track.enabled) {
            setAiStatus({ status: "MIC_ACTIVE", message: "🎙️ Microphone active" });
            setTimeout(() => {
              setAiStatus({ status: "LISTENING", message: "🎤 Listening for speech..." });
            }, 1000);

            // Connect Web Audio Analyser for live mic audio level metering
            try {
              const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
              audioContextRef.current = audioCtx;
              const source = audioCtx.createMediaStreamSource(stream);
              const analyser = audioCtx.createAnalyser();
              analyser.fftSize = 256;
              source.connect(analyser);

              const pcmData = new Uint8Array(analyser.frequencyBinCount);
              analyserIntervalRef.current = setInterval(() => {
                if (analyser && isMicOnRef.current) {
                  analyser.getByteFrequencyData(pcmData);
                  let sum = 0;
                  for (let i = 0; i < pcmData.length; i++) sum += pcmData[i];
                  const avg = sum / pcmData.length;
                  const level = Math.min(100, Math.round((avg / 128) * 100));
                  setMicLevel(level);
                } else {
                  setMicLevel(0);
                }
              }, 120);
            } catch (err) {
              console.warn("[Mic] Web Audio Analyser setup warning:", err.message);
            }
          } else {
            setAiStatus({ status: "ERROR", message: "⚠️ Microphone unavailable" });
          }
        } else {
          setAiStatus({ status: "ERROR", message: "⚠️ No microphone found" });
        }

        if (localVideoRef.current) {
          localVideoRef.current.muted = true;
          localVideoRef.current.defaultMuted = true;
          localVideoRef.current.volume = 0;
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch((e) => console.warn("[Media] Local preview play note:", e?.message));
        }

        // Attach local tracks to any already-opened peer connections and trigger explicit renegotiation
        // if Socket.IO signaling started before camera permission finished (common on mobile browsers!)
        const activeSocket = socketRef.current;
        for (const [peerSocketId, pc] of peerConnectionsRef.current.entries()) {
          const added = attachLocalTracksToPeer(pc, stream);
          if (added && activeSocket?.connected && pc.signalingState === "stable" && !makingOfferRef.current.get(peerSocketId)) {
            try {
              makingOfferRef.current.set(peerSocketId, true);
              console.log(`[WebRTC] Renegotiating delayed local media tracks -> ${peerSocketId}`);
              const offer = await pc.createOffer({
                offerToReceiveAudio: true,
                offerToReceiveVideo: true,
              });
              await pc.setLocalDescription(offer);
              activeSocket.emit("webrtc-offer", { toSocketId: peerSocketId, offer: pc.localDescription });
            } catch (negErr) {
              console.error(`[WebRTC] Delayed track renegotiation failed for ${peerSocketId}:`, negErr);
            } finally {
              makingOfferRef.current.set(peerSocketId, false);
            }
          }
        }
      } catch (err) {
        console.error(`[Media] ERROR: ${err.name} - ${err.message}`);
        setAiStatus({ status: "ERROR", message: `⚠️ Mic error: ${err.message}` });
      }
    }

    setupMedia();

    return () => {
      isDisposed = true;
      if (analyserIntervalRef.current) {
        clearInterval(analyserIntervalRef.current);
        analyserIntervalRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      if (mediaRecorderRef.current) {
        if (mediaRecorderRef.current.state !== 'inactive') {
          try {
            mediaRecorderRef.current.stop();
          } catch (e) {
            console.error("Error stopping media recorder:", e);
          }
        }
        mediaRecorderRef.current = null;
      }
      if (audioContextRef.current) {
        try {
          audioContextRef.current.close();
        } catch (e) {
          console.error("Error closing audio context:", e);
        }
        audioContextRef.current = null;
      }
    };
  }, [roomAccessState]);

  // Step 2: Setup Socket.IO Connection & Signal Handlers (only after access is verified)
  useEffect(() => {
    if (roomAccessState !== "ready") return;
    const getToken = () => {
      const localToken = getAuthToken();
      if (localToken) return localToken;
      if (typeof document === "undefined") return null;
      const cookies = document.cookie.split(';');
      for (let cookie of cookies) {
        const [name, value] = cookie.trim().split('=');
        if (name === 'token') return value;
      }
      return null;
    };

    const token = getToken();
    const savedCredentials = sessionStorage.getItem(`lingualive-meeting-${roomId}`);
    const password = savedCredentials ? JSON.parse(savedCredentials).password : undefined;

    const s = io(SOCKET_URL, {
      withCredentials: true,
      auth: { token },
      transports: ["websocket", "polling"],
    });
    socketRef.current = s;
    setSocket(s);

    console.log("[Socket] 🔗 Connecting to backend...");

    s.on("connect", () => {
      console.log("[Socket] ✅ Connected to server. Socket ID:", s.id);
      currentSocketIdRef.current = s.id;
      s.emit("join-room", {
        roomId,
        userId: user?.id || user?._id || socketRef.current?.id || "usr_guest",
        userName: user?.name || "Participant",
        listeningLanguage: listeningLanguageRef.current,
        password,
      });
    });

    s.on("connect_error", (error) => {
      console.error("[Socket] Connection error:", error);
      setAiStatus({ status: "ERROR", message: "⚠️ Connection failed. Please refresh." });
    });

    s.on("disconnect", (reason) => {
      console.log("[Socket] Disconnected:", reason);
      setAiStatus({ status: "ERROR", message: "⚠️ Disconnected from server." });
    });

    s.on("meeting-cancelled", (payload) => {
      toast.error(payload?.message || "This meeting has been cancelled by the host.");
      setRoomAccessState("blocked");
      setRoomAccessMessage(payload?.message || "This meeting has been cancelled by the host.");
    });

    s.on("error", (errPayload) => {
      if (errPayload?.requiresPassword) {
        setRoomAccessState("needs_password");
        setGateError(errPayload.message || "Meeting password is required.");
      } else if (errPayload?.message) {
        toast.error(errPayload.message);
      }
    });

    s.on("room-participants-updated", (list) => {
      console.log("[Socket] room-participants-updated:", list);
      setParticipants(list);

      // Clean up peer connections for participants who left
      const currentSocketIds = new Set(list.map((p) => p.socketId));
      peerConnectionsRef.current.forEach((pc, socketId) => {
        if (!currentSocketIds.has(socketId)) {
          pc.close();
          peerConnectionsRef.current.delete(socketId);
        }
      });
      setRemoteStreams((prev) => {
        const updated = { ...prev };
        Object.keys(updated).forEach((sockId) => {
          if (!currentSocketIds.has(sockId)) {
            delete updated[sockId];
          }
        });
        return updated;
      });
    });

    // WebRTC Signaling Handlers (non-destructive PC reuse + polite peer glare handling + queued ICE)
    s.on("user-joined-webrtc", async ({ socketId, userName, name }) => {
      if (socketId === s.id) return;
      console.log(`[WebRTC] User joined (${name || userName}, socket: ${socketId}), initiating offer...`);
      try {
        const pc = createPeerConnection(socketId, s);
        makingOfferRef.current.set(socketId, true);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        s.emit("webrtc-offer", { toSocketId: socketId, offer: pc.localDescription });
      } catch (err) {
        console.error("[WebRTC] Error creating offer for new participant:", err);
      } finally {
        makingOfferRef.current.set(socketId, false);
      }
    });

    s.on("webrtc-offer", async ({ fromSocketId, offer }) => {
      if (fromSocketId === s.id) return;
      console.log(`[WebRTC] Received offer from ${fromSocketId} (type=${offer?.type})`);
      try {
        const pc = createPeerConnection(fromSocketId, s);
        const isPolite = String(s.id) < String(fromSocketId);
        const offerCollision =
          makingOfferRef.current.get(fromSocketId) || pc.signalingState !== "stable";

        if (offerCollision && !isPolite) {
          console.warn(`[WebRTC] Impolite peer ignoring colliding offer from ${fromSocketId}`);
          return;
        }

        if (offerCollision && isPolite) {
          console.log(`[WebRTC] Polite peer rolling back local offer for ${fromSocketId}`);
          await pc.setLocalDescription({ type: "rollback" });
        }

        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await flushPendingIceCandidates(fromSocketId, pc);
        attachLocalTracksToPeer(pc, mediaStreamRef.current);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        console.log(`[WebRTC] Sending answer to ${fromSocketId} (senders=${pc.getSenders().length})`);
        s.emit("webrtc-answer", { toSocketId: fromSocketId, answer: pc.localDescription });
      } catch (err) {
        console.error("[WebRTC] Error handling offer:", err);
      }
    });

    s.on("webrtc-answer", async ({ fromSocketId, answer }) => {
      console.log(`[WebRTC] Received answer from ${fromSocketId}`);
      try {
        const pc = peerConnectionsRef.current.get(fromSocketId);
        if (pc && pc.signalingState !== "stable") {
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
          await flushPendingIceCandidates(fromSocketId, pc);
        }
      } catch (err) {
        console.error("[WebRTC] Error setting remote description from answer:", err);
      }
    });

    s.on("webrtc-ice-candidate", async ({ fromSocketId, candidate }) => {
      if (!candidate) return;
      try {
        const pc = peerConnectionsRef.current.get(fromSocketId);
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          // Queue ICE candidates arriving before offer/remoteDescription is applied (critical on mobile NAT/WiFi)
          const q = pendingIceCandidatesRef.current.get(fromSocketId) || [];
          q.push(candidate);
          pendingIceCandidatesRef.current.set(fromSocketId, q);
          console.log(`[WebRTC] Queued early ICE candidate from ${fromSocketId} (queue=${q.length})`);
        }
      } catch (err) {
        console.error("[WebRTC] Error adding ICE candidate:", err);
      }
    });

    s.on("user-left-webrtc", ({ socketId }) => {
      console.log(`[WebRTC] User left: ${socketId}`);
      const pc = peerConnectionsRef.current.get(socketId);
      if (pc) {
        pc.close();
        peerConnectionsRef.current.delete(socketId);
      }
      pendingIceCandidatesRef.current.delete(socketId);
      makingOfferRef.current.delete(socketId);
      remoteStreamsRef.current.delete(socketId);
      setRemoteStreams((prev) => {
        const updated = { ...prev };
        delete updated[socketId];
        return updated;
      });
    });

    s.on("ai-translation-status", (data) => {
      console.log("[Socket] 🤖 Pipeline Status:", data.status, "-", data.message);
      setAiStatus(data);

      if (data.status === "SPEECH_DETECTED" && data.speakerName) {
        setActiveSpeaker(data.speakerName);
        if (speakerClearTimeoutRef.current) clearTimeout(speakerClearTimeoutRef.current);
        speakerClearTimeoutRef.current = setTimeout(() => setActiveSpeaker(null), 2200);
      }
    });

    const drainQueue = () => {
      if (isPlayingQueueRef.current) return;
      const nextItem = audioQueueRef.current[0];
      if (!nextItem) {
        setAiStatus({ status: "LISTENING", message: "🎤 Listening for speech..." });
        return;
      }

      isPlayingQueueRef.current = true;
      console.log(
        `[AUDIO PLAYBACK] Starting queued clip msg=${nextItem.messageId} lang=${nextItem.targetLang} remainingQueue=${audioQueueRef.current.length - 1}`
      );

      playTranslatedAudio({
        audioBase64: nextItem.audioBase64,
        mimeType: nextItem.mimeType,
        volume: 0.95,
        onStart: () => {
          const playStartMs = Date.now();
          const t = nextItem.timings;
          console.log(
            `[TIMING] stage=PLAYBACK_STARTED utteranceId=${nextItem.utteranceId} msg=${nextItem.messageId} targetLang=${nextItem.targetLang}${t?.deliveredAtMs ? ` deliveryToPlaybackMs=${playStartMs - t.deliveredAtMs}` : ""}${t?.clientCreatedAtMs ? ` endToEndMs=${playStartMs - t.clientCreatedAtMs}` : ""}`
          );
          setAutoplayBlocked(false);
          setAiStatus({ status: "PLAYING", message: `🔊 Playing ${nextItem.targetLang} voice...` });
        },
        onEnded: () => {
          // Shift ONLY after playback completes cleanly — never re-plays the same clip
          if (audioQueueRef.current[0]?.messageId === nextItem.messageId) {
            audioQueueRef.current.shift();
          }
          playbackHandleRef.current = null;
          isPlayingQueueRef.current = false;
          drainQueue();
        },
        onBlocked: (reason) => {
          // Leave nextItem safely at queue[0] and pause queue until user gesture unlocks AudioContext
          console.warn(`[AUDIO PLAYBACK] Autoplay blocked (${reason}); clip ${nextItem.messageId} held in queue (${audioQueueRef.current.length})`);
          playbackHandleRef.current = null;
          isPlayingQueueRef.current = false;
          setAutoplayBlocked(true);
        },
        onError: (err) => {
          console.error("[AUDIO PLAYBACK] Decode/play error:", err?.message || err);
          if (audioQueueRef.current[0]?.messageId === nextItem.messageId) {
            audioQueueRef.current.shift();
          }
          playbackHandleRef.current = null;
          isPlayingQueueRef.current = false;
          drainQueue();
        },
      }).then((handle) => {
        if (isPlayingQueueRef.current) {
          playbackHandleRef.current = handle;
        }
      });
    };

    drainAudioQueueRef.current = drainQueue;

    s.on("translated-speech-delivered", (data) => {
      if (processedMessagesRef.current.has(data.messageId)) return;
      processedMessagesRef.current.add(data.messageId);

      if (processedMessagesRef.current.size > 150) {
        const toDelete = Array.from(processedMessagesRef.current)[0];
        processedMessagesRef.current.delete(toDelete);
      }

      const isSelf = data.senderSocketId === currentSocketIdRef.current || Boolean(data.isSpeaker);

      const newLog = {
        id: Math.random().toString(36).substring(2, 9),
        messageId: data.messageId,
        utteranceId: data.utteranceId,
        senderName: isSelf ? `${user?.name || "You"} (You)` : (data.senderName || "Participant"),
        isSelf,
        speakerLanguage: data.speakerLanguage || "English",
        originalTranscript: data.originalTranscript,
        translatedText: data.translatedText,
        targetListeningLanguage: data.targetListeningLanguage,
        audioBase64: data.audioBase64,
        mimeType: data.mimeType || "audio/mpeg",
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setTranslatedLogs((prev) => [newLog, ...prev]);

      // Queue sequential playback via persistent AudioContext ONLY for remote participants (no self-echo)
      if (!isSelf && data.audioBase64 && !queuedMessageIdsRef.current.has(data.messageId)) {
        queuedMessageIdsRef.current.add(data.messageId);
        if (queuedMessageIdsRef.current.size > 150) {
          const firstId = queuedMessageIdsRef.current.values().next().value;
          queuedMessageIdsRef.current.delete(firstId);
        }

        // Prevent unbounded backlog in very active rooms
        if (audioQueueRef.current.length >= 20) {
          const dropIdx = isPlayingQueueRef.current ? 1 : 0;
          audioQueueRef.current.splice(dropIdx, 1);
        }

        audioQueueRef.current.push({
          messageId: data.messageId,
          utteranceId: data.utteranceId,
          audioBase64: data.audioBase64,
          mimeType: data.mimeType || "audio/mpeg",
          targetLang: data.targetListeningLanguage,
          timings: data.timings || null,
        });
        console.log(
          `[AUDIO QUEUE] Enqueued msg=${data.messageId} from=${data.senderName} lang=${data.targetListeningLanguage} queueSize=${audioQueueRef.current.length}`
        );
        drainQueue();
      }
    });

    return () => {
      if (speakerClearTimeoutRef.current) clearTimeout(speakerClearTimeoutRef.current);
      drainAudioQueueRef.current = () => {};
      s.disconnect();
    };
    // NOTE: listeningLanguage intentionally excluded — changing language must
    // not tear down the socket/WebRTC session. Latest value is read via ref.
  }, [roomAccessState, roomId, user?.id || user?._id]);

  // Step 3: Continuous speech capture via AudioWorklet VAD (+ ScriptProcessor fallback) -> 16kHz mono WAV chunks.
  useEffect(() => {
    if (!socket || !mediaStreamRef.current || !isMicOn || !isMediaReady) return;

    const audioTracks = mediaStreamRef.current.getAudioTracks();
    if (!audioTracks.length || !audioTracks[0].enabled) return;

    const audioStream = new MediaStream([audioTracks[0]]);
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const TARGET_RATE = 16000;

    let audioCtx = null;
    let sourceNode = null;
    let workletNode = null;
    let processorNode = null;
    let gainNode = null;
    let destroyed = false;

    const resampleTo16k = (pcm, srcRate) => {
      if (srcRate === TARGET_RATE) return pcm;
      const ratio = srcRate / TARGET_RATE;
      const outLen = Math.max(1, Math.floor(pcm.length / ratio));
      const out = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const pos = i * ratio;
        const idx = Math.min(Math.floor(pos), pcm.length - 1);
        const frac = pos - idx;
        const a = pcm[idx] || 0;
        const b = pcm[Math.min(idx + 1, pcm.length - 1)] || 0;
        out[i] = a + (b - a) * frac;
      }
      return out;
    };

    const emitEncodedPcmSegment = async (
      pcm,
      srcRate,
      isFinalSegment = true,
      allowWhenDestroyed = false,
      segmentCreatedAtMs = Date.now()
    ) => {
      if (!pcm || pcm.length === 0 || (destroyed && !allowWhenDestroyed)) return;
      const pcm16 = resampleTo16k(pcm, srcRate || TARGET_RATE);

      let sumSq = 0;
      for (let i = 0; i < pcm16.length; i++) sumSq += pcm16[i] * pcm16[i];
      const rms = Math.sqrt(sumSq / pcm16.length);
      if (rms < 0.0075) {
        return;
      }

      const durationSec = (pcm16.length / TARGET_RATE).toFixed(2);
      const utteranceId = `utt_cli_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      console.log(
        `[TIMING] stage=SEGMENT_CREATED utteranceId=${utteranceId} durationSec=${durationSec} final=${isFinalSegment} encodeWaitMs=${Date.now() - segmentCreatedAtMs}`
      );

      try {
        const wavBlob = encodeWavBlob(pcm16, TARGET_RATE);
        const base64Data = await blobToBase64(wavBlob);
        if (base64Data && base64Data.length > 300 && socketRef.current?.connected) {
          const clientTransmittedAtMs = Date.now();
          console.log(
            `[TIMING] stage=SEGMENT_TRANSMITTED utteranceId=${utteranceId} kb=${Math.round(base64Data.length / 1024)} rms=${rms.toFixed(4)} final=${isFinalSegment} txDelayFromCreateMs=${clientTransmittedAtMs - segmentCreatedAtMs}`
          );
          socketRef.current.emit("speech-audio-chunk", {
            roomId,
            utteranceId,
            audioBase64: base64Data,
            mimeType: "audio/wav",
            isFinalSegment,
            clientCreatedAtMs: segmentCreatedAtMs,
            clientTransmittedAtMs,
          });
        }
      } catch (err) {
        console.error("[Mic] WAV encode/emit failed:", err?.message || err);
      }
    };

    const emitSpeechActivity = (speaking) => {
      if (socketRef.current?.connected) {
        socketRef.current.emit("speech-activity", { roomId, speaking: Boolean(speaking) });
      }
    };

    const resumeCaptureCtx = () => {
      if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
    };

    // Fallback processor for environments without AudioWorklet
    let fallbackCleanup = () => {};
    const setupScriptProcessorFallback = () => {
      const SPEECH_FRAME_RMS = 0.009;
      const PAUSE_FLUSH_MS = 620;
      const MIN_SPEECH_MS = 380;
      const SOFT_SPLIT_MS = 3600;
      const MAX_CHUNK_MS = 5200;
      const PRE_ROLL_FRAMES = 3;

      let pendingChunks = [];
      let pendingSamples = 0;
      let preRollFrames = [];
      let inSpeech = false;
      let speechMs = 0;
      let silenceMs = 0;

      processorNode = audioCtx.createScriptProcessor(2048, 1, 1);
      gainNode = audioCtx.createGain();
      gainNode.gain.value = 0;

      sourceNode.connect(processorNode);
      processorNode.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      const flushFallback = (isFinalSegment, force = false) => {
        if (pendingSamples === 0 || (destroyed && !force)) return;
        const srcRate = audioCtx ? audioCtx.sampleRate : TARGET_RATE;
        const pcm = new Float32Array(pendingSamples);
        let offset = 0;
        for (const c of pendingChunks) {
          pcm.set(c, offset);
          offset += c.length;
        }

        if (!isFinalSegment) {
          // Retain last ~300ms frame(s) as overlap so next segment doesn't lose split syllable
          const tailKeep = pendingChunks.slice(-2);
          pendingChunks = tailKeep.map((c) => new Float32Array(c));
          pendingSamples = pendingChunks.reduce((acc, c) => acc + c.length, 0);
          speechMs = (pendingSamples / srcRate) * 1000;
          silenceMs = 0;
        } else {
          pendingChunks = [];
          pendingSamples = 0;
          inSpeech = false;
          speechMs = 0;
          silenceMs = 0;
          emitSpeechActivity(false);
        }

        emitEncodedPcmSegment(pcm, srcRate, isFinalSegment, force);
      };

      processorNode.onaudioprocess = (e) => {
        if (destroyed) return;
        const input = e.inputBuffer.getChannelData(0);
        const frame = new Float32Array(input);
        const frameDurationMs = (frame.length / (audioCtx?.sampleRate || 48000)) * 1000;

        let sumSq = 0;
        for (let i = 0; i < frame.length; i++) sumSq += frame[i] * frame[i];
        const frameRms = Math.sqrt(sumSq / frame.length);

        if (!inSpeech) {
          if (frameRms >= SPEECH_FRAME_RMS) {
            inSpeech = true;
            silenceMs = 0;
            emitSpeechActivity(true);
            for (const pre of preRollFrames) {
              pendingChunks.push(pre);
              pendingSamples += pre.length;
              speechMs += frameDurationMs;
            }
            preRollFrames = [];
            pendingChunks.push(frame);
            pendingSamples += frame.length;
            speechMs += frameDurationMs;
          } else {
            preRollFrames.push(frame);
            if (preRollFrames.length > PRE_ROLL_FRAMES) preRollFrames.shift();
          }
          return;
        }

        pendingChunks.push(frame);
        pendingSamples += frame.length;
        if (frameRms < SPEECH_FRAME_RMS) {
          silenceMs += frameDurationMs;
        } else {
          silenceMs = 0;
          speechMs += frameDurationMs;
        }

        const totalMs = (pendingSamples / (audioCtx?.sampleRate || 48000)) * 1000;
        if (silenceMs >= PAUSE_FLUSH_MS) {
          if (speechMs >= MIN_SPEECH_MS) {
            flushFallback(true);
          } else {
            pendingChunks = [];
            pendingSamples = 0;
            inSpeech = false;
            speechMs = 0;
            silenceMs = 0;
            emitSpeechActivity(false);
          }
        } else if ((totalMs >= SOFT_SPLIT_MS && frameRms < SPEECH_FRAME_RMS * 1.15) || totalMs >= MAX_CHUNK_MS) {
          flushFallback(false);
        }
      };

      fallbackCleanup = () => {
        if (inSpeech && pendingSamples > 0) flushFallback(true, true);
        pendingChunks = [];
        pendingSamples = 0;
        preRollFrames = [];
      };

      console.log(`[Mic] 🎙️ Fallback VAD PCM capture started (${audioCtx.sampleRate}Hz -> ${TARGET_RATE}Hz WAV)`);
    };

    const startCapture = async () => {
      try {
        audioCtx = new AudioCtx();
        resumeCaptureCtx();
        window.addEventListener("pointerdown", resumeCaptureCtx, { passive: true });
        window.addEventListener("keydown", resumeCaptureCtx);

        sourceNode = audioCtx.createMediaStreamSource(audioStream);

        if (audioCtx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
          try {
            await audioCtx.audioWorklet.addModule("/vad-processor.js");
            if (destroyed) return;

            workletNode = new AudioWorkletNode(audioCtx, "lingualive-vad-processor");
            gainNode = audioCtx.createGain();
            gainNode.gain.value = 0;

            workletNode.port.onmessage = (event) => {
              if (destroyed) return;
              const data = event.data;
              if (!data) return;
              if (data.type === "activity") {
                emitSpeechActivity(data.speaking);
              } else if (data.type === "segment" && data.pcm) {
                emitEncodedPcmSegment(
                  data.pcm,
                  data.sampleRate || audioCtx.sampleRate,
                  data.isFinalSegment,
                  false,
                  Date.now()
                );
              }
            };

            sourceNode.connect(workletNode);
            workletNode.connect(gainNode);
            gainNode.connect(audioCtx.destination);
            console.log(`[Mic] 🎙️ AudioWorklet continuous VAD capture started (${audioCtx.sampleRate}Hz -> ${TARGET_RATE}Hz WAV)`);
            return;
          } catch (workletErr) {
            console.warn("[Mic] AudioWorklet init failed, switching to fallback processor:", workletErr?.message || workletErr);
          }
        }

        if (!destroyed) {
          setupScriptProcessorFallback();
        }
      } catch (err) {
        console.error("[Mic] PCM capture setup failed:", err);
        destroyed = true;
      }
    };

    startCapture();

    return () => {
      try {
        workletNode?.port?.postMessage?.({ type: "flush" });
      } catch (_) {}
      fallbackCleanup();
      destroyed = true;
      window.removeEventListener("pointerdown", resumeCaptureCtx);
      window.removeEventListener("keydown", resumeCaptureCtx);
      try { if (workletNode) workletNode.port.onmessage = null; } catch (_) {}
      try { if (workletNode) workletNode.disconnect(); } catch (_) {}
      try { if (processorNode) processorNode.onaudioprocess = null; } catch (_) {}
      try { if (processorNode) processorNode.disconnect(); } catch (_) {}
      try { if (sourceNode) sourceNode.disconnect(); } catch (_) {}
      try { if (gainNode) gainNode.disconnect(); } catch (_) {}
      try { if (audioCtx && audioCtx.state !== "closed") audioCtx.close(); } catch (_) {}
    };
  }, [socket, isMicOn, isMediaReady, roomId]);

  const handleLanguageChange = (newLang) => {
    unlockAudioOnUserGesture();
    setListeningLanguage(newLang);
    if (socketRef.current) {
      socketRef.current.emit("change-listening-language", { roomId, listeningLanguage: newLang });
    }
  };

  const toggleMic = () => {
    unlockAudioOnUserGesture();
    if (mediaStreamRef.current) {
      const audioTrack = mediaStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        const nextState = !isMicOn;
        audioTrack.enabled = nextState;
        setIsMicOn(nextState);

        if (!nextState) {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
            try {
              mediaRecorderRef.current.stop();
            } catch (e) {}
          }
          setAiStatus({ status: "MUTED", message: "🔇 Microphone muted" });
        } else {
          setAiStatus({ status: "LISTENING", message: "🎤 Listening for speech..." });
        }
      }
    }
  };

  const toggleVideo = () => {
    unlockAudioOnUserGesture();
    if (mediaStreamRef.current) {
      const videoTrack = mediaStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !isVideoOn;
        setIsVideoOn(!isVideoOn);
      }
    }
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      if (mediaStreamRef.current && isVideoOn) {
        const videoTrack = mediaStreamRef.current.getVideoTracks()[0];
        if (localVideoRef.current && videoTrack) {
          localVideoRef.current.srcObject = mediaStreamRef.current;
        }
        peerConnectionsRef.current.forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
          if (sender && videoTrack) {
            sender.replaceTrack(videoTrack);
          }
        });
      }
      setIsScreenSharing(false);
      toast.info("Screen sharing stopped");
    } else {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        screenStreamRef.current = stream;
        const screenTrack = stream.getVideoTracks()[0];

        if (localVideoRef.current) {
          localVideoRef.current.muted = true;
          localVideoRef.current.defaultMuted = true;
          localVideoRef.current.volume = 0;
          localVideoRef.current.srcObject = stream;
        }

        peerConnectionsRef.current.forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
          if (sender && screenTrack) {
            sender.replaceTrack(screenTrack);
          }
        });

        screenTrack.onended = () => {
          toggleScreenShare();
        };

        setIsScreenSharing(true);
        toast.success("Screen sharing started");
      } catch (err) {
        if (err.name !== "NotAllowedError") {
          console.error("Screen share error:", err);
          toast.error("Failed to share screen");
        }
      }
    }
  };

  const toggleRaiseHand = () => {
    const next = !isHandRaised;
    setIsHandRaised(next);
    if (next) {
      toast.info("You raised your hand ✋");
    } else {
      toast.info("Hand lowered");
    }
  };

  const handleTestSpeech = (sampleText) => {
    if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      toast.error("Test mode is only available in development environment");
      return;
    }

    if (socketRef.current) {
      setAiStatus({ status: "PROCESSING", message: "🧪 Processing TEST speech prompt..." });
      socketRef.current.emit("speech-audio-chunk", {
        roomId,
        textPrompt: sampleText,
        utteranceId: `test_${Date.now()}`,
      });
    }
  };

  const handleLeaveOrEndMeeting = async () => {
    try {
      await authFetch("/api/meetings/end", {
        method: "POST",
        body: JSON.stringify({ meetingId: roomId }),
      });
    } catch (e) {
      console.error("Error leaving room:", e);
    }
    navigate({ to: "/meetings" });
  };

  // Live meeting duration
  useEffect(() => {
    if (!roomInfo?.startedAt) return;
    const startMs = new Date(roomInfo.startedAt).getTime();
    if (Number.isNaN(startMs)) return;

    const pad = (n) => String(n).padStart(2, "0");
    const tick = () => {
      const totalSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const sec = totalSec % 60;
      setElapsedLabel(h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`);
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [roomInfo?.startedAt]);

  // Fullscreen toggle
  useEffect(() => {
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      roomContainerRef.current?.requestFullscreen?.().catch((e) => console.warn("[Fullscreen] request error:", e));
    } else {
      document.exitFullscreen?.().catch((e) => console.warn("[Fullscreen] exit error:", e));
    }
  };

  const handleCopyRoomId = async () => {
    try {
      await navigator.clipboard.writeText(roomId);
      setCopied(true);
      toast.success("Room ID copied to clipboard");
      setTimeout(() => setCopied(false), 1800);
    } catch (e) {
      toast.error("Could not copy Room ID");
    }
  };

  const handleCopyMeetingLink = async () => {
    try {
      const link = `${window.location.origin}/room?id=${roomId}`;
      await navigator.clipboard.writeText(link);
      toast.success("Meeting link copied");
    } catch (e) {
      toast.error("Could not copy meeting link");
    } finally {
      setShowMoreMenu(false);
    }
  };

  const handleOpenSettings = () => {
    if (typeof window !== "undefined") {
      window.open("/settings", "_blank", "noopener,noreferrer");
    }
  };

  const playLogAudio = (log) => {
    if (!log.audioBase64) return;
    unlockAudioOnUserGesture();
    try {
      playbackHandleRef.current?.stop?.();
      isPlayingQueueRef.current = true;
      playTranslatedAudio({
        audioBase64: log.audioBase64,
        mimeType: log.mimeType || "audio/mpeg",
        volume: 0.95,
        onEnded: () => {
          playbackHandleRef.current = null;
          isPlayingQueueRef.current = false;
          drainAudioQueueRef.current();
        },
        onBlocked: (reason) => {
          console.warn("[AUDIO] Replay blocked:", reason);
          playbackHandleRef.current = null;
          isPlayingQueueRef.current = false;
          setAutoplayBlocked(true);
        },
        onError: (err) => {
          console.error("[AUDIO] Replay failed:", err);
          playbackHandleRef.current = null;
          isPlayingQueueRef.current = false;
          drainAudioQueueRef.current();
        },
      }).then((handle) => {
        playbackHandleRef.current = handle;
      });
    } catch (e) {
      console.error("[AUDIO] Replay failed:", e);
      isPlayingQueueRef.current = false;
    }
  };

  useEffect(() => {
    if (!showMoreMenu) return;
    const handleClickOutside = (event) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target)) {
        setShowMoreMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showMoreMenu]);

  const isLocalSpeaking =
    (micLevel > 6 && isMicOn) ||
    (Boolean(activeSpeaker) && activeSpeaker === (user?.name || "Participant"));
  const isDevEnvironment =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  const mySocketId = currentSocketIdRef.current || socket?.id;
  const remoteParticipants = participants.filter(
    (p) => (mySocketId ? p.socketId !== mySocketId : String(p.userId) !== String(user?.id || user?._id))
  );

  const totalParticipants = 1 + remoteParticipants.length;
  const gridClass = getParticipantGridClass(totalParticipants);
  const latestTranscript = translatedLogs[0];

  const handleVerifyGatePassword = async (e) => {
    e.preventDefault();
    unlockAudioOnUserGesture();
    if (!gatePassword.trim()) {
      setGateError("Please enter the meeting password.");
      return;
    }
    setIsVerifyingGate(true);
    setGateError("");
    try {
      const res = await authFetch("/api/meetings/verify", {
        method: "POST",
        body: JSON.stringify({ meetingId: roomId, password: gatePassword.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setGateError(data.message || "Incorrect meeting password.");
        return;
      }

      sessionStorage.setItem(
        `lingualive-meeting-${roomId}`,
        JSON.stringify({ password: gatePassword.trim() })
      );

      // Join and mark attendance
      const joinRes = await authFetch("/api/meetings/join", {
        method: "POST",
        body: JSON.stringify({
          meetingId: roomId,
          password: gatePassword.trim(),
          listeningLanguage: listeningLanguageRef.current,
        }),
      });
      const joinData = await joinRes.json();
      if (joinRes.ok && joinData.success) {
        setRoomAccessState("ready");
      } else {
        setGateError(joinData.message || "Unable to join meeting.");
      }
    } catch (err) {
      console.error("Gate verification error:", err);
      setGateError("Network error verifying password.");
    } finally {
      setIsVerifyingGate(false);
    }
  };

  if (authLoading || !user || roomAccessState === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Verifying meeting access…
      </div>
    );
  }

  if (roomAccessState === "blocked") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070b14] p-6 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-900/90 p-8 text-center shadow-2xl space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400">
            <AlertCircle size={28} />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-extrabold text-white">Meeting Unavailable</h2>
            <p className="text-sm text-slate-300">{roomAccessMessage || "This meeting cannot be joined."}</p>
            <p className="text-xs font-mono text-slate-500">Meeting ID: #{roomId}</p>
          </div>
          <button
            onClick={() => navigate({ to: "/meetings" })}
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-lg hover:bg-blue-700 transition-all cursor-pointer"
          >
            Back to My Meetings
          </button>
        </div>
      </div>
    );
  }

  if (roomAccessState === "needs_password") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070b14] p-6 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-900/90 p-7 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600/20 border border-blue-500/40 text-blue-400 shrink-0">
              <Lock size={22} />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white">
                {roomInfo?.name || "Protected Meeting"}
              </h2>
              <p className="text-xs text-slate-400 font-mono">Meeting ID: #{roomId}</p>
            </div>
          </div>

          {gateError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-300 flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{gateError}</span>
            </div>
          )}

          <form onSubmit={handleVerifyGatePassword} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Enter Meeting Password
              </label>
              <div className="relative">
                <input
                  type={showGatePassword ? "text" : "password"}
                  required
                  placeholder="Password provided by the host"
                  value={gatePassword}
                  onChange={(e) => setGatePassword(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950 py-2.5 pl-3.5 pr-10 text-sm font-mono text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowGatePassword(!showGatePassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showGatePassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Your Listening Language
              </label>
              <select
                value={listeningLanguage}
                onChange={(e) => setListeningLanguage(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-slate-950 py-2.5 px-3 text-xs font-semibold text-white focus:border-blue-500 focus:outline-none cursor-pointer"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.name}>
                    {lang.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => navigate({ to: "/meetings" })}
                className="flex-1 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isVerifyingGate}
                className="flex-1 rounded-xl bg-blue-600 py-2.5 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer disabled:opacity-50"
              >
                {isVerifyingGate ? "Verifying..." : "Join Meeting"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={roomContainerRef}
      className="h-screen w-screen bg-[#070b14] text-white flex flex-col font-sans overflow-hidden select-none"
    >
      {/* ========================================================= */}
      {/* A. Top Navigation Header                                  */}
      {/* ========================================================= */}
      <header className="relative z-30 border-b border-white/10 bg-slate-900/80 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 backdrop-blur-2xl shrink-0">
        {/* Left: Brand & Meeting Title */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white font-bold shadow-lg shadow-blue-500/25 ring-1 ring-white/15 shrink-0">
            <Radio size={18} className="animate-pulse" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-extrabold text-sm text-slate-100 tracking-tight truncate">LinguaLive AI</h1>
              {role === "HOST" && (
                <span className="rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider shrink-0">
                  HOST
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 font-medium truncate hidden sm:block">
              {roomInfo?.name || "Live Meeting"}
            </p>
          </div>
        </div>

        {/* Center: Meeting ID, Live Indicator & Participant Count */}
        <div className="flex items-center gap-2">
          {/* Room ID Copy Button */}
          <button
            onClick={handleCopyRoomId}
            title="Click to copy Room ID"
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-mono font-semibold text-slate-300 hover:bg-white/10 hover:border-white/20 transition-all cursor-pointer"
          >
            #{roomId}
            {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} className="text-slate-400" />}
          </button>

          {/* Live Duration Badge */}
          {roomInfo?.status === "live" && (
            <span className="flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-bold text-red-300 uppercase tracking-wider">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
              </span>
              Live
              <span className="font-mono font-semibold text-red-200 normal-case ml-0.5">{elapsedLabel}</span>
            </span>
          )}

          {/* Participant count */}
          <span className="hidden md:flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-300">
            <Users size={14} className="text-blue-400" />
            <span>{totalParticipants}</span>
          </span>
        </div>

        {/* Right: Language Selector & Control Actions */}
        <div className="flex items-center gap-2">
          {/* Target Language Dropdown */}
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs shadow-sm hover:bg-white/10 transition-colors">
            <Globe size={14} className="text-blue-400 shrink-0" />
            <span className="text-slate-400 font-medium hidden lg:inline">I want to hear:</span>
            <select
              value={listeningLanguage}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="bg-transparent font-bold text-blue-300 focus:outline-none cursor-pointer text-xs"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.name} className="bg-slate-900 text-white">
                  {lang.flag} {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
          </div>

          {/* Toggle Translation Sidebar */}
          <button
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? "Collapse Live Translation" : "Expand Live Translation"}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              isSidebarOpen
                ? "bg-blue-600/30 border-blue-500/50 text-blue-200"
                : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <MessageSquare size={14} className="text-blue-400 shrink-0" />
            <span className="hidden sm:inline">Translation</span>
          </button>

          {/* Settings */}
          <button
            onClick={handleOpenSettings}
            title="Room Settings"
            className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:border-white/20 hover:text-white transition-all cursor-pointer"
          >
            <SettingsIcon size={15} />
          </button>

          {/* Fullscreen */}
          <button
            onClick={toggleFullscreen}
            title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
            className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:border-white/20 hover:text-white transition-all cursor-pointer"
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>

          {/* End / Leave Meeting Button */}
          <button
            onClick={handleLeaveOrEndMeeting}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold text-white shadow-md transition-all cursor-pointer ${
              role === "HOST"
                ? "bg-gradient-to-r from-red-600 to-red-500 shadow-red-500/25 hover:shadow-red-500/40 hover:-translate-y-0.5"
                : "bg-white/10 border border-white/15 hover:bg-white/15"
            }`}
          >
            <PhoneOff size={14} />
            <span className="hidden sm:inline">{role === "HOST" ? "End Meeting" : "Leave"}</span>
          </button>
        </div>
      </header>

      {/* ========================================================= */}
      {/* Main Body: Dynamic Participant Stage + Collapsible Sidebar */}
      {/* ========================================================= */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        
        {/* ======================================================= */}
        {/* B. Main Video Stage                                     */}
        {/* ======================================================= */}
        <main className="flex-1 min-w-0 h-full flex flex-col relative overflow-hidden bg-gradient-to-b from-[#0a0f1e] via-[#070b14] to-[#04060d]">
          
          {/* Subtle Ambient Background Gradients */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_30%,rgba(37,99,235,0.06),transparent_80%)]"
          />

          {/* Screen Sharing Banner if Active */}
          {isScreenSharing && (
            <div className="absolute top-4 inset-x-0 flex justify-center z-20 pointer-events-none px-4">
              <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-blue-600/90 backdrop-blur-md px-4 py-1.5 border border-blue-400/30 text-xs font-bold text-white shadow-lg">
                <MonitorUp size={14} className="animate-pulse" />
                <span>You are sharing your screen</span>
                <button
                  onClick={toggleScreenShare}
                  className="ml-2 rounded-md bg-white/20 px-2 py-0.5 text-[11px] font-semibold hover:bg-white/30 transition-colors"
                >
                  Stop
                </button>
              </div>
            </div>
          )}

          {/* Alone in Room Banner */}
          {remoteParticipants.length === 0 && (
            <div className="absolute top-4 inset-x-0 flex justify-center z-20 pointer-events-none px-4">
              <div className="pointer-events-auto flex items-center gap-2.5 rounded-full bg-slate-900/90 backdrop-blur-md px-4 py-1.5 border border-white/15 text-xs text-slate-300 shadow-xl">
                <span className="flex h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
                <span>Waiting for other participants to join</span>
                <button
                  onClick={handleCopyMeetingLink}
                  className="ml-1 text-[11px] font-bold text-blue-400 hover:text-blue-300 underline cursor-pointer"
                >
                  Copy invite link
                </button>
              </div>
            </div>
          )}

          {/* Dynamic Participant Video Grid Stage */}
          <div className="flex-1 min-h-0 w-full h-full p-3 sm:p-5 md:p-6 pb-24 sm:pb-24 flex items-center justify-center overflow-hidden">
            <div className={gridClass}>
              {/* Local Participant Card */}
              <LocalVideoTile
                localVideoRef={localVideoRef}
                user={user}
                isVideoOn={isVideoOn}
                isMicOn={isMicOn}
                listeningLanguage={listeningLanguage}
                isSpeaking={isLocalSpeaking}
                isHandRaised={isHandRaised}
                isHost={role === "HOST"}
                micVolume={micLevel}
              />

              {/* Remote Participant Cards */}
              {remoteParticipants.map((p) => (
                <RemoteVideoTile
                  key={p.socketId || p.userId}
                  participant={p}
                  stream={remoteStreams[p.socketId]}
                  isSpeaking={Boolean(activeSpeaker) && activeSpeaker === (p.name || p.userName)}
                  duckRemoteAudio={aiStatus.status === "PLAYING"}
                  isHandRaised={false}
                />
              ))}
            </div>
          </div>

          {/* Live Closed Caption Overlay (if enabled and recent text exists) */}
          {showCaptions && latestTranscript && (
            <div className="pointer-events-none absolute bottom-24 inset-x-0 flex justify-center px-4 z-20">
              <div className="pointer-events-auto max-w-2xl rounded-2xl bg-black/85 backdrop-blur-md px-4 py-2 border border-white/10 text-center shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200">
                <span className="text-[11px] font-bold text-blue-400">{latestTranscript.senderName}: </span>
                <span className="text-xs font-semibold text-slate-100">"{latestTranscript.translatedText}"</span>
              </div>
            </div>
          )}

          {/* ======================================================= */}
          {/* Floating Bottom Toolbar                                 */}
          {/* ======================================================= */}
          <div className="pointer-events-none absolute inset-x-0 bottom-4 sm:bottom-5 flex justify-center z-30 px-3">
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 rounded-2xl sm:rounded-3xl border border-white/10 bg-slate-900/90 backdrop-blur-2xl px-3 py-2 shadow-2xl shadow-black/60">
              
              {/* Microphone Toggle */}
              <button
                onClick={toggleMic}
                title={isMicOn ? "Mute Microphone" : "Unmute Microphone"}
                className={`relative flex h-11 w-11 items-center justify-center rounded-xl sm:rounded-2xl transition-all duration-200 cursor-pointer ${
                  isMicOn
                    ? isLocalSpeaking
                      ? "bg-emerald-600/30 text-emerald-300 ring-2 ring-emerald-400/80 shadow-[0_0_15px_rgba(52,211,153,0.3)]"
                      : "bg-white/10 text-white hover:bg-white/15"
                    : "bg-red-600 text-white shadow-md shadow-red-500/30 hover:bg-red-700"
                }`}
              >
                {isMicOn ? <Mic size={18} /> : <MicOff size={18} />}
              </button>

              {/* Camera Toggle */}
              <button
                onClick={toggleVideo}
                title={isVideoOn ? "Turn Camera Off" : "Turn Camera On"}
                className={`flex h-11 w-11 items-center justify-center rounded-xl sm:rounded-2xl transition-all duration-200 cursor-pointer ${
                  isVideoOn
                    ? "bg-white/10 text-white hover:bg-white/15"
                    : "bg-red-600 text-white shadow-md shadow-red-500/30 hover:bg-red-700"
                }`}
              >
                {isVideoOn ? <VideoIcon size={18} /> : <VideoOff size={18} />}
              </button>

              <span className="w-px h-6 bg-white/10 mx-0.5" />

              {/* Screen Share Toggle */}
              <button
                onClick={toggleScreenShare}
                title={isScreenSharing ? "Stop Sharing Screen" : "Share Screen"}
                className={`flex h-11 w-11 items-center justify-center rounded-xl sm:rounded-2xl transition-all duration-200 cursor-pointer ${
                  isScreenSharing
                    ? "bg-blue-600 text-white shadow-md shadow-blue-500/30 hover:bg-blue-700"
                    : "bg-white/10 text-white hover:bg-white/15"
                }`}
              >
                <MonitorUp size={18} />
              </button>

              {/* Live Captions Toggle */}
              <button
                onClick={() => setShowCaptions((v) => !v)}
                title={showCaptions ? "Hide Captions" : "Show Captions"}
                className={`hidden sm:flex h-11 w-11 items-center justify-center rounded-xl sm:rounded-2xl transition-all duration-200 cursor-pointer ${
                  showCaptions
                    ? "bg-blue-600/30 text-blue-300 border border-blue-500/40"
                    : "bg-white/10 text-slate-400 hover:bg-white/15 hover:text-white"
                }`}
              >
                <Captions size={18} />
              </button>

              {/* Raise Hand Toggle */}
              <button
                onClick={toggleRaiseHand}
                title={isHandRaised ? "Lower Hand" : "Raise Hand"}
                className={`hidden sm:flex h-11 w-11 items-center justify-center rounded-xl sm:rounded-2xl transition-all duration-200 cursor-pointer ${
                  isHandRaised
                    ? "bg-amber-500 text-white shadow-md shadow-amber-500/30"
                    : "bg-white/10 text-white hover:bg-white/15"
                }`}
              >
                <Hand size={18} />
              </button>

              {/* Translation Sidebar Toggle */}
              <button
                onClick={() => setIsSidebarOpen((v) => !v)}
                title={isSidebarOpen ? "Close Translation Sidebar" : "Open Translation Sidebar"}
                className={`flex h-11 w-11 items-center justify-center rounded-xl sm:rounded-2xl transition-all duration-200 cursor-pointer ${
                  isSidebarOpen
                    ? "bg-blue-600 text-white shadow-md shadow-blue-500/30"
                    : "bg-white/10 text-white hover:bg-white/15"
                }`}
              >
                <MessageSquare size={18} />
              </button>

              {/* More Options Popover */}
              <div className="relative" ref={moreMenuRef}>
                <button
                  onClick={() => setShowMoreMenu((v) => !v)}
                  title="More Options"
                  className={`flex h-11 w-11 items-center justify-center rounded-xl sm:rounded-2xl transition-all duration-200 cursor-pointer ${
                    showMoreMenu ? "bg-white/20 text-white" : "bg-white/10 text-white hover:bg-white/15"
                  }`}
                >
                  <MoreHorizontal size={18} />
                </button>

                {showMoreMenu && (
                  <div className="absolute bottom-full right-0 mb-3 w-56 rounded-2xl border border-white/15 bg-slate-900/95 backdrop-blur-2xl shadow-2xl p-2 animate-in fade-in slide-in-from-bottom-2 duration-150 z-40">
                    <button
                      onClick={handleCopyMeetingLink}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <Link2 size={14} className="text-blue-400" />
                      Copy meeting link
                    </button>
                    <button
                      onClick={() => {
                        setShowMoreMenu(false);
                        handleOpenSettings();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <SettingsIcon size={14} className="text-blue-400" />
                      Room settings
                    </button>
                    <button
                      onClick={() => {
                        setShowMoreMenu(false);
                        toggleFullscreen();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors cursor-pointer sm:hidden"
                    >
                      {isFullscreen ? <Minimize2 size={14} className="text-blue-400" /> : <Maximize2 size={14} className="text-blue-400" />}
                      {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                    </button>
                  </div>
                )}
              </div>

              {/* End/Leave Meeting in Toolbar (Mobile shortcut) */}
              <button
                onClick={handleLeaveOrEndMeeting}
                title={role === "HOST" ? "End Meeting" : "Leave Meeting"}
                className="flex sm:hidden h-11 w-11 items-center justify-center rounded-xl bg-red-600 text-white hover:bg-red-700 transition-colors cursor-pointer ml-1"
              >
                <PhoneOff size={18} />
              </button>

            </div>
          </div>

        </main>

        {/* ======================================================= */}
        {/* C. Live Translation Sidebar (Collapsible)               */}
        {/* ======================================================= */}
        {isSidebarOpen && (
          <aside className="w-full sm:w-[340px] xl:w-[360px] h-full shrink-0 border-l border-white/10 bg-slate-900/95 backdrop-blur-2xl flex flex-col z-20 shadow-2xl transition-all duration-300">
            {/* Sidebar Header */}
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-4 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare size={16} className="text-blue-400 shrink-0" />
                <h2 className="font-extrabold text-sm text-slate-100 tracking-tight">Live Translation</h2>
              </div>
              
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-blue-300 bg-blue-500/15 px-2.5 py-1 rounded-full border border-blue-500/30 shrink-0">
                  🎧 {listeningLanguage}
                </span>
                <button
                  onClick={() => setIsSidebarOpen(false)}
                  title="Collapse Translation Sidebar"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Pipeline Status Indicator Strip */}
            <div className="flex items-center justify-between gap-2 px-5 py-2.5 border-b border-white/10 bg-slate-950/40 shrink-0">
              <StatusIndicator aiStatus={aiStatus} />
              {autoplayBlocked && (
                <button
                  onClick={async () => {
                    const { unlocked } = await unlockAudioOnUserGesture();
                    if (unlocked) {
                      setAutoplayBlocked(false);
                      drainAudioQueueRef.current();
                    }
                  }}
                  className="flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-500/30 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-500/30 transition-all cursor-pointer animate-pulse shrink-0"
                >
                  <Play size={10} />
                  Enable Audio
                </button>
              )}
            </div>

            {/* Translated Logs Feed Content */}
            <div className="flex-1 overflow-y-auto space-y-3 p-4 pr-3 min-h-0">
              {translatedLogs.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500 space-y-3">
                  <div className="relative flex h-14 w-14 items-center justify-center">
                    <span className="absolute inset-0 rounded-full bg-blue-500/10 animate-ping" style={{ animationDuration: "2.5s" }} />
                    <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-blue-500/10 border border-blue-500/20">
                      <Volume2 size={22} className="text-blue-400" />
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-300">No speech yet</p>
                    <p className="text-[11px] text-slate-500 mt-1 max-w-[220px]">
                      Spoken translations will appear here in real time as participants speak.
                    </p>
                  </div>
                </div>
              ) : (
                translatedLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-2xl bg-slate-950/80 border border-white/10 p-3.5 space-y-2 shadow-md animate-in fade-in slide-in-from-bottom-1 duration-200"
                  >
                    <div className="flex items-center justify-between text-[11px] gap-2">
                      <span className="font-extrabold text-slate-200 truncate">
                        {log.senderName} • <span className="text-slate-400 font-normal">{log.speakerLanguage}</span>
                      </span>
                      <span className="font-mono text-slate-500 shrink-0">{log.timestamp}</span>
                    </div>

                    <p className="text-xs text-slate-400 italic">"{log.originalTranscript}"</p>

                    <div className="pt-2 border-t border-white/10 flex items-start justify-between gap-2">
                      <div className="flex items-start gap-1.5 min-w-0">
                        <span className="text-xs text-blue-400 font-bold shrink-0">↓ {log.targetListeningLanguage}:</span>
                        <p className="text-xs font-bold text-blue-300 leading-relaxed">"{log.translatedText}"</p>
                      </div>
                      {log.audioBase64 && (
                        <button
                          onClick={() => playLogAudio(log)}
                          title="Replay Translated Voice"
                          className="shrink-0 flex h-6 w-6 items-center justify-center rounded-full bg-blue-500/15 text-blue-300 hover:bg-blue-500/25 transition-colors cursor-pointer"
                        >
                          <PlayCircle size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Development Test Button */}
            {isDevEnvironment && (
              <div className="p-3 border-t border-white/10 bg-slate-950/30 shrink-0">
                <button
                  onClick={() => handleTestSpeech("This is a test sentence for development purposes only")}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-[11px] font-semibold text-slate-300 hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  🧪 Test Speech (Dev Only)
                </button>
              </div>
            )}
          </aside>
        )}

      </div>
    </div>
  );
}
