import { QualityTier } from '../utils/detectSoftwareGl';
import { FlowerPaletteEntry, JAPANESE_THEME } from '../utils/japaneseTheme';
import {
  BAMBOO_CLUMP_SPECS,
  BRIDGE_ANCHOR,
  HERO_TREE_ANCHORS,
  LANTERN_SPOTS,
  PAGODA_ANCHOR,
  POND_CENTER,
  POND_RX,
  POND_RZ,
  STEPPING_STONES,
  TORII_ANCHOR,
  VILLAGE_HOUSES,
  WISTERIA_ANCHOR,
  isPointInsidePond,
} from './layout.ts';

export {
  BRIDGE_ANCHOR,
  LANTERN_SPOTS,
  PAGODA_ANCHOR,
  POND_CENTER,
  POND_RX,
  POND_RZ,
  STEPPING_STONES,
  TORII_ANCHOR,
  VILLAGE_HOUSES,
  WISTERIA_ANCHOR,
};

/** Deterministic Mulberry32 PRNG */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PlantingBed {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot: number;
}

/** Deprecated stream/waterfall anchors retained empty so legacy imports stay safe */
export const WATERFALL_POS: [number, number] = [POND_CENTER[0], POND_CENTER[1]];
export const MAIN_STREAM_POINTS: [number, number][] = [];
export const TRIBUTARY_STREAM_POINTS: [number, number][] = [];

/** Two deliberate, asymmetric flower beds framing the wide lake banks */
export const PLANTING_BEDS: PlantingBed[] = [
  { x: -4.8, z: 2.35, rx: 1.45, rz: 0.85, rot: 0.18 },
  { x: 5.4, z: 1.95, rx: 1.35, rz: 0.82, rot: -0.22 },
];

export function streamDistance(_x: number, _z: number): number {
  return 999;
}

function smoothBump(x: number, z: number, cx: number, cz: number, rx: number, rz: number, height: number): number {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= 1) return 0;
  const t = 1 - d2;
  return t * t * (3 - 2 * t) * height;
}

/**
 * Shared irregular shoreline warp matching terrain carving, dry clay bed,
 * water flooding shader, and marginal reed/rock placement.
 */
export function pondShoreWarp(angle: number): number {
  return (
    1 +
    Math.sin(angle * 3 + 0.6) * 0.085 +
    Math.cos(angle * 5 - 1.1) * 0.048 +
    Math.sin(angle * 2 - 0.8) * 0.042
  );
}

/** Normalized asymmetrical elliptical distance to the lake center (1.0 ≈ shoreline rim). */
export function basinNormalizedDist(x: number, z: number): number {
  const pdx = (x - POND_CENTER[0]) / POND_RX;
  const pdz = (z - POND_CENTER[1]) / POND_RZ;
  const angle = Math.atan2(pdz, pdx);
  return Math.hypot(pdx, pdz) / pondShoreWarp(angle);
}

/** Winding channel center Z coordinate across the dry lake basin. */
export function streamChannelCenterZ(x: number): number {
  const nx = (x - POND_CENTER[0]) / POND_RX;
  return POND_CENTER[1] + Math.sin(nx * 2.45 + 0.35) * 0.42 + Math.cos(nx * 1.35 - 0.6) * 0.16;
}

/**
 * Returns [0..1] indicating proximity to the deeper pale meandering stream
 * channel carved through the dry clay/gravel lake floor (strongest inside the basin).
 */
export function streamChannelFactor(x: number, z: number): number {
  const nx = (x - POND_CENTER[0]) / POND_RX;
  if (Math.abs(nx) > 0.98) return 0;
  const cz = streamChannelCenterZ(x);
  const halfWidth = 0.38 + Math.max(0, Math.sin(nx * 1.9 + 0.4)) * 0.24;
  const d = Math.abs(z - cz) / halfWidth;
  if (d >= 1) return 0;
  const channelEnv = 1 - Math.min(1, Math.pow(Math.abs(nx) / 0.95, 2.2));
  const t = 1 - d;
  return t * t * (3 - 2 * t) * channelEnv;
}

