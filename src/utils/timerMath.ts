import { QualityMode, isValidQualityMode } from './detectSoftwareGl';

export type TimerMode = 'focus' | 'break';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface FocusStep {
  id: string;
  text: string;
  done: boolean;
}

export interface FocusPathData {
  task: string;
  steps: FocusStep[];
}

export type WeatherMode = 'clear' | 'rain' | 'snow';

export interface PersistedSession {
  version: 1 | 2 | 3 | 4 | 5;
  mode: TimerMode;
  status: TimerStatus;
  durationMinutes: number;
  durationMs: number;
  elapsedMs: number;
  gardenSeed: number;
  completedCount: number;
  muted: boolean;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  focusPath: FocusPathData;
  savedAtMs?: number;
  weather?: WeatherMode;
  breakDurationMinutes?: number;
  notificationsEnabled?: boolean;
}

export const PRESET_DURATIONS_MIN = [15, 25, 45, 60] as const;
export const BREAK_DURATION_OPTIONS = [5, 10, 15] as const;
export const DEFAULT_FOCUS_MINUTES = 25;
export const DEFAULT_BREAK_MINUTES = 5;
export const MIN_CUSTOM_MINUTES = 1;
export const MAX_CUSTOM_MINUTES = 180;
export const MAX_FOCUS_STEPS = 3;
export const RUNNING_RESUME_MAX_GAP_MS = 10 * 60 * 1000;
export const SAVE_INTERVAL_MS = 5000;

export const DEFAULT_FOCUS_WEATHER: WeatherMode = 'rain';

export function pickWeatherForSeed(seed: number): WeatherMode {
  const n = Math.abs(Math.floor(Number.isFinite(seed) ? seed : 108)) % 10;
  if (n <= 5) return 'clear';
  if (n <= 8) return 'rain';
  return 'snow';
}

export function isValidWeatherMode(val: unknown): val is WeatherMode {
  return val === 'clear' || val === 'rain' || val === 'snow';
}

export function createEmptyFocusPath(): FocusPathData {
  return { task: '', steps: [] };
}

export function sanitizeFocusPath(raw: unknown): FocusPathData {
  if (!raw || typeof raw !== 'object') return createEmptyFocusPath();
  const obj = raw as Partial<FocusPathData>;
  const task = typeof obj.task === 'string' ? obj.task.slice(0, 90) : '';
  const steps: FocusStep[] = Array.isArray(obj.steps)
    ? obj.steps
        .filter((s): s is FocusStep => Boolean(s && typeof s === 'object' && typeof s.text === 'string'))
        .slice(0, MAX_FOCUS_STEPS)
        .map((s, idx) => ({
          id: typeof s.id === 'string' && s.id.length > 0 ? s.id.slice(0, 32) : `step-${idx + 1}`,
          text: s.text.slice(0, 72),
          done: Boolean(s.done),
        }))
    : [];
  return { task, steps };
}

export function countCompletedSteps(path: FocusPathData): number {
  return path.steps.reduce((acc, s) => acc + (s.done ? 1 : 0), 0);
}

export function minutesToMs(minutes: number): number {
  return Math.round(minutes * 60 * 1000);
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function computeElapsedMs(
  baseElapsedMs: number,
  runStartedAtMs: number | null,
  nowMs: number,
  durationMs: number,
): number {
  const safeBase = Number.isFinite(baseElapsedMs) && baseElapsedMs > 0 ? baseElapsedMs : 0;
  const safeDuration = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
  if (runStartedAtMs === null || !Number.isFinite(runStartedAtMs)) {
    return Math.min(safeDuration, safeBase);
  }
  const delta = Math.max(0, nowMs - runStartedAtMs);
  return Math.min(safeDuration, safeBase + delta);
}

export function computeProgress(elapsedMs: number, durationMs: number): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return 0;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return clampProgress(elapsedMs / durationMs);
}

export function computeRemainingMs(elapsedMs: number, durationMs: number): number {
  const safeDuration = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
  const safeElapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  return Math.max(0, safeDuration - safeElapsed);
}

export function formatCountdown(remainingMs: number): string {
  const safeMs = Number.isFinite(remainingMs) && remainingMs > 0 ? remainingMs : 0;
  const totalSeconds = Math.ceil(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatDurationLabel(minutes: number): string {
  const rounded = Math.max(1, Math.round(minutes));
  if (rounded >= 60) {
    const hrs = Math.floor(rounded / 60);
    const rem = rounded % 60;
    return rem === 0 ? `${hrs} hr` : `${hrs} hr ${rem} min`;
  }
  return `${rounded} min`;
}

export function validateCustomMinutes(
  raw: string,
): { valid: true; minutes: number } | { valid: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: 'Enter a number of minutes.' };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { valid: false, error: 'Use whole minutes between 1 and 180.' };
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < MIN_CUSTOM_MINUTES || parsed > MAX_CUSTOM_MINUTES) {
    return {
      valid: false,
      error: `Choose between ${MIN_CUSTOM_MINUTES} and ${MAX_CUSTOM_MINUTES} minutes.`,
    };
  }
  return { valid: true, minutes: parsed };
}

