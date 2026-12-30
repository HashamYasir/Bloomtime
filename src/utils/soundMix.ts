import { ALL_BED_IDS, AudioBedId } from './audioManifest';
import { computeGardenGrowth, computeRainPresence, easeInOutSine, rangeProgress } from './growthMath';
import { TimerMode, TimerStatus, WeatherMode, clampProgress, isValidWeatherMode } from './timerMath';

/**
 * Maximum number of continuous bed loops allowed to have non-zero target gain
 * simultaneously (including weather layers). Sparse accents and the bell are
 * accounted separately.
 */
export const MAX_ACTIVE_BEDS = 4;

/** Conservative master ceiling to preserve headphone headroom on overlaps */
export const MASTER_GAIN_CEILING = 0.72;

export const PAUSE_HUSH_MULTIPLIER = 0.24;
export const COMPLETED_DUCK_MULTIPLIER = 0.52;

export type AudioLayerKey = 'rain' | 'water' | 'wind' | 'birds' | 'ambience';

export type AudioLayerVolumes = Record<AudioLayerKey, number>;

export const AUDIO_LAYER_KEYS: readonly AudioLayerKey[] = [
  'rain',
  'water',
  'wind',
  'birds',
  'ambience',
];

export const DEFAULT_LAYER_VOLUMES: Readonly<AudioLayerVolumes> = {
  rain: 1,
  water: 1,
  wind: 1,
  birds: 1,
  ambience: 1,
};

export interface SoundMixInput {
  progress: number;
  mode: TimerMode;
  status: TimerStatus;
  weather?: WeatherMode | null;
  durationMinutes?: number;
  layerVolumes?: Partial<AudioLayerVolumes>;
}

export interface SoundMixTarget {
  beds: Record<AudioBedId, number>;
  activeBedCount: number;
  /** Target stereo pan per bed (stable, never camera-following) */
  bedPans: Record<AudioBedId, number>;
  /** Recommended ramp time in ms for environmental transitions */
  fadeMs: number;
  /** Wildlife accent eligibility and calm natural gain */
  birdWeight: number;
  birdGain: number;
  bambooWeight: number;
  bambooGain: number;
  /** Whether continuous wildlife scheduling should run */
  allowWildlife: boolean;
  /** True when the basin is visibly dry (no water audio allowed) */
  isDryBasin: boolean;
}

export const BED_PANS: Record<AudioBedId, number> = {
  'air-dawn': 0,
  'air-canopy': 0,
  'water-trickle': 0.22,
  'water-flow': 0.26,
  'reeds-shore': -0.14,
  'insects-evening': 0,
  'rain-soft': 0,
  'rain-water': 0.24,
  'snow-air': 0,
};

function clamp01(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 0;
  return v >= 1 ? 1 : v;
}

export function sanitizeLayerVolumes(raw: unknown): AudioLayerVolumes {
  const out: AudioLayerVolumes = { ...DEFAULT_LAYER_VOLUMES };
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  for (const key of AUDIO_LAYER_KEYS) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[key] = Math.round(clamp01(val) * 100) / 100;
    }
  }
  return out;
}

function roundGain(v: number): number {
  const c = clamp01(v);
  // Treat ultra-tiny tails as true zero so silent loops retire cleanly
  return c < 0.004 ? 0 : Math.round(c * 10000) / 10000;
}

function emptyBeds(): Record<AudioBedId, number> {
  return {
    'air-dawn': 0,
    'air-canopy': 0,
    'water-trickle': 0,
    'water-flow': 0,
    'reeds-shore': 0,
    'insects-evening': 0,
    'rain-soft': 0,
    'rain-water': 0,
    'snow-air': 0,
  };
}

/**
 * Computes recommended environmental crossfade duration in ms.
 * Uses calm 3–8 s fades for regular sessions, gently shortened for 1-minute sessions.
 */
export function computeTransitionFadeMs(durationMinutes?: number): number {
  if (!Number.isFinite(durationMinutes) || !durationMinutes || durationMinutes <= 0) {
    return 4200;
  }
  if (durationMinutes <= 2) return 2200;
  if (durationMinutes <= 5) return 3200;
  if (durationMinutes <= 25) return 4600;
  if (durationMinutes <= 60) return 5800;
  return 7200;
}

/**
 * Enforces the hard <= MAX_ACTIVE_BEDS budget by keeping only the loudest beds
 * when crossfades overlap with weather layers.
 */
function enforceBedBudget(
  beds: Record<AudioBedId, number>,
  protectedIds: readonly AudioBedId[] = [],
): number {
  const nonZero = ALL_BED_IDS.filter((id) => beds[id] > 0);
  if (nonZero.length > MAX_ACTIVE_BEDS) {
    nonZero.sort((a, b) => {
      const aProt = protectedIds.includes(a) ? 1 : 0;
      const bProt = protectedIds.includes(b) ? 1 : 0;
      if (aProt !== bProt) return bProt - aProt;
      return beds[b] - beds[a];
    });
    for (let i = MAX_ACTIVE_BEDS; i < nonZero.length; i++) {
      beds[nonZero[i]] = 0;
    }
    return MAX_ACTIVE_BEDS;
  }
  return nonZero.length;
}

