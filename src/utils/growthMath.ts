import { clampProgress } from './timerMath';

/**
 * Maps linear session progress [0..1] into a smooth sub-range [0..1].
 */
export function rangeProgress(progress: number, start: number, end: number): number {
  if (end <= start) return progress >= end ? 1 : 0;
  return clampProgress((progress - start) / (end - start));
}

/**
 * Quintic C2 smoothstep (zero 1st and 2nd derivative at both endpoints).
 * Prevents sudden starts or stops during continuous 25+ minute transitions.
 */
export function smootherstep(t: number): number {
  const c = clampProgress(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

/**
 * Continuous normalized growth curve [0..1] over window [start, end].
 */
export function growth(progress: number, start: number, end: number): number {
  return smootherstep(rangeProgress(progress, start, end));
}

/** Deterministic hash in [0..1) from numeric seed */
export function hash01(seed: number): number {
  let x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  x = x - Math.floor(x);
  return x;
}

/**
 * Individual staggered growth for instanced flora, blossoms, stones, and props.
 * Each seed occupies a slightly shifted overlapping slice inside [start, end]
 * so elements emerge naturally in waves rather than scaling in lockstep.
 */
export function staggeredGrowth(
  progress: number,
  seed: number,
  start: number,
  end: number,
  individualSpanFraction = 0.48,
): number {
  const total = Math.max(1e-4, end - start);
  const frac = Math.min(0.95, Math.max(0.18, individualSpanFraction));
  const span = total * frac;
  const maxOffset = Math.max(0, total - span);
  const offset = hash01(seed) * maxOffset;
  return growth(progress, start + offset, start + offset + span);
}

/**
 * Spatial ripple growth spreading organically outward from origin (ox, oz).
 * Ideal for moss, meadow grass, fallen petals, and shoreline reeds expanding
 * away from the awakening spring and lake basin.
 */
export function spatialGrowth(
  progress: number,
  x: number,
  z: number,
  ox: number,
  oz: number,
  start: number,
  end: number,
  spread = 11.5,
  seedJitter = 0,
): number {
  const dist = Math.hypot(x - ox, z - oz);
  const normDist = Math.min(1, dist / Math.max(0.5, spread));
  const jitter = (hash01(seedJitter * 17.3 + x * 3.1 + z * 5.7) - 0.5) * 0.14;
  const total = Math.max(1e-4, end - start);
  const localSpan = total * 0.46;
  const maxOffset = Math.max(0, total - localSpan);
  const delayFactor = Math.min(1, Math.max(0, normDist * 0.86 + jitter + 0.07));
  const s = start + maxOffset * delayFactor;
  return growth(progress, s, s + localSpan);
}

export function easeOutCubic(t: number): number {
  const c = clampProgress(t);
  return 1 - Math.pow(1 - c, 3);
}

export function easeOutBackSoft(t: number): number {
  const c = clampProgress(t);
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  const c1 = 0.52;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

export function easeInOutSine(t: number): number {
  const c = clampProgress(t);
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  return -(Math.cos(Math.PI * c) - 1) / 2;
}

export interface GardenGrowthState {
  progress: number;
  /** Dawn illumination lift (0–32%) */
  dawnIllumination: number;
  /** Pioneer grass shoots along banks & stream channel (2–30%) */
  earlyShoots: number;
  /** Spatial moss & meadow lushness spreading outward (4–38% early, full lushness to 72%) */
  terrainLushness: number;
  /** Spring headwaters awakening in the deep channel (6–25%) */
  springEmergence: number;
  /** Rising water level flooding the carved basin (8–52%) */
  pondFill: number;
  /** Wet soil & shoreline rock darkening (10–58%) */
  shoreWetness: number;
  /** Grass density & height filling across open ground (12–78%) */
  grassGrowth: number;
  /** Ground plants, shrubs & ferns (15–65%) */
  shrubGrowth: number;
  /** First flower buds forming (18–48%) */
  flowerBuds: number;
  /** Tree branch micro-extension & swelling (20–58%) */
  branchGrowth: number;
  /** Black pine needle cluster fill (22–65%) */
  pineGrowth: number;
  /** Bamboo culms & leaf tufts (24–70%) */
  bambooGrowth: number;
  /** Tree foliage leaf-out across valley (25–68%) */
  treeLeaves: number;
  /** Full flower blooming (28–78%) */
  groundFlorets: number;
  /** Lily pads unfurling on water surface (32–65%) */
  lilyPadGrowth: number;
  /** Koi fish gently appearing & swimming beneath surface (35–80%) */
  koiActivity: number;
  /** Maple autumn/russet foliage richness (35–82%) */
  mapleGrowth: number;
  /** Sakura buds forming along bare twigs (38–68%) */
  sakuraBuds: number;
  /** Sakura blossoms opening organically (45–90%) */
  sakuraBlossoms: number;
  /** Unified tree bloom curve for general consumers (25–88%) */
  treeBloom: number;
  /** Sacred lotus flowers unfurling on pond (45–80%) */
  lotusGrowth: number;
  /** Butterfly arrival over blooming beds (48–85%) */
  butterflyActivity: number;
  /** Bee pollination activity (44–80%) */
  beeActivity: number;
  /** Dragonflies skimming the filled lake (36–74%) */
  dragonflyActivity: number;
  /** Soaring & perched garden birds (26–78%) */
  birdActivity: number;
  /** Taiko-bashi bridge gentle reveal/settle (50–78%) */
  bridgeSettle: number;
  /** Village tea shop & cottage reveal/settle (55–86%) */
  villageSettle: number;
  /** Pagoda hillside reveal/settle (58–88%) */
  pagodaSettle: number;
  /** Legacy combined structure settle (50–88%) */
  structureSettle: number;
  /** Falling sakura petals drifting on breeze (60–100%) */
  fallingPetals: number;
  /** Golden hour atmospheric bloom (65–95%) */
  goldenHour: number;
  /** Warm paper shoji windows lighting up (72–97%) */
  windowLight: number;
  /** Sequential amber garden lanterns glowing (78–100%) */
  villageLight: number;
  /** Subtle village activity (55–86%) */
  villagerActivity: number;
  /** Twilight fireflies near water & trees (82–100%) */
  fireflyActivity: number;
  /** Dusk sky warmth & serenity (88–100%) */
  duskProgress: number;
  /** Drifting atmospheric motes & petals (36–98%) */
  atmosphereActivity: number;
  /** Warm daylight-to-golden-dusk transition (0–100%) */
  sunWarmth: number;
  /** Deprecated stream hooks retained for API compatibility */
  streamFlow: number;
  tributaryFlow: number;
  waterfallFlow: number;
  /** Rain density & speed multiplier [1..0] easing gently as sun rises (24%->70%) */
  rainPresence: number;
  /** Calm human-readable world stage name */
  stageName: string;
}

/**
 * Shared weather-clearing curve for rainy sessions:
 * holds steady in overcast dawn (0-24%), lightens gradually through sunrise & mist (25-55%),
 * and fades out cleanly by 70% into the sunny after-rain garden.
 */
export function computeRainPresence(rawProgress: number): number {
  const p = clampProgress(rawProgress);
  return 1 - growth(p, 0.24, 0.70);
}

export function getStageName(progress: number): string {
  const p = clampProgress(progress);
  if (p < 0.04) return 'Dry basin in morning mist';
  if (p < 0.14) return 'First shoots & awakening spring';
  if (p < 0.34) return 'Spring gathering across the basin';
  if (p < 0.54) return 'Moss spreading & koi arriving';
  if (p < 0.74) return 'Blossoms opening in soft light';
  if (p < 0.88) return 'Bridge & village glowing warmly';
  if (p < 1) return 'Lanterns lighting toward the pagoda';
  return 'Sanctuary in dusk bloom';
}

/**
 * Choreographs continuous, deeply overlapping organic garden growth from
 * clamped normalized progress [0..1]. Strictly time-scale invariant:
 * 1-min, 25-min, and 180-min sessions match at equal progress fractions.
 */
export function computeGardenGrowth(rawProgress: number): GardenGrowthState {
  const p = clampProgress(rawProgress);

  const springEmergence = growth(p, 0.05, 0.24);
  const pondFill = growth(p, 0.06, 0.48);
  const shoreWetness = growth(p, 0.08, 0.56);
  const sakuraBuds = growth(p, 0.38, 0.68);
  const sakuraBlossoms = growth(p, 0.45, 0.90);
  const fallingPetals = growth(p, 0.60, 1.0);
  const bridgeSettle = growth(p, 0.50, 0.78);
  const villageSettle = growth(p, 0.55, 0.86);
  const pagodaSettle = growth(p, 0.58, 0.88);
  const treeLeaves = growth(p, 0.25, 0.68);

  return {
    progress: p,
    dawnIllumination: growth(p, 0.0, 0.32),
    earlyShoots: growth(p, 0.02, 0.30),
    terrainLushness: growth(p, 0.04, 0.38) * 0.55 + growth(p, 0.22, 0.72) * 0.45,
    springEmergence,
    pondFill,
    shoreWetness,
    grassGrowth: 0.1 + 0.9 * growth(p, 0.12, 0.78),
    shrubGrowth: 0.16 + 0.84 * growth(p, 0.15, 0.65),
    flowerBuds: growth(p, 0.18, 0.48),
    branchGrowth: growth(p, 0.20, 0.58),
    pineGrowth: growth(p, 0.22, 0.65),
    bambooGrowth: growth(p, 0.24, 0.70),
    treeLeaves,
    groundFlorets: growth(p, 0.28, 0.78),
    lilyPadGrowth: growth(p, 0.32, 0.65),
    koiActivity: growth(p, 0.35, 0.80),
    mapleGrowth: growth(p, 0.35, 0.82),
    sakuraBuds,
    sakuraBlossoms,
    treeBloom: treeLeaves * 0.35 + sakuraBlossoms * 0.65,
    lotusGrowth: growth(p, 0.45, 0.80),
    butterflyActivity: growth(p, 0.48, 0.85),
    beeActivity: growth(p, 0.44, 0.80),
    dragonflyActivity: growth(p, 0.36, 0.74),
    birdActivity: growth(p, 0.26, 0.78),
    bridgeSettle,
    villageSettle,
    pagodaSettle,
    structureSettle: (bridgeSettle + villageSettle + pagodaSettle) / 3,
    fallingPetals,
    goldenHour: growth(p, 0.65, 0.95),
    windowLight: growth(p, 0.72, 0.97),
    villageLight: growth(p, 0.78, 1.0),
    villagerActivity: villageSettle,
    fireflyActivity: growth(p, 0.82, 1.0),
    duskProgress: growth(p, 0.88, 1.0),
    atmosphereActivity: 0.14 + 0.86 * growth(p, 0.30, 0.96),
    sunWarmth: smootherstep(p),
    streamFlow: springEmergence,
    tributaryFlow: springEmergence,
    waterfallFlow: springEmergence,
    rainPresence: computeRainPresence(p),
    stageName: getStageName(p),
  };
}

/**
 * Computes an individual plant's smooth growth factor [0..1] from global progress
 * and its deterministic staggered window [start, end].
 */
export function computePlantProgress(
  globalProgress: number,
  start: number,
  end: number,
): {
  overall: number;
  stem: number;
  leaves: number;
  bloom: number;
} {
  const overall = rangeProgress(globalProgress, start, end);
  if (overall <= 0) {
    return { overall: 0, stem: 0, leaves: 0, bloom: 0 };
  }
  return {
    overall,
    stem: smootherstep(rangeProgress(overall, 0.0, 0.55)),
    leaves: smootherstep(rangeProgress(overall, 0.18, 0.72)),
    bloom: smootherstep(rangeProgress(overall, 0.42, 1.0)),
  };
}
