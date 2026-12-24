import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGardenGrowth, computePlantProgress } from './growthMath';
import { computeProgress } from './timerMath';

test('0-15% dawn stage stays dry with calm stepping stones and zero koi/fireflies', () => {
  const dawn = computeGardenGrowth(0);
  const early = computeGardenGrowth(0.1);
  assert.equal(dawn.pondFill, 0);
  assert.equal(dawn.koiActivity, 0);
  assert.equal(dawn.fireflyActivity, 0);
  assert.equal(dawn.structureSettle, 0);
  assert.equal(early.pondFill, 0, 'water begins after 15%');
  assert.ok(early.earlyShoots > 0.2, 'early bank shoots awaken gently');
});

test('15-35% spring starts and spreads water while darkening the wet shore', () => {
  const pre = computeGardenGrowth(0.14);
  const spring = computeGardenGrowth(0.28);
  assert.equal(pre.pondFill, 0);
  assert.ok(spring.pondFill > 0.2 && spring.pondFill < 0.7);
  assert.ok(spring.shoreWetness > 0.5);
  assert.ok(spring.terrainLushness > 0.2);
});

test('35-55% moss spreads, grass rises, and koi emerge into the lake', () => {
  const mid = computeGardenGrowth(0.5);
  assert.ok(mid.pondFill > 0.9, 'lake should be nearly full by 50%');
  assert.ok(mid.koiActivity > 0.35, 'koi swim beneath the surface by 50%');
  assert.ok(mid.terrainLushness > 0.8);
  assert.ok(mid.dragonflyActivity > 0.25);
});

test('55-90% blossoms open, butterflies arrive, and structures settle softly', () => {
  const blossom = computeGardenGrowth(0.68);
  const duskPrep = computeGardenGrowth(0.85);
  assert.ok(blossom.butterflyActivity > 0.65);
  assert.ok(blossom.treeBloom > 0.75);
  assert.ok(duskPrep.structureSettle > 0.85);
  assert.ok(duskPrep.villageLight > 0.3);
});

test('90-100% finale completes every channel cleanly', () => {
  const full = computeGardenGrowth(1);
  assert.equal(full.terrainLushness, 1);
  assert.equal(full.pondFill, 1);
  assert.equal(full.koiActivity, 1);
  assert.equal(full.structureSettle, 1);
  assert.equal(full.villageLight, 1);
  assert.equal(full.fireflyActivity, 1);
  assert.equal(full.stageName, 'Sanctuary in dusk bloom');
});

test('clamping handles negative, >1, and NaN progress safely', () => {
  assert.deepEqual(computeGardenGrowth(-0.5), computeGardenGrowth(0));
  assert.deepEqual(computeGardenGrowth(1.8), computeGardenGrowth(1));
  assert.deepEqual(computeGardenGrowth(Number.NaN), computeGardenGrowth(0));
});

test('1-min, 25-min, and 180-min sessions produce identical growth at matching normalized progress', () => {
  const fractions = [0, 0.15, 0.35, 0.5, 0.75, 0.9, 1];
  for (const frac of fractions) {
    const p1 = computeProgress(1 * 60_000 * frac, 1 * 60_000);
    const p25 = computeProgress(25 * 60_000 * frac, 25 * 60_000);
    const p180 = computeProgress(180 * 60_000 * frac, 180 * 60_000);
    assert.deepEqual(computeGardenGrowth(p1), computeGardenGrowth(p25));
    assert.deepEqual(computeGardenGrowth(p25), computeGardenGrowth(p180));
  }
});

test('computePlantProgress staggers stem, leaves, and bloom cleanly', () => {
  const pre = computePlantProgress(0.1, 0.2, 0.5);
  assert.equal(pre.overall, 0);
  const early = computePlantProgress(0.31, 0.2, 0.5);
  assert.ok(early.stem > early.leaves && early.leaves > early.bloom);
  assert.equal(early.bloom, 0);
  const opening = computePlantProgress(0.42, 0.2, 0.5);
  assert.ok(opening.bloom > 0 && opening.bloom < 1);
  const end = computePlantProgress(0.6, 0.2, 0.5);
  assert.equal(end.bloom, 1);
});
