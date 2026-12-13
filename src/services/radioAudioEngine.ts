import type { TeamRadioClip } from '../types/f1';

const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Web Audio powered team-radio player.
 *
 * Real OpenF1 `.mp3` clips are played through an `HTMLAudioElement`. When CORS allows it the
 * element is routed through a `MediaElementAudioSourceNode` + `AnalyserNode` so the UI can draw
 * a live waveform. When the clip is missing, blocked or fails, the engine falls back to a short
 * synthesized radio squelch plus a speech-like envelope so playback and the waveform always work.
 */
export class RadioAudioEngine {
  private audio: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;

  private fallbackTimer: number | null = null;
  private fallbackNodes: AudioNode[] = [];

  private currentClipId: string | null = null;
  private playing = false;
  private duration = 0;
  private startedAt = 0;
  private usingAnalyser = false;
  private onEndedCb: (() => void) | null = null;
  private endedHandler: (() => void) | null = null;
  private errorHandler: (() => void) | null = null;

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  async playClip(clip: TeamRadioClip, onEnded?: () => void): Promise<void> {
    this.stop();

    this.currentClipId = clip.id;
    this.playing = true;
    this.duration = Math.max(0.6, clip.durationSec || 4);
    this.startedAt = nowMs();
    this.onEndedCb = onEnded ?? null;

    const ctx = this.ensureContext();
    if (ctx) {
      try {
        if (ctx.state === 'suspended') await ctx.resume();
      } catch {
        /* autoplay policy: ignore, the fallback still animates */
      }
      this.playSquelch();
    }

    if (clip.recordingUrl) {
      const played = await this.tryPlayUrl(clip.recordingUrl);
      if (played) {
        if (this.currentClipId !== clip.id) {
          this.cleanup();
          return;
        }
        return;
      }
    }

    // A stop() may have happened while the MP3 was loading.
    if (this.currentClipId !== clip.id) return;
    this.startFallback();
  }

