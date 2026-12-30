import type { QualityTier } from '../utils/detectSoftwareGl';
import {
  BRIDGE_ANCHOR,
  LANTERN_SPOTS,
  POND_CENTER,
  POND_RX,
  POND_RZ,
  VILLAGE_HOUSES,
  WISTERIA_ANCHOR,
} from './layout.ts';
import { basinNormalizedDist, createSeededRng } from './terrain.ts';

/**
 * Single source of truth for Living Garden placement anchors, quality budgets,
 * wildlife activity scheduling, shishi-odoshi irregular timing, and moonlit
 * break floating lantern drift mathematics. Pure module (zero Three.js imports)
 * so it can be deterministically unit-tested in Node.
 */

// ---------------------------------------------------------------------------
// Quality Caps & Wildlife Limits
// ---------------------------------------------------------------------------

export interface LivingGardenLimits {
  maxSparrows: number;
  maxAnimatedWildlife: number;
  maxFloatingLanterns: number;
  hydrangeaCount: number;
  fernCount: number;
  leafClusterCount: number;
  mushroomCount: number;
  reedExtraCount: number;
  fenceCount: number;
  benchCount: number;
  showBothWadingBirds: boolean;
  secondaryMotion: boolean;
}

export function getLivingGardenLimits(quality: QualityTier): LivingGardenLimits {
  if (quality === 'low') {
    return {
      maxSparrows: 1,
      maxAnimatedWildlife: 2,
      maxFloatingLanterns: 2,
      hydrangeaCount: 5,
      fernCount: 10,
      leafClusterCount: 36,
      mushroomCount: 14,
      reedExtraCount: 8,
      fenceCount: 3,
      benchCount: 1,
      showBothWadingBirds: false,
      secondaryMotion: false,
    };
  }
  if (quality === 'medium') {
    return {
      maxSparrows: 2,
      maxAnimatedWildlife: 3,
      maxFloatingLanterns: 3,
      hydrangeaCount: 7,
      fernCount: 16,
      leafClusterCount: 68,
      mushroomCount: 22,
      reedExtraCount: 14,
      fenceCount: 4,
      benchCount: 2,
      showBothWadingBirds: true,
      secondaryMotion: true,
    };
  }
  return {
    maxSparrows: 3,
    maxAnimatedWildlife: 5,
    maxFloatingLanterns: 5,
    hydrangeaCount: 9,
    fernCount: 24,
    leafClusterCount: 110,
    mushroomCount: 32,
    reedExtraCount: 20,
    fenceCount: 5,
    benchCount: 2,
    showBothWadingBirds: true,
    secondaryMotion: true,
  };
}

// ---------------------------------------------------------------------------
// Curated Environmental Anchors (Areas A–F)
// ---------------------------------------------------------------------------

export const FOUNTAIN_ANCHOR = {
  x: -2.55,
  z: -0.92,
  rotY: 0.42,
} as const;

export const DOCK_ANCHOR = {
  x: 3.55,
  z: -0.58,
  rotY: -0.52,
  width: 0.88,
  length: 1.42,
  deckOffsetY: 0.14, // height above POND_MAX_SURFACE_Y
} as const;

/** Positions of the wooden dock support posts so koi steer around them cleanly. */
export function getDockPostPositions(): Array<[number, number]> {
  const cosR = Math.cos(DOCK_ANCHOR.rotY);
  const sinR = Math.sin(DOCK_ANCHOR.rotY);
  const hw = DOCK_ANCHOR.width * 0.42;
  const localPosts: Array<[number, number]> = [
    [-hw, 0.56],
    [hw, 0.56],
    [-hw, -0.18],
    [hw, -0.18],
  ];
  return localPosts.map(([lx, lz]) => [
    DOCK_ANCHOR.x + lx * cosR + lz * sinR,
    DOCK_ANCHOR.z - lx * sinR + lz * cosR,
  ]);
}

export const EGRET_ANCHOR = {
  x: -3.12,
  z: 0.24,
  rotY: 1.38,
} as const;

export const HERON_ANCHOR = {
  /** Stands near outer corner of the wooden dock on east shore (>6.5m from egret) */
  x: DOCK_ANCHOR.x - Math.sin(DOCK_ANCHOR.rotY) * 0.42,
  z: DOCK_ANCHOR.z + Math.cos(DOCK_ANCHOR.rotY) * 0.42,
  rotY: -2.05,
} as const;

