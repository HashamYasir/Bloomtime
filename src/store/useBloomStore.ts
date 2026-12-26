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
  TimerMode,
  TimerStatus,
  WeatherMode,
  computeElapsedMs,
  computeProgress,
  createEmptyFocusPath,
  deserializeSession,
  minutesToMs,
} from '../utils/timerMath';

import { DEV_PREVIEW_CONFIG } from '../utils/previewConfig';
import type { ReminderFrequency } from '../utils/reminderLogic';

const STORAGE_KEY = 'bloomtime.session.v1';
const REMINDERS_STORAGE_KEY = 'bloomtime.reminders.enabled';
const REMINDER_FREQ_STORAGE_KEY = 'bloomtime.reminders.frequency';

function readRemindersPref(): boolean {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(REMINDERS_STORAGE_KEY);
    if (raw === '0') return false;
    if (raw === '1') return true;
  } catch {
    // ignore storage access issues
  }
  return true;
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

function readStorage(): PersistedSession | null {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return null;
  try {
    return deserializeSession(window.localStorage.getItem(STORAGE_KEY));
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
  mode: TimerMode;
  status: TimerStatus;
  durationMinutes: number;
  durationMs: number;
  baseElapsedMs: number;
  runStartedAtMs: number | null;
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
  breakDurationMinutes: number;
  notificationsEnabled: boolean;
  remindersEnabled: boolean;
  reminderFrequency: ReminderFrequency;

  setDuration: (minutes: number) => void;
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
  toggleMute: () => void;
  toggleReducedMotion: () => void;
  toggleReminders: () => void;
  setReminderFrequency: (frequency: ReminderFrequency) => void;
  toggleControlsHidden: () => void;
  setFullscreen: (value: boolean) => void;
  tick: () => void;
  persistSnapshot: () => void;
}

const nowAtBoot = Date.now();
const saved = readStorage();
const hasExistingActiveSession = saved?.status === 'running' || saved?.status === 'paused';
const autostart = !hasExistingActiveSession && consumeDevAutostartFlag();

const initialMode: TimerMode = DEV_PREVIEW_CONFIG
  ? DEV_PREVIEW_CONFIG.mode
  : autostart
    ? 'focus'
    : (saved?.mode ?? 'focus');
const initialDurationMinutes = saved?.durationMinutes ?? DEFAULT_FOCUS_MINUTES;
const initialDurationMs = minutesToMs(initialDurationMinutes);
const initialStatus: TimerStatus = DEV_PREVIEW_CONFIG
  ? 'idle'
  : autostart
    ? 'running'
    : (saved?.status ?? 'idle');
const initialElapsedMs = DEV_PREVIEW_CONFIG
  ? Math.round(DEV_PREVIEW_CONFIG.progress * initialDurationMs)
  : autostart
    ? 0
    : (saved?.elapsedMs ?? 0);
const initialRunStarted = initialStatus === 'running' ? nowAtBoot : null;
const initialGardenProgress = DEV_PREVIEW_CONFIG
  ? DEV_PREVIEW_CONFIG.progress
  : initialMode === 'break'
    ? 1
    : initialStatus === 'completed'
      ? 1
      : computeProgress(initialElapsedMs, initialDurationMs);
const initialWeather: WeatherMode = DEV_PREVIEW_CONFIG
  ? DEV_PREVIEW_CONFIG.weather
  : saved &&
      (saved.status === 'running' || saved.status === 'paused' || saved.status === 'completed') &&
      saved.weather
    ? saved.weather
    : DEFAULT_FOCUS_WEATHER;

export const useBloomStore = create<BloomState>((set, get) => {
  const persist = (overrides?: Partial<PersistedSession>) => {
    const s = get();
    const now = Date.now();
    const currentElapsed =
      s.status === 'running'
        ? computeElapsedMs(s.baseElapsedMs, s.runStartedAtMs, now, s.durationMs)
        : s.elapsedMs;
    writeStorage({
      version: 5,
      mode: s.mode,
      status: s.status,
      durationMinutes: s.durationMinutes,
      durationMs: s.durationMs,
      elapsedMs: currentElapsed,
      gardenSeed: s.gardenSeed,
      completedCount: s.completedCount,
      muted: s.muted,
      reducedMotion: s.reducedMotion,
      qualityMode: s.qualityMode,
      focusPath: s.focusPath,
      savedAtMs: now,
      weather: s.weather,
      breakDurationMinutes: s.breakDurationMinutes,
      notificationsEnabled: s.notificationsEnabled,
      ...overrides,
    });
  };

  let currentSessionKey = `${DEV_PREVIEW_CONFIG?.seed ?? saved?.gardenSeed ?? 108}-${initialRunStarted ?? 'boot'}`;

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
      sessionKey: overrides?.sessionKey ?? currentSessionKey,
    };
  };

  return {
    mode: initialMode,
    status: initialStatus,
    durationMinutes: initialDurationMinutes,
    durationMs: initialDurationMs,
    baseElapsedMs: initialElapsedMs,
    runStartedAtMs: initialRunStarted,
    elapsedMs: initialElapsedMs,
    gardenProgress: initialGardenProgress,
    gardenSeed: DEV_PREVIEW_CONFIG?.seed ?? saved?.gardenSeed ?? 108,
    completedCount: saved?.completedCount ?? 0,
    muted: DEV_PREVIEW_CONFIG ? true : (saved?.muted ?? true),
    reducedMotion: getInitialReducedMotion(saved?.reducedMotion),
    qualityMode: saved?.qualityMode ?? 'auto',
    controlsHidden: false,
    settingsOpen: false,
    focusPathExpanded: false,
    isFullscreen: false,
    customOpen: false,
    focusPath: saved?.focusPath ?? createEmptyFocusPath(),
    weather: initialWeather,
    breakDurationMinutes: saved?.breakDurationMinutes ?? DEFAULT_BREAK_MINUTES,
    notificationsEnabled: DEV_PREVIEW_CONFIG ? false : (saved?.notificationsEnabled ?? false),
    remindersEnabled: readRemindersPref(),
    reminderFrequency: readReminderFrequencyPref(),

    setDuration: (minutes: number) => {
      const clamped = Math.max(1, Math.min(180, Math.round(minutes)));
      const durationMs = minutesToMs(clamped);
      set({
        mode: 'focus',
        status: 'idle',
        durationMinutes: clamped,
        durationMs,
        baseElapsedMs: 0,
        runStartedAtMs: null,
        elapsedMs: 0,
        gardenProgress: 0,
        weather: DEFAULT_FOCUS_WEATHER,
        customOpen: false,
      });
      persist({
        mode: 'focus',
        status: 'idle',
        durationMinutes: clamped,
        durationMs,
        elapsedMs: 0,
        weather: DEFAULT_FOCUS_WEATHER,
      });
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
      const now = Date.now();
      const nextMode: TimerMode = s.mode === 'break' ? 'break' : 'focus';
      const nextWeather: WeatherMode = nextMode === 'focus' ? DEFAULT_FOCUS_WEATHER : s.weather;
      set({
        mode: nextMode,
        status: 'running',
        baseElapsedMs: 0,
        runStartedAtMs: now,
        elapsedMs: 0,
        gardenProgress: nextMode === 'break' ? 1 : 0,
        weather: nextWeather,
        customOpen: false,
        settingsOpen: false,
        focusPathExpanded: false,
      });
      currentSessionKey = `${s.gardenSeed}-${now}`;
      const snap = audioSnap({
        mode: nextMode,
        status: 'running',
        progress: nextMode === 'break' ? 1 : 0,
        weather: nextWeather,
        sessionKey: currentSessionKey,
      });
      if (!s.muted && !DEV_PREVIEW_CONFIG && !bloomAudio.isEnabled()) {
        bloomAudio.setEnabled(true, snap);
      } else {
        bloomAudio.onSessionStart(snap);
      }
      persist({ mode: nextMode, status: 'running', elapsedMs: 0, weather: nextWeather });
    },

    pause: () => {
      const s = get();
      if (s.status !== 'running') return;
      const now = Date.now();
      const elapsed = computeElapsedMs(s.baseElapsedMs, s.runStartedAtMs, now, s.durationMs);
      const nextProgress = s.mode === 'break' ? 1 : computeProgress(elapsed, s.durationMs);
      set({
        status: 'paused',
        baseElapsedMs: elapsed,
        runStartedAtMs: null,
        elapsedMs: elapsed,
        gardenProgress: nextProgress,
      });
      bloomAudio.onSessionPause(audioSnap({ status: 'paused', progress: nextProgress }));
      persist({ status: 'paused', elapsedMs: elapsed });
    },

    resume: () => {
      const s = get();
      if (s.status !== 'paused') return;
      if (s.elapsedMs >= s.durationMs) {
        set({
          status: 'completed',
          runStartedAtMs: null,
          gardenProgress: 1,
        });
        if (s.mode === 'focus' && !DEV_PREVIEW_CONFIG) {
          bloomAudio.notifyFocusCompleted(
            currentSessionKey,
            audioSnap({ mode: 'focus', status: 'completed', progress: 1 }),
          );
        }
        persist({ status: 'completed', elapsedMs: s.durationMs });
        return;
      }
      set({
        status: 'running',
        baseElapsedMs: s.elapsedMs,
        runStartedAtMs: Date.now(),
        settingsOpen: false,
      });
      const snap = audioSnap({ status: 'running' });
      if (!s.muted && !DEV_PREVIEW_CONFIG && !bloomAudio.isEnabled()) {
        bloomAudio.setEnabled(true, snap);
      } else {
        bloomAudio.onSessionResume(snap);
      }
      persist({ status: 'running', elapsedMs: s.elapsedMs });
    },

    reset: () => {
      const s = get();
      const isBreak = s.mode === 'break';
      const targetMin = isBreak ? DEFAULT_FOCUS_MINUTES : s.durationMinutes;
      const targetMs = minutesToMs(targetMin);
      set({
        mode: 'focus',
        status: 'idle',
        durationMinutes: targetMin,
        durationMs: targetMs,
        baseElapsedMs: 0,
        runStartedAtMs: null,
        elapsedMs: 0,
        gardenProgress: 0,
        weather: DEFAULT_FOCUS_WEATHER,
        controlsHidden: false,
        customOpen: false,
        focusPathExpanded: false,
      });
      currentSessionKey = `${s.gardenSeed}-idle-${Date.now()}`;
      bloomAudio.onSessionReset(
        audioSnap({
          mode: 'focus',
          status: 'idle',
          durationMinutes: targetMin,
          progress: 0,
          weather: DEFAULT_FOCUS_WEATHER,
          sessionKey: currentSessionKey,
        }),
      );
      persist({
        mode: 'focus',
        status: 'idle',
        durationMinutes: targetMin,
        durationMs: targetMs,
        elapsedMs: 0,
        weather: DEFAULT_FOCUS_WEATHER,
      });
    },

    startBreak: () => {
      const breakMin = get().breakDurationMinutes || DEFAULT_BREAK_MINUTES;
      const breakMs = minutesToMs(breakMin);
      set({
        mode: 'break',
        status: 'running',
        durationMinutes: breakMin,
        durationMs: breakMs,
        baseElapsedMs: 0,
        runStartedAtMs: Date.now(),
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
      });
      if (!get().muted && !DEV_PREVIEW_CONFIG && !bloomAudio.isEnabled()) {
        bloomAudio.setEnabled(true, breakSnap);
      } else {
        bloomAudio.onBreakStart(breakSnap);
      }
      persist({
        mode: 'break',
        status: 'running',
        durationMinutes: breakMin,
        durationMs: breakMs,
        elapsedMs: 0,
      });
    },

    growAnotherGarden: () => {
      const s = get();
      const nextSeed = ((s.gardenSeed * 37 + 19) % 9973) + 11;
      const nextWeather: WeatherMode = DEFAULT_FOCUS_WEATHER;
      const nextMinutes = s.mode === 'break' ? DEFAULT_FOCUS_MINUTES : s.durationMinutes;
      const nextMs = minutesToMs(nextMinutes);
      set({
        mode: 'focus',
        status: 'idle',
        durationMinutes: nextMinutes,
        durationMs: nextMs,
        baseElapsedMs: 0,
        runStartedAtMs: null,
        elapsedMs: 0,
        gardenProgress: 0,
        gardenSeed: nextSeed,
        weather: nextWeather,
        controlsHidden: false,
        customOpen: false,
        focusPathExpanded: false,
      });
      currentSessionKey = `${nextSeed}-idle-${Date.now()}`;
      bloomAudio.onSessionReset(
        audioSnap({
          mode: 'focus',
          status: 'idle',
          durationMinutes: nextMinutes,
          progress: 0,
          weather: nextWeather,
          sessionKey: currentSessionKey,
        }),
      );
      persist({
        mode: 'focus',
        status: 'idle',
        durationMinutes: nextMinutes,
        durationMs: nextMs,
        elapsedMs: 0,
        gardenSeed: nextSeed,
        weather: nextWeather,
      });
    },

    toggleMute: () => {
      const nextMuted = !get().muted;
      set({ muted: nextMuted });
      bloomAudio.setEnabled(!nextMuted, audioSnap());
      persist({ muted: nextMuted });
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
      if (s.status !== 'running' || s.runStartedAtMs === null) return;
      const now = Date.now();
      const elapsed = computeElapsedMs(s.baseElapsedMs, s.runStartedAtMs, now, s.durationMs);
      if (elapsed >= s.durationMs) {
        const nextCount = s.mode === 'focus' ? s.completedCount + 1 : s.completedCount;
        set({
          status: 'completed',
          elapsedMs: s.durationMs,
          baseElapsedMs: s.durationMs,
          runStartedAtMs: null,
          gardenProgress: 1,
          completedCount: nextCount,
          controlsHidden: false,
        });
        if (s.mode === 'focus' && !DEV_PREVIEW_CONFIG) {
          bloomAudio.notifyFocusCompleted(
            currentSessionKey,
            audioSnap({ mode: 'focus', status: 'completed', progress: 1 }),
          );
        } else {
          bloomAudio.syncState(audioSnap({ status: 'completed', progress: 1 }));
        }
        persist({ status: 'completed', elapsedMs: s.durationMs, completedCount: nextCount });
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
