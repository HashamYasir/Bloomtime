import type { QualityTier } from '../utils/detectSoftwareGl';

/**
 * Centralized registry of exact filenames currently inside `public/models/`.
 * 8 active runtime GLB assets are loaded into the Japanese garden.
 * `Pond.glb`, `Bridge.glb`, `Maple_Tree.glb`, `Sakura_Tree.glb`, `Stone_Pathway.glb`,
 * and `tori_gate.glb` remain untouched in `public/models/` but are retired from
 * runtime preloading in favor of the sculpted lake basin and custom handcrafted
 * procedural implementations (saving ~4.5 MB of download & parse work on startup).
 */
export const MODEL_PATHS = {
  sakuraTree: '/models/Sakura_Tree.glb',
  stoneLantern: '/models/Stone_Lantern.glb',
  flowers: '/models/Flowers.glb',
  bamboo: '/models/Bamboo.glb',
  butterfly: '/models/Butterfly.glb',
  flyingGull: '/models/Flying_Gull.glb',
  mapleTree: '/models/Maple_Tree.glb',
  pragoda: '/models/Pragoda.glb',
  rocks: '/models/Rocks.glb',
  stonePathway: '/models/Stone_Pathway.glb',
  toriGate: '/models/tori_gate.glb',
  grass: '/models/grass.glb',
  // Living Garden environment GLBs (lazy-loaded after core garden & timer boot)
  sleepingCat: '/models/sleeping_cat.glb',
  egret: '/models/egret.glb',
  heron: '/models/heron.glb',
  deer: '/models/deer.glb',
  sparrow: '/models/sparrow.glb',
  rabbit: '/models/rabbit.glb',
  angelStatue: '/models/angel_statue.glb',
} as const;

export const ACTIVE_MODEL_PATHS = [
  MODEL_PATHS.stoneLantern,
  MODEL_PATHS.flowers,
  MODEL_PATHS.bamboo,
  MODEL_PATHS.butterfly,
  MODEL_PATHS.flyingGull,
  MODEL_PATHS.pragoda,
  MODEL_PATHS.rocks,
  MODEL_PATHS.grass,
] as const;

/** Secondary living-garden GLBs loaded lazily before their growth appearance window. */
export const LIVING_MODEL_PATHS = [
  MODEL_PATHS.sleepingCat,
  MODEL_PATHS.egret,
  MODEL_PATHS.heron,
  MODEL_PATHS.deer,
  MODEL_PATHS.sparrow,
  MODEL_PATHS.rabbit,
  MODEL_PATHS.angelStatue,
] as const;

export const EXCLUDED_MODEL_PATHS = [
  '/models/Pond.glb',
  '/models/Bridge.glb',
  '/models/Maple_Tree.glb',
  '/models/Sakura_Tree.glb',
  '/models/Stone_Pathway.glb',
  '/models/tori_gate.glb',
] as const;

/** Exact Y-axis PCA alignment rotation (rad) correcting tori_gate.glb's 48.24° diagonal export. */
export const TORII_GATE_ALIGN_ROT_Y = 0.8419;

/** Exact internal mesh/node names verified inside `public/models/Flowers.glb`. */
export const FLOWER_CLUMP_NAMES = [
  'Flower_1_Clump',
  'Flower_2_Clump',
  'Flower_3_Clump',
  'Flower_4_Clump',
  'Flower_5_Clump',
] as const;

export const FLOWER_SINGLE_NAMES = ['Flower_1', 'Flower_2'] as const;

export const ALL_FLOWER_VARIATION_NAMES = [
  ...FLOWER_CLUMP_NAMES,
  ...FLOWER_SINGLE_NAMES,
] as const;

export type FlowerVariationName = (typeof ALL_FLOWER_VARIATION_NAMES)[number];

/** Target normalized world dimensions (in meters) matching the approved layout blueprint. */
export const MODEL_TARGET_HEIGHTS = {
  sakuraTree: 4.0,
  mapleTree: 3.9,
  stoneLantern: 0.92,
  pondWidth: 8.6,
  pondDepth: 3.35,
  pondHeight: 0.78,
  flowerClump: 0.36,
  flowerSingle: 0.28,
  bamboo: 3.4,
  bridgeSpan: 4.35,
  butterflySpan: 0.2,
  flyingGullSpan: 1.0,
  pragoda: 5.5,
  stonePathwayHeight: 0.07,
  toriGate: 2.38,
  grassHeight: 0.34,
  sleepingCatSpan: 0.48,
  egretHeight: 0.84,
  heronHeight: 0.9,
  deerHeight: 1.48,
  sparrowSpan: 0.22,
  rabbitHeight: 0.32,
  angelStatueHeight: 1.18,
} as const;

export interface NormalizationResult {
  scale: number;
  offset: [number, number, number];
}

