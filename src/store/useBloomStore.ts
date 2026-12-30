import { create } from 'zustand';
import { bloomAudio } from '../utils/ambientAudio';
import { QualityMode } from '../utils/detectSoftwareGl';
import {
  DEFAULT_BREAK_MINUTES,
  DEFAULT_FOCUS_MINUTES,
  DEFAULT_FOCUS_WEATHER,
  FocusPathData,
  MAX_FOCUS_STEPS,
  PersistedSession,
  RecoveredSessionSnapshot,
  TimerMode,
  TimerStatus,
  WeatherMode,
  computeProgress,
  computeRemainingMs,
  computeRunningElapsedMs,
  createEmptyFocusPath,
  evaluateSessionRecovery,
  generateSessionId,
  hasCompletedSessionId,
  minutesToMs,
  parsePersistedSession,
  recordCompletedSessionId,
} from '../utils/timerMath';

import { DEV_PREVIEW_CONFIG } from '../utils/previewConfig';
import type { ReminderFrequency } from '../utils/reminderLogic';
import {
  DEFAULT_LAYER_VOLUMES,
  sanitizeLayerVolumes,
  type AudioLayerKey,
  type AudioLayerVolumes,
} from '../utils/soundMix';
import {
  type GardenSeason,
  readSeasonPref,
  sanitizeGardenSeason,
  writeSeasonPref,
} from '../scene/seasons';

const STORAGE_KEY = 'bloomtime.session.v1';
const REMINDERS_STORAGE_KEY = 'bloomtime.reminders.enabled';
const REMINDER_FREQ_STORAGE_KEY = 'bloomtime.reminders.frequency';
const AUDIO_LAYERS_STORAGE_KEY = 'bloomtime.audio.layers.v1';

function readAudioLayerVolumesPref(): AudioLayerVolumes {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') {
    return { ...DEFAULT_LAYER_VOLUMES };
  }
  try {
    const raw = window.localStorage.getItem(AUDIO_LAYERS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LAYER_VOLUMES };
    return sanitizeLayerVolumes(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_LAYER_VOLUMES };
  }
}

function writeAudioLayerVolumesPref(volumes: AudioLayerVolumes): void {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_LAYERS_STORAGE_KEY, JSON.stringify(volumes));
  } catch {
    // ignore quota or privacy mode errors
  }
}

function readRemindersPref(): boolean {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(REMINDERS_STORAGE_KEY);
    if (raw === '0') return false;
    if (raw === '1') return true;
  } catch {
    // ignore storage access issues
  }
  return false;
}

function writeRemindersPref(enabled: boolean): void {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REMINDERS_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore quota or privacy mode errors
  }
}

function readReminderFrequencyPref(): ReminderFrequency {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return 'balanced';
  try {
    const raw = window.localStorage.getItem(REMINDER_FREQ_STORAGE_KEY);
    if (raw === 'rare' || raw === 'balanced' || raw === 'frequent') return raw;
  } catch {
    // ignore storage access issues
  }
  return 'balanced';
}

function writeReminderFrequencyPref(freq: ReminderFrequency): void {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REMINDER_FREQ_STORAGE_KEY, freq);
  } catch {
    // ignore quota or privacy mode errors
  }
}

function readRawStorage(): PersistedSession | null {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return null;
  try {
    return parsePersistedSession(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeStorage(snapshot: PersistedSession): void {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore quota or privacy mode errors
  }
}

function consumeDevAutostartFlag(): boolean {
  if (!import.meta.env?.DEV || typeof window === 'undefined') return false;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('autostart') !== '1') return false;
    url.searchParams.delete('autostart');
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    return true;
  } catch {
    return false;
  }
}

