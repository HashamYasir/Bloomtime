import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMood } from './mood.ts';

test('computeMood starts overcast and readable with hidden sun and single guide lantern at 0%', () => {
  const m0 = computeMood(0);
  assert.equal(m0.sunOpacity, 0);
  assert.equal(m0.lanternLitCount, 1);
  assert.ok(m0.lanternLevels[0] > 0.25 && m0.lanternLevels[1] === 0);
  assert.equal(m0.fireflyGlow, 0);
  assert.equal(m0.sunGlintStrength, 0);
  assert.ok(m0.fogNear <= 20, 'fog should linger softly in mid-distance at 0%');
  assert.ok(m0.exposure >= 0.95 && m0.exposure <= 1.06, '0% should stay readable, never near-black');
});

test('computeMood transitions monotonically through 25%, 50%, 75%, and 100% without exposure dips', () => {
  const m0 = computeMood(0);
  const m25 = computeMood(0.25);
  const m50 = computeMood(0.5);
  const m75 = computeMood(0.75);
  const m100 = computeMood(1);

  assert.ok(m0.exposure <= m25.exposure && m25.exposure <= m50.exposure && m50.exposure <= m75.exposure && m75.exposure <= m100.exposure);
  assert.ok(m25.sunOpacity < m50.sunOpacity && m50.sunOpacity < m75.sunOpacity && m75.sunOpacity < m100.sunOpacity);
  assert.ok(m0.keyIntensity < m25.keyIntensity && m25.keyIntensity < m50.keyIntensity && m50.keyIntensity < m75.keyIntensity && m75.keyIntensity < m100.keyIntensity);
  assert.ok(m0.fogFar < m50.fogFar && m50.fogFar < m100.fogFar);
  assert.ok(m0.rippleSpeed < m50.rippleSpeed && m50.rippleSpeed < m100.rippleSpeed);
  assert.ok(m0.mistRibbonOpacity > m50.mistRibbonOpacity && m50.mistRibbonOpacity > m100.mistRibbonOpacity);
  assert.equal(m100.sunOpacity, 1);
  assert.equal(m100.lanternLitCount, 5);
  assert.deepEqual(m100.lanternLevels, [1, 1, 1, 1, 1]);
  assert.equal(m100.fireflyGlow, 1);
});

test('computeMood smoothly ramps each lantern level without binary jumps', () => {
  let prev = computeMood(0).lanternLevels;
  for (let i = 1; i <= 100; i++) {
    const cur = computeMood(i / 100).lanternLevels;
    for (let l = 0; l < 5; l++) {
      assert.ok(cur[l] >= prev[l] - 1e-9, `lantern ${l} must increase monotonically`);
      assert.ok(cur[l] - prev[l] < 0.12, `lantern ${l} jump too sharp at step ${i}`);
    }
    prev = cur;
  }
});

test('computeMood produces noticeable progression even across 5% increments (60m session)', () => {
  const a = computeMood(0.1);
  const b = computeMood(0.15);
  assert.notEqual(a.skyHorizon, b.skyHorizon);
  assert.ok(b.keyIntensity > a.keyIntensity);
  assert.ok(b.fogFar > a.fogFar);
});

test('computeMood clamps out-of-range and NaN inputs safely', () => {
  assert.deepEqual(computeMood(-0.5), computeMood(0));
  assert.deepEqual(computeMood(1.8), computeMood(1));
  assert.deepEqual(computeMood(Number.NaN), computeMood(0));
});