/**
 * Sculpted basin carve depth (<= 0 meters). Combines a shallow terraced bowl
 * with an asymmetrical deeper pool east-of-center and a winding pale stream channel.
 */
export function basinBedDepth(x: number, z: number): number {
  const pondDist = basinNormalizedDist(x, z);
  if (pondDist >= 1.24) return 0;

  const rimT = Math.max(0, 1 - pondDist / 1.24);
  const bowl = -0.52 * Math.pow(rimT, 1.15);

  // Subtle shelf/terrace undulation so shoreline fills irregularly
  const microShelf =
    (Math.sin(x * 1.15 + z * 0.85) * 0.028 + Math.cos(x * 0.72 - z * 1.45) * 0.022) * rimT;

  // Winding stream channel carved deeper through the bed (fills FIRST!)
  const channel = -0.22 * streamChannelFactor(x, z);

  // Slightly deeper spring headwater pocket left of bridge & wide koi pool right of bridge
  const springPocket = -smoothBump(x, z, POND_CENTER[0] - 1.75, POND_CENTER[1] - 0.14, 2.25, 1.1, 0.16);
  const eastPool = -smoothBump(x, z, POND_CENTER[0] + 1.85, POND_CENTER[1] + 0.12, 2.35, 1.12, 0.18);

  return bowl + microShelf + channel + springPocket + eastPool;
}

/**
 * Continuous sculpted Japanese hill-garden (tsukiyama) heightfield for Lake View.
 * Gentle foreground approach sloping smoothly into the wide central lake basin,
 * subtle right hillside terrace beneath the Pagoda, left village slope beneath
 * the Tea Shop & Cottage, and an undulating misty valley saddle behind center.
 */
