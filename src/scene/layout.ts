/**
 * Single source of truth for Bloomtime garden landmark positions, collision
 * radii, pond/bridge geometry, and UI-aware responsive camera framing.
 */

export interface LandmarkFootprint {
  id: string;
  x: number;
  z: number;
  /** Horizontal collision radius (meters) representing visible footprint */
  r: number;
}

export const POND_CENTER: [number, number] = [2.1, -2.1];
export const POND_RX = 1.95;
export const POND_RZ = 1.18;

/**
 * Taiko-bashi arched bridge spanning across the western half of the pond:
 * - Midpoint lies squarely inside the water ellipse
 * - Both stone abutments rest solidly on dry land outside the pond padding
 */
export const BRIDGE_ANCHOR = {
  x: 1.5,
  z: -2.1,
  rotY: 0.92,
  /** Total span scaled to match MODEL_TARGET_HEIGHTS.bridgeSpan */
  span: 3.6,
} as const;

export const PAGODA_ANCHOR = { x: -5.6, z: -9.8, scale: 1.0, rotY: 0.2 } as const;
export const TORII_ANCHOR = { x: -0.9, z: -4.4, rotY: 0.04 } as const;
export const WISTERIA_ANCHOR = { x: -4.8, z: -0.4, rotY: 0.26 } as const;

export const VILLAGE_HOUSES = [
  {
    id: 'tea-shop',
    x: 4.5,
    z: -7.2,
    w: 2.15,
    d: 1.48,
    h: 1.22,
    rotY: -0.18,
    floors: 1,
    isShop: true,
    roofColor: '#4B5660',
  },
  {
    id: 'east-cottage',
    x: 8.6,
    z: -8.6,
    w: 2.05,
    d: 1.42,
    h: 1.16,
    rotY: -0.34,
    floors: 1,
    isShop: false,
    roofColor: '#3E4852',
  },
] as const;

/**
 * Stepping-stone pathway visibly curving from the foreground lawn up through
 * the Torii gate toward the distant valley saddle, plus 1 spur stone leading
 * onto the front-left bridge abutment.
 */
export const STEPPING_STONES: { x: number; z: number; rx: number; rz: number; rotY: number }[] = [
  { x: -1.65, z: 2.8, rx: 0.42, rz: 0.31, rotY: 0.14 },
  { x: -1.35, z: 1.75, rx: 0.39, rz: 0.29, rotY: -0.16 },
  { x: -1.12, z: 0.72, rx: 0.37, rz: 0.28, rotY: 0.2 },
  { x: -0.95, z: -0.35, rx: 0.37, rz: 0.27, rotY: -0.12 },
  { x: -0.9, z: -1.42, rx: 0.36, rz: 0.27, rotY: 0.18 },
  { x: -0.9, z: -2.45, rx: 0.36, rz: 0.27, rotY: -0.15 },
  { x: -0.9, z: -3.45, rx: 0.38, rz: 0.28, rotY: 0.1 },
  { x: -0.9, z: -4.4, rx: 0.42, rz: 0.31, rotY: 0.04 },
  { x: -0.65, z: -5.45, rx: 0.36, rz: 0.27, rotY: -0.18 },
  // Gentle spur stepping straight toward the front-left bridge abutment (0.41, -0.67)
  { x: -0.15, z: -0.58, rx: 0.35, rz: 0.26, rotY: 0.34 },
];

/** Four sculpted stone lanterns framing the path, pergola, pond shore & torii */
export const LANTERN_SPOTS: { x: number; z: number; scale: number; isReward: boolean }[] = [
  { x: -2.35, z: 1.2, scale: 0.9, isReward: true },
  { x: -2.0, z: -2.2, scale: 0.92, isReward: true },
  { x: 4.55, z: -1.25, scale: 0.9, isReward: true },
  { x: -2.55, z: -4.45, scale: 0.88, isReward: false },
];

export const HERO_TREE_ANCHORS = [
  { id: 'sakura-east', x: 6.3, z: -1.8, scale: 1.0, rotY: -1.85, species: 'sakura' as const, r: 1.25 },
  { id: 'sakura-west', x: -6.8, z: -4.6, scale: 0.94, rotY: 0.45, species: 'sakura' as const, r: 1.25 },
  { id: 'maple-east', x: 8.8, z: -4.0, scale: 0.94, rotY: -0.65, species: 'maple' as const, r: 1.25 },
  { id: 'pine-west', x: -9.0, z: -8.0, scale: 0.96, rotY: 0.85, species: 'pine' as const, r: 1.1 },
  { id: 'pine-east', x: 10.6, z: -11.4, scale: 1.02, rotY: -1.4, species: 'pine' as const, r: 1.1 },
] as const;

