import { clampProgress } from './timerMath';

/**
 * Maps linear session progress [0..1] into a smooth sub-range [0..1].
 */
export function rangeProgress(progress: number, start: number, end: number): number {
  if (end <= start) return progress >= end ? 1 : 0;
  return clampProgress((progress - start) / (end - start));
}

export function easeOutCubic(t: number): number {
  const c = clampProgress(t);
  return 1 - Math.pow(1 - c, 3);
}

export function easeOutBackSoft(t: number): number {
  const c = clampProgress(t);
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  const c1 = 0.72;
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
  /** Moss & meadow lushness spreading outward (15–62%) */
  terrainLushness: number;
  /** Grass height rising from faded dawn blades to lush tufts (10–62%) */
  grassGrowth: number;
  /** Early pioneer shoots emerging along banks (0–18%) */
  earlyShoots: number;
  /** Groundcover florets & fallen petals (22–92%) */
  groundFlorets: number;
  /** Shrubs & ferns swelling softly (22–72%) */
  shrubGrowth: number;
  /** Sakura, maple, wisteria & bamboo canopy leaf-out & bloom (38–82%) */
  treeBloom: number;
  /** Deprecated stream hooks retained at 0–1 for compatibility */
  streamFlow: number;
  tributaryFlow: number;
  waterfallFlow: number;
  /** Spring begins at 15% and spreads water across the dry basin through 52% */
  pondFill: number;
  /** Wet shore ring darkening strictly trailing water spread (15–44%) */
  shoreWetness: number;
  /** Koi fish emerging and swimming beneath the water (38–68%) */
  koiActivity: number;
  /** Structures & bridge settle softly into their full presence (68–90%) */
  structureSettle: number;
  /** Lantern amber glow rising gently (72–100%, dawn retains 1 quiet guide lantern) */
  villageLight: number;
  /** Subtle village inhabitants strolling along route (58–86%) */
  villagerActivity: number;
  /** Butterfly arrival over blossoming beds (50–78%) */
  butterflyActivity: number;
  /** Bee pollination activity (48–76%) */
  beeActivity: number;
  /** Dragonflies skimming the filled lake (40–72%) */
  dragonflyActivity: number;
  /** Glowing twilight fireflies emerging near water & trees (78–100%) */
  fireflyActivity: number;
  /** Drifting sakura petals & sunlit pollen motes (48–98%) */
  atmosphereActivity: number;
  /** Soaring valley birds & perched garden birds (30–78%) */
  birdActivity: number;
  /** Warm daylight-to-golden-dusk sky transition (0–100%) */
  sunWarmth: number;
  /** Calm human-readable world stage name */
  stageName: string;
}

export function getStageName(progress: number): string {
  const p = clampProgress(progress);
  if (p < 0.02) return 'Dry basin in morning mist';
  if (p < 0.15) return 'Stepping stones emerging from mist';
  if (p < 0.35) return 'Spring gathering across the basin';
  if (p < 0.55) return 'Moss spreading & koi arriving';
  if (p < 0.75) return 'Blossoms opening in soft light';
  if (p < 0.9) return 'Bridge & village glowing warmly';
  if (p < 1) return 'Lanterns lighting toward the pagoda';
  return 'Sanctuary in dusk bloom';
}

/**
 * Choreographs Lake View's 6 overlapping growth windows strictly from clamped
 * session progress [0..1]:
 * - 0–15%: Dry textured lake bed with legible stones, pale mist, 1 guide lantern
 * - 15–35%: Spring starts, water spreads, wet darkened shore stones, ripples
 * - 35–55%: Moss spreads outward, grass rises, flowers, lily pads & koi emerge
 * - 55–75%: Leaf out, buds → blossoms, drifting petals, butterflies
 * - 75–90%: Buildings & bridge settle gently, glowing paper windows
 * - 90–100%: Lanterns light sequentially, fireflies, golden → dusk sky
 *
 * Strictly time-scale invariant: 1-min, 25-min, and 180-min sessions produce
 * identical states at identical normalized progress values.
 */
export function computeGardenGrowth(rawProgress: number): GardenGrowthState {
  const p = clampProgress(rawProgress);

  return {
    progress: p,
    terrainLushness: easeOutCubic(rangeProgress(p, 0.12, 0.62)),
    grassGrowth: 0.24 + 0.76 * easeOutCubic(rangeProgress(p, 0.12, 0.64)),
    earlyShoots: easeOutCubic(rangeProgress(p, 0.02, 0.2)),
    groundFlorets: easeOutBackSoft(rangeProgress(p, 0.24, 0.92)),
    shrubGrowth: 0.26 + 0.74 * easeOutBackSoft(rangeProgress(p, 0.2, 0.72)),
    treeBloom: 0.28 + 0.72 * easeOutCubic(rangeProgress(p, 0.36, 0.84)),
    streamFlow: easeInOutSine(rangeProgress(p, 0.15, 0.56)),
    tributaryFlow: easeInOutSine(rangeProgress(p, 0.18, 0.52)),
    waterfallFlow: easeOutCubic(rangeProgress(p, 0.15, 0.48)),
    pondFill: easeInOutSine(rangeProgress(p, 0.15, 0.54)),
    shoreWetness: easeOutCubic(rangeProgress(p, 0.15, 0.42)),
    koiActivity: easeInOutSine(rangeProgress(p, 0.36, 0.66)),
    structureSettle: easeOutCubic(rangeProgress(p, 0.68, 0.9)),
    villageLight: easeInOutSine(rangeProgress(p, 0.72, 1.0)),
    villagerActivity: easeInOutSine(rangeProgress(p, 0.56, 0.86)),
    butterflyActivity: easeInOutSine(rangeProgress(p, 0.5, 0.78)),
    beeActivity: easeInOutSine(rangeProgress(p, 0.48, 0.76)),
    dragonflyActivity: easeInOutSine(rangeProgress(p, 0.38, 0.72)),
    fireflyActivity: easeInOutSine(rangeProgress(p, 0.78, 1.0)),
    atmosphereActivity: 0.16 + 0.84 * easeInOutSine(rangeProgress(p, 0.38, 0.96)),
    birdActivity: easeInOutSine(rangeProgress(p, 0.28, 0.78)),
    sunWarmth: easeInOutSine(rangeProgress(p, 0.0, 1.0)),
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
    stem: easeOutCubic(rangeProgress(overall, 0.0, 0.55)),
    leaves: easeOutBackSoft(rangeProgress(overall, 0.18, 0.68)),
    bloom: easeOutBackSoft(rangeProgress(overall, 0.45, 1.0)),
  };
}
