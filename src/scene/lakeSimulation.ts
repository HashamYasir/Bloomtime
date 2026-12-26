import { BRIDGE_ANCHOR, POND_CENTER } from './layout';
import {
  basinBedElevation,
  basinNormalizedDist,
  computeWaterSurfaceY,
} from './terrain';

export type LakeQualityTier = 'high' | 'medium' | 'low';
export type LakeTimerMode = 'focus' | 'break';
export type LakeTimerStatus = 'idle' | 'running' | 'paused' | 'completed';
export type KoiBehaviorState = 'idle' | 'curious' | 'cautious';

/** Fixed-size ripple pool backing reusable shader uniform arrays (zero allocations per frame). */
export const MAX_TOTAL_RIPPLES = 8;
export const MAX_USER_RIPPLES_HIGH = 4;
export const MAX_USER_RIPPLES_BALANCED = 3;
export const MAX_USER_RIPPLES_LOW = 2;

export const USER_RIPPLE_COOLDOWN_SEC = 0.6;
export const DISTURBANCE_MEMORY_SEC = 4.5;
export const RAPID_DISTURBANCE_THRESHOLD = 3;

export interface QualityLakeLimits {
  maxUserRipples: number;
  maxAutoRipples: number;
  allowPetalRipples: boolean;
  allowLilyTilt: boolean;
  allowKoiCuriosity: boolean;
  allowFishSurfacing: boolean;
  shaderWaveDetail: number; // 1.0 = high, 0.78 = medium, 0.45 = low
}

export function getQualityLakeLimits(quality: LakeQualityTier): QualityLakeLimits {
  if (quality === 'low') {
    return {
      maxUserRipples: MAX_USER_RIPPLES_LOW,
      maxAutoRipples: 1,
      allowPetalRipples: false,
      allowLilyTilt: false,
      allowKoiCuriosity: false,
      allowFishSurfacing: false,
      shaderWaveDetail: 0.45,
    };
  }
  if (quality === 'medium') {
    return {
      maxUserRipples: MAX_USER_RIPPLES_BALANCED,
      maxAutoRipples: 2,
      allowPetalRipples: true,
      allowLilyTilt: true,
      allowKoiCuriosity: true,
      allowFishSurfacing: true,
      shaderWaveDetail: 0.78,
    };
  }
  return {
    maxUserRipples: MAX_USER_RIPPLES_HIGH,
    maxAutoRipples: 4,
    allowPetalRipples: true,
    allowLilyTilt: true,
    allowKoiCuriosity: true,
    allowFishSurfacing: true,
    shaderWaveDetail: 1.0,
  };
}

export interface LakeSessionProfile {
  phase: 'before_focus' | 'during_focus' | 'break';
  rippleAmplitudeScale: number;
  koiCuriosityScale: number;
  autoActivityScale: number;
  soundGainScale: number;
  lilyReactionScale: number;
}

/**
 * Productivity-first adaptation:
 * - Before focus (idle): gentle exploration
 * - During focus (running/paused): restrained amplitude, curiosity, audio, and autonomous rate
 * - Break: slightly more responsive koi and clearer subtle moonlight shimmer ripples
 * - Completed: calm celebratory stillness akin to gentle break
 * - Reduced motion: softens amplitudes and secondary lily sway significantly
 */
export function getLakeSessionProfile(
  mode: LakeTimerMode,
  status: LakeTimerStatus,
  isBreakMode: boolean,
  reducedMotion: boolean,
): LakeSessionProfile {
  const motionScale = reducedMotion ? 0.42 : 1.0;

  if (isBreakMode || mode === 'break') {
    return {
      phase: 'break',
      rippleAmplitudeScale: 1.05 * motionScale,
      koiCuriosityScale: reducedMotion ? 0.45 : 1.15,
      autoActivityScale: 1.08 * motionScale,
      soundGainScale: 1.0,
      lilyReactionScale: 1.05 * motionScale,
    };
  }

  if (status === 'idle') {
    return {
      phase: 'before_focus',
      rippleAmplitudeScale: 0.95 * motionScale,
      koiCuriosityScale: reducedMotion ? 0.35 : 0.92,
      autoActivityScale: 0.9 * motionScale,
      soundGainScale: 0.92,
      lilyReactionScale: 0.95 * motionScale,
    };
  }

  // During active focus (or paused/completed focus dusk)
  return {
    phase: 'during_focus',
    rippleAmplitudeScale: 0.72 * motionScale,
    koiCuriosityScale: reducedMotion ? 0.25 : 0.58,
    autoActivityScale: 0.65 * motionScale,
    soundGainScale: 0.72,
    lilyReactionScale: 0.68 * motionScale,
  };
}

