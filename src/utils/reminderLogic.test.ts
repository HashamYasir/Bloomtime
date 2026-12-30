import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHARED_REMINDER_COOLDOWN_MS,
  computeNextRandomElapsedMs,
  createReminderTrackerState,
  evaluateGardenInteraction,
  evaluateRandomReminderTick,
  getMaxRemindersForDuration,
  type ReminderContext,
} from './reminderLogic.ts';
import {
  REMINDER_MESSAGES,
  pickReminderMessage,
  pickSpontaneousCategory,
} from './reminderMessages.ts';

function baseCtx(overrides: Partial<ReminderContext> = {}): ReminderContext {
  return {
    remindersEnabled: true,
    frequency: 'balanced',
    mode: 'focus',
    status: 'running',
    durationMinutes: 25,
    durationMs: 25 * 60_000,
    elapsedMs: 120_000,
    tabHidden: false,
    dialogOrInputActive: false,
    ...overrides,
  };
}

test('getMaxRemindersForDuration enforces exact combined session limits', () => {
  assert.equal(getMaxRemindersForDuration(1), 1);
  assert.equal(getMaxRemindersForDuration(2), 2);
  assert.equal(getMaxRemindersForDuration(5), 2);
  assert.equal(getMaxRemindersForDuration(6), 3);
  assert.equal(getMaxRemindersForDuration(15), 3);
  assert.equal(getMaxRemindersForDuration(16), 5);
  assert.equal(getMaxRemindersForDuration(30), 5);
  assert.equal(getMaxRemindersForDuration(31), 7);
  assert.equal(getMaxRemindersForDuration(60), 7);
  assert.equal(getMaxRemindersForDuration(90), 10);
});

test('1-minute session schedules one spontaneous reminder between 15–40 seconds and fires with zero interaction', () => {
  const ctx0 = baseCtx({ durationMinutes: 1, durationMs: 60_000, elapsedMs: 0 });
  const targetMin = computeNextRandomElapsedMs(1, 0, 60_000, 'balanced', () => 0);
  const targetMax = computeNextRandomElapsedMs(1, 0, 60_000, 'balanced', () => 0.99);
  assert.ok(targetMin !== null && targetMin >= 15_000 && targetMin <= 40_000);
  assert.ok(targetMax !== null && targetMax >= 15_000 && targetMax <= 40_000);

  let state = createReminderTrackerState('s1');
  // At 10s elapsed -> schedules, does not fire yet
  const r0 = evaluateRandomReminderTick(state, { ...ctx0, elapsedMs: 10_000 }, 10_000, () => 0.5, 1);
  assert.equal(r0.reminder, null);
  state = r0.nextState;
  assert.ok(state.nextRandomAtElapsedMs !== null);
  const due = state.nextRandomAtElapsedMs;

  // At scheduled elapsed time -> fires spontaneous reminder!
  const r1 = evaluateRandomReminderTick(state, { ...ctx0, elapsedMs: due + 100 }, due + 100, () => 0.2, 2);
  assert.ok(r1.reminder);
  assert.equal(r1.reminder.source, 'random');
  assert.equal(r1.nextState.remindersShown, 1);

  // Max 1 reminder for 1-minute session -> never fires a second
  const r2 = evaluateRandomReminderTick(r1.nextState, { ...ctx0, elapsedMs: 50_000 }, 150_000, () => 0.1, 3);
  assert.equal(r2.reminder, null);
});

test('water interactions trigger immediately on the 4th click within 10s even during first minute', () => {
  let state = createReminderTrackerState('s2');
  const ctx = baseCtx({ elapsedMs: 8_000 });

  for (let i = 0; i < 3; i++) {
    const res = evaluateGardenInteraction(state, 'water', ctx, 50_000 + i * 2_000, () => 0.1, i + 1);
    assert.equal(res.reminder, null);
    state = res.nextState;
  }

  const triggered = evaluateGardenInteraction(state, 'koi', ctx, 56_000, () => 0.2, 4);
  assert.ok(triggered.reminder);
  assert.equal(triggered.reminder.category, 'water');
  assert.equal(triggered.reminder.source, 'interaction');
  assert.ok(REMINDER_MESSAGES.water.includes(triggered.reminder.message));
  assert.equal(triggered.nextState.events.length, 0);
});

test('miniature expansions trigger on the 3rd expansion within 15s', () => {
  let state = createReminderTrackerState('s3');
  const ctx = baseCtx({ elapsedMs: 20_000 });

  for (let i = 0; i < 2; i++) {
    const res = evaluateGardenInteraction(state, 'preview', ctx, 10_000 + i * 5_000);
    assert.equal(res.reminder, null);
    state = res.nextState;
  }

  const triggered = evaluateGardenInteraction(state, 'preview', ctx, 20_000, () => 0.4, 3);
  assert.ok(triggered.reminder);
  assert.equal(triggered.reminder.category, 'preview');
  assert.ok(REMINDER_MESSAGES.preview.includes(triggered.reminder.message));
});

test('6 combined recreational interactions within 20s trigger contextual reminder', () => {
  let state = createReminderTrackerState('s4');
  const ctx = baseCtx();
  // 3 water (spaced >10s so water-only doesn't trigger) + 2 preview + 1 more water in 20s
  const events: Array<['water' | 'preview', number]> = [
    ['water', 0],
    ['water', 5_000],
    ['preview', 9_000],
    ['preview', 13_000],
    ['water', 16_000],
  ];
  for (const [kind, dt] of events) {
    const res = evaluateGardenInteraction(state, kind, ctx, 100_000 + dt);
    assert.equal(res.reminder, null);
    state = res.nextState;
  }
  const triggered = evaluateGardenInteraction(state, 'water', ctx, 118_000, () => 0.3, 6);
  assert.ok(triggered.reminder);
  assert.equal(triggered.reminder.source, 'interaction');
});