/**
 * Pure bounding-box normalization helper:
 * Scales uniformly to `targetHeight` and shifts pivot to bottom-center (X=0, minY=0, Z=0).
 */
export function computeNormalizedScaleAndOffset(
  min: readonly [number, number, number],
  max: readonly [number, number, number],
  targetHeight: number,
): NormalizationResult {
  const height = Math.max(1e-6, max[1] - min[1]);
  const scale = targetHeight / height;
  const cx = (min[0] + max[0]) * 0.5;
  const cz = (min[2] + max[2]) * 0.5;
  return {
    scale,
    offset: [-cx * scale, -min[1] * scale, -cz * scale],
  };
}

/**
 * Non-uniform footprint normalization helper for grounding assets (such as `Pond.glb`)
 * into a specific elliptical basin footprint while keeping bottom-center aligned.
 */
export function computeFootprintTransform(
  min: readonly [number, number, number],
  max: readonly [number, number, number],
  targetWidth: number,
  targetHeight: number,
  targetDepth: number,
): { scale: [number, number, number]; offset: [number, number, number] } {
  const sx = targetWidth / Math.max(1e-6, max[0] - min[0]);
  const sy = targetHeight / Math.max(1e-6, max[1] - min[1]);
  const sz = targetDepth / Math.max(1e-6, max[2] - min[2]);
  const cx = (min[0] + max[0]) * 0.5;
  const cz = (min[2] + max[2]) * 0.5;
  return {
    scale: [sx, sy, sz],
    offset: [-cx * sx, -min[1] * sy, -cz * sz],
  };
}

/**
 * Deterministically assigns each garden plant to one of the 7 extracted variations
 * inside `Flowers.glb` (5 multi-stem clumps + 2 single-stem accents).
 * On `low` quality (e.g. mobile/iPhone), reduces frequency of the heavier 620-tri
 * `Flower_1_Clump` in favor of the lighter 136-tri clumps (`Flower_2_Clump`–`Flower_5_Clump`).
 */
export function selectFlowerVariation(
  plantId: number,
  quality: QualityTier,
  nearWater: boolean,
): FlowerVariationName {
  // Deterministic hash-like spread to avoid obvious periodic stripes across beds
  const h = Math.abs((plantId * 2654435761) >>> 0);
  const bucket = h % 100;

  // Sprinkle single-stem accents lightly near borders/water edges
  if (nearWater && bucket < 14) {
    return bucket < 7 ? 'Flower_1' : 'Flower_2';
  }
  if (!nearWater && bucket >= 90) {
    return bucket < 95 ? 'Flower_1' : 'Flower_2';
  }

  // Spread across all 5 clump variations
  if (quality === 'low') {
    // Lighter weighting for Flower_1_Clump (620 tris) vs 136-tri clumps
    const r = h % 17;
    if (r === 0) return 'Flower_1_Clump';
    return FLOWER_CLUMP_NAMES[1 + (r % 4)];
  }

  return FLOWER_CLUMP_NAMES[h % FLOWER_CLUMP_NAMES.length];
}

/**
 * Scales uniformly so the larger horizontal axis (X or Z) equals `targetSpan`.
 * When `centerY` is true, centers vertically around Y=0 (ideal for flying actors);
 * otherwise grounds bottom-center at Y=0.
 */
export function computeSpanScaleAndOffset(
  min: readonly [number, number, number],
  max: readonly [number, number, number],
  targetSpan: number,
  centerY = false,
): NormalizationResult {
  const spanX = Math.max(1e-6, max[0] - min[0]);
  const spanZ = Math.max(1e-6, max[2] - min[2]);
  const scale = targetSpan / Math.max(spanX, spanZ);
  const cx = (min[0] + max[0]) * 0.5;
  const cy = centerY ? (min[1] + max[1]) * 0.5 : min[1];
  const cz = (min[2] + max[2]) * 0.5;
  return {
    scale,
    offset: [-cx * scale, -cy * scale, -cz * scale],
  };
}

/**
 * Downsamples dense single-culm bamboo lists into spacious multi-stalk clump
 * anchors (minimum horizontal separation `minSpacing`) so multi-stalk
 * `Bamboo.glb` clusters frame the valley without creating an opaque wall.
 */
export function selectSpacedIndices<T extends { x: number; z: number }>(
  items: readonly T[],
  minSpacing: number,
  maxCount: number,
): T[] {
  const chosen: T[] = [];
  for (let i = 0; i < items.length && chosen.length < maxCount; i++) {
    const candidate = items[i];
    const tooClose = chosen.some(
      (c) => Math.hypot(c.x - candidate.x, c.z - candidate.z) < minSpacing,
    );
    if (!tooClose) chosen.push(candidate);
  }
  return chosen;
}