export const ANGEL_STATUE_ANCHOR = {
  x: -7.15,
  z: -2.45,
  rotY: 0.56,
} as const;

export const RABBIT_SPOTS: readonly { x: number; z: number; rotY: number }[] = [
  { x: -4.55, z: 2.28, rotY: 0.92 },
  { x: 6.45, z: -1.85, rotY: -1.15 },
];

export const BENCH_ANCHORS: readonly { x: number; z: number; rotY: number }[] = [
  { x: -5.25, z: 1.92, rotY: 0.58 },
  { x: 5.95, z: 1.12, rotY: -0.92 },
];

export const FENCE_ANCHORS: readonly { x: number; z: number; rotY: number; length: number }[] = [
  { x: -6.35, z: -5.25, rotY: 0.28, length: 1.75 },
  { x: -8.15, z: -6.55, rotY: 0.56, length: 1.6 },
  { x: 6.45, z: -5.75, rotY: -0.45, length: 1.85 },
  { x: 7.65, z: -3.15, rotY: -1.12, length: 1.65 },
  { x: -6.75, z: 3.45, rotY: 0.72, length: 1.55 },
];

export const SIGNPOST_ANCHORS: readonly { x: number; z: number; rotY: number; arms: number }[] = [
  { x: -1.55, z: -2.95, rotY: 0.42, arms: 2 },
  { x: 4.42, z: -2.92, rotY: -0.48, arms: 1 },
];

export const HYDRANGEA_ANCHORS: readonly {
  x: number;
  z: number;
  scale: number;
  hue: 'blue' | 'lavender' | 'pink' | 'cream';
  start: number;
}[] = [
  { x: -4.95, z: -5.65, scale: 0.96, hue: 'blue', start: 0.22 },
  { x: -2.15, z: -6.55, scale: 0.9, hue: 'lavender', start: 0.28 },
  { x: -6.15, z: 1.52, scale: 1.0, hue: 'pink', start: 0.34 },
  { x: 5.55, z: 1.68, scale: 0.94, hue: 'blue', start: 0.38 },
  { x: 7.45, z: -1.55, scale: 0.92, hue: 'lavender', start: 0.44 },
  { x: 4.95, z: -3.65, scale: 0.88, hue: 'cream', start: 0.48 },
  { x: -5.85, z: -1.95, scale: 0.86, hue: 'blue', start: 0.52 },
  { x: 3.65, z: -5.65, scale: 0.84, hue: 'pink', start: 0.56 },
  { x: -7.15, z: -2.65, scale: 0.82, hue: 'cream', start: 0.6 },
];

export const STUMP_ANCHORS: readonly { x: number; z: number; radius: number; height: number; rotY: number }[] = [
  { x: -7.45, z: -2.95, radius: 0.28, height: 0.34, rotY: 0.4 },
  { x: 8.15, z: -6.75, radius: 0.3, height: 0.38, rotY: 1.6 },
  { x: -4.85, z: -9.65, radius: 0.26, height: 0.32, rotY: 2.5 },
];

export const LOG_ANCHORS: readonly { x: number; z: number; length: number; radius: number; rotY: number }[] = [
  { x: -8.35, z: 0.72, length: 1.55, radius: 0.14, rotY: 0.58 },
  { x: 7.95, z: -1.95, length: 1.42, radius: 0.13, rotY: -0.44 },
];

export const DEER_WAYPOINTS: readonly { x: number; z: number }[] = [
  { x: -3.2, z: -10.8 },
  { x: -1.1, z: -10.2 },
  { x: 0.65, z: -10.6 },
  { x: -1.4, z: -11.0 },
];

export interface SparrowPerch {
  id: string;
  surface: 'fence' | 'signpost' | 'tea-roof' | 'stump' | 'lantern' | 'wisteria';
  x: number;
  yOffset: number; // height added above groundHeightAt(x, z)
  z: number;
  rotY: number;
}

