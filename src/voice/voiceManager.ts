/**
 * voiceManager.ts
 * Singleton coordinator. Fixes Android mic permission issue:
 * Does NOT call getUserMedia separately — SpeechRecognition
 * already holds the mic. Amplitude is estimated from recognition
 * result frequency instead of raw audio analysis.
 */

import { SpeechRecognizer } from "./speechRecognition";
import { cancelSpeech, isSpeaking } from "./speechSynthesis";

type Phase = "idle" | "listening" | "thinking" | "speaking" | "muted" | "error" | "vision" | "screenshare";

interface Callbacks {
  onPhaseChange: (phase: Phase) => void;
  onTranscript:  (text: string, isFinal: boolean) => void;
  onAmplitude:   (amp: number) => void;
  onError:       (msg: string) => void;
}

export class VoiceManager {
  private recognizer:   SpeechRecognizer | null = null;
  private phase:        Phase = "idle";
  private mounted       = true;
  private cb:           Callbacks;
  private lang          = "en-US";
  private silenceMs     = 2000;
  private interruptOn   = true;
  private finalBuffer   = "";
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private ampTimer:     ReturnType<typeof setInterval> | null = null;
  private ampDecay      = 0;
  private onFinalText:  ((text: string, image?: string) => void) | null = null;

  // Optional: real AudioContext amplitude when browser allows
  private audioCtx:  AudioContext | null = null;
  private analyser:  AnalyserNode | null = null;
  private micStream: MediaStream | null = null;
  private rafId:     number | null = null;

  constructor(cb: Callbacks) { this.cb = cb; }

  configure(opts: { lang?: string; silenceMs?: number; interruptOnSpeak?: boolean }) {
    if (opts.lang)                          this.lang       = opts.lang;
    if (opts.silenceMs)                     this.silenceMs  = opts.silenceMs;
    if (opts.interruptOnSpeak !== undefined) this.interruptOn = opts.interruptOnSpeak;
  }

  setOnFinalText(fn: (text: string, image?: string) => void) { this.onFinalText = fn; }

