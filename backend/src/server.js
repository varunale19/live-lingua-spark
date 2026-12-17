import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import { connectDB } from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import meetingRoutes from "./routes/meetingRoutes.js";
import contactRoutes from "./routes/contactRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";

import {
  translateWithGemini,
  transcribeAudioWithGemini,
  resolveMatrixLanguage,
} from "./services/geminiService.js";
import { tryNormalizeLanguage } from "./config/languages.js";
import { generateElevenLabsVoice } from "./services/elevenlabsService.js";
import { MeetingParticipant } from "./models/MeetingParticipant.js";
import { User } from "./models/User.js";
import {
  startReminderScheduler,
  stopReminderScheduler,
  markUserJoinedForReminders,
} from "./services/reminderScheduler.js";

dotenv.config();

// Connect MongoDB
connectDB();

const app = express();
app.set("trust proxy", 1);
const httpServer = createServer(app);

const PORT = process.env.PORT || 5000;

function getAllowedOrigins() {
  const configuredOrigins = (process.env.FRONTEND_URL || "")
    .split(",")
    .map((u) => u.trim().replace(/\/$/, ""))
    .filter(Boolean);

  return [
    "http://localhost:5173",
    "http://localhost:8080",
    "http://localhost:8081",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:8080",
    "http://127.0.0.1:8081",
    ...configuredOrigins,
  ];
}

