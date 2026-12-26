import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGardenGrowth,
  computePlantProgress,
  computeRainPresence,
  growth,
  spatialGrowth,
  staggeredGrowth,
} from './growthMath';
import { computeProgress } from './timerMath';

test('0% dawn stage starts with dry basin, zero koi/fireflies, and calm progression', () => {
  const dawn = computeGardenGrowth(0);
  assert.equal(dawn.pondFill, 0);
  assert.equal(dawn.koiActivity, 0);
  assert.equal(dawn.fireflyActivity, 0);
  assert.equal(dawn.bridgeSettle, 0);
  assert.equal(dawn.villageSettle, 0);
  assert.equal(dawn.pagodaSettle, 0);
  assert.equal(dawn.sakuraBlossoms, 0);

  const early = computeGardenGrowth(0.12);
  assert.ok(early.earlyShoots > 0.15, 'early pioneer shoots awaken continuously');
  assert.ok(early.springEmergence > 0.05, 'spring emerges smoothly in 6-25% window');
  assert.ok(early.pondFill > 0 && early.pondFill < 0.08, 'water rises gently from channel');
  assert.ok(early.terrainLushness > 0.04, 'early moss begins spreading from 4%');
});

test('overlapping organic growth windows remain continuous with zero sudden jumps', () => {
  let prev = computeGardenGrowth(0);
  for (let i = 1; i <= 100; i++) {
    const cur = computeGardenGrowth(i / 100);
    assert.ok(cur.pondFill >= prev.pondFill, 'pondFill must be monotonic');
    assert.ok(cur.terrainLushness >= prev.terrainLushness, 'terrainLushness must be monotonic');
    assert.ok(cur.grassGrowth >= prev.grassGrowth, 'grassGrowth must be monotonic');
    assert.ok(cur.sakuraBlossoms >= prev.sakuraBlossoms, 'sakuraBlossoms must be monotonic');
    assert.ok(cur.bridgeSettle >= prev.bridgeSettle, 'bridgeSettle must be monotonic');
    assert.ok(cur.villageSettle >= prev.villageSettle, 'villageSettle must be monotonic');
    assert.ok(cur.pagodaSettle >= prev.pagodaSettle, 'pagodaSettle must be monotonic');
    assert.ok(cur.windowLight >= prev.windowLight, 'windowLight must be monotonic');
    assert.ok(cur.villageLight >= prev.villageLight, 'villageLight must be monotonic');
    assert.ok(cur.pondFill - prev.pondFill < 0.055, 'pondFill step must stay smooth');
    assert.ok(cur.sakuraBlossoms - prev.sakuraBlossoms < 0.06, 'sakuraBlossoms step must stay smooth');
    prev = cur;
  }
});

test('mid-session 35-55% fills water, awakens koi, lily pads, and lotus smoothly', () => {
  const mid = computeGardenGrowth(0.5);
  assert.ok(mid.pondFill > 0.95, 'lake should be nearly full by 50%');
  assert.ok(mid.lilyPadGrowth > 0.5, 'lily pads unfurl across 32-65%');
  assert.ok(mid.koiActivity > 0.15 && mid.koiActivity < 0.6, 'koi emerge gradually 35-80%');
  assert.ok(mid.lotusGrowth > 0 && mid.lotusGrowth < 0.3, 'lotus opens smoothly 45-80%');
  assert.ok(mid.sakuraBuds > 0.25, 'sakura buds form ahead of blossoms');
});

test('late-session 55-100% settles structures independently and brings dusk glow', () => {
  const s68 = computeGardenGrowth(0.68);
  assert.ok(s68.bridgeSettle > s68.villageSettle);
  assert.ok(s68.villageSettle > s68.pagodaSettle);
  assert.ok(s68.fallingPetals > 0);
  assert.ok(s68.windowLight === 0);

  const s88 = computeGardenGrowth(0.88);
  assert.equal(s88.pagodaSettle, 1);
  assert.ok(s88.windowLight > 0.65);
  assert.ok(s88.villageLight > 0.35);
  assert.ok(s88.fireflyActivity > 0.2);

  const full = computeGardenGrowth(1);
  assert.equal(full.terrainLushness, 1);
  assert.equal(full.pondFill, 1);
  assert.equal(full.koiActivity, 1);
  assert.equal(full.sakuraBlossoms, 1);
  assert.equal(full.bridgeSettle, 1);
  assert.equal(full.villageSettle, 1);
  assert.equal(full.pagodaSettle, 1);
  assert.equal(full.windowLight, 1);
  assert.equal(full.villageLight, 1);
  assert.equal(full.fireflyActivity, 1);
  assert.equal(full.stageName, 'Sanctuary in dusk bloom');
});

test('staggeredGrowth and spatialGrowth produce organic per-instance waves', () => {
  const g0 = growth(0, 0.2, 0.8);
  const g1 = growth(1, 0.2, 0.8);
  assert.equal(g0, 0);
  assert.equal(g1, 1);

  const samples = Array.from({ length: 12 }, (_, i) => staggeredGrowth(0.5, i + 1, 0.2, 0.8));
  const unique = new Set(samples.map((v) => v.toFixed(3)));
  assert.ok(unique.size >= 8, 'staggered instances should span distinct growth phases');

  const near = spatialGrowth(0.32, 0.4, 0.5, 0.4, 0.5, 0.1, 0.7, 10, 1);
  const far = spatialGrowth(0.32, 9.5, 6.0, 0.4, 0.5, 0.1, 0.7, 10, 1);
  assert.ok(near > far, 'spatial growth should expand outward from the origin');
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

test('computeRainPresence holds steady in dawn rain and clears cleanly by 70% after sunrise', () => {
  assert.equal(computeRainPresence(0), 1);
  assert.equal(computeRainPresence(0.24), 1);
  assert.ok(computeRainPresence(0.45) > 0.45 && computeRainPresence(0.45) < 0.70, 'gentle drizzle coexists with rising sun');
  assert.ok(computeRainPresence(0.55) > 0.10 && computeRainPresence(0.55) < 0.30, 'final mist clearing');
  assert.equal(computeRainPresence(0.70), 0);
  assert.equal(computeRainPresence(1), 0);

  let prev = computeRainPresence(0);
  for (let i = 1; i <= 100; i++) {
    const cur = computeRainPresence(i / 100);
    assert.ok(cur <= prev, `rainPresence must never rise back up at p=${i / 100}`);
    assert.ok(prev - cur < 0.05, `rainPresence step must remain smooth at p=${i / 100}`);
    prev = cur;
  }
});