test('shared cooldown (~75s) prevents immediate back-to-back popups across random and interaction triggers', () => {
  let state = createReminderTrackerState('s5');
  const ctx = baseCtx({ elapsedMs: 120_000 });

  // Trigger interaction reminder at t=100_000
  for (let i = 0; i < 4; i++) {
    state = evaluateGardenInteraction(state, 'water', ctx, 100_000 + i * 500, () => 0.1, i + 1).nextState;
  }
  assert.equal(state.remindersShown, 1);

  // Immediately try 4 more water clicks -> blocked by shared cooldown
  for (let i = 0; i < 4; i++) {
    const res = evaluateGardenInteraction(state, 'water', ctx, 120_000 + i * 500);
    assert.equal(res.reminder, null);
    state = res.nextState;
  }

  // Random tick due 20s after interaction reminder -> pushed back past cooldown
  state = { ...state, nextRandomAtElapsedMs: 130_000 };
  const tickBlocked = evaluateRandomReminderTick(
    state,
    { ...ctx, elapsedMs: 130_500 },
    130_500,
  );
  assert.equal(tickBlocked.reminder, null);
  assert.ok((tickBlocked.nextState.nextRandomAtElapsedMs ?? 0) > 130_500);

  // After cooldown passes, fresh interaction burst works again
  const tAfter = 100_000 + SHARED_REMINDER_COOLDOWN_MS + 5_000;
  for (let i = 0; i < 3; i++) {
    state = evaluateGardenInteraction(state, 'preview', ctx, tAfter + i * 500).nextState;
  }
  assert.equal(state.remindersShown, 2);
});

test('hidden tab jump skips stale random reminders instead of bursting missed popups', () => {
  const state = {
    ...createReminderTrackerState('s6'),
    nextRandomAtElapsedMs: 120_000,
  };
  const ctx = baseCtx({ elapsedMs: 300_000 });
  const res = evaluateRandomReminderTick(state, ctx, 300_000);
  assert.equal(res.reminder, null);
  assert.equal(res.nextState.remindersShown, 0);
  assert.ok((res.nextState.nextRandomAtElapsedMs ?? 0) > 300_000);
});

test('safeguards block both systems when disabled, idle, paused, break, completed, hidden, or editing text', () => {
  const blocked: ReminderContext[] = [
    baseCtx({ remindersEnabled: false }),
    baseCtx({ status: 'idle' }),
    baseCtx({ status: 'paused' }),
    baseCtx({ status: 'completed' }),
    baseCtx({ mode: 'break' }),
    baseCtx({ tabHidden: true }),
    baseCtx({ dialogOrInputActive: true }),
    baseCtx({ elapsedMs: 25 * 60_000 - 3_000 }),
    baseCtx({ controlsHidden: true }),
  ];

  for (const ctx of blocked) {
    let s: ReturnType<typeof createReminderTrackerState> = {
      ...createReminderTrackerState('sb'),
      nextRandomAtElapsedMs: ctx.elapsedMs,
    };
    assert.equal(evaluateRandomReminderTick(s, ctx, 200_000).reminder, null);
    for (let i = 0; i < 6; i++) {
      const r = evaluateGardenInteraction(s, 'water', ctx, 200_000 + i * 500);
      assert.equal(r.reminder, null);
      s = r.nextState;
    }
  }
});

test('spontaneous message distribution respects 55% general, 30% encouraging, 15% progress/contextual', () => {
  assert.equal(pickSpontaneousCategory(0.5, () => 0.1), 'general');
  assert.equal(pickSpontaneousCategory(0.5, () => 0.54), 'general');
  assert.equal(pickSpontaneousCategory(0.5, () => 0.56), 'encouraging');
  assert.equal(pickSpontaneousCategory(0.5, () => 0.84), 'encouraging');
  assert.equal(pickSpontaneousCategory(0.5, () => 0.9), 'progress');
  // At 5% dawn progress, no progress message is accurate -> falls back cleanly to general
  assert.equal(pickSpontaneousCategory(0.05, () => 0.9), 'general');
});

test('progress messages match actual session progress, avoid consecutive repeats on wraparound, and keep calm tone', () => {
  const early = pickReminderMessage('progress', [], () => 0, 0.5);
  assert.ok(early.includes('Halfway') || early.includes('garden') || early.includes('slowly'));

  const pool = REMINDER_MESSAGES.preview;
  const usedAllExceptLast = pool.slice(0, pool.length - 1);
  assert.equal(pickReminderMessage('preview', usedAllExceptLast, () => 0, 0.5), pool[pool.length - 1]);

  // Exhausted pool wrapping around must never immediately repeat the last message shown
  const lastShown = pool[0];
  const wrapped = pickReminderMessage('preview', [...pool.slice(1), lastShown], () => 0, 0.5);
  assert.notEqual(wrapped, lastShown);

  // Verify calm, non-judgmental copy across every category
  const allMessages = Object.values(REMINDER_MESSAGES).flat();
  const forbidden = /\b(bro|aye|sherlock|harassment|mother|terrible excuse|procrastinat|complaint|deadlines?)\b/i;
  for (const msg of allMessages) {
    assert.equal(forbidden.test(msg), false, `unexpected harsh tone in reminder: ${msg}`);
  }
});
