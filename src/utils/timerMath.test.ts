import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_COMPLETED_SESSION_IDS,
  PRESET_DURATIONS_MIN,
  computeElapsedMs,
  computeProgress,
  computeRemainingMs,
  computeRunningElapsedMs,
  countCompletedSteps,
  deserializeSession,
  evaluateSessionRecovery,
  formatCountdown,
  formatDurationLabel,
  generateSessionId,
  getFocusStepFlags,
  getSteppingStoneSegment,
  hasCompletedSessionId,
  minutesToMs,
  parsePersistedSession,
  recordCompletedSessionId,
  sanitizeFocusPath,
  validateCustomMinutes,
} from './timerMath';

test('computeElapsedMs uses real timestamp delta and clamps to duration', () => {
  assert.equal(computeElapsedMs(10_000, 1000, 6000, 60_000), 15_000);
  assert.equal(computeElapsedMs(55_000, 1000, 15_000, 60_000), 60_000);
  assert.equal(computeElapsedMs(12_000, null, 99_000, 60_000), 12_000);
});

test('computeProgress and computeRemainingMs stay bounded', () => {
  assert.equal(computeProgress(0, 1000), 0);
  assert.equal(computeProgress(500, 1000), 0.5);
  assert.equal(computeProgress(2000, 1000), 1);
  assert.equal(computeRemainingMs(250, 1000), 750);
  assert.equal(computeRemainingMs(1500, 1000), 0);
});

test('formatCountdown and formatDurationLabel format cleanly', () => {
  assert.equal(formatCountdown(90_000), '01:30');
  assert.equal(formatCountdown(3_665_000), '1:01:05');
  assert.equal(formatCountdown(-5000), '00:00');
  assert.equal(formatDurationLabel(25), '25 min');
  assert.equal(formatDurationLabel(60), '1 hr');
  assert.equal(formatDurationLabel(90), '1 hr 30 min');
});

test('all duration presets and custom duration bounds (1..180) are validated accurately', () => {
  assert.deepEqual([...PRESET_DURATIONS_MIN], [15, 25, 45, 60]);
  for (const preset of PRESET_DURATIONS_MIN) {
    assert.deepEqual(validateCustomMinutes(String(preset)), { valid: true, minutes: preset });
  }
  assert.deepEqual(validateCustomMinutes('1'), { valid: true, minutes: 1 });
  assert.deepEqual(validateCustomMinutes('42'), { valid: true, minutes: 42 });
  assert.deepEqual(validateCustomMinutes('180'), { valid: true, minutes: 180 });
  assert.equal(validateCustomMinutes('').valid, false);
  assert.equal(validateCustomMinutes('   ').valid, false);
  assert.equal(validateCustomMinutes('0').valid, false);
  assert.equal(validateCustomMinutes('-10').valid, false);
  assert.equal(validateCustomMinutes('181').valid, false);
  assert.equal(validateCustomMinutes('2.5').valid, false);
  assert.equal(validateCustomMinutes('1e2').valid, false);
  assert.equal(validateCustomMinutes('abc').valid, false);
});

test('sanitizeFocusPath caps steps at 3 and counts completed steps', () => {
  const path = sanitizeFocusPath({
    task: 'Write design doc',
    steps: [
      { id: '1', text: 'Outline', done: true },
      { id: '2', text: 'Draft', done: true },
      { id: '3', text: 'Review', done: false },
      { id: '4', text: 'Extra ignored', done: true },
    ],
  });
  assert.equal(path.steps.length, 3);
  assert.equal(countCompletedSteps(path), 2);
});