/**
 * Safely parses persisted session data from localStorage (supports V1–V4).
 * Legacy theme/preset fields are gracefully ignored so existing sessions migrate cleanly.
 * Running sessions saved with a wall-clock `savedAtMs` keep running across reloads if the
 * gap is under 10 minutes (completing if time expired); otherwise they restore as paused.
 */
export function deserializeSession(
  raw: string | null,
  nowMs: number = Date.now(),
): PersistedSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    if (
      !parsed ||
      (parsed.version !== 1 &&
        parsed.version !== 2 &&
        parsed.version !== 3 &&
        parsed.version !== 4 &&
        parsed.version !== 5)
    ) {
      return null;
    }

    const mode: TimerMode = parsed.mode === 'break' ? 'break' : 'focus';
    const rawStatus = parsed.status;
    if (
      rawStatus !== 'idle' &&
      rawStatus !== 'running' &&
      rawStatus !== 'paused' &&
      rawStatus !== 'completed'
    ) {
      return null;
    }

    const durationMinutes =
      typeof parsed.durationMinutes === 'number' &&
      Number.isFinite(parsed.durationMinutes) &&
      parsed.durationMinutes >= MIN_CUSTOM_MINUTES &&
      parsed.durationMinutes <= MAX_CUSTOM_MINUTES
        ? Math.round(parsed.durationMinutes)
        : mode === 'break'
          ? DEFAULT_BREAK_MINUTES
          : DEFAULT_FOCUS_MINUTES;

    const durationMs = minutesToMs(durationMinutes);
    const rawElapsed =
      typeof parsed.elapsedMs === 'number' && Number.isFinite(parsed.elapsedMs)
        ? Math.max(0, Math.min(durationMs, parsed.elapsedMs))
        : 0;

    let completedCount =
      typeof parsed.completedCount === 'number' &&
      Number.isFinite(parsed.completedCount) &&
      parsed.completedCount >= 0
        ? Math.floor(parsed.completedCount)
        : 0;

    const savedAtMs =
      typeof parsed.savedAtMs === 'number' && Number.isFinite(parsed.savedAtMs)
        ? parsed.savedAtMs
        : undefined;

    let restoredStatus: TimerStatus = rawStatus;
    let restoredElapsed = rawElapsed;

    if (rawStatus === 'running') {
      const gapMs = savedAtMs !== undefined ? nowMs - savedAtMs : Infinity;
      if (gapMs >= 0 && gapMs < RUNNING_RESUME_MAX_GAP_MS) {
        const advanced = Math.min(durationMs, rawElapsed + gapMs);
        restoredElapsed = advanced;
        if (advanced >= durationMs) {
          restoredStatus = 'completed';
          if (mode === 'focus') {
            completedCount += 1;
          }
        } else {
          restoredStatus = 'running';
        }
      } else {
        restoredStatus = rawElapsed >= durationMs ? 'completed' : 'paused';
      }
    } else if (rawStatus === 'completed') {
      restoredElapsed = durationMs;
    } else if (rawStatus === 'idle') {
      restoredElapsed = 0;
    }

    const gardenSeed =
      typeof parsed.gardenSeed === 'number' && Number.isFinite(parsed.gardenSeed) && parsed.gardenSeed > 0
        ? Math.floor(parsed.gardenSeed)
        : 108;

    const muted = typeof parsed.muted === 'boolean' ? parsed.muted : true;
    const reducedMotion = typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : false;
    const qualityMode: QualityMode = isValidQualityMode(parsed.qualityMode)
      ? parsed.qualityMode
      : 'auto';
    const focusPath = sanitizeFocusPath(parsed.focusPath);
    const weather: WeatherMode =
      mode === 'focus' && restoredStatus === 'idle'
        ? DEFAULT_FOCUS_WEATHER
        : isValidWeatherMode(parsed.weather)
          ? parsed.weather
          : DEFAULT_FOCUS_WEATHER;
    const breakDurationMinutes =
      parsed.breakDurationMinutes === 5 ||
      parsed.breakDurationMinutes === 10 ||
      parsed.breakDurationMinutes === 15
        ? parsed.breakDurationMinutes
        : DEFAULT_BREAK_MINUTES;
    const notificationsEnabled =
      typeof parsed.notificationsEnabled === 'boolean' ? parsed.notificationsEnabled : false;

    return {
      version: 5,
      mode,
      status: restoredStatus,
      durationMinutes,
      durationMs,
      elapsedMs: restoredElapsed,
      gardenSeed,
      completedCount,
      muted,
      reducedMotion,
      qualityMode,
      focusPath,
      savedAtMs: restoredStatus === 'running' ? nowMs : savedAtMs,
      weather,
      breakDurationMinutes,
      notificationsEnabled,
    };
  } catch {
    return null;
  }
}
