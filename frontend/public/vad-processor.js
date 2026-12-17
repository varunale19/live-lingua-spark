/**
 * LinguaLive AI — Continuous Speech AudioWorklet Processor with Adaptive VAD
 * Captures 20ms audio frames on the audio thread, prevents syllable clipping via
 * pre-roll buffering, splits long monologues at low-energy inter-word valleys
 * with a 300ms acoustic overlap, and signals speech activity transitions.
 */
class LinguaLiveVadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frameTarget = Math.max(128, Math.round(sampleRate * 0.02)); // ~20ms analysis window
    this.accBuffer = new Float32Array(this.frameTarget);
    this.accLen = 0;

    this.preRollMaxFrames = 18; // ~360ms pre-speech roll so initial consonants are preserved
    this.overlapMaxFrames = 15; // ~300ms acoustic overlap across forced continuous splits
    this.pauseFlushMs = 800; // Wait 800ms of silence before closing a sentence naturally
    this.minSpeechMs = 420;
    this.softSplitMs = 4800;
    this.maxSegmentMs = 6400;

    this.noiseFloorRms = 0.005;
    this.preRollFrames = [];
    this.segmentFrames = []; // [{ samples: Float32Array, rms: number }]
    this.segmentSamples = 0;
    this.inSpeech = false;
    this.speechMs = 0;
    this.silenceMs = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (msg && msg.type === "flush") {
        this._emitSegment(true, false);
      } else if (msg && msg.type === "reset") {
        this._resetState();
      }
    };
  }

  _resetState() {
    this.preRollFrames = [];
    this.segmentFrames = [];
    this.segmentSamples = 0;
    this.inSpeech = false;
    this.speechMs = 0;
    this.silenceMs = 0;
  }

  _computeRms(samples) {
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i];
      sumSq += v * v;
    }
    return Math.sqrt(sumSq / samples.length);
  }

  _emitSegment(isFinalSegment, keepOverlapTail) {
    if (this.segmentFrames.length === 0 || this.segmentSamples === 0) {
      if (isFinalSegment && this.inSpeech) {
        this.inSpeech = false;
        this.port.postMessage({ type: "activity", speaking: false });
      }
      return;
    }

    let emitFrames = this.segmentFrames;
    let carryFrames = [];

    if (!isFinalSegment && keepOverlapTail) {
      // Find lowest-energy frame in the trailing window (excluding very last frame)
      // to split cleanly at an inter-word micro-dip rather than mid-syllable.
      const totalMs = (this.segmentSamples / sampleRate) * 1000;
      let splitIdx = emitFrames.length;
      if (totalMs >= this.softSplitMs && emitFrames.length > 40) {
        const searchStart = Math.max(20, Math.floor(emitFrames.length * 0.85));
        let minRms = Infinity;
        let bestIdx = emitFrames.length;
        for (let i = searchStart; i < emitFrames.length - 4; i++) {
          if (emitFrames[i].rms < minRms) {
            minRms = emitFrames[i].rms;
            bestIdx = i + 1;
          }
        }
        splitIdx = bestIdx;
      }

      const postSplit = emitFrames.slice(splitIdx);
      const overlapStart = Math.max(0, splitIdx - this.overlapMaxFrames);
      const overlapSlice = emitFrames.slice(overlapStart, splitIdx);
      emitFrames = emitFrames.slice(0, splitIdx);
      carryFrames = overlapSlice.concat(postSplit);
    } else if (isFinalSegment && emitFrames.length > 14) {
      // Trim excessive trailing silence past ~240ms while preserving natural decay
      const speechThresh = Math.max(0.0085, this.noiseFloorRms * 2.1);
      let lastVoicedIdx = emitFrames.length - 1;
      while (lastVoicedIdx > 10 && emitFrames[lastVoicedIdx].rms < speechThresh * 0.85) {
        lastVoicedIdx--;
      }
      const keepEnd = Math.min(emitFrames.length, lastVoicedIdx + 12);
      emitFrames = emitFrames.slice(0, keepEnd);
    }

    let totalLen = 0;
    for (let i = 0; i < emitFrames.length; i++) totalLen += emitFrames[i].samples.length;

    if (totalLen > 0) {
      const merged = new Float32Array(totalLen);
      let offset = 0;
      for (let i = 0; i < emitFrames.length; i++) {
        merged.set(emitFrames[i].samples, offset);
        offset += emitFrames[i].samples.length;
      }
      const rms = this._computeRms(merged);
      this.port.postMessage(
        {
          type: "segment",
          pcm: merged,
          sampleRate,
          rms,
          isFinalSegment,
          overlapMs: isFinalSegment ? 0 : Math.round((this.overlapMaxFrames * this.frameTarget * 1000) / sampleRate),
        },
        [merged.buffer]
      );
    }

    if (isFinalSegment) {
      this.inSpeech = false;
      this.segmentFrames = [];
      this.segmentSamples = 0;
      this.speechMs = 0;
      this.silenceMs = 0;
      this.preRollFrames = [];
      this.port.postMessage({ type: "activity", speaking: false });
    } else {
      // Keep overlap tail + any post-split audio in the active utterance buffer
      this.segmentFrames = carryFrames.map((f) => ({
        samples: new Float32Array(f.samples),
        rms: f.rms,
      }));
      this.segmentSamples = this.segmentFrames.reduce((acc, f) => acc + f.samples.length, 0);
      this.speechMs = (this.segmentSamples / sampleRate) * 1000;
      this.silenceMs = 0;
    }
  }

  _processFrame(frameSamples) {
    const rms = this._computeRms(frameSamples);
    const frameMs = (frameSamples.length / sampleRate) * 1000;
    const speechThreshold = Math.max(0.0085, Math.min(0.032, this.noiseFloorRms * 2.4));

    if (!this.inSpeech) {
      if (rms >= speechThreshold) {
        this.inSpeech = true;
        this.silenceMs = 0;
        this.segmentFrames = [];
        this.segmentSamples = 0;
        this.speechMs = 0;

        for (let i = 0; i < this.preRollFrames.length; i++) {
          const pre = this.preRollFrames[i];
          this.segmentFrames.push(pre);
          this.segmentSamples += pre.samples.length;
        }
        this.preRollFrames = [];

        this.segmentFrames.push({ samples: frameSamples, rms });
        this.segmentSamples += frameSamples.length;
        this.speechMs += frameMs;
        this.port.postMessage({ type: "activity", speaking: true });
      } else {
        // Slowly adapt noise floor when idle
        this.noiseFloorRms = this.noiseFloorRms * 0.96 + Math.min(rms, 0.02) * 0.04;
        this.preRollFrames.push({ samples: frameSamples, rms });
        if (this.preRollFrames.length > this.preRollMaxFrames) {
          this.preRollFrames.shift();
        }
      }
      return;
    }

    // Currently in active utterance
    this.segmentFrames.push({ samples: frameSamples, rms });
    this.segmentSamples += frameSamples.length;

    if (rms >= speechThreshold * 0.88) {
      this.silenceMs = 0;
      this.speechMs += frameMs;
    } else {
      this.silenceMs += frameMs;
    }

    const totalMs = (this.segmentSamples / sampleRate) * 1000;

    // 1. Natural pause flush (end of sentence / clause pause)
    if (this.silenceMs >= this.pauseFlushMs) {
      if (this.speechMs >= this.minSpeechMs) {
        this._emitSegment(true, false);
      } else {
        // Short transient noise spike (click/cough) — discard cleanly
        this._resetState();
        this.port.postMessage({ type: "activity", speaking: false });
      }
      return;
    }

    // 2. Continuous speech soft-split (find quiet valley between words or cap at maxSegmentMs)
    if (totalMs >= this.softSplitMs && rms < speechThreshold * 1.1 && this.speechMs >= 1500) {
      this._emitSegment(false, true);
    } else if (totalMs >= this.maxSegmentMs) {
      this._emitSegment(false, true);
    }
  }

  process(inputs) {
    const input = inputs?.[0]?.[0];
    if (!input || input.length === 0) return true;

    let idx = 0;
    while (idx < input.length) {
      const remaining = this.frameTarget - this.accLen;
      const take = Math.min(remaining, input.length - idx);
      this.accBuffer.set(input.subarray(idx, idx + take), this.accLen);
      this.accLen += take;
      idx += take;

      if (this.accLen === this.frameTarget) {
        const frameCopy = new Float32Array(this.accBuffer);
        this.accLen = 0;
        this._processFrame(frameCopy);
      }
    }

    return true;
  }
}

registerProcessor("lingualive-vad-processor", LinguaLiveVadProcessor);
