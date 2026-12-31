import type { AudioBandLevels, AudioSourceMode } from '../types/subtitleModel';

const EMPTY_BANDS: AudioBandLevels = { bass: 0, mid: 0, treble: 0, rms: 0 };

/**
 * Web Audio FFT spectrum & beat synthesizer mirroring C++ KissFFT AudioAnalyzer.
 * Outputs smoothed normalized bands: bass (20-250Hz), mid (250-2000Hz), treble (2-8kHz), and RMS.
 */
export class AudioReactiveEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private monitorGain: GainNode | null = null;

  private mode: AudioSourceMode = 'off';
  private gain = 1.0;
  private monitorOutput = true;

  private freqData = new Uint8Array(512);
  private timeData = new Float32Array(1024);
  private smoothed: AudioBandLevels = { ...EMPTY_BANDS };
  private lastSampleMs = 0;

  // Test Beat synth scheduler
  private synthTimer: number | null = null;
  private synthStep = 0;

  // File playback state
  private audioEl: HTMLAudioElement | null = null;
  private mediaSrcNode: MediaElementAudioSourceNode | null = null;
  private fileObjectUrl: string | null = null;
  private fileName: string | null = null;

  // Video element source (cached once per HTMLVideoElement)
  private videoEl: HTMLVideoElement | null = null;
  private videoSrcNode: MediaElementAudioSourceNode | null = null;
  private videoMonitorGain: GainNode | null = null;

  // Microphone stream
  private micStream: MediaStream | null = null;
  private micSrcNode: MediaStreamAudioSourceNode | null = null;

  public getMode(): AudioSourceMode {
    return this.mode;
  }

  public getFileName(): string | null {
    return this.fileName;
  }

  public getMonitorOutput(): boolean {
    return this.monitorOutput;
  }

  public setMonitorOutput(enabled: boolean): void {
    this.monitorOutput = enabled;
    if (this.monitorGain && this.ctx) {
      this.monitorGain.gain.setTargetAtTime(
        enabled ? 0.35 : 0.0,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public setGain(nextGain: number): void {
    this.gain = Math.max(0.1, Math.min(3.0, nextGain));
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.0;

      this.monitorGain = this.ctx.createGain();
      this.monitorGain.gain.value = this.monitorOutput ? 0.35 : 0.0;
      this.monitorGain.connect(this.ctx.destination);

      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Float32Array(this.analyser.fftSize);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private stopActiveSources(): void {
    if (this.synthTimer !== null) {
      window.clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    if (this.audioEl) {
      this.audioEl.pause();
    }
    if (this.micSrcNode) {
      this.micSrcNode.disconnect();
      this.micSrcNode = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
  }

  public async setMode(nextMode: AudioSourceMode): Promise<void> {
    this.stopActiveSources();
    this.mode = nextMode;

    if (this.videoMonitorGain && this.ctx) {
      this.videoMonitorGain.gain.setTargetAtTime(
        nextMode === 'video' || nextMode === 'off' ? 1.0 : 0.0,
        this.ctx.currentTime,
        0.02
      );
    }

    if (nextMode === 'off') {
      return;
    }

    const ctx = this.ensureContext();
    if (!this.analyser || !this.monitorGain) return;

    if (nextMode === 'synth') {
      this.synthStep = 0;
      this.triggerSynthStep(ctx);
      this.synthTimer = window.setInterval(() => {
        if (this.mode === 'synth' && this.ctx) {
          this.triggerSynthStep(this.ctx);
        }
      }, 250); // 120 BPM 8th-notes
      return;
    }

    if (nextMode === 'file') {
      if (this.audioEl) {
        try {
          await this.audioEl.play();
        } catch {
          // Ignore autoplay block until user clicks play
        }
      }
      return;
    }

    if (nextMode === 'mic') {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (this.mode !== 'mic') {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      this.micStream = stream;
      this.micSrcNode = ctx.createMediaStreamSource(stream);
      this.micSrcNode.connect(this.analyser);
      return;
    }

    if (nextMode === 'video') {
      if (this.videoEl) {
        this.attachVideoElement(this.videoEl);
      }
      if (this.videoMonitorGain) {
        this.videoMonitorGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.02);
      }
    }
  }

  public attachVideoElement(videoEl: HTMLVideoElement | null): void {
    if (!videoEl) return;
    const ctx = this.ensureContext();
    if (!this.analyser || !this.monitorGain) return;

    if (this.videoEl !== videoEl) {
      if (this.videoSrcNode) {
        try {
          this.videoSrcNode.disconnect();
        } catch {
          // ignore disconnect errors
        }
        this.videoSrcNode = null;
      }
      this.videoEl = videoEl;
    }

    if (!this.videoMonitorGain) {
      this.videoMonitorGain = ctx.createGain();
      this.videoMonitorGain.gain.value = 1.0;
      this.videoMonitorGain.connect(this.monitorGain);
    }

    if (!this.videoSrcNode) {
      this.videoSrcNode = ctx.createMediaElementSource(videoEl);
      this.videoSrcNode.connect(this.analyser);
      this.videoSrcNode.connect(this.videoMonitorGain);
    }
  }

  public async loadAudioFile(file: File): Promise<string> {
    const ctx = this.ensureContext();
    if (!this.analyser || !this.monitorGain) return file.name;

    if (this.fileObjectUrl) {
      URL.revokeObjectURL(this.fileObjectUrl);
      this.fileObjectUrl = null;
    }

    const url = URL.createObjectURL(file);
    this.fileObjectUrl = url;
    this.fileName = file.name;

    if (!this.audioEl) {
      const el = document.createElement('audio');
      el.loop = true;
      el.crossOrigin = 'anonymous';
      this.audioEl = el;
      this.mediaSrcNode = ctx.createMediaElementSource(el);
      this.mediaSrcNode.connect(this.analyser);
      this.analyser.connect(this.monitorGain);
    }

    this.audioEl.src = url;
    await this.setMode('file');
    return file.name;
  }

  public getAudioElement(): HTMLAudioElement | null {
    return this.audioEl;
  }

  private triggerSynthStep(ctx: AudioContext): void {
    if (!this.analyser || !this.monitorGain) return;
    const now = ctx.currentTime;
    const step = this.synthStep % 8;
    this.synthStep++;

    // Beat 0, 4: Bauhaus Sub Kick (135Hz -> 42Hz)
    if (step === 0 || step === 4 || step === 6) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(step === 6 ? 110 : 145, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(step === 6 ? 0.45 : 0.85, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.analyser);
      gain.connect(this.monitorGain);
      osc.start(now);
      osc.stop(now + 0.24);
    }

    // Beat 2, 6: Midrange Chord Strike (440Hz + 660Hz)
    if (step === 2 || step === 6) {
      for (const freq of [330, 523.25]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.28, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(gain);
        gain.connect(this.analyser);
        gain.connect(this.monitorGain);
        osc.start(now);
        osc.stop(now + 0.2);
      }
    }

    // Offbeat Hi-Hat Treble Spark (highpass filtered impulse)
    if (step % 2 === 1) {
      const bufSize = Math.floor(ctx.sampleRate * 0.06);
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.35));
      }
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.26, now);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.analyser);
      g.connect(this.monitorGain);
      src.start(now);
    }
  }

  public sampleBands(nowMs: number): AudioBandLevels {
    const dt =
      this.lastSampleMs > 0
        ? Math.max(0.001, Math.min(0.1, (nowMs - this.lastSampleMs) / 1000))
        : 0.016;
    this.lastSampleMs = nowMs;

    let rawBass = 0;
    let rawMid = 0;
    let rawTreble = 0;
    let rawRms = 0;

    if (this.mode !== 'off' && this.analyser && this.ctx) {
      this.analyser.getByteFrequencyData(this.freqData);
      this.analyser.getFloatTimeDomainData(this.timeData);

      const sampleRate = this.ctx.sampleRate || 48000;
      const binHz = sampleRate / this.analyser.fftSize;

      const avgBand = (minHz: number, maxHz: number): number => {
        const b0 = Math.max(1, Math.floor(minHz / binHz));
        const b1 = Math.min(this.freqData.length - 1, Math.ceil(maxHz / binHz));
        if (b1 < b0) return 0;
        let sum = 0;
        for (let i = b0; i <= b1; i++) {
          sum += this.freqData[i] / 255;
        }
        return sum / (b1 - b0 + 1);
      };

      rawBass = avgBand(20, 250) * this.gain;
      rawMid = avgBand(250, 2000) * this.gain;
      rawTreble = avgBand(2000, 8000) * this.gain;

      let sq = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        sq += this.timeData[i] * this.timeData[i];
      }
      rawRms = Math.min(1.5, Math.sqrt(sq / this.timeData.length) * 2.8 * this.gain);
    }

    const smoothStep = (cur: number, target: number): number => {
      const rate = target > cur ? 28 : 8.5;
      const alpha = 1 - Math.exp(-dt * rate);
      const next = cur + (target - cur) * alpha;
      return next < 0.002 ? 0 : Math.min(1.5, next);
    };

    this.smoothed = {
      bass: smoothStep(this.smoothed.bass, rawBass),
      mid: smoothStep(this.smoothed.mid, rawMid),
      treble: smoothStep(this.smoothed.treble, rawTreble),
      rms: smoothStep(this.smoothed.rms, rawRms),
    };

    return this.smoothed;
  }

  public dispose(): void {
    this.stopActiveSources();
    if (this.fileObjectUrl) {
      URL.revokeObjectURL(this.fileObjectUrl);
      this.fileObjectUrl = null;
    }
    if (this.mediaSrcNode) {
      this.mediaSrcNode.disconnect();
      this.mediaSrcNode = null;
    }
    if (this.videoSrcNode) {
      this.videoSrcNode.disconnect();
      this.videoSrcNode = null;
    }
    if (this.videoMonitorGain) {
      this.videoMonitorGain.disconnect();
      this.videoMonitorGain = null;
    }
    this.videoEl = null;
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }
    if (this.monitorGain) {
      this.monitorGain.disconnect();
      this.monitorGain = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
