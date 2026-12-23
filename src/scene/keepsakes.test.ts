import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_KEEPSAKES, buildGardenKeepsakes } from './keepsakes.ts';
import { LANDMARK_FOOTPRINTS, isPointInsidePond } from './layout.ts';

test('keepsakes are deterministic, capped at 20, and clear of pond and landmarks', () => {
  assert.deepEqual(buildGardenKeepsakes(0), []);
  assert.deepEqual(buildGardenKeepsakes(-3), []);
  assert.deepEqual(buildGardenKeepsakes(NaN), []);

  const many = buildGardenKeepsakes(42, 108);
  assert.ok(many.length <= MAX_KEEPSAKES, `expected <= ${MAX_KEEPSAKES}, got ${many.length}`);
  assert.equal(many.length, MAX_KEEPSAKES, 'should place all 20 keepsakes in open lawn pockets');

  const repeat = buildGardenKeepsakes(42, 108);
  assert.deepEqual(many, repeat, 'keepsake placement must be deterministic');

  for (const k of many) {
    assert.equal(isPointInsidePond(k.x, k.z, 0.3), false, `${k.id} overlaps pond`);
    for (const lm of LANDMARK_FOOTPRINTS) {
      const dist = Math.hypot(k.x - lm.x, k.z - lm.z);
      assert.ok(dist >= lm.r + 0.15, `${k.id} too close to ${lm.id}: dist=${dist.toFixed(2)}`);
    }
  }
});
