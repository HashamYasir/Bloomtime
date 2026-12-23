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

/**
 * Approved Stage 1 Spatial Blueprint — Standalone Pond & Bridge (NO waterfall, NO streams)
 * Shifted deeper & right of center so Pond, Bridge, and Path remain clear of the Idle UI panel.
 */
export const POND_CENTER: [number, number] = [2.4, -2.5];
export const POND_RX = 1.9;
export const POND_RZ = 1.3;

/** Deprecated stream/waterfall anchors retained empty so legacy imports stay safe */
export const WATERFALL_POS: [number, number] = [2.4, -2.5];
export const MAIN_STREAM_POINTS: [number, number][] = [];
export const TRIBUTARY_STREAM_POINTS: [number, number][] = [];

/** Arched wooden bridge resting naturally at the western shore of the pond */
export const BRIDGE_ANCHOR = { x: 0.7, z: -3.2, rotY: 0.48 };

/** Primary focal point (Pagoda) and supporting sanctuary architecture */
export const PAGODA_ANCHOR = { x: -4.6, z: -10.2, scale: 1.0, rotY: 0.16 };
export const TORII_ANCHOR = { x: -2.6, z: -5.4, rotY: 0.1 };
export const WISTERIA_ANCHOR = { x: -4.2, z: -0.4, rotY: 0.28 };

/** Only 2 supporting village buildings (House_2.glb omitted completely) */
export const VILLAGE_HOUSES = [
  { id: 'tea-shop', x: 0.0, z: -6.2, w: 2.05, d: 1.42, h: 1.15, rotY: 0.04, floors: 1, isShop: true, roofColor: '#98A4AE' },
  { id: 'east-cottage', x: 5.8, z: -8.2, w: 1.95, d: 1.35, h: 1.1, rotY: -0.28, floors: 1, isShop: false, roofColor: '#9AA6AE' },
] as const;

/**
 * Stepping-stone pathway curving visibly left of the Idle Timer Card
 * (x in [-3.0, -1.6]) up to the Torii gate, plus 1 spur stone leading to the bridge.
 */
export const STEPPING_STONES: { x: number; z: number; rx: number; rz: number; rotY: number }[] = [
  { x: -3.0, z: 2.2, rx: 0.4, rz: 0.3, rotY: 0.18 },
  { x: -2.8, z: 1.2, rx: 0.38, rz: 0.28, rotY: -0.16 },
  { x: -2.55, z: 0.2, rx: 0.36, rz: 0.27, rotY: 0.24 },
  { x: -2.4, z: -0.8, rx: 0.37, rz: 0.27, rotY: -0.12 },
  { x: -2.0, z: -1.8, rx: 0.36, rz: 0.26, rotY: 0.2 },
  { x: -1.65, z: -2.75, rx: 0.36, rz: 0.27, rotY: -0.22 },
  { x: -1.6, z: -3.55, rx: 0.37, rz: 0.28, rotY: 0.18 },
  { x: -2.1, z: -4.5, rx: 0.38, rz: 0.29, rotY: -0.14 },
  { x: -2.6, z: -5.4, rx: 0.42, rz: 0.31, rotY: 0.08 },
  // Short gentle spur stepping onto the arched bridge
  { x: -0.45, z: -3.08, rx: 0.35, rz: 0.26, rotY: 0.34 },
];

/** Exact 4 approved stone lantern positions (first 3 lit by Focus Path Step 2) */
export const LANTERN_SPOTS: { x: number; z: number; scale: number; isReward: boolean }[] = [
  { x: -2.9, z: 0.9, scale: 0.88, isReward: true },
  { x: -1.35, z: -2.15, scale: 0.92, isReward: true },
  { x: 4.6, z: -1.2, scale: 0.9, isReward: true },
  { x: -3.7, z: -5.1, scale: 0.86, isReward: false },
];

