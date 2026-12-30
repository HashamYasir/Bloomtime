import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANGEL_STATUE_ANCHOR,
  BENCH_ANCHORS,
  DOCK_ANCHOR,
  EGRET_ANCHOR,
  FOUNTAIN_ANCHOR,
  HERON_ANCHOR,
  HYDRANGEA_ANCHORS,
  SPARROW_PERCHES,
  buildFloatingLanternSpecs,
  getDockPostPositions,
  getLivingGardenLimits,
  getShishiOdoshiCycleDuration,
  sampleDeerSchedule,
  sampleFloatingLanternPosition,
  sampleShishiOdoshiCycle,
} from './wildlifeConfig';
import { basinNormalizedDist, groundHeightAt } from './terrain';
import { BRIDGE_ANCHOR, PAGODA_ANCHOR, TORII_ANCHOR } from './layout';

test('quality limits match Living Garden specification caps', () => {
  const high = getLivingGardenLimits('high');
  const med = getLivingGardenLimits('medium');
  const low = getLivingGardenLimits('low');

  assert.equal(high.maxSparrows, 3);
  assert.equal(med.maxSparrows, 2);
  assert.equal(low.maxSparrows, 1);

  assert.equal(high.maxAnimatedWildlife, 5);
  assert.equal(med.maxAnimatedWildlife, 3);
  assert.equal(low.maxAnimatedWildlife, 2);

  assert.equal(high.maxFloatingLanterns, 5);
  assert.equal(med.maxFloatingLanterns, 3);
  assert.ok(low.maxFloatingLanterns >= 1 && low.maxFloatingLanterns <= 2);
  assert.equal(low.showBothWadingBirds, false);
});

test('egret and heron remain separated on opposite shorelines', () => {
  const dist = Math.hypot(EGRET_ANCHOR.x - HERON_ANCHOR.x, EGRET_ANCHOR.z - HERON_ANCHOR.z);
  assert.ok(dist > 5.0, `Expected egret & heron well separated, got ${dist.toFixed(2)}m`);
  const egretNDist = basinNormalizedDist(EGRET_ANCHOR.x, EGRET_ANCHOR.z);
  assert.ok(egretNDist > 0.6 && egretNDist < 1.05, `Egret should stand in shallow water edge, got nDist=${egretNDist.toFixed(2)}`);
});

test('shishi-odoshi fountain, dock, benches, statue, and hydrangeas stay clear of main bridge/torii/pagoda', () => {
  const keyLandmarks = [BRIDGE_ANCHOR, TORII_ANCHOR, PAGODA_ANCHOR];
  const props = [
    { name: 'fountain', ...FOUNTAIN_ANCHOR, minDist: 1.5 },
    { name: 'dock', ...DOCK_ANCHOR, minDist: 2.0 },
    { name: 'statue', ...ANGEL_STATUE_ANCHOR, minDist: 2.2 },
    ...BENCH_ANCHORS.map((b, i) => ({ name: `bench-${i}`, ...b, minDist: 2.2 })),
    ...HYDRANGEA_ANCHORS.map((h, i) => ({ name: `hydrangea-${i}`, ...h, minDist: 1.2 })),
  ];
  for (const prop of props) {
    for (const lm of keyLandmarks) {
      const d = Math.hypot(prop.x - lm.x, prop.z - lm.z);
      assert.ok(d >= prop.minDist, `${prop.name} too close (${d.toFixed(2)}m) to landmark (${lm.x},${lm.z})`);
    }
  }
  assert.ok(SPARROW_PERCHES.length >= 6);
  const posts = getDockPostPositions();
  assert.equal(posts.length, 4);
  for (const [px, pz] of posts) {
    assert.ok(Number.isFinite(groundHeightAt(px, pz)));
  }
});

test('shishi-odoshi cycle is irregular between 35 and 75 seconds and triggers knock once', () => {
  const durations = new Set<number>();
  for (let i = 0; i < 8; i++) {
    const d = getShishiOdoshiCycleDuration(108, i);
    assert.ok(d >= 35 && d <= 75, `Cycle duration out of bounds: ${d}`);
    durations.add(Math.round(d * 100));
  }
  assert.ok(durations.size >= 6, 'Cycles should be irregularly varied');

  const dur = 50;
  let knocks = 0;
  for (let t = 0.25; t <= dur; t += 0.25) {
    const s = sampleShishiOdoshiCycle(t, t - 0.25, dur);
    if (s.knockTriggered) knocks++;
    assert.ok(Number.isFinite(s.angleRad) && Number.isFinite(s.pourOpacity));
  }
  assert.equal(knocks, 1, `Expected exactly 1 knock strike per cycle, got ${knocks}`);
});

test('floating break lanterns stay strictly inside open water bounds away from bridge and dock', () => {
  const specs = buildFloatingLanternSpecs(108, 5);
  assert.equal(specs.length, 5);
  const out = { x: 0, z: 0, rotY: 0, bobY: 0 };
  for (let t = 0; t < 180; t += 3) {
    for (const spec of specs) {
      sampleFloatingLanternPosition(spec, t, out);
      const nDist = basinNormalizedDist(out.x, out.z);
      assert.ok(nDist <= 0.82, `Lantern drifted too close to shoreline: ${nDist.toFixed(2)}`);
      assert.ok(Math.abs(out.x - BRIDGE_ANCHOR.x) >= 1.0, `Lantern too close to bridge: x=${out.x.toFixed(2)}`);
    }
  }
});

test('deer remains hidden early and in break mode, emerges calmly after 62% progress', () => {
  assert.equal(sampleDeerSchedule(20, 0.2, false, true).visibility, 0);
  assert.equal(sampleDeerSchedule(20, 0.9, true, true).visibility, 0);
  const grazing = sampleDeerSchedule(20, 0.9, false, true);
  assert.equal(grazing.state, 'grazing');
  assert.equal(grazing.visibility, 1);
  const walking = sampleDeerSchedule(4, 0.9, false, true);
  assert.equal(walking.state, 'walking');
  const lowMode = sampleDeerSchedule(4, 0.9, false, false);
  assert.notEqual(lowMode.state, 'walking');
});
