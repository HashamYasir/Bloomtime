/**
 * Single pure mood interpolation system driving Bloomtime's continuous
 * emotional arc across 9 keyframes (`0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.95, 1.0`)
 * from a quiet, readable blue-grey overcast dawn into a warm golden-hour
 * sanctuary fading softly toward amber-lit dusk.
 *
 * All color interpolation happens in linear RGB space to prevent muddy mid-tones.
 * Breaks stay at computeBreakMood() (calm moonlit sanctuary).
 */

import { type GardenSeason, applySeasonToMood } from './seasons';

export interface MoodState {
  progress: number;
  skyZenith: string;
  skyMid: string;
  skyHorizon: string;
  cloudColor: string;
  cloudHighlight: string;
  sunCoreColor: string;
  sunHaloColor: string;
  sunOpacity: number;
  sunElevation: number;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  keyColor: string;
  keyIntensity: number;
  fillColor: string;
  fillIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
  environmentIntensity: number;
  terrainTint: string;
  grassTint: string;
  foliageSaturation: number;
  sakuraTint: string;
  mapleTint: string;
  waterShallow: string;
  waterDeep: string;
  rippleSpeed: number;
  sunGlintStrength: number;
  lanternGlow: number;
  windowGlow: number;
  /** Continuous [0..1] per-lantern amber brightness for all 5 garden lanterns */
  lanternLevels: readonly [number, number, number, number, number];
  /** Derived count of visibly lit lanterns (kept for backwards compatibility) */
  lanternLitCount: number;
  mountainScatter: string;
  mountainHazeBoost: number;
  particleActivity: number;
  fireflyGlow: number;
  birdActivity: number;
  mistRibbonOpacity: number;
}

interface MoodKeyframe {
  p: number;
  skyZenith: string;
  skyMid: string;
  skyHorizon: string;
  cloudColor: string;
  cloudHighlight: string;
  sunHaloColor: string;
  sunOpacity: number;
  sunElevation: number;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  keyColor: string;
  keyIntensity: number;
  fillColor: string;
  fillIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
  environmentIntensity: number;
  terrainTint: string;
  grassTint: string;
  foliageSaturation: number;
  sakuraTint: string;
  mapleTint: string;
  waterShallow: string;
  waterDeep: string;
  rippleSpeed: number;
  sunGlintStrength: number;
  lanternGlow: number;
  windowGlow: number;
  mountainScatter: string;
  mountainHazeBoost: number;
  particleActivity: number;
  fireflyGlow: number;
  birdActivity: number;
  mistRibbonOpacity: number;
}