export const BAMBOO_CLUMP_SPECS: readonly [number, number, number, number][] = [
  [-9.8, -9.8, 3.25, 0.4],
  [-9.2, -6.4, 2.95, 1.5],
  [-8.6, -2.2, 3.1, 2.6],
  [-8.8, 0.2, 2.8, 0.9],
  [9.4, -1.6, 3.2, 1.8],
  [10.2, -3.4, 3.45, 3.1],
];

/** Canonical non-overlapping footprint list tested by layout.test.ts */
export const LANDMARK_FOOTPRINTS: readonly LandmarkFootprint[] = [
  { id: 'pagoda', x: PAGODA_ANCHOR.x, z: PAGODA_ANCHOR.z, r: 1.75 },
  { id: 'torii', x: TORII_ANCHOR.x, z: TORII_ANCHOR.z, r: 1.2 },
  { id: 'wisteria', x: WISTERIA_ANCHOR.x, z: WISTERIA_ANCHOR.z, r: 1.25 },
  { id: 'tea-shop', x: VILLAGE_HOUSES[0].x, z: VILLAGE_HOUSES[0].z, r: 1.35 },
  { id: 'east-cottage', x: VILLAGE_HOUSES[1].x, z: VILLAGE_HOUSES[1].z, r: 1.35 },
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
 * the pond so it is excluded from pond collision; lanterns may sit beside the
 * outer edge of the pond ellipse without overlapping its core center.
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
 * Primary hero composition bounding box that must stay clearly visible inside
 * the viewport region left unobstructed by the UI card.
 */
const HERO_BOUNDS = {
  minX: -7.4,
  maxX: 7.4,
  minY: -0.2,
  maxY: 5.4,
  minZ: -10.8,
  maxZ: 1.5,
} as const;

/**
 * Computes a calm fixed-angle camera fitted mathematically to HERO_BOUNDS
 * inside the free area left clear by ControlDock across desktop, ultrawide,
 * tablet, portrait phone, and landscape phone viewports.
 */
export function computeCameraFraming(width: number, height: number): CameraFraming {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = Math.max(0.4, safeW / safeH);
  const isPortrait = aspect < 0.85;
  const isShortLandscape = safeH < 520 && aspect > 1.35;

  const fov = isPortrait ? 44 : 38;
  const vFovRad = (fov * Math.PI) / 180;
  const tanV = Math.tan(vFovRad * 0.5);
  const tanH = tanV * aspect;

  // Portion of viewport left free by ControlDock
  const freeHeightFraction = isPortrait ? 0.65 : isShortLandscape ? 0.9 : 0.78;
  const freeWidthFraction = isShortLandscape ? 0.72 : 0.92;

  const halfSpanX = (HERO_BOUNDS.maxX - HERO_BOUNDS.minX) * 0.5;
  const halfSpanY = (HERO_BOUNDS.maxY - HERO_BOUNDS.minY) * 0.5;
  const centerX = isShortLandscape ? -1.4 : isPortrait ? -0.1 : 0.15;
  const centerZ = -4.2;

  const distForWidth = halfSpanX / (tanH * freeWidthFraction);
  const distForHeight = halfSpanY / (tanV * freeHeightFraction);
  const dist = Math.min(28, Math.max(15.2, Math.max(distForWidth, distForHeight) * 0.88));

  // Shift look-at target slightly downward when UI occupies the bottom edge so
  // the garden sits comfortably in the upper open frame above the card.
  const targetY = isPortrait ? -0.55 : isShortLandscape ? 1.15 : 0.72;
  const targetX = isShortLandscape ? 1.25 : centerX;
  const targetZ = isPortrait ? -3.0 : -3.9;

  const camY = isPortrait ? 4.8 + (dist - 18) * 0.14 : isShortLandscape ? 3.55 : 4.15;
  const camZ = centerZ + dist;

  return {
    position: [isShortLandscape ? 1.4 : 0.25, camY, Math.max(13.2, camZ)],
    target: [targetX, targetY, targetZ],
    fov,
  };
}
