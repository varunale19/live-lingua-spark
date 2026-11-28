# LinguaLive AI

**Real-time multilingual video meetings with AI voice translation.**

LinguaLive AI lets people in the same video call speak different languages — Telugu, Hindi, Tamil, English, and more — and hear each other through live AI translation. Each participant simply picks the language they want to *hear*; the platform handles speech recognition, translation, and text-to-speech automatically.

> Speak your language. They hear theirs.

---

## Table of Contents

- [The Problem](#the-problem)
- [Key Features](#key-features)
- [How It Works](#how-it-works)
- [Architecture](#architecture)
- [Technology Stack](#technology-stack)
- [System Flow](#system-flow)
- [Project Structure](#project-structure)
- [Installation & Setup](#installation--setup)
- [Environment Variables](#environment-variables)
- [API & Socket.IO Reference](#api--socketio-reference)
- [Database Design](#database-design)
- [Screenshots & Demo](#screenshots--demo)
- [Security](#security)
- [Limitations & Future Work](#limitations--future-work)
- [Contributing](#contributing)
- [License](#license)
- [Author](#author)

---

## The Problem

Global teams, classrooms, and families hold meetings across languages. Traditional options are expensive and fragile: human interpreters, pre-recorded translations, or everyone switching to one shared language.

LinguaLive AI removes that barrier. Participants keep their own language — including natural code-mixing (e.g., Telugu + English) — and the AI pipeline translates each utterance into every participant's chosen listening language, delivered as synthesized speech plus a live text transcript.

**The core idea:** users never declare what language they *speak*. The only preference is the language they want to *hear*.

---

## Key Features

| Feature | Status | Implementation |
|---|---|---|
| Real-time multilingual voice translation | ✅ | Gemini STT → Gemini translation → TTS per recipient |
| Video conferencing (WebRTC) | ✅ | `RTCPeerConnection` P2P mesh, Socket.IO signaling |
| Speech-to-Text with language detection | ✅ | `gemini-3.8-flash` audio transcription |
| AI translation | ✅ | `gemini-3.5-flash-lite` / `gemini-3.8-flash` |
| Text-to-Speech | ✅ | ElevenLabs Multilingual V2 + Bhashini (Indian languages) |
| Per-participant listening language | ✅ | Stored per user and per meeting participant |
| Meeting create / join / end / cancel | ✅ | REST API + readable meeting codes |
| Password-protected meetings | ✅ | bcrypt-hashed meeting passwords |
| Authentication | ✅ | JWT (httpOnly cookie) + email/password |
| Google OAuth | ✅ | OAuth2 authorization-code flow |
| Password reset via email | ✅ | Signed token + Nodemailer SMTP |
| Contacts | ✅ | Per-user contact list with preferred language |
| Real-time notifications | ✅ | Meeting invites delivered over `user:{id}` socket rooms |
| Live translation transcript panel | ✅ | Per-recipient cards with original + translated text |
| Mid-meeting language switching | ✅ | `change-listening-language` socket event |

---

## How It Works

```
Microphone
   │  getUserMedia → MediaStream
   ▼
Audio Processing (browser)
   │  ScriptProcessorNode → PCM Float32
   │  → resample 48k/44.1k → 16kHz mono
   │  → WAV encode → base64  (every ~2s, RMS silence gate)
   ▼
Socket.IO  ── speech-audio-chunk ──▶  Node.js backend
                                        │
                                        ▼
                              Speech-to-Text
                              Gemini gemini-3.8-flash
                              → { transcript, language, languageCode }
                                        │
                                        ▼
                              Translation (per unique target language)
                              Gemini gemini-3.5-flash-lite
                              source = detected spoken language
                                        │
                                        ▼
                              Text-to-Speech
                              Bhashini (Indian languages) → ElevenLabs fallback
                                        │
                                        ▼
                    io.to(recipient.socketId).emit("translated-speech-delivered")
                                        │
                                        ▼
Recipient browser plays audio + appends transcript card
```

Each participant receives **only their own** translation — targeted socket emits, never room broadcasts. The speaker also gets a text card of their own utterance (no audio, to avoid echo).

---

## Architecture

```mermaid
flowchart TB
    subgraph Browser["Browser — React SPA"]
        UI["Meeting Room UI<br/>(room.jsx)"]
        MIC["Mic capture<br/>PCM → 16kHz WAV"]
        WEBRTC["WebRTC<br/>RTCPeerConnection"]
        PLAYER["TTS audio player<br/>+ transcript panel"]
    end

    subgraph Backend["Node.js + Express + Socket.IO (port 5000)"]
        REST["REST API<br/>/api/auth · /api/user · /api/meetings<br/>/api/contacts · /api/notifications"]
        SIG["Signaling relay<br/>webrtc-offer/answer/ice"]
        PIPE["AI Pipeline<br/>STT → Translate → TTS"]
        ROOMS["roomsMap<br/>(in-memory room state)"]
    end

    subgraph Data["Data & AI Services"]
        DB[("MongoDB<br/>User · Meeting · MeetingParticipant<br/>Contact · Notification · MeetingEvent")]
        GEMINI["Google Gemini API<br/>gemini-3.8-flash (STT)<br/>gemini-3.5-flash-lite (translate)"]
        EL["ElevenLabs<br/>eleven_multilingual_v2 (TTS)"]
        BH["Bhashini API<br/>TTS for Indian languages"]
        SMTP["SMTP (Nodemailer)<br/>password reset emails"]
    end

    MIC -->|"speech-audio-chunk (base64 WAV)"| PIPE
    UI <-->|"Socket.IO (JWT auth)"| SIG
    UI <-->|"Socket.IO"| PIPE
    WEBRTC <-->|"P2P video/audio<br/>(DTLS-SRTP)"| WEBRTC
    PIPE --> GEMINI
    PIPE --> EL
    PIPE --> BH
    REST --> DB
    PIPE --> ROOMS
    REST --> SMTP
```

**Two distinct real-time paths:**

- **Media path (WebRTC):** peer-to-peer video/audio between browsers, signaled via Socket.IO (`webrtc-offer` / `webrtc-answer` / `webrtc-ice-candidate`). No media flows through the backend.
- **AI path (Socket.IO → backend):** mic audio chunks go to the backend, which runs STT → translation → TTS and pushes results back over sockets.

---

## Technology Stack

### Frontend
| Technology | Purpose |
|---|---|
| React 19 | UI framework |
| TanStack Router / Start | File-based routing + SSR-capable start |
| Vite | Build tool & dev server |
| TailwindCSS 4 + Radix UI | Styling & accessible components |
| socket.io-client | Real-time events |
| WebRTC (`getUserMedia`, `RTCPeerConnection`) | P2P video/audio |
| Web Audio API (`ScriptProcessorNode`, `OfflineAudioContext`) | PCM capture, resampling, WAV encoding |

### Backend
| Technology | Purpose |
|---|---|
| Node.js + Express | REST API server |
| Socket.IO | Signaling + AI pipeline transport |
| Mongoose | MongoDB ODM |
| JWT + bcryptjs | Authentication & password hashing |
| Nodemailer | Transactional email (password reset) |
| cookie-parser, cors | Session cookies & origin control |

### Database
| Technology | Purpose |
|---|---|
| MongoDB | Primary datastore |

### AI & Speech
| Service | Role |
|---|---|
| Google Gemini `gemini-3.8-flash` | Audio transcription + spoken-language detection |
| Google Gemini `gemini-3.5-flash-lite` | Text translation (fallback: `gemini-3.8-flash`) |
| ElevenLabs `eleven_multilingual_v2` | TTS for global languages |
| Bhashini (ULCA) | TTS for Indian regional languages |
| Deepgram | Legacy STT service (retained in codebase, not in active pipeline) |

### Development
| Tool | Purpose |
|---|---|
| concurrently | Run frontend + backend together (`npm run dev`) |
| ESLint + Prettier | Linting & formatting |
| TypeScript (config only) | Backend tsconfig present; source is ESM JavaScript |

---

## System Flow

```mermaid
sequenceDiagram
    participant A as Alice (Telugu speaker)
    participant FE as Alice's Browser
    participant BE as Node.js Backend
    participant G as Gemini API
    participant T as TTS (Bhashini/ElevenLabs)
    participant B as Bob's Browser (Hindi listener)

    A->>FE: Speaks "అన్నం తిన్నావా?"
    FE->>FE: PCM → 16kHz WAV → base64 (2s chunk)
    FE->>BE: speech-audio-chunk
    BE->>G: Audio + transcription prompt
    G-->>BE: {transcript: "అన్నం తిన్నావా?", languageCode: "te"}
    BE->>BE: detectedSpokenLang = Telugu
    BE->>G: translate("అన్నం తిన్నావా?", Telugu → Hindi)
    G-->>BE: "क्या तुमने खाना खाया?"
    BE->>T: TTS(Hindi text)
    T-->>BE: audio/mpeg base64
    BE->>B: translated-speech-delivered (socket-targeted)
    B->>B: Play Hindi audio + show transcript card
    BE->>A: translated-speech-delivered (isSpeaker, no TTS)
```

---

## Project Structure

```
AI/
├── package.json                  # Root: concurrently runs dev:frontend + dev:backend
├── README.md
├── backend/
│   ├── package.json
│   ├── .env.example
│   └── src/
│       ├── server.js             # Express app + Socket.IO server + AI pipeline
│       ├── config/
│       │   ├── db.js             # Mongoose connection (offline-tolerant)
│       │   └── languages.js      # Language registry + provider code mappings
│       ├── middleware/
│       │   └── authMiddleware.js # JWT verification for REST routes
│       ├── models/               # Mongoose schemas
│       │   ├── User.js
│       │   ├── Meeting.js
│       │   ├── MeetingParticipant.js
│       │   ├── MeetingEvent.js
│       │   ├── Contact.js
│       │   └── Notification.js
│       ├── controllers/          # Route handlers
│       │   ├── authController.js
│       │   ├── userController.js
│       │   ├── meetingController.js
│       │   ├── contactController.js
│       │   └── notificationController.js
│       ├── routes/               # Express routers
│       │   ├── authRoutes.js
│       │   ├── userRoutes.js
│       │   ├── meetingRoutes.js
│       │   ├── contactRoutes.js
│       │   └── notificationRoutes.js
│       └── services/             # External API integrations
│           ├── geminiService.js      # STT + translation (Gemini 3)
│           ├── elevenlabsService.js  # TTS orchestrator
│           ├── bhashiniService.js    # Indian-language TTS
│           ├── deepgramService.js    # Legacy STT (unused in pipeline)
│           ├── emailService.js       # SMTP password-reset emails
│           └── notificationService.js# Real-time notification dispatch
└── frontend/
    ├── package.json
    ├── .env.example
    └── src/
        ├── client.js / router.js / server.js   # TanStack Start entry
        ├── context/
        │   ├── AuthContext.jsx    # Auth state, token handling
        │   └── SocketContext.jsx  # Shared authenticated socket
        ├── hooks/                 # useRequireAuth, useInView
        ├── components/
        │   ├── auth/AuthModal.jsx
        │   ├── dashboard/         # Layout, modals, NotificationBell
        │   └── landing/           # Marketing sections
        └── routes/
            ├── index.jsx              # Landing page
            ├── dashboard.jsx          # Home dashboard
            ├── meetings.jsx           # Schedule / manage meetings
            ├── room.jsx               # Live meeting room (WebRTC + AI pipeline)
            ├── contacts.jsx           # Contact management
            ├── settings.jsx           # Profile / language / password
            ├── language-preferences.jsx
            └── reset-password.jsx
```

---

## Installation & Setup

### Prerequisites

- **Node.js** ≥ 18
- **MongoDB** (local instance or Atlas connection string)
- API keys: Google Gemini, ElevenLabs (optional: Bhashini, SMTP, Google OAuth)

### 1. Clone & install

```bash
git clone https://github.com/varunale19/live-lingua-spark.git
cd live-lingua-spark

npm install                  # root dev dependency (concurrently)
cd backend && npm install
cd ../frontend && npm install
```

### 2. Configure environment

```bash
cp backend/.env.example backend/.env     # fill in values
cp frontend/.env.example frontend/.env   # optional overrides
```

### 3. Start MongoDB

```bash
# Local MongoDB must be running, or set MONGODB_URI to Atlas
# Default fallback: mongodb://127.0.0.1:27017/lingualive
```

### 4. Run

```bash
# From repo root — starts BOTH frontend and backend
npm run dev
```

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 (Vite default; 8080/8081 also allowed by CORS) |
| Backend API | http://localhost:5000 |
| Health check | http://localhost:5000/api/health |

Or run separately:

```bash
npm run dev:backend     # node src/server.js
npm run dev:frontend    # vite dev
```

> **Note:** the frontend currently hardcodes `http://localhost:5000` for REST calls; only the Socket.IO URL is configurable via `VITE_SOCKET_URL`. See [Limitations](#limitations--future-work).

---

## Environment Variables

### `backend/.env`

| Variable | Required | Purpose |
|---|---|---|
| `PORT` | No | Backend port (default `5000`) |
| `MONGODB_URI` | Yes* | MongoDB connection string |
| `JWT_SECRET` | Yes | JWT signing secret |
| `FRONTEND_URL` | Yes | Frontend origin for CORS, OAuth redirect, meeting links |
| `NODE_ENV` | No | `production` enables secure cookies & disables dev reset link |
| `GEMINI_API_KEY` | Yes | Google Gemini API key (STT + translation) |
| `ELEVENLABS_API_KEY` | Yes | ElevenLabs TTS |
| `BHASHINI_API_KEY` / `BHASHINI_INFERENCE_API_KEY` | No | Bhashini TTS (Indian languages) |
| `BHASHINI_USER_ID` | No | Bhashini user ID |
| `DEEPGRAM_API_KEY` | No | Legacy STT — not used by active pipeline |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `EMAIL_FROM` | No | Password-reset emails |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALLBACK_URL` | No | Google OAuth |

\* Server starts without MongoDB (offline mode) but auth/meetings won't persist.

### `frontend/.env`

| Variable | Required | Purpose |
|---|---|---|
| `VITE_SOCKET_URL` | No | Socket.IO backend URL (default `http://localhost:5000`) |

See `.env.example` files in each directory for templates.

---

## API & Socket.IO Reference

### REST Endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Create account |
| POST | `/api/auth/login` | — | Login (sets JWT cookie) |
| GET | `/api/auth/me` | ✅ | Current user profile |
| POST | `/api/auth/logout` | — | Clear session |
| POST | `/api/auth/change-password` | ✅ | Change password |
| POST | `/api/auth/forgot-password` | — | Send reset email |
| POST | `/api/auth/reset-password` | — | Reset with token |
| GET | `/api/auth/google` | — | Start Google OAuth |
| GET | `/api/auth/google/callback` | — | OAuth callback |
| GET | `/api/user/languages` | — | Supported languages |
| GET/PUT | `/api/user/listening-language` | ✅ | Get/set listening language |
| PUT | `/api/user/profile` | ✅ | Update profile |
| POST | `/api/meetings/verify` | — | Validate meeting code + password |
| POST | `/api/meetings/create` | ✅ | Create meeting |
| POST | `/api/meetings/join` | ✅ | Join meeting |
| POST | `/api/meetings/end` | ✅ | End meeting |
| POST | `/api/meetings/cancel` | ✅ | Cancel meeting |
| GET | `/api/meetings/room-info/:meetingId` | ✅ | Room details |
| GET | `/api/meetings` | ✅ | List my meetings |
| GET/POST | `/api/contacts` | ✅ | List / add contacts |
| GET/PUT/DELETE | `/api/contacts/:id` | ✅ | Contact CRUD |
| GET | `/api/notifications` | ✅ | List notifications |
| GET | `/api/notifications/unread-count` | ✅ | Unread count |
| PATCH | `/api/notifications/:id/read` | ✅ | Mark read |
| PATCH | `/api/notifications/mark-all-read` | ✅ | Mark all read |
| DELETE | `/api/notifications/:id` | ✅ | Delete notification |
| GET | `/api/health` | — | Service health + key presence |

### Socket.IO Events

| Event | Direction | Description |
|---|---|---|
| `join-room` | C→S | Join meeting room (auth required) |
| `room-participants-updated` | S→C | Participant list broadcast |
| `user-joined-webrtc` / `user-left-webrtc` | S→C | Peer join/leave signals |
| `change-listening-language` | C→S | Update own listening language mid-call |
| `webrtc-offer` / `webrtc-answer` / `webrtc-ice-candidate` | relay | WebRTC signaling |
| `speech-audio-chunk` | C→S | `{roomId, audioBase64, mimeType}` — 16kHz WAV |
| `ai-translation-status` | S→C | Pipeline status: LISTENING → TRANSCRIBING → SPEECH_DETECTED → TRANSLATING → SYNTHESIZING → COMPLETED |
| `translated-speech-delivered` | S→C (targeted) | `{translatedText, audioBase64, targetListeningLanguage, isSpeaker, ...}` |
| `notification:new` | S→C | Real-time notification on `user:{id}` room |

---

## Database Design

| Model | Key Fields | Purpose |
|---|---|---|
| **User** | name, email, googleId, password (bcrypt), listeningLanguage, passwordResetToken/Expires | Accounts & default listening language |
| **Meeting** | meetingId (unique code), name, meetingPasswordHash, hostId, invitedParticipantIds, participantIds, status, startedAt/endedAt | Scheduled/live meetings |
| **MeetingParticipant** | userId, meetingId, listeningLanguage, joinedAt, leftAt | Per-meeting language + attendance |
| **MeetingEvent** | meetingId, participantId, listeningLanguage, duration, translatedSegmentsCount | Participation analytics |
| **Contact** | ownerId, name, email, preferredLanguage, phone, notes, lastMeetingAt | User contact book |
| **Notification** | recipientId, senderId, type, title, message, meetingId, meetingCode, read | Meeting invites & alerts |

---

## Screenshots & Demo

> 📸 **Screenshot placeholders** — capture and add real images under `docs/screenshots/` (e.g., `landing.png`, `dashboard.png`, `room.png`, `languages.png`, `translation.png`), then replace the table below with image links.

| Planned | Planned |
|---|---|
| Landing page | Dashboard |
| Meeting room | Language selection |
| Live translation panel | — |

---

## Security

- **JWT auth** — signed tokens in `httpOnly` cookies (`sameSite=lax`, `secure` in production); Bearer-token fallback for API clients.
- **Socket.IO auth middleware** — every socket connection verifies the JWT and loads the user before any event is handled.
- **bcrypt password hashing** — cost factor 10; passwords never stored in plaintext.
- **Password reset** — SHA-256-hashed single-use tokens with 1-hour expiry; generic response prevents user enumeration.
- **CORS allowlist** — only configured origins (`localhost:5173/8080/8081`, `FRONTEND_URL`) for both Express and Socket.IO.
- **API keys server-side only** — Gemini/ElevenLabs/Bhashini/SMTP keys live in `backend/.env`, never exposed to the client.
- **Rate limiting** — audio chunks capped at 120/min per socket.
- **Meeting passwords** — bcrypt-hashed, verified before room join.
- **Input limits** — JSON body limit 50 MB; transcript stitching bounded by time/size caps.

---

## Limitations & Future Work

### Current limitations

- **Frontend REST URLs are hardcoded** to `http://localhost:5000` — only `VITE_SOCKET_URL` is configurable; deployment requires code changes or a proxy.
- **In-memory room state** — `roomsMap` lives in process memory; a backend restart drops active rooms (DB participation records persist).
- **Sequential AI pipeline** — STT → translate → TTS are awaited per chunk per recipient; large rooms increase latency.
- **2-second audio chunks** — very short utterances may reduce STT/language-detection accuracy.
- **Gemini STT can hallucinate on non-speech audio** — mitigated by a client-side RMS energy gate, but loud noise/music may still produce false transcripts.
- **Deepgram service retained but unused** — kept for reference; the active pipeline is Gemini-only because Deepgram lacks Telugu/Tamil/Kannada/etc. STT.
- **No TURN server** — WebRTC relies on Google STUN only; restrictive NATs may fail.
- **No recording, chat, or screen-share AI translation** — video/screen share exists via WebRTC but isn't translated.
- **MongoDB optional at boot** — server runs "offline" without it; auth-dependent features fail silently.

### Future improvements

- Configurable API base URL + environment-driven CORS for production deploys.
- Redis-backed room state for horizontal scaling.
- Parallel per-recipient translation/TTS with streaming audio.
- TURN server integration (e.g., coturn / managed WebRTC).
- Meeting recording & post-call translated transcripts.
- Push-to-talk / VAD-based chunking for better utterance boundaries.

---

## Contributing

Contributions are welcome! Please:

1. Fork the repository and create a feature branch.
2. Keep changes focused; follow existing code style (ESM JavaScript, no new comments unless needed).
3. Test the full pipeline locally — STT, translation, and TTS require valid API keys.
4. Open a pull request with a clear description of the change and how you tested it.

For bugs, include browser console + backend terminal logs — the pipeline emits detailed `[STT]`, `[Gemini]`, `[TTS]`, and `[SOCKET DELIVERY]` traces.

---

## License

No license file is currently present in this repository. All rights reserved by the author unless otherwise stated.

---

## Author

**[varunale19](https://github.com/varunale19)** — [live-lingua-spark](https://github.com/varunale19/live-lingua-spark)