export const SPARROW_PERCHES: readonly SparrowPerch[] = [
  {
    id: 'fence-west',
    surface: 'fence',
    x: FENCE_ANCHORS[0].x,
    yOffset: 0.92,
    z: FENCE_ANCHORS[0].z,
    rotY: 0.52,
  },
  {
    id: 'signpost-west',
    surface: 'signpost',
    x: SIGNPOST_ANCHORS[0].x,
    yOffset: 1.02,
    z: SIGNPOST_ANCHORS[0].z,
    rotY: 0.45,
  },
  {
    id: 'stump-west',
    surface: 'stump',
    x: STUMP_ANCHORS[0].x,
    yOffset: STUMP_ANCHORS[0].height - 0.04,
    z: STUMP_ANCHORS[0].z,
    rotY: 0.95,
  },
  {
    id: 'lantern-fg',
    surface: 'lantern',
    x: LANTERN_SPOTS[1].x,
    yOffset: 0.84,
    z: LANTERN_SPOTS[1].z,
    rotY: 0.85,
  },
  {
    id: 'tea-roof',
    surface: 'tea-roof',
    x: VILLAGE_HOUSES[0].x + 0.35,
    yOffset: 1.56,
    z: VILLAGE_HOUSES[0].z + 0.65,
    rotY: 0.24,
  },
  {
    id: 'wisteria-beam',
    surface: 'wisteria',
    x: WISTERIA_ANCHOR.x - 0.55,
    yOffset: 1.76,
    z: WISTERIA_ANCHOR.z + 0.45,
    rotY: -0.75,
  },
];

// ---------------------------------------------------------------------------
// Shishi-Odoshi Natural Irregular Cycle (35–75 seconds)
// ---------------------------------------------------------------------------

export interface ShishiOdoshiSample {
  /** Tube tilt angle around pivot in radians (0 = resting, >0 = tipping forward into basin) */
  angleRad: number;
  /** [0..1] fill level inside tube */
  fill: number;
  /** [0..1] water pouring stream opacity leaving mouth into basin */
  pourOpacity: number;
  /** True on the single frame crossing the stone knock contact */
  knockTriggered: boolean;
  /** [0..1] expanding ripple phase inside stone basin */
  basinRipple: number;
  cycleDurationSec: number;
}

export function getShishiOdoshiCycleDuration(seed: number, cycleIndex: number): number {
  const rng = createSeededRng((seed ^ 0x51f1a) + cycleIndex * 7919);
  return 35 + rng() * 40; // Strictly irregular 35–75s cycle
}

export function sampleShishiOdoshiCycle(
  localTimeSec: number,
  prevLocalTimeSec: number,
  cycleDurationSec: number,
): ShishiOdoshiSample {
  const dur = Math.max(35, Math.min(75, cycleDurationSec));
  const t = ((localTimeSec % dur) + dur) % dur;
  const pt = ((prevLocalTimeSec % dur) + dur) % dur;

  const restTilt = -0.22; // back end heavy, resting gently against back stone
  const tipTilt = 0.52; // tilted forward pouring into tsukubai basin
  const fillEnd = dur - 4.2;
  const tipDownEnd = dur - 2.6;
  const emptyHoldEnd = dur - 1.5;
  const returnEnd = dur - 0.65;

  let angleRad = restTilt;
  let fill = 0;
  let pourOpacity = 0;
  let basinRipple = 0;

  if (t < fillEnd) {
    fill = Math.min(1, t / fillEnd);
    // Tube subtly grows heavier in last 15% of fill
    const droop = Math.max(0, (fill - 0.85) / 0.15);
    angleRad = restTilt + droop * droop * 0.08;
    pourOpacity = 0;
    basinRipple = 0;
  } else if (t < tipDownEnd) {
    const u = (t - fillEnd) / (tipDownEnd - fillEnd);
    const e = u * u * (3 - 2 * u);
    fill = 1 - u * 0.45;
    angleRad = restTilt + 0.08 + e * (tipTilt - restTilt - 0.08);
    pourOpacity = Math.sin(u * Math.PI * 0.85);
    basinRipple = Math.min(1, u * 0.85);
  } else if (t < emptyHoldEnd) {
    const u = (t - tipDownEnd) / (emptyHoldEnd - tipDownEnd);
    fill = (1 - u) * 0.55;
    angleRad = tipTilt;
    pourOpacity = 1 - u;
    basinRipple = 0.5 + u * 0.5;
  } else if (t < returnEnd) {
    const u = (t - emptyHoldEnd) / (returnEnd - emptyHoldEnd);
    const e = u * u; // accelerating drop back onto striking stone
    fill = 0;
    angleRad = tipTilt + e * (restTilt - tipTilt);
    pourOpacity = 0;
    basinRipple = Math.max(0, 1 - u * 1.4);
  } else {
    // Tiny damped wooden bounce against striking stone
    const u = (t - returnEnd) / (dur - returnEnd);
    const bounce = Math.sin(u * Math.PI * 2.2) * Math.exp(-u * 6.5) * 0.045;
    angleRad = restTilt + bounce;
    fill = 0;
    pourOpacity = 0;
    basinRipple = 0;
  }

  const knockTriggered = pt < returnEnd && t >= returnEnd;

  return {
    angleRad,
    fill,
    pourOpacity: Math.max(0, Math.min(1, pourOpacity)),
    knockTriggered,
    basinRipple: Math.max(0, Math.min(1, basinRipple)),
    cycleDurationSec: dur,
  };
}

