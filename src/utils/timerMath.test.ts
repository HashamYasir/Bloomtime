import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeElapsedMs,
  computeProgress,
  computeRemainingMs,
  countCompletedSteps,
  deserializeSession,
  formatCountdown,
  formatDurationLabel,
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
  assert.equal(formatDurationLabel(25), '25 min');
  assert.equal(formatDurationLabel(60), '1 hr');
  assert.equal(formatDurationLabel(90), '1 hr 30 min');
});

test('validateCustomMinutes accepts 1..180 integers and rejects invalid input', () => {
  assert.deepEqual(validateCustomMinutes('42'), { valid: true, minutes: 42 });
  assert.equal(validateCustomMinutes('0').valid, false);
  assert.equal(validateCustomMinutes('181').valid, false);
  assert.equal(validateCustomMinutes('2.5').valid, false);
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

test('deserializeSession preserves Focus Path, qualityMode, and pauses running sessions', () => {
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
  const parsed = deserializeSession(raw);
  assert.ok(parsed);
  assert.equal(parsed.version, 4);
  assert.equal(parsed.status, 'paused');
  assert.equal(parsed.elapsedMs, 300_000);
  assert.equal(parsed.qualityMode, 'balanced');
  assert.equal(parsed.focusPath.task, 'Finish prototype');
  assert.equal(parsed.focusPath.steps[0].done, true);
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
  assert.equal(parsed.version, 4);
  assert.equal(parsed.qualityMode, 'auto');
  assert.deepEqual(parsed.focusPath, { task: '', steps: [] });
});
