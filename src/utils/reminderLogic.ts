import type { TimerMode, TimerStatus } from './timerMath';
import {
  pickReminderMessage,
  pickSpontaneousCategory,
  type ReminderCategory,
} from './reminderMessages';

export type GardenInteractionKind = 'water' | 'koi' | 'preview';
export type ReminderFrequency = 'rare' | 'balanced' | 'frequent';

export interface GardenInteractionEvent {
  kind: GardenInteractionKind;
  atMs: number;
}

export interface ReminderContext {
  remindersEnabled: boolean;
  frequency: ReminderFrequency;
  mode: TimerMode;
  status: TimerStatus;
  durationMinutes: number;
  elapsedMs: number;
  durationMs: number;
  tabHidden: boolean;
  dialogOrInputActive: boolean;
  controlsHidden?: boolean;
}

export interface ReminderTrackerState {
  sessionId: string;
  events: GardenInteractionEvent[];
  remindersShown: number;
  lastReminderElapsedMs: number | null;
  lastReminderWallMs: number | null;
  nextRandomAtElapsedMs: number | null;
  usedMessages: string[];
}

export interface TriggeredReminder {
  id: number;
  category: ReminderCategory;
  message: string;
  source: 'random' | 'interaction';
}

export const WATER_INTERACTION_WINDOW_MS = 10_000;
export const WATER_INTERACTION_THRESHOLD = 4;

export const PREVIEW_EXPANSION_WINDOW_MS = 15_000;
export const PREVIEW_EXPANSION_THRESHOLD = 3;

export const COMBINED_INTERACTION_WINDOW_MS = 20_000;
export const COMBINED_INTERACTION_THRESHOLD = 6;

/** Shared cooldown (~75s) between any two reminders (both random & interaction). */
export const SHARED_REMINDER_COOLDOWN_MS = 75_000;

/** Leave the final seconds of a focus session calm and uninterrupted. */
export function getFinalSafeWindowMs(durationMinutes: number): number {
  return durationMinutes <= 1 ? 5_000 : 10_000;
}

/**
 * Maximum combined reminders per focus session:
 * 1m -> 1, 2–5m -> 2, 6–15m -> 3, 16–30m -> 5, 31–60m -> 7, >60m -> 10
 */
export function getMaxRemindersForDuration(durationMinutes: number): number {
  const m = Number.isFinite(durationMinutes) ? durationMinutes : 0;
  if (m <= 1) return 1;
  if (m <= 5) return 2;
  if (m <= 15) return 3;
  if (m <= 30) return 5;
  if (m <= 60) return 7;
  return 10;
}

function getFrequencyMultiplier(frequency: ReminderFrequency): number {
  if (frequency === 'rare') return 1.35;
  if (frequency === 'frequent') return 0.65;
  return 1;
}

function randRange(min: number, max: number, rng: () => number): number {
  const r = Math.max(0, Math.min(0.999999, rng()));
  return min + (max - min) * r;
}

/**
 * Computes the next randomized spontaneous reminder timestamp in *elapsed focus ms*.
 * Pauses naturally with the timer, scales smoothly with frequency setting, and
 * never resets on ordinary React rerenders.
 */
export function computeNextRandomElapsedMs(
  durationMinutes: number,
  currentElapsedMs: number,
  durationMs: number,
  frequency: ReminderFrequency,
  rng: () => number = Math.random,
): number | null {
  const safeEnd = Math.max(0, durationMs - getFinalSafeWindowMs(durationMinutes));
  if (safeEnd <= currentElapsedMs + 3_000) return null;

  const mult = getFrequencyMultiplier(frequency);
  let minDelayMs: number;
  let maxDelayMs: number;

  if (durationMinutes <= 1) {
    // One reminder randomly between 15–40 seconds (kept within session even if rare/frequent)
    const min = Math.max(10_000, Math.min(35_000, 15_000 * mult));
    const max = Math.max(min + 4_000, Math.min(44_000, 40_000 * (frequency === 'rare' ? 1.05 : frequency === 'frequent' ? 0.72 : 1)));
    const target = Math.round(randRange(min, max, rng));
    return target < safeEnd ? target : null;
  }

  if (durationMinutes <= 5) {
    // One reminder randomly between 30–90 seconds, constrained to actual session duration
    const rawMin = Math.round(30_000 * mult);
    const rawMax = Math.round(90_000 * mult);
    const min = Math.max(18_000, Math.min(safeEnd - 15_000, rawMin));
    const max = Math.max(min + 8_000, Math.min(safeEnd - 6_000, rawMax));
    const target = currentElapsedMs + Math.round(randRange(min, max, rng));
    return target < safeEnd ? target : null;
  }

  if (durationMinutes <= 15) {
    minDelayMs = 3 * 60_000 * mult;
    maxDelayMs = 6 * 60_000 * mult;
  } else if (durationMinutes <= 30) {
    minDelayMs = 5 * 60_000 * mult;
    maxDelayMs = 9 * 60_000 * mult;
  } else if (durationMinutes <= 60) {
    minDelayMs = 7 * 60_000 * mult;
    maxDelayMs = 12 * 60_000 * mult;
  } else {
    minDelayMs = 10 * 60_000 * mult;
    maxDelayMs = 15 * 60_000 * mult;
  }

  const next = currentElapsedMs + Math.round(randRange(minDelayMs, maxDelayMs, rng));
  return next < safeEnd ? next : null;
}

