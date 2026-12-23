import {
  LANDMARK_FOOTPRINTS,
  STEPPING_STONES,
  isPointInsidePond,
} from './layout.ts';

export type KeepsakeKind = 'flower-tuft' | 'mini-lantern' | 'mini-shrub';

export interface GardenKeepsake {
  id: string;
  index: number;
  kind: KeepsakeKind;
  x: number;
  z: number;
  rotY: number;
  scale: number;
  color: string;
}

export const MAX_KEEPSAKES = 20;

const KEEPSAKE_COLORS = ['#F5B7C7', '#E7A6C8', '#F2D694', '#D9C2E9', '#FAF3DC'] as const;

/** Deterministic Mulberry32 PRNG */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isClearOfLandmarksAndPath(x: number, z: number, minPad: number): boolean {
  if (isPointInsidePond(x, z, 0.45 + minPad)) return false;

  for (const lm of LANDMARK_FOOTPRINTS) {
    if (Math.hypot(x - lm.x, z - lm.z) < lm.r + minPad) return false;
  }

  for (const st of STEPPING_STONES) {
    if (Math.hypot(x - st.x, z - st.z) < Math.max(st.rx, st.rz) + 0.42 + minPad) return false;
  }

  return true;
}

/**
 * Generates up to `MAX_KEEPSAKES` (20) deterministic garden keepsakes from the
 * user's persisted `completedCount`. Placed gently along open grassy pockets
 * around the foreground and mid-ground so returning visitors see their garden
 * quietly remember completed sessions without ever cluttering landmarks.
 */
export function buildGardenKeepsakes(completedCount: number, gardenSeed = 108): GardenKeepsake[] {
  const safeCount = Number.isFinite(completedCount)
    ? Math.max(0, Math.min(MAX_KEEPSAKES, Math.floor(completedCount)))
    : 0;
  if (safeCount === 0) return [];

  const rng = mulberry32(gardenSeed * 7919 + 4219);
  const placed: GardenKeepsake[] = [];

  for (let i = 0; i < safeCount; i++) {
    let px = 0;
    let pz = 0;
    let found = false;

    for (let attempt = 0; attempt < 80; attempt++) {
      // Spread gently across foreground/mid-ground lawn margins visible to the camera
      const band = i % 3;
      const xMin = band === 0 ? -7.2 : band === 1 ? -0.2 : 3.2;
      const xMax = band === 0 ? -2.8 : band === 1 ? 6.8 : 8.2;
      const zMin = band === 0 ? -2.5 : band === 1 ? 0.1 : -6.2;
      const zMax = band === 0 ? 2.6 : band === 1 ? 3.2 : -0.6;

      const x = xMin + rng() * (xMax - xMin);
      const z = zMin + rng() * (zMax - zMin);

      if (!isClearOfLandmarksAndPath(x, z, 0.25)) continue;
      if (placed.some((other) => Math.hypot(x - other.x, z - other.z) < 0.72)) continue;

      px = x;
      pz = z;
      found = true;
      break;
    }

    // Fallback ring if local zone was tight
    if (!found) {
      for (let attempt = 0; attempt < 60; attempt++) {
        const angle = rng() * Math.PI * 2;
        const radius = 3.2 + rng() * 5.2;
        const x = Math.cos(angle) * radius;
        const z = -1.6 + Math.sin(angle) * (radius * 0.58);
        if (!isClearOfLandmarksAndPath(x, z, 0.2)) continue;
        if (placed.some((other) => Math.hypot(x - other.x, z - other.z) < 0.6)) continue;
        px = x;
        pz = z;
        found = true;
        break;
      }
    }

    if (!found) continue;

    const kind: KeepsakeKind =
      i % 5 === 4 ? 'mini-lantern' : i % 3 === 2 ? 'mini-shrub' : 'flower-tuft';

    placed.push({
      id: `keepsake-${i}`,
      index: i,
      kind,
      x: Math.round(px * 1000) / 1000,
      z: Math.round(pz * 1000) / 1000,
      rotY: rng() * Math.PI * 2,
      scale: 0.85 + rng() * 0.35,
      color: KEEPSAKE_COLORS[i % KEEPSAKE_COLORS.length],
    });
  }

  return placed;
}