// ---------------------------------------------------------------------------
// Moonlit Break Floating Lanterns (Tōrō Nagashi) — Safe Water Bounds
// ---------------------------------------------------------------------------

export interface FloatingLanternSpec {
  id: number;
  baseAngle: number;
  radiusX: number;
  radiusZ: number;
  driftSpeed: number;
  bobPhase: number;
  side: -1 | 1;
}

export function buildFloatingLanternSpecs(seed: number, maxCount: number): FloatingLanternSpec[] {
  const rng = createSeededRng(seed + 4441);
  // Curated open-water spots strictly separated from shoreline, bridge & dock
  const candidates: Array<{ x: number; z: number; side: -1 | 1 }> = [
    { x: POND_CENTER[0] - 1.95, z: POND_CENTER[1] + 0.18, side: -1 },
    { x: POND_CENTER[0] + 1.85, z: POND_CENTER[1] + 0.34, side: 1 },
    { x: POND_CENTER[0] - 1.25, z: POND_CENTER[1] - 0.32, side: -1 },
    { x: POND_CENTER[0] + 2.55, z: POND_CENTER[1] - 0.08, side: 1 },
    { x: POND_CENTER[0] - 2.65, z: POND_CENTER[1] - 0.25, side: -1 },
  ];

  const out: FloatingLanternSpec[] = [];
  for (let i = 0; i < Math.min(maxCount, candidates.length); i++) {
    const c = candidates[i];
    out.push({
      id: i,
      baseAngle: Math.atan2(c.z - POND_CENTER[1], c.x - POND_CENTER[0]),
      radiusX: Math.abs(c.x - POND_CENTER[0]),
      radiusZ: Math.abs(c.z - POND_CENTER[1]),
      driftSpeed: 0.045 + rng() * 0.025,
      bobPhase: rng() * Math.PI * 2,
      side: c.side,
    });
  }
  return out;
}

export function sampleFloatingLanternPosition(
  spec: FloatingLanternSpec,
  timeSec: number,
  out: { x: number; z: number; rotY: number; bobY: number },
): void {
  const sideCenterX = POND_CENTER[0] + spec.side * 2.15;
  const sideCenterZ = POND_CENTER[1] + (spec.side < 0 ? 0.48 : 0.36);
  const phase = timeSec * spec.driftSpeed + spec.bobPhase;

  let x = sideCenterX + Math.cos(phase) * (0.36 + (spec.id % 2) * 0.16);
  let z = sideCenterZ + Math.sin(phase * 1.35) * (0.22 + (spec.id % 3) * 0.06);

  // Stay strictly away from bridge corridor center
  const minDistFromBridge = 1.25;
  if (Math.abs(x - BRIDGE_ANCHOR.x) < minDistFromBridge) {
    x = BRIDGE_ANCHOR.x + spec.side * minDistFromBridge;
  }

  // Clamp inside open water ellipse (basinNormalizedDist <= 0.78)
  const nDist = basinNormalizedDist(x, z);
  if (nDist > 0.78) {
    const pull = 0.76 / nDist;
    x = POND_CENTER[0] + (x - POND_CENTER[0]) * pull;
    z = POND_CENTER[1] + (z - POND_CENTER[1]) * pull;
  }

  // Also avoid the wooden dock outer corner on east side
  const dxDock = x - DOCK_ANCHOR.x;
  const dzDock = z - DOCK_ANCHOR.z;
  const distDock = Math.hypot(dxDock, dzDock);
  if (distDock < 1.1) {
    const push = 1.1 / Math.max(0.01, distDock);
    x = DOCK_ANCHOR.x + dxDock * push;
    z = DOCK_ANCHOR.z + dzDock * push;
  }

  out.x = x;
  out.z = z;
  out.rotY = Math.sin(timeSec * 0.22 + spec.bobPhase) * 0.35;
  out.bobY = Math.sin(timeSec * 1.45 + spec.bobPhase) * 0.008;
}

