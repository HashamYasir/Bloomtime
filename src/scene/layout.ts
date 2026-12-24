/**
 * Single source of truth for Bloomtime — Lake View landmark positions,
 * collision radii, lake/bridge geometry, leading stepping-stone path, and
 * UI-aware responsive camera framing.
 */

export interface LandmarkFootprint {
  id: string;
  x: number;
  z: number;
  /** Horizontal collision radius (meters) representing visible footprint */
  r: number;
}

/** Wide reflective centerpiece lake framed across the center-foreground */
export const POND_CENTER: [number, number] = [0.4, 0.5];
export const POND_RX = 4.2;
export const POND_RZ = 1.55;

/**
 * Taiko-bashi arched bridge spanning across the center of the wide lake:
 * - Midpoint lies squarely over the water center
 * - Both stone abutments rest solidly on dry land outside the lake padding
 * - Rotation (1.2 rad) aligns naturally with the stepping-stone route toward
 *   the Torii gate and hillside Pagoda
 */
export const BRIDGE_ANCHOR = {
  x: 0.4,
  z: 0.5,
  rotY: 1.2,
  /** Total span scaled to match MODEL_TARGET_HEIGHTS.bridgeSpan */
  span: 4.35,
} as const;

export const PAGODA_ANCHOR = { x: 6.0, z: -9.2, scale: 1.0, rotY: -0.28 } as const;
export const TORII_ANCHOR = { x: 1.9, z: -4.2, rotY: -0.34 } as const;
export const WISTERIA_ANCHOR = { x: 6.8, z: -0.8, rotY: -0.45 } as const;

export const VILLAGE_HOUSES = [
  {
    id: 'tea-shop',
    x: -3.6,
    z: -6.4,
    w: 2.15,
    d: 1.48,
    h: 1.22,
    rotY: 0.24,
    floors: 1,
    isShop: true,
    roofColor: '#4B5660',
  },
  {
    id: 'west-cottage',
    x: -7.6,
    z: -8.4,
    w: 2.05,
    d: 1.42,
    h: 1.16,
    rotY: 0.34,
    floors: 1,
    isShop: false,
    roofColor: '#3E4852',
  },
] as const;

/**
 * One clean leading line of stepping stones curving from foreground lawn
 * (-1.3, 5.4) → near bridge abutment (-0.39, 2.53) → far bridge abutment
 * (1.19, -1.53) → Torii gate (1.9, -4.2) → hillside Pagoda steps (6.0, -9.2).
 */
export const STEPPING_STONES: { x: number; z: number; rx: number; rz: number; rotY: number }[] = [
  // Foreground entry approaching near bridge abutment
  { x: -1.3, z: 5.4, rx: 0.48, rz: 0.35, rotY: 0.16 },
  { x: -1.04, z: 4.5, rx: 0.44, rz: 0.32, rotY: -0.14 },
  { x: -0.78, z: 3.6, rx: 0.43, rz: 0.31, rotY: 0.18 },
  { x: -0.5, z: 2.75, rx: 0.46, rz: 0.34, rotY: -0.08 },
  // Dry-basin stepping stones visible beneath the bridge when lake is dry at dawn
  { x: 0.05, z: 1.38, rx: 0.38, rz: 0.29, rotY: 0.24 },
  { x: 0.4, z: 0.5, rx: 0.4, rz: 0.3, rotY: -0.18 },
  { x: 0.78, z: -0.45, rx: 0.38, rz: 0.29, rotY: 0.12 },
  // Far bridge landing curving through the Torii gate
  { x: 1.24, z: -1.68, rx: 0.45, rz: 0.33, rotY: -0.12 },
  { x: 1.48, z: -2.56, rx: 0.41, rz: 0.3, rotY: 0.15 },
  { x: 1.7, z: -3.4, rx: 0.41, rz: 0.3, rotY: -0.16 },
  { x: 1.9, z: -4.2, rx: 0.47, rz: 0.35, rotY: -0.34 },
  // Ascending trail from Torii up the hill to Pagoda terrace
  { x: 2.52, z: -5.08, rx: 0.41, rz: 0.3, rotY: -0.42 },
  { x: 3.22, z: -5.94, rx: 0.4, rz: 0.29, rotY: -0.28 },
  { x: 3.96, z: -6.82, rx: 0.4, rz: 0.29, rotY: -0.48 },
  { x: 4.72, z: -7.68, rx: 0.42, rz: 0.31, rotY: -0.36 },
];

