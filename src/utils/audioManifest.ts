export type AudioBedId =
  | 'air-dawn'
  | 'air-canopy'
  | 'water-trickle'
  | 'water-flow'
  | 'reeds-shore'
  | 'insects-evening'
  | 'rain-soft'
  | 'rain-water'
  | 'snow-air';

export type AudioAccentId =
  | 'bird-distant-1'
  | 'bird-distant-2'
  | 'bird-distant-3'
  | 'bamboo-knock'
  | 'stone-milestone'
  | 'water-drop-1'
  | 'water-drop-2'
  | 'water-drop-3'
  | 'temple-bell';

export type AudioAssetId = AudioBedId | AudioAccentId;

export interface AudioAssetEntry {
  id: AudioAssetId;
  category: 'bed' | 'accent' | 'bell';
  loop: boolean;
  pan: number;
  durationSec: number;
  webmBytes: number;
  mp3Bytes: number;
  /** Priority tier for lazy post-opt-in loading (1 = immediate, 2 = early session, 3 = later/weather) */
  preloadTier: 1 | 2 | 3;
  /** Human-readable description of the non-musical texture/effect */
  description: string;
  /** Provenance recorded honestly from scripts/generate-audio.mjs */
  origin: string;
  license: string;
  attribution: string;
  /** Vite-compatible relative paths under public/audio (primary gapless WebM/Opus, MP3 fallback) */
  files: readonly [string, string];
}

const ORIGIN_NOTE = 'Original procedural non-musical render (scripts/generate-audio.mjs, 48kHz stereo)';
const LICENSE_NOTE = 'CC0-1.0 / Project original';
const ATTRIBUTION_NOTE = 'Bloomtime original audio asset';