const KEYFRAMES: readonly MoodKeyframe[] = [
  // 0% — Misty dawn: moody cool blue-grey sky, low thick valley mist, hidden sun
  {
    p: 0,
    skyZenith: '#38465E',
    skyMid: '#58677E',
    skyHorizon: '#8792A4',
    cloudColor: '#697489',
    cloudHighlight: '#A2A9BA',
    sunHaloColor: '#B5BAC8',
    sunOpacity: 0,
    sunElevation: 0.012,
    fogColor: '#8B95A6',
    fogNear: 15,
    fogFar: 46,
    keyColor: '#C5D2E6',
    keyIntensity: 0.72,
    fillColor: '#8FA2BD',
    fillIntensity: 0.58,
    hemiSky: '#9EADCA',
    hemiGround: '#5A554A',
    hemiIntensity: 0.80,
    exposure: 0.99,
    environmentIntensity: 0.24,
    terrainTint: '#A9B2AC',
    grassTint: '#A3ADA7',
    foliageSaturation: 0.36,
    sakuraTint: '#BDB3C2',
    mapleTint: '#9D8888',
    waterShallow: '#3A505E',
    waterDeep: '#1E2E3A',
    rippleSpeed: 0.16,
    sunGlintStrength: 0,
    lanternGlow: 0.34,
    windowGlow: 0.04,
    mountainScatter: '#8F96A8',
    mountainHazeBoost: 0.28,
    particleActivity: 0.08,
    fireflyGlow: 0,
    birdActivity: 0.1,
    mistRibbonOpacity: 0.48,
  },
  // 10% — Soft dawn breath; subtle lavender warmth gathers behind the distant saddle
  {
    p: 0.1,
    skyZenith: '#3F4C66',
    skyMid: '#686E88',
    skyHorizon: '#A399A8',
    cloudColor: '#7A7F95',
    cloudHighlight: '#BDB3C2',
    sunHaloColor: '#CEBCC4',
    sunOpacity: 0.08,
    sunElevation: 0.025,
    fogColor: '#9899AA',
    fogNear: 17,
    fogFar: 51,
    keyColor: '#D4DCEB',
    keyIntensity: 0.84,
    fillColor: '#94A6C0',
    fillIntensity: 0.56,
    hemiSky: '#ABB4CD',
    hemiGround: '#635B4E',
    hemiIntensity: 0.79,
    exposure: 0.995,
    environmentIntensity: 0.25,
    terrainTint: '#B3BBB2',
    grassTint: '#ACB6AC',
    foliageSaturation: 0.44,
    sakuraTint: '#CABACA',
    mapleTint: '#AC8F8A',
    waterShallow: '#3C5666',
    waterDeep: '#1C303F',
    rippleSpeed: 0.25,
    sunGlintStrength: 0.08,
    lanternGlow: 0.36,
    windowGlow: 0.07,
    mountainScatter: '#A89DA8',
    mountainHazeBoost: 0.24,
    particleActivity: 0.15,
    fireflyGlow: 0,
    birdActivity: 0.2,
    mistRibbonOpacity: 0.42,
  },
  // 25% — Sunrise cresting the mountain saddle: soft peach-rose blush, mist beginning to lift
  {
    p: 0.25,
    skyZenith: '#4C5673',
    skyMid: '#85778F',
    skyHorizon: '#CCA198',
    cloudColor: '#968496',
    cloudHighlight: '#E3BFA8',
    sunHaloColor: '#EBC29E',
    sunOpacity: 0.3,
    sunElevation: 0.044,
    fogColor: '#AE9C9E',
    fogNear: 20,
    fogFar: 60,
    keyColor: '#EDE0D2',
    keyIntensity: 0.99,
    fillColor: '#9BA9C2',
    fillIntensity: 0.55,
    hemiSky: '#B6B6CF',
    hemiGround: '#726452',
    hemiIntensity: 0.78,
    exposure: 0.999,
    environmentIntensity: 0.265,
    terrainTint: '#C4CBBF',
    grassTint: '#BDC6B7',
    foliageSaturation: 0.58,
    sakuraTint: '#DAC4CE',
    mapleTint: '#C49A8E',
    waterShallow: '#3D5F70',
    waterDeep: '#1A3546',
    rippleSpeed: 0.42,
    sunGlintStrength: 0.24,
    lanternGlow: 0.4,
    windowGlow: 0.12,
    mountainScatter: '#CA9E96',
    mountainHazeBoost: 0.19,
    particleActivity: 0.3,
    fireflyGlow: 0,
    birdActivity: 0.36,
    mistRibbonOpacity: 0.34,
  },
  // 40% — Early sunrise daylight: visible rising sun, pastel pink-peach glow, thinning mist
  {
    p: 0.4,
    skyZenith: '#5B6280',
    skyMid: '#A08596',
    skyHorizon: '#E0AC94',
    cloudColor: '#B2929C',
    cloudHighlight: '#F0CAAB',
    sunHaloColor: '#F5C89B',
    sunOpacity: 0.56,
    sunElevation: 0.064,
    fogColor: '#BE9F9B',
    fogNear: 23,
    fogFar: 68,
    keyColor: '#F9E1C2',
    keyIntensity: 1.18,
    fillColor: '#9EAAC0',
    fillIntensity: 0.54,
    hemiSky: '#C2BBD1',
    hemiGround: '#806D58',
    hemiIntensity: 0.77,
    exposure: 1.004,
    environmentIntensity: 0.28,
    terrainTint: '#D4DCCB',
    grassTint: '#CFD8C3',
    foliageSaturation: 0.72,
    sakuraTint: '#E6CAD5',
    mapleTint: '#D8AB98',
    waterShallow: '#3F6978',
    waterDeep: '#19394B',
    rippleSpeed: 0.58,
    sunGlintStrength: 0.42,
    lanternGlow: 0.46,
    windowGlow: 0.18,
    mountainScatter: '#DFA592',
    mountainHazeBoost: 0.145,
    particleActivity: 0.46,
    fireflyGlow: 0,
    birdActivity: 0.54,
    mistRibbonOpacity: 0.25,
  },
  // 55% — Clear warm morning turning golden, soft lavender upper sky & peach horizon
  {
    p: 0.55,
    skyZenith: '#6A6C8B',
    skyMid: '#B5909B',
    skyHorizon: '#EAB290',
    cloudColor: '#C59AA1',
    cloudHighlight: '#F7D0AC',
    sunHaloColor: '#FACC98',
    sunOpacity: 0.78,
    sunElevation: 0.08,
    fogColor: '#C59E96',
    fogNear: 26,
    fogFar: 75,
    keyColor: '#FFDCA8',
    keyIntensity: 1.36,
    fillColor: '#9BA6BC',
    fillIntensity: 0.53,
    hemiSky: '#C8BCD2',
    hemiGround: '#8C765D',
    hemiIntensity: 0.76,
    exposure: 1.011,
    environmentIntensity: 0.295,
    terrainTint: '#E2E7DA',
    grassTint: '#DCE3D2',
    foliageSaturation: 0.84,
    sakuraTint: '#F0CEDC',
    mapleTint: '#E4B59E',
    waterShallow: '#427080',
    waterDeep: '#193C50',
    rippleSpeed: 0.74,
    sunGlintStrength: 0.56,
    lanternGlow: 0.56,
    windowGlow: 0.28,
    mountainScatter: '#E8A88E',
    mountainHazeBoost: 0.105,
    particleActivity: 0.64,
    fireflyGlow: 0,
    birdActivity: 0.7,
    mistRibbonOpacity: 0.175,
  },
  // 70% — Warm afternoon deepening into pastel golden hour
  {
    p: 0.7,
    skyZenith: '#727092',
    skyMid: '#C0929D',
    skyHorizon: '#F0B48C',
    cloudColor: '#CCA0A3',
    cloudHighlight: '#FAD2AA',
    sunHaloColor: '#FCCA94',
    sunOpacity: 0.9,
    sunElevation: 0.094,
    fogColor: '#C59A93',
    fogNear: 28.5,
    fogFar: 81,
    keyColor: '#FFD59E',
    keyIntensity: 1.54,
    fillColor: '#97A2BA',
    fillIntensity: 0.52,
    hemiSky: '#C9B9D0',
    hemiGround: '#947C62',
    hemiIntensity: 0.76,
    exposure: 1.018,
    environmentIntensity: 0.302,
    terrainTint: '#EFF2E9',
    grassTint: '#EAEFE2',
    foliageSaturation: 0.92,
    sakuraTint: '#F7D2E0',
    mapleTint: '#EEBFAA',
    waterShallow: '#437384',
    waterDeep: '#183C52',
    rippleSpeed: 0.88,
    sunGlintStrength: 0.64,
    lanternGlow: 0.7,
    windowGlow: 0.48,
    mountainScatter: '#EBAA8C',
    mountainHazeBoost: 0.075,
    particleActivity: 0.8,
    fireflyGlow: 0.1,
    birdActivity: 0.84,
    mistRibbonOpacity: 0.115,
  },
  // 85% — GOLDEN HOUR (Reference match): lavender zenith, blush pink mid, warm peach horizon
  {
    p: 0.85,
    skyZenith: '#757294',
    skyMid: '#C594A0',
    skyHorizon: '#F2B68C',
    cloudColor: '#CFA2A5',
    cloudHighlight: '#FBD4AB',
    sunHaloColor: '#FCCB94',
    sunOpacity: 0.96,
    sunElevation: 0.104,
    fogColor: '#C39994',
    fogNear: 30,
    fogFar: 86,
    keyColor: '#FFD29B',
    keyIntensity: 1.68,
    fillColor: '#949FB8',
    fillIntensity: 0.52,
    hemiSky: '#C7B8CF',
    hemiGround: '#967D62',
    hemiIntensity: 0.76,
    exposure: 1.023,
    environmentIntensity: 0.306,
    terrainTint: '#F7F8F3',
    grassTint: '#F4F6EE',
    foliageSaturation: 0.96,
    sakuraTint: '#FBD5E3',
    mapleTint: '#F7C9B2',
    waterShallow: '#457688',
    waterDeep: '#183C53',
    rippleSpeed: 0.98,
    sunGlintStrength: 0.74,
    lanternGlow: 0.86,
    windowGlow: 0.8,
    mountainScatter: '#ECAA8B',
    mountainHazeBoost: 0.062,
    particleActivity: 0.92,
    fireflyGlow: 0.52,
    birdActivity: 0.94,
    mistRibbonOpacity: 0.085,
  },
  // 95% — Peaceful golden-rose dusk with warm amber windows & lanterns
  {
    p: 0.95,
    skyZenith: '#68678B',
    skyMid: '#B98C9B',
    skyHorizon: '#EBAC8A',
    cloudColor: '#C4969F',
    cloudHighlight: '#F8CEAA',
    sunHaloColor: '#F8C48F',
    sunOpacity: 0.99,
    sunElevation: 0.112,
    fogColor: '#B89091',
    fogNear: 31,
    fogFar: 89,
    keyColor: '#FFD098',
    keyIntensity: 1.74,
    fillColor: '#909BB5',
    fillIntensity: 0.51,
    hemiSky: '#C1B3CB',
    hemiGround: '#947A60',
    hemiIntensity: 0.76,
    exposure: 1.026,
    environmentIntensity: 0.31,
    terrainTint: '#FCFDF8',
    grassTint: '#FAFBF6',
    foliageSaturation: 0.99,
    sakuraTint: '#FDD7E6',
    mapleTint: '#FACBB4',
    waterShallow: '#447587',
    waterDeep: '#173A50',
    rippleSpeed: 1.03,
    sunGlintStrength: 0.77,
    lanternGlow: 0.96,
    windowGlow: 0.94,
    mountainScatter: '#E6A28B',
    mountainHazeBoost: 0.054,
    particleActivity: 0.98,
    fireflyGlow: 0.88,
    birdActivity: 0.98,
    mistRibbonOpacity: 0.072,
  },
  // 100% — Serene golden-lavender dusk sanctuary with glowing amber lanterns & fireflies
  {
    p: 1,
    skyZenith: '#616085',
    skyMid: '#B18597',
    skyHorizon: '#E6A587',
    cloudColor: '#BE8E99',
    cloudHighlight: '#F6C9A5',
    sunHaloColor: '#F5BE8A',
    sunOpacity: 1,
    sunElevation: 0.116,
    fogColor: '#B1898E',
    fogNear: 31.5,
    fogFar: 91,
    keyColor: '#FFCD94',
    keyIntensity: 1.78,
    fillColor: '#8D98B2',
    fillIntensity: 0.51,
    hemiSky: '#BCB0C8',
    hemiGround: '#92785E',
    hemiIntensity: 0.76,
    exposure: 1.028,
    environmentIntensity: 0.312,
    terrainTint: '#FFFFFF',
    grassTint: '#FFFFFF',
    foliageSaturation: 1,
    sakuraTint: '#FFD9E7',
    mapleTint: '#FFCFB8',
    waterShallow: '#437385',
    waterDeep: '#16384E',
    rippleSpeed: 1.05,
    sunGlintStrength: 0.78,
    lanternGlow: 1,
    windowGlow: 1,
    mountainScatter: '#E39E8A',
    mountainHazeBoost: 0.048,
    particleActivity: 1,
    fireflyGlow: 1,
    birdActivity: 1,
    mistRibbonOpacity: 0.065,
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smootherstep(v: number): number {
  const c = clamp01(v);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const v = clamp01(c);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

function hexToLinearRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ];
}

function lerpHexLinear(a: string, b: string, t: number): string {
  const ca = hexToLinearRgb(a);
  const cb = hexToLinearRgb(b);
  const r = Math.round(linearToSrgb(lerp(ca[0], cb[0], t)) * 255);
  const g = Math.round(linearToSrgb(lerp(ca[1], cb[1], t)) * 255);
  const bl = Math.round(linearToSrgb(lerp(ca[2], cb[2], t)) * 255);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

/**
 * Computes continuous amber glow levels [0..1] for each of the 5 garden lanterns.
 * Lantern 0 serves as the calm foreground guide light at dawn (0.34 → 1.0),
 * while lanterns 1–4 awaken gracefully in overlapping waves across the path.
 */
function computeLanternLevels(p: number): [number, number, number, number, number] {
  const l0 = 0.34 + 0.66 * smootherstep((p - 0.12) / 0.72);
  const l1 = smootherstep((p - 0.28) / 0.42);
  const l2 = smootherstep((p - 0.56) / 0.28);
  const l3 = smootherstep((p - 0.72) / 0.20);
  const l4 = smootherstep((p - 0.80) / 0.18);
  return [l0, l1, l2, l3, l4];
}

let lastMoodKey = Number.NaN;
let lastMoodValue: MoodState | null = null;
let cachedBreakMood: MoodState | null = null;

/**
 * Pure, smooth 9-keyframe linear-RGB mood interpolation across Bloomtime's
 * continuous emotional arc (`0..1`). Safe for headless Node unit tests.
 * Uses an exact single-entry cache so all per-frame scene subscribers sharing
 * the same `growthRef.current` reuse one calculation with zero allocations.
 */
export function computeMood(progress: number): MoodState {
  const p = clamp01(progress);
  if (lastMoodValue !== null && lastMoodKey === p) {
    return lastMoodValue;
  }
  let k0 = KEYFRAMES[0];
  let k1 = KEYFRAMES[KEYFRAMES.length - 1];

  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (p >= KEYFRAMES[i].p && p <= KEYFRAMES[i + 1].p) {
      k0 = KEYFRAMES[i];
      k1 = KEYFRAMES[i + 1];
      break;
    }
  }

  const span = Math.max(1e-6, k1.p - k0.p);
  const t = smootherstep((p - k0.p) / span);
  const lanternLevels = computeLanternLevels(p);
  let lanternLitCount = 0;
  for (let i = 0; i < 5; i++) {
    if (lanternLevels[i] >= 0.08) lanternLitCount++;
  }

  const result: MoodState = {
    progress: p,
    skyZenith: lerpHexLinear(k0.skyZenith, k1.skyZenith, t),
    skyMid: lerpHexLinear(k0.skyMid, k1.skyMid, t),
    skyHorizon: lerpHexLinear(k0.skyHorizon, k1.skyHorizon, t),
    cloudColor: lerpHexLinear(k0.cloudColor, k1.cloudColor, t),
    cloudHighlight: lerpHexLinear(k0.cloudHighlight, k1.cloudHighlight, t),
    sunCoreColor: '#FFF2D1',
    sunHaloColor: lerpHexLinear(k0.sunHaloColor, k1.sunHaloColor, t),
    sunOpacity: lerp(k0.sunOpacity, k1.sunOpacity, t),
    sunElevation: lerp(k0.sunElevation, k1.sunElevation, t),
    fogColor: lerpHexLinear(k0.fogColor, k1.fogColor, t),
    fogNear: lerp(k0.fogNear, k1.fogNear, t),
    fogFar: lerp(k0.fogFar, k1.fogFar, t),
    keyColor: lerpHexLinear(k0.keyColor, k1.keyColor, t),
    keyIntensity: lerp(k0.keyIntensity, k1.keyIntensity, t),
    fillColor: lerpHexLinear(k0.fillColor, k1.fillColor, t),
    fillIntensity: lerp(k0.fillIntensity, k1.fillIntensity, t),
    hemiSky: lerpHexLinear(k0.hemiSky, k1.hemiSky, t),
    hemiGround: lerpHexLinear(k0.hemiGround, k1.hemiGround, t),
    hemiIntensity: lerp(k0.hemiIntensity, k1.hemiIntensity, t),
    exposure: lerp(k0.exposure, k1.exposure, t),
    environmentIntensity: lerp(k0.environmentIntensity, k1.environmentIntensity, t),
    terrainTint: lerpHexLinear(k0.terrainTint, k1.terrainTint, t),
    grassTint: lerpHexLinear(k0.grassTint, k1.grassTint, t),
    foliageSaturation: lerp(k0.foliageSaturation, k1.foliageSaturation, t),
    sakuraTint: lerpHexLinear(k0.sakuraTint, k1.sakuraTint, t),
    mapleTint: lerpHexLinear(k0.mapleTint, k1.mapleTint, t),
    waterShallow: lerpHexLinear(k0.waterShallow, k1.waterShallow, t),
    waterDeep: lerpHexLinear(k0.waterDeep, k1.waterDeep, t),
    rippleSpeed: lerp(k0.rippleSpeed, k1.rippleSpeed, t),
    sunGlintStrength: lerp(k0.sunGlintStrength, k1.sunGlintStrength, t),
    lanternGlow: lerp(k0.lanternGlow, k1.lanternGlow, t),
    windowGlow: lerp(k0.windowGlow, k1.windowGlow, t),
    lanternLevels,
    lanternLitCount,
    mountainScatter: lerpHexLinear(k0.mountainScatter, k1.mountainScatter, t),
    mountainHazeBoost: lerp(k0.mountainHazeBoost, k1.mountainHazeBoost, t),
    particleActivity: lerp(k0.particleActivity, k1.particleActivity, t),
    fireflyGlow: lerp(k0.fireflyGlow, k1.fireflyGlow, t),
    birdActivity: lerp(k0.birdActivity, k1.birdActivity, t),
    mistRibbonOpacity: lerp(k0.mistRibbonOpacity, k1.mistRibbonOpacity, t),
  };

  lastMoodKey = p;
  lastMoodValue = result;
  return result;
}

/**
 * Peaceful cool moonlit night sanctuary mood for break mode.
 */
export function computeBreakMood(): MoodState {
  if (cachedBreakMood) return cachedBreakMood;
  cachedBreakMood = {
    progress: 1,
    skyZenith: '#0B1222',
    skyMid: '#15223D',
    skyHorizon: '#283B5E',
    cloudColor: '#1B2A48',
    cloudHighlight: '#5E78A4',
    sunCoreColor: '#EEF3FF',
    sunHaloColor: '#98B4E0',
    sunOpacity: 1,
    sunElevation: 0.22,
    fogColor: '#192642',
    fogNear: 25,
    fogFar: 76,
    keyColor: '#BDD4F6',
    keyIntensity: 0.96,
    fillColor: '#5B739E',
    fillIntensity: 0.42,
    hemiSky: '#4E6590',
    hemiGround: '#1D282C',
    hemiIntensity: 0.56,
    exposure: 0.97,
    environmentIntensity: 0.2,
    terrainTint: '#7A8D9A',
    grassTint: '#718A8A',
    foliageSaturation: 0.65,
    sakuraTint: '#C8B8CE',
    mapleTint: '#9C838C',
    waterShallow: '#1E3F58',
    waterDeep: '#091829',
    rippleSpeed: 0.42,
    sunGlintStrength: 0.82,
    lanternGlow: 1.06,
    windowGlow: 0.88,
    lanternLevels: [1, 1, 1, 1, 1],
    lanternLitCount: 5,
    mountainScatter: '#58729D',
    mountainHazeBoost: 0.14,
    particleActivity: 0.28,
    fireflyGlow: 1.2,
    birdActivity: 0.08,
    mistRibbonOpacity: 0.18,
  };
  return cachedBreakMood;
}

let lastSeasonKey = '';
let lastSeasonMood: MoodState | null = null;

/**
 * Computes the effective mood for a given progress and GardenSeason.
 * Original Spring returns `computeMood(progress)` verbatim (exact identity).
 */
export function computeSeasonalMood(progress: number, season: GardenSeason = 'spring'): MoodState {
  const base = computeMood(progress);
  if (season === 'spring') return base;
  const key = `${season}:${base.progress}`;
  if (lastSeasonMood !== null && lastSeasonKey === key) {
    return lastSeasonMood;
  }
  const out = applySeasonToMood(base, season);
  lastSeasonKey = key;
  lastSeasonMood = out;
  return out;
}

