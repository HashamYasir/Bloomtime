import type { MoodState } from './mood';
import type { WeatherMode } from '../utils/timerMath';

export type GardenSeason = 'spring' | 'summer' | 'autumn' | 'winter';

export const DEFAULT_SEASON: GardenSeason = 'spring';
export const SEASON_STORAGE_KEY = 'bloomtime.season.v1';

export interface SeasonOption {
  id: GardenSeason;
  label: string;
  shortLabel: string;
  description: string;
}

export const SEASON_OPTIONS: readonly SeasonOption[] = [
  {
    id: 'spring',
    label: 'Original Spring',
    shortLabel: 'Spring',
    description: 'The original Bloomtime cherry-blossom sanctuary.',
  },
  {
    id: 'summer',
    label: 'Summer',
    shortLabel: 'Summer',
    description: 'Lush emerald moss, clear water, and warm sunlit haze.',
  },
  {
    id: 'autumn',
    label: 'Autumn',
    shortLabel: 'Autumn',
    description: 'Varied crimson and amber maples with drifting leaves.',
  },
  {
    id: 'winter',
    label: 'Winter',
    shortLabel: 'Winter',
    description: 'Gentle snowfall, frosted branches, and warm glowing lanterns.',
  },
] as const;

export interface SeasonPalette {
  /** Terrain dry/dawn multiplier (linear-friendly RGB triplet) */
  terrainDryShift: readonly [number, number, number];
  /** Terrain lush/bloom multiplier (linear-friendly RGB triplet) */
  terrainLushShift: readonly [number, number, number];
  /** Hero & background sakura canopy palette */
  sakuraCanopy: readonly string[];
  /** Hero & background maple canopy palette */
  mapleCanopy: readonly string[];
  /** Fallen petals / leaves beneath hero trees */
  sakuraFallen: readonly string[];
  mapleFallen: readonly string[];
  /** Distant cedar tiered foliage palette [base, mid, tip] */
  cedarTiers: readonly [string, string, string];
  /** Drifting ecosystem particles (petals / leaves) */
  driftColors: readonly string[];
  driftVisible: boolean;
  /** Bamboo stalk/leaf tint */
  bambooTints: readonly [string, string, string];
  /** Shrub foliage tint multiplier */
  shrubTint: string;
  /** Fern tint multiplier */
  fernTint: string;
  /** Flowers GLB material multiplier */
  flowerTint: string;
  /** Wisteria trellis visibility & tint */
  wisteriaTint: string;
  wisteriaScale: number;
  /** Grass clump colors [A, B] */
  grassColors: readonly [string, string];
  /** Marginal pond reed [dry, lush] */
  reedColors: readonly [string, string];
  /** Roof base blend target for snow/frost accumulation in winter */
  roofSnowColor: string;
  /** Whether insects (butterflies, bees, dragonflies) stay active */
  insectsActive: boolean;
  /** Subtle multiplier for flower bloom scale */
  flowerScale: number;
  /** Canopy density/visibility override in winter for frosted bare silhouettes */
  canopySnowFrost: boolean;
}