// ---------------------------------------------------------------------------
// Deterministic Seeded PRNG
// ---------------------------------------------------------------------------
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function angleDiff(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Subtly maps normalized screen X [-1..1] to stereo pan [-0.38..0.38] without exaggerated panning. */
export function screenXToPan(ndcX: number): number {
  return clamp(ndcX * 0.38, -0.38, 0.38);
}

// ---------------------------------------------------------------------------
// Ripple Pool (Fixed Size, Zero Allocation)
// ---------------------------------------------------------------------------
export type RippleSource = 'user' | 'petal' | 'fish' | 'breeze';

export interface RippleSlot {
  active: boolean;
  source: RippleSource;
  x: number;
  z: number;
  startTime: number;
  lifetime: number;
  amplitude: number;
  speed: number;
  wavelength: number;
  maxRadius: number;
  seed: number;
}

export interface RipplePool {
  slots: RippleSlot[];
  lastUserRippleTime: number;
  recentUserTimes: number[];
  lastDisturbanceX: number;
  lastDisturbanceZ: number;
  lastDisturbanceTime: number;
  rngState: number;
}

function nextPoolRand(pool: RipplePool): number {
  let a = (pool.rngState + 0x6d2b79f5) | 0;
  pool.rngState = a;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createRipplePool(seed = 20261226): RipplePool {
  const slots: RippleSlot[] = [];
  for (let i = 0; i < MAX_TOTAL_RIPPLES; i++) {
    slots.push({
      active: false,
      source: 'user',
      x: 0,
      z: -100,
      startTime: -999,
      lifetime: 1,
      amplitude: 0,
      speed: 0.4,
      wavelength: 0.25,
      maxRadius: 0.8,
      seed: 0,
    });
  }
  return {
    slots,
    lastUserRippleTime: -999,
    recentUserTimes: [],
    lastDisturbanceX: POND_CENTER[0],
    lastDisturbanceZ: POND_CENTER[1],
    lastDisturbanceTime: -999,
    rngState: seed >>> 0,
  };
}

/** Retires expired ripple slots in-place without allocating memory. */
export function pruneRipplePool(pool: RipplePool, nowSec: number): void {
  for (let i = 0; i < pool.slots.length; i++) {
    const s = pool.slots[i];
    if (s.active && (nowSec - s.startTime >= s.lifetime || nowSec < s.startTime - 0.5)) {
      s.active = false;
    }
  }
  // Keep recent disturbance timestamps within window for cautious koi response
  let write = 0;
  for (let i = 0; i < pool.recentUserTimes.length; i++) {
    if (nowSec - pool.recentUserTimes[i] <= DISTURBANCE_MEMORY_SEC) {
      pool.recentUserTimes[write++] = pool.recentUserTimes[i];
    }
  }
  pool.recentUserTimes.length = write;
}

export function countActiveRipples(pool: RipplePool, sourceFilter?: RippleSource): number {
  let count = 0;
  for (let i = 0; i < pool.slots.length; i++) {
    const s = pool.slots[i];
    if (s.active && (!sourceFilter || s.source === sourceFilter)) count++;
  }
  return count;
}

function findRippleSlot(
  pool: RipplePool,
  source: RippleSource,
  maxForSource: number,
  nowSec: number,
): RippleSlot | null {
  let activeForSource = 0;
  let oldestSameSlot: RippleSlot | null = null;
  let oldestSameAge = -1;
  let freeSlot: RippleSlot | null = null;

  for (let i = 0; i < pool.slots.length; i++) {
    const s = pool.slots[i];
    if (!s.active) {
      if (!freeSlot) freeSlot = s;
      continue;
    }
    if (s.source === source) {
      activeForSource++;
      const age = nowSec - s.startTime;
      if (age > oldestSameAge) {
        oldestSameAge = age;
        oldestSameSlot = s;
      }
    }
  }

  if (activeForSource >= maxForSource) {
    // Only replace oldest same-source slot for user ripples; skip extra auto ripples gently
    return source === 'user' ? oldestSameSlot : null;
  }
  if (freeSlot) return freeSlot;

  // If pool full, recycle oldest autonomous ripple for a user ripple
  if (source === 'user') {
    let oldestAuto: RippleSlot | null = null;
    let maxAge = -1;
    for (let i = 0; i < pool.slots.length; i++) {
      const s = pool.slots[i];
      if (s.source !== 'user') {
        const age = nowSec - s.startTime;
        if (age > maxAge) {
          maxAge = age;
          oldestAuto = s;
        }
      }
    }
    return oldestAuto ?? oldestSameSlot;
  }
  return null;
}

export interface SpawnRippleResult {
  spawned: boolean;
  rapidCount: number;
  slot: RippleSlot | null;
}

/**
 * Spawns a delicate interactive water ripple respecting ~600ms cooldown and quality tier slot cap.
 */
export function trySpawnUserRipple(
  pool: RipplePool,
  x: number,
  z: number,
  nowSec: number,
  quality: LakeQualityTier,
  amplitudeScale = 1.0,
): SpawnRippleResult {
  pruneRipplePool(pool, nowSec);
  if (nowSec - pool.lastUserRippleTime < USER_RIPPLE_COOLDOWN_SEC) {
    return { spawned: false, rapidCount: pool.recentUserTimes.length, slot: null };
  }

  const limits = getQualityLakeLimits(quality);
  const slot = findRippleSlot(pool, 'user', limits.maxUserRipples, nowSec);
  if (!slot) {
    return { spawned: false, rapidCount: pool.recentUserTimes.length, slot: null };
  }

  const r1 = nextPoolRand(pool);
  const r2 = nextPoolRand(pool);
  const r3 = nextPoolRand(pool);
  const r4 = nextPoolRand(pool);

  // Duration 2.5–4.0s, max radius 0.65–1.35 world units, subtle organic speed/wavelength variation
  const lifetime = 2.6 + r1 * 1.3;
  const maxRadius = 0.68 + r2 * 0.66;
  const speed = 0.28 + r3 * 0.14;
  const wavelength = 0.21 + r4 * 0.11;
  const amplitude = (0.042 + r2 * 0.016) * amplitudeScale;

  slot.active = true;
  slot.source = 'user';
  slot.x = x;
  slot.z = z;
  slot.startTime = nowSec;
  slot.lifetime = lifetime;
  slot.amplitude = amplitude;
  slot.speed = speed;
  slot.wavelength = wavelength;
  slot.maxRadius = maxRadius;
  slot.seed = r1 * 6.28318;

  pool.lastUserRippleTime = nowSec;
  pool.lastDisturbanceX = x;
  pool.lastDisturbanceZ = z;
  pool.lastDisturbanceTime = nowSec;
  pool.recentUserTimes.push(nowSec);

  return { spawned: true, rapidCount: pool.recentUserTimes.length, slot };
}

/**
 * Spawns a subtle, silent autonomous ripple (petal landing, fish surfacing, gentle breeze).
 */
export function trySpawnAutoRipple(
  pool: RipplePool,
  source: Exclude<RippleSource, 'user'>,
  x: number,
  z: number,
  nowSec: number,
  quality: LakeQualityTier,
  amplitudeScale = 1.0,
): boolean {
  pruneRipplePool(pool, nowSec);
  const limits = getQualityLakeLimits(quality);
  if (limits.maxAutoRipples <= 0) return false;
  if (source === 'petal' && !limits.allowPetalRipples) return false;
  if (source === 'fish' && !limits.allowFishSurfacing) return false;

  const autoCount =
    countActiveRipples(pool, 'petal') +
    countActiveRipples(pool, 'fish') +
    countActiveRipples(pool, 'breeze');
  if (autoCount >= limits.maxAutoRipples) return false;

  const slot = findRippleSlot(pool, source, limits.maxAutoRipples, nowSec);
  if (!slot) return false;

  const r1 = nextPoolRand(pool);
  const r2 = nextPoolRand(pool);
  const r3 = nextPoolRand(pool);

  slot.active = true;
  slot.source = source;
  slot.x = x;
  slot.z = z;
  slot.startTime = nowSec;
  slot.seed = r1 * 6.28318;

  if (source === 'petal') {
    slot.lifetime = 1.8 + r1 * 0.8;
    slot.maxRadius = 0.28 + r2 * 0.16;
    slot.speed = 0.16 + r3 * 0.05;
    slot.wavelength = 0.14 + r2 * 0.04;
    slot.amplitude = 0.015 * amplitudeScale;
  } else if (source === 'fish') {
    slot.lifetime = 2.4 + r1 * 1.1;
    slot.maxRadius = 0.48 + r2 * 0.28;
    slot.speed = 0.21 + r3 * 0.08;
    slot.wavelength = 0.18 + r2 * 0.06;
    slot.amplitude = 0.028 * amplitudeScale;
  } else {
    slot.lifetime = 2.9 + r1 * 1.0;
    slot.maxRadius = 0.55 + r2 * 0.25;
    slot.speed = 0.18 + r3 * 0.06;
    slot.wavelength = 0.24 + r2 * 0.08;
    slot.amplitude = 0.014 * amplitudeScale;
  }

  return true;
}

// ---------------------------------------------------------------------------
// Analytic Wave Math (matches WATER_FRAGMENT GLSL 1:1)
// ---------------------------------------------------------------------------
export interface WaveSample {
  height: number;
  dhdx: number;
  dhdz: number;
}

/**
 * Computes a delicate 2–3 ring concentric wave packet centered on a ripple slot.
 * Mirrors the exact envelope & phase equation used inside `WATER_FRAGMENT`.
 */
export function sampleRippleWaveInto(
  slot: RippleSlot,
  x: number,
  z: number,
  nowSec: number,
  out: WaveSample,
): void {
  if (!slot.active) return;
  const age = nowSec - slot.startTime;
  if (age <= 0 || age >= slot.lifetime) return;

  const dx = x - slot.x;
  const dz = z - slot.z;
  const distSq = dx * dx + dz * dz;
  const maxR = slot.maxRadius;
  if (distSq > maxR * maxR * 1.08) return;

  const dist = Math.sqrt(distSq);
  const lifeU = age / slot.lifetime;
  // Soft attack, long calm tail decay
  const attack = Math.min(1, age / 0.14);
  const decay = (1 - lifeU) * (1 - lifeU);
  const frontR = age * slot.speed;

  // Compact radial Gaussian packet holding 2–3 concentric wavelets around expanding front
  const sigma = slot.wavelength * 1.15;
  const diff = dist - frontR;
  const envArg = -(diff * diff) / Math.max(0.004, 2 * sigma * sigma);
  if (envArg < -9.0) return;

  const radialFade = Math.max(0, 1 - dist / maxR);
  const packet = Math.exp(envArg) * radialFade * radialFade * attack * decay;
  const k = (Math.PI * 2) / Math.max(0.06, slot.wavelength);
  const phase = k * (dist - frontR);
  const s = Math.sin(phase);
  const c = Math.cos(phase);

  const h = slot.amplitude * packet * s;
  out.height += h;

  if (dist > 0.003) {
    const dPacket = -(diff / (sigma * sigma)) * packet;
    const radialDeriv = slot.amplitude * (dPacket * s + packet * k * c);
    const invD = 1 / dist;
    out.dhdx += radialDeriv * dx * invD;
    out.dhdz += radialDeriv * dz * invD;
  }
}

export function sampleTotalWaveSurface(
  pool: RipplePool,
  x: number,
  z: number,
  nowSec: number,
  out: WaveSample,
): WaveSample {
  out.height = 0;
  out.dhdx = 0;
  out.dhdz = 0;
  for (let i = 0; i < pool.slots.length; i++) {
    sampleRippleWaveInto(pool.slots[i], x, z, nowSec, out);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Lily Pad & Lotus Wave Reaction
// ---------------------------------------------------------------------------
export interface LilyMotion {
  dy: number;
  tiltX: number;
  tiltZ: number;
  driftX: number;
  driftZ: number;
}

const _lilyWaveScratch: WaveSample = { height: 0, dhdx: 0, dhdz: 0 };

/**
 * Samples gentle bobbing, subtle tilt, and minute drift on floating pads & lotus blooms
 * when user or autonomous ripples pass beneath them.
 */
export function sampleLilyPadMotion(
  pool: RipplePool,
  padX: number,
  padZ: number,
  nowSec: number,
  intensity = 1.0,
  allowTilt = true,
  out: LilyMotion = { dy: 0, tiltX: 0, tiltZ: 0, driftX: 0, driftZ: 0 },
): LilyMotion {
  sampleTotalWaveSurface(pool, padX, padZ, nowSec, _lilyWaveScratch);
  const h = _lilyWaveScratch.height;
  out.dy = clamp(h * 0.55 * intensity, -0.022, 0.022) || 0;
  if (allowTilt) {
    out.tiltX = clamp(_lilyWaveScratch.dhdz * 0.14 * intensity, -0.085, 0.085) || 0;
    out.tiltZ = clamp(-_lilyWaveScratch.dhdx * 0.14 * intensity, -0.085, 0.085) || 0;
    out.driftX = clamp(-_lilyWaveScratch.dhdx * 0.028 * intensity, -0.032, 0.032) || 0;
    out.driftZ = clamp(-_lilyWaveScratch.dhdz * 0.028 * intensity, -0.032, 0.032) || 0;
  } else {
    out.tiltX = 0;
    out.tiltZ = 0;
    out.driftX = 0;
    out.driftZ = 0;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Physical Lake Bounds & Bridge Abutment Helpers
// ---------------------------------------------------------------------------
const BRIDGE_COS = Math.cos(BRIDGE_ANCHOR.rotY);
const BRIDGE_SIN = Math.sin(BRIDGE_ANCHOR.rotY);
const BRIDGE_HALF_SPAN = BRIDGE_ANCHOR.span * 0.5;

/** World-space stone abutment centers supporting the arched Taiko-bashi bridge. */
export const BRIDGE_ABUTMENT_OBSTACLES: readonly { x: number; z: number; r: number }[] = [
  {
    x: BRIDGE_ANCHOR.x - BRIDGE_COS * (BRIDGE_HALF_SPAN - 0.18),
    z: BRIDGE_ANCHOR.z + BRIDGE_SIN * (BRIDGE_HALF_SPAN - 0.18),
    r: 0.62,
  },
  {
    x: BRIDGE_ANCHOR.x + BRIDGE_COS * (BRIDGE_HALF_SPAN - 0.18),
    z: BRIDGE_ANCHOR.z - BRIDGE_SIN * (BRIDGE_HALF_SPAN - 0.18),
    r: 0.62,
  },
];

/**
 * Returns true when a world XZ point lies safely inside navigable lake water
 * (respects shoreline warp, bed elevation, and bridge stone abutments).
 */
export function isPointNavigableWater(
  x: number,
  z: number,
  fill: number,
  minDepth = 0.06,
): boolean {
  if (fill <= 0.12) return false;
  const nDist = basinNormalizedDist(x, z);
  if (nDist >= 0.90) return false;
  const waterY = computeWaterSurfaceY(fill);
  const bedY = basinBedElevation(x, z);
  if (waterY - bedY < minDepth) return false;
  for (let i = 0; i < BRIDGE_ABUTMENT_OBSTACLES.length; i++) {
    const ob = BRIDGE_ABUTMENT_OBSTACLES[i];
    const dx = x - ob.x;
    const dz = z - ob.z;
    if (dx * dx + dz * dz < ob.r * ob.r) return false;
  }
  return true;
}

/**
 * Checks whether a deliberate water click falls on usable surface water rather
 * than dry lakebed, dry land, or too-shallow stone edge.
 */
export function isClickableWaterPoint(x: number, z: number, fill: number): boolean {
  if (fill <= 0.06) return false;
  const nDist = basinNormalizedDist(x, z);
  if (nDist >= 0.97) return false;
  const waterY = computeWaterSurfaceY(fill);
  const bedY = basinBedElevation(x, z);
  return waterY - bedY >= 0.025;
}

// ---------------------------------------------------------------------------
// Natural Koi Behavior Engine (Deterministic Personality + Steering)
// ---------------------------------------------------------------------------
export interface KoiProfile {
  index: number;
  preferredSpeed: number;
  curiosity: number; // 0.15 (timid) .. 0.95 (inquisitive)
  reactionDelaySec: number;
  preferredDepth: number; // offset below water surface (0.10 .. 0.24)
  turnSpeed: number; // rad/s
  personalSpace: number;
  schoolAffinity: number;
  homeX: number;
  homeZ: number;
  wanderRadiusX: number;
  wanderRadiusZ: number;
  wanderFreq: number;
  wanderPhase: number;
}

export interface KoiAgent {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  speed: number;
  pitch: number;
  tailPhase: number;
  state: KoiBehaviorState;
  stateTimer: number;
  targetX: number;
  targetZ: number;
  targetDepth: number;
  pendingDisturbanceTime: number;
  pendingDisturbanceX: number;
  pendingDisturbanceZ: number;
  pendingDisturbanceRapid: boolean;
  lastReactedTime: number;
  waypointAngle: number;
  waypointTimer: number;
  cruiseScale: number;
  surfacingActive: boolean;
  surfacingTriggeredRipple: boolean;
  rngState: number;
}

export function createKoiProfile(
  index: number,
  seed: number,
  baseOffset?: { homeX: number; homeZ: number },
): KoiProfile {
  const rng = mulberry32(seed + index * 7919);
  // Spread home territories smoothly on both sides of the bridge so koi swim under it naturally
  const side = index % 2 === 0 ? -1 : 1;
  const homeX = baseOffset?.homeX ?? POND_CENTER[0] + side * (0.65 + rng() * 1.15);
  const homeZ = baseOffset?.homeZ ?? POND_CENTER[1] + (rng() - 0.5) * 0.72;

  return {
    index,
    preferredSpeed: 0.26 + rng() * 0.14,
    // Intentionally varied: some timid (ignore ripples), some gently curious
    curiosity: index === 0 ? 0.88 : index === 3 ? 0.74 : 0.18 + rng() * 0.45,
    reactionDelaySec: 0.35 + rng() * 0.85,
    preferredDepth: 0.06 + rng() * 0.065,
    turnSpeed: 1.05 + rng() * 0.75,
    personalSpace: 0.42 + rng() * 0.18,
    schoolAffinity: 0.14 + rng() * 0.28,
    homeX,
    homeZ,
    wanderRadiusX: 1.35 + rng() * 1.25,
    wanderRadiusZ: 0.45 + rng() * 0.35,
    wanderFreq: 0.16 + rng() * 0.12,
    wanderPhase: rng() * Math.PI * 2,
  };
}

export function createKoiAgent(profile: KoiProfile, seed: number, fill = 0.7): KoiAgent {
  const rng = mulberry32(seed + profile.index * 3571);
  const angle = rng() * Math.PI * 2;
  const waterY = computeWaterSurfaceY(Math.max(0.25, fill));
  const bedY = basinBedElevation(profile.homeX, profile.homeZ);
  const safeY = clamp(waterY - profile.preferredDepth, bedY + 0.045, waterY - 0.04);

  return {
    x: profile.homeX,
    y: safeY,
    z: profile.homeZ,
    vx: Math.cos(angle) * profile.preferredSpeed,
    vz: Math.sin(angle) * profile.preferredSpeed,
    heading: angle,
    speed: profile.preferredSpeed,
    pitch: 0,
    tailPhase: rng() * Math.PI * 2,
    state: 'idle',
    stateTimer: 0,
    targetX: profile.homeX,
    targetZ: profile.homeZ,
    targetDepth: profile.preferredDepth,
    pendingDisturbanceTime: -999,
    pendingDisturbanceX: 0,
    pendingDisturbanceZ: 0,
    pendingDisturbanceRapid: false,
    lastReactedTime: -999,
    waypointAngle: angle,
    waypointTimer: 2.5 + rng() * 4.5,
    cruiseScale: 0.85 + rng() * 0.3,
    surfacingActive: false,
    surfacingTriggeredRipple: false,
    rngState: (seed + profile.index * 104729) >>> 0,
  };
}

function nextAgentRand(agent: KoiAgent): number {
  let a = (agent.rngState + 0x6d2b79f5) | 0;
  agent.rngState = a;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export interface KoiStepContext {
  nowSec: number;
  fill: number;
  curiosityScale: number;
  reducedMotion: boolean;
  allowCuriosity: boolean;
}

/**
 * Notifies nearby koi about a deliberate ripple disturbance.
 * Only 1–2 suitable curious koi occasionally investigate; timid koi ignore unless rapid.
 */
export function notifyKoiDisturbance(
  agents: KoiAgent[],
  profiles: KoiProfile[],
  x: number,
  z: number,
  nowSec: number,
  rapidCount: number,
  curiosityScale: number,
  allowCuriosity: boolean,
): void {
  const isRapid = rapidCount >= RAPID_DISTURBANCE_THRESHOLD;
  let curiousPicked = 0;

  // Deterministic ranking by distance adjusted by curiosity (no allocations)
  const order: number[] = [];
  for (let i = 0; i < agents.length; i++) order.push(i);
  order.sort((ia, ib) => {
    const da = Math.hypot(agents[ia].x - x, agents[ia].z - z) - profiles[ia].curiosity * 0.85;
    const db = Math.hypot(agents[ib].x - x, agents[ib].z - z) - profiles[ib].curiosity * 0.85;
    return da - db;
  });

  for (let k = 0; k < order.length; k++) {
    const i = order[k];
    const agent = agents[i];
    const profile = profiles[i];
    const dist = Math.hypot(agent.x - x, agent.z - z);

    if (isRapid && dist < 2.2) {
      // Rapid repeated disturbances gently nudge nearby koi away & deeper
      agent.pendingDisturbanceTime = nowSec + Math.min(0.45, profile.reactionDelaySec * 0.45);
      agent.pendingDisturbanceX = x;
      agent.pendingDisturbanceZ = z;
      agent.pendingDisturbanceRapid = true;
      continue;
    }

    if (
      allowCuriosity &&
      curiousPicked < 2 &&
      dist < 2.45 &&
      dist > 0.12 &&
      nowSec - agent.lastReactedTime > 4.0 &&
      profile.curiosity * curiosityScale >= 0.34
    ) {
      agent.pendingDisturbanceTime = nowSec + profile.reactionDelaySec;
      agent.pendingDisturbanceX = x;
      agent.pendingDisturbanceZ = z;
      agent.pendingDisturbanceRapid = false;
      curiousPicked++;
    }
  }
}

/**
 * Lightweight, allocation-free steering step keeping koi physically inside the
 * filled water volume, away from rocks/abutments/shorelines, and swimming calmly under the bridge.
 */
export function stepKoiAgent(
  agent: KoiAgent,
  profile: KoiProfile,
  allAgents: KoiAgent[],
  ctx: KoiStepContext,
  dtRaw: number,
): void {
  const dt = Math.min(0.05, Math.max(0.001, dtRaw));
  const waterY = computeWaterSurfaceY(ctx.fill);

  // Process delayed disturbance reaction
  if (agent.pendingDisturbanceTime > -100 && ctx.nowSec >= agent.pendingDisturbanceTime) {
    agent.pendingDisturbanceTime = -999;
    agent.lastReactedTime = ctx.nowSec;
    if (agent.pendingDisturbanceRapid) {
      agent.state = 'cautious';
      agent.stateTimer = 2.6 + nextAgentRand(agent) * 1.4;
      const awayX = agent.x - agent.pendingDisturbanceX;
      const awayZ = agent.z - agent.pendingDisturbanceZ;
      const len = Math.max(0.001, Math.hypot(awayX, awayZ));
      agent.targetX = agent.x + (awayX / len) * 1.25;
      agent.targetZ = agent.z + (awayZ / len) * 0.65;
      agent.targetDepth = Math.min(0.32, profile.preferredDepth + 0.08);
      agent.surfacingActive = false;
    } else if (agent.state !== 'cautious') {
      agent.state = 'curious';
      agent.stateTimer = 2.8 + nextAgentRand(agent) * 2.2;
      // Approach near (not directly on top of) the ripple center
      const ox = (nextAgentRand(agent) - 0.5) * 0.36;
      const oz = (nextAgentRand(agent) - 0.5) * 0.24;
      agent.targetX = agent.pendingDisturbanceX + ox;
      agent.targetZ = agent.pendingDisturbanceZ + oz;
      agent.targetDepth = Math.max(0.075, profile.preferredDepth - 0.03);
    }
  }

  // Update behavior state timers
  if (agent.state !== 'idle') {
    agent.stateTimer -= dt;
    if (agent.stateTimer <= 0) {
      agent.state = 'idle';
      agent.targetDepth = profile.preferredDepth;
    }
  }

  // Periodic gentle waypoint selection for curved wandering across both sides of the bridge
  agent.waypointTimer -= dt;
  if (agent.waypointTimer <= 0) {
    agent.waypointTimer = 3.2 + nextAgentRand(agent) * 5.2;
    agent.cruiseScale = 0.72 + nextAgentRand(agent) * 0.45;
    agent.waypointAngle += (nextAgentRand(agent) - 0.42) * 1.85;
    // Periodically send koi smoothly across the pond center under the arched bridge
    const crossBridge = nextAgentRand(agent) < 0.34;
    const tx = crossBridge
      ? POND_CENTER[0] + (nextAgentRand(agent) - 0.5) * 4.2
      : profile.homeX + Math.cos(agent.waypointAngle) * profile.wanderRadiusX;
    const tz = POND_CENTER[1] + Math.sin(agent.waypointAngle * 1.15) * profile.wanderRadiusZ;
    if (isPointNavigableWater(tx, tz, ctx.fill, 0.09)) {
      agent.targetX = tx;
      agent.targetZ = tz;
    } else {
      // Gently pull toward safe mid-lake channel
      agent.targetX = POND_CENTER[0] + (nextAgentRand(agent) - 0.5) * 2.2;
      agent.targetZ = POND_CENTER[1] + (nextAgentRand(agent) - 0.5) * 0.45;
    }
  }

  // Desired steering vector
  let steerX = 0;
  let steerZ = 0;
  const speedScale = ctx.reducedMotion ? 0.65 : 1.0;
  let desiredSpeed = profile.preferredSpeed * agent.cruiseScale * speedScale;

  if (agent.state === 'curious') {
    const dx = agent.targetX - agent.x;
    const dz = agent.targetZ - agent.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.28) {
      steerX += (dx / dist) * 1.45;
      steerZ += (dz / dist) * 1.45;
      desiredSpeed = profile.preferredSpeed * 0.92 * speedScale;
    } else {
      // Linger slowly near the ripple with a gentle arc
      desiredSpeed = profile.preferredSpeed * 0.38 * speedScale;
      steerX += -dz * 0.8;
      steerZ += dx * 0.8;
    }
  } else if (agent.state === 'cautious') {
    const dx = agent.targetX - agent.x;
    const dz = agent.targetZ - agent.z;
    const dist = Math.max(0.001, Math.hypot(dx, dz));
    steerX += (dx / dist) * 1.75;
    steerZ += (dz / dist) * 1.75;
    desiredSpeed = profile.preferredSpeed * 1.28 * speedScale;
  } else {
    const dx = agent.targetX - agent.x;
    const dz = agent.targetZ - agent.z;
    const dist = Math.max(0.001, Math.hypot(dx, dz));
    steerX += (dx / dist) * 0.85;
    steerZ += (dz / dist) * 0.85;
  }

  // Separation & brief gentle schooling with neighboring koi
  let sepX = 0;
  let sepZ = 0;
  let cohX = 0;
  let cohZ = 0;
  let cohCount = 0;
  for (let i = 0; i < allAgents.length; i++) {
    const other = allAgents[i];
    if (other === agent) continue;
    const dx = agent.x - other.x;
    const dz = agent.z - other.z;
    const distSq = dx * dx + dz * dz;
    const minSpace = profile.personalSpace;
    if (distSq > 0.0001 && distSq < minSpace * minSpace) {
      const dist = Math.sqrt(distSq);
      const push = (1 - dist / minSpace) * 1.6;
      sepX += (dx / dist) * push;
      sepZ += (dz / dist) * push;
    } else if (agent.state === 'idle' && distSq < 1.8 * 1.8) {
      cohX += other.x;
      cohZ += other.z;
      cohCount++;
    }
  }
  steerX += sepX;
  steerZ += sepZ;
  if (cohCount > 0) {
    const cx = cohX / cohCount - agent.x;
    const cz = cohZ / cohCount - agent.z;
    const cl = Math.max(0.001, Math.hypot(cx, cz));
    steerX += (cx / cl) * profile.schoolAffinity;
    steerZ += (cz / cl) * profile.schoolAffinity;
  }

  // Soft shoreline avoidance (irregular basin shape)
  const nDist = basinNormalizedDist(agent.x, agent.z);
  if (nDist > 0.66) {
    const pull = Math.min(2.6, (nDist - 0.66) * 8.5);
    const tx = POND_CENTER[0] - agent.x;
    const tz = POND_CENTER[1] - agent.z;
    const tl = Math.max(0.001, Math.hypot(tx, tz));
    steerX += (tx / tl) * pull;
    steerZ += (tz / tl) * pull;
  }

  // Shallow-bed lookahead avoidance
  const aheadX = agent.x + Math.cos(agent.heading) * 0.42;
  const aheadZ = agent.z + Math.sin(agent.heading) * 0.42;
  const aheadBed = basinBedElevation(aheadX, aheadZ);
  if (waterY - aheadBed < 0.095 || basinNormalizedDist(aheadX, aheadZ) > 0.84) {
    const tx = POND_CENTER[0] - agent.x;
    const tz = POND_CENTER[1] - agent.z;
    const tl = Math.max(0.001, Math.hypot(tx, tz));
    steerX += (tx / tl) * 2.4;
    steerZ += (tz / tl) * 2.4;
  }

  // Bridge stone abutment avoidance (koi swim smoothly beneath the center arch!)
  for (let i = 0; i < BRIDGE_ABUTMENT_OBSTACLES.length; i++) {
    const ob = BRIDGE_ABUTMENT_OBSTACLES[i];
    const dx = agent.x - ob.x;
    const dz = agent.z - ob.z;
    const distSq = dx * dx + dz * dz;
    const avoidR = ob.r + 0.34;
    if (distSq > 0.0001 && distSq < avoidR * avoidR) {
      const dist = Math.sqrt(distSq);
      const push = (1 - dist / avoidR) * 3.0;
      steerX += (dx / dist) * push;
      steerZ += (dz / dist) * push;
    }
  }

  // Apply gentle curved turn-rate smoothing (zero snapping/teleportation)
  const steerMag = Math.hypot(steerX, steerZ);
  if (steerMag > 0.01) {
    const desiredHeading = Math.atan2(steerZ, steerX);
    const diff = angleDiff(desiredHeading, agent.heading);
    const maxTurn = profile.turnSpeed * dt;
    agent.heading += clamp(diff, -maxTurn, maxTurn);
  }

  agent.speed = lerp(agent.speed, desiredSpeed, Math.min(1, dt * 2.2));
  agent.vx = Math.cos(agent.heading) * agent.speed;
  agent.vz = Math.sin(agent.heading) * agent.speed;

  let nextX = agent.x + agent.vx * dt;
  let nextZ = agent.z + agent.vz * dt;

  // Hard physical clamp keeping fish strictly inside sufficiently deep water & off abutments
  if (
    basinNormalizedDist(nextX, nextZ) > 0.86 ||
    waterY - basinBedElevation(nextX, nextZ) < 0.075
  ) {
    const pullbackX = POND_CENTER[0] - nextX;
    const pullbackZ = POND_CENTER[1] - nextZ;
    const pl = Math.max(0.001, Math.hypot(pullbackX, pullbackZ));
    nextX += (pullbackX / pl) * 0.065;
    nextZ += (pullbackZ / pl) * 0.065;
    agent.heading = lerp(agent.heading, Math.atan2(pullbackZ, pullbackX), Math.min(1, dt * 5));
  }
  for (let i = 0; i < BRIDGE_ABUTMENT_OBSTACLES.length; i++) {
    const ob = BRIDGE_ABUTMENT_OBSTACLES[i];
    const dx = nextX - ob.x;
    const dz = nextZ - ob.z;
    const dist = Math.hypot(dx, dz);
    if (dist < ob.r && dist > 0.0001) {
      nextX = ob.x + (dx / dist) * (ob.r + 0.02);
      nextZ = ob.z + (dz / dist) * (ob.r + 0.02);
    }
  }

  agent.x = nextX;
  agent.z = nextZ;

  // Depth drift & occasional surfacing
  const bedHere = basinBedElevation(agent.x, agent.z);
  const targetSurfaceOffset = agent.surfacingActive ? 0.032 : agent.targetDepth;
  const gentleDepthBob = Math.sin(ctx.nowSec * 0.42 + profile.wanderPhase) * 0.018;
  const ceilingY = waterY - 0.026;
  const floorY = Math.min(ceilingY - 0.004, bedHere + 0.032);
  const desiredY = clamp(waterY - targetSurfaceOffset + gentleDepthBob, floorY, ceilingY);
  const prevY = agent.y;
  const lerpedY = lerp(agent.y, desiredY, Math.min(1, dt * (agent.surfacingActive ? 2.1 : 1.4)));
  agent.y = clamp(lerpedY, floorY, ceilingY);
  const vy = (agent.y - prevY) / dt;
  agent.pitch = lerp(agent.pitch, clamp(vy * 0.45, -0.22, 0.22), Math.min(1, dt * 4));

  // Tail beat phase scales smoothly with swim speed
  const beatRate = 2.8 + (agent.speed / Math.max(0.1, profile.preferredSpeed)) * 4.4;
  agent.tailPhase += dt * beatRate * (ctx.reducedMotion ? 0.72 : 1.0);
}

// ---------------------------------------------------------------------------
// Global Surfacing Scheduler (1 fish every 25–70s, never synchronized)
// ---------------------------------------------------------------------------
export interface SurfacingScheduler {
  nextAtSec: number;
  activeKoiIndex: number;
  releaseAtSec: number;
  rngState: number;
}

export function createSurfacingScheduler(seed = 9091, initialDelaySec = 18): SurfacingScheduler {
  return {
    nextAtSec: initialDelaySec,
    activeKoiIndex: -1,
    releaseAtSec: -1,
    rngState: seed >>> 0,
  };
}

function nextSchedRand(s: SurfacingScheduler): number {
  let a = (s.rngState + 0x6d2b79f5) | 0;
  s.rngState = a;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Steps the global surfacing scheduler. Returns a koi index when that fish
 * crests near the surface to emit a subtle silent ripple, else -1.
 */
export function stepSurfacingScheduler(
  sched: SurfacingScheduler,
  agents: KoiAgent[],
  nowSec: number,
  fill: number,
  activityScale: number,
  enabled: boolean,
): number {
  if (!enabled || fill < 0.36 || agents.length === 0) {
    if (sched.activeKoiIndex >= 0 && agents[sched.activeKoiIndex]) {
      agents[sched.activeKoiIndex].surfacingActive = false;
      sched.activeKoiIndex = -1;
    }
    return -1;
  }

  let emitIndex = -1;

  if (sched.activeKoiIndex >= 0) {
    const k = agents[sched.activeKoiIndex];
    if (k && !k.surfacingTriggeredRipple && nowSec >= sched.releaseAtSec - 1.25) {
      k.surfacingTriggeredRipple = true;
      emitIndex = sched.activeKoiIndex;
    }
    if (nowSec >= sched.releaseAtSec) {
      if (k) {
        k.surfacingActive = false;
        k.surfacingTriggeredRipple = false;
      }
      sched.activeKoiIndex = -1;
    }
    return emitIndex;
  }

  if (nowSec >= sched.nextAtSec) {
    // Pick a calm idle koi safely inside deep water
    let picked = -1;
    const startIdx = Math.floor(nextSchedRand(sched) * agents.length);
    for (let o = 0; o < agents.length; o++) {
      const idx = (startIdx + o) % agents.length;
      const a = agents[idx];
      if (a.state === 'idle' && basinNormalizedDist(a.x, a.z) < 0.72) {
        picked = idx;
        break;
      }
    }
    // Interval 25–70s (slightly lengthened when focus activityScale < 1)
    const interval = (25 + nextSchedRand(sched) * 45) / Math.max(0.55, activityScale);
    sched.nextAtSec = nowSec + interval;

    if (picked >= 0) {
      agents[picked].surfacingActive = true;
      agents[picked].surfacingTriggeredRipple = false;
      sched.activeKoiIndex = picked;
      sched.releaseAtSec = nowSec + 2.8;
    }
  }

  return emitIndex;
}