/** Five stone lanterns tracing the route from foreground guide light to the pagoda */
export const LANTERN_SPOTS: { x: number; z: number; scale: number; isReward: boolean }[] = [
  { x: -2.05, z: 4.15, scale: 0.94, isReward: true },
  { x: -1.4, z: 2.35, scale: 0.9, isReward: true },
  { x: 2.5, z: -2.55, scale: 0.9, isReward: true },
  { x: 3.65, z: -4.85, scale: 0.88, isReward: false },
  { x: 4.65, z: -6.9, scale: 0.86, isReward: false },
];

export const HERO_TREE_ANCHORS = [
  { id: 'sakura-hero', x: -5.6, z: 0.4, scale: 1.3, rotY: 0.45, species: 'sakura' as const, r: 1.4 },
  { id: 'maple-east', x: 8.6, z: -4.4, scale: 1.02, rotY: -0.65, species: 'maple' as const, r: 1.3 },
  { id: 'sakura-valley', x: 1.8, z: -10.8, scale: 0.94, rotY: -1.4, species: 'sakura' as const, r: 1.25 },
  { id: 'pine-west', x: -9.8, z: -4.8, scale: 1.04, rotY: 0.8, species: 'pine' as const, r: 1.15 },
  { id: 'pine-east', x: 10.6, z: -10.8, scale: 1.1, rotY: -1.35, species: 'pine' as const, r: 1.15 },
] as const;

export const BAMBOO_CLUMP_SPECS: readonly [number, number, number, number][] = [
  [-10.4, -8.8, 3.25, 0.4],
  [-9.6, -1.6, 3.0, 1.5],
  [-8.8, 2.2, 2.75, 2.6],
  [9.6, -1.2, 3.1, 0.9],
  [10.4, -5.8, 3.35, 1.8],
  [9.8, -8.6, 3.15, 3.1],
];

/** Canonical non-overlapping footprint list tested by layout.test.ts */
export const LANDMARK_FOOTPRINTS: readonly LandmarkFootprint[] = [
  { id: 'pagoda', x: PAGODA_ANCHOR.x, z: PAGODA_ANCHOR.z, r: 1.75 },
  { id: 'torii', x: TORII_ANCHOR.x, z: TORII_ANCHOR.z, r: 1.2 },
  { id: 'wisteria', x: WISTERIA_ANCHOR.x, z: WISTERIA_ANCHOR.z, r: 1.25 },
  { id: 'tea-shop', x: VILLAGE_HOUSES[0].x, z: VILLAGE_HOUSES[0].z, r: 1.35 },
  { id: 'west-cottage', x: VILLAGE_HOUSES[1].x, z: VILLAGE_HOUSES[1].z, r: 1.35 },
  { id: 'pond', x: POND_CENTER[0], z: POND_CENTER[1], r: 1.35 },
  ...HERO_TREE_ANCHORS.map((t) => ({ id: t.id, x: t.x, z: t.z, r: t.r })),
  ...LANTERN_SPOTS.map((l, idx) => ({ id: `lantern-${idx}`, x: l.x, z: l.z, r: 0.42 })),
];

export function isPointInsidePond(x: number, z: number, pad = 0.15): boolean {
  const pdx = (x - POND_CENTER[0]) / (POND_RX + pad);
  const pdz = (z - POND_CENTER[1]) / (POND_RZ + pad);
  return Math.hypot(pdx, pdz) < 1;
}

/**
 * Returns the bridge midpoint and both stone abutment endpoints in world XZ
 * coordinates based on `BRIDGE_ANCHOR.rotY` (Bridge.glb long axis is local X).
 */
export function getBridgeEndpoints(): {
  start: [number, number];
  mid: [number, number];
  end: [number, number];
} {
  const half = BRIDGE_ANCHOR.span * 0.5;
  const dx = Math.cos(BRIDGE_ANCHOR.rotY) * half;
  const dz = -Math.sin(BRIDGE_ANCHOR.rotY) * half;
  return {
    start: [BRIDGE_ANCHOR.x - dx, BRIDGE_ANCHOR.z - dz],
    mid: [BRIDGE_ANCHOR.x, BRIDGE_ANCHOR.z],
    end: [BRIDGE_ANCHOR.x + dx, BRIDGE_ANCHOR.z + dz],
  };
}