export const SEASON_PALETTES: Record<GardenSeason, SeasonPalette> = {
  spring: {
    terrainDryShift: [1.06, 0.96, 0.88],
    terrainLushShift: [0.86, 1.06, 0.84],
    sakuraCanopy: ['#FFF1F5', '#FAD7E3', '#F3BECF', '#E99EB8', '#FCF4F7'],
    mapleCanopy: ['#E27252', '#C95443', '#AD3E3B', '#E88A60', '#963434'],
    sakuraFallen: ['#FFF1F5', '#FAD7E3', '#F3BECF', '#E99EB8', '#FCF4F7'],
    mapleFallen: ['#E27252', '#C95443', '#AD3E3B', '#E88A60', '#963434'],
    cedarTiers: ['#324B3B', '#44624F', '#567860'],
    driftColors: ['#FCE4EC'],
    driftVisible: true,
    bambooTints: ['#668454', '#536F44', '#769460'],
    shrubTint: '#FFFFFF',
    fernTint: '#FFFFFF',
    flowerTint: '#FFFFFF',
    wisteriaTint: '#FFFFFF',
    wisteriaScale: 1,
    grassColors: ['#8BA86B', '#5F804E'],
    reedColors: ['#9E9374', '#5A7A49'],
    roofSnowColor: '#FFFFFF',
    insectsActive: true,
    flowerScale: 1,
    canopySnowFrost: false,
  },
  summer: {
    terrainDryShift: [0.95, 0.99, 0.89],
    terrainLushShift: [0.76, 1.08, 0.78],
    sakuraCanopy: ['#6E9664', '#7FA670', '#5E8456', '#8DB37A', '#EBF0E2'],
    mapleCanopy: ['#4E7A48', '#5E8A52', '#3F6A3C', '#6E9A5C', '#4B7245'],
    sakuraFallen: ['#E8EFE0', '#CBD9BE', '#F4F5EA', '#B6C9A6'],
    mapleFallen: ['#6B8D58', '#587849', '#7D9E65', '#4E6B40'],
    cedarTiers: ['#284433', '#365842', '#476E53'],
    driftColors: ['#F2F5EC', '#DCE6D0', '#FAF8EE'],
    driftVisible: true,
    bambooTints: ['#547A46', '#426438', '#648A52'],
    shrubTint: '#D8ECD2',
    fernTint: '#DCECD4',
    flowerTint: '#F4FBF0',
    wisteriaTint: '#D8EBD0',
    wisteriaScale: 0.78,
    grassColors: ['#6E9C5C', '#476F40'],
    reedColors: ['#7E8E64', '#466E3F'],
    roofSnowColor: '#FFFFFF',
    insectsActive: true,
    flowerScale: 1.08,
    canopySnowFrost: false,
  },
  autumn: {
    terrainDryShift: [1.03, 0.95, 0.82],
    terrainLushShift: [1.05, 0.95, 0.70],
    sakuraCanopy: ['#C98A42', '#D9A052', '#B56E38', '#E0B262', '#9C5C34'],
    mapleCanopy: ['#9E2C2A', '#B83D2D', '#C95A2E', '#7D2224', '#D98632', '#A8422C'],
    sakuraFallen: ['#C98A42', '#B86E38', '#D9A458', '#9B5630'],
    mapleFallen: ['#9E2C2A', '#B83D2D', '#C9622E', '#D99438', '#7C2622'],
    cedarTiers: ['#344638', '#445846', '#566A54'],
    driftColors: ['#C95A2E', '#D98F34', '#A8322A', '#DFAC48'],
    driftVisible: true,
    bambooTints: ['#6B794A', '#56633D', '#7D8A56'],
    shrubTint: '#E3CAA6',
    fernTint: '#D5C298',
    flowerTint: '#EED6B8',
    wisteriaTint: '#CEAE86',
    wisteriaScale: 0.36,
    grassColors: ['#A9955A', '#7A6C42'],
    reedColors: ['#A9966E', '#8F7A48'],
    roofSnowColor: '#FFFFFF',
    insectsActive: false,
    flowerScale: 0.82,
    canopySnowFrost: false,
  },
  winter: {
    terrainDryShift: [0.96, 1.00, 1.05],
    terrainLushShift: [0.90, 0.96, 1.03],
    sakuraCanopy: ['#E8EFF6', '#D6E0EC', '#C8D4E2', '#EFF4F9'],
    mapleCanopy: ['#DEE7F0', '#CCD7E4', '#BEC9D8', '#E8EFF6'],
    sakuraFallen: ['#E8EFF6', '#D8E2ED', '#F0F4F8'],
    mapleFallen: ['#E8EFF6', '#D8E2ED', '#F0F4F8'],
    cedarTiers: ['#3A4C52', '#526870', '#8EA4B2'],
    driftColors: ['#EDF3F8'],
    driftVisible: false,
    bambooTints: ['#5D7268', '#4E625A', '#72867C'],
    shrubTint: '#C8D4DC',
    fernTint: '#BCC8D0',
    flowerTint: '#CDD6DE',
    wisteriaTint: '#C6D0DA',
    wisteriaScale: 0,
    grassColors: ['#9AA8A8', '#738284'],
    reedColors: ['#A4A6A2', '#90989C'],
    roofSnowColor: '#DCE6F0',
    insectsActive: false,
    flowerScale: 0.42,
    canopySnowFrost: true,
  },
};

