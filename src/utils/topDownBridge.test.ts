import test from 'node:test';
import assert from 'node:assert/strict';
import { getTopDownResolution } from './topDownBridge';

test('getTopDownResolution keeps compact miniature resolutions across tiers', () => {
  assert.deepEqual(getTopDownResolution('high'), { width: 640, height: 384 });
  assert.deepEqual(getTopDownResolution('medium'), { width: 480, height: 288 });
  assert.deepEqual(getTopDownResolution('low'), { width: 320, height: 192 });
});

test('getTopDownResolution boosts enlarged resolution while preserving aspect ratio', () => {
  const highLg = getTopDownResolution('high', true);
  const medLg = getTopDownResolution('medium', true);
  const lowLg = getTopDownResolution('low', true);

  assert.ok(highLg.width > getTopDownResolution('high').width);
  assert.ok(medLg.width > getTopDownResolution('medium').width);
  assert.ok(lowLg.width > getTopDownResolution('low').width);

  for (const res of [highLg, medLg, lowLg]) {
    assert.ok(Math.abs(res.width / res.height - 5 / 3) < 0.01);
  }
});
