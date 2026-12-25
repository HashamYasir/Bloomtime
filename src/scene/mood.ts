/**
 * Single pure mood interpolation system driving Bloomtime's continuous
 * emotional arc across 9 keyframes (`0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.95, 1.0`)
 * from a quiet, readable blue-grey overcast dawn into a warm golden-hour
 * sanctuary fading softly toward amber-lit dusk.
 *
 * All color interpolation happens in linear RGB space to prevent muddy mid-tones.
 * Breaks stay at computeBreakMood() (calm moonlit sanctuary).
 */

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
  // 0% — Quiet blue-grey overcast dawn (readable, moody, never near-black)
  {
    p: 0,
    skyZenith: '#627386',
    skyMid: '#8B9BA9',
    skyHorizon: '#BCC6CE',
    cloudColor: '#A2AFB9',
    cloudHighlight: '#CBD4DC',
    sunHaloColor: '#CED8E0',
    sunOpacity: 0,
    sunElevation: 0.02,
    fogColor: '#B0BAC4',
    fogNear: 18,
    fogFar: 56,
    keyColor: '#CFDCE9',
    keyIntensity: 0.8,
    fillColor: '#C2CFD9',
    fillIntensity: 0.74,
    hemiSky: '#B8C6D4',
    hemiGround: '#6B7866',
    hemiIntensity: 1.0,
    exposure: 1.01,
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
    lanternGlow: 0.34,
    windowGlow: 0.04,
    mountainScatter: '#BAC4CC',
    mountainHazeBoost: 0.25,
    particleActivity: 0.08,
    fireflyGlow: 0,
    birdActivity: 0.1,
    mistRibbonOpacity: 0.26,
  },
  // 10% — Soft dawn breath; cool silver edges lighten subtly
  {
    p: 0.1,
    skyZenith: '#67798E',
    skyMid: '#94A3B1',
    skyHorizon: '#C6CBD0',
    cloudColor: '#ACB8C2',
    cloudHighlight: '#D6D9DC',
    sunHaloColor: '#DAE0E2',
    sunOpacity: 0.04,
    sunElevation: 0.032,
    fogColor: '#B8C1C9',
    fogNear: 19,
    fogFar: 58.5,
    keyColor: '#D6E1EC',
    keyIntensity: 0.88,
    fillColor: '#CAD5DF',
    fillIntensity: 0.73,
    hemiSky: '#BDC9D5',
    hemiGround: '#687562',
    hemiIntensity: 0.96,
    exposure: 1.015,
    environmentIntensity: 0.305,
    terrainTint: '#C0C9BD',
    grassTint: '#B6C1B3',
    foliageSaturation: 0.43,
    sakuraTint: '#D2C6CD',
    mapleTint: '#B49A93',
    waterShallow: '#67828C',
    waterDeep: '#394F5B',
    rippleSpeed: 0.24,
    sunGlintStrength: 0.05,
    lanternGlow: 0.35,
    windowGlow: 0.06,
    mountainScatter: '#C8CFD4',
    mountainHazeBoost: 0.22,
    particleActivity: 0.14,
    fireflyGlow: 0,
    birdActivity: 0.18,
    mistRibbonOpacity: 0.24,
  },
  // 25% — Spring spreads, mist lifts gently, horizon blushes pearl-peach
  {
    p: 0.25,
    skyZenith: '#6F839C',
    skyMid: '#A8B3BF',
    skyHorizon: '#D8CFCB',
    cloudColor: '#BDC4CE',
    cloudHighlight: '#E6D8CD',
    sunHaloColor: '#EED9BF',
    sunOpacity: 0.2,
    sunElevation: 0.052,
    fogColor: '#C5CBD0',
    fogNear: 21,
    fogFar: 62.5,
    keyColor: '#E4E7ED',
    keyIntensity: 1.02,
    fillColor: '#D5DCE2',
    fillIntensity: 0.72,
    hemiSky: '#C5CDD6',
    hemiGround: '#64715C',
    hemiIntensity: 0.92,
    exposure: 1.02,
    environmentIntensity: 0.315,
    terrainTint: '#C8D2C0',
    grassTint: '#C0CBB6',
    foliageSaturation: 0.56,
    sakuraTint: '#DFCCD4',
    mapleTint: '#CA9F90',
    waterShallow: '#648994',
    waterDeep: '#345260',
    rippleSpeed: 0.4,
    sunGlintStrength: 0.18,
    lanternGlow: 0.38,
    windowGlow: 0.1,
    mountainScatter: '#DFD4D0',
    mountainHazeBoost: 0.18,
    particleActivity: 0.28,
    fireflyGlow: 0,
    birdActivity: 0.34,
    mistRibbonOpacity: 0.21,
  },
  // 40% — Morning clearing; delicate peach-cream sky meets pale sun disc
  {
    p: 0.4,
    skyZenith: '#788CA7',
    skyMid: '#C3BCBF',
    skyHorizon: '#E8D2BD',
    cloudColor: '#D3C5C9',
    cloudHighlight: '#F1DCBF',
    sunHaloColor: '#F5D6A9',
    sunOpacity: 0.46,
    sunElevation: 0.078,
    fogColor: '#D7CEC7',
    fogNear: 23,
    fogFar: 67,
    keyColor: '#F5E3C8',
    keyIntensity: 1.18,
    fillColor: '#DFD9D4',
    fillIntensity: 0.71,
    hemiSky: '#D1CBCB',
    hemiGround: '#5F6B50',
    hemiIntensity: 0.89,
    exposure: 1.025,
    environmentIntensity: 0.325,
    terrainTint: '#D4DEC9',
    grassTint: '#CCD8BF',
    foliageSaturation: 0.7,
    sakuraTint: '#E9C9D5',
    mapleTint: '#DCAC94',
    waterShallow: '#638F9B',
    waterDeep: '#2E5260',
    rippleSpeed: 0.56,
    sunGlintStrength: 0.34,
    lanternGlow: 0.44,
    windowGlow: 0.18,
    mountainScatter: '#EBD3BC',
    mountainHazeBoost: 0.145,
    particleActivity: 0.45,
    fireflyGlow: 0,
    birdActivity: 0.52,
    mistRibbonOpacity: 0.185,
  },
  // 55% — Warm late morning sun emerges cleanly with smooth exposure
  {
    p: 0.55,
    skyZenith: '#7F91AB',
    skyMid: '#D6BEBC',
    skyHorizon: '#F2D6B4',
    cloudColor: '#E1C8C7',
    cloudHighlight: '#F9E0BF',
    sunHaloColor: '#FAD49F',
    sunOpacity: 0.72,
    sunElevation: 0.102,
    fogColor: '#E3D2C6',
    fogNear: 25,
    fogFar: 72,
    keyColor: '#FFDFB2',
    keyIntensity: 1.36,
    fillColor: '#E9DCD3',
    fillIntensity: 0.72,
    hemiSky: '#DACECB',
    hemiGround: '#5C674B',
    hemiIntensity: 0.88,
    exposure: 1.035,
    environmentIntensity: 0.34,
    terrainTint: '#E3E9DA',
    grassTint: '#DCE6D0',
    foliageSaturation: 0.82,
    sakuraTint: '#F2CBD9',
    mapleTint: '#E8B69B',
    waterShallow: '#6394A0',
    waterDeep: '#2A5563',
    rippleSpeed: 0.72,
    sunGlintStrength: 0.54,
    lanternGlow: 0.54,
    windowGlow: 0.28,
    mountainScatter: '#F3D4B0',
    mountainHazeBoost: 0.11,
    particleActivity: 0.62,
    fireflyGlow: 0,
    birdActivity: 0.68,
    mistRibbonOpacity: 0.16,
  },
  // 70% — Luminous sunlit afternoon deepening into honey-peach light
  {
    p: 0.7,
    skyZenith: '#7D8EA9',
    skyMid: '#DEBCAC',
    skyHorizon: '#F6D6AC',
    cloudColor: '#E6C6BF',
    cloudHighlight: '#FFE3B9',
    sunHaloColor: '#FFD292',
    sunOpacity: 0.88,
    sunElevation: 0.122,
    fogColor: '#EAD0BA',
    fogNear: 27,
    fogFar: 76.5,
    keyColor: '#FFD59E',
    keyIntensity: 1.56,
    fillColor: '#EFD9C9',
    fillIntensity: 0.73,
    hemiSky: '#E2D2CD',
    hemiGround: '#5E6746',
    hemiIntensity: 0.89,
    exposure: 1.05,
    environmentIntensity: 0.355,
    terrainTint: '#F0F3E9',
    grassTint: '#EAF1E0',
    foliageSaturation: 0.91,
    sakuraTint: '#F9CFDE',
    mapleTint: '#F2C2A6',
    waterShallow: '#669EA8',
    waterDeep: '#285A67',
    rippleSpeed: 0.86,
    sunGlintStrength: 0.72,
    lanternGlow: 0.68,
    windowGlow: 0.48,
    mountainScatter: '#F7D0A4',
    mountainHazeBoost: 0.075,
    particleActivity: 0.78,
    fireflyGlow: 0.08,
    birdActivity: 0.82,
    mistRibbonOpacity: 0.135,
  },
  // 85% — Golden hour bloom; warm amber windows and lanterns awaken
  {
    p: 0.85,
    skyZenith: '#7686A6',
    skyMid: '#E4BAA9',
    skyHorizon: '#FAD3A2',
    cloudColor: '#ECC1B9',
    cloudHighlight: '#FFE6BC',
    sunHaloColor: '#FFCC86',
    sunOpacity: 0.96,
    sunElevation: 0.138,
    fogColor: '#EECDB3',
    fogNear: 28.5,
    fogFar: 81.5,
    keyColor: '#FFCE8F',
    keyIntensity: 1.74,
    fillColor: '#F3DAC8',
    fillIntensity: 0.75,
    hemiSky: '#E8D3CD',
    hemiGround: '#5F6A43',
    hemiIntensity: 0.91,
    exposure: 1.065,
    environmentIntensity: 0.375,
    terrainTint: '#F9FAF5',
    grassTint: '#F6F9F0',
    foliageSaturation: 0.97,
    sakuraTint: '#FED5E4',
    mapleTint: '#FCCCAE',
    waterShallow: '#6BA5B0',
    waterDeep: '#275D6B',
    rippleSpeed: 0.98,
    sunGlintStrength: 0.88,
    lanternGlow: 0.88,
    windowGlow: 0.84,
    mountainScatter: '#FBCB98',
    mountainHazeBoost: 0.045,
    particleActivity: 0.92,
    fireflyGlow: 0.48,
    birdActivity: 0.94,
    mistRibbonOpacity: 0.115,
  },
  // 95% — Deep golden sanctuary transitioning smoothly toward twilight dusk
  {
    p: 0.95,
    skyZenith: '#6E7FA2',
    skyMid: '#E6B7A9',
    skyHorizon: '#FBD19D',
    cloudColor: '#EDBEB8',
    cloudHighlight: '#FFE7BD',
    sunHaloColor: '#FFC980',
    sunOpacity: 0.99,
    sunElevation: 0.146,
    fogColor: '#F0CAB0',
    fogNear: 29.5,
    fogFar: 84.5,
    keyColor: '#FFCA87',
    keyIntensity: 1.84,
    fillColor: '#F5DBC7',
    fillIntensity: 0.76,
    hemiSky: '#EBD2CC',
    hemiGround: '#606B42',
    hemiIntensity: 0.92,
    exposure: 1.075,
    environmentIntensity: 0.385,
    terrainTint: '#FDFDFB',
    grassTint: '#FCFDFA',
    foliageSaturation: 0.99,
    sakuraTint: '#FFD7E6',
    mapleTint: '#FFD0B1',
    waterShallow: '#6DA9B3',
    waterDeep: '#265E6C',
    rippleSpeed: 1.03,
    sunGlintStrength: 0.94,
    lanternGlow: 0.97,
    windowGlow: 0.96,
    mountainScatter: '#FCCA95',
    mountainHazeBoost: 0.028,
    particleActivity: 0.98,
    fireflyGlow: 0.86,
    birdActivity: 0.98,
    mistRibbonOpacity: 0.105,
  },
  // 100% — Richest golden-dusk sanctuary: vivid pinks & emerald moss, lanterns & fireflies
  {
    p: 1,
    skyZenith: '#697A9E',
    skyMid: '#E5B4A8',
    skyHorizon: '#FCD09B',
    cloudColor: '#EDBDB7',
    cloudHighlight: '#FFE7BC',
    sunHaloColor: '#FFC87F',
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

/**
 * Pure, smooth 9-keyframe linear-RGB mood interpolation across Bloomtime's
 * continuous emotional arc (`0..1`). Safe for headless Node unit tests.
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
  const t = smootherstep((p - k0.p) / span);
  const lanternLevels = computeLanternLevels(p);
  const lanternLitCount = lanternLevels.filter((v) => v >= 0.08).length;

  return {
    progress: p,
    skyZenith: lerpHexLinear(k0.skyZenith, k1.skyZenith, t),
    skyMid: lerpHexLinear(k0.skyMid, k1.skyMid, t),
    skyHorizon: lerpHexLinear(k0.skyHorizon, k1.skyHorizon, t),
    cloudColor: lerpHexLinear(k0.cloudColor, k1.cloudColor, t),
    cloudHighlight: lerpHexLinear(k0.cloudHighlight, k1.cloudHighlight, t),
    sunCoreColor: '#FFF8E8',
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
}

/**
 * Peaceful cool moonlit night sanctuary mood for break mode.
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
    lanternLevels: [1, 1, 1, 1, 1],
    lanternLitCount: 5,
    mountainScatter: '#7E98C2',
    mountainHazeBoost: 0.16,
    particleActivity: 0.28,
    fireflyGlow: 1.25,
    birdActivity: 0.08,
    mistRibbonOpacity: 0.18,
  };
}
