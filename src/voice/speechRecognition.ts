/**
 * speechRecognition.ts — Fixed mic on/off cycling bug.
 * Root cause: r.onend auto-restarted even after explicit stop(),
 * causing the mic to flash on/off every few seconds.
 */

export type RecognitionEvent =
  | { type: "partial"; text: string; confidence: number }
  | { type: "final";   text: string; confidence: number }
  | { type: "error";   code: string; message: string }
  | { type: "start" }
  | { type: "end" };

export interface RecognitionConfig {
  lang: string;
  continuous: boolean;
  silenceMs: number;
  onEvent: (e: RecognitionEvent) => void;
}

const SRC: typeof SpeechRecognition | undefined =
  (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

export function isRecognitionSupported() { return !!SRC; }

export class SpeechRecognizer {
  private r:        SpeechRecognition | null = null;
  private running   = false;  // user-controlled: should it be running?
  private paused    = false;
  private cfg:      RecognitionConfig;
  private restartT: ReturnType<typeof setTimeout> | null = null;

  constructor(cfg: RecognitionConfig) { this.cfg = cfg; }

  start() {
    if (!SRC || this.running) return;
    this.running = true;
    this.paused  = false;
    this._build();
    this._start();
  }

  stop() {
    this.running = false;  // MUST set before calling r.stop() so onend doesn't restart
    this.paused  = false;
    if (this.restartT) { clearTimeout(this.restartT); this.restartT = null; }
    try { this.r?.stop(); } catch {}
    this.r = null;
  }

  pause() {
    if (!this.running) return;
    this.paused = true;
    try { this.r?.stop(); } catch {}
  }

  resume() {
    if (!this.running || !this.paused) return;
    this.paused = false;
    this._build();
    this._start();
  }

  updateLang(lang: string) {
    this.cfg.lang = lang;
    if (this.running && !this.paused) {
      try { this.r?.stop(); } catch {} // onend will rebuild with new lang
    }
  }

  private _start() {
    try { this.r?.start(); } catch { this.running = false; }
  }

  private _build() {
    if (!SRC) return;
    const r = new SRC();
    r.lang            = this.cfg.lang;
    r.continuous      = true;
    r.interimResults  = true;
    r.maxAlternatives = 1;

    r.onstart = () => this.cfg.onEvent({ type: "start" });

    r.onresult = (e) => {
      let partial = "", final = "", confidence = 0;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const alt = e.results[i][0];
        if (e.results[i].isFinal) { final += alt.transcript; confidence = alt.confidence; }
        else                       { partial += alt.transcript; confidence = alt.confidence; }
      }
      if (partial) this.cfg.onEvent({ type: "partial", text: partial, confidence });
      if (final)   this.cfg.onEvent({ type: "final",   text: final,   confidence });
    };

    r.onerror = (e) => {
      const msgs: Record<string, string> = {
        "not-allowed":  "Microphone permission denied. Please allow microphone access.",
        "no-speech":    "No speech detected.",
        "network":      "Network error during speech recognition.",
        "audio-capture":"No microphone found.",
        "aborted":      "Recognition aborted.",
      };
      // Only report real errors — no-speech and aborted are non-fatal
      if (e.error !== "aborted" && e.error !== "no-speech") {
        this.cfg.onEvent({ type: "error", code: e.error, message: msgs[e.error] || `Error: ${e.error}` });
      }
    };

    r.onend = () => {
      this.cfg.onEvent({ type: "end" });
      // Only auto-restart if explicitly running AND not paused AND not stopped
      // This is the fix for the mic on/off cycling bug
      if (this.running && !this.paused) {
        if (this.restartT) clearTimeout(this.restartT);
        this.restartT = setTimeout(() => {
          if (this.running && !this.paused) {
            this._build();
            this._start();
          }
        }, 300); // small delay prevents rapid restart loops
      }
    };

    this.r = r;
  }
}
