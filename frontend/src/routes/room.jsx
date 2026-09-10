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
  AlertCircle,
  Play,
} from "lucide-react";
import { io } from "socket.io-client";
import { useAuth, getAuthToken } from "../context/AuthContext";
import { useRequireAuth } from "../hooks/useRequireAuth";
import { toast } from "sonner";

export const Route = createFileRoute("/room")({
  head: () => ({
    meta: [
      { title: "Live Meeting — LinguaLive AI" },
      { name: "description", content: "Real-time multilingual WebRTC video meeting with AI voice translation." },
    ],
  }),
  component: LiveMeetingRoom,
});

import { LANGUAGES, normalizeLanguage } from "../config/languages";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
  ],
};

function RemoteVideoTile({ participant, stream }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current) {
      if (stream) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch((e) => console.warn("[WebRTC] Remote video play error:", e));
      } else {
        videoRef.current.srcObject = null;
      }
    }
  }, [stream]);

  const pName = participant.name || participant.userName || "Participant";

  return (
    <div className="relative rounded-3xl bg-slate-900 border border-slate-800/90 overflow-hidden min-h-65 flex items-center justify-center shadow-xl">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className={`h-full w-full object-cover transition-opacity duration-300 ${
          stream ? "opacity-100" : "opacity-0"
        }`}
      />

      {!stream && (
        <div className="absolute inset-0 flex flex-col items-center justify-center space-y-2 bg-slate-900">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-purple-600/30 text-2xl font-bold text-purple-300 border border-purple-500/30">
            {pName.charAt(0).toUpperCase()}
          </div>
          <span className="text-xs font-semibold text-slate-300">{pName}</span>
        </div>
      )}

      {/* Participant Label Overlay */}
      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between rounded-xl bg-slate-950/70 backdrop-blur-md px-3 py-1.5 text-xs text-white border border-white/10">
        <span className="font-bold truncate">{pName}</span>
        <span className="rounded-full bg-purple-500/20 text-purple-300 px-2 py-0.5 text-[10px] font-bold border border-purple-400/30">
          🎧 {participant.listeningLanguage || "Telugu"}
        </span>
      </div>
    </div>
  );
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
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [isMediaReady, setIsMediaReady] = useState(false); // Flips true once the mic/camera stream is actually available
  const currentSocketIdRef = useRef(null); // Track current user's socket ID using ref
  const peerConnectionsRef = useRef(new Map());
  const remoteStreamsRef = useRef(new Map());

  // Pipeline Status State Machine
  const [aiStatus, setAiStatus] = useState({
    status: "LISTENING",
    message: "🎤 Listening for speech...",
  });

  const [translatedLogs, setTranslatedLogs] = useState([]);
  
  // Track processed messageIds to prevent duplicates being displayed
  const processedMessagesRef = useRef(new Set());

  const localVideoRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const socketRef = useRef(null);
  const audioContextRef = useRef(null);
  const currentAudioRef = useRef(null); // Track current audio for cleanup

  // Helper to create / get RTCPeerConnection for a remote participant
  const createPeerConnection = (targetSocketId, s) => {
    if (peerConnectionsRef.current.has(targetSocketId)) {
      const existingPc = peerConnectionsRef.current.get(targetSocketId);
      existingPc.close();
      peerConnectionsRef.current.delete(targetSocketId);
    }

    console.log(`[WebRTC] Initializing RTCPeerConnection for socket: ${targetSocketId}`);
    const pc = new RTCPeerConnection(ICE_SERVERS);

    // Add local tracks if available
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, mediaStreamRef.current);
      });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && s) {
        s.emit("webrtc-ice-candidate", {
          toSocketId: targetSocketId,
          candidate: event.candidate,
        });
      }
    };

    pc.ontrack = (event) => {
      console.log(`[WebRTC] Received remote track (${event.track.kind}) from ${targetSocketId}`);
      const stream = event.streams[0] || new MediaStream([event.track]);
      remoteStreamsRef.current.set(targetSocketId, stream);
      setRemoteStreams((prev) => ({ ...prev, [targetSocketId]: stream }));
    };

    pc.onconnectionstatechange = () => {
      console.log(`[WebRTC] Peer ${targetSocketId} connection state: ${pc.connectionState}`);
      if (pc.connectionState === "disconnected" || pc.connectionState === "failed" || pc.connectionState === "closed") {
        remoteStreamsRef.current.delete(targetSocketId);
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

  // Step 0: Fetch Scoped Room Info & Role Permissions from Backend
  useEffect(() => {
    async function fetchRoomDetails() {
      try {
        const res = await fetch(`http://localhost:5000/api/meetings/room-info/${roomId}`, {
          credentials: "include",
        });
        const data = await res.json();
        if (data.success) {
          setRole(data.role || "PARTICIPANT");
          setRoomInfo(data.meeting);
        }
      } catch (err) {
        console.error("Error fetching room info:", err);
      }
    }

    async function startMeetingOnJoin() {
      try {
        const savedCredentials = sessionStorage.getItem(`lingualive-meeting-${roomId}`);
        const password = savedCredentials ? JSON.parse(savedCredentials).password : undefined;
        await fetch("http://localhost:5000/api/meetings/join", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ meetingId: roomId, password, listeningLanguage }),
        });
      } catch (e) {
        console.error("Error starting meeting on room join:", e);
      }
    }

    fetchRoomDetails();
    startMeetingOnJoin();

    // Autoplay Unlock Gesture Listener
    const unlockAudio = () => {
      if (audioContextRef.current && audioContextRef.current.state === "suspended") {
        audioContextRef.current.resume();
      }
      setAutoplayBlocked(false);
    };

    window.addEventListener("click", unlockAudio);
    return () => window.removeEventListener("click", unlockAudio);
  }, [roomId, listeningLanguage]);

  // Step 1: Real Microphone Initialization & Diagnostics
  useEffect(() => {
    async function setupMedia() {
      try {
        console.log("[Mic] Requesting microphone permission...");
        setAiStatus({ status: "MIC_REQUESTING", message: "🎤 Requesting microphone permission..." });

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 1280, height: 720 },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        mediaStreamRef.current = stream;
        setIsMediaReady(true);

        const videoTracks = stream.getVideoTracks();
        const audioTracks = stream.getAudioTracks();

        if (audioTracks.length > 0) {
          const track = audioTracks[0];
          console.log("[Mic] Permission granted");
          console.log(`[Mic] Audio tracks: ${audioTracks.length}`);
          console.log(`[Mic] Track state: ${track.readyState}`);
          console.log(`[Mic] Track enabled: ${track.enabled}`);
          console.log("[Mic] Microphone initialized successfully");

          if (track.readyState === "live" && track.enabled) {
            setAiStatus({ status: "LISTENING", message: "🎤 Listening for speech..." });
          } else {
            console.error("[Mic] ERROR: Track inactive or muted");
            setAiStatus({ status: "ERROR", message: "⚠️ Microphone unavailable" });
          }
        } else {
          console.error("[Mic] ERROR: No audio track found in stream");
          setAiStatus({ status: "ERROR", message: "⚠️ No microphone found" });
        }

        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }

        // Attach tracks to existing peer connections if any
        peerConnectionsRef.current.forEach((pc) => {
          stream.getTracks().forEach((track) => {
            pc.addTrack(track, stream);
          });
        });
      } catch (err) {
        console.error(`[Mic] ERROR: ${err.name} - ${err.message}`);

        if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
          setAiStatus({ status: "ERROR", message: "⚠️ Microphone permission denied" });
        } else if (err.name === "NotFoundError") {
          setAiStatus({ status: "ERROR", message: "⚠️ Microphone device not found" });
        } else {
          setAiStatus({ status: "ERROR", message: `⚠️ Mic error: ${err.message}` });
        }
      }
    }

    setupMedia();

    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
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
  }, []);

  // Step 2: Setup Socket.IO Connection & Signal Handlers
  useEffect(() => {
    // Get token from localStorage or cookies for Socket.IO authentication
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
    
    const s = io("http://localhost:5000", { 
      withCredentials: true,
      auth: { token } // Send token for Socket.IO authentication
    });
    socketRef.current = s;
    setSocket(s);

    console.log("[Socket] 🔗 Connecting to backend...");

    s.on("connect", () => {
      console.log("[Socket] ✅ Connected to server. Socket ID:", s.id);
      currentSocketIdRef.current = s.id; // Store current socket ID for validation
      s.emit("join-room", {
        roomId,
        userId: user?.id || user?._id || socketRef.current?.id || "usr_guest",
        userName: user?.name || "Participant",
        listeningLanguage,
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

    // WebRTC Signaling Handlers
    s.on("user-joined-webrtc", async ({ socketId, userName, name }) => {
      if (socketId === s.id) return;
      console.log(`[WebRTC] User joined (${name || userName}, socket: ${socketId}), initiating offer...`);
      try {
        const pc = createPeerConnection(socketId, s);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        s.emit("webrtc-offer", { toSocketId: socketId, offer });
      } catch (err) {
        console.error("[WebRTC] Error creating offer for new participant:", err);
      }
    });

    s.on("webrtc-offer", async ({ fromSocketId, offer }) => {
      if (fromSocketId === s.id) return;
      console.log(`[WebRTC] Received offer from ${fromSocketId}, creating answer...`);
      try {
        const pc = createPeerConnection(fromSocketId, s);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        s.emit("webrtc-answer", { toSocketId: fromSocketId, answer });
      } catch (err) {
        console.error("[WebRTC] Error handling offer:", err);
      }
    });

    s.on("webrtc-answer", async ({ fromSocketId, answer }) => {
      console.log(`[WebRTC] Received answer from ${fromSocketId}`);
      try {
        const pc = peerConnectionsRef.current.get(fromSocketId);
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
        }
      } catch (err) {
        console.error("[WebRTC] Error setting remote description from answer:", err);
      }
    });

    s.on("webrtc-ice-candidate", async ({ fromSocketId, candidate }) => {
      try {
        const pc = peerConnectionsRef.current.get(fromSocketId);
        if (pc && candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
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
    });

    s.on("translated-speech-delivered", (data) => {
      // CRITICAL: Prevent duplicate messages by tracking messageId
      if (processedMessagesRef.current.has(data.messageId)) {
        console.warn(`[DEDUPLICATE] Ignoring duplicate messageId=${data.messageId}`);
        return;
      }
      
      // Mark this message as processed
      processedMessagesRef.current.add(data.messageId);
      
      // Keep only last 50 processed message IDs to prevent memory leak
      if (processedMessagesRef.current.size > 50) {
        const toDelete = Array.from(processedMessagesRef.current)[0];
        processedMessagesRef.current.delete(toDelete);
      }

      console.log(`\n════════════════════════════════════════`);
      console.log(`[RECEIVED] translated-speech-delivered`);
      console.log(`  messageId=${data.messageId}`);
      console.log(`  utteranceId=${data.utteranceId}`);
      console.log(`  speaker=${data.senderName}`);
      console.log(`  senderSocketId=${data.senderSocketId}`);
      console.log(`  mySocketId=${currentSocketIdRef.current}`);
      console.log(`  original="${data.originalTranscript}"`);
      console.log(`  target_lang=${data.targetListeningLanguage}`);
      console.log(`  translated="${data.translatedText}"`);
      console.log(`  audioSize=${Math.round((data.audioBase64?.length || 0) / 1024)}KB`);
      console.log(`════════════════════════════════════════\n`);

      // CRITICAL: Validate that this audio is intended for the current user
      // The backend routes to specific sockets, but we double-check here
      // Also ensure we're not the speaker (backend should handle this, but safety check)
      if (data.senderSocketId === currentSocketIdRef.current) {
        console.warn(`[AUDIO SKIP] ❌ This audio is from the current user (speaker). Skipping playback.`);
        console.warn(`[AUDIO SKIP] Speaker socketId: ${data.senderSocketId} === My socketId: ${currentSocketIdRef.current}`);
        return;
      }

      console.log(`[AUDIO VALIDATION] ✅ Audio is from another participant. Safe to play.`);

      console.log("[TTS] Audio generated for:", data.targetListeningLanguage);
      console.log("[TTS] Speaking:", data.translatedText);

      const newLog = {
        id: Math.random().toString(36).substring(2, 9),
        messageId: data.messageId,                  // Add messageId for tracking
        utteranceId: data.utteranceId,              // Add utteranceId for grouping
        senderName: data.senderName,
        speakerLanguage: data.speakerLanguage || "English",
        originalTranscript: data.originalTranscript,
        translatedText: data.translatedText,
        targetListeningLanguage: data.targetListeningLanguage,
        audioBase64: data.audioBase64,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setTranslatedLogs((prev) => [newLog, ...prev]);

      // Autoplay translated audio
      if (data.audioBase64) {
        try {
          // Clean up previous audio if exists
          if (currentAudioRef.current) {
            currentAudioRef.current.pause();
            currentAudioRef.current.currentTime = 0;
            currentAudioRef.current = null;
          }

          const audioUrl = `data:${data.mimeType || "audio/mp3"};base64,${data.audioBase64}`;
          const audio = new Audio(audioUrl);
          audio.volume = 0.9;
          currentAudioRef.current = audio;

          console.log(`[AUDIO PLAY] Playing ${Math.round(data.audioBase64.length / 1024)}KB audio for ${data.targetListeningLanguage}`);
          setAiStatus({ status: "PLAYING", message: "🔊 Playing translated audio..." });

          audio.play()
            .then(() => {
              console.log("[AUDIO] ✅ Audio playback started");
              setAutoplayBlocked(false);
            })
            .catch((e) => {
              console.warn("[AUDIO] ❌ Autoplay blocked by browser policy:", e.message);
              setAutoplayBlocked(true);
            });

          audio.onended = () => {
            console.log("[AUDIO] Playback finished, returning to listening mode");
            setAiStatus({ status: "LISTENING", message: "🎤 Listening for speech..." });
            currentAudioRef.current = null;
          };

          audio.onerror = (e) => {
            console.error("[AUDIO] Playback error:", e);
            currentAudioRef.current = null;
          };
        } catch (err) {
          console.error("[AUDIO] Failed to play audio:", err);
          currentAudioRef.current = null;
        }
      }
    });

    return () => {
      s.disconnect();
    };
  }, [roomId, user, listeningLanguage]);

  // Step 3: Audio MediaRecorder Capture Loop
  useEffect(() => {
    if (!socket || !mediaStreamRef.current || !isMicOn) return;

    const audioTracks = mediaStreamRef.current.getAudioTracks();
    if (audioTracks.length === 0 || !audioTracks[0].enabled) return;

    let intervalId = null;

    try {
      const audioStream = new MediaStream();
      audioTracks.forEach((track) => audioStream.addTrack(track));

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";

      const mediaRecorder = new MediaRecorder(audioStream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (!event.data || event.data.size === 0 || !isMicOn) return;

        if (!socketRef.current) return;

        const reader = new FileReader();
        reader.readAsDataURL(event.data);
        reader.onloadend = () => {
          const base64Data = reader.result.split(",")[1];
          if (base64Data && base64Data.length > 500) {
            console.log(`\n[AUDIO CAPTURE] Sending ${Math.round(base64Data.length / 1024)}KB audio chunk`);
            console.log(`  mimeType=${mimeType}`);
            console.log(`  size=${event.data.size} bytes`);
            console.log(`  isMicOn=${isMicOn}`);
            socketRef.current.emit("speech-audio-chunk", {
              roomId,
              audioBase64: base64Data,
              mimeType,
            });
          }
        };
      };

      mediaRecorder.start();

      intervalId = setInterval(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
          try {
            mediaRecorderRef.current.stop();
            if (isMicOn) mediaRecorderRef.current.start();
          } catch (err) {
            console.error("[MediaRecorder] Restart error:", err);
          }
        }
      }, 3000);
    } catch (err) {
      console.error("[MediaRecorder] Setup error:", err);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch (e) {
          console.error("Error stopping media recorder:", e);
        }
      }
    };
  }, [socket, isMicOn, roomId, isMediaReady]);

  const handleLanguageChange = (newLang) => {
    setListeningLanguage(newLang);
    if (socketRef.current) {
      console.log("[Language] Target listening language changed to:", newLang);
      socketRef.current.emit("change-listening-language", { roomId, listeningLanguage: newLang });
    }
  };

  const toggleMic = () => {
    if (mediaStreamRef.current) {
      const audioTrack = mediaStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        const nextState = !isMicOn;
        audioTrack.enabled = nextState;
        setIsMicOn(nextState);

        if (!nextState) {
          console.log("[Mic] Track enabled: false (Muted)");
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
            try {
              mediaRecorderRef.current.stop();
            } catch (e) {}
          }
          setAiStatus({ status: "MUTED", message: "🔇 Microphone muted" });
        } else {
          console.log("[Mic] Track enabled: true (Listening)");
          setAiStatus({ status: "LISTENING", message: "🎤 Listening for speech..." });
        }
      }
    }
  };

  const toggleVideo = () => {
    if (mediaStreamRef.current) {
      const videoTrack = mediaStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !isVideoOn;
        setIsVideoOn(!isVideoOn);
      }
    }
  };

  const handleTestSpeech = (sampleText) => {
    // Only allow test speech in development environment
    if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      toast.error("Test mode is only available in development environment");
      return;
    }

    if (socketRef.current) {
      console.log(`\n[TEST BUTTON] ⚠️ USER TRIGGERED TEST SPEECH`);
      console.log(`[TEST BUTTON] Text: "${sampleText}"`);
      console.log(`[TEST BUTTON] This bypasses real microphone audio and sends text directly`);
      console.log(`[TEST BUTTON] ONLY for development testing - not production speech`);
      setAiStatus({ status: "PROCESSING", message: "🧪 Processing TEST speech prompt (not real audio)..." });
      socketRef.current.emit("speech-audio-chunk", {
        roomId,
        textPrompt: sampleText,  // NOTE: No audioBase64, just text for testing
        utteranceId: `test_${Date.now()}`, // Mark as test utterance
      });
    }
  };

  const handleLeaveOrEndMeeting = async () => {
    try {
      const endpoint = role === "HOST" ? "http://localhost:5000/api/meetings/end" : "http://localhost:5000/api/meetings/end";
      await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ meetingId: roomId }),
      });
    } catch (e) {
      console.error("Error leaving room:", e);
    }
    navigate({ to: "/meetings" });
  };

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
      {/* Top Header */}
      <header className="border-b border-slate-800/80 bg-slate-900/90 px-6 py-3.5 flex items-center justify-between backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white font-bold shadow-md shadow-blue-500/20">
            <Radio size={18} className="animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-extrabold text-sm text-slate-100">LinguaLive AI Room</h1>
              {role === "HOST" && (
                <span className="rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                  HOST
                </span>
              )}
            </div>
            {role === "HOST" ? (
              <p className="text-[11px] font-mono text-slate-400">
                ID: #{roomId} {roomInfo?.hostName ? `• Host: ${roomInfo.hostName}` : ""}
              </p>
            ) : (
              <p className="text-[11px] text-slate-400 font-medium">Real-Time Multilingual Translation Active</p>
            )}
          </div>
        </div>

        {/* Header Right: Language Selector & Leave/End Action */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs">
            <Globe size={14} className="text-blue-400 shrink-0" />
            <span className="text-slate-400 font-medium hidden sm:inline">I want to hear:</span>
            <select
              value={listeningLanguage}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="bg-transparent font-bold text-blue-400 focus:outline-none cursor-pointer text-xs"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.name} className="bg-slate-900 text-white">
                  {lang.flag} {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handleLeaveOrEndMeeting}
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-md transition-all cursor-pointer ${
              role === "HOST"
                ? "bg-red-600 shadow-red-500/20 hover:bg-red-700"
                : "bg-slate-800 border border-slate-700 hover:bg-slate-700"
            }`}
          >
            <PhoneOff size={14} />
            {role === "HOST" ? "End Meeting" : "Leave Meeting"}
          </button>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 p-4 md:p-6 gap-6 overflow-hidden">
        {/* Left Side: Video Cards & Pipeline Status (2 Cols) */}
        <div className="lg:col-span-2 space-y-4 flex flex-col justify-between">
          {/* Participant Video Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
            {/* Local User Video */}
            <div className="relative rounded-3xl bg-slate-900 border border-slate-800/90 overflow-hidden min-h-65 flex items-center justify-center group shadow-xl">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover transition-opacity duration-300 ${
                  isVideoOn ? "opacity-100" : "opacity-0"
                }`}
              />

              {!isVideoOn && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 text-slate-500 space-y-2">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-800 text-2xl font-bold text-slate-300">
                    {(user?.name || "P").charAt(0).toUpperCase()}
                  </div>
                  <span className="text-xs font-semibold text-slate-400">Camera Off</span>
                </div>
              )}

              {/* User Label Overlay */}
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between rounded-xl bg-slate-950/70 backdrop-blur-md px-3 py-1.5 text-xs text-white border border-white/10">
                <span className="font-bold flex items-center gap-1.5 truncate">
                  {user?.name || "You"} (You)
                </span>

                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-blue-500/20 text-blue-300 px-2 py-0.5 text-[10px] font-bold border border-blue-400/30">
                    🎧 {listeningLanguage}
                  </span>
                  {isMicOn ? (
                    <span className="flex h-2 w-2 rounded-full bg-emerald-500" />
                  ) : (
                    <MicOff size={13} className="text-red-400" />
                  )}
                </div>
              </div>
            </div>

            {/* Remote Participants or Waiting State */}
            {participants.filter(
              (p) =>
                p.socketId !== (currentSocketIdRef.current || socket?.id) &&
                String(p.userId) !== String(user?.id || user?._id)
            ).length > 0 ? (
              participants
                .filter(
                  (p) =>
                    p.socketId !== (currentSocketIdRef.current || socket?.id) &&
                    String(p.userId) !== String(user?.id || user?._id)
                )
                .map((p) => (
                  <RemoteVideoTile
                    key={p.socketId || p.userId}
                    participant={p}
                    stream={remoteStreams[p.socketId]}
                  />
                ))
            ) : (
              <div className="rounded-3xl bg-slate-900/60 border border-slate-800/80 p-6 flex flex-col items-center justify-center text-center space-y-3 text-slate-500">
                <Users size={32} className="text-slate-600" />
                <div>
                  <p className="font-extrabold text-sm text-slate-300">Waiting for other participants...</p>
                  <p className="text-xs text-slate-500 mt-1 max-w-xs">
                    Share Meeting ID <strong className="font-mono text-blue-400">#{roomId}</strong> for others to join.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* AI Pipeline Status Card */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-linear-to-br from-blue-600 to-indigo-600 text-white shadow-md">
                <Sparkles size={18} className="animate-spin-slow" />
              </div>
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-400">
                  REAL-TIME AI PIPELINE
                </span>
                <p className="text-xs font-bold text-slate-100 flex items-center gap-2 mt-0.5">
                  {aiStatus.message}
                </p>
              </div>
            </div>

            {/* Test Prompts / Autoplay Alert */}
            <div className="flex items-center gap-2">
              {autoplayBlocked && (
                <button
                  onClick={() => {
                    if (audioContextRef.current) audioContextRef.current.resume();
                    setAutoplayBlocked(false);
                  }}
                  className="flex items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-500/30 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/30 transition-all cursor-pointer animate-pulse"
                >
                  <Play size={12} />
                  Click to enable audio
                </button>
              )}

              <button
                onClick={() => handleTestSpeech("This is a test sentence for development purposes only")}
                className="rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-700 transition-colors cursor-pointer"
              >
                🧪 Test Speech (Dev Only)
              </button>
            </div>
          </div>
        </div>

        {/* Right Side: Live Translated Feed */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-5 flex flex-col justify-between shadow-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <MessageSquare size={16} className="text-blue-400" />
              <h2 className="font-extrabold text-sm text-slate-100">Live Translated Feed</h2>
            </div>
            <span className="text-[11px] font-bold text-blue-400 bg-blue-500/10 px-2.5 py-1 rounded-full border border-blue-500/20">
              Listening: {listeningLanguage}
            </span>
          </div>

          {/* Transcript Feed Content */}
          <div className="flex-1 overflow-y-auto space-y-3.5 pr-1 max-h-115">
            {translatedLogs.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500 space-y-2">
                <Volume2 size={32} className="text-slate-700" />
                <p className="text-xs font-medium text-slate-400">
                  Spoken translation audio will appear here in real time.
                </p>
                <p className="text-[11px] text-slate-600">
                  Speak into your mic or click test speech prompt above.
                </p>
              </div>
            ) : (
              translatedLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-2xl bg-slate-950 border border-slate-800/80 p-3.5 space-y-2 shadow-md animate-in fade-in zoom-in-95 duration-200"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-extrabold text-slate-200">
                      {log.senderName} • <span className="text-slate-400 font-normal">{log.speakerLanguage} (Detected)</span>
                    </span>
                    <span className="font-mono text-slate-500">{log.timestamp}</span>
                  </div>

                  <p className="text-xs text-slate-400 italic">"{log.originalTranscript}"</p>

                  <div className="pt-1.5 border-t border-slate-800/60 flex items-start gap-2">
                    <span className="text-xs text-blue-400 font-bold shrink-0">↓ {log.targetListeningLanguage}</span>
                    <p className="text-xs font-bold text-blue-300 leading-relaxed">
                      "{log.translatedText}"
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Bottom Floating Control Bar */}
          <div className="border-t border-slate-800 pt-3 flex items-center justify-center gap-3">
            <button
              onClick={toggleMic}
              className={`flex items-center gap-2 rounded-2xl px-5 py-2.5 text-xs font-bold transition-all shadow-md cursor-pointer ${
                isMicOn
                  ? "bg-blue-600 text-white shadow-blue-500/20 hover:bg-blue-700"
                  : "bg-red-600/90 text-white shadow-red-500/20 hover:bg-red-600"
              }`}
            >
              {isMicOn ? <Mic size={16} /> : <MicOff size={16} />}
              {isMicOn ? "Mic ON" : "Mic OFF"}
            </button>

            <button
              onClick={toggleVideo}
              className={`flex items-center gap-2 rounded-2xl px-5 py-2.5 text-xs font-bold transition-all border shadow-md cursor-pointer ${
                isVideoOn
                  ? "bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
                  : "bg-red-600/90 border-red-500 text-white hover:bg-red-600"
              }`}
            >
              {isVideoOn ? <VideoIcon size={16} /> : <VideoOff size={16} />}
              {isVideoOn ? "Camera ON" : "Camera OFF"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