export function createReminderTrackerState(sessionId = 'default'): ReminderTrackerState {
  return {
    sessionId,
    events: [],
    remindersShown: 0,
    lastReminderElapsedMs: null,
    lastReminderWallMs: null,
    nextRandomAtElapsedMs: null,
    usedMessages: [],
  };
}

function isBaseEligible(ctx: ReminderContext, state: ReminderTrackerState): boolean {
  if (!ctx.remindersEnabled) return false;
  if (ctx.mode !== 'focus' || ctx.status !== 'running') return false;
  if (ctx.tabHidden || ctx.dialogOrInputActive || ctx.controlsHidden) return false;

  const maxAllowed = getMaxRemindersForDuration(ctx.durationMinutes);
  if (maxAllowed <= 0 || state.remindersShown >= maxAllowed) return false;

  const remainingMs = Math.max(0, ctx.durationMs - ctx.elapsedMs);
  if (remainingMs < getFinalSafeWindowMs(ctx.durationMinutes)) return false;

  return true;
}

function isOffCooldown(state: ReminderTrackerState, nowWallMs: number): boolean {
  if (state.lastReminderWallMs === null) return true;
  return nowWallMs - state.lastReminderWallMs >= SHARED_REMINDER_COOLDOWN_MS;
}

function pruneEvents(
  events: readonly GardenInteractionEvent[],
  nowWallMs: number,
): GardenInteractionEvent[] {
  const cutoff = nowWallMs - COMBINED_INTERACTION_WINDOW_MS;
  return events.filter((e) => e.atMs >= cutoff && e.atMs <= nowWallMs + 1000);
}

/**
 * Ensures the session has a scheduled randomized spontaneous reminder time
 * when running. Does not alter an existing valid future schedule.
 */
export function ensureRandomReminderScheduled(
  state: ReminderTrackerState,
  ctx: ReminderContext,
  rng: () => number = Math.random,
): ReminderTrackerState {
  if (!ctx.remindersEnabled || ctx.mode !== 'focus') return state;
  if (state.remindersShown >= getMaxRemindersForDuration(ctx.durationMinutes)) {
    return state.nextRandomAtElapsedMs === null ? state : { ...state, nextRandomAtElapsedMs: null };
  }
  if (state.nextRandomAtElapsedMs !== null) return state;

  const next = computeNextRandomElapsedMs(
    ctx.durationMinutes,
    ctx.elapsedMs,
    ctx.durationMs,
    ctx.frequency,
    rng,
  );
  return { ...state, nextRandomAtElapsedMs: next };
}

/**
 * Checks whether a spontaneous randomized reminder is due at the current elapsed
 * focus time. If the user returned from a hidden tab far past the scheduled time,
 * silently skips & reschedules instead of bursting missed popups!
 */
export function evaluateRandomReminderTick(
  prevState: ReminderTrackerState,
  ctx: ReminderContext,
  nowWallMs: number,
  rng: () => number = Math.random,
  nextId = 1,
): { nextState: ReminderTrackerState; reminder: TriggeredReminder | null } {
  const scheduled = ensureRandomReminderScheduled(prevState, ctx, rng);
  if (scheduled.nextRandomAtElapsedMs === null) {
    return { nextState: scheduled, reminder: null };
  }

  // Only fire while actively running and visible
  if (!isBaseEligible(ctx, scheduled)) {
    // If tab was hidden and elapsed skipped way past the target, advance cleanly so no burst occurs on return
    if (ctx.tabHidden && ctx.elapsedMs > scheduled.nextRandomAtElapsedMs + 20_000) {
      return {
        nextState: {
          ...scheduled,
          nextRandomAtElapsedMs: computeNextRandomElapsedMs(
            ctx.durationMinutes,
            ctx.elapsedMs,
            ctx.durationMs,
            ctx.frequency,
            rng,
          ),
        },
        reminder: null,
      };
    }
    return { nextState: scheduled, reminder: null };
  }

  if (ctx.elapsedMs < scheduled.nextRandomAtElapsedMs) {
    return { nextState: scheduled, reminder: null };
  }

  // Tab returned much later than target window -> skip stale popup & reschedule
  if (ctx.elapsedMs - scheduled.nextRandomAtElapsedMs > 25_000) {
    return {
      nextState: {
        ...scheduled,
        nextRandomAtElapsedMs: computeNextRandomElapsedMs(
          ctx.durationMinutes,
          ctx.elapsedMs,
          ctx.durationMs,
          ctx.frequency,
          rng,
        ),
      },
      reminder: null,
    };
  }

  if (!isOffCooldown(scheduled, nowWallMs)) {
    // Push random reminder cleanly out past cooldown instead of colliding
    return {
      nextState: {
        ...scheduled,
        nextRandomAtElapsedMs: ctx.elapsedMs + Math.round(randRange(25_000, 45_000, rng)),
      },
      reminder: null,
    };
  }

  const progress = ctx.durationMs > 0 ? Math.max(0, Math.min(1, ctx.elapsedMs / ctx.durationMs)) : 0;
  const category = pickSpontaneousCategory(progress, rng);
  const message = pickReminderMessage(category, scheduled.usedMessages, rng, progress);
  const usedMessages = [...scheduled.usedMessages, message];

  const nextShown = scheduled.remindersShown + 1;
  const maxAllowed = getMaxRemindersForDuration(ctx.durationMinutes);
  const nextRandom =
    nextShown < maxAllowed
      ? computeNextRandomElapsedMs(
          ctx.durationMinutes,
          ctx.elapsedMs,
          ctx.durationMs,
          ctx.frequency,
          rng,
        )
      : null;

  return {
    nextState: {
      ...scheduled,
      events: [],
      remindersShown: nextShown,
      lastReminderElapsedMs: ctx.elapsedMs,
      lastReminderWallMs: nowWallMs,
      nextRandomAtElapsedMs: nextRandom,
      usedMessages,
    },
    reminder: {
      id: nextId,
      category,
      message,
      source: 'random',
    },
  };
}

