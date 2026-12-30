import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_MODEL_PATHS,
  ALL_FLOWER_VARIATION_NAMES,
  EXCLUDED_MODEL_PATHS,
  FLOWER_CLUMP_NAMES,
  LIVING_MODEL_PATHS,
  MODEL_PATHS,
  computeFootprintTransform,
  computeNormalizedScaleAndOffset,
  computeSpanScaleAndOffset,
  selectFlowerVariation,
  selectSpacedIndices,
} from './modelPaths';

test('active model paths reference exact 8 active files under /models/', () => {
  assert.equal(ACTIVE_MODEL_PATHS.length, 8);
  assert.ok(ACTIVE_MODEL_PATHS.includes('/models/Pragoda.glb'));
  assert.ok(ACTIVE_MODEL_PATHS.includes('/models/Stone_Lantern.glb'));
  assert.ok(ACTIVE_MODEL_PATHS.includes('/models/Flowers.glb'));
  assert.ok(ACTIVE_MODEL_PATHS.includes('/models/Bamboo.glb'));
  assert.ok(ACTIVE_MODEL_PATHS.includes('/models/Butterfly.glb'));
  assert.ok(ACTIVE_MODEL_PATHS.includes('/models/Flying_Gull.glb'));
  assert.ok(ACTIVE_MODEL_PATHS.includes('/models/Rocks.glb'));
  assert.ok(ACTIVE_MODEL_PATHS.includes('/models/grass.glb'));
  assert.ok(!ACTIVE_MODEL_PATHS.includes('/models/Maple_Tree.glb' as never));
  assert.ok(!ACTIVE_MODEL_PATHS.includes('/models/Sakura_Tree.glb' as never));
  assert.ok(!ACTIVE_MODEL_PATHS.includes('/models/Stone_Pathway.glb' as never));
  assert.ok(!ACTIVE_MODEL_PATHS.includes('/models/tori_gate.glb' as never));
  assert.ok(!ACTIVE_MODEL_PATHS.includes('/models/Bridge.glb' as never));
  assert.ok(!ACTIVE_MODEL_PATHS.includes('/models/Pond.glb' as never));
  assert.equal(EXCLUDED_MODEL_PATHS.length, 6);
  assert.ok(EXCLUDED_MODEL_PATHS.includes('/models/Pond.glb'));
  assert.ok(EXCLUDED_MODEL_PATHS.includes('/models/Bridge.glb'));
  assert.ok(EXCLUDED_MODEL_PATHS.includes('/models/Maple_Tree.glb'));
  assert.ok(EXCLUDED_MODEL_PATHS.includes('/models/Sakura_Tree.glb'));
  assert.ok(EXCLUDED_MODEL_PATHS.includes('/models/Stone_Pathway.glb'));
  assert.ok(EXCLUDED_MODEL_PATHS.includes('/models/tori_gate.glb'));
  for (const path of Object.values(MODEL_PATHS)) {
    assert.match(path, /^\/models\/[A-Za-z0-9_]+\.glb$/);
  }
});

test('computeNormalizedScaleAndOffset normalizes huge Stone_Lantern bounds to 1m grounded at y=0', () => {
  const res = computeNormalizedScaleAndOffset(
    [-283834.5, -1442.25, -283834.46],
    [283834.5, 1333783.75, 283834.46],
    1.0,
  );
  const scaledHeight = (1333783.75 - -1442.25) * res.scale;
  const scaledMinY = -1442.25 * res.scale + res.offset[1];
  assert.ok(Math.abs(scaledHeight - 1.0) < 1e-6);
  assert.ok(Math.abs(scaledMinY) < 1e-6);
  assert.ok(Math.abs(res.offset[0]) < 1e-6);
  assert.ok(Math.abs(res.offset[2]) < 1e-6);
});

test('computeNormalizedScaleAndOffset normalizes Pragoda.glb and House_1.glb reliably', () => {
  const pagoda = computeNormalizedScaleAndOffset([-4271, -215.06, -4302.5], [4271, 10690.94, 4302.5], 5.35);
  assert.ok(Math.abs(10906 * pagoda.scale - 5.35) < 1e-5);
  assert.ok(Math.abs(-215.06 * pagoda.scale + pagoda.offset[1]) < 1e-5);

  const cottage = computeNormalizedScaleAndOffset([-0.15, 0, -0.235], [0.15, 0.28, 0.235], 1.78);
  assert.ok(Math.abs(0.28 * cottage.scale - 1.78) < 1e-5);
  assert.ok(Math.abs(cottage.offset[1]) < 1e-6);
});