test('deserializeSession pauses legacy running sessions without savedAtMs', () => {
  const raw = JSON.stringify({
    version: 4,
    mode: 'focus',
    status: 'running',
    durationMinutes: 25,
    durationMs: 1_500_000,
    elapsedMs: 300_000,
    gardenSeed: 77,
    completedCount: 2,
    muted: false,
    reducedMotion: true,
    qualityMode: 'balanced',
    focusPath: {
      task: 'Finish prototype',
      steps: [{ id: 'a', text: 'Sketch flow', done: true }],
    },
  });
  const parsed = deserializeSession(raw, 2_000_000);
  assert.ok(parsed);
  assert.equal(parsed.version, 5);
  assert.equal(parsed.status, 'paused');
  assert.equal(parsed.elapsedMs, 300_000);
  assert.equal(parsed.qualityMode, 'balanced');
  assert.equal(parsed.focusPath.task, 'Finish prototype');
  assert.equal(parsed.focusPath.steps[0].done, true);
  assert.equal(parsed.breakDurationMinutes, 5);
  assert.equal(parsed.notificationsEnabled, false);
});

test('deserializeSession keeps running when gap < 10 minutes and completes if time expired', () => {
  const savedAt = 1_000_000;
  const raw = JSON.stringify({
    version: 4,
    mode: 'focus',
    status: 'running',
    durationMinutes: 10,
    durationMs: 600_000,
    elapsedMs: 120_000,
    gardenSeed: 42,
    completedCount: 1,
    muted: true,
    reducedMotion: false,
    qualityMode: 'auto',
    focusPath: { task: '', steps: [] },
    savedAtMs: savedAt,
  });

  // 2-minute reload gap: keeps running and advances elapsedMs
  const resumed = deserializeSession(raw, savedAt + 120_000);
  assert.ok(resumed);
  assert.equal(resumed.status, 'running');
  assert.equal(resumed.elapsedMs, 240_000);
  assert.equal(resumed.completedCount, 1);

  // 9-minute reload gap (still < 10 min) exceeds remaining 8 min: completes and increments completedCount
  const finished = deserializeSession(raw, savedAt + 540_000);
  assert.ok(finished);
  assert.equal(finished.status, 'completed');
  assert.equal(finished.elapsedMs, 600_000);
  assert.equal(finished.completedCount, 2);

  // 12-minute reload gap (>= 10 min): restores paused at last saved elapsedMs
  const paused = deserializeSession(raw, savedAt + 720_000);
  assert.ok(paused);
  assert.equal(paused.status, 'paused');
  assert.equal(paused.elapsedMs, 120_000);
  assert.equal(paused.completedCount, 1);
});

test('deserializeSession migrates legacy v1-v3 sessions cleanly without theme presets', () => {
  const raw = JSON.stringify({
    version: 3,
    mode: 'focus',
    status: 'idle',
    durationMinutes: 15,
    durationMs: 900_000,
    elapsedMs: 0,
    gardenSeed: 108,
    gardenPreset: 'sakura',
    completedCount: 0,
    muted: true,
    qualityMode: 'invalid',
  });
  const parsed = deserializeSession(raw);
  assert.ok(parsed);
  assert.equal(parsed.version, 5);
  assert.equal(parsed.qualityMode, 'auto');
  assert.deepEqual(parsed.focusPath, { task: '', steps: [] });
  assert.ok(parsed.weather === 'clear' || parsed.weather === 'rain' || parsed.weather === 'snow');
  assert.equal(parsed.breakDurationMinutes, 5);
  assert.equal(parsed.notificationsEnabled, false);
});

test('deserializeSession preserves valid v5 weather on active/paused sessions and guarantees rain for idle focus', () => {
  const raw = JSON.stringify({
    version: 5,
    mode: 'break',
    status: 'paused',
    durationMinutes: 10,
    durationMs: 600_000,
    elapsedMs: 60_000,
    gardenSeed: 314,
    completedCount: 3,
    muted: false,
    reducedMotion: false,
    qualityMode: 'high',
    focusPath: { task: 'Read', steps: [] },
    weather: 'snow',
    breakDurationMinutes: 10,
    notificationsEnabled: true,
  });
  const parsed = deserializeSession(raw);
  assert.ok(parsed);
  assert.equal(parsed.version, 5);
  assert.equal(parsed.weather, 'snow');
  assert.equal(parsed.breakDurationMinutes, 10);
  assert.equal(parsed.notificationsEnabled, true);

  const staleIdle = deserializeSession(
    JSON.stringify({
      version: 5,
      mode: 'focus',
      status: 'idle',
      durationMinutes: 25,
      durationMs: 1_500_000,
      elapsedMs: 0,
      gardenSeed: 100,
      completedCount: 2,
      muted: false,
      reducedMotion: false,
      qualityMode: 'auto',
      focusPath: { task: '', steps: [] },
      weather: 'clear',
    }),
  );
  assert.ok(staleIdle);
  assert.equal(staleIdle.weather, 'rain');
});

