import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ONBOARDING_COPY,
  createDefaultOnboardingState,
  getActiveOnboardingHint,
  hasAnyOnboardingHistory,
  sanitizeOnboardingState,
} from './onboardingState';

function baseCtx(overrides: Partial<Parameters<typeof getActiveOnboardingHint>[0]> = {}) {
  return {
    state: createDefaultOnboardingState(),
    mode: 'focus' as const,
    status: 'idle' as const,
    focusPathExpanded: false,
    controlsHidden: false,
    idleFaded: false,
    settingsOpen: false,
    customOpen: false,
    pendingRecovery: false,
    gardenProgress: 0,
    ...overrides,
  };
}

test('new users see exactly one contextual guidance hint matching state transitions', () => {
  assert.equal(getActiveOnboardingHint(baseCtx()), 'first-visit');
  assert.equal(ONBOARDING_COPY['first-visit'], 'Choose a duration and watch your garden come to life.');

  assert.equal(getActiveOnboardingHint(baseCtx({ focusPathExpanded: true })), 'focus-path');
  assert.equal(ONBOARDING_COPY['focus-path'], 'Complete stepping stones to light your garden.');

  assert.equal(
    getActiveOnboardingHint(baseCtx({ status: 'running', gardenProgress: 0.2 })),
    'active-bloom',
  );
  assert.equal(
    ONBOARDING_COPY['active-bloom'],
    'Finish your session to see the sanctuary in full bloom.',
  );

  // Late in the session or during breaks/idle fade/completed, stay quiet
  assert.equal(getActiveOnboardingHint(baseCtx({ status: 'running', gardenProgress: 0.85 })), null);
  assert.equal(getActiveOnboardingHint(baseCtx({ status: 'running', idleFaded: true })), null);
  assert.equal(getActiveOnboardingHint(baseCtx({ mode: 'break', status: 'running' })), null);
  assert.equal(getActiveOnboardingHint(baseCtx({ status: 'completed' })), null);
});

test('dismissed onboarding and overlays suppress all guidance', () => {
  const dismissedState = { ...createDefaultOnboardingState(), dismissed: true };
  assert.equal(getActiveOnboardingHint(baseCtx({ state: dismissedState })), null);
  assert.equal(
    getActiveOnboardingHint(baseCtx({ state: dismissedState, focusPathExpanded: true })),
    null,
  );
  assert.equal(
    getActiveOnboardingHint(baseCtx({ state: dismissedState, status: 'running' })),
    null,
  );

  assert.equal(getActiveOnboardingHint(baseCtx({ settingsOpen: true })), null);
  assert.equal(getActiveOnboardingHint(baseCtx({ customOpen: true })), null);
  assert.equal(getActiveOnboardingHint(baseCtx({ controlsHidden: true })), null);
  assert.equal(getActiveOnboardingHint(baseCtx({ pendingRecovery: true })), null);
});

test('sanitizeOnboardingState validates persisted values safely', () => {
  assert.deepEqual(sanitizeOnboardingState(null), createDefaultOnboardingState());
  assert.deepEqual(
    sanitizeOnboardingState({
      dismissed: true,
      seenIdle: 'yes',
      seenFocusPath: 1,
      seenActiveHint: false,
    }),
    {
      dismissed: true,
      seenIdle: false,
      seenFocusPath: false,
      seenActiveHint: false,
    },
  );
  assert.equal(hasAnyOnboardingHistory(createDefaultOnboardingState()), false);
  assert.equal(hasAnyOnboardingHistory({ ...createDefaultOnboardingState(), seenIdle: true }), true);
});