test('computeSpanScaleAndOffset fits Flying_Gull centered and Bridge grounded', () => {
  const gull = computeSpanScaleAndOffset([-41.08, -10.15, -44.235], [41.08, 34.09, 44.235], 1.05, true);
  assert.ok(Math.abs(88.47 * gull.scale - 1.05) < 1e-5);
  const gullMidY = ((-10.15 + 34.09) * 0.5) * gull.scale + gull.offset[1];
  assert.ok(Math.abs(gullMidY) < 1e-6);

  const bridge = computeSpanScaleAndOffset([-3.47, -0.28, -1.32], [3.47, 2.34, 1.32], 2.95, false);
  assert.ok(Math.abs(6.94 * bridge.scale - 2.95) < 1e-5);
  assert.ok(Math.abs(-0.28 * bridge.scale + bridge.offset[1]) < 1e-6);
});

test('computeFootprintTransform fits Pond.glb cleanly to basin dimensions and grounds minY', () => {
  const res = computeFootprintTransform([-1.095, -0.1, -0.875], [1.095, 0.83, 0.875], 4.35, 0.72, 3.05);
  assert.ok(Math.abs(2.19 * res.scale[0] - 4.35) < 1e-4);
  assert.ok(Math.abs(0.93 * res.scale[1] - 0.72) < 1e-4);
  assert.ok(Math.abs(1.75 * res.scale[2] - 3.05) < 1e-4);
  assert.ok(Math.abs(-0.1 * res.scale[1] + res.offset[1]) < 1e-6);
});

test('selectFlowerVariation distributes across all 5 clump variations and both single stems', () => {
  const seen = new Set<string>();
  for (let id = 0; id < 120; id++) {
    seen.add(selectFlowerVariation(id, 'high', id < 20));
  }
  for (const name of ALL_FLOWER_VARIATION_NAMES) {
    assert.ok(seen.has(name), `Expected variation ${name} to be assigned`);
  }
  assert.equal(FLOWER_CLUMP_NAMES.length, 5);
});

test('selectFlowerVariation reduces heavy Flower_1_Clump share on low quality tier', () => {
  let lowCount = 0;
  let highCount = 0;
  for (let id = 0; id < 300; id++) {
    if (selectFlowerVariation(id, 'low', false) === 'Flower_1_Clump') lowCount++;
    if (selectFlowerVariation(id, 'high', false) === 'Flower_1_Clump') highCount++;
  }
  assert.ok(lowCount < highCount, `Expected lowCount (${lowCount}) < highCount (${highCount})`);
});

test('selectSpacedIndices keeps minimum separation for multi-stalk bamboo clumps', () => {
  const pts = [
    { x: 0, z: 0 },
    { x: 0.2, z: 0.1 },
    { x: 1.4, z: 0.1 },
    { x: 1.5, z: 0.2 },
    { x: 3.0, z: 0.0 },
  ];
  const spaced = selectSpacedIndices(pts, 1.0, 10);
  assert.equal(spaced.length, 3);
  for (let i = 0; i < spaced.length; i++) {
    for (let j = i + 1; j < spaced.length; j++) {
      assert.ok(Math.hypot(spaced[i].x - spaced[j].x, spaced[i].z - spaced[j].z) >= 1.0);
    }
  }
});

test('LIVING_MODEL_PATHS registers all 7 exact living garden GLB files lazily', () => {
  assert.equal(LIVING_MODEL_PATHS.length, 7);
  const expected = [
    '/models/sleeping_cat.glb',
    '/models/egret.glb',
    '/models/heron.glb',
    '/models/deer.glb',
    '/models/sparrow.glb',
    '/models/rabbit.glb',
    '/models/angel_statue.glb',
  ];
  for (const p of expected) {
    assert.ok(LIVING_MODEL_PATHS.includes(p as never), `Missing ${p} in LIVING_MODEL_PATHS`);
    assert.ok(!ACTIVE_MODEL_PATHS.includes(p as never), `${p} should be lazy-loaded, not in startup ACTIVE_MODEL_PATHS`);
  }
});