export function groundHeightAt(x: number, z: number): number {
  const gentleRoll =
    Math.sin(x * 0.21 + 0.35) * Math.cos(z * 0.19 - 0.25) * 0.13 +
    Math.cos(x * 0.12 - z * 0.14 + 0.8) * 0.1 +
    Math.sin(x * 0.44 - z * 0.36 + 1.1) * 0.04;

  // Keep the wide central lake basin flat & calm beneath the carved bed so water spans both sides cleanly
  const centerCalm = smoothBump(x, z, POND_CENTER[0], POND_CENTER[1], 5.6, 2.8, 1);
  let h = gentleRoll * (1 - centerCalm * 0.96);

  // Intentional tsukiyama raised ground beneath Lake View architectural & tree landmarks
  // Attenuated smoothly inside the lake basin so slopes never poke through the right pool
  const outsidePond = THREE_CLAMP((basinNormalizedDist(x, z) - 0.92) / 0.45, 0, 1);
  h += smoothBump(x, z, PAGODA_ANCHOR.x, PAGODA_ANCHOR.z, 5.8, 5.2, 0.82) * outsidePond;
  h += smoothBump(x, z, VILLAGE_HOUSES[0].x, VILLAGE_HOUSES[0].z, 3.8, 3.4, 0.36) * outsidePond;
  h += smoothBump(x, z, VILLAGE_HOUSES[1].x, VILLAGE_HOUSES[1].z, 4.6, 4.0, 0.56) * outsidePond;
  h += smoothBump(x, z, HERO_TREE_ANCHORS[0].x, HERO_TREE_ANCHORS[0].z, 3.0, 2.8, 0.22) * outsidePond;
  h += smoothBump(x, z, HERO_TREE_ANCHORS[1].x, HERO_TREE_ANCHORS[1].z, 3.4, 3.2, 0.36) * outsidePond;
  h += smoothBump(x, z, HERO_TREE_ANCHORS[2].x, HERO_TREE_ANCHORS[2].z, 3.2, 2.8, 0.24) * outsidePond;
  h += smoothBump(x, z, WISTERIA_ANCHOR.x, WISTERIA_ANCHOR.z, 2.4, 2.1, 0.16) * outsidePond;

  // Undulating background hillside with valley saddle behind center/torii
  if (z < -5.2) {
    const tRise = Math.min(1, (-z - 5.2) / 3.8);
    const sRise = tRise * tRise * (3 - 2 * tRise);
    const valleySaddle = 0.54 + 0.46 * Math.min(1, Math.abs(x - 1.2) / 14.0);
    const ridgeWave =
      Math.sin(x * 0.13 + 0.65) * 0.45 +
      Math.cos(x * 0.24 - 0.9) * 0.22 +
      Math.sin(x * 0.08 - 0.3) * 0.35;
    h += sRise * (0.48 * valleySaddle + Math.max(-0.22, ridgeWave * 0.3));

    if (z < -9.2) {
      const deep = Math.min(1, (-z - 9.2) / 13.0);
      const deepCurve = Math.pow(deep, 1.18);
      h += deepCurve * (1.85 * valleySaddle + ridgeWave * 0.5);
      if (z < -24) {
        const drop = Math.min(1, (-z - 24) / 14);
        h -= drop * drop * 2.2;
      }
    }
  }

  // Enveloping side valley shoulders so camera pullbacks never expose flat edges
  const distX = Math.max(0, Math.abs(x) - 8.8);
  if (distX > 0) {
    const sideCurve = Math.min(1, distX / 12.0);
    const sideWave = 0.86 + Math.sin(z * 0.18 + (x > 0 ? 1.2 : -0.7)) * 0.22;
    h += Math.pow(sideCurve, 1.32) * 2.65 * sideWave;
  }

  // Organic wide lake basin carve (single shared sculpted depression & winding channel)
  const pondDist = basinNormalizedDist(x, z);
  const pondDip = basinBedDepth(x, z);

  let bankLip = 0;
  if (pondDist >= 0.96 && pondDist <= 1.68) {
    const bankT = Math.sin(((pondDist - 0.96) / 0.72) * Math.PI);
    const pdz = (z - POND_CENTER[1]) / POND_RZ;
    const northWeight = THREE_CLAMP(-pdz * 0.55 + 0.45, 0, 1);
    bankLip = bankT * 0.1 * northWeight;
  }

  return h + pondDip + bankLip;
}

/** Direct alias exposing exact world Y bed elevation of the lake basin. */
export function basinBedElevation(x: number, z: number): number {
  return groundHeightAt(x, z);
}

/** Reference lowest point inside the carved spring channel and full water surface Y. */
export const POND_MIN_BED_Y = -0.78;
export const POND_MAX_SURFACE_Y = -0.08;

/** Maps physical fill [0..1] to absolute world Y water plane elevation. */
export function computeWaterSurfaceY(fill: number): number {
  const f = THREE_CLAMP(fill, 0, 1);
  if (f <= 0) return POND_MIN_BED_Y - 0.08;
  // Rise gently from deepest channel pockets up to wide reflective shoreline
  const eased = Math.pow(f, 0.72);
  return POND_MIN_BED_Y - 0.02 + eased * (POND_MAX_SURFACE_Y - (POND_MIN_BED_Y - 0.02));
}

function THREE_CLAMP(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function isInsidePond(x: number, z: number, pad = 0.15): boolean {
  return isPointInsidePond(x, z, pad);
}

export function isInsideWater(x: number, z: number, pad = 0.18): boolean {
  return isInsidePond(x, z, pad);
}

export function isOnPath(x: number, z: number, pad = 0.44): boolean {
  for (const s of STEPPING_STONES) {
    if (Math.hypot(x - s.x, z - s.z) < Math.max(s.rx, s.rz) + pad * 0.4) return true;
  }
  return false;
}

export interface PlantPlacement {
  id: number;
  x: number;
  y: number;
  z: number;
  height: number;
  scale: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  kind: FlowerPaletteEntry['kind'];
  petalColor: string;
  centerColor: string;
  emergeStart: number;
  emergeEnd: number;
  phase: number;
  isEarlyShoot: boolean;
}

export interface ShrubPlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  colorIndex: number;
  hasBlossoms: boolean;
  blossomColor: string;
  emergeStart: number;
  emergeEnd: number;
}