  stop(): void {
    this.onEndedCb = null;
    this.cleanup();
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getCurrentClipId(): string | null {
    return this.currentClipId;
  }

  getProgress(): number {
    if (!this.playing) return 0;
    if (this.audio && Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
      return clamp01(this.audio.currentTime / this.audio.duration);
    }
    if (this.duration <= 0) return 0;
    return clamp01((nowMs() - this.startedAt) / 1000 / this.duration);
  }

  getWaveformLevels(barCount = 32): number[] {
    const bars = Math.max(1, Math.floor(barCount));
    const out = new Array<number>(bars).fill(0);
    if (!this.playing) return out;

    if (this.usingAnalyser && this.analyser && this.freqData) {
      this.analyser.getByteFrequencyData(this.freqData);
      const bins = this.freqData.length;
      const usable = Math.max(1, Math.floor(bins * 0.6));
      let anySignal = false;
      for (let i = 0; i < bars; i++) {
        const start = Math.floor((i / bars) * usable);
        const end = Math.max(start + 1, Math.floor(((i + 1) / bars) * usable));
        let sum = 0;
        for (let j = start; j < end; j++) sum += this.freqData[j];
        const value = clamp01((sum / (end - start) / 255) * 1.35);
        if (value > 0.01) anySignal = true;
        out[i] = value;
      }
      // CORS-tainted media produces an all-zero analyser: fall through to the envelope.
      if (anySignal) return out;
    }

    const t = (nowMs() - this.startedAt) / 1000;
    for (let i = 0; i < bars; i++) {
      const speech =
        Math.abs(Math.sin(t * 7.3 + i * 0.55)) * 0.6 +
        Math.abs(Math.sin(t * 2.1 + i * 0.17)) * 0.4;
      const gate = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.7 + i * 0.07));
      out[i] = clamp01(speech * gate);
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Web Audio setup
  // -------------------------------------------------------------------------

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.9;
      this.masterGain.connect(this.ctx.destination);
      return this.ctx;
    } catch {
      this.ctx = null;
      this.masterGain = null;
      return null;
    }
  }

  /** Two short cockpit-radio beeps before the message. */
  private playSquelch(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return;
    const t0 = ctx.currentTime;
    const beeps: Array<{ at: number; freq: number; dur: number }> = [
      { at: 0, freq: 1180, dur: 0.055 },
      { at: 0.085, freq: 1560, dur: 0.055 },
    ];
    for (const beep of beeps) {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = beep.freq;
        gain.gain.setValueAtTime(0.0001, t0 + beep.at);
        gain.gain.exponentialRampToValueAtTime(0.06, t0 + beep.at + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + beep.at + beep.dur);
        osc.connect(gain);
        gain.connect(master);
        osc.start(t0 + beep.at);
        osc.stop(t0 + beep.at + beep.dur + 0.01);
      } catch {
        /* ignore one failed beep */
      }
    }
  }

  // -------------------------------------------------------------------------
  // Real .mp3 playback
  // -------------------------------------------------------------------------

  private async tryPlayUrl(url: string): Promise<boolean> {
    if (typeof Audio === 'undefined') return false;

    // Attempt 1: CORS-enabled element routed through the analyser for a live waveform.
    const corsAudio = new Audio();
    corsAudio.crossOrigin = 'anonymous';
    corsAudio.preload = 'auto';
    corsAudio.src = url;
    const connected = this.connectAnalyser(corsAudio);
    if (await this.tryPlayElement(corsAudio)) {
      this.audio = corsAudio;
      this.usingAnalyser = connected;
      this.attachHandlers(corsAudio);
      return true;
    }
    this.disconnectAnalyser();

    // Attempt 2: plain playback without CORS (waveform falls back to the envelope).
    const plainAudio = new Audio();
    plainAudio.preload = 'auto';
    plainAudio.src = url;
    if (await this.tryPlayElement(plainAudio)) {
      this.audio = plainAudio;
      this.usingAnalyser = false;
      this.attachHandlers(plainAudio);
      return true;
    }

    return false;
  }

  private connectAnalyser(audio: HTMLAudioElement): boolean {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return false;
    try {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      const source = ctx.createMediaElementSource(audio);
      source.connect(analyser);
      analyser.connect(master);
      this.analyser = analyser;
      this.source = source;
      this.freqData = new Uint8Array(analyser.frequencyBinCount);
      return true;
    } catch {
      this.analyser = null;
      this.source = null;
      this.freqData = null;
      return false;
    }
  }

  private disconnectAnalyser(): void {
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        /* already disconnected */
      }
      this.source = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        /* already disconnected */
      }
      this.analyser = null;
    }
    this.freqData = null;
  }

  private async tryPlayElement(audio: HTMLAudioElement): Promise<boolean> {
    try {
      const promise = audio.play();
      if (promise) await promise;
      return true;
    } catch {
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        /* ignore */
      }
      return false;
    }
  }

  private attachHandlers(audio: HTMLAudioElement): void {
    this.endedHandler = () => this.finish();
    this.errorHandler = () => this.finish();
    audio.addEventListener('ended', this.endedHandler, { once: true });
    audio.addEventListener('error', this.errorHandler, { once: true });
  }

  // -------------------------------------------------------------------------
  // Synthesized fallback
  // -------------------------------------------------------------------------

  private startFallback(): void {
    this.usingAnalyser = false;
    const ctx = this.ctx;
    const master = this.masterGain;

    if (ctx && master) {
      try {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        const t0 = ctx.currentTime;
        const end = t0 + this.duration;

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, t0);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(850, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.012, t0 + 0.08);
        gain.gain.setValueAtTime(0.012, Math.max(t0 + 0.1, end - 0.12));
        gain.gain.exponentialRampToValueAtTime(0.0001, end);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        osc.start(t0);
        osc.stop(end + 0.05);
        this.fallbackNodes.push(osc, filter, gain);
      } catch {
        /* silent fallback is fine */
      }
    }

    this.fallbackTimer = setTimeout(() => {
      this.fallbackTimer = null;
      this.finish();
    }, this.duration * 1000);
  }

  private stopFallbackNodes(): void {
    for (const node of this.fallbackNodes) {
      try {
        node.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    this.fallbackNodes = [];
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  private finish(): void {
    const callback = this.onEndedCb;
    this.onEndedCb = null;
    this.cleanup();
    if (callback) {
      try {
        callback();
      } catch {
        /* never let a UI callback break playback */
      }
    }
  }

  private cleanup(): void {
    if (this.audio) {
      if (this.endedHandler) this.audio.removeEventListener('ended', this.endedHandler);
      if (this.errorHandler) this.audio.removeEventListener('error', this.errorHandler);
      try {
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load();
      } catch {
        /* ignore */
      }
      this.audio = null;
    }
    this.endedHandler = null;
    this.errorHandler = null;

    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.stopFallbackNodes();
    this.disconnectAnalyser();

    this.playing = false;
    this.currentClipId = null;
    this.duration = 0;
    this.usingAnalyser = false;
  }
}

export const radioAudioEngine = new RadioAudioEngine();