/**
 * Evaluates an intentional recreational interaction (water/koi click or miniature
 * expansion) independently of ripple caps, koi reaction limits, and sound cooldowns.
 * Prefers contextual reminder over any conflicting random reminder and reschedules it.
 */
export function evaluateGardenInteraction(
  prevState: ReminderTrackerState,
  kind: GardenInteractionKind,
  ctx: ReminderContext,
  nowWallMs: number,
  rng: () => number = Math.random,
  nextId = 1,
): { nextState: ReminderTrackerState; reminder: TriggeredReminder | null } {
  if (
    !ctx.remindersEnabled ||
    ctx.mode !== 'focus' ||
    ctx.status !== 'running' ||
    ctx.tabHidden ||
    ctx.dialogOrInputActive ||
    ctx.controlsHidden
  ) {
    return {
      nextState: {
        ...prevState,
        events: [],
      },
      reminder: null,
    };
  }

  const events = pruneEvents([...prevState.events, { kind, atMs: nowWallMs }], nowWallMs);
  if (!isBaseEligible(ctx, prevState) || !isOffCooldown(prevState, nowWallMs)) {
    return {
      nextState: {
        ...prevState,
        events,
      },
      reminder: null,
    };
  }

  const waterCutoff = nowWallMs - WATER_INTERACTION_WINDOW_MS;
  const previewCutoff = nowWallMs - PREVIEW_EXPANSION_WINDOW_MS;

  let waterCount = 0;
  let previewCount = 0;

  for (const ev of events) {
    if (ev.kind === 'water' || ev.kind === 'koi') {
      if (ev.atMs >= waterCutoff) waterCount++;
    } else if (ev.kind === 'preview') {
      if (ev.atMs >= previewCutoff) previewCount++;
    }
  }

  let category: ReminderCategory | null = null;
  if (waterCount >= WATER_INTERACTION_THRESHOLD) {
    category = 'water';
  } else if (previewCount >= PREVIEW_EXPANSION_THRESHOLD) {
    category = 'preview';
  } else if (events.length >= COMBINED_INTERACTION_THRESHOLD) {
    category = waterCount >= previewCount ? 'water' : 'preview';
  }

  if (!category) {
    return {
      nextState: {
        ...prevState,
        events,
      },
      reminder: null,
    };
  }

  const progress = ctx.durationMs > 0 ? Math.max(0, Math.min(1, ctx.elapsedMs / ctx.durationMs)) : 0;
  const message = pickReminderMessage(category, prevState.usedMessages, rng, progress);
  const usedMessages = [...prevState.usedMessages, message];

  const nextShown = prevState.remindersShown + 1;
  const maxAllowed = getMaxRemindersForDuration(ctx.durationMinutes);
  // Reschedule any conflicting random reminder cleanly past the shared cooldown
  const nextRandom =
    nextShown < maxAllowed
      ? computeNextRandomElapsedMs(
          ctx.durationMinutes,
          ctx.elapsedMs,
          ctx.durationMs,
          ctx.frequency,
          rng,
        )
      : null;

  return {
    nextState: {
      ...prevState,
      events: [],
      remindersShown: nextShown,
      lastReminderElapsedMs: ctx.elapsedMs,
      lastReminderWallMs: nowWallMs,
      nextRandomAtElapsedMs: nextRandom,
      usedMessages,
    },
    reminder: {
      id: nextId,
      category,
      message,
      source: 'interaction',
    },
  };
}

// Lightweight module-level pub/sub bridging lake clicks & miniature expansions
// cleanly to the single central reminder controller with zero prop drilling.
type InteractionListener = (kind: GardenInteractionKind) => void;
const listeners = new Set<InteractionListener>();

export function emitGardenInteraction(kind: GardenInteractionKind): void {
  listeners.forEach((listener) => listener(kind));
}

export function subscribeGardenInteraction(listener: InteractionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
