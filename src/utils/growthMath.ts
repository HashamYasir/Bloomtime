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
  /** Terrain shift from quiet dry ground (0) to lush emerald moss & meadow (1) */
  terrainLushness: number;
  /** Immediate grass lushness: inviting at 0% (0.28), rises swiftly in first seconds */
  grassGrowth: number;
  /** Early pioneer shoots emerging across valley beds 0–16% */
  earlyShoots: number;
  /** Groundcover moss florets, fallen petals & tiny blooms 8–94% */
  groundFlorets: number;
  /** Framing shrubs & ferns swelling smoothly 4–75% */
  shrubGrowth: number;
  /** Sakura, maple, wisteria & bamboo canopy bloom 0–85% */
  treeBloom: number;
  /** Magical emerging water source & stream flow progression 3–58% */
  streamFlow: number;
  /** Secondary left trickle emerging & joining main stream 16–52% */
  tributaryFlow: number;
  /** Waterfall cascade pouring from cliff into mountain spring 6–44% */
  waterfallFlow: number;
  /** Central Koi Pond water depth, ripples & reflections 18–72% */
  pondFill: number;
  /** Koi fish emerging and swimming inside pond 28–60% */
  koiActivity: number;
  /** Village lantern glow & warm shoji window illumination 15–88% */
  villageLight: number;
  /** Subtle village inhabitants strolling along street/bridge 22–65% */
  villagerActivity: number;
  /** Butterfly arrival & activity 6–30% */
  butterflyActivity: number;
  /** Bee arrival & pollination activity 26–52% */
  beeActivity: number;
  /** Dragonflies gliding over stream & pond 22–56% */
  dragonflyActivity: number;
  /** Glowing twilight fireflies emerging near water & bamboo 42–92% */
  fireflyActivity: number;
  /** Floating pollen motes / drifting sakura petals / maple leaves 10–95% */
  atmosphereActivity: number;
  /** Soaring valley birds & perched garden birds 12–60% */
  birdActivity: number;
  /** Warm daylight-to-golden-dusk transition 0–100% */
  sunWarmth: number;
  /** Calm human-readable world stage name */
  stageName: string;
}

export function getStageName(progress: number): string {
  const p = clampProgress(progress);
  if (p < 0.02) return 'Quiet valley waiting';
  if (p < 0.1) return 'First shoots & springs emerging';
  if (p < 0.24) return 'Streams winding through moss';
  if (p < 0.42) return 'Trees blossoming & pond filling';
  if (p < 0.62) return 'Koi, dragonflies & town awakening';
  if (p < 0.82) return 'Lanterns glowing & fireflies rising';
  if (p < 1) return 'Sanctuary in full bloom';
  return 'Valley flourishing';
}

/**
 * Computes coordinated world-scale growth across terrain, waterways, flora,
 * wildlife, and the Japanese village. Visible awakening starts within seconds!
 */
export function computeGardenGrowth(rawProgress: number): GardenGrowthState {
  const p = clampProgress(rawProgress);

  return {
    progress: p,
    terrainLushness: easeOutCubic(rangeProgress(p, 0.0, 0.65)),
    grassGrowth: 0.28 + 0.72 * easeOutCubic(rangeProgress(p, 0.0, 0.72)),
    earlyShoots: easeOutCubic(rangeProgress(p, 0.0, 0.16)),
    groundFlorets: easeOutBackSoft(rangeProgress(p, 0.07, 0.92)),
    shrubGrowth: 0.26 + 0.74 * easeOutBackSoft(rangeProgress(p, 0.04, 0.72)),
    treeBloom: 0.34 + 0.66 * easeOutCubic(rangeProgress(p, 0.02, 0.85)),
    streamFlow: easeInOutSine(rangeProgress(p, 0.03, 0.56)),
    tributaryFlow: easeInOutSine(rangeProgress(p, 0.16, 0.52)),
    waterfallFlow: easeOutCubic(rangeProgress(p, 0.06, 0.42)),
    pondFill: easeInOutSine(rangeProgress(p, 0.18, 0.7)),
    koiActivity: easeInOutSine(rangeProgress(p, 0.28, 0.58)),
    villageLight: easeInOutSine(rangeProgress(p, 0.14, 0.88)),
    villagerActivity: easeInOutSine(rangeProgress(p, 0.22, 0.62)),
    butterflyActivity: easeInOutSine(rangeProgress(p, 0.06, 0.3)),
    beeActivity: easeInOutSine(rangeProgress(p, 0.26, 0.52)),
    dragonflyActivity: easeInOutSine(rangeProgress(p, 0.22, 0.54)),
    fireflyActivity: easeInOutSine(rangeProgress(p, 0.42, 0.9)),
    atmosphereActivity: 0.2 + 0.8 * easeInOutSine(rangeProgress(p, 0.08, 0.92)),
    birdActivity: easeInOutSine(rangeProgress(p, 0.12, 0.58)),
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
