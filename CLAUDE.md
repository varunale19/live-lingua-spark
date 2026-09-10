# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

LinguaLive AI — a full-stack MERN app for real-time multilingual video translation. Participants join a video call and each independently picks only the language they want to **hear**; the app auto-detects whatever language(s) each speaker is actually speaking (no speaker-side language setup, ever) and translates/synthesizes speech per-listener in real time.

## Commands

Run from the repo root unless noted.

```bash
# Install (three separate installs — no shared workspace)
npm install && cd backend && npm install && cd ../frontend && npm install

# Dev (starts backend :5000 and frontend concurrently)
npm run dev

# Backend only
cd backend && npm run dev          # node src/server.js (no watch/reload)

# Frontend only
cd frontend && npm run dev         # vite dev, default TanStack Start port (5173)
cd frontend && npm run lint        # eslint .
cd frontend && npm run format      # prettier --write .
cd frontend && npm run build       # vite build
```

There is no test suite in either package (no `test` script, no test runner dependency) — don't assume one exists or invent test commands.

Frontend package manager: `bun.lock` is present, but `npm install`/`npm run` also work and are what the README documents. Backend has no lockfile-specific tooling beyond npm.

## Environment

Backend reads a `.env` (see `backend/.env.example`) with: `PORT`, `FRONTEND_URL`, `MONGODB_URI`, `JWT_SECRET`, `NODE_ENV`, and API keys `DEEPGRAM_API_KEY`, `GEMINI_API_KEY`, `ELEVENLABS_API_KEY` (Bhashini has no key in the example — check `backend/src/services/bhashiniService.js` for its auth requirements). A local MongoDB instance (or `MONGODB_URI` pointing at one) is required to boot the backend.

## Architecture

### Two independent apps, no shared package boundary
`backend/` (Express + Socket.IO + Mongoose, plain ES modules, `"type": "module"`) and `frontend/` (React 19 + TanStack Start/Router + Vite) are deployed and developed separately, joined only by the REST API and a Socket.IO connection. The root `package.json` just runs both concurrently for local dev.

### Real-time translation pipeline (the core of the system)
Everything interesting happens in `backend/src/server.js` over a single authenticated Socket.IO connection — there is no separate signaling server or media server. Flow per spoken utterance:

1. Client records a chunk of mic audio and emits `speech-audio-chunk` (base64 audio + `roomId`).
2. Server: Deepgram STT (`services/deepgramService.js`) transcribes **and** detects the spoken language — the speaker never declares what language they're speaking.
3. Server looks up every other participant currently in `roomId` (in-memory `roomsMap`, keyed by meeting id) and, per-recipient, translates the transcript into that recipient's `listeningLanguage` via Gemini (`services/geminiService.js`), caching one translation per target language per utterance to avoid duplicate Gemini calls when multiple listeners share a language.
4. Server synthesizes speech for the translated text via ElevenLabs (`services/elevenlabsService.js`) — or Bhashini (`services/bhashiniService.js`) as the TTS provider for languages ElevenLabs doesn't cover (see `ttsProvider` field per-language in the language config, below) — and emits `translated-speech-delivered` **only to that recipient's socket**, never to the speaker.
5. Status events (`ai-translation-status` with states like `LISTENING` / `SPEECH_DETECTED` / `TRANSLATING` / `SYNTHESIZING`) are broadcast throughout so the UI can show pipeline progress live.

WebRTC peer signaling (`webrtc-offer` / `webrtc-answer` / `webrtc-ice-candidate`) rides the same socket, relayed by `toSocketId`, for the actual video/audio call — translation audio is delivered as separate synthesized clips alongside the live WebRTC stream, not muxed into it.

Every socket connection is authenticated in `io.use(...)` middleware (JWT from `socket.handshake.auth.token`, the `token` cookie, or a `Bearer` header) before any event handler runs; `socket.userId`/`socket.user` are trusted downstream. Room membership is enforced against MongoDB (`Meeting.hostId` / `invitedParticipantIds` / `participantIds`, plus bcrypt-compared `meetingPasswordHash` for uninvited joiners) inside the `join-room` handler, not via a REST endpoint.

`roomsMap` (socket → participant metadata including each participant's `listeningLanguage`) is process-local, in-memory state. It is rebuilt from scratch on server restart and is not shared across multiple backend instances — this backend is not horizontally scalable as written.

### Centralized, duplicated language config
`backend/src/config/languages.js` and `frontend/src/config/languages.js` each define the same `LANGUAGES` array independently — every language entry carries per-provider fields (`deepgramCode`, `geminiName`, `elevenLabsCode`, `bhashiniCode`, `ttsProvider`, and `*Supported` flags) so both STT/translation/TTS routing and the UI's searchable language picker read from one source of truth per side. **When adding or changing a language, update both files identically** — there is no shared package between frontend and backend to enforce this.

### Frontend routing and structure
TanStack Start file-based routing: every file in `frontend/src/routes/` is a route (see `frontend/src/routes/README.md` for the convention table — `$param`, `{-$optional}`, `$.` splat, `_layout`, `__root.tsx`). `routeTree.gen.ts` is auto-generated; never hand-edit it. Key routes: `index.jsx` (landing), `dashboard.jsx`, `meetings.jsx`, `contacts.jsx`, `room.jsx` (the live call + translation UI, and the primary Socket.IO client), `language-preferences.jsx`, `settings.jsx`.

Global providers wrap the app in `frontend/src/client.js`: `AuthProvider` (`context/AuthContext.jsx`, JWT session state) outside `SocketProvider` (`context/SocketContext.jsx`, the shared Socket.IO client instance used by `room.jsx` and `NotificationBell.jsx`).

### Auth
JWT-based, not session-based. Backend issues a JWT (`authController.js`) set as an httpOnly `token` cookie; `authMiddleware.js` (REST) and the Socket.IO `io.use` middleware in `server.js` both independently verify the same token/cookie against `JWT_SECRET` and load the `User` — there are two separate auth-check implementations to keep in sync if the auth scheme changes.

### Notifications
`notificationController.js` / `notificationService.js` / `models/Notification.js` / `routes/notificationRoutes.js` back the `NotificationBell.jsx` component; check `notificationService.js` for whether delivery is push-via-socket, poll-based, or both before assuming one model.
