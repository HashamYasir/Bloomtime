import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BREAK_RAIN_PRESENCE,
  computeRainVisualEnvelope,
  getWeatherQualityConfig,
} from './weatherConfig';
import { computeRainPresence } from '../utils/growthMath';
import { deserializeSession, pickWeatherForSeed } from '../utils/timerMath';

test('all quality tiers including Low preserve visible rainfall and lake rain ripples', () => {
  const low = getWeatherQualityConfig('low');
  const med = getWeatherQualityConfig('medium');
  const high = getWeatherQualityConfig('high');

  assert.ok(low.rainCount >= 120, `low rainCount too sparse: ${low.rainCount}`);
  assert.ok(med.rainCount > low.rainCount, 'medium should exceed low rainCount');
  assert.ok(high.rainCount > med.rainCount, 'high should exceed medium rainCount');

  assert.ok(low.rippleCount >= 4, `low rippleCount too sparse: ${low.rippleCount}`);
  assert.equal(low.allowLakeRainRipples, true, 'Low quality must never disable lake rain ripples');
  assert.equal(med.allowLakeRainRipples, true);
  assert.equal(high.allowLakeRainRipples, true);
});

test('rain visual envelope remains clearly visible through sunrise drizzle and stays calm in Break mode', () => {
  const dawn = computeRainVisualEnvelope(computeRainPresence(0), false);
  const mid = computeRainVisualEnvelope(computeRainPresence(0.45), false);
  const cleared = computeRainVisualEnvelope(computeRainPresence(0.70), false);
  const brk = computeRainVisualEnvelope(BREAK_RAIN_PRESENCE, true);

  assert.equal(dawn.visible, true);
  assert.ok(dawn.opacity >= 0.45, `dawn opacity too faint: ${dawn.opacity}`);
  assert.equal(mid.visible, true);
  assert.ok(mid.opacity >= 0.30, `mid-session rain opacity too faint: ${mid.opacity}`);
  assert.ok(mid.opacity < dawn.opacity, 'rain should ease smoothly toward sunrise');
  assert.equal(cleared.visible, false);
  assert.equal(cleared.opacity, 0);

  // Break mode preserves serene moonlit tranquility without restarting morning rain
  assert.equal(BREAK_RAIN_PRESENCE, 0);
  assert.equal(brk.visible, false);
  assert.equal(brk.opacity, 0);
});

test('weather selection preserves clear/rain/snow utility while idle focus sessions always guarantee rain', () => {
  const counts = { clear: 0, rain: 0, snow: 0 };
  for (let seed = 100; seed < 110; seed++) {
    counts[pickWeatherForSeed(seed)] += 1;
  }
  assert.equal(counts.clear, 6);
  assert.equal(counts.rain, 3);
  assert.equal(counts.snow, 1);
  assert.equal(pickWeatherForSeed(108), 'rain');

  // Even for a seed whose random hash would be clear (100), idle focus reload resets to rain
  const idleFocus = deserializeSession(
    JSON.stringify({
      version: 5,
      mode: 'focus',
      status: 'idle',
      durationMinutes: 25,
      durationMs: 1_500_000,
      elapsedMs: 0,
      gardenSeed: 100,
      completedCount: 4,
      muted: false,
      reducedMotion: false,
      qualityMode: 'auto',
      focusPath: { task: '', steps: [] },
      weather: 'clear',
    }),
  );
  assert.ok(idleFocus);
  assert.equal(idleFocus.weather, 'rain');
});

test('session reload preserves rainy weather across running focus sessions', () => {
  const rainFocus = deserializeSession(
    JSON.stringify({
      version: 5,
      mode: 'focus',
      status: 'running',
      durationMinutes: 25,
      durationMs: 1_500_000,
      elapsedMs: 180_000,
      gardenSeed: 108,
      completedCount: 1,
      muted: false,
      reducedMotion: false,
      qualityMode: 'balanced',
      focusPath: { task: '', steps: [] },
      savedAtMs: 1_000_000,
      weather: 'rain',
    }),
    1_030_000,
  );
  assert.ok(rainFocus);
  assert.equal(rainFocus.weather, 'rain');
  assert.equal(rainFocus.status, 'running');
});