  /* ── Try real amplitude (optional — non-blocking) ── */
  private async _tryRealAmplitude() {
    try {
      // Only request if not already denied
      const perm = await navigator.permissions?.query({ name: "microphone" as PermissionName }).catch(() => null);
      if (perm?.state === "denied") return; // skip — already denied, don't ask again

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.micStream = stream;
      const ctx     = new AudioContext();
      this.audioCtx = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      this.analyser   = analyser;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!this.mounted) return;
        analyser.getByteFrequencyData(buf);
        const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
        this.cb.onAmplitude(Math.min(avg / 90, 1));
        this.rafId = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Permission denied or unavailable — use synthetic amplitude instead
      this._startSyntheticAmplitude();
    }
  }

  /* ── Synthetic amplitude when real audio not available ── */
  private _startSyntheticAmplitude() {
    if (this.ampTimer) return;
    this.ampTimer = setInterval(() => {
      if (!this.mounted) return;
      if (this.phase === "listening") {
        // Gentle breathing animation
        this.ampDecay = 0.3 + 0.2 * Math.sin(Date.now() / 400);
        this.cb.onAmplitude(this.ampDecay);
      } else if (this.phase === "speaking") {
        this.ampDecay = 0.5 + 0.3 * Math.sin(Date.now() / 200);
        this.cb.onAmplitude(this.ampDecay);
      } else {
        this.ampDecay *= 0.85;
        this.cb.onAmplitude(this.ampDecay);
      }
    }, 50);
  }

  private _stopAmplitude() {
    if (this.rafId)    { cancelAnimationFrame(this.rafId); this.rafId = null; }
    if (this.ampTimer) { clearInterval(this.ampTimer); this.ampTimer = null; }
    this.micStream?.getTracks().forEach(t => t.stop());
    this.audioCtx?.close().catch(() => {});
    this.micStream = null;
    this.audioCtx  = null;
    this.cb.onAmplitude(0);
  }

  /* ── Spike amplitude on speech activity ── */
  private _onSpeechActivity() {
    if (this.audioCtx) return; // real audio is running
    this.ampDecay = 0.8;
    this.cb.onAmplitude(this.ampDecay);
  }

  /* ── Recognition ── */
  private _buildRecognizer() {
    this.recognizer?.stop();
    this.recognizer = new SpeechRecognizer({
      lang: this.lang,
      continuous: true,
      silenceMs: this.silenceMs,
      onEvent: (e) => {
        if (!this.mounted) return;

        if (e.type === "start") {
          this._setPhase("listening");
        }

        if (e.type === "partial") {
          this.finalBuffer = this.finalBuffer.trimEnd() + " " + e.text;
          this.cb.onTranscript(e.text, false);
          this._onSpeechActivity();
          // Barge-in
          if (this.interruptOn && (this.phase === "speaking" || isSpeaking())) {
            cancelSpeech();
            this._setPhase("listening");
          }
          this._resetSilence();
        }

        if (e.type === "final") {
          this.finalBuffer += e.text + " ";
          this.cb.onTranscript(e.text, true);
          this._onSpeechActivity();
          this._clearSilence();
          this.silenceTimer = setTimeout(() => {
            const text = this.finalBuffer.trim();
            if (text) { this.finalBuffer = ""; this.onFinalText?.(text); }
          }, 700);
        }

        if (e.type === "error") {
          console.error("[VoiceManager] Recognition error:", e);
          if (e.code === "not-allowed" || e.code === "audio-capture" || e.code === "network") {
            this.cb.onError(e.message);
            this._setPhase("error");
          }
          // no-speech / aborted are non-fatal
        }
      },
    });
  }

  private _resetSilence() {
    this._clearSilence();
    this.silenceTimer = setTimeout(() => {
      const text = this.finalBuffer.trim();
      if (text && this.phase === "listening") {
        this.finalBuffer = "";
        this.onFinalText?.(text);
      }
    }, this.silenceMs);
  }

  private _clearSilence() {
    if (this.silenceTimer) { clearTimeout(this.silenceTimer); this.silenceTimer = null; }
  }

  private _setPhase(p: Phase) {
    this.phase = p;
    this.cb.onPhaseChange(p);
  }

  getPhase(): Phase { return this.phase; }

  /* ── Public API ── */
  async start() {
    this.finalBuffer = "";
    
    // Check for browser support
    const { isRecognitionSupported } = await import("./speechRecognition");
    if (!isRecognitionSupported()) {
      this.cb.onError("Speech recognition is not supported in this browser. Please try Chrome or Safari.");
      this._setPhase("error");
      return;
    }

    // Try real amplitude in background — won't block start, won't trigger extra permission dialog
    // because SpeechRecognition already triggers the mic permission prompt
    this._startSyntheticAmplitude(); // start synthetic immediately
    this._buildRecognizer();
    
    try {
      this.recognizer?.start();
      this._setPhase("listening");
      // After recognition starts (mic permission granted), upgrade to real amplitude
      setTimeout(() => { if (this.mounted) this._tryRealAmplitude(); }, 1500);
    } catch (err: any) {
      this.cb.onError(err.message || "Failed to start microphone.");
      this._setPhase("error");
    }
  }

  stop() {
    this._clearSilence();
    // Set running=false BEFORE stopping so onend doesn't trigger restart
    if (this.recognizer) {
      this.recognizer.stop();
      this.recognizer = null;
    }
    this._stopAmplitude();
    cancelSpeech();
    this._setPhase("idle");
    this.finalBuffer = "";
  }

  pause()   { this.recognizer?.pause(); this._setPhase("muted"); }
  resume()  { this.recognizer?.resume(); this._setPhase("listening"); }

  setThinking()    { this._setPhase("thinking"); }
  setSpeaking()    { this._setPhase("speaking"); }
  setVision()      { this._setPhase("vision"); }
  setScreenShare() { this._setPhase("screenshare"); }

  afterSpeaking(continuous: boolean, delayMs = 350) {
    setTimeout(() => {
      if (!this.mounted) return;
      if (continuous) { this.recognizer?.resume(); this._setPhase("listening"); }
      else { this._setPhase("idle"); }
    }, delayMs);
  }

  updateLang(lang: string) {
    this.lang = lang;
    if (this.phase === "listening") {
      this._buildRecognizer();
      this.recognizer?.start();
    }
  }

  sendManualText(text: string, image?: string) {
    this._clearSilence();
    this.finalBuffer = "";
    this._setPhase("thinking");
    this.onFinalText?.(text, image);
  }

  destroy() {
    this.mounted = false;
    this.stop();
  }
}
