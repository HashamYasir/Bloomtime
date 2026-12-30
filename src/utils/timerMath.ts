import { QualityMode, isValidQualityMode } from './detectSoftwareGl';
import { type GardenSeason, isValidGardenSeason } from '../scene/seasons';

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
  version: 1 | 2 | 3 | 4 | 5 | 6;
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
  season?: GardenSeason;
  breakDurationMinutes?: number;
  notificationsEnabled?: boolean;
  // v6 reliable timing & session recovery fields
  sessionId?: string;
  startedAtMs?: number;
  deadlineAtMs?: number;
  pausedAtMs?: number;
  accumulatedPausedMs?: number;
  lastUpdatedAtMs?: number;
  completedSessionIds?: string[];
}

export interface RecoveredSessionSnapshot {
  sessionId: string;
  mode: TimerMode;
  savedStatus: 'running' | 'paused';
  durationMinutes: number;
  durationMs: number;
  elapsedMs: number;
  remainingMs: number;
  startedAtMs: number | null;
  deadlineAtMs: number | null;
  pausedAtMs: number | null;
  accumulatedPausedMs: number;
  gardenProgress: number;
  gardenSeed: number;
  weather: WeatherMode;
  season?: GardenSeason;
  focusPath: FocusPathData;
  lastUpdatedAtMs: number;
}

export type SessionRecoveryEvaluation =
  | { kind: 'none'; session: PersistedSession | null }
  | { kind: 'recover'; session: PersistedSession; recovery: RecoveredSessionSnapshot }
  | { kind: 'completed-offline'; session: PersistedSession; newlyCompleted: boolean };

export const PRESET_DURATIONS_MIN = [15, 25, 45, 60] as const;
export const BREAK_DURATION_OPTIONS = [5, 10, 15] as const;
export const DEFAULT_FOCUS_MINUTES = 25;
export const DEFAULT_BREAK_MINUTES = 5;
export const MIN_CUSTOM_MINUTES = 1;
export const MAX_CUSTOM_MINUTES = 180;
export const MAX_FOCUS_STEPS = 3;
export const MAX_COMPLETED_SESSION_IDS = 20;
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

/**
 * Returns independent completion flags for the 3 Focus Path stone slots.
 * Keeps each stone's 3D garden reward tied strictly to its own slot rather than the total count.
 */
export function getFocusStepFlags(path: FocusPathData): readonly [boolean, boolean, boolean] {
  return [
    Boolean(path.steps[0]?.done),
    Boolean(path.steps[1]?.done),
    Boolean(path.steps[2]?.done),
  ];
}

/**
 * Maps a garden stepping-stone index along the dawn → bridge → torii/pagoda trail
 * to the corresponding Focus Path stone slot (0, 1, or 2).
 */
export function getSteppingStoneSegment(stoneIndex: number): 0 | 1 | 2 {
  if (stoneIndex <= 3) return 0;
  if (stoneIndex <= 7) return 1;
  return 2;
}

export function minutesToMs(minutes: number): number {
  return Math.round(minutes * 60 * 1000);
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function generateSessionId(seed: number, nowMs: number = Date.now(), nonce?: string): string {
  const safeSeed = Number.isFinite(seed) && seed > 0 ? Math.floor(seed) : 108;
  const safeNow = Number.isFinite(nowMs) && nowMs > 0 ? Math.floor(nowMs) : 0;
  const suffix =
    nonce ??
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.floor(Math.random() * 0xffffffff).toString(36));
  return `${safeSeed}-${safeNow.toString(36)}-${suffix}`;
}

export function sanitizeCompletedSessionIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = raw.length - 1; i >= 0; i--) {
    const id = raw[i];
    if (typeof id !== 'string') continue;
    const trimmed = id.trim().slice(0, 96);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= MAX_COMPLETED_SESSION_IDS) break;
  }
  out.reverse();
  return out;
}

export function hasCompletedSessionId(ids: readonly string[] | undefined, sessionId: string | undefined): boolean {
  if (!ids || !sessionId) return false;
  return ids.includes(sessionId);
}

export function recordCompletedSessionId(
  ids: readonly string[] | undefined,
  sessionId: string | undefined,
): string[] {
  const base = Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && id.length > 0) : [];
  if (!sessionId) return sanitizeCompletedSessionIds(base);
  const filtered = base.filter((id) => id !== sessionId);
  filtered.push(sessionId.slice(0, 96));
  return filtered.slice(-MAX_COMPLETED_SESSION_IDS);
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