test('computeRunningElapsedMs handles sleep, throttling, backward clock skew, and repeated pause/resume with zero drift', () => {
  const durationMs = minutesToMs(25);
  let clock = 1_000_000;
  let baseElapsed = 0;
  let deadline = clock + durationMs;

  // Run 3m 15s (simulating throttled tab jump)
  clock += 195_000;
  baseElapsed = computeRunningElapsedMs({
    durationMs,
    baseElapsedMs: baseElapsed,
    runStartedAtMs: 1_000_000,
    deadlineAtMs: deadline,
    nowMs: clock,
  });
  assert.equal(baseElapsed, 195_000);

  // Pause 12 minutes -> paused time must not advance elapsed
  clock += 720_000;
  let remaining = computeRemainingMs(baseElapsed, durationMs);
  deadline = clock + remaining;

  // Backward clock jump during run must never reduce elapsed below baseElapsed
  const backward = computeRunningElapsedMs({
    durationMs,
    baseElapsedMs: baseElapsed,
    runStartedAtMs: clock,
    deadlineAtMs: deadline,
    nowMs: clock - 30_000,
  });
  assert.equal(backward, 195_000);

  // Repeat 5 pause/resume cycles of 10s run + 45s pause each
  for (let i = 0; i < 5; i++) {
    const runStart = clock;
    clock += 10_000;
    baseElapsed = computeRunningElapsedMs({
      durationMs,
      baseElapsedMs: baseElapsed,
      runStartedAtMs: runStart,
      deadlineAtMs: deadline,
      nowMs: clock,
    });
    // Pause for 45s
    clock += 45_000;
    remaining = computeRemainingMs(baseElapsed, durationMs);
    deadline = clock + remaining;
  }
  assert.equal(baseElapsed, 245_000); // exact: 195s + 5 * 10s
  assert.equal(computeRemainingMs(baseElapsed, durationMs), durationMs - 245_000);

  // Device sleeps past deadline -> clamps cleanly to durationMs (zero negative remaining)
  clock += 3_600_000;
  const finished = computeRunningElapsedMs({
    durationMs,
    baseElapsedMs: baseElapsed,
    runStartedAtMs: clock - 3_600_000,
    deadlineAtMs: deadline,
    nowMs: clock,
  });
  assert.equal(finished, durationMs);
  assert.equal(computeRemainingMs(finished, durationMs), 0);
});

test('parsePersistedSession safely rejects corrupted, missing, or unknown-version payloads', () => {
  assert.equal(parsePersistedSession(null), null);
  assert.equal(parsePersistedSession(''), null);
  assert.equal(parsePersistedSession('{broken json'), null);
  assert.equal(parsePersistedSession('null'), null);
  assert.equal(parsePersistedSession(JSON.stringify({ version: 99, status: 'running' })), null);
  assert.equal(parsePersistedSession(JSON.stringify({ version: 6, status: 'weird' })), null);
});