export function isValidGardenSeason(val: unknown): val is GardenSeason {
  return val === 'spring' || val === 'summer' || val === 'autumn' || val === 'winter';
}

export function sanitizeGardenSeason(val: unknown): GardenSeason {
  return isValidGardenSeason(val) ? val : DEFAULT_SEASON;
}

export function getSeasonOption(season: GardenSeason): SeasonOption {
  return SEASON_OPTIONS.find((opt) => opt.id === season) ?? SEASON_OPTIONS[0];
}

export function formatSeasonLabel(season?: GardenSeason | null): string {
  return getSeasonOption(sanitizeGardenSeason(season)).label;
}

export function getSeasonPalette(season: GardenSeason): SeasonPalette {
  return SEASON_PALETTES[sanitizeGardenSeason(season)];
}

/**
 * Resolves effective weather for the garden while keeping user/preview semantics intact:
 * Winter gently snows during focus sessions (and calm winter breaks).
 * Original Spring, Summer, and Autumn preserve the active weather mode verbatim.
 */
export function getSeasonEffectiveWeather(
  season: GardenSeason,
  baseWeather: WeatherMode,
): WeatherMode {
  if (season === 'winter') return 'snow';
  return baseWeather;
}

/**
 * Gradual snow accumulation curve for Winter (0 for all other seasons).
 * Keeps dawn lightly dusted (0.18) and peacefully blanketed by completion (0.82)
 * without ever burying architecture, lanterns, or stepping stones.
 */
export function computeWinterSnowAmount(progress: number, season: GardenSeason): number {
  if (season !== 'winter') return 0;
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const smooth = p * p * (3 - 2 * p);
  return 0.18 + smooth * 0.64;
}

export function readSeasonPref(skipPersistence = false): GardenSeason {
  if (skipPersistence || typeof window === 'undefined') return DEFAULT_SEASON;
  try {
    const raw = window.localStorage.getItem(SEASON_STORAGE_KEY);
    return sanitizeGardenSeason(raw);
  } catch {
    return DEFAULT_SEASON;
  }
}

export function writeSeasonPref(season: GardenSeason, skipPersistence = false): void {
  if (skipPersistence || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SEASON_STORAGE_KEY, sanitizeGardenSeason(season));
  } catch {
    // ignore quota or privacy mode errors
  }
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const v = clamp01(c);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

function hexToLinear(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return [0.5, 0.5, 0.5];
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ];
}

function linearToHex(r: number, g: number, b: number): string {
  const ir = Math.round(linearToSrgb(r) * 255);
  const ig = Math.round(linearToSrgb(g) * 255);
  const ib = Math.round(linearToSrgb(b) * 255);
  return `#${((1 << 24) + (ir << 16) + (ig << 8) + ib).toString(16).slice(1)}`;
}

function mixHexLinear(a: string, b: string, t: number): string {
  const k = clamp01(t);
  const ca = hexToLinear(a);
  const cb = hexToLinear(b);
  return linearToHex(
    ca[0] + (cb[0] - ca[0]) * k,
    ca[1] + (cb[1] - ca[1]) * k,
    ca[2] + (cb[2] - ca[2]) * k,
  );
}

function mulHexLinear(hex: string, mr: number, mg: number, mb: number): string {
  const c = hexToLinear(hex);
  return linearToHex(c[0] * mr, c[1] * mg, c[2] * mb);
}

/**
 * Applies a subtle, linear-RGB seasonal atmosphere transform to a base MoodState.
 *
 * CRITICAL: For `season === 'spring'` (Original Spring), returns `base` unchanged
 * so the original Bloomtime garden stays 100% identical down to every hex value.
 */
