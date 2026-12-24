/**
 * Single pure mood interpolation system driving Bloomtime's emotional arc
 * from a quiet, moody, blue-grey overcast valley (0%) into a warm, vivid,
 * golden-hour sunlit sanctuary (100%).
 *
 * Breaks stay at computeMood(1) so rest feels peaceful and earned.
 */

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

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
  // 0% — Quiet, blue-grey overcast dawn: moody & legible (never near-black!), 1 calm guide lantern
  {
    p: 0,
    skyZenith: '#627386',
    skyMid: '#8C9BA9',
    skyHorizon: '#BCC6CE',
    cloudColor: '#A3B0BC',
    cloudHighlight: '#CBD3DB',
    sunHaloColor: '#CED8E0',
    sunOpacity: 0,
    sunElevation: 0.02,
    fogColor: '#AEB8C2',
    fogNear: 18,
    fogFar: 56,
    keyColor: '#CFDCE9',
    keyIntensity: 0.78,
    fillColor: '#C2CFD9',
    fillIntensity: 0.74,
    hemiSky: '#B8C6D4',
    hemiGround: '#6B7866',
    hemiIntensity: 1.0,
    exposure: 1.02,
    environmentIntensity: 0.3,
    terrainTint: '#BCC6BE',
    grassTint: '#B2BCB4',
    foliageSaturation: 0.36,
    sakuraTint: '#C8C1C9',
    mapleTint: '#A69593',
    waterShallow: '#687C86',
    waterDeep: '#3C4D58',
    rippleSpeed: 0.16,
    sunGlintStrength: 0,
    lanternGlow: 0.38,
    windowGlow: 0.08,
    mountainScatter: '#BAC4CC',
    mountainHazeBoost: 0.24,
    particleActivity: 0.08,
    fireflyGlow: 0,
    birdActivity: 0.12,
    mistRibbonOpacity: 0.26,
  },
  // 25% — Spring spreads across basin, cool dawn softens, mist thins
  {
    p: 0.25,
    skyZenith: '#6F839C',
    skyMid: '#A6B2BF',
    skyHorizon: '#D8CFCB',
    cloudColor: '#BCC4CF',
    cloudHighlight: '#E7D8CD',
    sunHaloColor: '#EED9BF',
    sunOpacity: 0.2,
    sunElevation: 0.05,
    fogColor: '#C4CAD0',
    fogNear: 20,
    fogFar: 62,
    keyColor: '#E2E7EE',
    keyIntensity: 1.0,
    fillColor: '#D5DCE2',
    fillIntensity: 0.7,
    hemiSky: '#C4CDD6',
    hemiGround: '#62705A',
    hemiIntensity: 0.9,
    exposure: 1.02,
    environmentIntensity: 0.32,
    terrainTint: '#C4CEBC',
    grassTint: '#BCC8B2',
    foliageSaturation: 0.56,
    sakuraTint: '#DFCCD4',
    mapleTint: '#CA9F90',
    waterShallow: '#648994',
    waterDeep: '#345260',
    rippleSpeed: 0.4,
    sunGlintStrength: 0.18,
    lanternGlow: 0.34,
    windowGlow: 0.2,
    mountainScatter: '#DFD4D0',
    mountainHazeBoost: 0.18,
    particleActivity: 0.26,
    fireflyGlow: 0,
    birdActivity: 0.34,
    mistRibbonOpacity: 0.2,
  },
  // 50% — Sun breaks through horizon mist, water flows/ripples, buds open
  {
    p: 0.5,
    skyZenith: '#7F91AB',
    skyMid: '#D4BDBD',
    skyHorizon: '#F0D5B6',
    cloudColor: '#DFC7C9',
    cloudHighlight: '#F7DFC0',
    sunHaloColor: '#F8D4A2',
    sunOpacity: 0.68,
    sunElevation: 0.095,
    fogColor: '#E1D2C8',
    fogNear: 24,
    fogFar: 70,
    keyColor: '#FFE0B5',
    keyIntensity: 1.28,
    fillColor: '#E7DCD6',
    fillIntensity: 0.68,
    hemiSky: '#D8CCC9',
    hemiGround: '#566146',
    hemiIntensity: 0.8,
    exposure: 1.0,
    environmentIntensity: 0.31,
    terrainTint: '#DCE4D3',
    grassTint: '#D4E0C8',
    foliageSaturation: 0.78,
    sakuraTint: '#EFC9D6',
    mapleTint: '#E4B198',
    waterShallow: '#62919C',
    waterDeep: '#2B5361',
    rippleSpeed: 0.68,
    sunGlintStrength: 0.48,
    lanternGlow: 0.5,
    windowGlow: 0.52,
    mountainScatter: '#F1D4B4',
    mountainHazeBoost: 0.12,
    particleActivity: 0.56,
    fireflyGlow: 0.22,
    birdActivity: 0.62,
    mistRibbonOpacity: 0.2,
  },
  // 75% — Warm golden light, blossoms full, koi & butterflies active
  {
    p: 0.75,
    skyZenith: '#7C8DA8',
    skyMid: '#E0BCA9',
    skyHorizon: '#F7D7AB',
    cloudColor: '#E8C6BF',
    cloudHighlight: '#FFE3B7',
    sunHaloColor: '#FFD190',
    sunOpacity: 0.92,
    sunElevation: 0.128,
    fogColor: '#EBCFB9',
    fogNear: 27,
    fogFar: 78,
    keyColor: '#FFD39C',
    keyIntensity: 1.62,
    fillColor: '#F0D9C8',
    fillIntensity: 0.72,
    hemiSky: '#E4D2CE',
    hemiGround: '#5D6644',
    hemiIntensity: 0.86,
    exposure: 1.04,
    environmentIntensity: 0.35,
    terrainTint: '#F4F6EE',
    grassTint: '#EEF4E4',
    foliageSaturation: 0.92,
    sakuraTint: '#FAD0DF',
    mapleTint: '#F4C4A8',
    waterShallow: '#67A0AA',
    waterDeep: '#295B68',
    rippleSpeed: 0.9,
    sunGlintStrength: 0.78,
    lanternGlow: 0.78,
    windowGlow: 0.82,
    mountainScatter: '#F8CFA2',
    mountainHazeBoost: 0.06,
    particleActivity: 0.82,
    fireflyGlow: 0.62,
    birdActivity: 0.84,
    mistRibbonOpacity: 0.14,
  },
  // 100% — Richest sunlit golden sanctuary: vivid pinks & emerald greens, glowing lanterns, fireflies
  {
    p: 1,
    skyZenith: '#7282A4',
    skyMid: '#E7B9AC',
    skyHorizon: '#FCD29E',
    cloudColor: '#EEBFBA',
    cloudHighlight: '#FFE8BE',
    sunHaloColor: '#FFCA82',
    sunOpacity: 1,
    sunElevation: 0.15,
    fogColor: '#F0CBB1',
    fogNear: 30,
    fogFar: 86,
    keyColor: '#FFC985',
    keyIntensity: 1.88,
    fillColor: '#F5DBC7',
    fillIntensity: 0.76,
    hemiSky: '#EBD3CC',
    hemiGround: '#606B42',
    hemiIntensity: 0.92,
    exposure: 1.08,
    environmentIntensity: 0.39,
    terrainTint: '#FFFFFF',
    grassTint: '#FFFFFF',
    foliageSaturation: 1,
    sakuraTint: '#FFD8E6',
    mapleTint: '#FFD1B2',
    waterShallow: '#6EAAB4',
    waterDeep: '#265F6D',
    rippleSpeed: 1.05,
    sunGlintStrength: 0.96,
    lanternGlow: 1,
    windowGlow: 1,
    mountainScatter: '#FDCB96',
    mountainHazeBoost: 0.02,
    particleActivity: 1,
    fireflyGlow: 1,
    birdActivity: 1,
    mistRibbonOpacity: 0.1,
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

function lerpHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const r = Math.round(lerp(ca.r, cb.r, t));
  const g = Math.round(lerp(ca.g, cb.g, t));
  const bl = Math.round(lerp(ca.b, cb.b, t));
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

/**
 * Pure, smooth keyframe interpolation across Bloomtime's 5 emotional stages
 * (`0`, `0.25`, `0.5`, `0.75`, `1`). Safe for headless Node unit tests.
 */
export function computeMood(progress: number): MoodState {
  const p = clamp01(progress);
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
  const rawT = clamp01((p - k0.p) / span);
  // Subtle smoothstep easing between keyframes for silky transitions
  const t = rawT * rawT * (3 - 2 * rawT);

  const lanternLitCount = p < 0.25 ? 1 : p < 0.5 ? 2 : p < 0.72 ? 3 : p < 0.88 ? 4 : 5;

  return {
    progress: p,
    skyZenith: lerpHex(k0.skyZenith, k1.skyZenith, t),
    skyMid: lerpHex(k0.skyMid, k1.skyMid, t),
    skyHorizon: lerpHex(k0.skyHorizon, k1.skyHorizon, t),
    cloudColor: lerpHex(k0.cloudColor, k1.cloudColor, t),
    cloudHighlight: lerpHex(k0.cloudHighlight, k1.cloudHighlight, t),
    sunCoreColor: '#FFF8E8',
    sunHaloColor: lerpHex(k0.sunHaloColor, k1.sunHaloColor, t),
    sunOpacity: lerp(k0.sunOpacity, k1.sunOpacity, t),
    sunElevation: lerp(k0.sunElevation, k1.sunElevation, t),
    fogColor: lerpHex(k0.fogColor, k1.fogColor, t),
    fogNear: lerp(k0.fogNear, k1.fogNear, t),
    fogFar: lerp(k0.fogFar, k1.fogFar, t),
    keyColor: lerpHex(k0.keyColor, k1.keyColor, t),
    keyIntensity: lerp(k0.keyIntensity, k1.keyIntensity, t),
    fillColor: lerpHex(k0.fillColor, k1.fillColor, t),
    fillIntensity: lerp(k0.fillIntensity, k1.fillIntensity, t),
    hemiSky: lerpHex(k0.hemiSky, k1.hemiSky, t),
    hemiGround: lerpHex(k0.hemiGround, k1.hemiGround, t),
    hemiIntensity: lerp(k0.hemiIntensity, k1.hemiIntensity, t),
    exposure: lerp(k0.exposure, k1.exposure, t),
    environmentIntensity: lerp(k0.environmentIntensity, k1.environmentIntensity, t),
    terrainTint: lerpHex(k0.terrainTint, k1.terrainTint, t),
    grassTint: lerpHex(k0.grassTint, k1.grassTint, t),
    foliageSaturation: lerp(k0.foliageSaturation, k1.foliageSaturation, t),
    sakuraTint: lerpHex(k0.sakuraTint, k1.sakuraTint, t),
    mapleTint: lerpHex(k0.mapleTint, k1.mapleTint, t),
    waterShallow: lerpHex(k0.waterShallow, k1.waterShallow, t),
    waterDeep: lerpHex(k0.waterDeep, k1.waterDeep, t),
    rippleSpeed: lerp(k0.rippleSpeed, k1.rippleSpeed, t),
    sunGlintStrength: lerp(k0.sunGlintStrength, k1.sunGlintStrength, t),
    lanternGlow: lerp(k0.lanternGlow, k1.lanternGlow, t),
    windowGlow: lerp(k0.windowGlow, k1.windowGlow, t),
    lanternLitCount,
    mountainScatter: lerpHex(k0.mountainScatter, k1.mountainScatter, t),
    mountainHazeBoost: lerp(k0.mountainHazeBoost, k1.mountainHazeBoost, t),
    particleActivity: lerp(k0.particleActivity, k1.particleActivity, t),
    fireflyGlow: lerp(k0.fireflyGlow, k1.fireflyGlow, t),
    birdActivity: lerp(k0.birdActivity, k1.birdActivity, t),
    mistRibbonOpacity: lerp(k0.mistRibbonOpacity, k1.mistRibbonOpacity, t),
  };
}

/**
 * Peaceful cool moonlit night sanctuary mood for break mode.
 * Keeps every landmark legible with soft silver moonlight, glowing lanterns,
 * and drifting fireflies over the calm pond.
 */
export function computeBreakMood(): MoodState {
  return {
    progress: 1,
    skyZenith: '#131C32',
    skyMid: '#243456',
    skyHorizon: '#465A80',
    cloudColor: '#2E4063',
    cloudHighlight: '#8CA3C9',
    sunCoreColor: '#EEF3FF',
    sunHaloColor: '#A9C0E8',
    sunOpacity: 1,
    sunElevation: 0.24,
    fogColor: '#2A3A58',
    fogNear: 24,
    fogFar: 74,
    keyColor: '#BFD3F7',
    keyIntensity: 0.96,
    fillColor: '#6C84AD',
    fillIntensity: 0.48,
    hemiSky: '#587099',
    hemiGround: '#1E2A2D',
    hemiIntensity: 0.62,
    exposure: 0.96,
    environmentIntensity: 0.22,
    terrainTint: '#7A8C96',
    grassTint: '#728A88',
    foliageSaturation: 0.65,
    sakuraTint: '#C8B8CE',
    mapleTint: '#9C838C',
    waterShallow: '#2A5570',
    waterDeep: '#0E243C',
    rippleSpeed: 0.42,
    sunGlintStrength: 0.9,
    lanternGlow: 1.32,
    windowGlow: 1.15,
    lanternLitCount: 5,
    mountainScatter: '#7E98C2',
    mountainHazeBoost: 0.16,
    particleActivity: 0.28,
    fireflyGlow: 1.25,
    birdActivity: 0.08,
    mistRibbonOpacity: 0.18,
  };
}