/**
 * Authoritative wall-clock elapsed calculation for a running session.
 * Prefers deadlineAtMs (drift-free across repeated pause/resume, throttling, sleep, and tab switches),
 * falls back to runStartedAtMs + baseElapsedMs, and strictly clamps to [0, durationMs].
 */
export function computeRunningElapsedMs(params: {
  durationMs: number;
  baseElapsedMs: number;
  runStartedAtMs: number | null;
  deadlineAtMs: number | null;
  nowMs: number;
}): number {
  const safeDuration = Number.isFinite(params.durationMs) && params.durationMs > 0 ? params.durationMs : 0;
  const safeBase =
    Number.isFinite(params.baseElapsedMs) && params.baseElapsedMs > 0
      ? Math.min(safeDuration, params.baseElapsedMs)
      : 0;
  if (safeDuration <= 0) return 0;

  if (params.deadlineAtMs !== null && Number.isFinite(params.deadlineAtMs)) {
    // Remaining time derives strictly from deadline - now; guard against backward clock jumps
    const rawElapsed = safeDuration - (params.deadlineAtMs - params.nowMs);
    if (!Number.isFinite(rawElapsed)) return safeBase;
    return Math.max(safeBase, Math.min(safeDuration, rawElapsed));
  }

  return computeElapsedMs(safeBase, params.runStartedAtMs, params.nowMs, safeDuration);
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

function toOptionalFinitePositiveMs(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : undefined;
}

function toSafeNonNegativeMs(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : 0;
}

/**
 * Parses and normalizes raw persisted JSON (versions 1–6) without mutating running/expired
 * session status or incrementing counters. Safe against corrupted, missing, or outdated data.
 */
export function parsePersistedSession(raw: string | null): PersistedSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (parsed.version !== 1 &&
        parsed.version !== 2 &&
        parsed.version !== 3 &&
        parsed.version !== 4 &&
        parsed.version !== 5 &&
        parsed.version !== 6)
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
    const elapsedMs =
      typeof parsed.elapsedMs === 'number' && Number.isFinite(parsed.elapsedMs)
        ? Math.max(0, Math.min(durationMs, parsed.elapsedMs))
        : 0;

    const completedCount =
      typeof parsed.completedCount === 'number' &&
      Number.isFinite(parsed.completedCount) &&
      parsed.completedCount >= 0
        ? Math.floor(parsed.completedCount)
        : 0;

    const gardenSeed =
      typeof parsed.gardenSeed === 'number' && Number.isFinite(parsed.gardenSeed) && parsed.gardenSeed > 0
        ? Math.floor(parsed.gardenSeed)
        : 108;

    const savedAtMs = toOptionalFinitePositiveMs(parsed.savedAtMs);
    const startedAtMs = toOptionalFinitePositiveMs(parsed.startedAtMs);
    const deadlineAtMs = toOptionalFinitePositiveMs(parsed.deadlineAtMs);
    const pausedAtMs = toOptionalFinitePositiveMs(parsed.pausedAtMs);
    const accumulatedPausedMs = toSafeNonNegativeMs(parsed.accumulatedPausedMs);
    const lastUpdatedAtMs = toOptionalFinitePositiveMs(parsed.lastUpdatedAtMs) ?? savedAtMs;
    const completedSessionIds = sanitizeCompletedSessionIds(parsed.completedSessionIds);
    const rawSessionId =
      typeof parsed.sessionId === 'string' && parsed.sessionId.trim().length > 0
        ? parsed.sessionId.trim().slice(0, 96)
        : undefined;

    const muted = typeof parsed.muted === 'boolean' ? parsed.muted : true;
    const reducedMotion = typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : false;
    const qualityMode: QualityMode = isValidQualityMode(parsed.qualityMode)
      ? parsed.qualityMode
      : 'auto';
    const focusPath = sanitizeFocusPath(parsed.focusPath);
    const weather: WeatherMode =
      mode === 'focus' && rawStatus === 'idle'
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
    const season: GardenSeason = isValidGardenSeason(parsed.season) ? parsed.season : 'spring';

    return {
      version: 6,
      mode,
      status: rawStatus,
      durationMinutes,
      durationMs,
      elapsedMs:
        rawStatus === 'completed' ? durationMs : rawStatus === 'idle' ? 0 : elapsedMs,
      gardenSeed,
      completedCount,
      muted,
      reducedMotion,
      qualityMode,
      focusPath,
      savedAtMs,
      weather,
      season,
      breakDurationMinutes,
      notificationsEnabled,
      sessionId: rawSessionId,
      startedAtMs,
      deadlineAtMs,
      pausedAtMs,
      accumulatedPausedMs,
      lastUpdatedAtMs,
      completedSessionIds,
    };
  } catch {
    return null;
  }
}