export const AUDIO_MANIFEST: Record<AudioAssetId, AudioAssetEntry> = {
  'air-dawn': {
    id: 'air-dawn',
    category: 'bed',
    loop: true,
    pan: 0,
    durationSec: 24.0,
    webmBytes: 152576,
    mp3Bytes: 288768,
    preloadTier: 1,
    description: 'Cool open valley breeze through distant pines',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/air-dawn.webm', 'audio/air-dawn.mp3'],
  },
  'air-canopy': {
    id: 'air-canopy',
    category: 'bed',
    loop: true,
    pan: 0,
    durationSec: 24.0,
    webmBytes: 151552,
    mp3Bytes: 288768,
    preloadTier: 3,
    description: 'Warmer breeze through sakura and maple canopy',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/air-canopy.webm', 'audio/air-canopy.mp3'],
  },
  'water-trickle': {
    id: 'water-trickle',
    category: 'bed',
    loop: true,
    pan: 0.22,
    durationSec: 20.0,
    webmBytes: 130048,
    mp3Bytes: 240640,
    preloadTier: 2,
    description: 'Close thin spring trickle over stones',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/water-trickle.webm', 'audio/water-trickle.mp3'],
  },
  'water-flow': {
    id: 'water-flow',
    category: 'bed',
    loop: true,
    pan: 0.26,
    durationSec: 24.0,
    webmBytes: 155648,
    mp3Bytes: 288768,
    preloadTier: 2,
    description: 'Soft water flowing under the bridge',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/water-flow.webm', 'audio/water-flow.mp3'],
  },
  'reeds-shore': {
    id: 'reeds-shore',
    category: 'bed',
    loop: true,
    pan: -0.14,
    durationSec: 20.0,
    webmBytes: 114688,
    mp3Bytes: 240640,
    preloadTier: 3,
    description: 'Faint lakeside reeds and intermittent leaf brush',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/reeds-shore.webm', 'audio/reeds-shore.mp3'],
  },
  'insects-evening': {
    id: 'insects-evening',
    category: 'bed',
    loop: true,
    pan: 0,
    durationSec: 24.0,
    webmBytes: 175104,
    mp3Bytes: 288768,
    preloadTier: 3,
    description: 'Soft warm evening cricket chorus (no harsh pure tone)',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/insects-evening.webm', 'audio/insects-evening.mp3'],
  },
  'rain-soft': {
    id: 'rain-soft',
    category: 'bed',
    loop: true,
    pan: 0,
    durationSec: 24.0,
    webmBytes: 154624,
    mp3Bytes: 288768,
    preloadTier: 3,
    description: 'Light gentle rain pattering softly on leaves',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/rain-soft.webm', 'audio/rain-soft.mp3'],
  },
  'rain-water': {
    id: 'rain-water',
    category: 'bed',
    loop: true,
    pan: 0.24,
    durationSec: 20.0,
    webmBytes: 129024,
    mp3Bytes: 240640,
    preloadTier: 3,
    description: 'Soft rain tapping onto the lake surface',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/rain-water.webm', 'audio/rain-water.mp3'],
  },
  'snow-air': {
    id: 'snow-air',
    category: 'bed',
    loop: true,
    pan: 0,
    durationSec: 24.0,
    webmBytes: 154624,
    mp3Bytes: 288768,
    preloadTier: 3,
    description: 'Hushed dampened winter snowfall air',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/snow-air.webm', 'audio/snow-air.mp3'],
  },
  'bird-distant-1': {
    id: 'bird-distant-1',
    category: 'accent',
    loop: false,
    pan: -0.34,
    durationSec: 2.6,
    webmBytes: 12288,
    mp3Bytes: 36864,
    preloadTier: 2,
    description: 'Serene distant two-note valley bird call',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/bird-distant-1.webm', 'audio/bird-distant-1.mp3'],
  },
  'bird-distant-2': {
    id: 'bird-distant-2',
    category: 'accent',
    loop: false,
    pan: 0.38,
    durationSec: 2.8,
    webmBytes: 14336,
    mp3Bytes: 39936,
    preloadTier: 3,
    description: 'Soft distant mountain warbler phrase',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/bird-distant-2.webm', 'audio/bird-distant-2.mp3'],
  },
  'bird-distant-3': {
    id: 'bird-distant-3',
    category: 'accent',
    loop: false,
    pan: -0.22,
    durationSec: 2.9,
    webmBytes: 14336,
    mp3Bytes: 41984,
    preloadTier: 3,
    description: 'Quiet three-syllable distant morning call',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/bird-distant-3.webm', 'audio/bird-distant-3.mp3'],
  },
  'bamboo-knock': {
    id: 'bamboo-knock',
    category: 'accent',
    loop: false,
    pan: -0.45,
    durationSec: 1.9,
    webmBytes: 8192,
    mp3Bytes: 27648,
    preloadTier: 3,
    description: 'Hollow distant bamboo shishi-odoshi knock',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/bamboo-knock.webm', 'audio/bamboo-knock.mp3'],
  },
  'stone-milestone': {
    id: 'stone-milestone',
    category: 'accent',
    loop: false,
    pan: 0,
    durationSec: 1.1,
    webmBytes: 5120,
    mp3Bytes: 16384,
    preloadTier: 2,
    description: 'Understated smooth stone tap for Focus Path milestone',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/stone-milestone.webm', 'audio/stone-milestone.mp3'],
  },
  'water-drop-1': {
    id: 'water-drop-1',
    category: 'accent',
    loop: false,
    pan: 0,
    durationSec: 0.58,
    webmBytes: 3448,
    mp3Bytes: 9187,
    preloadTier: 2,
    description: 'Soft single pond water drop with delicate meniscus shimmer',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/water-drop-1.webm', 'audio/water-drop-1.mp3'],
  },
  'water-drop-2': {
    id: 'water-drop-2',
    category: 'accent',
    loop: false,
    pan: 0,
    durationSec: 0.64,
    webmBytes: 3818,
    mp3Bytes: 9918,
    preloadTier: 2,
    description: 'Slightly deeper muted pond drop resonance',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/water-drop-2.webm', 'audio/water-drop-2.mp3'],
  },
  'water-drop-3': {
    id: 'water-drop-3',
    category: 'accent',
    loop: false,
    pan: 0,
    durationSec: 0.52,
    webmBytes: 3425,
    mp3Bytes: 8090,
    preloadTier: 2,
    description: 'Light gentle surface water droplet touch',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/water-drop-3.webm', 'audio/water-drop-3.mp3'],
  },
  'temple-bell': {
    id: 'temple-bell',
    category: 'bell',
    loop: false,
    pan: 0,
    durationSec: 9.5,
    webmBytes: 82944,
    mp3Bytes: 134144,
    preloadTier: 1,
    description: 'Rounded bronze Japanese temple bell (bonsho)',
    origin: ORIGIN_NOTE,
    license: LICENSE_NOTE,
    attribution: ATTRIBUTION_NOTE,
    files: ['audio/temple-bell.webm', 'audio/temple-bell.mp3'],
  },
};

export const ALL_BED_IDS: readonly AudioBedId[] = [
  'air-dawn',
  'air-canopy',
  'water-trickle',
  'water-flow',
  'reeds-shore',
  'insects-evening',
  'rain-soft',
  'rain-water',
  'snow-air',
];

export const BIRD_ACCENT_IDS: readonly AudioAccentId[] = [
  'bird-distant-1',
  'bird-distant-2',
  'bird-distant-3',
];

export const WATER_DROP_IDS: readonly AudioAccentId[] = [
  'water-drop-1',
  'water-drop-2',
  'water-drop-3',
];

/**
 * Resolves a manifest relative path against Vite's BASE_URL safely in both
 * browser bundles and Node.js unit tests.
 */
export function resolveAudioAssetUrls(id: AudioAssetId): [string, string] {
  const entry = AUDIO_MANIFEST[id];
  const base =
    typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normBase = base.endsWith('/') ? base : `${base}/`;
  return [`${normBase}${entry.files[0]}`, `${normBase}${entry.files[1]}`];
}
