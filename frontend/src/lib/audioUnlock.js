/**
 * Persistent Web AudioContext & Autoplay Unlocker for LinguaLive AI
 * Maintains a single AudioContext across route navigation and active meetings,
 * unlocking browser autoplay synchronously during user-initiated join actions
 * so translated audio plays automatically for all participants (2, 3, 4, 5+).
 */

const GLOBAL_CTX_KEY = "__lingualivePlaybackAudioCtx";
const GLOBAL_UNLOCKED_KEY = "__lingualiveAudioUnlocked";

export function getPlaybackAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx = window[GLOBAL_CTX_KEY];
  if (!ctx || ctx.state === "closed") {
    ctx = new AudioCtx();
    window[GLOBAL_CTX_KEY] = ctx;
  }
  return ctx;
}

export function isPlaybackAudioUnlocked() {
  if (typeof window === "undefined") return false;
  const ctx = window[GLOBAL_CTX_KEY];
  return Boolean(window[GLOBAL_UNLOCKED_KEY] && ctx && ctx.state === "running");
}

/**
 * Call synchronously inside user-gesture handlers (Join button click, Password submit,
 * Mic toggle, Enable Audio button, or window pointerdown/keydown).
 */
export async function unlockAudioOnUserGesture() {
  const ctx = getPlaybackAudioContext();
  if (!ctx) return { unlocked: false, state: "unsupported", context: null };

  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    // Play a 1-sample silent buffer cleanly to unlock Web Audio output in strict browsers
    if (ctx.state === "running") {
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.buffer = buffer;
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(0);
      window[GLOBAL_UNLOCKED_KEY] = true;
    }
  } catch (err) {
    console.warn("[AUDIO] Context unlock warning:", err?.message || err);
  }

  return {
    unlocked: ctx.state === "running",
    state: ctx.state,
    context: ctx,
  };
}

function base64ToArrayBuffer(base64) {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Plays base64-encoded TTS audio (MP3 or WAV) through the persistent unlocked AudioContext
 * using AudioBufferSourceNode, avoiding per-clip `new Audio()` autoplay rejections.
 * Falls back cleanly to HTML5 Audio if decodeAudioData fails on an exotic codec.
 */
export async function playTranslatedAudio({
  audioBase64,
  mimeType = "audio/mpeg",
  volume = 0.95,
  onStart,
  onEnded,
  onBlocked,
  onError,
}) {
  if (!audioBase64) {
    onEnded?.();
    return { stop: () => {} };
  }

  const ctx = getPlaybackAudioContext();
  if (ctx) {
    try {
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      if (ctx.state !== "running") {
        onBlocked?.("AudioContext is suspended awaiting user interaction");
        return { stop: () => {} };
      }

      const rawBuffer = base64ToArrayBuffer(audioBase64);
      const decoded = await ctx.decodeAudioData(rawBuffer.slice(0));
      const source = ctx.createBufferSource();
      const gainNode = ctx.createGain();
      gainNode.gain.value = volume;
      source.buffer = decoded;
      source.connect(gainNode);
      gainNode.connect(ctx.destination);

      let stopped = false;
      source.onended = () => {
        if (!stopped) {
          stopped = true;
          try {
            source.disconnect();
            gainNode.disconnect();
          } catch (_) {}
          onEnded?.();
        }
      };

      onStart?.();
      source.start(0);
      window[GLOBAL_UNLOCKED_KEY] = true;

      return {
        stop: () => {
          if (!stopped) {
            stopped = true;
            try {
              source.stop(0);
            } catch (_) {}
            try {
              source.disconnect();
              gainNode.disconnect();
            } catch (_) {}
          }
        },
      };
    } catch (ctxErr) {
      // If AudioContext decode fails for an uncommon encoding, try HTML5 Audio fallback below
      if (ctx.state === "suspended") {
        onBlocked?.(ctxErr?.message || "AudioContext suspended");
        return { stop: () => {} };
      }
      console.warn("[AUDIO] Web Audio decode fallback triggered:", ctxErr?.message || ctxErr);
    }
  }

  // HTML5 Audio fallback
  try {
    const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
    audio.volume = volume;
    let settled = false;

    const cleanup = () => {
      audio.onended = null;
      audio.onerror = null;
    };

    audio.onended = () => {
      if (!settled) {
        settled = true;
        cleanup();
        onEnded?.();
      }
    };
    audio.onerror = (ev) => {
      if (!settled) {
        settled = true;
        cleanup();
        onError?.(ev);
      }
    };

    await audio.play();
    onStart?.();
    return {
      stop: () => {
        settled = true;
        cleanup();
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch (_) {}
      },
    };
  } catch (playErr) {
    if (playErr?.name === "NotAllowedError" || /not allowed|gesture|interact/i.test(playErr?.message || "")) {
      onBlocked?.(playErr?.message || "Autoplay blocked");
    } else {
      onError?.(playErr);
    }
    return { stop: () => {} };
  }
}