/**
 * Evaluates a parsed session snapshot on boot to determine whether to:
 * - show the compact recovery prompt for a valid unfinished session (`recover`),
 * - gracefully complete an expired running session exactly once (`completed-offline`),
 * - or open normally (`none`).
 */
export function evaluateSessionRecovery(
  session: PersistedSession | null,
  nowMs: number = Date.now(),
): SessionRecoveryEvaluation {
  if (!session) return { kind: 'none', session: null };
  if (session.status === 'idle' || session.status === 'completed') {
    return { kind: 'none', session };
  }

  const sessionId =
    session.sessionId ??
    generateSessionId(
      session.gardenSeed,
      session.startedAtMs ?? session.savedAtMs ?? nowMs,
      'legacy',
    );
  const completedIds = session.completedSessionIds ?? [];
  const alreadyCompleted = hasCompletedSessionId(completedIds, sessionId);

  if (alreadyCompleted) {
    return {
      kind: 'completed-offline',
      newlyCompleted: false,
      session: {
        ...session,
        sessionId,
        status: 'completed',
        elapsedMs: session.durationMs,
        deadlineAtMs: undefined,
        pausedAtMs: undefined,
        lastUpdatedAtMs: nowMs,
        savedAtMs: nowMs,
        completedSessionIds: completedIds,
      },
    };
  }

  if (session.status === 'paused') {
    const remainingMs = computeRemainingMs(session.elapsedMs, session.durationMs);
    if (remainingMs <= 0) {
      const nextCount = session.mode === 'focus' ? session.completedCount + 1 : session.completedCount;
      return {
        kind: 'completed-offline',
        newlyCompleted: true,
        session: {
          ...session,
          sessionId,
          status: 'completed',
          elapsedMs: session.durationMs,
          deadlineAtMs: undefined,
          pausedAtMs: undefined,
          completedCount: nextCount,
          completedSessionIds: recordCompletedSessionId(completedIds, sessionId),
          lastUpdatedAtMs: nowMs,
          savedAtMs: nowMs,
        },
      };
    }

    const gardenProgress = session.mode === 'break' ? 1 : computeProgress(session.elapsedMs, session.durationMs);
    return {
      kind: 'recover',
      session: { ...session, sessionId },
      recovery: {
        sessionId,
        mode: session.mode,
        savedStatus: 'paused',
        durationMinutes: session.durationMinutes,
        durationMs: session.durationMs,
        elapsedMs: session.elapsedMs,
        remainingMs,
        startedAtMs: session.startedAtMs ?? null,
        deadlineAtMs: null,
        pausedAtMs: session.pausedAtMs ?? session.savedAtMs ?? nowMs,
        accumulatedPausedMs: session.accumulatedPausedMs ?? 0,
        gardenProgress,
        gardenSeed: session.gardenSeed,
        weather: session.weather ?? DEFAULT_FOCUS_WEATHER,
        season: isValidGardenSeason(session.season) ? session.season : 'spring',
        focusPath: session.focusPath,
        lastUpdatedAtMs: session.lastUpdatedAtMs ?? session.savedAtMs ?? nowMs,
      },
    };
  }

  // session.status === 'running'
  let computedElapsed = session.elapsedMs;
  let effectiveDeadline: number | null = null;
  let effectiveSavedStatus: 'running' | 'paused' = 'running';

  if (session.deadlineAtMs !== undefined && Number.isFinite(session.deadlineAtMs)) {
    const rawElapsed = session.durationMs - (session.deadlineAtMs - nowMs);
    if (Number.isFinite(rawElapsed)) {
      computedElapsed = Math.max(session.elapsedMs, Math.min(session.durationMs, rawElapsed));
      effectiveDeadline = session.deadlineAtMs;
    } else {
      effectiveSavedStatus = 'paused';
    }
  } else if (session.savedAtMs !== undefined && Number.isFinite(session.savedAtMs)) {
    const gapMs = nowMs - session.savedAtMs;
    if (gapMs >= 0 && gapMs < RUNNING_RESUME_MAX_GAP_MS) {
      computedElapsed = Math.min(session.durationMs, session.elapsedMs + gapMs);
      effectiveDeadline = nowMs + Math.max(0, session.durationMs - computedElapsed);
    } else if (gapMs >= RUNNING_RESUME_MAX_GAP_MS && session.elapsedMs + gapMs >= session.durationMs) {
      // Legacy running session without deadline expired long ago: complete once cleanly
      computedElapsed = session.durationMs;
    } else {
      effectiveSavedStatus = 'paused';
    }
  } else {
    // Legacy running session with neither deadlineAtMs nor savedAtMs -> restore paused safely
    effectiveSavedStatus = 'paused';
  }

  if (computedElapsed >= session.durationMs) {
    const nextCount = session.mode === 'focus' ? session.completedCount + 1 : session.completedCount;
    return {
      kind: 'completed-offline',
      newlyCompleted: true,
      session: {
        ...session,
        sessionId,
        status: 'completed',
        elapsedMs: session.durationMs,
        deadlineAtMs: undefined,
        pausedAtMs: undefined,
        completedCount: nextCount,
        completedSessionIds: recordCompletedSessionId(completedIds, sessionId),
        lastUpdatedAtMs: nowMs,
        savedAtMs: nowMs,
      },
    };
  }

  const remainingMs = computeRemainingMs(computedElapsed, session.durationMs);
  const gardenProgress = session.mode === 'break' ? 1 : computeProgress(computedElapsed, session.durationMs);
  return {
    kind: 'recover',
    session: { ...session, sessionId },
    recovery: {
      sessionId,
      mode: session.mode,
      savedStatus: effectiveSavedStatus,
      durationMinutes: session.durationMinutes,
      durationMs: session.durationMs,
      elapsedMs: computedElapsed,
      remainingMs,
      startedAtMs: session.startedAtMs ?? null,
      deadlineAtMs: effectiveSavedStatus === 'running' ? effectiveDeadline : null,
      pausedAtMs: effectiveSavedStatus === 'paused' ? (session.pausedAtMs ?? nowMs) : null,
      accumulatedPausedMs: session.accumulatedPausedMs ?? 0,
      gardenProgress,
      gardenSeed: session.gardenSeed,
      weather: session.weather ?? DEFAULT_FOCUS_WEATHER,
      season: isValidGardenSeason(session.season) ? session.season : 'spring',
      focusPath: session.focusPath,
      lastUpdatedAtMs: session.lastUpdatedAtMs ?? session.savedAtMs ?? nowMs,
    },
  };
}