test('evaluateSessionRecovery recovers running and paused v6 sessions accurately with milestones and garden progress', () => {
  const startMs = 5_000_000;
  const durationMs = minutesToMs(10);
  const runningRaw = JSON.stringify({
    version: 6,
    sessionId: 'sess-run-1',
    mode: 'focus',
    status: 'running',
    durationMinutes: 10,
    durationMs,
    elapsedMs: 120_000,
    startedAtMs: startMs,
    deadlineAtMs: startMs + durationMs,
    accumulatedPausedMs: 0,
    gardenSeed: 55,
    completedCount: 3,
    muted: true,
    reducedMotion: false,
    qualityMode: 'auto',
    weather: 'rain',
    focusPath: {
      task: 'Ship Phase 02',
      steps: [
        { id: 's1', text: 'Audit', done: true },
        { id: 's2', text: 'Verify', done: false },
      ],
    },
    completedSessionIds: [],
  });

  // 4 minutes after start -> 6 minutes remaining, progress 0.4
  const runEval = evaluateSessionRecovery(parsePersistedSession(runningRaw), startMs + 240_000);
  assert.equal(runEval.kind, 'recover');
  if (runEval.kind === 'recover') {
    assert.equal(runEval.recovery.savedStatus, 'running');
    assert.equal(runEval.recovery.elapsedMs, 240_000);
    assert.equal(runEval.recovery.remainingMs, 360_000);
    assert.equal(runEval.recovery.gardenProgress, 0.4);
    assert.equal(runEval.recovery.focusPath.task, 'Ship Phase 02');
    assert.equal(runEval.recovery.focusPath.steps[0].done, true);
    assert.equal(runEval.recovery.sessionId, 'sess-run-1');
  }

  // Paused session preserves exact remaining time and accumulatedPausedMs
  const pausedRaw = JSON.stringify({
    version: 6,
    sessionId: 'sess-pause-1',
    mode: 'focus',
    status: 'paused',
    durationMinutes: 15,
    durationMs: minutesToMs(15),
    elapsedMs: 300_000,
    startedAtMs: startMs,
    pausedAtMs: startMs + 300_000,
    accumulatedPausedMs: 45_000,
    gardenSeed: 99,
    completedCount: 4,
    muted: false,
    reducedMotion: false,
    qualityMode: 'medium',
    weather: 'rain',
    focusPath: { task: 'Read chapter', steps: [] },
    completedSessionIds: [],
  });

  // Even 2 hours later, paused session keeps exact 10 min left
  const pauseEval = evaluateSessionRecovery(parsePersistedSession(pausedRaw), startMs + 7_200_000);
  assert.equal(pauseEval.kind, 'recover');
  if (pauseEval.kind === 'recover') {
    assert.equal(pauseEval.recovery.savedStatus, 'paused');
    assert.equal(pauseEval.recovery.elapsedMs, 300_000);
    assert.equal(pauseEval.recovery.remainingMs, 600_000);
    assert.equal(pauseEval.recovery.accumulatedPausedMs, 45_000);
    assert.equal(Math.round(pauseEval.recovery.gardenProgress * 100), 33);
  }
});

test('evaluateSessionRecovery completes expired sessions once and never counts breaks as focus completions', () => {
  const startMs = 8_000_000;
  const focusRaw = JSON.stringify({
    version: 6,
    sessionId: 'sess-exp-1',
    mode: 'focus',
    status: 'running',
    durationMinutes: 1,
    durationMs: 60_000,
    elapsedMs: 10_000,
    startedAtMs: startMs,
    deadlineAtMs: startMs + 60_000,
    gardenSeed: 108,
    completedCount: 2,
    muted: true,
    reducedMotion: false,
    qualityMode: 'auto',
    focusPath: { task: '', steps: [] },
    completedSessionIds: [],
  });

  // First evaluation after expiration: completes and increments completedCount to 3
  const first = evaluateSessionRecovery(parsePersistedSession(focusRaw), startMs + 120_000);
  assert.equal(first.kind, 'completed-offline');
  assert.equal(first.session?.status, 'completed');
  assert.equal(first.session?.completedCount, 3);
  assert.equal(first.newlyCompleted, true);
  assert.equal(hasCompletedSessionId(first.session?.completedSessionIds, 'sess-exp-1'), true);

  // Re-evaluating the same expired session ID already in ledger never increments again
  const duplicateRaw = JSON.stringify({
    ...JSON.parse(focusRaw),
    completedCount: 3,
    completedSessionIds: ['sess-exp-1'],
  });
  const second = evaluateSessionRecovery(parsePersistedSession(duplicateRaw), startMs + 180_000);
  assert.equal(second.kind, 'completed-offline');
  assert.equal(second.newlyCompleted, false);
  assert.equal(second.session?.completedCount, 3);

  // Expired break session completes without incrementing focus completedCount
  const breakRaw = JSON.stringify({
    ...JSON.parse(focusRaw),
    sessionId: 'sess-break-1',
    mode: 'break',
    completedCount: 3,
  });
  const breakEval = evaluateSessionRecovery(parsePersistedSession(breakRaw), startMs + 120_000);
  assert.equal(breakEval.kind, 'completed-offline');
  assert.equal(breakEval.session?.status, 'completed');
  assert.equal(breakEval.session?.completedCount, 3);

  // Completed or idle sessions never trigger recovery prompt
  const idleRaw = JSON.stringify({ ...JSON.parse(focusRaw), status: 'idle', elapsedMs: 0 });
  assert.equal(evaluateSessionRecovery(parsePersistedSession(idleRaw), startMs).kind, 'none');
  const doneRaw = JSON.stringify({ ...JSON.parse(focusRaw), status: 'completed', elapsedMs: 60_000 });
  assert.equal(evaluateSessionRecovery(parsePersistedSession(doneRaw), startMs).kind, 'none');
});

