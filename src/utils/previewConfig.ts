import { type GardenSeason, isValidGardenSeason } from '../scene/seasons';

export type PreviewCameraPreset = 'normal' | 'finish';
export type PreviewWeather = 'clear' | 'rain' | 'snow';

export interface PreviewConfig {
  active: true;
  progress: number;
  showUi: boolean;
  weather: PreviewWeather;
  season?: GardenSeason;
  mode: 'focus' | 'break';
  cameraPreset: PreviewCameraPreset;
  seed: number;
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

/**
 * Dev-only visual preview harness parsed from URL query params:
 *   ?preview=1&p=0.5&ui=0&weather=clear&season=autumn&mode=focus&cam=normal&seed=108
 * Always returns null in production builds and never reads/writes localStorage.
 */
export function getPreviewConfig(): PreviewConfig | null {
  if (!import.meta.env?.DEV || typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('preview') !== '1') return null;
    const rawP = Number.parseFloat(params.get('p') ?? '0');
    const uiParam = params.get('ui');
    const weatherParam = params.get('weather');
    const seasonParam = params.get('season');
    const modeParam = params.get('mode');
    const camParam = params.get('cam');
    const rawSeed = Number.parseInt(params.get('seed') ?? '108', 10);

    const weather: PreviewWeather =
      weatherParam === 'clear' || weatherParam === 'snow' ? weatherParam : 'rain';
    const season: GardenSeason | undefined = isValidGardenSeason(seasonParam)
      ? seasonParam
      : undefined;
    const mode: 'focus' | 'break' = modeParam === 'break' ? 'break' : 'focus';
    const cameraPreset: PreviewCameraPreset = camParam === 'finish' ? 'finish' : 'normal';

    return {
      active: true,
      progress: clamp01(Number.isFinite(rawP) ? rawP : 0),
      showUi: uiParam !== '0',
      weather,
      season,
      mode,
      cameraPreset,
      seed: Number.isFinite(rawSeed) && rawSeed > 0 ? rawSeed : 108,
    };
  } catch {
    return null;
  }
}

export const DEV_PREVIEW_CONFIG: PreviewConfig | null = getPreviewConfig();