/**
 * Checks all landmark pairs for horizontal overlap. Bridge intentionally spans
 * the lake so it is excluded from lake collision.
 */
export function findLandmarkOverlaps(
  landmarks: readonly LandmarkFootprint[] = LANDMARK_FOOTPRINTS,
): Array<[string, string, number]> {
  const overlaps: Array<[string, string, number]> = [];
  for (let i = 0; i < landmarks.length; i++) {
    for (let j = i + 1; j < landmarks.length; j++) {
      const a = landmarks[i];
      const b = landmarks[j];
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      const minDist = a.r + b.r;
      if (dist < minDist - 0.001) {
        overlaps.push([a.id, b.id, minDist - dist]);
      }
    }
  }
  return overlaps;
}

export interface CameraFraming {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

/**
 * Primary hero composition bounds kept unobstructed by UI:
 * - Desktop captures full hero sakura (-5.6), lake, bridge, torii, tea shop,
 *   wisteria, and full pagoda roof tip on the right hill (6, -9.2, y~6.3).
 * - Portrait stacks foreground lake → bridge → torii → pagoda roof cleanly.
 */
const HERO_BOUNDS_DESKTOP = {
  minX: -7.8,
  maxX: 8.6,
  minY: -0.25,
  maxY: 6.5,
  minZ: -10.8,
  maxZ: 3.6,
} as const;

const HERO_BOUNDS_PORTRAIT = {
  minX: -4.2,
  maxX: 7.4,
  minY: -0.35,
  maxY: 6.8,
  minZ: -10.4,
  maxZ: 4.0,
} as const;

/**
 * Computes a calm fixed-angle camera fitted mathematically to Lake View hero
 * bounds inside the open frame left clear by ControlDock across desktop,
 * ultrawide, tablet, portrait phone, and landscape phone viewports.
 */
export function computeCameraFraming(width: number, height: number): CameraFraming {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = Math.max(0.4, safeW / safeH);
  const isPortrait = aspect < 0.85;
  const isShortLandscape = safeH < 520 && aspect > 1.35;

  const bounds = isPortrait ? HERO_BOUNDS_PORTRAIT : HERO_BOUNDS_DESKTOP;
  const fov = isPortrait ? 46 : isShortLandscape ? 40 : 39;
  const vFovRad = (fov * Math.PI) / 180;
  const tanV = Math.tan(vFovRad * 0.5);
  const tanH = tanV * aspect;

  // Portion of viewport left free by bottom-left card / mobile bottom sheet
  const freeHeightFraction = isPortrait ? 0.62 : isShortLandscape ? 0.86 : 0.78;
  const freeWidthFraction = isShortLandscape ? 0.72 : 0.92;

  const halfSpanX = (bounds.maxX - bounds.minX) * 0.5;
  const halfSpanY = (bounds.maxY - bounds.minY) * 0.5;
  const centerX = isPortrait ? 1.85 : isShortLandscape ? -0.6 : 0.6;
  const centerZ = isPortrait ? -2.8 : -3.4;

  const distForWidth = halfSpanX / (tanH * freeWidthFraction);
  const distForHeight = halfSpanY / (tanV * freeHeightFraction);
  const dist = Math.min(31, Math.max(16.2, Math.max(distForWidth, distForHeight) * 0.92));

  // Shift look-at slightly down so pagoda roof tip breathes with sky margin above
  // and foreground lake/stepping stones sit clearly above the bottom card edge.
  const targetY = isPortrait ? 0.85 : isShortLandscape ? 1.45 : 1.15;
  const targetX = isPortrait ? 2.15 : isShortLandscape ? 1.8 : 0.8;
  const targetZ = isPortrait ? -3.4 : -3.2;

  const camX = isPortrait ? -0.35 : isShortLandscape ? 0.6 : -0.35;
  const camY = isPortrait ? 4.35 + (dist - 19) * 0.1 : isShortLandscape ? 3.55 : 4.05;
  const camZ = centerZ + dist;

  return {
    position: [camX, camY, Math.max(14.0, camZ)],
    target: [targetX, targetY, targetZ],
    fov,
  };
}