// Dynamic CORS configuration - allow only specific origins
const corsOptions = {
  origin: (origin, callback) => {
    const allowedOrigins = getAllowedOrigins();

    // Allow requests with no origin (like mobile apps, Postman, etc.)
    if (!origin) {
      callback(null, true);
      return;
    }

    const cleanOrigin = origin.replace(/\/$/, "");
    if (allowedOrigins.includes(cleanOrigin)) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Blocked request from unauthorized origin: ${origin}`);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
};

app.use(cors(corsOptions));
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));
app.use(cookieParser());

// Mount API Routes
app.use("/api/auth", authRoutes);
app.use("/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/meetings", meetingRoutes);
app.use("/api/contacts", contactRoutes);
app.use("/api/notifications", notificationRoutes);

// Health Check API
app.get("/api/health", (req, res) => {
  const readyStates = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  const dbState = readyStates[mongoose.connection.readyState] || "unknown";
  const isDbConnected = mongoose.connection.readyState === 1;
  const httpStatus = isDbConnected || process.env.NODE_ENV !== "production" ? 200 : 503;

  res.status(httpStatus).json({
    status: isDbConnected ? "online" : "degraded",
    service: "LinguaLive AI Backend Server (Node.js/Express)",
    version: "1.0.0",
    database: dbState,
    dbConnected: isDbConnected,
    hasDeepgram: Boolean(process.env.DEEPGRAM_API_KEY),
    hasGemini: Boolean(process.env.GEMINI_API_KEY),
    hasElevenLabs: Boolean(process.env.ELEVENLABS_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

// Memory map for active WebRTC rooms & participant state
const roomsMap = new Map();

// Global message ID counter to ensure absolute uniqueness
let globalMessageCounter = 0;
let globalUtteranceCounter = 0;

// Rate limiting for audio chunks per socket (allow up to 120 chunks/min for continuous ~2.5-3s audio streaming)
const audioChunkRateLimit = new Map();
const MAX_AUDIO_CHUNKS_PER_MINUTE = 120;

// Per-speaker FIFO processing queues & intelligent transcript buffers
const socketProcessingQueues = new Map();
const pendingTranscriptBuffers = new Map(); // socket.id -> { text, lang, langCode, confidence, segmentCount, timer, firstChunkAt, lastChunkAt, roomId, speaker }
const activeSpeechSockets = new Map(); // socket.id -> { speaking: boolean, updatedAt: number }
const lastDeliveredTranscripts = new Map(); // socket.id -> { text, at }
const PAUSE_FLUSH_DELAY_MS = 700;
const CONTINUOUS_FLUSH_DELAY_MS = 2800;
const PENDING_TRANSCRIPT_MAX_DURATION_MS = 16000;
const PENDING_TRANSCRIPT_MAX_SEGMENTS = 4;
const SENTENCE_END_REGEX = /[.!?…।؟]["')\]]*$/;

/**
 * Merges consecutive continuous-speech transcripts while removing 1..4 overlapping boundary words
 * caused by acoustic overlap across VAD segments (preserving non-Latin/Unicode word boundaries).
 */
function mergeTranscriptSegments(existingText, nextText) {
  const prev = (existingText || "").trim();
  const next = (nextText || "").trim();
  if (!prev) return next;
  if (!next) return prev;

  const prevWords = prev.split(/\s+/);
  const nextWords = next.split(/\s+/);
  const normalizeWord = (w) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

  const maxOverlap = Math.min(4, prevWords.length, nextWords.length);
  for (let k = maxOverlap; k >= 1; k--) {
    let matched = true;
    for (let i = 0; i < k; i++) {
      const pw = normalizeWord(prevWords[prevWords.length - k + i]);
      const nw = normalizeWord(nextWords[i]);
      if (!pw || pw !== nw) {
        matched = false;
        break;
      }
    }
    if (matched) {
      const remainder = nextWords.slice(k).join(" ").trim();
      return remainder ? `${prev} ${remainder}` : prev;
    }
  }

  return `${prev} ${next}`;
}

function enqueueSocketTask(socketId, taskFn) {
  const prev = socketProcessingQueues.get(socketId) || Promise.resolve();
  const next = prev
    .then(() => taskFn())
    .catch((err) => {
      console.error(`[Queue Error] socketId=${socketId}:`, err?.message || err);
    });
  socketProcessingQueues.set(socketId, next);
  return next;
}

/**
 * Computes RMS energy of a 16-bit PCM WAV buffer (returns null if not standard PCM WAV).
 */
function computeWavPcmRms(buffer) {
  if (!buffer || buffer.length < 48) return null;
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    return null;
  }
  const sampleCount = Math.floor((buffer.length - 44) / 2);
  if (sampleCount <= 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < sampleCount; i++) {
    const sample = buffer.readInt16LE(44 + i * 2) / 32768;
    sumSq += sample * sample;
  }
  return Math.sqrt(sumSq / sampleCount);
}

// Utility function to generate guaranteed unique IDs
function generateUniqueUtteranceId() {
  globalUtteranceCounter++;
  return `utt_${Date.now()}_${globalUtteranceCounter}_${Math.random().toString(36).substring(2, 7)}`;
}

function generateUniqueMessageId() {
  globalMessageCounter++;
  return `msg_${Date.now()}_${globalMessageCounter}_${Math.random().toString(36).substring(2, 7)}`;
}

// Socket.IO for WebRTC Signaling & Real-Time AI Pipeline
const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => {
      const allowedOrigins = getAllowedOrigins();

      if (!origin) {
        callback(null, true);
        return;
      }

      const cleanOrigin = origin.replace(/\/$/, "");
      if (allowedOrigins.includes(cleanOrigin)) {
        callback(null, true);
      } else {
        console.warn(`[Socket.IO CORS] Blocked connection from unauthorized origin: ${origin}`);
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
    methods: ["GET", "POST"],
  },
});

app.set("io", io);

// Socket.IO authentication middleware
io.use(async (socket, next) => {
  try {
    let token = socket.handshake.auth?.token;
    if (!token && socket.handshake.headers?.cookie) {
      const match = socket.handshake.headers.cookie.match(/(?:^|;\s*)token=([^;]+)/);
      if (match) token = decodeURIComponent(match[1]);
    }
    if (!token && socket.handshake.headers?.authorization?.startsWith("Bearer ")) {
      token = socket.handshake.headers.authorization.split(" ")[1];
    }
    
    if (!token) {
      console.warn(`[Socket.IO Auth] No token provided for socket ${socket.id}`);
      return next(new Error('Authentication error: No token provided'));
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      console.error('[Socket.IO Auth] JWT_SECRET not configured');
      return next(new Error('Server configuration error'));
    }

    const decoded = jwt.verify(token, secret);
    const user = await User.findById(decoded.userId);
    
    if (!user) {
      console.warn(`[Socket.IO Auth] User not found for socket ${socket.id}`);
      return next(new Error('Authentication error: User not found'));
    }

    socket.user = user;
    socket.userId = user._id.toString();
    next();
  } catch (error) {
    console.error(`[SOCKET] Authentication failed for socketId: ${socket.id}`);
    next(new Error('Authentication error: Invalid token'));
  }
});

io.on("connection", (socket) => {
  if (socket.userId) {
    console.log(`[SOCKET]\nconnected\nsocketId: ${socket.id}\nauthenticatedUserId: ${socket.userId}`);
    const personalRoom = `user:${socket.userId}`;
    socket.join(personalRoom);
    console.log(`[SOCKET] user room joined: ${personalRoom}`);
    console.log(`[SOCKET] user room socket count: ${io.sockets.adapter.rooms.get(personalRoom)?.size || 0}`);
  } else {
    console.log(`[SOCKET]\nconnected\nsocketId: ${socket.id}\nauthenticatedUserId: unauthenticated`);
  }

  // 1. JOIN ROOM & BROADCAST PARTICIPANT LIST
  socket.on("join-room", async ({ roomId, userId, userName, listeningLanguage, password }) => {
    const cleanRoomId = roomId.trim();
    let isHost = false;

    if (listeningLanguage && !tryNormalizeLanguage(listeningLanguage)) {
      socket.emit("error", { message: `Unsupported listening language: ${listeningLanguage}` });
      return;
    }

    const resolvedJoinLang =
      tryNormalizeLanguage(listeningLanguage)?.name ||
      tryNormalizeLanguage(socket.user?.listeningLanguage)?.name ||
      "English";

    // Validate meeting exists in database
    try {
      const { Meeting } = await import("./models/Meeting.js");
      const meeting = await Meeting.findOne({ meetingId: cleanRoomId });
      
      if (!meeting) {
        console.warn(`[Room Join] Meeting not found: ${cleanRoomId}`);
        socket.emit("error", { message: "Meeting not found" });
        return;
      }

      if (meeting.status === "completed" || meeting.status === "cancelled") {
        console.warn(`[Room Join] Meeting is ${meeting.status}: ${cleanRoomId}`);
        socket.emit("error", { message: `Meeting is ${meeting.status}` });
        return;
      }

      isHost = String(meeting.hostId) === socket.userId;
      const isInvitedOrParticipant =
        (Array.isArray(meeting.invitedParticipantIds) && meeting.invitedParticipantIds.some((p) => String(p) === socket.userId)) ||
        (Array.isArray(meeting.participantIds) && meeting.participantIds.some((p) => String(p) === socket.userId));

      const isAuthorized = isHost || isInvitedOrParticipant;

      if (meeting.meetingPasswordHash && !isAuthorized) {
        if (!password || !(await bcrypt.compare(password.trim(), meeting.meetingPasswordHash))) {
          console.warn(`[Room Join] Invalid password for ${cleanRoomId} from socket ${socket.id}`);
          socket.emit("error", { message: "Incorrect meeting password", requiresPassword: true });
          return;
        }
      }

      if (meeting.status === "upcoming" || meeting.status === "scheduled") {
        meeting.status = "live";
        meeting.startedAt ||= new Date();
        await meeting.save();
      }

      // Add to participantIds if joined with valid password
      if (!meeting.participantIds.some((p) => String(p) === socket.userId)) {
        meeting.participantIds.push(socket.userId);
        await meeting.save();
      }

      await MeetingParticipant.findOneAndUpdate(
        { userId: socket.userId, meetingId: cleanRoomId },
        {
          $set: {
            userId: socket.userId,
            meetingId: cleanRoomId,
            listeningLanguage: resolvedJoinLang,
            role: isHost ? "host" : "participant",
            invitationStatus: isHost ? "host" : "joined",
            hasJoined: true,
            joinedAt: new Date(),
            leftAt: null,
          },
        },
        { upsert: true, setDefaultsOnInsert: true }
      );

      await markUserJoinedForReminders(meeting._id, socket.userId);
    } catch (err) {
      console.error("[Room Join] Error validating meeting:", err);
      socket.emit("error", { message: "Error validating meeting" });
      return;
    }

    socket.join(cleanRoomId);

    const userLang = resolvedJoinLang;
    const displayName = socket.user?.name || userName || "Participant";
    const canonicalUserId = String(socket.userId || userId || socket.id);

    const participant = {
      socketId: socket.id,
      userId: canonicalUserId,
      userName: displayName,
      name: displayName,
      listeningLanguage: userLang,
      isHost: isHost,
    };

    let participantsList = roomsMap.get(cleanRoomId) || [];
    participantsList = participantsList.filter((p) => p.socketId !== socket.id);
    participantsList.push(participant);
    roomsMap.set(cleanRoomId, participantsList);

    console.log(`\n[ROOM]`);
    console.log(`meetingId = ${cleanRoomId}`);
    console.log(`userId = ${canonicalUserId}`);
    console.log(`userName = ${displayName}`);
    console.log(`joined = true`);
    console.log(`totalParticipants = ${participantsList.length}\n`);

    io.to(cleanRoomId).emit("room-participants-updated", participantsList);
    socket.to(cleanRoomId).emit("user-joined-webrtc", {
      socketId: socket.id,
      userId: canonicalUserId,
      userName: displayName,
      name: displayName,
      listeningLanguage: userLang,
    });
  });

  // 2. CHANGE LISTENING LANGUAGE DURING MEETING
  socket.on("change-listening-language", async ({ roomId, listeningLanguage }) => {
    if (!roomId || !listeningLanguage) return;
    const cleanRoomId = roomId.trim();
    const normalizedLang = tryNormalizeLanguage(listeningLanguage);
    if (!normalizedLang) {
      socket.emit("error", { message: `Unsupported listening language: ${listeningLanguage}` });
      return;
    }
    const canonicalLang = normalizedLang.name;
    let participantsList = roomsMap.get(cleanRoomId) || [];

    participantsList = participantsList.map((p) => {
      if (p.socketId === socket.id) {
        return { ...p, listeningLanguage: canonicalLang };
      }
      return p;
    });

    roomsMap.set(cleanRoomId, participantsList);
    console.log(`[Room ${cleanRoomId}] Socket ${socket.id} updated listening language to ${canonicalLang}`);

    const targetUser = participantsList.find((p) => p.socketId === socket.id);
    if (targetUser && targetUser.userId) {
      try {
        await MeetingParticipant.findOneAndUpdate(
          { userId: targetUser.userId, meetingId: cleanRoomId },
          { listeningLanguage: canonicalLang },
          { upsert: true }
        );
      } catch (err) {
        console.error("Error updating participant language:", err);
      }
    }

    io.to(cleanRoomId).emit("room-participants-updated", participantsList);
  });

  // 3. WebRTC PEER SIGNALING
  socket.on("webrtc-offer", ({ toSocketId, offer }) => {
    io.to(toSocketId).emit("webrtc-offer", { fromSocketId: socket.id, offer });
  });

  socket.on("webrtc-answer", ({ toSocketId, answer }) => {
    io.to(toSocketId).emit("webrtc-answer", { fromSocketId: socket.id, answer });
  });

  socket.on("webrtc-ice-candidate", ({ toSocketId, candidate }) => {
    io.to(toSocketId).emit("webrtc-ice-candidate", { fromSocketId: socket.id, candidate });
  });

  // 4. REAL-TIME AI PIPELINE: Audio Speech Chunk -> Gemini STT & Lang ID -> Buffering -> Gemini Translation -> TTS -> Recipient Delivery
  async function deliverFinalUtterance({
    socketId,
    cleanRoomId,
    currentUtteranceId,
    speakerId,
    speakerName,
    speakerListeningLanguage,
    rawTranscript,
    detectedSpokenLang,
    detectedConfidence = "high",
    utteranceStartAt,
  }) {
    const cleanText = (rawTranscript || "").trim();
    if (!cleanText) return;

    // Deduplicate identical consecutive transcripts arriving back-to-back within 2.5s
    const lastDelivered = lastDeliveredTranscripts.get(socketId);
    if (
      lastDelivered &&
      lastDelivered.text === cleanText.toLowerCase() &&
      Date.now() - lastDelivered.at < 2500
    ) {
      console.log(
        `[STT RESULT] utteranceId=${currentUtteranceId} speakerId=${speakerId} skipped=duplicate_transcript`
      );
      return;
    }
    lastDeliveredTranscripts.set(socketId, { text: cleanText.toLowerCase(), at: Date.now() });

    const participantsList = roomsMap.get(cleanRoomId) || [];

    // Step B: Broadcast speech detected banner to room
    io.to(cleanRoomId).emit("ai-translation-status", {
      status: "SPEECH_DETECTED",
      speakerName,
      rawTranscript: cleanText,
      detectedLanguage: detectedSpokenLang,
      utteranceId: currentUtteranceId,
      message: `🗣️ Speech detected (${detectedSpokenLang}): "${cleanText}"`,
    });

    // Step C: Determine recipients — deliver to ALL room participants in their own selected listeningLanguage
    const otherParticipants = participantsList.filter((p) => p.socketId !== socketId);
    const isSoloSpeaker = otherParticipants.length === 0;

    const speakerResolvedLang = tryNormalizeLanguage(speakerListeningLanguage)?.name || "";
    const speakerSelfTarget = speakerResolvedLang
      ? {
          socketId,
          userId: speakerId,
          userName: speakerName,
          listeningLanguage: speakerResolvedLang,
          isSelfDelivery: true,
        }
      : null;

    const targets = isSoloSpeaker
      ? speakerSelfTarget
        ? [{ ...speakerSelfTarget, isSelfPreview: true }]
        : []
      : [
          ...otherParticipants,
          ...(speakerSelfTarget ? [speakerSelfTarget] : []),
        ];

    // Group recipients by canonical (targetLang, needsTts) so translation & TTS are computed ONCE per language
    const languageGroups = new Map();
    for (const recipient of targets) {
      const targetLangObj = tryNormalizeLanguage(recipient.listeningLanguage);
      if (!targetLangObj) {
        console.error(
          `[PIPELINE ERROR] stage=TRANSLATION utteranceId=${currentUtteranceId} speakerId=${speakerId} sourceLang=${detectedSpokenLang} targetLang=${recipient.listeningLanguage || "unset"} success=false error="Unsupported target listening language"`
        );
        continue;
      }
      const targetLang = targetLangObj.name;
      const isSelfDelivery = Boolean(recipient.isSelfDelivery);
      const skipTts = isSelfDelivery && !isSoloSpeaker;
      const groupKey = `${targetLang}::${skipTts ? "notts" : "tts"}`;
      if (!languageGroups.has(groupKey)) {
        languageGroups.set(groupKey, { targetLang, skipTts, recipients: [] });
      }
      languageGroups.get(groupKey).recipients.push(recipient);
    }

    const uniqueGroupList = Array.from(languageGroups.values());
    console.log(
      `[ROUTING] utteranceId=${currentUtteranceId} speaker=${speakerName} sourceLang=${detectedSpokenLang} remoteRecipients=${otherParticipants.length} uniqueTargetLangs=[${[...new Set(uniqueGroupList.map((g) => g.targetLang))].join(", ")}]`
    );

    const translationCache = new Map();

    io.to(cleanRoomId).emit("ai-translation-status", {
      status: "TRANSLATING",
      speakerName,
      utteranceId: currentUtteranceId,
      message: `🌐 Translating "${cleanText.substring(0, 30)}..." to target languages...`,
    });

    const primaryTargetLang = targets[0]?.listeningLanguage || "";
    let anySuccess = false;

    const processLanguageGroup = async (group) => {
      const { targetLang, skipTts, recipients } = group;
      const cacheKey = `${cleanText}::${detectedSpokenLang}::${targetLang}`;

      console.log(
        `[TRANSLATION START] utteranceId=${currentUtteranceId} speakerId=${speakerId} sourceLang=${detectedSpokenLang} targetLang=${targetLang} recipientCount=${recipients.length}`
      );

      let translationResult = translationCache.get(cacheKey);
      if (!translationResult) {
        translationResult = await translateWithGemini(
          cleanText,
          targetLang,
          detectedSpokenLang,
          detectedConfidence
        );
        if (translationResult.translatedText && !translationResult.error) {
          translationCache.set(cacheKey, translationResult);
        }
      }

      if (translationResult.error || !translationResult.translatedText) {
        console.error(
          `[PIPELINE ERROR] stage=TRANSLATION utteranceId=${currentUtteranceId} speakerId=${speakerId} sourceLang=${detectedSpokenLang} targetLang=${targetLang} durationMs=${translationResult.durationMs || 0} success=false error="${translationResult.error || "Empty translation"}"`
        );
        return;
      }

      console.log(
        `[TRANSLATION RESULT] utteranceId=${currentUtteranceId} speakerId=${speakerId} sourceLang=${detectedSpokenLang} targetLang=${targetLang} model=${translationResult.modelUsed} durationMs=${translationResult.durationMs} success=true`
      );

      const translatedText = translationResult.translatedText;

      for (const recipient of recipients) {
        io.to(recipient.socketId).emit("ai-translation-status", {
          status: "SYNTHESIZING",
          speakerName,
          targetLanguage: targetLang,
          utteranceId: currentUtteranceId,
          message: skipTts
            ? `📝 Preparing ${targetLang} translation...`
            : `🔊 Generating ${targetLang} voice...`,
        });
      }

      let ttsAudioBase64 = "";
      let ttsMime = "audio/mpeg";
      if (!skipTts) {
        console.log(
          `[TTS START] utteranceId=${currentUtteranceId} speakerId=${speakerId} sourceLang=${detectedSpokenLang} targetLang=${targetLang}`
        );
        const tts = await generateElevenLabsVoice(translatedText, targetLang);
        ttsAudioBase64 = tts.audioBase64 || "";
        ttsMime = tts.mimeType || "audio/mpeg";

        if (tts.error || !ttsAudioBase64) {
          console.error(
            `[PIPELINE ERROR] stage=TTS utteranceId=${currentUtteranceId} speakerId=${speakerId} sourceLang=${detectedSpokenLang} targetLang=${targetLang} durationMs=${tts.durationMs || 0} success=false error="${tts.error || "Empty TTS audio"}"`
          );
        } else {
          const audioBytes = Math.round((ttsAudioBase64.length * 3) / 4);
          console.log(
            `[TTS RESULT] utteranceId=${currentUtteranceId} speakerId=${speakerId} sourceLang=${detectedSpokenLang} targetLang=${targetLang} provider=${tts.provider} bytes=${audioBytes} durationMs=${tts.durationMs} success=true`
          );
        }
      }

      for (const recipient of recipients) {
        const isSelfDelivery = Boolean(recipient.isSelfDelivery);
        const targetUserId = recipient.userId || recipient.socketId;
        const messageId = generateUniqueMessageId();

        io.to(recipient.socketId).emit("translated-speech-delivered", {
          messageId,
          utteranceId: currentUtteranceId,
          roomId: cleanRoomId,
          senderSocketId: socketId,
          senderId: speakerId,
          senderName: speakerName,
          speakerLanguage: detectedSpokenLang,
          originalTranscript: cleanText,
          translatedText,
          audioBase64: ttsAudioBase64,
          mimeType: ttsMime,
          targetListeningLanguage: targetLang,
          isSpeaker: isSelfDelivery,
          timestamp: new Date().toISOString(),
        });

        anySuccess = true;
        console.log(
          `[DELIVERY SUCCESS] utteranceId=${currentUtteranceId} speakerId=${speakerId} recipientId=${targetUserId} socket=${recipient.socketId} sourceLang=${detectedSpokenLang} targetLang=${targetLang} hasAudio=${Boolean(ttsAudioBase64)} totalDurationMs=${Date.now() - utteranceStartAt} success=true`
        );
      }
    };

    // Process up to 4 unique target languages in parallel so multi-participant rooms (3-10+) never stall serially
    const GROUP_BATCH_SIZE = 4;
    for (let i = 0; i < uniqueGroupList.length; i += GROUP_BATCH_SIZE) {
      await Promise.all(uniqueGroupList.slice(i, i + GROUP_BATCH_SIZE).map(processLanguageGroup));
    }

    if (anySuccess) {
      io.to(cleanRoomId).emit("ai-translation-status", {
        status: "COMPLETED",
        speakerName,
        utteranceId: currentUtteranceId,
        message: `✅ Speech translated into ${primaryTargetLang}`,
      });
    } else {
      io.to(cleanRoomId).emit("ai-translation-status", {
        status: "ERROR",
        speakerName,
        utteranceId: currentUtteranceId,
        message: "⚠️ Translation failed for this utterance",
      });
    }

    setTimeout(() => {
      io.to(cleanRoomId).emit("ai-translation-status", {
        status: "LISTENING",
        message: "🎤 Listening for speech...",
      });
    }, 1500);
  }

  function flushPendingBufferForSocket(socketId) {
    const buf = pendingTranscriptBuffers.get(socketId);
    if (!buf) return;
    if (buf.timer) {
      clearTimeout(buf.timer);
      buf.timer = null;
    }
    pendingTranscriptBuffers.delete(socketId);

    enqueueSocketTask(socketId, () =>
      deliverFinalUtterance({
        socketId,
        cleanRoomId: buf.roomId,
        currentUtteranceId: buf.utteranceId,
        speakerId: buf.speakerId,
        speakerName: buf.speakerName,
        speakerListeningLanguage: buf.speakerListeningLanguage,
        rawTranscript: buf.text,
        detectedSpokenLang: buf.lang,
        detectedConfidence: buf.confidence,
        utteranceStartAt: buf.firstChunkAt,
      })
    );
  }

  // Track active continuous-speech state so pending incomplete fragments wait for natural pauses
  socket.on("speech-activity", ({ roomId, speaking }) => {
    if (!roomId) return;
    activeSpeechSockets.set(socket.id, { speaking: Boolean(speaking), updatedAt: Date.now() });

    const pendingBuf = pendingTranscriptBuffers.get(socket.id);
    if (pendingBuf) {
      if (speaking) {
        // User resumed speaking before timer elapsed — extend timer so we merge the full sentence
        if (pendingBuf.timer) {
          clearTimeout(pendingBuf.timer);
          pendingBuf.timer = setTimeout(() => flushPendingBufferForSocket(socket.id), CONTINUOUS_FLUSH_DELAY_MS);
        }
      } else {
        // User paused speaking — schedule prompt completion flush
        if (pendingBuf.timer) {
          clearTimeout(pendingBuf.timer);
          pendingBuf.timer = setTimeout(() => flushPendingBufferForSocket(socket.id), PAUSE_FLUSH_DELAY_MS);
        }
      }
    }
  });

  socket.on("speech-audio-chunk", ({
    roomId,
    audioBase64,
    mimeType,
    textPrompt,
    utteranceId,
    isFinalSegment = true,
  }) => {
    if (!roomId) return;
    const cleanRoomId = roomId.trim();

    // Rate limiting check
    const now = Date.now();
    const userChunks = audioChunkRateLimit.get(socket.id) || [];
    const recentChunks = userChunks.filter((timestamp) => now - timestamp < 60000);
    if (recentChunks.length >= MAX_AUDIO_CHUNKS_PER_MINUTE) {
      console.warn(`[Rate Limit] Socket ${socket.id} exceeded audio chunk rate limit`);
      socket.emit("error", { message: "Rate limit exceeded. Please slow down." });
      return;
    }
    recentChunks.push(now);
    audioChunkRateLimit.set(socket.id, recentChunks);

    // Validate audio chunk size (max 5MB)
    if (audioBase64 && audioBase64.length > 5 * 1024 * 1024) {
      console.warn(`[Size Limit] Audio chunk too large: ${Math.round(audioBase64.length / 1024)}KB`);
      socket.emit("error", { message: "Audio chunk too large. Maximum size is 5MB." });
      return;
    }

    // Enqueue per-socket processing sequentially so chunks never overtake each other out of order
    enqueueSocketTask(socket.id, async () => {
      const utteranceStartAt = Date.now();
      const participantsList = roomsMap.get(cleanRoomId) || [];
      const speaker = participantsList.find((p) => p.socketId === socket.id);
      const speakerName = speaker ? speaker.userName : "Participant";
      const speakerId = speaker ? speaker.userId : socket.id;
      const speakerListeningLanguage = speaker?.listeningLanguage || "Telugu";
      const currentUtteranceId = utteranceId || generateUniqueUtteranceId();

      const incomingMime = (mimeType || "audio/wav").split(";")[0].trim();
      const buffer = audioBase64 && audioBase64.trim().length > 0
        ? Buffer.from(audioBase64, "base64")
        : null;

      console.log(
        `[AUDIO RECEIVED] utteranceId=${currentUtteranceId} speakerId=${speakerId} mime=${incomingMime} bytes=${buffer ? buffer.length : 0}`
      );

      let rawTranscript = "";
      let detectedSpokenLang = "Unknown";
      let detectedLangCode = "";
      let detectedConfidence = "medium";

      if (buffer) {
        // Server-side PCM energy gate so silent/corrupt WAV chunks never trigger STT hallucinations
        const wavRms = incomingMime === "audio/wav" ? computeWavPcmRms(buffer) : null;
        if (wavRms !== null && wavRms < 0.004) {
          console.log(
            `[AUDIO RECEIVED] utteranceId=${currentUtteranceId} speakerId=${speakerId} skipped=silence_rms (${wavRms.toFixed(4)})`
          );
          if (pendingTranscriptBuffers.has(socket.id)) {
            flushPendingBufferForSocket(socket.id);
          } else {
            io.to(socket.id).emit("ai-translation-status", {
              status: "LISTENING",
              speakerName,
              utteranceId: currentUtteranceId,
              message: "🎤 Listening for speech...",
            });
          }
          return;
        }

        // Pause any pending flush timer while the next speech chunk runs STT inside this FIFO queue,
        // preventing out-of-order delivery if STT takes longer than flush delay.
        const activePending = pendingTranscriptBuffers.get(socket.id);
        if (activePending?.timer) {
          clearTimeout(activePending.timer);
          activePending.timer = null;
        }
        const continuityContext = activePending?.text || "";

        console.log(
          `[STT START] utteranceId=${currentUtteranceId} speakerId=${speakerId} mime=${incomingMime} bytes=${buffer.length} isFinalSegment=${isFinalSegment} hasPrevContext=${Boolean(continuityContext)}`
        );
        io.to(socket.id).emit("ai-translation-status", {
          status: "TRANSCRIBING",
          speakerName,
          utteranceId: currentUtteranceId,
          message: "📝 Transcribing spoken speech...",
        });

        const sttResult = await transcribeAudioWithGemini(buffer, incomingMime, continuityContext);

        if (sttResult.error) {
          console.error(
            `[PIPELINE ERROR] stage=STT utteranceId=${currentUtteranceId} speakerId=${speakerId} durationMs=${sttResult.durationMs} success=false error="${sttResult.error}"`
          );
          io.to(socket.id).emit("ai-translation-status", {
            status: "LISTENING",
            speakerName,
            utteranceId: currentUtteranceId,
            message: "🎤 Listening for speech...",
          });
          return;
        }

        rawTranscript = (sttResult.transcript || "").trim();
        const langObj =
          tryNormalizeLanguage(sttResult.detectedLangCode) ||
          tryNormalizeLanguage(sttResult.detectedLanguage);
        detectedSpokenLang = langObj
          ? langObj.name
          : sttResult.detectedLanguage || "Unknown";
        detectedLangCode = langObj ? langObj.code : sttResult.detectedLangCode || "";
        detectedConfidence = sttResult.confidence || "medium";

        console.log(
          `[STT RESULT] utteranceId=${currentUtteranceId} speakerId=${speakerId} model=${sttResult.modelUsed} durationMs=${sttResult.durationMs} success=${Boolean(rawTranscript)} chars=${rawTranscript.length}`
        );
        console.log(
          `[LANGUAGE DETECTED] utteranceId=${currentUtteranceId} speakerId=${speakerId} sourceLang=${detectedSpokenLang} code=${detectedLangCode || "unknown"} confidence=${detectedConfidence}`
        );

        if (!rawTranscript) {
          if (pendingTranscriptBuffers.has(socket.id)) {
            flushPendingBufferForSocket(socket.id);
          } else {
            io.to(socket.id).emit("ai-translation-status", {
              status: "LISTENING",
              speakerName,
              utteranceId: currentUtteranceId,
              message: "🎤 Listening for speech...",
            });
          }
          return;
        }
      } else if (
        textPrompt &&
        textPrompt.trim().length > 0 &&
        process.env.NODE_ENV === "development"
      ) {
        rawTranscript = textPrompt.trim();
        detectedSpokenLang = "Auto";
        detectedConfidence = "medium";
      } else {
        return;
      }

      // Intelligent continuous transcript buffering & overlap-aware merging:
      // - If frontend VAD indicated an ongoing speech segment (isFinalSegment === false) without
      //   sentence-ending punctuation, buffer and merge consecutive segments up to max duration/count.
      // - If VAD marked sentence pause (isFinalSegment === true) or punctuation ended the clause, flush!
      const existingBuf = pendingTranscriptBuffers.get(socket.id);
      if (existingBuf?.timer) {
        clearTimeout(existingBuf.timer);
      }

      const mergedText = existingBuf
        ? mergeTranscriptSegments(existingBuf.text, rawTranscript)
        : rawTranscript;
      const segmentCount = (existingBuf?.segmentCount || 0) + 1;
      const firstChunkAt = existingBuf ? existingBuf.firstChunkAt : utteranceStartAt;
      const bufferAgeMs = Date.now() - firstChunkAt;

      const resolvedMatrix = resolveMatrixLanguage(
        mergedText,
        detectedLangCode === "en" && existingBuf?.langCode && existingBuf.langCode !== "en"
          ? existingBuf.lang
          : detectedSpokenLang,
        detectedLangCode === "en" && existingBuf?.langCode && existingBuf.langCode !== "en"
          ? existingBuf.langCode
          : detectedLangCode
      );
      const effectiveLang = resolvedMatrix.language || detectedSpokenLang;
      const effectiveLangCode = resolvedMatrix.languageCode || detectedLangCode;
      const effectiveConfidence = existingBuf?.confidence === "high" ? "high" : detectedConfidence;

      const speechState = activeSpeechSockets.get(socket.id);
      const isActivelySpeaking =
        !isFinalSegment ||
        Boolean(speechState?.speaking && Date.now() - speechState.updatedAt < 8000);

      const hasPunctuationEnd = SENTENCE_END_REGEX.test(rawTranscript);
      const hitCap =
        bufferAgeMs >= PENDING_TRANSCRIPT_MAX_DURATION_MS ||
        segmentCount >= PENDING_TRANSCRIPT_MAX_SEGMENTS;

      const shouldFlushNow =
        Boolean(textPrompt) ||
        hitCap ||
        (isFinalSegment && (!speechState?.speaking || hasPunctuationEnd)) ||
        (hasPunctuationEnd && isFinalSegment);

      if (shouldFlushNow) {
        pendingTranscriptBuffers.delete(socket.id);
        await deliverFinalUtterance({
          socketId: socket.id,
          cleanRoomId,
          currentUtteranceId,
          speakerId,
          speakerName,
          speakerListeningLanguage,
          rawTranscript: mergedText,
          detectedSpokenLang: effectiveLang,
          detectedConfidence: effectiveConfidence,
          utteranceStartAt: firstChunkAt,
        });
      } else {
        const flushDelay = isActivelySpeaking
          ? CONTINUOUS_FLUSH_DELAY_MS
          : PAUSE_FLUSH_DELAY_MS;
        console.log(
          `[BUFFERING] utteranceId=${currentUtteranceId} segments=${segmentCount} lang=${effectiveLang} delayMs=${flushDelay} text="${mergedText.slice(0, 60)}"`
        );
        const timer = setTimeout(() => {
          flushPendingBufferForSocket(socket.id);
        }, flushDelay);

        pendingTranscriptBuffers.set(socket.id, {
          text: mergedText,
          lang: effectiveLang,
          langCode: effectiveLangCode,
          confidence: effectiveConfidence,
          segmentCount,
          timer,
          firstChunkAt,
          lastChunkAt: Date.now(),
          roomId: cleanRoomId,
          utteranceId: currentUtteranceId,
          speakerId,
          speakerName,
          speakerListeningLanguage,
        });
      }
    });
  });

  // DISCONNECT HANDLER
  socket.on("disconnect", () => {
    console.log(`[Socket.IO] Client disconnected: ${socket.id} (User: ${socket.user?.name || 'Unknown'})`);

    const pendingBuf = pendingTranscriptBuffers.get(socket.id);
    if (pendingBuf?.timer) clearTimeout(pendingBuf.timer);
    pendingTranscriptBuffers.delete(socket.id);
    activeSpeechSockets.delete(socket.id);
    socketProcessingQueues.delete(socket.id);
    lastDeliveredTranscripts.delete(socket.id);
    audioChunkRateLimit.delete(socket.id);

    roomsMap.forEach((participants, roomId) => {
      const filtered = participants.filter((p) => p.socketId !== socket.id);
      if (filtered.length !== participants.length) {
        roomsMap.set(roomId, filtered);
        io.to(roomId).emit("room-participants-updated", filtered);
        io.to(roomId).emit("user-left-webrtc", { socketId: socket.id });
        
        // Update participant leftAt timestamp in database
        if (socket.userId) {
          MeetingParticipant.findOneAndUpdate(
            { userId: socket.userId, meetingId: roomId },
            { leftAt: new Date() }
          ).catch(err => console.error("Error updating participant leftAt:", err));
        }

        // Clean up empty rooms
        if (filtered.length === 0) {
          console.log(`[Room Cleanup] Removing empty room: ${roomId}`);
          roomsMap.delete(roomId);
          socket.leave(roomId);
        }
      }
    });
  });
});

httpServer.listen(PORT, () => {
  console.log(`🚀 LinguaLive AI Real-Time Node.js Server listening on http://localhost:${PORT}`);
  startReminderScheduler({ io, roomsMap });
});

process.on("SIGINT", () => {
  stopReminderScheduler();
  process.exit(0);
});

process.on("SIGTERM", () => {
  stopReminderScheduler();
  process.exit(0);
});