/**
 * Pure, time-scale invariant sound mix mapping matching the live Lake View garden.
 *
 * Reads the exact same normalized growth, mode, status and weather values:
 * - 0–15% Mist: quiet open air, empty foreground, rare distant bird. Water strictly 0.
 * - 15–35% First water: close thin spring trickle crossfading into soft flowing water.
 * - 35–55% Living shore: water leads, faint reeds/leaf brush enter.
 * - 55–75% Canopy: open air crossfades to warmer canopy rustle, water beneath, birds spaced out.
 * - 75–90% Evening: birds retire, soft warm insects enter, rare distant bamboo knock eligible.
 * - 90–100% Dusk: narrow mix of water, soft air, sparse insects.
 * - Break (Moonlight): continuous lake, slightly closer insects, softened wind, no daytime birds.
 */
export function computeSoundMix(input: SoundMixInput): SoundMixTarget {
  const p = clampProgress(input.progress);
  const weather: WeatherMode = isValidWeatherMode(input.weather) ? input.weather : 'clear';
  const mode: TimerMode = input.mode === 'break' ? 'break' : 'focus';
  const status: TimerStatus = input.status;
  const fadeMs = computeTransitionFadeMs(input.durationMinutes);

  const beds = emptyBeds();
  let birdWeight = 0;
  let bambooWeight = 0;
  let isDryBasin = false;

  if (mode === 'break') {
    // Moonlight break keeps the lake continuous, brings insects slightly closer,
    // softens wind, and omits daytime birds entirely.
    beds['water-flow'] = 0.34;
    beds['insects-evening'] = 0.30;
    beds['air-dawn'] = 0.14;
    birdWeight = 0;
    bambooWeight = 0.18;
    isDryBasin = false;
  } else if (status === 'idle') {
    // Gentle dawn preview when sound is opted in before starting a session
    beds['air-dawn'] = 0.32;
    birdWeight = 0.25;
    bambooWeight = 0;
    isDryBasin = true;
  } else {
    const growth = computeGardenGrowth(p);
    // Strict visual alignment: water only exists once spring starts (> 0.15)
    isDryBasin = p <= 0.15 || growth.pondFill <= 0;

    // 1. Air / Canopy transition
    // Cool open air dominates dawn, yields to warmer canopy 50–78%, returns softly in dusk.
    const canopyIn = easeInOutSine(rangeProgress(p, 0.44, 0.62));
    const canopyOut = 1 - easeInOutSine(rangeProgress(p, 0.76, 0.90));
    const canopyPresence = canopyIn * canopyOut;
    const duskAir = easeInOutSine(rangeProgress(p, 0.80, 0.96));
    const dawnAir = 1 - easeInOutSine(rangeProgress(p, 0.46, 0.64));

    beds['air-dawn'] = 0.36 * dawnAir + 0.18 * duskAir;
    beds['air-canopy'] = 0.30 * canopyPresence;

    // 2. Water layers (STRICTLY zero on dry basin p <= 0.15)
    if (!isDryBasin) {
      const trickleIn = easeInOutSine(rangeProgress(p, 0.15, 0.23));
      const trickleOut = 1 - easeInOutSine(rangeProgress(p, 0.28, 0.42));
      beds['water-trickle'] = 0.32 * trickleIn * trickleOut;

      const flowIn = easeInOutSine(rangeProgress(p, 0.20, 0.42));
      const duskNarrow = 1 - 0.16 * easeInOutSine(rangeProgress(p, 0.90, 1.0));
      beds['water-flow'] = 0.42 * flowIn * duskNarrow;
    }

    // 3. Living shore reeds & leaf brush (35–78%)
    const reedsIn = easeInOutSine(rangeProgress(p, 0.35, 0.48));
    const reedsOut = 1 - easeInOutSine(rangeProgress(p, 0.68, 0.78));
    beds['reeds-shore'] = 0.20 * reedsIn * reedsOut;

    // 4. Evening insects (enter smoothly at 74%, stay gentle through dusk)
    const insectsIn = easeInOutSine(rangeProgress(p, 0.74, 0.88));
    const insectsDuskTrim = 1 - 0.22 * easeInOutSine(rangeProgress(p, 0.92, 1.0));
    beds['insects-evening'] = 0.24 * insectsIn * insectsDuskTrim;

    // 5. Wildlife accents (sparse, continuous across sunrise drizzle, retired by dusk)
    // Dawn allows an occasional distant bird; canopy birdsong blooms continuously 24–86% with zero dead zone.
    const birdDawn = 0.28 * (1 - easeInOutSine(rangeProgress(p, 0.26, 0.46)));
    const birdCanopy =
      easeInOutSine(rangeProgress(p, 0.24, 0.52)) *
      (1 - easeInOutSine(rangeProgress(p, 0.72, 0.86)));
    birdWeight = Math.max(birdDawn, 0.82 * birdCanopy);

    // Single hollow bamboo knock eligible gently during evening (0.74–0.90)
    bambooWeight =
      0.55 *
      easeInOutSine(rangeProgress(p, 0.72, 0.80)) *
      (1 - easeInOutSine(rangeProgress(p, 0.88, 0.93)));
  }

  // Apply weather modifications (unknown/missing defaults safely to 'clear')
  let activeRainPresence = 0;
  if (weather === 'rain') {
    // Break mode stays serene moonlit night without restarting morning rain.
    // Focus sessions hold cozy rain at dawn and fade smoothly to 0 by 70%.
    const rainPresence =
      mode === 'break' ? 0 : status === 'idle' ? 1.0 : computeRainPresence(p);
    activeRainPresence = rainPresence;
    if (rainPresence > 0.004) {
      const blend = (damp: number) => 1 - (1 - damp) * rainPresence;

      beds['air-dawn'] *= blend(0.42);
      beds['air-canopy'] *= blend(0.42);
      beds['reeds-shore'] *= blend(0.22);
      beds['water-trickle'] *= blend(0.72);
      beds['water-flow'] *= blend(0.70);
      beds['insects-evening'] *= blend(0.48);
      birdWeight *= blend(0.42);
      bambooWeight *= blend(0.5);

      // Clearly audible gentle rainfall balanced against raw file RMS (-23 / -24.9 dB)
      beds['rain-soft'] = 0.52 * rainPresence;
      // Water impact droplets only when visible water exists and rain is still falling
      if (!isDryBasin && rainPresence > 0.01) {
        beds['rain-water'] = 0.36 * rainPresence;
      } else {
        beds['rain-water'] = 0;
      }
    }
  } else if (weather === 'snow') {
    // Quieter overall, dampened foliage and minimal wildlife; never a winter storm
    beds['air-dawn'] *= 0.52;
    beds['air-canopy'] *= 0.28;
    beds['reeds-shore'] = 0;
    beds['water-flow'] *= 0.72;
    beds['water-trickle'] *= 0.70;
    beds['insects-evening'] *= 0.25;
    birdWeight *= 0.25;
    bambooWeight *= 0.35;
    beds['snow-air'] = mode === 'break' ? 0.20 : 0.24;
  }

  // Status envelope (running = full, paused = quiet hush, completed = calm dusk summary)
  let statusMult = 1.0;
  if (status === 'paused') {
    statusMult = PAUSE_HUSH_MULTIPLIER;
  } else if (status === 'completed') {
    statusMult = COMPLETED_DUCK_MULTIPLIER;
  }

  const layerVols = sanitizeLayerVolumes(input.layerVolumes);

  // Relative user mixer multipliers (temple-bell and stone-milestone stay independent)
  beds['rain-soft'] *= layerVols.rain;
  beds['rain-water'] *= layerVols.rain;
  beds['water-trickle'] *= layerVols.water;
  beds['water-flow'] *= layerVols.water;
  beds['air-dawn'] *= layerVols.wind;
  beds['air-canopy'] *= layerVols.wind;
  beds['reeds-shore'] *= layerVols.wind;
  beds['snow-air'] *= layerVols.wind;
  beds['insects-evening'] *= layerVols.ambience;

  for (const id of ALL_BED_IDS) {
    beds[id] = roundGain(beds[id] * statusMult * MASTER_GAIN_CEILING);
  }

  // Strict hard guarantee: dry basin never outputs water layers regardless of rounding
  if (isDryBasin) {
    beds['water-trickle'] = 0;
    beds['water-flow'] = 0;
    beds['rain-water'] = 0;
  }

  // Enforce max 4 simultaneous continuous beds including weather,
  // protecting active rain layers from eviction while focus rain is falling.
  const protectedBeds: AudioBedId[] =
    weather === 'rain' && activeRainPresence > 0.004 && layerVols.rain > 0
      ? isDryBasin
        ? ['rain-soft']
        : ['rain-soft', 'rain-water']
      : [];
  const activeBedCount = enforceBedBudget(beds, protectedBeds);

  const effectiveBirdWeight = layerVols.birds > 0 ? clamp01(birdWeight) : 0;
  const effectiveBambooWeight = layerVols.ambience > 0 ? clamp01(bambooWeight) : 0;

  // Wildlife only runs during active live playback (never paused/idle/completed/dusk tail)
  const allowWildlife =
    status === 'running' &&
    (mode === 'break'
      ? effectiveBambooWeight > 0.05
      : effectiveBirdWeight > 0.05 || effectiveBambooWeight > 0.05);

  return {
    beds,
    activeBedCount,
    bedPans: BED_PANS,
    fadeMs,
    birdWeight: effectiveBirdWeight,
    birdGain: roundGain(0.30 * MASTER_GAIN_CEILING * layerVols.birds),
    bambooWeight: effectiveBambooWeight,
    bambooGain: roundGain(0.26 * MASTER_GAIN_CEILING * layerVols.ambience),
    allowWildlife,
    isDryBasin,
  };
}
