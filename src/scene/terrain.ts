import { QualityTier } from '../utils/detectSoftwareGl';
import { FlowerPaletteEntry, JAPANESE_THEME } from '../utils/japaneseTheme';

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

/** Central-right serene Koi Pond */
export const POND_CENTER: [number, number] = [1.45, 1.05];
export const POND_RX = 1.95;
export const POND_RZ = 1.28;

/** Waterfall rock cliff & spring basin origin — framed between tea shop & inn above the arched bridge */
export const WATERFALL_POS: [number, number] = [2.15, -8.35];

/** Main winding stream from waterfall cliff down under the arched bridge into the pond */
export const MAIN_STREAM_POINTS: [number, number][] = [
  [2.15, -7.9],
  [1.82, -6.05],
  [1.46, -4.15],
  [1.08, -2.05],
  [0.86, -0.45],
  [1.15, 0.72],
];

/** Left tributary stream emerging from mossy bamboo spring and joining the main waterway */
export const TRIBUTARY_STREAM_POINTS: [number, number][] = [
  [-4.35, -2.9],
  [-2.95, -1.75],
  [-1.5, -0.55],
  [0.1, 0.35],
  [0.88, 0.7],
];

/** Arched Japanese bridge crossing the main stream */
export const BRIDGE_ANCHOR = { x: 1.08, z: -2.05, rotY: 0.56 };

/** Village temple & architectural placements */
export const PAGODA_ANCHOR = { x: -5.1, z: -8.9, scale: 1.08, rotY: 0.16 };
export const TORII_ANCHOR = { x: -2.55, z: -4.55, rotY: 0.1 };
export const WISTERIA_ANCHOR = { x: -3.55, z: 0.85, rotY: 0.32 };

export const VILLAGE_HOUSES = [
  { id: 'tea-shop', x: -0.05, z: -5.85, w: 2.05, d: 1.42, h: 1.15, rotY: 0.04, floors: 1, isShop: true, roofColor: '#98A4AE' },
  { id: 'inn', x: 4.15, z: -6.35, w: 2.2, d: 1.5, h: 1.72, rotY: -0.22, floors: 2, isShop: false, roofColor: '#A0AAB2' },
  { id: 'west-home', x: -5.95, z: -5.95, w: 2.0, d: 1.4, h: 1.12, rotY: 0.22, floors: 1, isShop: false, roofColor: '#A8A098' },
  { id: 'east-cottage', x: 6.95, z: -5.35, w: 1.85, d: 1.35, h: 1.08, rotY: -0.32, floors: 1, isShop: false, roofColor: '#9AA6AE' },
  { id: 'pavilion', x: -6.45, z: -1.85, w: 1.65, d: 1.3, h: 1.02, rotY: 0.38, floors: 1, isShop: false, roofColor: '#98A69E' },
] as const;

/** Stepping stones guiding from foreground past pond toward bridge & Torii gate */
export const STEPPING_STONES: { x: number; z: number; rx: number; rz: number; rotY: number }[] = [
  { x: -1.65, z: 3.45, rx: 0.42, rz: 0.3, rotY: 0.22 },
  { x: -1.25, z: 2.55, rx: 0.38, rz: 0.28, rotY: -0.18 },
  { x: -0.78, z: 1.65, rx: 0.36, rz: 0.27, rotY: 0.3 },
  { x: -0.45, z: 0.72, rx: 0.35, rz: 0.26, rotY: -0.14 },
  { x: -0.18, z: -0.25, rx: 0.36, rz: 0.27, rotY: 0.16 },
  { x: 0.08, z: -1.25, rx: 0.36, rz: 0.27, rotY: -0.24 },
  { x: -0.55, z: -2.85, rx: 0.38, rz: 0.28, rotY: 0.25 },
  { x: -1.55, z: -3.65, rx: 0.4, rz: 0.3, rotY: -0.15 },
  { x: -2.45, z: -4.45, rx: 0.44, rz: 0.32, rotY: 0.08 },
];

