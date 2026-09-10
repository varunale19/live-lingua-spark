import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

import { connectDB } from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import meetingRoutes from "./routes/meetingRoutes.js";
import contactRoutes from "./routes/contactRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";

import { transcribeAudioChunk } from "./services/deepgramService.js";
import { translateWithGemini } from "./services/geminiService.js";
import { generateElevenLabsVoice } from "./services/elevenlabsService.js";
import { MeetingParticipant } from "./models/MeetingParticipant.js";
import { User } from "./models/User.js";

dotenv.config();

// Connect MongoDB
connectDB();

const app = express();
const httpServer = createServer(app);

const PORT = process.env.PORT || 5000;

// Dynamic CORS configuration - allow only specific origins
const corsOptions = {
  origin: (origin, callback) => {
    const allowedOrigins = [
      'http://localhost:5173',
      'http://localhost:8080',
      'http://localhost:8081',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:8080',
      'http://127.0.0.1:8081',
      process.env.FRONTEND_URL
    ].filter(Boolean);

    // Allow requests with no origin (like mobile apps, Postman, etc.)
    if (!origin) {
      callback(null, true);
      return;
    }

    if (allowedOrigins.includes(origin)) {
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
  res.json({
    status: "online",
    service: "LinguaLive AI Backend Server (Node.js/Express)",
    version: "1.0.0",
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

// Rate limiting for audio chunks per socket
const audioChunkRateLimit = new Map();
const MAX_AUDIO_CHUNKS_PER_MINUTE = 20;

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
      const allowedOrigins = [
        'http://localhost:5173',
        'http://localhost:8080',
        'http://localhost:8081',
        'http://127.0.0.1:5173',
        'http://127.0.0.1:8080',
        'http://127.0.0.1:8081',
        process.env.FRONTEND_URL
      ].filter(Boolean);

      if (!origin) {
        callback(null, true);
        return;
      }

      if (allowedOrigins.includes(origin)) {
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
          userId: socket.userId,
          meetingId: cleanRoomId,
          listeningLanguage: listeningLanguage || "Telugu",
          joinedAt: new Date(),
          leftAt: null,
        },
        { upsert: true, setDefaultsOnInsert: true }
      );
    } catch (err) {
      console.error("[Room Join] Error validating meeting:", err);
      socket.emit("error", { message: "Error validating meeting" });
      return;
    }

    socket.join(cleanRoomId);

    const userLang = listeningLanguage || "Telugu";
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
    const cleanRoomId = roomId.trim();
    let participantsList = roomsMap.get(cleanRoomId) || [];

    participantsList = participantsList.map((p) => {
      if (p.socketId === socket.id) {
        return { ...p, listeningLanguage };
      }
      return p;
    });

    roomsMap.set(cleanRoomId, participantsList);
    console.log(`[Room ${cleanRoomId}] Socket ${socket.id} updated listening language to ${listeningLanguage}`);

    const targetUser = participantsList.find((p) => p.socketId === socket.id);
    if (targetUser && targetUser.userId) {
      try {
        await MeetingParticipant.findOneAndUpdate(
          { userId: targetUser.userId, meetingId: cleanRoomId },
          { listeningLanguage },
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

  // 4. REAL-TIME AI PIPELINE: Audio Speech Chunk -> Deepgram STT -> Gemini Translation -> ElevenLabs TTS -> Delivery
  socket.on("speech-audio-chunk", async ({ roomId, audioBase64, mimeType, textPrompt, utteranceId }) => {
    if (!roomId) return;
    const cleanRoomId = roomId.trim();

    // Rate limiting check
    const now = Date.now();
    const userChunks = audioChunkRateLimit.get(socket.id) || [];
    const recentChunks = userChunks.filter(timestamp => now - timestamp < 60000); // Last minute
    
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
    const participantsList = roomsMap.get(cleanRoomId) || [];
    const speaker = participantsList.find((p) => p.socketId === socket.id);
    const speakerName = speaker ? speaker.userName : "Participant";
    const speakerId = speaker ? speaker.userId : socket.id;

    // CRITICAL: Generate truly unique utteranceId to prevent message confusion
    const currentUtteranceId = utteranceId || generateUniqueUtteranceId();
    
    // Log incoming request with context
    console.log(`\n════════════════════════════════════════`);
    console.log(`[INCOMING] New speech-audio-chunk event`);
    console.log(`  utteranceId=${currentUtteranceId}`);
    console.log(`  speaker=${speakerName} (${speakerId})`);
    console.log(`  hasAudio=${Boolean(audioBase64)} | hasTextPrompt=${Boolean(textPrompt)}`);
    if (audioBase64) {
      console.log(`  audioSize=${Math.round(audioBase64.length / 1024)}KB`);
    }
    console.log(`════════════════════════════════════════\n`);

    let rawTranscript = "";
    let detectedSpokenLang = "English";

    // Step A: Deepgram Speech-To-Text & Automatic Spoken Language Detection
    if (audioBase64 && audioBase64.trim().length > 0) {
      try {
        console.log(`[STT START] Processing ${Math.round(audioBase64.length / 1024)}KB audio chunk...`);
        const buffer = Buffer.from(audioBase64, "base64");
        const sttResult = await transcribeAudioChunk(buffer, mimeType || "audio/webm");
        rawTranscript = sttResult.transcript || "";
        detectedSpokenLang = sttResult.detectedLanguage || "English";
        console.log(`[STT RESULT] transcript="${rawTranscript}" | detected_lang=${detectedSpokenLang}`);
      } catch (err) {
        console.error("[STT ERROR]:", err.message || err);
      }
    }

    // Direct text prompt support (when user sends custom text prompt - e.g., from test button)
    // NOTE: Only use this if real audio transcription failed or no audio was provided
    // WARNING: This is for development testing only and bypasses real microphone audio
    // DISABLED IN PRODUCTION for security reasons
    if (!rawTranscript && textPrompt && textPrompt.trim().length > 0 && process.env.NODE_ENV === "development") {
      console.log(`[TEXT PROMPT] ⚠️ USING TEST TEXT PROMPT (NOT REAL AUDIO): "${textPrompt}"`);
      console.log(`[TEXT PROMPT] This bypasses Deepgram STT and uses provided text directly`);
      console.log(`[TEXT PROMPT] This should ONLY be used for development testing`);
      rawTranscript = textPrompt.trim();
    }

    // If silence / no speech detected, revert status to Listening
    if (!rawTranscript || rawTranscript.trim().length === 0) {
      console.log(`[SILENCE] No transcript detected for utterance ${currentUtteranceId}. Returning to listening mode.`);
      io.to(socket.id).emit("ai-translation-status", {
        status: "LISTENING",
        speakerName,
        utteranceId: currentUtteranceId,
        message: "🎤 Listening for speech...",
      });
      return;
    }

    // CRITICAL: Log the final transcript that will be translated
    console.log(`\n[STT]\nspeaker=${speakerName}\nutteranceId=${currentUtteranceId}\ntranscript="${rawTranscript}"\nlanguage=${detectedSpokenLang}\n`);

    // Step B: Speech Detected Broadcast to the room
    io.to(cleanRoomId).emit("ai-translation-status", {
      status: "SPEECH_DETECTED",
      speakerName,
      rawTranscript,
      detectedLanguage: detectedSpokenLang,
      utteranceId: currentUtteranceId,
      message: `🎤 Speech detected (${detectedSpokenLang}): "${rawTranscript}"`,
    });

    // Step C: Determine recipients — always exclude the speaker; they must never hear their own translation.
    const targets = participantsList.filter((p) => p.socketId !== socket.id);

    // Add participant limit to prevent DoS
    const MAX_PARTICIPANTS_PER_MEETING = 10;
    if (targets.length > MAX_PARTICIPANTS_PER_MEETING) {
      console.warn(`[Participant Limit] Meeting has ${targets.length} targets, limiting to ${MAX_PARTICIPANTS_PER_MEETING}`);
      targets.length = MAX_PARTICIPANTS_PER_MEETING;
    }

    console.log(`[RECIPIENTS] Total=${targets.length} recipients for this utterance`);
    console.log(`[RECIPIENTS] Speaker socketId=${socket.id} excluded from receiving their own translation`);
    console.log(`[RECIPIENTS] Target recipients:`, targets.map(t => `${t.userName} (${t.socketId})`).join(', '));

    // Cache translations per targetLanguage to avoid duplicate Gemini calls when multiple users have the same listening language
    // IMPORTANT: This cache is LOCAL to this utterance - it will be garbage collected after this utterance is processed
    const languageTranslationCache = new Map();

    for (const recipient of targets) {
      const targetLang = recipient.listeningLanguage || "Telugu";
      const targetUserName = recipient.userName || "Participant";

      console.log(`\n[RECIPIENT ${targets.indexOf(recipient) + 1}/${targets.length}]`);
      console.log(`  name=${targetUserName}`);
      console.log(`  targetLanguage=${targetLang}`);

      io.to(recipient.socketId).emit("ai-translation-status", {
        status: "TRANSLATING",
        speakerName,
        targetLanguage: targetLang,
        utteranceId: currentUtteranceId,
        message: `🌐 Translating (${detectedSpokenLang} → ${targetLang})...`,
      });

      // Check cache first (for this utterance only)
      let translatedText = "";
      if (languageTranslationCache.has(targetLang)) {
        console.log(`  [CACHE HIT] Using cached translation for ${targetLang}`);
        translatedText = languageTranslationCache.get(targetLang);
      } else {
        console.log(`  [GEMINI CALL] Translating "${rawTranscript}" to ${targetLang}...`);
        translatedText = await translateWithGemini(rawTranscript, targetLang, detectedSpokenLang);
        if (translatedText) {
          languageTranslationCache.set(targetLang, translatedText);
          console.log(`  [GEMINI RESULT] "${translatedText}"`);
        } else {
          console.warn(`  [GEMINI WARN] Translation returned empty, falling back to original transcript`);
        }
      }

      // Fallback to original transcript if translation fails
      if (!translatedText) {
        translatedText = rawTranscript;
      }

      console.log(`[TRANSLATION]\nspeaker=${speakerName}\nutteranceId=${currentUtteranceId}\ntargetUser=${targetUserName}\ntargetLanguage=${targetLang}\ntranslated="${translatedText}"\n`);

      io.to(recipient.socketId).emit("ai-translation-status", {
        status: "SYNTHESIZING",
        speakerName,
        targetLanguage: targetLang,
        utteranceId: currentUtteranceId,
        message: `🔊 Synthesizing ${targetLang} voice via ElevenLabs...`,
      });

      console.log(`[TTS START]\ntargetUser=${targetUserName}\nutteranceId=${currentUtteranceId}\ntext="${translatedText}"\n`);

      // ElevenLabs TTS - Generate fresh audio for THIS message
      const { audioBase64: ttsAudioBase64, mimeType: ttsMime } = await generateElevenLabsVoice(
        translatedText,
        targetLang
      );

      // CRITICAL: Generate unique messageId to track this specific delivery
      const messageId = generateUniqueMessageId();

      console.log(`[TTS COMPLETE] Generated ${Math.round((ttsAudioBase64?.length || 0) / 1024)}KB of audio`);
      console.log(`[SOCKET DELIVERY]`);
      console.log(`  event=translated-speech-delivered`);
      console.log(`  messageId=${messageId}`);
      console.log(`  utteranceId=${currentUtteranceId}`);
      console.log(`  recipient=${targetUserName} (socketId=${recipient.socketId})`);
      console.log(`  targetLanguage=${targetLang}`);
      console.log(`  speaker=${speakerName} (socketId=${socket.id})`);
      console.log(`  transcript="${rawTranscript}"`);
      console.log(`  translation="${translatedText}"`);

      // CRITICAL: Deliver translated audio stream & transcript to recipient!
      // Each message is unique with its own messageId and utteranceId
      // IMPORTANT: We use io.to(recipient.socketId) to target ONLY the intended recipient
      // The speaker (socket.id) is excluded from the targets array, so they never receive their own translation
      io.to(recipient.socketId).emit("translated-speech-delivered", {
        messageId,                              // Unique message ID for this delivery
        utteranceId: currentUtteranceId,        // Unique utterance ID for this speech segment
        roomId: cleanRoomId,
        senderSocketId: socket.id,              // CRITICAL: Include sender socket ID for frontend validation
        senderId: speakerId,
        senderName: speakerName,
        speakerLanguage: detectedSpokenLang,
        originalTranscript: rawTranscript,      // CURRENT transcript (not stale)
        translatedText,                         // CURRENT translation (not cached from previous)
        audioBase64: ttsAudioBase64,           // FRESH audio (not reused)
        mimeType: ttsMime || "audio/mp3",
        targetListeningLanguage: targetLang,
        timestamp: new Date().toISOString(),
      });

      console.log(`[SOCKET DELIVERY] ✅ Sent to ${targetUserName} only (not to speaker ${speakerName})\n`);

      io.to(recipient.socketId).emit("ai-translation-status", {
        status: "LISTENING",
        speakerName,
        message: "🎤 Listening for speech...",
      });
    }
    
    console.log(`[UTTERANCE COMPLETE] utteranceId=${currentUtteranceId} processing finished\n`);
  });

  // DISCONNECT HANDLER
  socket.on("disconnect", () => {
    console.log(`[Socket.IO] Client disconnected: ${socket.id} (User: ${socket.user?.name || 'Unknown'})`);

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
});
