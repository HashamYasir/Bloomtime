#!/usr/bin/env node
/**
 * Reproducible offline generator for Bloomtime's original, non-musical
 * Japanese garden sound library under public/audio/.
 *
 * Uses pure Node.js Float32 DSP (deterministic PRNG, biquad filter banks,
 * equal-power circular overlap-add seamless loops, physical-mode bronze
 * temple bell and hollow bamboo resonator) and encodes via ffmpeg into
 * WebM/Opus (primary, gapless) + MP3 (universal fallback).
 *
 * Also writes a verified JSON report to scripts/audio-audit-report.json
 * and renders an accelerated listening preview outside the production bundle
 * (.aistudio/artifacts/audio_preview/bloomtime-mix-preview.mp3).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SAMPLE_RATE = 48000;
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public', 'audio');
const TMP_DIR = path.join(ROOT, '.tmp-audio-build');
const PREVIEW_DIR = path.join(ROOT, '.aistudio', 'artifacts', 'audio_preview');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Deterministic PRNG (Mulberry32)
// ---------------------------------------------------------------------------
function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rng) {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

// ---------------------------------------------------------------------------
// Biquad filter (RBJ Cookbook)
// ---------------------------------------------------------------------------
class Biquad {
  constructor(type, freq, q, gainDb = 0, sr = SAMPLE_RATE) {
    this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0;
    this.sr = sr;
    this.set(type, freq, q, gainDb);
  }
  set(type, freq, q, gainDb = 0) {
    const f = Math.max(15, Math.min(this.sr * 0.45, freq));
    const w0 = (2 * Math.PI * f) / this.sr;
    const cosw = Math.cos(w0);
    const sinw = Math.sin(w0);
    const alpha = sinw / (2 * Math.max(0.05, q));
    const A = Math.pow(10, gainDb / 40);
    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    if (type === 'lp') {
      b0 = (1 - cosw) / 2; b1 = 1 - cosw; b2 = (1 - cosw) / 2;
      a0 = 1 + alpha; a1 = -2 * cosw; a2 = 1 - alpha;
    } else if (type === 'hp') {
      b0 = (1 + cosw) / 2; b1 = -(1 + cosw); b2 = (1 + cosw) / 2;
      a0 = 1 + alpha; a1 = -2 * cosw; a2 = 1 - alpha;
    } else if (type === 'bp') {
      b0 = alpha; b1 = 0; b2 = -alpha;
      a0 = 1 + alpha; a1 = -2 * cosw; a2 = 1 - alpha;
    } else if (type === 'notch') {
      b0 = 1; b1 = -2 * cosw; b2 = 1;
      a0 = 1 + alpha; a1 = -2 * cosw; a2 = 1 - alpha;
    } else if (type === 'hs') {
      const sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) + (A - 1) * cosw + sq);
      b1 = -2 * A * ((A - 1) + (A + 1) * cosw);
      b2 = A * ((A + 1) + (A - 1) * cosw - sq);
      a0 = (A + 1) - (A - 1) * cosw + sq;
      a1 = 2 * ((A - 1) - (A + 1) * cosw);
      a2 = (A + 1) - (A - 1) * cosw - sq;
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  proc(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x;
    this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

// Paul Kellet pink noise generator
class PinkNoise {
  constructor(rng) {
    this.rng = rng;
    this.b0 = 0; this.b1 = 0; this.b2 = 0; this.b3 = 0; this.b4 = 0; this.b5 = 0; this.b6 = 0;
  }
  next() {
    const w = this.rng() * 2 - 1;
    this.b0 = 0.99886 * this.b0 + w * 0.0555179;
    this.b1 = 0.99332 * this.b1 + w * 0.0750759;
    this.b2 = 0.96900 * this.b2 + w * 0.1538520;
    this.b3 = 0.86650 * this.b3 + w * 0.3104856;
    this.b4 = 0.55000 * this.b4 + w * 0.5329522;
    this.b5 = -0.7616 * this.b5 - w * 0.0168980;
    const out = (this.b0 + this.b1 + this.b2 + this.b3 + this.b4 + this.b5 + this.b6 + w * 0.5362) * 0.12;
    this.b6 = w * 0.115926;
    return out;
  }
}

// Smooth periodic modulation value in [0..1] (guarantees seamless LFOs)
function periodicNoiseLfo(rng, totalSamples, harmonics = 5) {
  const coeffs = [];
  for (let h = 1; h <= harmonics; h++) {
    coeffs.push({ k: h, amp: 1 / (h * 0.9 + 0.3), ph: rng() * Math.PI * 2 });
  }
  const arr = new Float32Array(totalSamples);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < totalSamples; i++) {
    const t = (2 * Math.PI * i) / totalSamples;
    let v = 0;
    for (const c of coeffs) v += Math.sin(c.k * t + c.ph) * c.amp;
    arr[i] = v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = Math.max(1e-6, max - min);
  for (let i = 0; i < totalSamples; i++) arr[i] = (arr[i] - min) / span;
  return arr;
}

// Equal-power circular crossfade so [tail] overlaps seamlessly into [head]
function makeSeamlessLoop(rawL, rawR, targetLen, fadeLen) {
  const outL = new Float32Array(targetLen);
  const outR = new Float32Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    if (i < fadeLen) {
      const t = i / fadeLen;
      const gHead = Math.sin(t * Math.PI * 0.5);
      const gTail = Math.cos(t * Math.PI * 0.5);
      outL[i] = rawL[i] * gHead + rawL[targetLen + i] * gTail;
      outR[i] = rawR[i] * gHead + rawR[targetLen + i] * gTail;
    } else {
      outL[i] = rawL[i];
      outR[i] = rawR[i];
    }
  }
  // Gently remove any DC offset across the entire loop
  let sumL = 0, sumR = 0;
  for (let i = 0; i < targetLen; i++) { sumL += outL[i]; sumR += outR[i]; }
  const meanL = sumL / targetLen;
  const meanR = sumR / targetLen;
  for (let i = 0; i < targetLen; i++) { outL[i] -= meanL; outR[i] -= meanR; }
  return [outL, outR];
}

// Normalize stereo buffer to target RMS dBFS with safe peak limiter ceiling (-1.5 dBFS)
function normalizeRms(L, R, targetRmsDb, maxPeakDb = -2.0) {
  let sq = 0;
  let peak = 0;
  const n = L.length;
  for (let i = 0; i < n; i++) {
    sq += (L[i] * L[i] + R[i] * R[i]) * 0.5;
    const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (p > peak) peak = p;
  }
  const rms = Math.sqrt(sq / Math.max(1, n));
  if (rms < 1e-9) return { peakDb: -120, rmsDb: -120 };
  const targetRms = Math.pow(10, targetRmsDb / 20);
  const maxPeak = Math.pow(10, maxPeakDb / 20);
  let gain = targetRms / rms;
  if (peak * gain > maxPeak) gain = maxPeak / peak;
  for (let i = 0; i < n; i++) { L[i] *= gain; R[i] *= gain; }
  // Re-measure
  let sq2 = 0, pk2 = 0;
  for (let i = 0; i < n; i++) {
    sq2 += (L[i] * L[i] + R[i] * R[i]) * 0.5;
    const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (p > pk2) pk2 = p;
  }
  return {
    rmsDb: Number((20 * Math.log10(Math.sqrt(sq2 / n) + 1e-12)).toFixed(2)),
    peakDb: Number((20 * Math.log10(pk2 + 1e-12)).toFixed(2)),
  };
}

function normalizePeak(L, R, targetPeakDb) {
  let peak = 0;
  const n = L.length;
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (p > peak) peak = p;
  }
  if (peak < 1e-9) return { peakDb: -120, rmsDb: -120 };
  const gain = Math.pow(10, targetPeakDb / 20) / peak;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    L[i] *= gain; R[i] *= gain;
    sq += (L[i] * L[i] + R[i] * R[i]) * 0.5;
  }
  return {
    rmsDb: Number((20 * Math.log10(Math.sqrt(sq / n) + 1e-12)).toFixed(2)),
    peakDb: Number((20 * Math.log10(Math.pow(10, targetPeakDb / 20))).toFixed(2)),
  };
}

function measureBuffer(L, R) {
  const n = L.length;
  let sq = 0, peak = 0, sumL = 0, sumR = 0;
  for (let i = 0; i < n; i++) {
    sumL += L[i]; sumR += R[i];
    sq += (L[i] * L[i] + R[i] * R[i]) * 0.5;
    const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (p > peak) peak = p;
  }
  // Seam jump comparing end sample vs start sample
  const seamDiff = Math.max(Math.abs(L[n - 1] - L[0]), Math.abs(R[n - 1] - R[0]));
  return {
    durationSec: Number((n / SAMPLE_RATE).toFixed(3)),
    rmsDb: Number((20 * Math.log10(Math.sqrt(sq / n) + 1e-12)).toFixed(2)),
    peakDb: Number((20 * Math.log10(peak + 1e-12)).toFixed(2)),
    dcOffset: Number(Math.max(Math.abs(sumL / n), Math.abs(sumR / n)).toFixed(6)),
    seamJumpDb: Number((20 * Math.log10(seamDiff + 1e-9)).toFixed(1)),
  };
}

// Simple stereo algorithmic valley reverb (4 parallel comb filters + 2 allpass, subtle tail)
function addSoftReverb(L, R, wet = 0.22, decay = 0.42) {
  const n = L.length;
  const combLensL = [1487, 1783, 2111, 2437];
  const combLensR = [1511, 1811, 2141, 2473];
  const outL = new Float32Array(n);
  const outR = new Float32Array(n);
  for (let c = 0; c < 4; c++) {
    const dlL = combLensL[c];
    const dlR = combLensR[c];
    const bufL = new Float32Array(dlL);
    const bufR = new Float32Array(dlR);
    let idxL = 0, idxR = 0, lpL = 0, lpR = 0;
    for (let i = 0; i < n; i++) {
      const yL = bufL[idxL];
      const yR = bufR[idxR];
      lpL = lpL * 0.58 + yL * 0.42;
      lpR = lpR * 0.58 + yR * 0.42;
      bufL[idxL] = L[i] + lpL * decay;
      bufR[idxR] = R[i] + lpR * decay;
      outL[i] += yL * 0.25;
      outR[i] += yR * 0.25;
      idxL = (idxL + 1) % dlL;
      idxR = (idxR + 1) % dlR;
    }
  }
  const lpOutL = new Biquad('lp', 2800, 0.7);
  const lpOutR = new Biquad('lp', 2800, 0.7);
  for (let i = 0; i < n; i++) {
    L[i] = L[i] * (1 - wet * 0.35) + lpOutL.proc(outL[i]) * wet;
    R[i] = R[i] * (1 - wet * 0.35) + lpOutR.proc(outR[i]) * wet;
  }
}

function writeWav(filepath, L, R) {
  const n = L.length;
  const numChannels = 2;
  const byteRate = SAMPLE_RATE * numChannels * 2;
  const blockAlign = numChannels * 2;
  const dataSize = n * blockAlign;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  let off = 44;
  for (let i = 0; i < n; i++) {
    const sl = Math.max(-1, Math.min(1, L[i]));
    const sr = Math.max(-1, Math.min(1, R[i]));
    buf.writeInt16LE(Math.round(sl * 32767), off);
    buf.writeInt16LE(Math.round(sr * 32767), off + 2);
    off += 4;
  }
  fs.writeFileSync(filepath, buf);
}

// Encode WAV -> WebM (Opus) + MP3
function encodeAsset(id, wavPath, isLoop) {
  const webmPath = path.join(OUT_DIR, `${id}.webm`);
  const mp3Path = path.join(OUT_DIR, `${id}.mp3`);
  const opusBitrate = isLoop ? '56k' : '64k';
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', wavPath,
    '-c:a', 'libopus', '-b:a', opusBitrate, '-vbr', 'on',
    '-compression_level', '10', '-application', 'audio',
    webmPath,
  ]);
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', wavPath,
    '-c:a', 'libmp3lame', '-b:a', isLoop ? '96k' : '112k',
    '-ar', '44100',
    mp3Path,
  ]);
  return {
    webmBytes: fs.statSync(webmPath).size,
    mp3Bytes: fs.statSync(mp3Path).size,
  };
}

// ---------------------------------------------------------------------------
// Asset Generators (15 assets: 9 seamless loops + 6 natural one-shots)
// ---------------------------------------------------------------------------

// 1. air-dawn: cool, spacious valley air through distant pines (24s loop)
function genAirDawn() {
  const dur = 24, fade = 4;
  const n = dur * SAMPLE_RATE, fn = fade * SAMPLE_RATE, tot = n + fn;
  const rng = makeRng(101);
  const pL = new PinkNoise(rng), pR = new PinkNoise(rng);
  const lpL = new Biquad('lp', 340, 0.58), lpR = new Biquad('lp', 360, 0.58);
  const airL = new Biquad('bp', 980, 0.65), airR = new Biquad('bp', 1050, 0.65);
  const hpL = new Biquad('hp', 58, 0.7), hpR = new Biquad('hp', 58, 0.7);
  const lfo1 = periodicNoiseLfo(rng, tot, 4);
  const lfo2 = periodicNoiseLfo(rng, tot, 3);
  const rawL = new Float32Array(tot), rawR = new Float32Array(tot);
  for (let i = 0; i < tot; i++) {
    if (i % 128 === 0) {
      const f = 220 + lfo1[i] * 260;
      lpL.set('lp', f, 0.6);
      lpR.set('lp', f * (0.94 + 0.12 * lfo2[i]), 0.6);
      airL.set('bp', 820 + lfo2[i] * 520, 0.7);
      airR.set('bp', 860 + lfo1[i] * 500, 0.7);
    }
    const nl = pL.next(), nr = pR.next();
    const swell = 0.62 + 0.38 * lfo1[i];
    const sL = hpL.proc(lpL.proc(nl) * 0.92 + airL.proc(nl) * 0.16) * swell;
    const sR = hpR.proc(lpR.proc(nr) * 0.92 + airR.proc(nr) * 0.16) * (0.62 + 0.38 * lfo2[i]);
    rawL[i] = sL * 0.85 + sR * 0.15;
    rawR[i] = sR * 0.85 + sL * 0.15;
  }
  const [L, R] = makeSeamlessLoop(rawL, rawR, n, fn);
  normalizeRms(L, R, -24.5, -8.0);
  return { L, R, loop: true };
}

// 2. air-canopy: warmer breeze moving softly through broadleaf/sakura canopy (24s loop)
function genAirCanopy() {
  const dur = 24, fade = 4;
  const n = dur * SAMPLE_RATE, fn = fade * SAMPLE_RATE, tot = n + fn;
  const rng = makeRng(202);
  const pL = new PinkNoise(rng), pR = new PinkNoise(rng);
  const wL = new PinkNoise(rng), wR = new PinkNoise(rng);
  const bodyL = new Biquad('lp', 460, 0.6), bodyR = new Biquad('lp', 480, 0.6);
  const rustL = new Biquad('bp', 1450, 0.72), rustR = new Biquad('bp', 1580, 0.72);
  const highL = new Biquad('bp', 2650, 0.9), highR = new Biquad('bp', 2500, 0.9);
  const hpL = new Biquad('hp', 85, 0.7), hpR = new Biquad('hp', 85, 0.7);
  const lfoA = periodicNoiseLfo(rng, tot, 5);
  const lfoB = periodicNoiseLfo(rng, tot, 4);
  const rawL = new Float32Array(tot), rawR = new Float32Array(tot);
  for (let i = 0; i < tot; i++) {
    const a = Math.max(0, Math.min(1, lfoA[i]));
    const b = Math.max(0, Math.min(1, lfoB[i]));
    if (i % 128 === 0) {
      rustL.set('bp', 980 + a * 950, 0.72);
      rustR.set('bp', 1080 + b * 920, 0.72);
      bodyL.set('lp', 340 + a * 280, 0.6);
      bodyR.set('lp', 360 + b * 260, 0.6);
    }
    const gL = 0.48 + 0.52 * a;
    const gR = 0.48 + 0.52 * b;
    const nl = pL.next(), nr = pR.next();
    const sL = hpL.proc(bodyL.proc(nl) * 0.55 + rustL.proc(wL.next()) * 0.55 * gL + highL.proc(nl) * 0.12 * gL);
    const sR = hpR.proc(bodyR.proc(nr) * 0.55 + rustR.proc(wR.next()) * 0.55 * gR + highR.proc(nr) * 0.12 * gR);
    rawL[i] = sL * 0.82 + sR * 0.18;
    rawR[i] = sR * 0.82 + sL * 0.18;
  }
  const [L, R] = makeSeamlessLoop(rawL, rawR, n, fn);
  normalizeRms(L, R, -24.0, -7.5);
  return { L, R, loop: true };
}

// 3. water-trickle: close thin spring trickle & tiny stone droplets (20s loop)
function genWaterTrickle() {
  const dur = 20, fade = 3;
  const n = dur * SAMPLE_RATE, fn = fade * SAMPLE_RATE, tot = n + fn;
  const rng = makeRng(303);
  const pL = new PinkNoise(rng), pR = new PinkNoise(rng);
  const bedL = new Biquad('bp', 1150, 0.72), bedR = new Biquad('bp', 1280, 0.72);
  const lowL = new Biquad('lp', 680, 0.65), lowR = new Biquad('lp', 720, 0.65);
  const hiCutL = new Biquad('lp', 3400, 0.7), hiCutR = new Biquad('lp', 3400, 0.7);
  const hpL = new Biquad('hp', 220, 0.7), hpR = new Biquad('hp', 220, 0.7);
  const lfo = periodicNoiseLfo(rng, tot, 6);
  const rawL = new Float32Array(tot), rawR = new Float32Array(tot);
  for (let i = 0; i < tot; i++) {
    if (i % 128 === 0) {
      bedL.set('bp', 920 + lfo[i] * 580, 0.78);
      bedR.set('bp', 1020 + (1 - lfo[i]) * 520, 0.78);
    }
    const nl = pL.next(), nr = pR.next();
    const env = 0.7 + 0.3 * lfo[i];
    rawL[i] = hpL.proc(hiCutL.proc((bedL.proc(nl) * 0.58 + lowL.proc(nl) * 0.3) * env));
    rawR[i] = hpR.proc(hiCutR.proc((bedR.proc(nr) * 0.58 + lowR.proc(nr) * 0.3) * env));
  }
  // Sparse organic water-bubble plinks (Minnaert bubble resonance rising slightly in pitch)
  const dropCount = 190;
  for (let d = 0; d < dropCount; d++) {
    const start = Math.floor(rng() * (tot - 4800));
    const f0 = 620 + rng() * 1450;
    const durS = Math.floor((0.022 + rng() * 0.048) * SAMPLE_RATE);
    const amp = (0.04 + rng() * 0.09) * (f0 > 1500 ? 0.55 : 0.9);
    const pan = 0.25 + rng() * 0.5;
    const gL = Math.cos(pan * Math.PI * 0.5), gR = Math.sin(pan * Math.PI * 0.5);
    let ph = 0;
    for (let j = 0; j < durS; j++) {
      const t = j / durS;
      const freq = f0 * (1 + 0.42 * t * t);
      ph += (2 * Math.PI * freq) / SAMPLE_RATE;
      const env = Math.sin(Math.min(1, t * 7) * Math.PI * 0.5) * Math.exp(-t * 5.2);
      const s = Math.sin(ph) * env * amp;
      rawL[start + j] += s * gL;
      rawR[start + j] += s * gR;
    }
  }
  const [L, R] = makeSeamlessLoop(rawL, rawR, n, fn);
  normalizeRms(L, R, -23.5, -6.5);
  return { L, R, loop: true };
}

// 4. water-flow: smooth stream flowing over stones under the bridge (24s loop)
function genWaterFlow() {
  const dur = 24, fade = 4;
  const n = dur * SAMPLE_RATE, fn = fade * SAMPLE_RATE, tot = n + fn;
  const rng = makeRng(404);
  const pL = new PinkNoise(rng), pR = new PinkNoise(rng);
  const qL = new PinkNoise(rng), qR = new PinkNoise(rng);
  const deepL = new Biquad('bp', 340, 0.58), deepR = new Biquad('bp', 360, 0.58);
  const midL = new Biquad('bp', 780, 0.65), midR = new Biquad('bp', 840, 0.65);
  const topL = new Biquad('bp', 1750, 0.72), topR = new Biquad('bp', 1820, 0.72);
  const lpL = new Biquad('lp', 2850, 0.7), lpR = new Biquad('lp', 2850, 0.7);
  const hpL = new Biquad('hp', 120, 0.7), hpR = new Biquad('hp', 120, 0.7);
  const lfo1 = periodicNoiseLfo(rng, tot, 5);
  const lfo2 = periodicNoiseLfo(rng, tot, 7);
  const rawL = new Float32Array(tot), rawR = new Float32Array(tot);
  for (let i = 0; i < tot; i++) {
    if (i % 128 === 0) {
      midL.set('bp', 620 + lfo1[i] * 340, 0.68);
      midR.set('bp', 650 + lfo2[i] * 340, 0.68);
      topL.set('bp', 1420 + lfo2[i] * 780, 0.8);
      topR.set('bp', 1480 + lfo1[i] * 760, 0.8);
    }
    const nl = pL.next(), nr = pR.next();
    const m1 = 0.78 + 0.22 * lfo1[i];
    const m2 = 0.78 + 0.22 * lfo2[i];
    const sL = hpL.proc(lpL.proc(deepL.proc(nl) * 0.66 + midL.proc(qL.next()) * 0.52 * m1 + topL.proc(nl) * 0.22 * m2));
    const sR = hpR.proc(lpR.proc(deepR.proc(nr) * 0.66 + midR.proc(qR.next()) * 0.52 * m2 + topR.proc(nr) * 0.22 * m1));
    rawL[i] = sL * 0.8 + sR * 0.2;
    rawR[i] = sR * 0.8 + sL * 0.2;
  }
  // Very subtle submerged stone-edge ripples & tiny muffled bubbles
  for (let d = 0; d < 130; d++) {
    const start = Math.floor(rng() * (tot - 5200));
    const f0 = 360 + rng() * 680;
    const durS = Math.floor((0.035 + rng() * 0.065) * SAMPLE_RATE);
    const amp = 0.025 + rng() * 0.05;
    const pan = 0.2 + rng() * 0.6;
    const gL = Math.cos(pan * Math.PI * 0.5), gR = Math.sin(pan * Math.PI * 0.5);
    let ph = 0;
    for (let j = 0; j < durS; j++) {
      const t = j / durS;
      ph += (2 * Math.PI * f0 * (1 + 0.28 * t)) / SAMPLE_RATE;
      const env = Math.sin(Math.min(1, t * 5) * Math.PI * 0.5) * Math.exp(-t * 4.5);
      const s = Math.sin(ph) * env * amp;
      rawL[start + j] += s * gL;
      rawR[start + j] += s * gR;
    }
  }
  const [L, R] = makeSeamlessLoop(rawL, rawR, n, fn);
  normalizeRms(L, R, -22.0, -6.5);
  return { L, R, loop: true };
}

// 5. reeds-shore: sparse faint lakeside reeds & intermittent leaf rustle (20s loop)
function genReedsShore() {
  const dur = 20, fade = 3;
  const n = dur * SAMPLE_RATE, fn = fade * SAMPLE_RATE, tot = n + fn;
  const rng = makeRng(505);
  const pL = new PinkNoise(rng), pR = new PinkNoise(rng);
  const bpL = new Biquad('bp', 2350, 0.9), bpR = new Biquad('bp', 2500, 0.9);
  const lpL = new Biquad('lp', 4200, 0.7), lpR = new Biquad('lp', 4200, 0.7);
  const rawL = new Float32Array(tot), rawR = new Float32Array(tot);
  // Build sparse gust envelopes so silence breathes between reed brushes
  const envArrL = new Float32Array(tot);
  const envArrR = new Float32Array(tot);
  for (let b = 0; b < 9; b++) {
    const center = Math.floor((0.06 + rng() * 0.88) * tot);
    const width = Math.floor((0.9 + rng() * 1.9) * SAMPLE_RATE);
    const pk = 0.45 + rng() * 0.55;
    const isLeft = rng() < 0.55;
    for (let j = -width; j <= width; j++) {
      const idx = (center + j + tot) % tot;
      const w = 0.5 * (1 + Math.cos((Math.PI * j) / width));
      if (isLeft) envArrL[idx] = Math.max(envArrL[idx], w * pk);
      else envArrR[idx] = Math.max(envArrR[idx], w * pk);
    }
  }
  for (let i = 0; i < tot; i++) {
    const sL = lpL.proc(bpL.proc(pL.next())) * (0.04 + envArrL[i] * 0.96);
    const sR = lpR.proc(bpR.proc(pR.next())) * (0.04 + envArrR[i] * 0.96);
    rawL[i] = sL * 0.8 + sR * 0.22;
    rawR[i] = sR * 0.8 + sL * 0.22;
  }
  const [L, R] = makeSeamlessLoop(rawL, rawR, n, fn);
  normalizeRms(L, R, -28.0, -9.0);
  return { L, R, loop: true };
}

// 6. insects-evening: soft warm evening crickets (bandpassed AM bursts, NO piercing pure tone) (24s loop)
function genInsectsEvening() {
  const dur = 24, fade = 4;
  const n = dur * SAMPLE_RATE, fn = fade * SAMPLE_RATE, tot = n + fn;
  const rng = makeRng(606);
  const rawL = new Float32Array(tot), rawR = new Float32Array(tot);
  // 5 distant cricket/insect voices at distinct low-ear-fatigue frequencies & gentle drift
  const voices = [
    { f: 3180, rate: 4.1, duty: 0.42, pan: 0.22, amp: 0.22, phase: 0.2, groupPeriod: 6.2 },
    { f: 3420, rate: 3.6, duty: 0.36, pan: 0.78, amp: 0.19, phase: 1.9, groupPeriod: 8.5 },
    { f: 2940, rate: 4.8, duty: 0.30, pan: 0.42, amp: 0.14, phase: 3.4, groupPeriod: 11.0 },
    { f: 3690, rate: 3.2, duty: 0.34, pan: 0.65, amp: 0.11, phase: 4.8, groupPeriod: 9.2 },
    { f: 3920, rate: 5.1, duty: 0.28, pan: 0.14, amp: 0.08, phase: 0.9, groupPeriod: 13.0 },
  ];
  // Warm filtered air floor under insects so bursts never pop out of digital black
  const pL = new PinkNoise(rng), pR = new PinkNoise(rng);
  const floorL = new Biquad('bp', 3300, 0.55), floorR = new Biquad('bp', 3450, 0.55);
  for (let i = 0; i < tot; i++) {
    rawL[i] = floorL.proc(pL.next()) * 0.04;
    rawR[i] = floorR.proc(pR.next()) * 0.04;
  }
  for (const v of voices) {
    const bp = new Biquad('bp', v.f, 4.2);
    const gL = Math.cos(v.pan * Math.PI * 0.5), gR = Math.sin(v.pan * Math.PI * 0.5);
    let ph = v.phase;
    for (let i = 0; i < tot; i++) {
      const t = i / SAMPLE_RATE;
      // Slow natural group envelope (silence gaps between soft choruses)
      const grp = Math.max(0, Math.sin((2 * Math.PI * t) / v.groupPeriod + v.phase));
      const groupEnv = Math.pow(grp, 2.1);
      if (groupEnv < 0.004) continue;
      // Natural pulse amplitude modulation with subtle pitch drift
      const chirpCycle = (t * v.rate + v.phase) % 1;
      const pulse = chirpCycle < v.duty ? Math.sin((chirpCycle / v.duty) * Math.PI) : 0;
      const fInst = v.f * (1 + 0.008 * Math.sin(2 * Math.PI * t * 0.23 + v.phase));
      ph += (2 * Math.PI * fInst) / SAMPLE_RATE;
      // Mix softened harmonic + slight breathy noise so it never sounds like a piercing sine beep
      const raw = (Math.sin(ph) * 0.72 + Math.sin(ph * 1.997) * 0.16 + (rng() * 2 - 1) * 0.18);
      const val = bp.proc(raw) * pulse * groupEnv * v.amp;
      rawL[i] += val * gL;
      rawR[i] += val * gR;
    }
  }
  // Gentle roll-off above 4.8kHz to prevent fatigue
  const lpL = new Biquad('lp', 4600, 0.7), lpR = new Biquad('lp', 4600, 0.7);
  for (let i = 0; i < tot; i++) { rawL[i] = lpL.proc(rawL[i]); rawR[i] = lpR.proc(rawR[i]); }
  const [L, R] = makeSeamlessLoop(rawL, rawR, n, fn);
  normalizeRms(L, R, -27.5, -10.5);
  return { L, R, loop: true };
}

// 7. rain-soft: light gentle rain on leaves (rolled off above ~4.5kHz, no harsh hiss) (24s loop)
function genRainSoft() {
  const dur = 24, fade = 4;
  const n = dur * SAMPLE_RATE, fn = fade * SAMPLE_RATE, tot = n + fn;
  const rng = makeRng(707);
  const pL = new PinkNoise(rng), pR = new PinkNoise(rng);
  const lpL = new Biquad('lp', 3400, 0.6), lpR = new Biquad('lp', 3550, 0.6);
  const hpL = new Biquad('hp', 210, 0.65), hpR = new Biquad('hp', 210, 0.65);
  const lfo = periodicNoiseLfo(rng, tot, 5);
  const rawL = new Float32Array(tot), rawR = new Float32Array(tot);
  for (let i = 0; i < tot; i++) {
    const swell = 0.84 + 0.16 * lfo[i];
    rawL[i] = hpL.proc(lpL.proc(pL.next())) * swell * 0.65;
    rawR[i] = hpR.proc(lpR.proc(pR.next())) * swell * 0.65;
  }
  // Soft damped leaf patter droplets
  const drops = 1400;
  for (let d = 0; d < drops; d++) {
    const start = Math.floor(rng() * (tot - 1200));
    const len = Math.floor((0.004 + rng() * 0.011) * SAMPLE_RATE);
    const f = 1100 + rng() * 2400;
    const amp = 0.025 + rng() * 0.075;
    const pan = 0.08 + rng() * 0.84;
    const gL = Math.cos(pan * Math.PI * 0.5), gR = Math.sin(pan * Math.PI * 0.5);
    const filt = new Biquad('bp', f, 1.4);
    for (let j = 0; j < len; j++) {
      const env = Math.exp((-j / len) * 4.2);
      const s = filt.proc((rng() * 2 - 1) * env) * amp;
      rawL[start + j] += s * gL;
      rawR[start + j] += s * gR;
    }
  }
  const [L, R] = makeSeamlessLoop(rawL, rawR, n, fn);
  normalizeRms(L, R, -23.0, -7.0);
  return { L, R, loop: true };
}

// 8. rain-water: delicate light raindrops hitting the pond surface (20s loop)
function genRainWater() {
  const dur = 20, fade = 3;
  const n = dur * SAMPLE_RATE, fn = fade * SAMPLE_RATE, tot = n + fn;
  const rng = makeRng(808);
  const pL = new PinkNoise(rng), pR = new PinkNoise(rng);
  const bpL = new Biquad('bp', 1750, 0.7), bpR = new Biquad('bp', 1880, 0.7);
  const rawL = new Float32Array(tot), rawR = new Float32Array(tot);
  for (let i = 0; i < tot; i++) {
    rawL[i] = bpL.proc(pL.next()) * 0.16;
    rawR[i] = bpR.proc(pR.next()) * 0.16;
  }
  const plips = 460;
  for (let d = 0; d < plips; d++) {
    const start = Math.floor(rng() * (tot - 2600));
    const durS = Math.floor((0.015 + rng() * 0.032) * SAMPLE_RATE);
    const f0 = 780 + rng() * 1450;
    const amp = 0.035 + rng() * 0.075;
    const pan = 0.18 + rng() * 0.64;
    const gL = Math.cos(pan * Math.PI * 0.5), gR = Math.sin(pan * Math.PI * 0.5);
    let ph = 0;
    for (let j = 0; j < durS; j++) {
      const t = j / durS;
      ph += (2 * Math.PI * f0 * (1 + 0.55 * t * t)) / SAMPLE_RATE;
      const env = Math.sin(Math.min(1, t * 8) * Math.PI * 0.5) * Math.exp(-t * 5.8);
      const s = Math.sin(ph) * env * amp;
      rawL[start + j] += s * gL;
      rawR[start + j] += s * gR;
    }
  }
  const [L, R] = makeSeamlessLoop(rawL, rawR, n, fn);
  normalizeRms(L, R, -25.0, -7.5);
  return { L, R, loop: true };
}

// 9. snow-air: hushed, insulated soft snowfall air (never a winter storm) (24s loop)
function genSnowAir() {
  const dur = 24, fade = 4;
  const n = dur * SAMPLE_RATE, fn = fade * SAMPLE_RATE, tot = n + fn;
  const rng = makeRng(909);
  const pL = new PinkNoise(rng), pR = new PinkNoise(rng);
  const lpL = new Biquad('lp', 240, 0.52), lpR = new Biquad('lp', 255, 0.52);
  const hpL = new Biquad('hp', 48, 0.65), hpR = new Biquad('hp', 48, 0.65);
  const lfo1 = periodicNoiseLfo(rng, tot, 3);
  const lfo2 = periodicNoiseLfo(rng, tot, 3);
  const rawL = new Float32Array(tot), rawR = new Float32Array(tot);
  for (let i = 0; i < tot; i++) {
    if (i % 256 === 0) {
      lpL.set('lp', 180 + lfo1[i] * 140, 0.52);
      lpR.set('lp', 190 + lfo2[i] * 140, 0.52);
    }
    rawL[i] = hpL.proc(lpL.proc(pL.next())) * (0.72 + 0.28 * lfo1[i]);
    rawR[i] = hpR.proc(lpR.proc(pR.next())) * (0.72 + 0.28 * lfo2[i]);
  }
  const [L, R] = makeSeamlessLoop(rawL, rawR, n, fn);
  normalizeRms(L, R, -27.5, -10.0);
  return { L, R, loop: true };
}

// Helper for airy breathy distant bird note (adds soft turbulence + valley attenuation)
function addBirdNote(L, R, rng, startSec, durSec, fStart, fPeak, fEnd, amp, pan) {
  const start = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const gL = Math.cos(pan * Math.PI * 0.5), gR = Math.sin(pan * Math.PI * 0.5);
  const bp = new Biquad('bp', (fStart + fPeak) * 0.5, 5.5);
  const lp = new Biquad('lp', 3200, 0.7);
  let ph = 0;
  for (let j = 0; j < len && start + j < L.length; j++) {
    const t = j / len;
    const f = t < 0.42
      ? fStart + (fPeak - fStart) * Math.sin((t / 0.42) * Math.PI * 0.5)
      : fPeak + (fEnd - fPeak) * ((t - 0.42) / 0.58);
    // Tiny organic pitch tremor
    const vib = 1 + 0.006 * Math.sin(2 * Math.PI * 19 * (j / SAMPLE_RATE));
    ph += (2 * Math.PI * f * vib) / SAMPLE_RATE;
    const env = Math.pow(Math.sin(Math.min(1, t * 4.5) * Math.PI * 0.5), 1.4) *
                Math.pow(Math.max(0, 1 - Math.max(0, (t - 0.25) / 0.75)), 1.6);
    const breath = bp.proc(rng() * 2 - 1) * 0.22;
    const tone = Math.sin(ph) * 0.85 + Math.sin(ph * 2) * 0.08 + breath;
    const s = lp.proc(tone) * env * amp;
    L[start + j] += s * gL;
    R[start + j] += s * gR;
  }
}

// 10. bird-distant-1: serene distant valley two-note coo/whistle (2.6s one-shot)
function genBird1() {
  const n = Math.floor(2.6 * SAMPLE_RATE);
  const L = new Float32Array(n), R = new Float32Array(n);
  const rng = makeRng(1001);
  addBirdNote(L, R, rng, 0.08, 0.56, 1340, 1520, 1460, 0.42, 0.34);
  addBirdNote(L, R, rng, 0.82, 0.32, 1680, 1790, 1510, 0.30, 0.34);
  addSoftReverb(L, R, 0.34, 0.48);
  normalizePeak(L, R, -11.5);
  return { L, R, loop: false };
}

// 11. bird-distant-2: gentle distant Japanese bush-warbler inspired soft call (2.8s one-shot)
function genBird2() {
  const n = Math.floor(2.8 * SAMPLE_RATE);
  const L = new Float32Array(n), R = new Float32Array(n);
  const rng = makeRng(1002);
  addBirdNote(L, R, rng, 0.06, 0.68, 1580, 1740, 1710, 0.38, 0.66);
  addBirdNote(L, R, rng, 0.90, 0.16, 1980, 2190, 1860, 0.28, 0.66);
  addBirdNote(L, R, rng, 1.12, 0.18, 2060, 2240, 1820, 0.24, 0.66);
  addSoftReverb(L, R, 0.36, 0.50);
  normalizePeak(L, R, -12.0);
  return { L, R, loop: false };
}

// 12. bird-distant-3: quiet three-syllable distant morning call (2.9s one-shot)
function genBird3() {
  const n = Math.floor(2.9 * SAMPLE_RATE);
  const L = new Float32Array(n), R = new Float32Array(n);
  const rng = makeRng(1003);
  addBirdNote(L, R, rng, 0.08, 0.22, 1490, 1660, 1420, 0.30, 0.42);
  addBirdNote(L, R, rng, 0.44, 0.20, 1580, 1720, 1490, 0.26, 0.42);
  addBirdNote(L, R, rng, 0.78, 0.42, 1440, 1510, 1290, 0.22, 0.42);
  addSoftReverb(L, R, 0.38, 0.52);
  normalizePeak(L, R, -12.5);
  return { L, R, loop: false };
}

// 13. bamboo-knock: distant hollow shishi-odoshi knock + soft stone rebound (1.9s one-shot)
function genBambooKnock() {
  const n = Math.floor(1.9 * SAMPLE_RATE);
  const L = new Float32Array(n), R = new Float32Array(n);
  const rng = makeRng(1004);
  const hit = (startSec, baseFreq, amp, pan) => {
    const start = Math.floor(startSec * SAMPLE_RATE);
    const len = Math.floor(0.32 * SAMPLE_RATE);
    const gL = Math.cos(pan * Math.PI * 0.5), gR = Math.sin(pan * Math.PI * 0.5);
    const modeRatios = [1.0, 2.38, 3.85];
    const modeDecays = [24, 38, 56];
    const modeAmps = [0.75, 0.36, 0.14];
    const clickFilt = new Biquad('bp', baseFreq * 2.2, 2.0);
    for (let j = 0; j < len && start + j < n; j++) {
      const t = j / SAMPLE_RATE;
      const drop = 1 + 0.08 * Math.exp(-t * 90);
      let s = 0;
      for (let m = 0; m < modeRatios.length; m++) {
        s += Math.sin(2 * Math.PI * baseFreq * modeRatios[m] * drop * t) * Math.exp(-t * modeDecays[m]) * modeAmps[m];
      }
      // Subtle woody impact transient
      s += clickFilt.proc((rng() * 2 - 1) * Math.exp(-t * 160)) * 0.38;
      // Soft rounded attack so zero digital click
      const atk = Math.min(1, t / 0.004);
      const val = s * atk * amp;
      L[start + j] += val * gL;
      R[start + j] += val * gR;
    }
  };
  hit(0.02, 470, 0.65, 0.30);
  hit(0.26, 435, 0.25, 0.30);
  addSoftReverb(L, R, 0.30, 0.44);
  normalizePeak(L, R, -11.0);
  return { L, R, loop: false };
}

// 14. stone-milestone: quiet smooth river-stone / wooden tap for Focus Path (1.1s one-shot)
function genStoneMilestone() {
  const n = Math.floor(1.1 * SAMPLE_RATE);
  const L = new Float32Array(n), R = new Float32Array(n);
  const rng = makeRng(1005);
  const start = Math.floor(0.015 * SAMPLE_RATE);
  const clickFilt = new Biquad('bp', 980, 1.8);
  for (let j = 0; j < Math.floor(0.45 * SAMPLE_RATE) && start + j < n; j++) {
    const t = j / SAMPLE_RATE;
    const body = Math.sin(2 * Math.PI * 360 * (1 + 0.05 * Math.exp(-t * 110)) * t) * Math.exp(-t * 22) * 0.55 +
                 Math.sin(2 * Math.PI * 695 * t) * Math.exp(-t * 36) * 0.26 +
                 Math.sin(2 * Math.PI * 1240 * t) * Math.exp(-t * 58) * 0.1;
    const tap = clickFilt.proc((rng() * 2 - 1) * Math.exp(-t * 180)) * 0.22;
    const atk = Math.min(1, t / 0.005);
    const val = (body + tap) * atk;
    L[start + j] += val * 0.72;
    R[start + j] += val * 0.72;
  }
  addSoftReverb(L, R, 0.26, 0.38);
  normalizePeak(L, R, -14.0);
  return { L, R, loop: false };
}

// 15. temple-bell: rounded Japanese bronze bonsho temple bell with soft wooden mallet & natural decay (9.5s)
function genTempleBell() {
  const n = Math.floor(9.5 * SAMPLE_RATE);
  const L = new Float32Array(n), R = new Float32Array(n);
  const rng = makeRng(1006);
  const f0 = 146.83; // warm deep D3 resonance (non-piercing in headphones)
  // Authentic slightly-inharmonic bonsho partial pairs for warm slow beating
  const partials = [
    { r: 1.000, beat: 0.42, amp: 0.85, tau: 4.10 },
    { r: 2.002, beat: 0.78, amp: 0.48, tau: 3.10 },
    { r: 2.756, beat: 1.15, amp: 0.26, tau: 2.05 },
    { r: 3.988, beat: 1.45, amp: 0.16, tau: 1.35 },
    { r: 5.012, beat: 1.90, amp: 0.075, tau: 0.82 },
    { r: 6.220, beat: 2.20, amp: 0.032, tau: 0.48 },
  ];
  const strikerFilt = new Biquad('lp', 420, 0.75);
  const start = Math.floor(0.03 * SAMPLE_RATE);
  for (let j = 0; j < n - start; j++) {
    const t = j / SAMPLE_RATE;
    // Soft padded wooden striker attack (26ms bloom, never clicks)
    const atk = 1 - Math.exp(-t / 0.024);
    let sL = 0, sR = 0;
    for (let k = 0; k < partials.length; k++) {
      const p = partials[k];
      const f = f0 * p.r;
      const env = Math.exp(-t / p.tau);
      const a1 = Math.sin(2 * Math.PI * (f - p.beat * 0.5) * t);
      const a2 = Math.sin(2 * Math.PI * (f + p.beat * 0.5) * t);
      // Slight gentle L/R phase spread for natural room warmth
      sL += (a1 * 0.62 + a2 * 0.38) * p.amp * env;
      sR += (a1 * 0.38 + a2 * 0.62) * p.amp * env;
    }
    const thump = strikerFilt.proc((rng() * 2 - 1) * Math.exp(-t * 38)) * 0.18;
    // Subtle fade at very end to hit exact zero
    const endFade = t > 8.6 ? Math.max(0, (9.45 - t) / 0.85) : 1;
    L[start + j] = (sL * atk + thump) * endFade;
    R[start + j] = (sR * atk + thump) * endFade;
  }
  const lpL = new Biquad('lp', 2200, 0.68), lpR = new Biquad('lp', 2200, 0.68);
  for (let i = 0; i < n; i++) {
    L[i] = lpL.proc(L[i]);
    R[i] = lpR.proc(R[i]);
  }
  addSoftReverb(L, R, 0.18, 0.42);
  normalizePeak(L, R, -7.5);
  return { L, R, loop: false };
}

// ---------------------------------------------------------------------------
// Build all 15 assets and record verified measurements
// ---------------------------------------------------------------------------
const defs = [
  { id: 'air-dawn', fn: genAirDawn, desc: 'Cool open valley breeze through distant pines', category: 'bed', pan: 0 },
  { id: 'air-canopy', fn: genAirCanopy, desc: 'Warmer breeze through sakura and maple canopy', category: 'bed', pan: 0 },
  { id: 'water-trickle', fn: genWaterTrickle, desc: 'Close thin spring trickle over stones', category: 'bed', pan: 0.22 },
  { id: 'water-flow', fn: genWaterFlow, desc: 'Soft water flowing under the bridge', category: 'bed', pan: 0.26 },
  { id: 'reeds-shore', fn: genReedsShore, desc: 'Faint lakeside reeds and intermittent leaf brush', category: 'bed', pan: -0.14 },
  { id: 'insects-evening', fn: genInsectsEvening, desc: 'Soft warm evening cricket chorus (no harsh pure tone)', category: 'bed', pan: 0 },
  { id: 'rain-soft', fn: genRainSoft, desc: 'Light gentle rain pattering softly on leaves', category: 'bed', pan: 0 },
  { id: 'rain-water', fn: genRainWater, desc: 'Soft rain tapping onto the lake surface', category: 'bed', pan: 0.24 },
  { id: 'snow-air', fn: genSnowAir, desc: 'Hushed dampened winter snowfall air', category: 'bed', pan: 0 },
  { id: 'bird-distant-1', fn: genBird1, desc: 'Serene distant two-note valley bird call', category: 'accent', pan: -0.34 },
  { id: 'bird-distant-2', fn: genBird2, desc: 'Soft distant mountain warbler phrase', category: 'accent', pan: 0.38 },
  { id: 'bird-distant-3', fn: genBird3, desc: 'Quiet three-syllable distant morning call', category: 'accent', pan: -0.22 },
  { id: 'bamboo-knock', fn: genBambooKnock, desc: 'Hollow distant bamboo shishi-odoshi knock', category: 'accent', pan: -0.45 },
  { id: 'stone-milestone', fn: genStoneMilestone, desc: 'Understated smooth stone tap for Focus Path', category: 'accent', pan: 0 },
  { id: 'temple-bell', fn: genTempleBell, desc: 'Rounded bronze Japanese temple bell (bonsho)', category: 'bell', pan: 0 },
];

const buffers = {};
const report = [];
for (const def of defs) {
  const { L, R, loop } = def.fn();
  buffers[def.id] = { L, R };
  const stats = measureBuffer(L, R);
  const wavPath = path.join(TMP_DIR, `${def.id}.wav`);
  writeWav(wavPath, L, R);
  const sizes = encodeAsset(def.id, wavPath, loop);
  report.push({
    id: def.id,
    category: def.category,
    loop,
    pan: def.pan,
    description: def.desc,
    durationSec: stats.durationSec,
    webmBytes: sizes.webmBytes,
    mp3Bytes: sizes.mp3Bytes,
    rmsDb: stats.rmsDb,
    peakDb: stats.peakDb,
    dcOffset: stats.dcOffset,
    seamJumpDb: loop ? stats.seamJumpDb : null,
  });
  console.log(
    `${def.id.padEnd(18)} ${stats.durationSec.toFixed(1)}s  webm:${(sizes.webmBytes / 1024).toFixed(0).padStart(4)}KB  mp3:${(sizes.mp3Bytes / 1024).toFixed(0).padStart(4)}KB  rms:${stats.rmsDb.toFixed(1)}dB  pk:${stats.peakDb.toFixed(1)}dB` +
    (loop ? `  seam:${stats.seamJumpDb.toFixed(1)}dB` : ''),
  );
}

// ---------------------------------------------------------------------------
// Worst-case overlap clipping audit (full bloom + rain + accent + bell)
// ---------------------------------------------------------------------------
const lenCheck = 9 * SAMPLE_RATE;
const sumL = new Float32Array(lenCheck), sumR = new Float32Array(lenCheck);
const mixLayers = [
  { id: 'air-canopy', g: 0.24 },
  { id: 'water-flow', g: 0.44 },
  { id: 'rain-soft', g: 0.38 },
  { id: 'rain-water', g: 0.28 },
  { id: 'insects-evening', g: 0.22 },
  { id: 'temple-bell', g: 0.56 },
];
for (const ml of mixLayers) {
  const b = buffers[ml.id];
  for (let i = 0; i < lenCheck; i++) {
    const idx = i % b.L.length;
    sumL[i] += b.L[idx] * ml.g;
    sumR[i] += b.R[idx] * ml.g;
  }
}
const overlapStats = measureBuffer(sumL, sumR);
console.log(`\nWorst-case summed overlap: rms=${overlapStats.rmsDb}dB, peak=${overlapStats.peakDb}dB (clipping: ${overlapStats.peakDb >= -0.1 ? 'YES' : 'NO'})`);

// ---------------------------------------------------------------------------
// Render accelerated listening preview outside production bundle (~49 seconds)
// Chapters (each crossfaded smoothly):
//   0-7s   Dawn (0%, clear)
//   7-14s  Spring (25%, clear)
//   14-21s Canopy (65%, clear + distant bird)
//   21-28s Rain (50%, light rain + pond drops)
//   28-35s Dusk (92%, clear + distant bamboo knock)
//   35-43s Completion (temple bell over dusk hush)
//   43-49s Break (moonlight lake + closer insects)
// ---------------------------------------------------------------------------
const prevDur = 49;
const prevN = prevDur * SAMPLE_RATE;
const prevL = new Float32Array(prevN), prevR = new Float32Array(prevN);
const chapters = [
  { start: 0,  end: 7,  gains: { 'air-dawn': 0.42 } },
  { start: 7,  end: 14, gains: { 'air-dawn': 0.30, 'water-trickle': 0.36, 'water-flow': 0.24 } },
  { start: 14, end: 21, gains: { 'air-canopy': 0.34, 'water-flow': 0.42, 'reeds-shore': 0.22 } },
  { start: 21, end: 28, gains: { 'air-dawn': 0.14, 'water-flow': 0.34, 'rain-soft': 0.38, 'rain-water': 0.26 } },
  { start: 28, end: 35, gains: { 'air-dawn': 0.22, 'water-flow': 0.38, 'insects-evening': 0.24 } },
  { start: 35, end: 43, gains: { 'air-dawn': 0.10, 'water-flow': 0.16, 'insects-evening': 0.14 } },
  { start: 43, end: 49, gains: { 'air-dawn': 0.16, 'water-flow': 0.36, 'insects-evening': 0.34 } },
];
const bedIds = ['air-dawn', 'air-canopy', 'water-trickle', 'water-flow', 'reeds-shore', 'insects-evening', 'rain-soft', 'rain-water'];
const panOf = Object.fromEntries(defs.map(d => [d.id, d.pan]));
for (const bid of bedIds) {
  const b = buffers[bid];
  const p = panOf[bid] || 0;
  const gPanL = Math.cos(((p + 1) * 0.5) * Math.PI * 0.5) * Math.SQRT2;
  const gPanR = Math.sin(((p + 1) * 0.5) * Math.PI * 0.5) * Math.SQRT2;
  let curGain = chapters[0].gains[bid] ?? 0;
  const smooth = 1 - Math.exp(-1 / (0.85 * SAMPLE_RATE));
  for (let i = 0; i < prevN; i++) {
    const sec = i / SAMPLE_RATE;
    const ch = chapters.find(c => sec >= c.start && sec < c.end) ?? chapters[chapters.length - 1];
    const target = ch.gains[bid] ?? 0;
    curGain += (target - curGain) * smooth;
    if (curGain < 0.0005) continue;
    const idx = i % b.L.length;
    prevL[i] += b.L[idx] * curGain * gPanL;
    prevR[i] += b.R[idx] * curGain * gPanR;
  }
}
const addOneShotToPreview = (id, startSec, gain) => {
  const b = buffers[id];
  const s = Math.floor(startSec * SAMPLE_RATE);
  for (let j = 0; j < b.L.length && s + j < prevN; j++) {
    prevL[s + j] += b.L[j] * gain;
    prevR[s + j] += b.R[j] * gain;
  }
};
addOneShotToPreview('bird-distant-1', 16.0, 0.34);
addOneShotToPreview('bamboo-knock', 30.2, 0.30);
addOneShotToPreview('temple-bell', 35.15, 0.58);
// Gentle head/tail fade on preview
for (let i = 0; i < SAMPLE_RATE; i++) {
  const fi = i / SAMPLE_RATE;
  prevL[i] *= fi; prevR[i] *= fi;
  prevL[prevN - 1 - i] *= fi; prevR[prevN - 1 - i] *= fi;
}
const prevWav = path.join(TMP_DIR, 'preview.wav');
const prevMp3 = path.join(PREVIEW_DIR, 'bloomtime-mix-preview.mp3');
writeWav(prevWav, prevL, prevR);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', prevWav, '-c:a', 'libmp3lame', '-b:a', '128k', prevMp3]);
const prevStats = measureBuffer(prevL, prevR);
console.log(`Preview rendered: ${prevMp3} (${(fs.statSync(prevMp3).size / 1024).toFixed(0)} KB, peak=${prevStats.peakDb}dB, rms=${prevStats.rmsDb}dB)`);

// Save audit JSON
const totalWebm = report.reduce((a, r) => a + r.webmBytes, 0);
const totalMp3 = report.reduce((a, r) => a + r.mp3Bytes, 0);
fs.writeFileSync(
  path.join(ROOT, 'scripts', 'audio-audit-report.json'),
  JSON.stringify({
    sampleRate: SAMPLE_RATE,
    totalWebmBytes: totalWebm,
    totalMp3Bytes: totalMp3,
    worstCaseOverlap: overlapStats,
    previewPath: '.aistudio/artifacts/audio_preview/bloomtime-mix-preview.mp3',
    previewStats: prevStats,
    assets: report,
  }, null, 2),
);
console.log(`Totals: webm=${(totalWebm / 1024).toFixed(0)}KB (${(totalWebm / 1024 / 1024).toFixed(2)}MB), mp3=${(totalMp3 / 1024).toFixed(0)}KB (${(totalMp3 / 1024 / 1024).toFixed(2)}MB)`);

// Clean temp WAVs
fs.rmSync(TMP_DIR, { recursive: true, force: true });