// ---------------------------------------------------------------------------
// Deer Rare Visit Schedule (Long Stillness / Grazing / Rare Walk)
// ---------------------------------------------------------------------------

export type DeerActivityState = 'hidden' | 'idle' | 'grazing' | 'walking';

export interface DeerScheduleSample {
  state: DeerActivityState;
  x: number;
  z: number;
  rotY: number;
  visibility: number; // 0..1 smooth fade/emergence
  walkSpeedFactor: number;
}

export function sampleDeerSchedule(
  timeSec: number,
  gardenProgress: number,
  isBreakMode: boolean,
  allowWalking: boolean,
): DeerScheduleSample {
  if (isBreakMode || gardenProgress < 0.62) {
    return {
      state: 'hidden',
      x: DEER_WAYPOINTS[0].x,
      z: DEER_WAYPOINTS[0].z,
      rotY: 1.1,
      visibility: 0,
      walkSpeedFactor: 0,
    };
  }

  const emerge = Math.min(1, (gardenProgress - 0.62) / 0.14);
  // Slow 96-second rare visit cycle: mostly grazing/idle or tucked back at tree line
  const cyc = ((timeSec % 96) + 96) % 96;

  if (!allowWalking) {
    // Low quality / static fallback: stand peacefully grazing at viewpoint 1
    const vis = emerge * (cyc < 72 ? 1 : Math.max(0, 1 - (cyc - 72) / 10));
    return {
      state: cyc % 26 < 14 ? 'grazing' : 'idle',
      x: DEER_WAYPOINTS[1].x,
      z: DEER_WAYPOINTS[1].z,
      rotY: 0.72,
      visibility: vis,
      walkSpeedFactor: 0,
    };
  }

  const p0 = DEER_WAYPOINTS[0];
  const p1 = DEER_WAYPOINTS[1];
  const p2 = DEER_WAYPOINTS[2];

  if (cyc < 10) {
    // Slowly emerge walking from west trees
    const u = cyc / 10;
    const x = p0.x + (p1.x - p0.x) * u;
    const z = p0.z + (p1.z - p0.z) * u;
    return {
      state: 'walking',
      x,
      z,
      rotY: Math.atan2(p1.x - p0.x, p1.z - p0.z),
      visibility: emerge * Math.min(1, u * 2.2),
      walkSpeedFactor: 0.68,
    };
  }
  if (cyc < 34) {
    return {
      state: 'grazing',
      x: p1.x,
      z: p1.z,
      rotY: 0.62,
      visibility: emerge,
      walkSpeedFactor: 0,
    };
  }
  if (cyc < 48) {
    return {
      state: 'idle',
      x: p1.x,
      z: p1.z,
      rotY: 0.34,
      visibility: emerge,
      walkSpeedFactor: 0,
    };
  }
  if (cyc < 60) {
    // Slow stroll slightly east
    const u = (cyc - 48) / 12;
    const x = p1.x + (p2.x - p1.x) * u;
    const z = p1.z + (p2.z - p1.z) * u;
    return {
      state: 'walking',
      x,
      z,
      rotY: Math.atan2(p2.x - p1.x, p2.z - p1.z),
      visibility: emerge,
      walkSpeedFactor: 0.62,
    };
  }
  if (cyc < 78) {
    return {
      state: 'idle',
      x: p2.x,
      z: p2.z,
      rotY: -0.22,
      visibility: emerge,
      walkSpeedFactor: 0,
    };
  }
  // Return quietly back behind trees
  const u = Math.min(1, (cyc - 78) / 14);
  const x = p2.x + (p0.x - p2.x) * u;
  const z = p2.z + (p0.z - p2.z) * u;
  return {
    state: 'walking',
    x,
    z,
    rotY: Math.atan2(p0.x - p2.x, p0.z - p2.z),
    visibility: emerge * Math.max(0, 1 - Math.max(0, u - 0.5) * 2),
    walkSpeedFactor: 0.72,
  };
}

// Sanity-exported pond constants for tests
export { POND_CENTER, POND_RX, POND_RZ };