export interface FernPlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  delay: number;
}

export interface GrassInstanceV2 {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scaleXZ: number;
  scaleY: number;
  tiltX: number;
  colorHex: string;
  phase: number;
  delay: number;
}

export interface FloretInstanceV2 {
  x: number;
  y: number;
  z: number;
  scale: number;
  colorHex: string;
  delay: number;
  phase: number;
}

export interface RockPlacement {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  colorHex: string;
}

export interface TreePlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  species: 'sakura' | 'maple' | 'pine';
  colors: string[];
}

export interface BambooCulm {
  x: number;
  y: number;
  z: number;
  height: number;
  radius: number;
  leanX: number;
  leanZ: number;
  delay: number;
  phase: number;
}

export interface BackgroundHillTree {
  x: number;
  y: number;
  z: number;
  scale: number;
  colorHex: string;
  kind: 'cedar' | 'pine' | 'sakura' | 'maple';
}

export interface GardenLayoutV2 {
  plants: PlantPlacement[];
  shrubs: ShrubPlacement[];
  ferns: FernPlacement[];
  grass: GrassInstanceV2[];
  florets: FloretInstanceV2[];
  rocks: RockPlacement[];
  trees: TreePlacement[];
  bamboo: BambooCulm[];
  bgTrees: BackgroundHillTree[];
  lilyPads: { x: number; z: number; scale: number; rotY: number; hasBloom: boolean }[];
}