export function applySeasonToMood(base: MoodState, season: GardenSeason): MoodState {
  if (season === 'spring') return base;

  const p = clamp01(base.progress);

  if (season === 'summer') {
    // Richer cool-emerald summer mood: soft misty rain -> crisp sunny sage-blue sky -> warm summer sunset
    return {
      ...base,
      skyZenith: mixHexLinear(base.skyZenith, '#4A6E8C', 0.34 + p * 0.22),
      skyMid: mixHexLinear(base.skyMid, '#7D9FB4', 0.28 + p * 0.16),
      skyHorizon: mixHexLinear(base.skyHorizon, '#E2C9A8', 0.22 + p * 0.20),
      cloudColor: mixHexLinear(base.cloudColor, '#8FA2AE', 0.24),
      cloudHighlight: mixHexLinear(base.cloudHighlight, '#FFF0D6', 0.32),
      sunHaloColor: mixHexLinear(base.sunHaloColor, '#FFE0A6', 0.38),
      fogColor: mixHexLinear(base.fogColor, '#9BB0B4', 0.26 - p * 0.08),
      keyColor: mixHexLinear(base.keyColor, '#FFF0CA', 0.25 + p * 0.2),
      keyIntensity: base.keyIntensity * (1.03 + p * 0.05),
      hemiSky: mixHexLinear(base.hemiSky, '#A8C8D4', 0.28),
      hemiGround: mixHexLinear(base.hemiGround, '#5A7348', 0.35),
      terrainTint: mulHexLinear(base.terrainTint, 0.90, 1.06, 0.90),
      grassTint: mulHexLinear(base.grassTint, 0.86, 1.08, 0.88),
      sakuraTint: mixHexLinear(base.sakuraTint, '#DFECE0', 0.52),
      mapleTint: mixHexLinear(base.mapleTint, '#D6E8CE', 0.58),
      waterShallow: mixHexLinear(base.waterShallow, '#3C8A98', 0.42),
      waterDeep: mixHexLinear(base.waterDeep, '#144B5C', 0.36),
      mountainScatter: mixHexLinear(base.mountainScatter, '#9FB8BC', 0.28),
      sunGlintStrength: Math.min(1, base.sunGlintStrength * 1.08),
      birdActivity: Math.min(1, base.birdActivity * 1.06),
      mistRibbonOpacity: base.mistRibbonOpacity * 0.88,
    };
  }

  if (season === 'autumn') {
    // Crisp misty autumn dawn -> warm golden-amber sunlight with rich glowing lanterns
    return {
      ...base,
      skyZenith: mixHexLinear(base.skyZenith, '#4A5268', 0.28),
      skyMid: mixHexLinear(base.skyMid, '#9D8582', 0.28 + p * 0.14),
      skyHorizon: mixHexLinear(base.skyHorizon, '#E6A876', 0.34 + p * 0.24),
      cloudColor: mixHexLinear(base.cloudColor, '#8E7D7A', 0.22),
      cloudHighlight: mixHexLinear(base.cloudHighlight, '#F5C48E', 0.34),
      sunHaloColor: mixHexLinear(base.sunHaloColor, '#F7BE7C', 0.45),
      fogColor: mixHexLinear(base.fogColor, '#AE9A8E', 0.28 - p * 0.06),
      keyColor: mixHexLinear(base.keyColor, '#FFD190', 0.32 + p * 0.22),
      fillColor: mixHexLinear(base.fillColor, '#8C9AB0', 0.18),
      hemiSky: mixHexLinear(base.hemiSky, '#B8B0BC', 0.2),
      hemiGround: mixHexLinear(base.hemiGround, '#8A6A46', 0.38),
      terrainTint: mulHexLinear(base.terrainTint, 1.04, 0.96, 0.84),
      grassTint: mulHexLinear(base.grassTint, 1.08, 0.94, 0.78),
      sakuraTint: mixHexLinear(base.sakuraTint, '#EFCFA0', 0.56),
      mapleTint: mixHexLinear(base.mapleTint, '#F2C096', 0.58),
      waterShallow: mixHexLinear(base.waterShallow, '#496774', 0.32),
      waterDeep: mixHexLinear(base.waterDeep, '#1F313E', 0.25),
      mountainScatter: mixHexLinear(base.mountainScatter, '#D29A7C', 0.36),
      lanternGlow: Math.min(1.18, base.lanternGlow * (1.12 + p * 0.06)),
      windowGlow: Math.min(1.12, base.windowGlow * 1.12),
      mistRibbonOpacity: base.mistRibbonOpacity * 1.08,
    };
  }

  // Winter: calm cool blue-grey atmosphere -> peaceful soft rose-lavender winter sunset & warm lanterns
  return {
    ...base,
    skyZenith: mixHexLinear(base.skyZenith, '#3E506B', 0.46 + (1 - p) * 0.18),
    skyMid: mixHexLinear(base.skyMid, '#7D92AE', 0.44 - p * 0.10),
    skyHorizon: mixHexLinear(base.skyHorizon, p < 0.5 ? '#B8C6D6' : '#E2BEB4', 0.52),
    cloudColor: mixHexLinear(base.cloudColor, '#8A9AB0', 0.42),
    cloudHighlight: mixHexLinear(base.cloudHighlight, p < 0.5 ? '#DCE6F0' : '#F4D4C6', 0.48),
    sunHaloColor: mixHexLinear(base.sunHaloColor, p < 0.5 ? '#D4E0EE' : '#F2C6B0', 0.48),
    sunCoreColor: '#FFF5E8',
    fogColor: mixHexLinear(base.fogColor, p < 0.5 ? '#9FAEC0' : '#B9B4C2', 0.48),
    fogNear: base.fogNear * 0.94,
    fogFar: base.fogFar * 0.94,
    keyColor: mixHexLinear(base.keyColor, p < 0.5 ? '#D6E4F4' : '#F8D4B8', 0.48),
    keyIntensity: base.keyIntensity * 0.94,
    fillColor: mixHexLinear(base.fillColor, '#9DB4D0', 0.36),
    hemiSky: mixHexLinear(base.hemiSky, '#B8CBE0', 0.42),
    hemiGround: mixHexLinear(base.hemiGround, '#8E99A6', 0.55),
    exposure: base.exposure * 1.01,
    terrainTint: mixHexLinear(mulHexLinear(base.terrainTint, 0.96, 0.99, 1.04), '#DFE6EE', 0.22 + p * 0.14),
    grassTint: mixHexLinear(base.grassTint, '#C8D4DE', 0.48 + p * 0.18),
    sakuraTint: mixHexLinear(base.sakuraTint, '#EBF2F8', 0.72),
    mapleTint: mixHexLinear(base.mapleTint, '#E6EEF5', 0.74),
    waterShallow: mixHexLinear(base.waterShallow, '#4D6C80', 0.48),
    waterDeep: mixHexLinear(base.waterDeep, '#1B2D40', 0.42),
    mountainScatter: mixHexLinear(base.mountainScatter, p < 0.5 ? '#A6B6CA' : '#D4B4BA', 0.52),
    lanternGlow: Math.min(1.26, base.lanternGlow * 1.24),
    windowGlow: Math.min(1.18, base.windowGlow * 1.18),
    lanternLevels: [
      Math.max(base.lanternLevels[0], 0.56),
      Math.max(base.lanternLevels[1], p * 0.9 + 0.12),
      Math.max(base.lanternLevels[2], Math.max(0, p * 1.15 - 0.1)),
      Math.max(base.lanternLevels[3], Math.max(0, p * 1.25 - 0.25)),
      Math.max(base.lanternLevels[4], Math.max(0, p * 1.35 - 0.35)),
    ],
    lanternLitCount: Math.max(base.lanternLitCount, p > 0.35 ? 3 : 2),
    particleActivity: base.particleActivity * 0.25,
    fireflyGlow: 0,
    birdActivity: base.birdActivity * 0.45,
    mistRibbonOpacity: base.mistRibbonOpacity * 1.12,
  };
}