/** Two deliberate, asymmetric foreground flower beds keeping center lawn wide open */
export const PLANTING_BEDS: PlantingBed[] = [
  { x: -3.5, z: 1.0, rx: 1.35, rz: 0.85, rot: 0.2 },
  { x: 4.3, z: 0.6, rx: 1.25, rz: 0.85, rot: -0.18 },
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
 * Continuous sculpted Japanese hill-garden (tsukiyama) heightfield.
 * Combines gentle rolling valley contours, soft raised earthen mounds beneath
 * major landmarks (Pagoda, East Cottage, Sakura, Maple), subtle pond basin &
 * bank lip, and an undulating background valley saddle framing distant mountains.
 */
export function groundHeightAt(x: number, z: number): number {
  // Multi-octave organic rolling valley motion (restrained in the central walk)
  const gentleRoll =
    Math.sin(x * 0.21 + 0.35) * Math.cos(z * 0.19 - 0.25) * 0.14 +
    Math.cos(x * 0.12 - z * 0.14 + 0.8) * 0.11 +
    Math.sin(x * 0.46 - z * 0.38 + 1.1) * 0.048;

  // Softly dampen excessive roll right across the serene foreground lawn
  const centerCalm = smoothBump(x, z, -0.4, 0.8, 3.6, 3.4, 1);
  let h = gentleRoll * (1 - centerCalm * 0.45);

  // Intentional tsukiyama raised ground beneath approved architectural & tree landmarks
  h += smoothBump(x, z, PAGODA_ANCHOR.x, PAGODA_ANCHOR.z, 5.2, 4.6, 0.68);
  h += smoothBump(x, z, 5.8, -8.2, 4.4, 4.0, 0.44);
  h += smoothBump(x, z, 5.6, -2.4, 2.5, 2.3, 0.2);
  h += smoothBump(x, z, 7.8, -5.4, 3.4, 3.2, 0.34);
  h += smoothBump(x, z, -5.8, -4.4, 3.2, 3.0, 0.28);
  h += smoothBump(x, z, -4.2, -0.4, 2.1, 2.0, 0.12);

  // Undulating background hillside with gentle valley saddle behind center/pond
  // so distant mountain silhouettes breathe cleanly across the horizon.
  if (z < -5.2) {
    const tRise = Math.min(1, (-z - 5.2) / 3.8);
    const sRise = tRise * tRise * (3 - 2 * tRise);
    const valleySaddle = 0.56 + 0.44 * Math.min(1, Math.abs(x - 0.6) / 13.5);
    const ridgeWave =
      Math.sin(x * 0.13 + 0.65) * 0.48 +
      Math.cos(x * 0.24 - 0.9) * 0.22 +
      Math.sin(x * 0.08 - 0.3) * 0.35;
    h += sRise * (0.48 * valleySaddle + Math.max(-0.22, ridgeWave * 0.32));

    if (z < -8.8) {
      const deep = Math.min(1, (-z - 8.8) / 12.5);
      const deepCurve = Math.pow(deep, 1.18);
      h += deepCurve * (1.85 * valleySaddle + ridgeWave * 0.55);
      // Taper gently beyond z = -23 so distant mountain silhouettes read crisply above the ridge
      if (z < -23) {
        const drop = Math.min(1, (-z - 23) / 14);
        h -= drop * drop * 2.2;
      }
    }
  }

  // Natural enveloping side valley shoulders (left & right framing slopes)
  const distX = Math.max(0, Math.abs(x) - 7.4);
  if (distX > 0) {
    const sideCurve = Math.min(1, distX / 11.5);
    const sideWave = 0.85 + Math.sin(z * 0.19 + (x > 0 ? 1.2 : -0.7)) * 0.22;
    h += Math.pow(sideCurve, 1.32) * 2.55 * sideWave;
  }

  // Standalone pond basin dip + subtle mossy north-east rim bank
  const pdx = (x - POND_CENTER[0]) / POND_RX;
  const pdz = (z - POND_CENTER[1]) / POND_RZ;
  const pondDist = Math.hypot(pdx, pdz);
  const pondDip = pondDist < 1.26 ? -0.34 * Math.pow(Math.max(0, 1 - pondDist / 1.26), 1.35) : 0;
  let bankLip = 0;
  if (pondDist >= 0.96 && pondDist <= 1.75) {
    const bankT = Math.sin(((pondDist - 0.96) / 0.79) * Math.PI);
    const northEastWeight = THREE_CLAMP((pdx * 0.45 - pdz * 0.65 + 0.35), 0, 1);
    bankLip = bankT * 0.11 * northEastWeight;
  }

  return h + pondDip + bankLip;
}

function THREE_CLAMP(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function isInsidePond(x: number, z: number, pad = 0.15): boolean {
  const pdx = (x - POND_CENTER[0]) / (POND_RX + pad);
  const pdz = (z - POND_CENTER[1]) / (POND_RZ + pad);
  return Math.hypot(pdx, pdz) < 1;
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

  // 2. Six restrained low garden shrubs anchoring corners & pergola
  const shrubAnchors: [number, number, number][] = [
    [-5.0, -0.8, 0.96],
    [-4.8, 1.4, 0.88],
    [4.95, -0.45, 0.92],
    [5.35, 1.8, 0.86],
    [-4.8, -4.4, 0.98],
    [4.4, -4.6, 0.95],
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

  // 3. Nine subtle woodland fern rosettes tucked beside rocks, wisteria, pagoda slope & pond rim
  const fernAnchors: [number, number, number][] = [
    [-4.4, -1.2, 0.88],
    [-3.6, 0.35, 0.82],
    [0.5, -3.75, 0.84],
    [4.15, -3.4, 0.88],
    [4.4, -1.9, 0.82],
    [5.4, 2.4, 0.85],
    [-5.55, -3.85, 0.86],
    [5.95, -2.95, 0.84],
    [-3.35, -5.25, 0.8],
  ];
  const ferns: FernPlacement[] = fernAnchors.map(([fx, fz, sc], i) => ({
    x: fx,
    y: groundHeightAt(fx, fz),
    z: fz,
    scale: sc,
    rotY: rng() * Math.PI * 2,
    delay: (i / fernAnchors.length) * 0.38,
  }));

  // 4. Flat, low mossy boulders strictly framing the standalone pond edge (NO waterfall cliffs)
  const rocks: RockPlacement[] = [];
  const rockCols = ['#8B8E82', '#7E8275', '#9A9B8E', '#747A6D'];
  const pondRockAngles = [-2.55, -2.18, -1.85, -1.42, -1.05, -0.68, -0.35, 0.08, 0.42, 2.75];
  pondRockAngles.forEach((ang, idx) => {
    const rx = POND_CENTER[0] + Math.cos(ang) * (POND_RX + 0.08 + (idx % 2) * 0.14);
    const rz = POND_CENTER[1] + Math.sin(ang) * (POND_RZ + 0.08 + (idx % 3) * 0.1);
    if (Math.hypot(rx - BRIDGE_ANCHOR.x, rz - BRIDGE_ANCHOR.z) < 0.95) return;
    rocks.push({
      x: rx,
      y: groundHeightAt(rx, rz),
      z: rz,
      sx: 0.42 + (idx % 3) * 0.14,
      sy: 0.14 + (idx % 2) * 0.07,
      sz: 0.36 + (idx % 3) * 0.12,
      rotY: rng() * Math.PI * 2,
      colorHex: rockCols[idx % rockCols.length],
    });
  });

  // Two subtle low accent stones near the foreground path entry & wisteria
  [
    [-3.65, 1.85, 0.46, 0.16, 0.38],
    [-4.85, -0.05, 0.52, 0.19, 0.42],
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

  // 5. Sparse, calm meadow grass tufts (leaving wide open green negative space!)
  const grass: GrassInstanceV2[] = [];
  for (let i = 0; i < grassCount; i++) {
    let x: number;
    let z: number;
    if (i < grassCount * 0.36) {
      const bed = PLANTING_BEDS[i % PLANTING_BEDS.length];
      const ang = rng() * Math.PI * 2;
      const rad = 0.4 + rng() * 0.72;
      x = bed.x + Math.cos(ang) * bed.rx * rad;
      z = bed.z + Math.sin(ang) * bed.rz * rad;
    } else {
      x = (rng() - 0.5) * 16.5;
      z = -6.5 + rng() * 10.2;
    }
    if (isInsideWater(x, z, 0.25)) continue;
    if (isOnPath(x, z, 0.32)) continue;
    // Keep foreground-center open meadow lawn deliberately serene and manicured
    if (x > -1.35 && x < 2.2 && z > -0.6 && z < 2.6 && rng() < 0.72) continue;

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
    const x = (rng() - 0.5) * 14.0;
    const z = -5.5 + rng() * 8.5;
    if (isInsideWater(x, z, 0.25)) continue;
    if (isOnPath(x, z, 0.28)) continue;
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

  // 7. Approved Hero Trees: EXACTLY 2 Sakura, 1 Maple, plus 2 framing outer Black Pines
  const trees: TreePlacement[] = [
    // 2 Sakura_Tree.glb
    { x: 5.6, y: groundHeightAt(5.6, -2.4), z: -2.4, scale: 1.0, rotY: -1.85, species: 'sakura', colors: theme.sakuraColors },
    { x: -5.8, y: groundHeightAt(-5.8, -4.4), z: -4.4, scale: 0.94, rotY: 0.45, species: 'sakura', colors: theme.sakuraColors },
    // 1 Maple_Tree.glb (right backdrop framing House_1 & pond)
    { x: 7.8, y: groundHeightAt(7.8, -5.4), z: -5.4, scale: 0.94, rotY: -0.65, species: 'maple', colors: theme.mapleColors },
    // 2 subtle outer background Japanese Black Pines (niwaki matsu) framing the horizon corners
    { x: -8.4, y: groundHeightAt(-8.4, -7.5), z: -7.5, scale: 0.96, rotY: 0.85, species: 'pine', colors: theme.pineColors },
    { x: 8.5, y: groundHeightAt(8.5, -10.8), z: -10.8, scale: 1.02, rotY: -1.4, species: 'pine', colors: theme.pineColors },
  ];

  // 8. Approved Bamboo: EXACTLY 6 small outer-edge clumps (2.8–3.5m height)
  const bambooSpecs: [number, number, number, number][] = [
    [-9.4, -9.2, 3.25, 0.4],
    [-8.6, -7.8, 2.95, 1.5],
    [-8.6, -2.8, 3.1, 2.6],
    [-9.1, -1.2, 2.8, 0.9],
    [8.8, -2.0, 3.2, 1.8],
    [9.3, -3.8, 3.45, 3.1],
  ];
  const bamboo: BambooCulm[] = bambooSpecs.map(([bx, bz, h, ph], idx) => ({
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

  // 9. Mist-veiled distant hillside forest (sparse, open sky above center ridge & pagoda!)
  const bgTrees: BackgroundHillTree[] = [];
  const bgCount = quality === 'low' ? 12 : 16;
  for (let i = 0; i < bgCount; i++) {
    const x = -20 + (i / (bgCount - 1)) * 40 + (rng() - 0.5) * 1.1;
    // Leave clean sky negative space directly behind the primary Pagoda focal silhouette
    if (x > -6.4 && x < -2.6) continue;
    const z = -14.2 - rng() * 4.2;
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

  // 10. Lily pads & sacred lotus blooms resting on the standalone Koi Pond
  const lilyPads = [
    { x: POND_CENTER[0] - 0.78, z: POND_CENTER[1] - 0.16, scale: 0.28, rotY: 0.6, hasBloom: true },
    { x: POND_CENTER[0] + 0.68, z: POND_CENTER[1] + 0.34, scale: 0.26, rotY: 2.2, hasBloom: true },
    { x: POND_CENTER[0] - 0.18, z: POND_CENTER[1] + 0.62, scale: 0.22, rotY: 4.0, hasBloom: true },
    { x: POND_CENTER[0] + 0.9, z: POND_CENTER[1] - 0.36, scale: 0.24, rotY: 1.4, hasBloom: false },
    { x: POND_CENTER[0] + 1.18, z: POND_CENTER[1] + 0.08, scale: 0.2, rotY: 3.1, hasBloom: false },
    { x: POND_CENTER[0] - 0.48, z: POND_CENTER[1] + 0.38, scale: 0.18, rotY: 5.0, hasBloom: false },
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