export function buildGardenLayoutV2(
  seed: number,
  quality: QualityTier = 'medium',
): GardenLayoutV2 {
  const theme = JAPANESE_THEME;
  const rng = createSeededRng(seed + 7919);

  // Restrained, curated densities preserving >= 35-40% open manicured ground
  const targetPlantCount = quality === 'low' ? 28 : quality === 'medium' ? 36 : 42;
  const grassCount = quality === 'low' ? 260 : quality === 'medium' ? 420 : 560;
  const floretCount = quality === 'low' ? 50 : quality === 'medium' ? 85 : 115;

  // 1. Subtle flowers in the 2 foreground beds + sparse iris clusters along pond back/side edge
  const plants: PlantPlacement[] = [];
  let attempts = 0;

  while (plants.length < targetPlantCount && attempts < 700) {
    attempts++;
    const nearWater = plants.length < 10;
    let x: number;
    let z: number;
    if (nearWater) {
      // Keep southern pond rim open for clear reflections; cluster irises around west/north/east
      const ang = -Math.PI * 0.92 + (plants.length / 10) * Math.PI * 1.15 + (rng() - 0.5) * 0.16;
      x = POND_CENTER[0] + Math.cos(ang) * (POND_RX + 0.16 + rng() * 0.25);
      z = POND_CENTER[1] + Math.sin(ang) * (POND_RZ + 0.14 + rng() * 0.22);
    } else {
      const bed = PLANTING_BEDS[plants.length % PLANTING_BEDS.length];
      const ang = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * 0.92;
      const lx = Math.cos(ang) * bed.rx * rad;
      const lz = Math.sin(ang) * bed.rz * rad;
      const c = Math.cos(bed.rot);
      const s = Math.sin(bed.rot);
      x = bed.x + lx * c - lz * s;
      z = bed.z + lx * s + lz * c;
    }

    if (isInsideWater(x, z, 0.12)) continue;
    if (isOnPath(x, z, 0.48)) continue;
    if (Math.hypot(x - BRIDGE_ANCHOR.x, z - BRIDGE_ANCHOR.z) < 1.15) continue;
    if (plants.some((p) => Math.hypot(p.x - x, p.z - z) < 0.42)) continue;

    let paletteEntry = theme.flowerPalette[Math.floor(rng() * theme.flowerPalette.length)];
    if (nearWater && rng() < 0.65) {
      const iris = theme.flowerPalette.find((f) => f.kind === 'iris');
      if (iris) paletteEntry = iris;
    }

    const wave = plants.length / targetPlantCount;
    const isEarlyShoot = plants.length < 8;
    const emergeStart = isEarlyShoot
      ? 0.005 + (plants.length / 8) * 0.06
      : Math.min(0.66, 0.05 + wave * 0.56 + (rng() - 0.5) * 0.05);
    const emergeEnd = Math.min(0.96, emergeStart + 0.16 + rng() * 0.14);

    plants.push({
      id: plants.length,
      x,
      y: groundHeightAt(x, z),
      z,
      height: paletteEntry.kind === 'iris' ? 0.54 + rng() * 0.16 : 0.44 + rng() * 0.18,
      scale: 0.85 + rng() * 0.25,
      rotY: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.12,
      tiltZ: (rng() - 0.5) * 0.12,
      kind: paletteEntry.kind,
      petalColor: paletteEntry.petal,
      centerColor: paletteEntry.center,
      emergeStart,
      emergeEnd,
      phase: rng() * Math.PI * 2,
      isEarlyShoot,
    });
  }

  // 2. Six restrained low garden shrubs anchoring corners & wisteria arbor
  const shrubAnchors: [number, number, number][] = [
    [-6.6, 2.2, 0.96],
    [-6.2, -2.0, 0.92],
    [6.9, 1.4, 0.92],
    [7.4, -2.2, 0.94],
    [-4.8, -5.0, 0.94],
    [4.4, -6.2, 0.92],
  ];

  const shrubs: ShrubPlacement[] = shrubAnchors.map(([sx, sz, sc], idx) => {
    const start = 0.03 + (idx / shrubAnchors.length) * 0.3;
    return {
      x: sx,
      y: groundHeightAt(sx, sz),
      z: sz,
      scale: sc,
      rotY: rng() * Math.PI * 2,
      colorIndex: idx % theme.shrubColors.length,
      hasBlossoms: idx % 2 === 0,
      blossomColor: theme.flowerPalette[idx % theme.flowerPalette.length].petal,
      emergeStart: start,
      emergeEnd: Math.min(0.84, start + 0.34),
    };
  });

  // 3. Nine subtle woodland fern rosettes tucked beside rocks, wisteria, pagoda slope & lake rim
  const fernAnchors: [number, number, number][] = [
    [-4.6, 1.6, 0.88],
    [-4.2, -1.35, 0.84],
    [-1.4, -1.2, 0.82],
    [3.8, -1.45, 0.86],
    [5.8, -0.1, 0.82],
    [5.2, 2.4, 0.86],
    [-6.2, -4.8, 0.88],
    [7.2, -4.2, 0.85],
    [4.2, -7.2, 0.82],
  ];
  const ferns: FernPlacement[] = fernAnchors.map(([fx, fz, sc], i) => ({
    x: fx,
    y: groundHeightAt(fx, fz),
    z: fz,
    scale: sc,
    rotY: rng() * Math.PI * 2,
    delay: (i / fernAnchors.length) * 0.38,
  }));

  // 4. Flat, low mossy boulders framing the wide irregular lake shoreline
  const rocks: RockPlacement[] = [];
  const rockCols = ['#8B8E82', '#7E8275', '#9A9B8E', '#747A6D'];
  const pondRockAngles = [-2.95, -2.55, -2.18, -1.85, -1.15, -0.82, -0.42, -0.05, 0.32, 0.78, 2.22, 2.68];
  pondRockAngles.forEach((ang, idx) => {
    const warp = 1 + Math.sin(ang * 3 + 0.6) * 0.06 + Math.cos(ang * 5 - 1.1) * 0.03;
    const rx = POND_CENTER[0] + Math.cos(ang) * (POND_RX * warp + 0.1 + (idx % 2) * 0.14);
    const rz = POND_CENTER[1] + Math.sin(ang) * (POND_RZ * warp + 0.08 + (idx % 3) * 0.1);
    // Keep stepping-stone bridge landings unobstructed
    if (Math.hypot(rx - -0.39, rz - 2.53) < 0.85) return;
    if (Math.hypot(rx - 1.19, rz - -1.53) < 0.85) return;
    rocks.push({
      x: rx,
      y: groundHeightAt(rx, rz),
      z: rz,
      sx: 0.44 + (idx % 3) * 0.16,
      sy: 0.15 + (idx % 2) * 0.08,
      sz: 0.38 + (idx % 3) * 0.12,
      rotY: rng() * Math.PI * 2,
      colorHex: rockCols[idx % rockCols.length],
    });
  });

  // Two subtle low accent stones near the foreground entry & wisteria arbor
  [
    [-3.15, 4.15, 0.48, 0.18, 0.38],
    [6.1, -0.25, 0.52, 0.2, 0.42],
  ].forEach(([rx, rz, sx, sy, sz], i) => {
    rocks.push({
      x: rx,
      y: groundHeightAt(rx, rz),
      z: rz,
      sx,
      sy,
      sz,
      rotY: rng() * Math.PI * 2,
      colorHex: rockCols[i % rockCols.length],
    });
  });

  // 5. Sparse, calm meadow grass tufts (leaving wide open negative space!)
  const grass: GrassInstanceV2[] = [];
  for (let i = 0; i < grassCount; i++) {
    let x: number;
    let z: number;
    if (i < grassCount * 0.34) {
      const bed = PLANTING_BEDS[i % PLANTING_BEDS.length];
      const ang = rng() * Math.PI * 2;
      const rad = 0.4 + rng() * 0.72;
      x = bed.x + Math.cos(ang) * bed.rx * rad;
      z = bed.z + Math.sin(ang) * bed.rz * rad;
    } else {
      x = (rng() - 0.5) * 20.0;
      z = -7.5 + rng() * 13.5;
    }
    if (isInsideWater(x, z, 0.28)) continue;
    if (isOnPath(x, z, 0.38)) continue;
    if (x > -2.6 && x < 2.2 && z > 2.2 && z < 5.8 && rng() < 0.74) continue;

    grass.push({
      x,
      y: groundHeightAt(x, z),
      z,
      rotY: rng() * Math.PI * 2,
      scaleXZ: 0.7 + rng() * 0.52,
      scaleY: 0.52 + rng() * 0.68,
      tiltX: (rng() - 0.5) * 0.16,
      colorHex: theme.grassColors[Math.floor(rng() * theme.grassColors.length)],
      phase: rng() * Math.PI * 2,
      delay: rng() * 0.48,
    });
  }

  // 6. Sparse fallen sakura petals & subtle wildflower dots
  const florets: FloretInstanceV2[] = [];
  for (let i = 0; i < floretCount; i++) {
    const x = (rng() - 0.5) * 16.0;
    const z = -6.0 + rng() * 10.5;
    if (isInsideWater(x, z, 0.28)) continue;
    if (isOnPath(x, z, 0.32)) continue;
    const isPetal = rng() < 0.52;
    florets.push({
      x,
      y: groundHeightAt(x, z) + (isPetal ? 0.035 : 0.065),
      z,
      scale: isPetal ? 0.6 + rng() * 0.38 : 0.72 + rng() * 0.52,
      colorHex: isPetal
        ? theme.sakuraColors[Math.floor(rng() * theme.sakuraColors.length)]
        : theme.flowerPalette[Math.floor(rng() * theme.flowerPalette.length)].petal,
      delay: rng() * 0.55,
      phase: rng() * Math.PI * 2,
    });
  }

  // 7. Approved Hero Trees synced from layout.ts (hero sakura left, maple right, valley sakura, 2 outer pines)
  const trees: TreePlacement[] = HERO_TREE_ANCHORS.map((t) => ({
    x: t.x,
    y: groundHeightAt(t.x, t.z),
    z: t.z,
    scale: t.scale,
    rotY: t.rotY,
    species: t.species,
    colors:
      t.species === 'sakura'
        ? theme.sakuraColors
        : t.species === 'maple'
          ? theme.mapleColors
          : theme.pineColors,
  }));

  // 8. Approved Bamboo: EXACTLY 6 small outer-edge clumps synced from layout.ts
  const bamboo: BambooCulm[] = BAMBOO_CLUMP_SPECS.map(([bx, bz, h, ph], idx) => ({
    x: bx,
    y: groundHeightAt(bx, bz),
    z: bz,
    height: h,
    radius: 0.045,
    leanX: (idx % 2 === 0 ? 1 : -1) * 0.04,
    leanZ: (idx % 3 === 0 ? -1 : 1) * 0.03,
    delay: idx * 0.06,
    phase: ph,
  }));

  // 9. Mist-veiled distant hillside forest (clear sky silhouette directly behind right-hill Pagoda!)
  const bgTrees: BackgroundHillTree[] = [];
  const bgCount = quality === 'low' ? 12 : 16;
  for (let i = 0; i < bgCount; i++) {
    const x = -22 + (i / (bgCount - 1)) * 44 + (rng() - 0.5) * 1.1;
    // Leave clean breathing sky behind the Pagoda (x = 6.0)
    if (x > 3.6 && x < 8.4) continue;
    const z = -14.6 - rng() * 4.5;
    const kind: BackgroundHillTree['kind'] =
      i === 2 ? 'sakura' : i === bgCount - 3 ? 'maple' : i % 3 === 0 ? 'pine' : 'cedar';
    const colorHex =
      kind === 'sakura'
        ? theme.sakuraColors[0]
        : kind === 'maple'
          ? theme.mapleColors[0]
          : kind === 'pine'
            ? theme.pineColors[i % theme.pineColors.length]
            : theme.shrubColors[i % theme.shrubColors.length];
    bgTrees.push({
      x,
      y: groundHeightAt(x, z),
      z,
      scale: 1.0 + rng() * 0.72,
      colorHex,
      kind,
    });
  }

  // 10. Lily pads & sacred lotus blooms resting gracefully across both sides of the wide lake
  const lilyPads = [
    { x: POND_CENTER[0] - 2.35, z: POND_CENTER[1] - 0.15, scale: 0.3, rotY: 0.6, hasBloom: true },
    { x: POND_CENTER[0] - 1.62, z: POND_CENTER[1] + 0.58, scale: 0.27, rotY: 2.2, hasBloom: true },
    { x: POND_CENTER[0] - 1.95, z: POND_CENTER[1] - 0.55, scale: 0.22, rotY: 4.0, hasBloom: false },
    { x: POND_CENTER[0] + 1.85, z: POND_CENTER[1] + 0.42, scale: 0.28, rotY: 1.4, hasBloom: true },
    { x: POND_CENTER[0] + 2.55, z: POND_CENTER[1] - 0.22, scale: 0.24, rotY: 3.1, hasBloom: false },
    { x: POND_CENTER[0] + 2.95, z: POND_CENTER[1] + 0.28, scale: 0.21, rotY: 5.0, hasBloom: true },
    { x: POND_CENTER[0] - 2.85, z: POND_CENTER[1] + 0.25, scale: 0.24, rotY: 0.9, hasBloom: false },
    { x: POND_CENTER[0] + 1.42, z: POND_CENTER[1] - 0.56, scale: 0.2, rotY: 2.7, hasBloom: false },
  ];

  return {
    plants,
    shrubs,
    ferns,
    grass,
    florets,
    rocks,
    trees,
    bamboo,
    bgTrees,
    lilyPads,
  };
}