/**
 * Safely parses persisted session data from localStorage (supports V1–V6).
 * Legacy theme/preset fields are gracefully ignored so existing sessions migrate cleanly.
 * Running sessions saved with a wall-clock `savedAtMs` keep running across reloads if the
 * gap is under 10 minutes (completing if time expired); otherwise they restore as paused.
 */
export function deserializeSession(
  raw: string | null,
  nowMs: number = Date.now(),
): PersistedSession | null {
  const parsed = parsePersistedSession(raw);
  if (!parsed) return null;

  let completedCount = parsed.completedCount;
  let restoredStatus: TimerStatus = parsed.status;
  let restoredElapsed = parsed.elapsedMs;
  let completedSessionIds = parsed.completedSessionIds ?? [];

  if (parsed.status === 'running') {
    const gapMs = parsed.savedAtMs !== undefined ? nowMs - parsed.savedAtMs : Infinity;
    if (gapMs >= 0 && gapMs < RUNNING_RESUME_MAX_GAP_MS) {
      const advanced = Math.min(parsed.durationMs, parsed.elapsedMs + gapMs);
      restoredElapsed = advanced;
      if (advanced >= parsed.durationMs) {
        restoredStatus = 'completed';
        if (parsed.mode === 'focus' && !hasCompletedSessionId(completedSessionIds, parsed.sessionId)) {
          completedCount += 1;
          completedSessionIds = recordCompletedSessionId(completedSessionIds, parsed.sessionId);
        }
      } else {
        restoredStatus = 'running';
      }
    } else {
      restoredStatus = parsed.elapsedMs >= parsed.durationMs ? 'completed' : 'paused';
    }
  } else if (parsed.status === 'completed') {
    restoredElapsed = parsed.durationMs;
  } else if (parsed.status === 'idle') {
    restoredElapsed = 0;
  }

  return {
    ...parsed,
    version: 5,
    status: restoredStatus,
    elapsedMs: restoredElapsed,
    completedCount,
    savedAtMs: restoredStatus === 'running' ? nowMs : parsed.savedAtMs,
    completedSessionIds,
  };
}