/** Sacred stone lantern positions (including 3 Focus Path reward lanterns!) */
export const LANTERN_SPOTS: { x: number; z: number; scale: number; isReward: boolean }[] = [
  { x: -1.95, z: 2.1, scale: 0.92, isReward: true },
  { x: 3.45, z: 1.55, scale: 0.96, isReward: true },
  { x: -1.65, z: -3.55, scale: 0.95, isReward: true },
  { x: -3.45, z: -4.55, scale: 0.88, isReward: false },
  { x: 0.2, z: -4.85, scale: 0.86, isReward: false },
  { x: 2.55, z: -4.65, scale: 0.86, isReward: false },
];

/** Organic planting zones nestled around stream banks, pond, wisteria pergola & village edges */
export const PLANTING_BEDS: PlantingBed[] = [
  { x: -2.45, z: 1.85, rx: 1.65, rz: 1.05, rot: 0.22 },
  { x: -3.35, z: -0.55, rx: 1.45, rz: 0.95, rot: -0.25 },
  { x: -1.15, z: -1.85, rx: 1.3, rz: 0.85, rot: 0.14 },
  { x: 3.85, z: 1.35, rx: 1.35, rz: 1.1, rot: -0.2 },
  { x: 3.25, z: -1.65, rx: 1.25, rz: 0.95, rot: 0.28 },
  { x: 0.25, z: 3.05, rx: 1.6, rz: 0.78, rot: -0.08 },
];

function distToPolyline(px: number, pz: number, pts: [number, number][]): number {
  let best = 999;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq)) : 0;
    const cx = ax + t * dx;
    const cz = az + t * dz;
    const d = Math.hypot(px - cx, pz - cz);
    if (d < best) best = d;
  }
  return best;
}

export function streamDistance(x: number, z: number): number {
  return Math.min(
    distToPolyline(x, z, MAIN_STREAM_POINTS),
    distToPolyline(x, z, TRIBUTARY_STREAM_POINTS),
  );
}

/**
 * Continuous Japanese valley heightfield (92m x 92m).
 */
export function groundHeightAt(x: number, z: number): number {
  const gentleRoll =
    Math.sin(x * 0.24 + 0.4) * Math.cos(z * 0.22 - 0.3) * 0.14 +
    Math.sin(x * 0.62 - z * 0.52) * 0.035;

  let backSlope = 0;
  if (z < -3.8) {
    const t1 = Math.min(1, (-z - 3.8) / 2.2);
    backSlope += t1 * t1 * (3 - 2 * t1) * 0.62;
  }
  if (z < -6.8) {
    backSlope += Math.min(2.35, Math.pow((-z - 6.8) * 0.16, 1.32) * 1.55);
  }

  const distX = Math.max(0, Math.abs(x) - 8.2);
  const sideRise = Math.min(1.85, Math.pow(distX * 0.12, 1.28) * 1.15);

  const pdx = (x - POND_CENTER[0]) / POND_RX;
  const pdz = (z - POND_CENTER[1]) / POND_RZ;
  const pondDist = Math.hypot(pdx, pdz);
  const pondDip = pondDist < 1.24 ? -0.34 * Math.pow(Math.max(0, 1 - pondDist / 1.24), 1.4) : 0;

  const dMain = distToPolyline(x, z, MAIN_STREAM_POINTS);
  const dTrib = distToPolyline(x, z, TRIBUTARY_STREAM_POINTS);
  const mainDip = dMain < 0.85 ? -0.18 * Math.pow(1 - dMain / 0.85, 1.6) : 0;
  const tribDip = dTrib < 0.6 ? -0.13 * Math.pow(1 - dTrib / 0.6, 1.6) : 0;

  return gentleRoll + backSlope + sideRise + pondDip + Math.min(mainDip, tribDip);
}

