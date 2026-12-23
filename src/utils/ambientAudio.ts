/**
 * Zero-dependency procedural Web Audio Japanese sanctuary soundscape for Bloomtime.
 * Layers gentle flowing stream water, swelling bamboo breeze, varied distant birdsong,
 * occasional subtle hollow bamboo knocks (shishi-odoshi), sparse Yo pentatonic harmonic
 * textures, and soft interaction/milestone chimes.
 *
 * Strictly autoplay-safe (initializes only after user gesture), voice-capped,
 * smoothly crossfaded, and suspended when muted to save CPU/battery.
 */
class BloomAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private streamGain: GainNode | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private streamLowNode: AudioBufferSourceNode | null = null;
  private streamLowFilter: BiquadFilterNode | null = null;
  private streamHighNode: AudioBufferSourceNode | null = null;
  private streamHighFilter: BiquadFilterNode | null = null;
  private birdTimer: number | null = null;
  private breezeTimer: number | null = null;
  private streamTimer: number | null = null;
  private bambooTimer: number | null = null;
  private kotoTimer: number | null = null;
  private suspendTimer: number | null = null;
  private lastBirdTime = 0;
  private enabled = false;

  // Japanese Yo pentatonic scale (D major-feel serene tuning: D4, E4, G4, A4, B4, D5, E5, G5)
  private readonly pentatonic = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99];
  private lastNoteIdx = 2;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (next) {
      const ctx = this.ensureContext();
      if (!ctx || !this.masterGain) return;
      this.startAmbience(ctx);
      this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(0.42, ctx.currentTime, 0.55);
    } else if (this.ctx && this.masterGain) {
      this.stopTimers();
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.28);
      // Suspend AudioContext gently after fade-out to free CPU cycles while muted
      if (this.suspendTimer !== null) window.clearTimeout(this.suspendTimer);
      this.suspendTimer = window.setTimeout(() => {
        if (!this.enabled && this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      }, 950);
    }
  }

  private buildPinkNoiseBuffer(ctx: AudioContext, seconds: number, amp: number): AudioBuffer {
    const bufferSize = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const output = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * amp;
        // Gentle cross-fade envelope at loop edges so loop seam is completely inaudible
        const fadeLen = Math.floor(ctx.sampleRate * 0.45);
        let env = 1;
        if (i < fadeLen) env = i / fadeLen;
        else if (i > bufferSize - fadeLen) env = (bufferSize - i) / fadeLen;
        output[i] = sample * (0.35 + 0.65 * env);
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  private startAmbience(ctx: AudioContext): void {
    if (!this.masterGain) return;

    // 1. Gentle wind moving through bamboo & cedar (stereo 7s pink noise, sweeping lowpass)
    if (!this.windNode) {
      const windBuf = this.buildPinkNoiseBuffer(ctx, 7, 0.032);
      const wind = ctx.createBufferSource();
      wind.buffer = windBuf;
      wind.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      filter.Q.value = 0.65;

      const gain = ctx.createGain();
      gain.gain.value = 0.28;

      wind.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      wind.start();

      this.windNode = wind;
      this.windFilter = filter;
    }

    // 2. Calming flowing stream & garden brook (dual decorrelated bands — zero obvious loop)
    if (!this.streamLowNode || !this.streamHighNode) {
      const streamGroup = ctx.createGain();
      streamGroup.gain.value = 0.24;
      streamGroup.connect(this.masterGain);
      this.streamGain = streamGroup;

      const brookBuf = this.buildPinkNoiseBuffer(ctx, 8.5, 0.035);
      const lowSrc = ctx.createBufferSource();
      lowSrc.buffer = brookBuf;
      lowSrc.loop = true;
      lowSrc.playbackRate.value = 0.92;
      const lowFilt = ctx.createBiquadFilter();
      lowFilt.type = 'bandpass';
      lowFilt.frequency.value = 520;
      lowFilt.Q.value = 0.85;
      const lowGain = ctx.createGain();
      lowGain.gain.value = 0.65;
      lowSrc.connect(lowFilt);
      lowFilt.connect(lowGain);
      lowGain.connect(streamGroup);
      lowSrc.start();

      const trickleBuf = this.buildPinkNoiseBuffer(ctx, 6.2, 0.022);
      const highSrc = ctx.createBufferSource();
      highSrc.buffer = trickleBuf;
      highSrc.loop = true;
      highSrc.playbackRate.value = 1.08;
      const highFilt = ctx.createBiquadFilter();
      highFilt.type = 'bandpass';
      highFilt.frequency.value = 1850;
      highFilt.Q.value = 1.1;
      const highGain = ctx.createGain();
      highGain.gain.value = 0.26;
      highSrc.connect(highFilt);
      highFilt.connect(highGain);
      highGain.connect(streamGroup);
      highSrc.start();

      this.streamLowNode = lowSrc;
      this.streamLowFilter = lowFilt;
      this.streamHighNode = highSrc;
      this.streamHighFilter = highFilt;
    }

    this.stopTimers();

    // Organic breeze swells
    const modulateBreeze = () => {
      if (!this.enabled || !this.ctx || !this.windFilter) return;
      const targetFreq = 220 + Math.random() * 290;
      const duration = 4.2 + Math.random() * 4.8;
      this.windFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, duration * 0.45);
      this.breezeTimer = window.setTimeout(modulateBreeze, duration * 1000);
    };
    modulateBreeze();

    // Subtle stream shimmer & flow modulation
    const modulateStream = () => {
      if (!this.enabled || !this.ctx || !this.streamLowFilter || !this.streamHighFilter) return;
      const now = this.ctx.currentTime;
      const d = 3.2 + Math.random() * 4.0;
      this.streamLowFilter.frequency.setTargetAtTime(440 + Math.random() * 280, now, d * 0.5);
      this.streamHighFilter.frequency.setTargetAtTime(1450 + Math.random() * 1100, now, d * 0.42);
      if (this.streamGain) {
        this.streamGain.gain.setTargetAtTime(0.19 + Math.random() * 0.11, now, d * 0.5);
      }
      this.streamTimer = window.setTimeout(modulateStream, d * 1000);
    };
    modulateStream();

    // Delicate distant birdsong (rate-limited so phrases never stack)
    const scheduleBird = () => {
      if (!this.enabled || !this.ctx || !this.masterGain) return;
      const nowMs = Date.now();
      if (nowMs - this.lastBirdTime > 4800) {
        this.lastBirdTime = nowMs;
        this.playBirdPhrase(this.ctx, this.masterGain);
      }
      this.birdTimer = window.setTimeout(scheduleBird, 7500 + Math.random() * 9500);
    };
    this.birdTimer = window.setTimeout(scheduleBird, 2800);

    // Rare hollow bamboo shishi-odoshi knock echoing softly across the pond
    const scheduleBamboo = () => {
      if (!this.enabled || !this.ctx || !this.masterGain) return;
      this.playBambooKnock(this.ctx, this.masterGain);
      this.bambooTimer = window.setTimeout(scheduleBamboo, 22000 + Math.random() * 20000);
    };
    this.bambooTimer = window.setTimeout(scheduleBamboo, 14000);

    // Sparse Japanese pentatonic ambient musical note (calm koto/bell resonance)
    const scheduleKoto = () => {
      if (!this.enabled || !this.ctx || !this.masterGain) return;
      this.playAmbientNote(this.ctx, this.masterGain);
      this.kotoTimer = window.setTimeout(scheduleKoto, 7000 + Math.random() * 8000);
    };
    this.kotoTimer = window.setTimeout(scheduleKoto, 4200);
  }

  private playBirdPhrase(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    const isWarbler = Math.random() < 0.45;
    if (isWarbler) {
      // Soft uguisu-inspired two-part serene phrase: slow rising whistle + crisp trill
      const f0 = 1650 + Math.random() * 220;
      const o1 = ctx.createOscillator();
      const g1 = ctx.createGain();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(f0, now);
      o1.frequency.exponentialRampToValueAtTime(f0 * 1.12, now + 0.42);
      g1.gain.setValueAtTime(0.0001, now);
      g1.gain.exponentialRampToValueAtTime(0.016, now + 0.14);
      g1.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
      o1.connect(g1);
      g1.connect(dest);
      o1.start(now);
      o1.stop(now + 0.55);

      for (let i = 0; i < 2; i++) {
        const s = now + 0.62 + i * 0.14;
        const o2 = ctx.createOscillator();
        const g2 = ctx.createGain();
        o2.type = 'sine';
        o2.frequency.setValueAtTime(f0 * (1.28 + i * 0.08), s);
        o2.frequency.exponentialRampToValueAtTime(f0 * 1.08, s + 0.09);
        g2.gain.setValueAtTime(0.0001, s);
        g2.gain.exponentialRampToValueAtTime(0.014, s + 0.018);
        g2.gain.exponentialRampToValueAtTime(0.0001, s + 0.11);
        o2.connect(g2);
        g2.connect(dest);
        o2.start(s);
        o2.stop(s + 0.13);
      }
      return;
    }

    const notes = Math.random() > 0.45 ? 2 : 3;
    const baseFreq = 1900 + Math.random() * 680;
    for (let i = 0; i < notes; i++) {
      const start = now + i * (0.16 + Math.random() * 0.07);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * (0.94 + i * 0.05), start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * (1.16 + Math.random() * 0.12), start + 0.065);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.88, start + 0.12);

      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.016, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);

      osc.connect(g);
      g.connect(dest);
      osc.start(start);
      osc.stop(start + 0.15);
    }
  }

  private playBambooKnock(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    // Hollow wood resonance pair (primary knock + quiet natural rock rebound)
    const knocks = [
      { delay: 0, freq: 520 + Math.random() * 60, peak: 0.045 },
      { delay: 0.22, freq: 470 + Math.random() * 45, peak: 0.018 },
    ];
    for (const k of knocks) {
      const s = now + k.delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(k.freq, s);
      osc.frequency.exponentialRampToValueAtTime(k.freq * 0.62, s + 0.09);

      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = k.freq * 1.1;
      filt.Q.value = 3.2;

      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(k.peak, s + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16);

      osc.connect(filt);
      filt.connect(g);
      g.connect(dest);
      osc.start(s);
      osc.stop(s + 0.18);
    }
  }

  private playAmbientNote(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    // Gentle stepwise walk across the Yo pentatonic scale
    const step = Math.random() < 0.5 ? -1 : 1;
    const nextIdx = Math.max(0, Math.min(this.pentatonic.length - 1, this.lastNoteIdx + step * (Math.random() < 0.25 ? 2 : 1)));
    this.lastNoteIdx = nextIdx;
    const freq = this.pentatonic[nextIdx];

    const fundamental = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();

    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(freq, now);
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, now);

    const otGain = ctx.createGain();
    otGain.gain.value = 0.14;

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(1600, now);
    filt.frequency.exponentialRampToValueAtTime(520, now + 3.2);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.032, now + 0.055);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3.8);

    fundamental.connect(filt);
    overtone.connect(otGain);
    otGain.connect(filt);
    filt.connect(g);
    g.connect(dest);

    fundamental.start(now);
    overtone.start(now);
    fundamental.stop(now + 4.0);
    overtone.stop(now + 4.0);
  }

  public playInteractionChime(
    kind: 'start' | 'pause' | 'reset' | 'milestone' | 'complete',
  ): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const playTone = (freq: number, delay: number, duration: number, peak: number) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + delay);
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(peak, now + delay + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.05);
    };

    if (kind === 'start') {
      playTone(392.0, 0, 1.0, 0.12);
      playTone(587.33, 0.12, 1.25, 0.085);
    } else if (kind === 'pause') {
      playTone(440.0, 0, 0.65, 0.07);
    } else if (kind === 'reset') {
      playTone(329.63, 0, 0.55, 0.065);
    } else if (kind === 'milestone') {
      // Delicate glowing stone chime in Yo pentatonic
      playTone(587.33, 0, 1.35, 0.09);
      playTone(880.0, 0.11, 1.7, 0.06);
    } else if (kind === 'complete') {
      // Warm gentle Japanese pentatonic bell chord progression
      playTone(293.66, 0.0, 2.8, 0.12);
      playTone(440.0, 0.16, 2.6, 0.095);
      playTone(587.33, 0.34, 2.9, 0.1);
      playTone(659.25, 0.54, 3.0, 0.08);
      playTone(880.0, 0.76, 3.3, 0.07);
    }
  }

  private stopTimers(): void {
    if (this.birdTimer !== null) {
      window.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    if (this.breezeTimer !== null) {
      window.clearTimeout(this.breezeTimer);
      this.breezeTimer = null;
    }
    if (this.streamTimer !== null) {
      window.clearTimeout(this.streamTimer);
      this.streamTimer = null;
    }
    if (this.bambooTimer !== null) {
      window.clearTimeout(this.bambooTimer);
      this.bambooTimer = null;
    }
    if (this.kotoTimer !== null) {
      window.clearTimeout(this.kotoTimer);
      this.kotoTimer = null;
    }
  }

  public dispose(): void {
    this.stopTimers();
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    const safeStop = (node: AudioBufferSourceNode | null) => {
      if (!node) return;
      try {
        node.stop();
        node.disconnect();
      } catch {
        // ignore already stopped
      }
    };
    safeStop(this.windNode);
    safeStop(this.streamLowNode);
    safeStop(this.streamHighNode);
    this.windNode = null;
    this.streamLowNode = null;
    this.streamHighNode = null;
    try { this.windFilter?.disconnect(); } catch { /* noop */ }
    try { this.streamLowFilter?.disconnect(); } catch { /* noop */ }
    try { this.streamHighFilter?.disconnect(); } catch { /* noop */ }
    try { this.streamGain?.disconnect(); } catch { /* noop */ }
    try { this.masterGain?.disconnect(); } catch { /* noop */ }
    this.windFilter = null;
    this.streamLowFilter = null;
    this.streamHighFilter = null;
    this.streamGain = null;
    this.masterGain = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const bloomAudio = new BloomAudioEngine();
