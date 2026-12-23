import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGardenGrowth, computePlantProgress } from './growthMath';

test('valley starts quiet at 0% and transforms visibly within the first 8%', () => {
  const start = computeGardenGrowth(0);
  const early = computeGardenGrowth(0.08);
  assert.equal(start.terrainLushness, 0);
  assert.equal(start.streamFlow, 0);
  assert.equal(start.waterfallFlow, 0);
  assert.equal(start.pondFill, 0);
  assert.ok(early.terrainLushness > 0.25, 'terrain must turn mossy early');
  assert.ok(early.earlyShoots > 0.5, 'pioneer shoots must emerge early');
  assert.ok(early.streamFlow > 0, 'stream source must begin emerging within 8%');
  assert.ok(early.waterfallFlow > 0, 'waterfall must begin awakening within 8%');
  assert.ok(early.butterflyActivity > 0, 'butterflies should arrive early');
});

test('streams connect, pond fills, koi & town awaken smoothly through mid-session', () => {
  const mid = computeGardenGrowth(0.5);
  assert.ok(mid.streamFlow > 0.9, 'main stream should be flowing strongly by 50%');
  assert.ok(mid.tributaryFlow > 0.9, 'tributary stream should join main waterway by 50%');
  assert.ok(mid.pondFill > 0.55, 'koi pond should be well filled by 50%');
  assert.ok(mid.koiActivity > 0.6, 'koi fish should be swimming by 50%');
  assert.ok(mid.dragonflyActivity > 0.7, 'dragonflies should glide over water by 50%');
  assert.ok(mid.villagerActivity > 0.6, 'villagers should stroll through the town by 50%');
});

test('completed sanctuary reaches full life with glowing lanterns and fireflies', () => {
  const full = computeGardenGrowth(1);
  assert.equal(full.terrainLushness, 1);
  assert.equal(full.streamFlow, 1);
  assert.equal(full.tributaryFlow, 1);
  assert.equal(full.waterfallFlow, 1);
  assert.equal(full.pondFill, 1);
  assert.equal(full.koiActivity, 1);
  assert.equal(full.villageLight, 1);
  assert.equal(full.fireflyActivity, 1);
  assert.equal(full.stageName, 'Valley flourishing');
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
