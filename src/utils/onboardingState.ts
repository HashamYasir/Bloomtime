import type { TimerMode, TimerStatus } from './timerMath';

export const ONBOARDING_STORAGE_KEY = 'bloomtime.onboarding.v1';

export type OnboardingHintId = 'first-visit' | 'focus-path' | 'active-bloom';

export interface OnboardingState {
  dismissed: boolean;
  seenIdle: boolean;
  seenFocusPath: boolean;
  seenActiveHint: boolean;
}

export const ONBOARDING_COPY: Readonly<Record<OnboardingHintId, string>> = {
  'first-visit': 'Choose a duration and watch your garden come to life.',
  'focus-path': 'Complete stepping stones to light your garden.',
  'active-bloom': 'Finish your session to see the sanctuary in full bloom.',
};

export function createDefaultOnboardingState(): OnboardingState {
  return {
    dismissed: false,
    seenIdle: false,
    seenFocusPath: false,
    seenActiveHint: false,
  };
}

export function sanitizeOnboardingState(raw: unknown): OnboardingState {
  const base = createDefaultOnboardingState();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  return {
    dismissed: obj.dismissed === true,
    seenIdle: obj.seenIdle === true,
    seenFocusPath: obj.seenFocusPath === true,
    seenActiveHint: obj.seenActiveHint === true,
  };
}

export function readOnboardingState(isPreviewMode = false): OnboardingState {
  if (isPreviewMode || typeof window === 'undefined') {
    return {
      dismissed: true,
      seenIdle: true,
      seenFocusPath: true,
      seenActiveHint: true,
    };
  }
  try {
    const raw = window.localStorage.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return createDefaultOnboardingState();
    return sanitizeOnboardingState(JSON.parse(raw));
  } catch {
    return createDefaultOnboardingState();
  }
}

export function writeOnboardingState(state: OnboardingState, isPreviewMode = false): void {
  if (isPreviewMode || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage access errors
  }
}

export interface OnboardingHintContext {
  state: OnboardingState;
  mode: TimerMode;
  status: TimerStatus;
  focusPathExpanded: boolean;
  controlsHidden: boolean;
  idleFaded: boolean;
  settingsOpen: boolean;
  customOpen: boolean;
  pendingRecovery: boolean;
  gardenProgress: number;
}

/**
 * Selects at most ONE calm contextual guidance hint for first-time users.
 * Never shows multiple tips simultaneously and stays silent for returning users.
 */
export function getActiveOnboardingHint(ctx: OnboardingHintContext): OnboardingHintId | null {
  if (ctx.state.dismissed) return null;
  if (ctx.pendingRecovery || ctx.settingsOpen || ctx.customOpen || ctx.controlsHidden) {
    return null;
  }

  if (ctx.status === 'idle') {
    if (ctx.focusPathExpanded) {
      return ctx.state.seenFocusPath ? null : 'focus-path';
    }
    return ctx.state.seenIdle ? null : 'first-visit';
  }

  if (ctx.mode === 'focus' && ctx.status === 'running') {
    if (ctx.focusPathExpanded) {
      return ctx.state.seenFocusPath ? null : 'focus-path';
    }
    if (!ctx.idleFaded && ctx.gardenProgress < 0.75 && !ctx.state.seenActiveHint) {
      return 'active-bloom';
    }
  }

  return null;
}

export function hasAnyOnboardingHistory(state: OnboardingState): boolean {
  return state.dismissed || state.seenIdle || state.seenFocusPath || state.seenActiveHint;
}