test('completedSessionIds helper deduplicates and caps stored IDs', () => {
  let ids: string[] = [];
  for (let i = 0; i < MAX_COMPLETED_SESSION_IDS + 5; i++) {
    ids = recordCompletedSessionId(ids, `id-${i}`);
  }
  assert.equal(ids.length, MAX_COMPLETED_SESSION_IDS);
  assert.equal(hasCompletedSessionId(ids, 'id-0'), false);
  assert.equal(hasCompletedSessionId(ids, `id-${MAX_COMPLETED_SESSION_IDS + 4}`), true);

  ids = recordCompletedSessionId(ids, `id-${MAX_COMPLETED_SESSION_IDS + 4}`);
  assert.equal(ids.length, MAX_COMPLETED_SESSION_IDS);
  assert.notEqual(generateSessionId(108, 1000, 'a'), generateSessionId(108, 1000, 'b'));
});

test('getFocusStepFlags tracks each stepping stone independently across out-of-order edits', () => {
  // Empty path
  assert.deepEqual(getFocusStepFlags({ task: '', steps: [] }), [false, false, false]);

  // Single completed stone only lights slot 0
  assert.deepEqual(
    getFocusStepFlags({
      task: 'Draft',
      steps: [{ id: 's1', text: 'Intro', done: true }],
    }),
    [true, false, false],
  );

  // Out-of-order: only stone 3 completed must NOT trigger stones 1 or 2
  assert.deepEqual(
    getFocusStepFlags({
      task: 'Ship',
      steps: [
        { id: 's1', text: 'One', done: false },
        { id: 's2', text: 'Two', done: false },
        { id: 's3', text: 'Three', done: true },
      ],
    }),
    [false, false, true],
  );

  // Stones 1 and 3 completed, stone 2 unchecked
  assert.deepEqual(
    getFocusStepFlags({
      task: 'Review',
      steps: [
        { id: 's1', text: 'One', done: true },
        { id: 's2', text: 'Two', done: false },
        { id: 's3', text: 'Three', done: true },
      ],
    }),
    [true, false, true],
  );

  // Removing stone 1 leaves remaining stones mapped strictly to their slots
  assert.deepEqual(
    getFocusStepFlags({
      task: 'Review',
      steps: [
        { id: 's2', text: 'Two', done: false },
        { id: 's3', text: 'Three', done: true },
      ],
    }),
    [false, true, false],
  );

  // Stepping stone path segments partition foreground, bridge, and torii/pagoda cleanly
  assert.equal(getSteppingStoneSegment(0), 0);
  assert.equal(getSteppingStoneSegment(3), 0);
  assert.equal(getSteppingStoneSegment(4), 1);
  assert.equal(getSteppingStoneSegment(7), 1);
  assert.equal(getSteppingStoneSegment(8), 2);
  assert.equal(getSteppingStoneSegment(14), 2);
});