export function isInsidePond(x: number, z: number, pad = 0.15): boolean {
  const pdx = (x - POND_CENTER[0]) / (POND_RX + pad);
  const pdz = (z - POND_CENTER[1]) / (POND_RZ + pad);
  return Math.hypot(pdx, pdz) < 1;
}

export function isInsideWater(x: number, z: number, pad = 0.18): boolean {
  if (isInsidePond(x, z, pad)) return true;
  if (distToPolyline(x, z, MAIN_STREAM_POINTS) < 0.56 + pad) return true;
  if (distToPolyline(x, z, TRIBUTARY_STREAM_POINTS) < 0.4 + pad) return true;
  return false;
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

  const targetPlantCount = quality === 'low' ? 42 : quality === 'medium' ? 54 : 62;
  const grassCount = quality === 'low' ? 480 : quality === 'medium' ? 880 : 1320;
  const floretCount = quality === 'low' ? 120 : quality === 'medium' ? 210 : 280;
  const bambooScale = quality === 'low' ? 0.65 : 1;

  // 1. Diverse Japanese flower placements across beds & water edges (irises love shorelines!)
  const plants: PlantPlacement[] = [];
  let attempts = 0;

  while (plants.length < targetPlantCount && attempts < 1000) {
    attempts++;
    const nearWater = plants.length < 14;
    let x: number;
    let z: number;
    if (nearWater) {
      const ang = (plants.length / 14) * Math.PI * 1.85 + (rng() - 0.5) * 0.3;
      x = POND_CENTER[0] + Math.cos(ang) * (POND_RX + 0.16 + rng() * 0.35);
      z = POND_CENTER[1] + Math.sin(ang) * (POND_RZ + 0.16 + rng() * 0.32);
    } else {
      const bed = PLANTING_BEDS[plants.length % PLANTING_BEDS.length];
      const ang = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * 0.96;
      const lx = Math.cos(ang) * bed.rx * rad;
      const lz = Math.sin(ang) * bed.rz * rad;
      const c = Math.cos(bed.rot);
      const s = Math.sin(bed.rot);
      x = bed.x + lx * c - lz * s;
      z = bed.z + lx * s + lz * c;
    }

    if (isInsideWater(x, z, 0.08)) continue;
    if (isOnPath(x, z, 0.36)) continue;
    if (Math.hypot(x - BRIDGE_ANCHOR.x, z - BRIDGE_ANCHOR.z) < 0.95) continue;
    if (plants.some((p) => Math.hypot(p.x - x, p.z - z) < 0.38)) continue;

    let paletteEntry = theme.flowerPalette[Math.floor(rng() * theme.flowerPalette.length)];
    if (nearWater && rng() < 0.6) {
      const iris = theme.flowerPalette.find((f) => f.kind === 'iris');
      if (iris) paletteEntry = iris;
    }

    const wave = plants.length / targetPlantCount;
    const isEarlyShoot = plants.length < 10;
    const emergeStart = isEarlyShoot
      ? 0.005 + (plants.length / 10) * 0.055
      : Math.min(0.68, 0.05 + wave * 0.58 + (rng() - 0.5) * 0.05);
    const emergeEnd = Math.min(0.98, emergeStart + 0.16 + rng() * 0.15);

    const baseHeight =
      paletteEntry.kind === 'iris'
        ? 0.64 + rng() * 0.24
        : paletteEntry.kind === 'wisteria'
          ? 0.72 + rng() * 0.22
          : paletteEntry.kind === 'hydrangea'
            ? 0.48 + rng() * 0.2
            : 0.52 + rng() * 0.26;

    plants.push({
      id: plants.length,
      x,
      y: groundHeightAt(x, z),
      z,
      height: baseHeight,
      scale: 0.88 + rng() * 0.36,
      rotY: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.14,
      tiltZ: (rng() - 0.5) * 0.14,
      kind: paletteEntry.kind,
      petalColor: paletteEntry.petal,
      centerColor: paletteEntry.center,
      emergeStart,
      emergeEnd,
      phase: rng() * Math.PI * 2,
      isEarlyShoot,
    });
  }

  // 2. Layered flowering shrubs (azaleas / camellia mounds)
  const shrubAnchors: [number, number, number][] = [
    [-4.6, 0.25, 1.05],
    [-4.2, 2.25, 0.96],
    [-2.5, -2.5, 0.9],
    [-0.95, 2.65, 0.82],
    [3.85, 0.15, 0.98],
    [4.45, 2.25, 0.95],
    [4.35, -3.45, 1.12],
    [-4.1, -3.85, 1.06],
    [1.6, -4.15, 0.88],
    [4.85, -1.65, 1.05],
    [-5.3, -0.8, 0.92],
    [2.7, 3.0, 0.86],
  ];

  const shrubs: ShrubPlacement[] = shrubAnchors.map(([sx, sz, sc], idx) => {
    const x = sx + (rng() - 0.5) * 0.22;
    const z = sz + (rng() - 0.5) * 0.22;
    const start = 0.02 + (idx / shrubAnchors.length) * 0.32;
    return {
      x,
      y: groundHeightAt(x, z),
      z,
      scale: sc * (0.9 + rng() * 0.22),
      rotY: rng() * Math.PI * 2,
      colorIndex: idx % theme.shrubColors.length,
      hasBlossoms: idx % 2 === 0,
      blossomColor: theme.flowerPalette[idx % theme.flowerPalette.length].petal,
      emergeStart: start,
      emergeEnd: Math.min(0.86, start + 0.34),
    };
  });

  // 3. Woodland fern clusters tucked around mossy rocks, stream banks & bamboo edges
  const fernAnchors: [number, number, number][] = [
    [3.4, -6.5, 1.05],
    [5.4, -6.4, 1.0],
    [3.2, -4.6, 0.9],
    [1.9, -3.2, 0.84],
    [0.2, -2.5, 0.82],
    [-3.7, -2.8, 0.95],
    [-4.9, -1.6, 0.96],
    [-5.2, 0.6, 1.02],
    [-2.1, 2.55, 0.8],
    [3.15, 2.05, 0.88],
    [3.9, 0.65, 0.85],
    [0.15, 1.65, 0.78],
  ];
  const ferns: FernPlacement[] = fernAnchors.map(([fx, fz, sc], i) => ({
    x: fx,
    y: groundHeightAt(fx, fz),
    z: fz,
    scale: sc,
    rotY: rng() * Math.PI * 2,
    delay: (i / fernAnchors.length) * 0.42,
  }));

  // 4. Natural mossy boulders framing waterfall cliff, pond shore & tributary spring
  const rocks: RockPlacement[] = [];
  const rockCols = ['#9FA094', '#8B8F82', '#B0AEA2', '#7C8174'];
  const wfRocks: [number, number, number, number, number][] = [
    [0.82, -8.35, 0.92, 1.32, 0.86],
    [3.42, -8.3, 0.98, 1.38, 0.92],
    [2.15, -9.25, 1.85, 1.85, 1.05],
    [0.88, -7.25, 0.52, 0.44, 0.48],
    [3.32, -7.25, 0.56, 0.46, 0.5],
    [2.15, -8.85, 1.05, 0.92, 0.72],
  ];
  wfRocks.forEach(([rx, rz, sx, sy, sz]) => {
    rocks.push({
      x: rx,
      y: groundHeightAt(rx, rz) + sy * 0.15,
      z: rz,
      sx,
      sy,
      sz,
      rotY: rng() * Math.PI * 2,
      colorHex: rockCols[Math.floor(rng() * rockCols.length)],
    });
  });

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng() * 0.18;
    const rx = POND_CENTER[0] + Math.cos(a) * (POND_RX + 0.04 + rng() * 0.16);
    const rz = POND_CENTER[1] + Math.sin(a) * (POND_RZ + 0.04 + rng() * 0.15);
    if (Math.hypot(rx - 1.05, rz - 0.55) < 0.75) continue;
    if (Math.hypot(rx - 0.25, rz - 0.4) < 0.6) continue;
    rocks.push({
      x: rx,
      y: groundHeightAt(rx, rz) - 0.02,
      z: rz,
      sx: 0.16 + rng() * 0.18,
      sy: 0.09 + rng() * 0.09,
      sz: 0.14 + rng() * 0.16,
      rotY: rng() * Math.PI * 2,
      colorHex: rockCols[Math.floor(rng() * rockCols.length)],
    });
  }

  [
    [-4.65, -3.15, 0.45, 0.34, 0.38],
    [-4.1, -3.35, 0.36, 0.26, 0.32],
  ].forEach(([rx, rz, sx, sy, sz]) => {
    rocks.push({
      x: rx,
      y: groundHeightAt(rx, rz),
      z: rz,
      sx,
      sy,
      sz,
      rotY: rng() * Math.PI * 2,
      colorHex: rockCols[0],
    });
  });

  // 5. Dense instanced meadow grass & moss tufts
  const grass: GrassInstanceV2[] = [];
  for (let i = 0; i < grassCount; i++) {
    let x: number;
    let z: number;
    if (i < grassCount * 0.28) {
      const bed = PLANTING_BEDS[i % PLANTING_BEDS.length];
      const ang = rng() * Math.PI * 2;
      const rad = 0.6 + rng() * 0.52;
      x = bed.x + Math.cos(ang) * bed.rx * rad;
      z = bed.z + Math.sin(ang) * bed.rz * rad;
    } else if (i < grassCount * 0.78) {
      x = (rng() - 0.5) * 14.2;
      z = -4.6 + rng() * 9.0;
    } else {
      x = (rng() - 0.5) * 24.0;
      z = -8.5 + rng() * 14.0;
    }
    if (isInsideWater(x, z, 0.04)) continue;
    if (isOnPath(x, z, 0.16)) continue;
    grass.push({
      x,
      y: groundHeightAt(x, z),
      z,
      rotY: rng() * Math.PI * 2,
      scaleXZ: 0.78 + rng() * 0.72,
      scaleY: 0.64 + rng() * 0.96,
      tiltX: (rng() - 0.5) * 0.22,
      colorHex: theme.grassColors[Math.floor(rng() * theme.grassColors.length)],
      phase: rng() * Math.PI * 2,
      delay: rng() * 0.52,
    });
  }

  // 6. Instanced small wildflower ground florets & fallen cherry petals
  const florets: FloretInstanceV2[] = [];
  for (let i = 0; i < floretCount; i++) {
    const x = (rng() - 0.5) * 13.5;
    const z = -4.8 + rng() * 8.6;
    if (isInsideWater(x, z, 0.16)) continue;
    if (isOnPath(x, z, 0.16)) continue;
    const isPetal = rng() < 0.4;
    florets.push({
      x,
      y: groundHeightAt(x, z) + (isPetal ? 0.04 : 0.075),
      z,
      scale: isPetal ? 0.65 + rng() * 0.45 : 0.8 + rng() * 0.75,
      colorHex: isPetal
        ? theme.sakuraColors[Math.floor(rng() * theme.sakuraColors.length)]
        : theme.flowerPalette[Math.floor(rng() * theme.flowerPalette.length)].petal,
      delay: rng() * 0.6,
      phase: rng() * Math.PI * 2,
    });
  }

  // 7. Hero Japanese trees: Sakura cherry blossoms, Momiji maples & cloud-pruned Black Pines!
  const trees: TreePlacement[] = [
    { x: -4.25, y: groundHeightAt(-4.25, -2.1), z: -2.1, scale: 1.08, rotY: 0.42, species: 'sakura', colors: theme.sakuraColors },
    { x: 6.1, y: groundHeightAt(6.1, -2.85), z: -2.85, scale: 1.04, rotY: -2.15, species: 'sakura', colors: theme.sakuraColors },
    { x: -1.65, y: groundHeightAt(-1.65, -5.25), z: -5.25, scale: 0.92, rotY: 1.15, species: 'sakura', colors: theme.sakuraColors },
    { x: 5.85, y: groundHeightAt(5.85, 0.55), z: 0.55, scale: 0.98, rotY: -0.82, species: 'maple', colors: theme.mapleColors },
    { x: -5.1, y: groundHeightAt(-5.1, -3.55), z: -3.55, scale: 1.0, rotY: 1.85, species: 'maple', colors: theme.mapleColors },
    // Cloud-pruned Japanese Black Pines (niwaki matsu) framing pond & waterfall cliff!
    { x: 3.95, y: groundHeightAt(3.95, -2.65), z: -2.65, scale: 0.94, rotY: -1.65, species: 'pine', colors: theme.pineColors },
    { x: -3.55, y: groundHeightAt(-3.55, -5.7), z: -5.7, scale: 0.96, rotY: 0.85, species: 'pine', colors: theme.pineColors },
    { x: 2.35, y: groundHeightAt(2.35, -4.45), z: -4.45, scale: 0.84, rotY: 0.55, species: 'maple', colors: theme.mapleColors },
  ];

  // 8. Traditional Bamboo Groves flanking left & far-right valley edges
  const bamboo: BambooCulm[] = [];
  const bambooZones = [
    { cx: -6.9, cz: -0.5, rx: 1.45, rz: 2.2, count: Math.round(24 * bambooScale) },
    { cx: 7.55, cz: -1.4, rx: 1.3, rz: 2.0, count: Math.round(20 * bambooScale) },
  ];
  bambooZones.forEach((zone) => {
    for (let i = 0; i < zone.count; i++) {
      const bx = zone.cx + (rng() - 0.5) * zone.rx * 2;
      const bz = zone.cz + (rng() - 0.5) * zone.rz * 2;
      bamboo.push({
        x: bx,
        y: groundHeightAt(bx, bz),
        z: bz,
        height: 2.6 + rng() * 2.1,
        radius: 0.04 + rng() * 0.025,
        leanX: (rng() - 0.5) * 0.14,
        leanZ: (rng() - 0.5) * 0.14,
        delay: rng() * 0.45,
        phase: rng() * Math.PI * 2,
      });
    }
  });

  // 9. Mist-veiled distant forested valley hills (cedars, pines, occasional sakura/maple)
  const bgTrees: BackgroundHillTree[] = [];
  const bgCount = quality === 'low' ? 18 : 26;
  for (let i = 0; i < bgCount; i++) {
    const x = -22 + (i / (bgCount - 1)) * 44 + (rng() - 0.5) * 1.4;
    const z = -10.8 - rng() * 6.5;
    const kind: BackgroundHillTree['kind'] =
      i % 6 === 0 ? 'sakura' : i % 7 === 0 ? 'maple' : i % 3 === 1 ? 'pine' : 'cedar';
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
      scale: 1.15 + rng() * 0.95,
      colorHex,
      kind,
    });
  }

  // 10. Lily pads & sacred lotus blooms resting on the Koi Pond
  const lilyPads = [
    { x: POND_CENTER[0] - 0.85, z: POND_CENTER[1] - 0.15, scale: 0.3, rotY: 0.6, hasBloom: true },
    { x: POND_CENTER[0] + 0.72, z: POND_CENTER[1] + 0.36, scale: 0.28, rotY: 2.2, hasBloom: true },
    { x: POND_CENTER[0] - 0.22, z: POND_CENTER[1] + 0.68, scale: 0.22, rotY: 4.0, hasBloom: true },
    { x: POND_CENTER[0] + 0.95, z: POND_CENTER[1] - 0.38, scale: 0.25, rotY: 1.4, hasBloom: false },
    { x: POND_CENTER[0] - 0.52, z: POND_CENTER[1] + 0.42, scale: 0.2, rotY: 3.1, hasBloom: false },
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
