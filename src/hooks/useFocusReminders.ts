import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createReminderTrackerState,
  evaluateGardenInteraction,
  evaluateRandomReminderTick,
  subscribeGardenInteraction,
  type ReminderFrequency,
  type ReminderTrackerState,
  type TriggeredReminder,
} from '../utils/reminderLogic';
import type { TimerMode, TimerStatus } from '../utils/timerMath';
import { DEV_PREVIEW_CONFIG } from '../utils/previewConfig';

interface UseFocusRemindersArgs {
  remindersEnabled: boolean;
  reminderFrequency: ReminderFrequency;
  mode: TimerMode;
  status: TimerStatus;
  durationMinutes: number;
  durationMs: number;
  elapsedMs: number;
  gardenSeed: number;
  settingsOpen: boolean;
  customOpen: boolean;
  controlsHidden: boolean;
}

export interface ActiveReminderToast {
  reminder: TriggeredReminder;
  visible: boolean;
}

const TRACKER_STORAGE_KEY = 'bloomtime.reminders.state.v2';
const VISIBLE_DURATION_MS = 4000;
const EXIT_DURATION_MS = 380;

function isTypingInField(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
}

function readPersistedTracker(sessionId: string): ReminderTrackerState | null {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TRACKER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReminderTrackerState>;
    if (parsed.sessionId !== sessionId) return null;
    return {
      sessionId,
      events: [],
      remindersShown: typeof parsed.remindersShown === 'number' ? parsed.remindersShown : 0,
      lastReminderElapsedMs:
        typeof parsed.lastReminderElapsedMs === 'number' ? parsed.lastReminderElapsedMs : null,
      lastReminderWallMs:
        typeof parsed.lastReminderWallMs === 'number' ? parsed.lastReminderWallMs : null,
      nextRandomAtElapsedMs:
        typeof parsed.nextRandomAtElapsedMs === 'number' ? parsed.nextRandomAtElapsedMs : null,
      usedMessages: Array.isArray(parsed.usedMessages)
        ? parsed.usedMessages.filter((m): m is string => typeof m === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

function writePersistedTracker(state: ReminderTrackerState): void {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      TRACKER_STORAGE_KEY,
      JSON.stringify({
        sessionId: state.sessionId,
        remindersShown: state.remindersShown,
        lastReminderElapsedMs: state.lastReminderElapsedMs,
        lastReminderWallMs: state.lastReminderWallMs,
        nextRandomAtElapsedMs: state.nextRandomAtElapsedMs,
        usedMessages: state.usedMessages,
      }),
    );
  } catch {
    // ignore quota / private mode
  }
}

function clearPersistedTracker(): void {
  if (DEV_PREVIEW_CONFIG || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TRACKER_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function useFocusReminders(args: UseFocusRemindersArgs): ActiveReminderToast | null {
  const [toast, setToast] = useState<ActiveReminderToast | null>(null);

  const argsRef = useRef(args);
  argsRef.current = args;

  const sessionId = `${args.gardenSeed}-${args.mode}-${args.durationMinutes}`;
  const trackerRef = useRef<ReminderTrackerState>(
    readPersistedTracker(sessionId) ?? createReminderTrackerState(sessionId),
  );
  const nextIdRef = useRef(1);
  const fadeTimerRef = useRef<number | null>(null);
  const clearTimerRef = useRef<number | null>(null);

  const clearToastTimers = useCallback(() => {
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
  }, []);

  const showToast = useCallback(
    (reminder: TriggeredReminder) => {
      clearToastTimers();
      setToast({ reminder, visible: true });
      fadeTimerRef.current = window.setTimeout(() => {
        setToast((cur) =>
          cur && cur.reminder.id === reminder.id ? { ...cur, visible: false } : cur,
        );
      }, VISIBLE_DURATION_MS);
      clearTimerRef.current = window.setTimeout(() => {
        setToast((cur) => (cur && cur.reminder.id === reminder.id ? null : cur));
      }, VISIBLE_DURATION_MS + EXIT_DURATION_MS);
    },
    [clearToastTimers],
  );

  // Sync tracker identity strictly per session — never reset on pause/resume or ordinary rerenders!
  useEffect(() => {
    const leftFocus = args.mode !== 'focus' || args.status === 'idle' || args.status === 'completed';

    if (leftFocus) {
      trackerRef.current = createReminderTrackerState(sessionId);
      clearPersistedTracker();
      clearToastTimers();
      setToast(null);
      return;
    }

    if (trackerRef.current.sessionId !== sessionId) {
      trackerRef.current =
        readPersistedTracker(sessionId) ?? createReminderTrackerState(sessionId);
    }
  }, [sessionId, args.mode, args.status, clearToastTimers]);

  // Clear pending event buffer & active popup if user disables reminders
  useEffect(() => {
    if (!args.remindersEnabled) {
      trackerRef.current = {
        ...trackerRef.current,
        events: [],
        nextRandomAtElapsedMs: null,
      };
      clearToastTimers();
      setToast(null);
    }
  }, [args.remindersEnabled, clearToastTimers]);

  // Dismiss any visible toast immediately when the user enters explicit Hide mode
  useEffect(() => {
    if (args.controlsHidden) {
      trackerRef.current = {
        ...trackerRef.current,
        events: [],
      };
      clearToastTimers();
      setToast(null);
    }
  }, [args.controlsHidden, clearToastTimers]);

  // Reschedule future random target cleanly if user changes frequency mid-session
  const prevFreqRef = useRef<ReminderFrequency>(args.reminderFrequency);
  useEffect(() => {
    if (prevFreqRef.current !== args.reminderFrequency) {
      prevFreqRef.current = args.reminderFrequency;
      trackerRef.current = {
        ...trackerRef.current,
        nextRandomAtElapsedMs: null,
      };
      writePersistedTracker(trackerRef.current);
    }
  }, [args.reminderFrequency]);

  // A. Independent spontaneous random reminder scheduler (drives on real elapsed focus time)
  useEffect(() => {
    if (DEV_PREVIEW_CONFIG || !args.remindersEnabled || args.mode !== 'focus' || args.status !== 'running') {
      return;
    }

    const runCheck = () => {
      const a = argsRef.current;
      const nowWall = Date.now();
      const { nextState, reminder } = evaluateRandomReminderTick(
        trackerRef.current,
        {
          remindersEnabled: a.remindersEnabled,
          frequency: a.reminderFrequency,
          mode: a.mode,
          status: a.status,
          durationMinutes: a.durationMinutes,
          elapsedMs: a.elapsedMs,
          durationMs: a.durationMs,
          tabHidden: typeof document !== 'undefined' && document.hidden,
          dialogOrInputActive: a.settingsOpen || a.customOpen || isTypingInField(),
          controlsHidden: a.controlsHidden,
        },
        nowWall,
        Math.random,
        nextIdRef.current,
      );

      const changed =
        nextState.nextRandomAtElapsedMs !== trackerRef.current.nextRandomAtElapsedMs ||
        nextState.remindersShown !== trackerRef.current.remindersShown;
      trackerRef.current = nextState;
      if (changed) writePersistedTracker(nextState);

      if (reminder) {
        nextIdRef.current += 1;
        showToast(reminder);
      }
    };

    runCheck();
    const id = window.setInterval(runCheck, 1000);
    return () => window.clearInterval(id);
  }, [args.remindersEnabled, args.reminderFrequency, args.mode, args.status, showToast]);

  // B. Independent interaction-based reminder listener (water/koi clicks & miniature expansions)
  useEffect(() => {
    const unsubscribe = subscribeGardenInteraction((kind) => {
      if (DEV_PREVIEW_CONFIG) return;
      const a = argsRef.current;
      const nowWall = Date.now();
      const { nextState, reminder } = evaluateGardenInteraction(
        trackerRef.current,
        kind,
        {
          remindersEnabled: a.remindersEnabled,
          frequency: a.reminderFrequency,
          mode: a.mode,
          status: a.status,
          durationMinutes: a.durationMinutes,
          elapsedMs: a.elapsedMs,
          durationMs: a.durationMs,
          tabHidden: typeof document !== 'undefined' && document.hidden,
          dialogOrInputActive: a.settingsOpen || a.customOpen || isTypingInField(),
          controlsHidden: a.controlsHidden,
        },
        nowWall,
        Math.random,
        nextIdRef.current,
      );

      trackerRef.current = nextState;
      if (reminder) {
        writePersistedTracker(nextState);
        nextIdRef.current += 1;
        showToast(reminder);
      }
    });

    return () => {
      unsubscribe();
      clearToastTimers();
    };
  }, [showToast, clearToastTimers]);

  return toast;
}