function getInitialReducedMotion(savedValue?: boolean): boolean {
  if (typeof savedValue === 'boolean') return savedValue;
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export interface BloomState {
  sessionId: string;
  mode: TimerMode;
  status: TimerStatus;
  durationMinutes: number;
  durationMs: number;
  baseElapsedMs: number;
  startedAtMs: number | null;
  runStartedAtMs: number | null;
  deadlineAtMs: number | null;
  pausedAtMs: number | null;
  accumulatedPausedMs: number;
  completedSessionIds: string[];
  pendingRecovery: RecoveredSessionSnapshot | null;
  elapsedMs: number;
  gardenProgress: number;
  gardenSeed: number;
  completedCount: number;
  muted: boolean;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  controlsHidden: boolean;
  settingsOpen: boolean;
  focusPathExpanded: boolean;
  isFullscreen: boolean;
  customOpen: boolean;
  focusPath: FocusPathData;
  weather: WeatherMode;
  season: GardenSeason;
  breakDurationMinutes: number;
  notificationsEnabled: boolean;
  remindersEnabled: boolean;
  reminderFrequency: ReminderFrequency;
  audioLayerVolumes: AudioLayerVolumes;

  setDuration: (minutes: number) => void;
  setSeason: (season: GardenSeason) => void;
  setBreakDuration: (minutes: 5 | 10 | 15) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setCustomOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setFocusPathExpanded: (expanded: boolean) => void;
  setQualityMode: (mode: QualityMode) => void;
  setFocusTask: (task: string) => void;
  addFocusStep: (text: string) => void;
  toggleFocusStep: (id: string) => void;
  removeFocusStep: (id: string) => void;
  clearFocusPath: () => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  startBreak: () => void;
  growAnotherGarden: () => void;
  continueRecoveredSession: () => void;
  dismissRecoveredSession: () => void;
  toggleMute: () => void;
  setAudioLayerVolume: (layer: AudioLayerKey, value: number) => void;
  resetAudioLayerVolumes: () => void;
  toggleReducedMotion: () => void;
  toggleReminders: () => void;
  setReminderFrequency: (frequency: ReminderFrequency) => void;
  toggleControlsHidden: () => void;
  setFullscreen: (value: boolean) => void;
  tick: () => void;
  persistSnapshot: () => void;
}

const nowAtBoot = Date.now();
const rawSaved = readRawStorage();
const recoveryEval = DEV_PREVIEW_CONFIG
  ? { kind: 'none' as const, session: null }
  : evaluateSessionRecovery(rawSaved, nowAtBoot);

const bootSaved = recoveryEval.session;
const bootPendingRecovery: RecoveredSessionSnapshot | null =
  recoveryEval.kind === 'recover' ? recoveryEval.recovery : null;

// Persist immediately if an expired running session completed offline so future reloads stay deduplicated
if (recoveryEval.kind === 'completed-offline' && recoveryEval.newlyCompleted && !DEV_PREVIEW_CONFIG) {
  writeStorage(recoveryEval.session);
}

export interface CompletedFocusEvent {
  sessionId: string;
  completedAtMs: number;
  durationMinutes: number;
  durationMs: number;
  focusTask: string;
  totalSteps: number;
  completedSteps: number;
  stepFlags: [boolean, boolean, boolean];
  gardenSeed: number;
  weather: WeatherMode;
  season: GardenSeason;
  source: 'live' | 'offline-recovery';
}

type FocusCompletionListener = (event: CompletedFocusEvent) => void;
let focusCompletionListener: FocusCompletionListener | null = null;
let pendingOfflineJournalEvent: CompletedFocusEvent | null =
  recoveryEval.kind === 'completed-offline' &&
  recoveryEval.newlyCompleted &&
  recoveryEval.session.mode === 'focus' &&
  Boolean(recoveryEval.session.sessionId) &&
  !DEV_PREVIEW_CONFIG
    ? {
        sessionId: recoveryEval.session.sessionId as string,
        completedAtMs: recoveryEval.session.savedAtMs || nowAtBoot,
        durationMinutes: recoveryEval.session.durationMinutes,
        durationMs: recoveryEval.session.durationMs,
        focusTask: recoveryEval.session.focusPath?.task ?? '',
        totalSteps: recoveryEval.session.focusPath?.steps.length ?? 0,
        completedSteps: (recoveryEval.session.focusPath?.steps ?? []).filter((st) => st.done).length,
        stepFlags: [
          Boolean(recoveryEval.session.focusPath?.steps[0]?.done),
          Boolean(recoveryEval.session.focusPath?.steps[1]?.done),
          Boolean(recoveryEval.session.focusPath?.steps[2]?.done),
        ],
        gardenSeed: recoveryEval.session.gardenSeed,
        weather: recoveryEval.session.weather ?? 'clear',
        season: sanitizeGardenSeason(recoveryEval.session.season),
        source: 'offline-recovery',
      }
    : null;

export function registerFocusCompletionListener(listener: FocusCompletionListener | null): void {
  focusCompletionListener = listener;
  if (listener && pendingOfflineJournalEvent) {
    const evt = pendingOfflineJournalEvent;
    pendingOfflineJournalEvent = null;
    listener(evt);
  }
}

const autostart =
  !DEV_PREVIEW_CONFIG && !bootPendingRecovery && bootSaved?.status !== 'completed' && consumeDevAutostartFlag();

const initialSeed = DEV_PREVIEW_CONFIG?.seed ?? bootPendingRecovery?.gardenSeed ?? bootSaved?.gardenSeed ?? 108;
const initialMode: TimerMode = DEV_PREVIEW_CONFIG
  ? DEV_PREVIEW_CONFIG.mode
  : autostart
    ? 'focus'
    : bootPendingRecovery
      ? bootPendingRecovery.mode
      : (bootSaved?.mode ?? 'focus');
const initialDurationMinutes = bootPendingRecovery
  ? bootPendingRecovery.durationMinutes
  : (bootSaved?.durationMinutes ?? DEFAULT_FOCUS_MINUTES);
const initialDurationMs = minutesToMs(initialDurationMinutes);
const initialStatus: TimerStatus = DEV_PREVIEW_CONFIG
  ? 'idle'
  : autostart
    ? 'running'
    : bootPendingRecovery
      ? 'idle' // Wait calmly for user choice ("Continue Session" / "Start Fresh")
      : (bootSaved?.status ?? 'idle');
const initialElapsedMs = DEV_PREVIEW_CONFIG
  ? Math.round(DEV_PREVIEW_CONFIG.progress * initialDurationMs)
  : autostart
    ? 0
    : bootPendingRecovery
      ? bootPendingRecovery.elapsedMs
      : (bootSaved?.elapsedMs ?? 0);
const initialStartedAtMs = autostart ? nowAtBoot : (bootPendingRecovery?.startedAtMs ?? bootSaved?.startedAtMs ?? null);
const initialRunStarted = initialStatus === 'running' ? nowAtBoot : null;
const initialDeadlineAtMs = initialStatus === 'running' ? nowAtBoot + computeRemainingMs(initialElapsedMs, initialDurationMs) : null;
const initialPausedAtMs = initialStatus === 'paused' ? (bootSaved?.pausedAtMs ?? nowAtBoot) : null;
const initialAccumulatedPausedMs = bootPendingRecovery?.accumulatedPausedMs ?? bootSaved?.accumulatedPausedMs ?? 0;
const initialCompletedIds = bootSaved?.completedSessionIds ?? [];
const initialSessionId =
  bootPendingRecovery?.sessionId ??
  bootSaved?.sessionId ??
  generateSessionId(initialSeed, nowAtBoot);

const initialGardenProgress = DEV_PREVIEW_CONFIG
  ? DEV_PREVIEW_CONFIG.progress
  : initialMode === 'break'
    ? 1
    : initialStatus === 'completed'
      ? 1
      : bootPendingRecovery
        ? bootPendingRecovery.gardenProgress
        : computeProgress(initialElapsedMs, initialDurationMs);
const initialWeather: WeatherMode = DEV_PREVIEW_CONFIG
  ? DEV_PREVIEW_CONFIG.weather
  : bootPendingRecovery
    ? bootPendingRecovery.weather
    : bootSaved && bootSaved.status === 'completed' && bootSaved.weather
      ? bootSaved.weather
      : DEFAULT_FOCUS_WEATHER;
const initialSeason: GardenSeason =
  DEV_PREVIEW_CONFIG?.season ??
  (bootPendingRecovery?.season ? sanitizeGardenSeason(bootPendingRecovery.season) : readSeasonPref());

const initialAudioLayerVolumes = readAudioLayerVolumesPref();
bloomAudio.setLayerVolumes(initialAudioLayerVolumes);

export const useBloomStore = create<BloomState>((set, get) => {
  const persist = (overrides?: Partial<PersistedSession>) => {
    const s = get();
    // Do not overwrite an unacknowledged recovered session during passive pref/idle writes
    if (s.pendingRecovery && !overrides?.status) return;
    const now = Date.now();
    const currentElapsed =
      s.status === 'running'
        ? computeRunningElapsedMs({
            durationMs: s.durationMs,
            baseElapsedMs: s.baseElapsedMs,
            runStartedAtMs: s.runStartedAtMs,
            deadlineAtMs: s.deadlineAtMs,
            nowMs: now,
          })
        : s.elapsedMs;
    const nextStatus = overrides?.status ?? s.status;
    writeStorage({
      version: 6,
      sessionId: overrides?.sessionId ?? s.sessionId,
      mode: overrides?.mode ?? s.mode,
      status: nextStatus,
      durationMinutes: overrides?.durationMinutes ?? s.durationMinutes,
      durationMs: overrides?.durationMs ?? s.durationMs,
      elapsedMs: overrides?.elapsedMs ?? currentElapsed,
      gardenSeed: overrides?.gardenSeed ?? s.gardenSeed,
      completedCount: overrides?.completedCount ?? s.completedCount,
      muted: overrides?.muted ?? s.muted,
      reducedMotion: overrides?.reducedMotion ?? s.reducedMotion,
      qualityMode: overrides?.qualityMode ?? s.qualityMode,
      focusPath: overrides?.focusPath ?? s.focusPath,
      savedAtMs: now,
      lastUpdatedAtMs: now,
      startedAtMs:
        'startedAtMs' in (overrides ?? {})
          ? overrides?.startedAtMs
          : (s.startedAtMs ?? undefined),
      deadlineAtMs:
        'deadlineAtMs' in (overrides ?? {})
          ? overrides?.deadlineAtMs
          : nextStatus === 'running'
            ? (s.deadlineAtMs ?? undefined)
            : undefined,
      pausedAtMs:
        'pausedAtMs' in (overrides ?? {})
          ? overrides?.pausedAtMs
          : nextStatus === 'paused'
            ? (s.pausedAtMs ?? undefined)
            : undefined,
      accumulatedPausedMs:
        overrides?.accumulatedPausedMs ?? s.accumulatedPausedMs,
      completedSessionIds:
        overrides?.completedSessionIds ?? s.completedSessionIds,
      weather: overrides?.weather ?? s.weather,
      season: overrides?.season ?? s.season,
      breakDurationMinutes: overrides?.breakDurationMinutes ?? s.breakDurationMinutes,
      notificationsEnabled: overrides?.notificationsEnabled ?? s.notificationsEnabled,
    });
  };

  let lastCompletedSessionId: string | null =
    recoveryEval.kind === 'completed-offline' ? (bootSaved?.sessionId ?? null) : null;

  const audioSnap = (overrides?: Partial<{
    progress: number;
    mode: TimerMode;
    status: TimerStatus;
    weather: WeatherMode;
    durationMinutes: number;
    sessionKey: string;
  }>) => {
    const s = get();
    return {
      progress: overrides?.progress ?? s.gardenProgress,
      mode: overrides?.mode ?? s.mode,
      status: overrides?.status ?? s.status,
      weather: overrides?.weather ?? s.weather,
      durationMinutes: overrides?.durationMinutes ?? s.durationMinutes,
      sessionKey: overrides?.sessionKey ?? s.sessionId,
    };
  };

  /**
   * Single authoritative, idempotent completion gate.
   * Deduplicates against in-memory ID, local state ledger, and live localStorage
   * so rapid ticks, resume calls, tab restores, or two open tabs never double-count.
   */
  const completeCurrentSession = (
    targetMode: TimerMode,
    targetSessionId: string,
    targetDurationMs: number,
    options?: { silent?: boolean },
  ) => {
    const s = get();
    const remote = readRawStorage();
    const mergedIds = recordCompletedSessionId(
      [...(s.completedSessionIds ?? []), ...(remote?.completedSessionIds ?? [])],
      undefined,
    );
    const alreadyDone =
      lastCompletedSessionId === targetSessionId ||
      hasCompletedSessionId(mergedIds, targetSessionId) ||
      (remote?.status === 'completed' && remote?.sessionId === targetSessionId);

    lastCompletedSessionId = targetSessionId;
    const baseCount = Math.max(s.completedCount, remote?.completedCount ?? 0);
    const nextCount =
      !alreadyDone && targetMode === 'focus' ? baseCount + 1 : baseCount;
    const nextIds = recordCompletedSessionId(mergedIds, targetSessionId);

    set({
      sessionId: targetSessionId,
      mode: targetMode,
      status: 'completed',
      durationMs: targetDurationMs,
      elapsedMs: targetDurationMs,
      baseElapsedMs: targetDurationMs,
      runStartedAtMs: null,
      deadlineAtMs: null,
      pausedAtMs: null,
      gardenProgress: 1,
      completedCount: nextCount,
      completedSessionIds: nextIds,
      pendingRecovery: null,
      controlsHidden: false,
    });

    if (!options?.silent && !alreadyDone && targetMode === 'focus' && !DEV_PREVIEW_CONFIG) {
      bloomAudio.notifyFocusCompleted(
        targetSessionId,
        audioSnap({ mode: 'focus', status: 'completed', progress: 1, sessionKey: targetSessionId }),
      );
    } else {
      bloomAudio.syncState(audioSnap({ mode: targetMode, status: 'completed', progress: 1, sessionKey: targetSessionId }));
    }

    persist({
      sessionId: targetSessionId,
      mode: targetMode,
      status: 'completed',
      durationMs: targetDurationMs,
      elapsedMs: targetDurationMs,
      deadlineAtMs: undefined,
      pausedAtMs: undefined,
      completedCount: nextCount,
      completedSessionIds: nextIds,
    });

    if (!alreadyDone && targetMode === 'focus' && !DEV_PREVIEW_CONFIG && focusCompletionListener) {
      const steps = s.focusPath.steps;
      focusCompletionListener({
        sessionId: targetSessionId,
        completedAtMs: Date.now(),
        durationMinutes: s.durationMinutes,
        durationMs: targetDurationMs,
        focusTask: s.focusPath.task,
        totalSteps: steps.length,
        completedSteps: steps.filter((st) => st.done).length,
        stepFlags: [Boolean(steps[0]?.done), Boolean(steps[1]?.done), Boolean(steps[2]?.done)],
        gardenSeed: s.gardenSeed,
        weather: s.weather,
        season: s.season,
        source: 'live',
      });
    }
  };

  return {
    sessionId: initialSessionId,
    mode: initialMode,
    status: initialStatus,
    durationMinutes: initialDurationMinutes,
    durationMs: initialDurationMs,
    baseElapsedMs: initialElapsedMs,
    startedAtMs: initialStartedAtMs,
    runStartedAtMs: initialRunStarted,
    deadlineAtMs: initialDeadlineAtMs,
    pausedAtMs: initialPausedAtMs,
    accumulatedPausedMs: initialAccumulatedPausedMs,
    completedSessionIds: initialCompletedIds,
    pendingRecovery: bootPendingRecovery,
    elapsedMs: initialElapsedMs,
    gardenProgress: initialGardenProgress,
    gardenSeed: initialSeed,
    completedCount: bootSaved?.completedCount ?? 0,
    muted: DEV_PREVIEW_CONFIG ? true : (bootSaved?.muted ?? true),
    reducedMotion: getInitialReducedMotion(bootSaved?.reducedMotion),
    qualityMode: bootSaved?.qualityMode ?? 'auto',
    controlsHidden: false,
    settingsOpen: false,
    focusPathExpanded: false,
    isFullscreen: false,
    customOpen: false,
    focusPath: bootPendingRecovery?.focusPath ?? bootSaved?.focusPath ?? createEmptyFocusPath(),
    weather: initialWeather,
    season: initialSeason,
    breakDurationMinutes: bootSaved?.breakDurationMinutes ?? DEFAULT_BREAK_MINUTES,
    notificationsEnabled: DEV_PREVIEW_CONFIG ? false : (bootSaved?.notificationsEnabled ?? false),
    remindersEnabled: readRemindersPref(),
    reminderFrequency: readReminderFrequencyPref(),
    audioLayerVolumes: initialAudioLayerVolumes,

    setDuration: (minutes: number) => {
      if (!Number.isFinite(minutes)) return;
      const clamped = Math.max(1, Math.min(180, Math.round(minutes)));
      const durationMs = minutesToMs(clamped);
      const now = Date.now();
      const s = get();
      const nextSessionId = generateSessionId(s.gardenSeed, now);
      set({
        sessionId: nextSessionId,
        mode: 'focus',
        status: 'idle',
        durationMinutes: clamped,
        durationMs,
        baseElapsedMs: 0,
        startedAtMs: null,
        runStartedAtMs: null,
        deadlineAtMs: null,
        pausedAtMs: null,
        accumulatedPausedMs: 0,
        pendingRecovery: null,
        elapsedMs: 0,
        gardenProgress: 0,
        weather: DEFAULT_FOCUS_WEATHER,
        customOpen: false,
      });
      persist({
        sessionId: nextSessionId,
        mode: 'focus',
        status: 'idle',
        durationMinutes: clamped,
        durationMs,
        elapsedMs: 0,
        startedAtMs: undefined,
        deadlineAtMs: undefined,
        pausedAtMs: undefined,
        accumulatedPausedMs: 0,
        weather: DEFAULT_FOCUS_WEATHER,
      });
    },

    setSeason: (season: GardenSeason) => {
      const next = sanitizeGardenSeason(season);
      if (!DEV_PREVIEW_CONFIG) writeSeasonPref(next);
      set({ season: next });
      persist({ season: next });
    },

    setBreakDuration: (minutes: 5 | 10 | 15) => {
      set({ breakDurationMinutes: minutes });
      persist({ breakDurationMinutes: minutes });
    },

    setNotificationsEnabled: (enabled: boolean) => {
      set({ notificationsEnabled: enabled });
      persist({ notificationsEnabled: enabled });
    },

    setCustomOpen: (open: boolean) => set({ customOpen: open }),
    setSettingsOpen: (open: boolean) => set({ settingsOpen: open }),
    setFocusPathExpanded: (expanded: boolean) => set({ focusPathExpanded: expanded }),

    setQualityMode: (mode: QualityMode) => {
      set({ qualityMode: mode });
      persist({ qualityMode: mode });
    },

    setFocusTask: (task: string) => {
      const next: FocusPathData = { ...get().focusPath, task: task.slice(0, 90) };
      set({ focusPath: next });
      persist({ focusPath: next });
    },

    addFocusStep: (text: string) => {
      const trimmed = text.trim();
      const cur = get().focusPath;
      if (!trimmed || cur.steps.length >= MAX_FOCUS_STEPS) return;
      const next: FocusPathData = {
        ...cur,
        steps: [
          ...cur.steps,
          { id: `s-${Date.now().toString(36)}-${cur.steps.length}`, text: trimmed.slice(0, 72), done: false },
        ],
      };
      set({ focusPath: next });
      persist({ focusPath: next });
    },

    toggleFocusStep: (id: string) => {
      const cur = get().focusPath;
      let becameDone = false;
      const next: FocusPathData = {
        ...cur,
        steps: cur.steps.map((st) => {
          if (st.id !== id) return st;
          becameDone = !st.done;
          return { ...st, done: !st.done };
        }),
      };
      set({ focusPath: next });
      if (becameDone) {
        bloomAudio.playMilestoneAccent();
      }
      persist({ focusPath: next });
    },

    removeFocusStep: (id: string) => {
      const cur = get().focusPath;
      const next: FocusPathData = {
        ...cur,
        steps: cur.steps.filter((st) => st.id !== id),
      };
      set({ focusPath: next });
      persist({ focusPath: next });
    },

    clearFocusPath: () => {
      const next = createEmptyFocusPath();
      set({ focusPath: next });
      persist({ focusPath: next });
    },

    start: () => {
      const s = get();
      // Prevent launching a second simultaneous timer while already running
      if (s.status === 'running') return;
      const now = Date.now();
      const nextMode: TimerMode = s.mode === 'break' ? 'break' : 'focus';
      const nextWeather: WeatherMode = nextMode === 'focus' ? DEFAULT_FOCUS_WEATHER : s.weather;
      const nextSessionId = generateSessionId(s.gardenSeed, now);
      const nextDeadline = now + s.durationMs;
      set({
        sessionId: nextSessionId,
        mode: nextMode,
        status: 'running',
        baseElapsedMs: 0,
        startedAtMs: now,
        runStartedAtMs: now,
        deadlineAtMs: nextDeadline,
        pausedAtMs: null,
        accumulatedPausedMs: 0,
        pendingRecovery: null,
        elapsedMs: 0,
        gardenProgress: nextMode === 'break' ? 1 : 0,
        weather: nextWeather,
        customOpen: false,
        settingsOpen: false,
        focusPathExpanded: false,
      });
      const snap = audioSnap({
        mode: nextMode,
        status: 'running',
        progress: nextMode === 'break' ? 1 : 0,
        weather: nextWeather,
        sessionKey: nextSessionId,
      });
      if (!s.muted && !DEV_PREVIEW_CONFIG && !bloomAudio.isEnabled()) {
        bloomAudio.setEnabled(true, snap);
      } else {
        bloomAudio.onSessionStart(snap);
      }
      persist({
        sessionId: nextSessionId,
        mode: nextMode,
        status: 'running',
        elapsedMs: 0,
        startedAtMs: now,
        deadlineAtMs: nextDeadline,
        pausedAtMs: undefined,
        accumulatedPausedMs: 0,
        weather: nextWeather,
      });
    },

    pause: () => {
      const s = get();
      if (s.status !== 'running') return;
      const now = Date.now();
      const elapsed = computeRunningElapsedMs({
        durationMs: s.durationMs,
        baseElapsedMs: s.baseElapsedMs,
        runStartedAtMs: s.runStartedAtMs,
        deadlineAtMs: s.deadlineAtMs,
        nowMs: now,
      });
      if (elapsed >= s.durationMs) {
        completeCurrentSession(s.mode, s.sessionId, s.durationMs);
        return;
      }
      const nextProgress = s.mode === 'break' ? 1 : computeProgress(elapsed, s.durationMs);
      set({
        status: 'paused',
        baseElapsedMs: elapsed,
        runStartedAtMs: null,
        deadlineAtMs: null,
        pausedAtMs: now,
        elapsedMs: elapsed,
        gardenProgress: nextProgress,
      });
      bloomAudio.onSessionPause(audioSnap({ status: 'paused', progress: nextProgress }));
      persist({
        status: 'paused',
        elapsedMs: elapsed,
        deadlineAtMs: undefined,
        pausedAtMs: now,
      });
    },

    resume: () => {
      const s = get();
      if (s.status !== 'paused') return;
      const now = Date.now();
      const remainingMs = computeRemainingMs(s.elapsedMs, s.durationMs);
      if (remainingMs <= 0) {
        completeCurrentSession(s.mode, s.sessionId, s.durationMs);
        return;
      }
      const pauseDelta = s.pausedAtMs !== null && Number.isFinite(s.pausedAtMs)
        ? Math.max(0, now - s.pausedAtMs)
        : 0;
      const nextAccumulatedPaused = s.accumulatedPausedMs + pauseDelta;
      const nextDeadline = now + remainingMs;
      set({
        status: 'running',
        baseElapsedMs: s.elapsedMs,
        runStartedAtMs: now,
        deadlineAtMs: nextDeadline,
        pausedAtMs: null,
        accumulatedPausedMs: nextAccumulatedPaused,
        settingsOpen: false,
      });
      const snap = audioSnap({ status: 'running' });
      if (!s.muted && !DEV_PREVIEW_CONFIG && !bloomAudio.isEnabled()) {
        bloomAudio.setEnabled(true, snap);
      } else {
        bloomAudio.onSessionResume(snap);
      }
      persist({
        status: 'running',
        elapsedMs: s.elapsedMs,
        deadlineAtMs: nextDeadline,
        pausedAtMs: undefined,
        accumulatedPausedMs: nextAccumulatedPaused,
      });
    },

    reset: () => {
      const s = get();
      const isBreak = s.mode === 'break';
      const targetMin = isBreak ? DEFAULT_FOCUS_MINUTES : s.durationMinutes;
      const targetMs = minutesToMs(targetMin);
      const nextSessionId = generateSessionId(s.gardenSeed, Date.now());
      set({
        sessionId: nextSessionId,
        mode: 'focus',
        status: 'idle',
        durationMinutes: targetMin,
        durationMs: targetMs,
        baseElapsedMs: 0,
        startedAtMs: null,
        runStartedAtMs: null,
        deadlineAtMs: null,
        pausedAtMs: null,
        accumulatedPausedMs: 0,
        pendingRecovery: null,
        elapsedMs: 0,
        gardenProgress: 0,
        weather: DEFAULT_FOCUS_WEATHER,
        controlsHidden: false,
        customOpen: false,
        focusPathExpanded: false,
      });
      bloomAudio.onSessionReset(
        audioSnap({
          mode: 'focus',
          status: 'idle',
          durationMinutes: targetMin,
          progress: 0,
          weather: DEFAULT_FOCUS_WEATHER,
          sessionKey: nextSessionId,
        }),
      );
      persist({
        sessionId: nextSessionId,
        mode: 'focus',
        status: 'idle',
        durationMinutes: targetMin,
        durationMs: targetMs,
        elapsedMs: 0,
        startedAtMs: undefined,
        deadlineAtMs: undefined,
        pausedAtMs: undefined,
        accumulatedPausedMs: 0,
        weather: DEFAULT_FOCUS_WEATHER,
      });
    },

    startBreak: () => {
      const s = get();
      const now = Date.now();
      const breakMin = s.breakDurationMinutes || DEFAULT_BREAK_MINUTES;
      const breakMs = minutesToMs(breakMin);
      const nextSessionId = generateSessionId(s.gardenSeed, now);
      const nextDeadline = now + breakMs;
      set({
        sessionId: nextSessionId,
        mode: 'break',
        status: 'running',
        durationMinutes: breakMin,
        durationMs: breakMs,
        baseElapsedMs: 0,
        startedAtMs: now,
        runStartedAtMs: now,
        deadlineAtMs: nextDeadline,
        pausedAtMs: null,
        accumulatedPausedMs: 0,
        pendingRecovery: null,
        elapsedMs: 0,
        gardenProgress: 1,
        controlsHidden: false,
        customOpen: false,
        settingsOpen: false,
        focusPathExpanded: false,
      });
      const breakSnap = audioSnap({
        mode: 'break',
        status: 'running',
        durationMinutes: breakMin,
        progress: 1,
        sessionKey: nextSessionId,
      });
      if (!s.muted && !DEV_PREVIEW_CONFIG && !bloomAudio.isEnabled()) {
        bloomAudio.setEnabled(true, breakSnap);
      } else {
        bloomAudio.onBreakStart(breakSnap);
      }
      persist({
        sessionId: nextSessionId,
        mode: 'break',
        status: 'running',
        durationMinutes: breakMin,
        durationMs: breakMs,
        elapsedMs: 0,
        startedAtMs: now,
        deadlineAtMs: nextDeadline,
        pausedAtMs: undefined,
        accumulatedPausedMs: 0,
      });
    },

    growAnotherGarden: () => {
      const s = get();
      const now = Date.now();
      const nextSeed = ((s.gardenSeed * 37 + 19) % 9973) + 11;
      const nextWeather: WeatherMode = DEFAULT_FOCUS_WEATHER;
      const nextMinutes = s.mode === 'break' ? DEFAULT_FOCUS_MINUTES : s.durationMinutes;
      const nextMs = minutesToMs(nextMinutes);
      const nextSessionId = generateSessionId(nextSeed, now);
      set({
        sessionId: nextSessionId,
        mode: 'focus',
        status: 'idle',
        durationMinutes: nextMinutes,
        durationMs: nextMs,
        baseElapsedMs: 0,
        startedAtMs: null,
        runStartedAtMs: null,
        deadlineAtMs: null,
        pausedAtMs: null,
        accumulatedPausedMs: 0,
        pendingRecovery: null,
        elapsedMs: 0,
        gardenProgress: 0,
        gardenSeed: nextSeed,
        weather: nextWeather,
        controlsHidden: false,
        customOpen: false,
        focusPathExpanded: false,
      });
      bloomAudio.onSessionReset(
        audioSnap({
          mode: 'focus',
          status: 'idle',
          durationMinutes: nextMinutes,
          progress: 0,
          weather: nextWeather,
          sessionKey: nextSessionId,
        }),
      );
      persist({
        sessionId: nextSessionId,
        mode: 'focus',
        status: 'idle',
        durationMinutes: nextMinutes,
        durationMs: nextMs,
        elapsedMs: 0,
        startedAtMs: undefined,
        deadlineAtMs: undefined,
        pausedAtMs: undefined,
        accumulatedPausedMs: 0,
        gardenSeed: nextSeed,
        weather: nextWeather,
      });
    },

    continueRecoveredSession: () => {
      const s = get();
      const rec = s.pendingRecovery;
      if (!rec) return;
      const now = Date.now();

      if (rec.savedStatus === 'paused') {
        const nextProgress =
          rec.mode === 'break' ? 1 : computeProgress(rec.elapsedMs, rec.durationMs);
        set({
          sessionId: rec.sessionId,
          mode: rec.mode,
          status: 'paused',
          durationMinutes: rec.durationMinutes,
          durationMs: rec.durationMs,
          baseElapsedMs: rec.elapsedMs,
          elapsedMs: rec.elapsedMs,
          startedAtMs: rec.startedAtMs,
          runStartedAtMs: null,
          deadlineAtMs: null,
          pausedAtMs: rec.pausedAtMs ?? now,
          accumulatedPausedMs: rec.accumulatedPausedMs,
          gardenProgress: nextProgress,
          gardenSeed: rec.gardenSeed,
          weather: rec.weather,
          season: sanitizeGardenSeason(rec.season ?? s.season),
          focusPath: rec.focusPath,
          pendingRecovery: null,
          controlsHidden: false,
          settingsOpen: false,
        });
        bloomAudio.onSessionPause(
          audioSnap({
            mode: rec.mode,
            status: 'paused',
            durationMinutes: rec.durationMinutes,
            progress: nextProgress,
            weather: rec.weather,
            sessionKey: rec.sessionId,
          }),
        );
        persist({
          sessionId: rec.sessionId,
          mode: rec.mode,
          status: 'paused',
          durationMinutes: rec.durationMinutes,
          durationMs: rec.durationMs,
          elapsedMs: rec.elapsedMs,
          startedAtMs: rec.startedAtMs ?? undefined,
          deadlineAtMs: undefined,
          pausedAtMs: rec.pausedAtMs ?? now,
          accumulatedPausedMs: rec.accumulatedPausedMs,
          gardenSeed: rec.gardenSeed,
          weather: rec.weather,
          season: sanitizeGardenSeason(rec.season ?? s.season),
          focusPath: rec.focusPath,
        });
        return;
      }

      // Originally running — recalculate exact remaining time from deadlineAtMs right now
      const elapsed = computeRunningElapsedMs({
        durationMs: rec.durationMs,
        baseElapsedMs: rec.elapsedMs,
        runStartedAtMs: now,
        deadlineAtMs: rec.deadlineAtMs,
        nowMs: now,
      });
      if (elapsed >= rec.durationMs) {
        completeCurrentSession(rec.mode, rec.sessionId, rec.durationMs);
        return;
      }
      const nextRemaining = computeRemainingMs(elapsed, rec.durationMs);
      const nextDeadline = rec.deadlineAtMs ?? now + nextRemaining;
      const nextProgress = rec.mode === 'break' ? 1 : computeProgress(elapsed, rec.durationMs);
      set({
        sessionId: rec.sessionId,
        mode: rec.mode,
        status: 'running',
        durationMinutes: rec.durationMinutes,
        durationMs: rec.durationMs,
        baseElapsedMs: elapsed,
        elapsedMs: elapsed,
        startedAtMs: rec.startedAtMs ?? now,
        runStartedAtMs: now,
        deadlineAtMs: nextDeadline,
        pausedAtMs: null,
        accumulatedPausedMs: rec.accumulatedPausedMs,
        gardenProgress: nextProgress,
        gardenSeed: rec.gardenSeed,
        weather: rec.weather,
        season: sanitizeGardenSeason(rec.season ?? s.season),
        focusPath: rec.focusPath,
        pendingRecovery: null,
        controlsHidden: false,
        settingsOpen: false,
      });
      const snap = audioSnap({
        mode: rec.mode,
        status: 'running',
        durationMinutes: rec.durationMinutes,
        progress: nextProgress,
        weather: rec.weather,
        sessionKey: rec.sessionId,
      });
      if (!s.muted && !DEV_PREVIEW_CONFIG && !bloomAudio.isEnabled()) {
        bloomAudio.setEnabled(true, snap);
      } else {
        bloomAudio.onSessionResume(snap);
      }
      persist({
        sessionId: rec.sessionId,
        mode: rec.mode,
        status: 'running',
        durationMinutes: rec.durationMinutes,
        durationMs: rec.durationMs,
        elapsedMs: elapsed,
        startedAtMs: rec.startedAtMs ?? now,
        deadlineAtMs: nextDeadline,
        pausedAtMs: undefined,
        accumulatedPausedMs: rec.accumulatedPausedMs,
        gardenSeed: rec.gardenSeed,
        weather: rec.weather,
        season: sanitizeGardenSeason(rec.season ?? s.season),
        focusPath: rec.focusPath,
      });
    },

    dismissRecoveredSession: () => {
      const s = get();
      const now = Date.now();
      const nextSessionId = generateSessionId(s.gardenSeed, now);
      const targetMin = DEFAULT_FOCUS_MINUTES;
      const targetMs = minutesToMs(targetMin);
      set({
        sessionId: nextSessionId,
        mode: 'focus',
        status: 'idle',
        durationMinutes: targetMin,
        durationMs: targetMs,
        baseElapsedMs: 0,
        startedAtMs: null,
        runStartedAtMs: null,
        deadlineAtMs: null,
        pausedAtMs: null,
        accumulatedPausedMs: 0,
        pendingRecovery: null,
        elapsedMs: 0,
        gardenProgress: 0,
        weather: DEFAULT_FOCUS_WEATHER,
        controlsHidden: false,
        customOpen: false,
        focusPathExpanded: false,
      });
      bloomAudio.onSessionReset(
        audioSnap({
          mode: 'focus',
          status: 'idle',
          durationMinutes: targetMin,
          progress: 0,
          weather: DEFAULT_FOCUS_WEATHER,
          sessionKey: nextSessionId,
        }),
      );
      persist({
        sessionId: nextSessionId,
        mode: 'focus',
        status: 'idle',
        durationMinutes: targetMin,
        durationMs: targetMs,
        elapsedMs: 0,
        startedAtMs: undefined,
        deadlineAtMs: undefined,
        pausedAtMs: undefined,
        accumulatedPausedMs: 0,
        weather: DEFAULT_FOCUS_WEATHER,
      });
    },

    toggleMute: () => {
      const nextMuted = !get().muted;
      set({ muted: nextMuted });
      bloomAudio.setEnabled(!nextMuted, audioSnap());
      persist({ muted: nextMuted });
    },

    setAudioLayerVolume: (layer: AudioLayerKey, value: number) => {
      if (!Number.isFinite(value)) return;
      const next = sanitizeLayerVolumes({
        ...get().audioLayerVolumes,
        [layer]: value,
      });
      set({ audioLayerVolumes: next });
      bloomAudio.setLayerVolumes(next);
      writeAudioLayerVolumesPref(next);
    },

    resetAudioLayerVolumes: () => {
      const next: AudioLayerVolumes = { ...DEFAULT_LAYER_VOLUMES };
      set({ audioLayerVolumes: next });
      bloomAudio.setLayerVolumes(next);
      writeAudioLayerVolumesPref(next);
    },

    toggleReducedMotion: () => {
      const next = !get().reducedMotion;
      set({ reducedMotion: next });
      persist({ reducedMotion: next });
    },

    toggleReminders: () => {
      const next = !get().remindersEnabled;
      set({ remindersEnabled: next });
      writeRemindersPref(next);
    },

    setReminderFrequency: (frequency: ReminderFrequency) => {
      set({ reminderFrequency: frequency });
      writeReminderFrequencyPref(frequency);
    },

    toggleControlsHidden: () => set((s) => ({ controlsHidden: !s.controlsHidden })),

    setFullscreen: (value: boolean) => set({ isFullscreen: value }),

    tick: () => {
      const s = get();
      if (s.status !== 'running' || (s.runStartedAtMs === null && s.deadlineAtMs === null)) return;
      const now = Date.now();
      const elapsed = computeRunningElapsedMs({
        durationMs: s.durationMs,
        baseElapsedMs: s.baseElapsedMs,
        runStartedAtMs: s.runStartedAtMs,
        deadlineAtMs: s.deadlineAtMs,
        nowMs: now,
      });
      if (elapsed >= s.durationMs) {
        completeCurrentSession(s.mode, s.sessionId, s.durationMs);
      } else {
        const nextProgress = s.mode === 'break' ? 1 : computeProgress(elapsed, s.durationMs);
        set({
          elapsedMs: elapsed,
          gardenProgress: nextProgress,
        });
      }
    },

    persistSnapshot: () => {
      persist();
    },
  };
});

// Lightweight cross-tab reconciliation so two open tabs never double-record the same session
if (typeof window !== 'undefined' && !DEV_PREVIEW_CONFIG) {
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    const remote = parsePersistedSession(e.newValue);
    if (!remote) return;

    const s = useBloomStore.getState();
    const mergedIds = recordCompletedSessionId(
      [...s.completedSessionIds, ...(remote.completedSessionIds ?? [])],
      undefined,
    );
    const mergedCount = Math.max(s.completedCount, remote.completedCount);

    // Another tab completed this same session -> settle quietly without double-counting or ringing twice
    if (
      remote.status === 'completed' &&
      remote.sessionId &&
      (remote.sessionId === s.sessionId || remote.sessionId === s.pendingRecovery?.sessionId)
    ) {
      useBloomStore.setState({
        status: 'completed',
        elapsedMs: s.durationMs,
        baseElapsedMs: s.durationMs,
        runStartedAtMs: null,
        deadlineAtMs: null,
        pausedAtMs: null,
        gardenProgress: 1,
        pendingRecovery: null,
        completedCount: mergedCount,
        completedSessionIds: recordCompletedSessionId(mergedIds, remote.sessionId),
      });
      return;
    }

    // Another tab dismissed/reset the pending recovery prompt for this session
    if (s.pendingRecovery && remote.status === 'idle' && remote.sessionId !== s.pendingRecovery.sessionId) {
      useBloomStore.setState({
        pendingRecovery: null,
        completedCount: mergedCount,
        completedSessionIds: mergedIds,
      });
      return;
    }

    if (mergedCount !== s.completedCount || mergedIds.length !== s.completedSessionIds.length) {
      useBloomStore.setState({
        completedCount: mergedCount,
        completedSessionIds: mergedIds,
      });
    }
  });
}
