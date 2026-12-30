import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ALL_BED_IDS, AUDIO_MANIFEST } from './audioManifest';
import {
  COMPLETED_DUCK_MULTIPLIER,
  DEFAULT_LAYER_VOLUMES,
  MAX_ACTIVE_BEDS,
  PAUSE_HUSH_MULTIPLIER,
  computeSoundMix,
  computeTransitionFadeMs,
  sanitizeLayerVolumes,
} from './soundMix';

const CHECK_POINTS = [0, 0.15, 0.25, 0.35, 0.5, 0.75, 0.9, 1.0];

test('dry basin guarantees zero water audio at 0% and 15% across all weather modes', () => {
  for (const weather of ['clear', 'rain', 'snow'] as const) {
    for (const p of [0, 0.05, 0.15]) {
      const m = computeSoundMix({ progress: p, mode: 'focus', status: 'running', weather });
      assert.equal(m.isDryBasin, true, `expected dry basin at p=${p}`);
      assert.equal(m.beds['water-trickle'], 0);
      assert.equal(m.beds['water-flow'], 0);
      assert.equal(m.beds['rain-water'], 0);
    }
  }
});

test('all gains stay bounded [0,1], finite, and obey max 4 active beds across full sweep', () => {
  for (const weather of ['clear', 'rain', 'snow'] as const) {
    for (const mode of ['focus', 'break'] as const) {
      for (const status of ['idle', 'running', 'paused', 'completed'] as const) {
        for (let i = 0; i <= 100; i++) {
          const p = i / 100;
          const m = computeSoundMix({ progress: p, mode, status, weather });
          assert.ok(m.activeBedCount <= MAX_ACTIVE_BEDS, `budget exceeded at p=${p} ${weather} ${mode}: ${m.activeBedCount}`);
          let sum = 0;
          for (const id of ALL_BED_IDS) {
            const g = m.beds[id];
            assert.ok(Number.isFinite(g) && g >= 0 && g <= 1, `bad gain ${id}=${g}`);
            sum += g;
          }
          // Conservative headroom ceiling across simultaneous beds
          assert.ok(sum <= 1.05, `summed bed gain too hot (${sum.toFixed(3)}) at p=${p} ${weather} ${mode}`);
        }
      }
    }
  }
});

test('focus progression evolves coherently across key checkpoints (0, 15, 25, 35, 50, 75, 90, 100%)', () => {
  const byP = Object.fromEntries(
    CHECK_POINTS.map((p) => [p, computeSoundMix({ progress: p, mode: 'focus', status: 'running', weather: 'clear' })]),
  );

  // Dawn: open air only, no water/insects/reeds
  assert.ok(byP[0].beds['air-dawn'] > 0.2);
  assert.equal(byP[0].beds['water-flow'], 0);
  assert.equal(byP[0].beds['insects-evening'], 0);
  assert.ok(byP[0].birdWeight > 0);

  // Spring (25%): trickle leads while flow starts entering
  assert.ok(byP[0.25].beds['water-trickle'] > 0);
  assert.ok(byP[0.25].beds['water-flow'] > 0);

  // Living shore (35–50%): water-flow is dominant recognizable layer, trickle retired by 50%
  assert.ok(byP[0.5].beds['water-flow'] > byP[0.5].beds['reeds-shore']);
  assert.equal(byP[0.5].beds['water-trickle'], 0);
  assert.ok(byP[0.5].beds['reeds-shore'] > 0);

  // Canopy (50–75%): warmer canopy replaces dawn air, birds eligible
  assert.ok(byP[0.75].beds['air-canopy'] > byP[0.75].beds['air-dawn']);
  assert.ok(byP[0.75].birdWeight > 0);

  // Dusk (90–100%): birds retired, insects + water + soft air remain
  assert.equal(byP[0.9].birdWeight, 0);
  assert.equal(byP[1.0].birdWeight, 0);
  assert.ok(byP[1.0].beds['water-flow'] > 0.15);
  assert.ok(byP[1.0].beds['insects-evening'] > 0.08);
  assert.ok(byP[1.0].beds['air-dawn'] > 0.08);
});

test('clear focus mix has smooth transitions with no abrupt gain jumps across 1% steps', () => {
  let prev = computeSoundMix({ progress: 0, mode: 'focus', status: 'running', weather: 'clear' });
  for (let i = 1; i <= 100; i++) {
    const cur = computeSoundMix({ progress: i / 100, mode: 'focus', status: 'running', weather: 'clear' });
    for (const id of ALL_BED_IDS) {
      const delta = Math.abs(cur.beds[id] - prev.beds[id]);
      assert.ok(delta < 0.06, `abrupt jump on ${id} at p=${i / 100}: ${delta.toFixed(4)}`);
    }
    prev = cur;
  }
});

test('1-min, 25-min, and 180-min sessions yield identical bed gains at matching progress', () => {
  for (const p of CHECK_POINTS) {
    const m1 = computeSoundMix({ progress: p, mode: 'focus', status: 'running', weather: 'clear', durationMinutes: 1 });
    const m25 = computeSoundMix({ progress: p, mode: 'focus', status: 'running', weather: 'clear', durationMinutes: 25 });
    const m180 = computeSoundMix({ progress: p, mode: 'focus', status: 'running', weather: 'clear', durationMinutes: 180 });
    assert.deepEqual(m1.beds, m25.beds);
    assert.deepEqual(m25.beds, m180.beds);
  }
  // Short session ramps faster than long session
  assert.ok(computeTransitionFadeMs(1) < computeTransitionFadeMs(25));
  assert.ok(computeTransitionFadeMs(25) < computeTransitionFadeMs(180));
});

test('break mode keeps lake continuous, brings insects closer, softens wind, omits daytime birds', () => {
  const dusk = computeSoundMix({ progress: 1, mode: 'focus', status: 'running', weather: 'clear' });
  const brk = computeSoundMix({ progress: 1, mode: 'break', status: 'running', weather: 'clear' });
  assert.ok(brk.beds['water-flow'] > 0.2);
  assert.ok(brk.beds['insects-evening'] > dusk.beds['insects-evening']);
  assert.ok(brk.beds['air-dawn'] <= dusk.beds['air-dawn']);
  assert.equal(brk.birdWeight, 0);
});

test('weather variants modify mix cleanly and unknown weather defaults safely to clear', () => {
  const clear = computeSoundMix({ progress: 0.32, mode: 'focus', status: 'running', weather: 'clear' });
  const rain = computeSoundMix({ progress: 0.32, mode: 'focus', status: 'running', weather: 'rain' });
  const snow = computeSoundMix({ progress: 0.32, mode: 'focus', status: 'running', weather: 'snow' });
  const unknown = computeSoundMix({
    progress: 0.32,
    mode: 'focus',
    status: 'running',
    weather: 'monsoon' as unknown as 'clear',
  });

  assert.deepEqual(unknown.beds, clear.beds);
  assert.ok(rain.beds['rain-soft'] > 0);
  assert.ok(rain.beds['rain-water'] > 0);
  assert.ok(rain.birdWeight < clear.birdWeight);

  assert.ok(snow.beds['snow-air'] > 0);
  assert.equal(snow.beds['reeds-shore'], 0);
  assert.ok(snow.birdWeight < clear.birdWeight);
  assert.ok(snow.beds['water-flow'] < clear.beds['water-flow']);
});

test('rainy focus session gradually slows rain audio and opens into clear-weather soundscape by 70%', () => {
  const early = computeSoundMix({ progress: 0.25, mode: 'focus', status: 'running', weather: 'rain' });
  const mid = computeSoundMix({ progress: 0.45, mode: 'focus', status: 'running', weather: 'rain' });
  const late = computeSoundMix({ progress: 0.55, mode: 'focus', status: 'running', weather: 'rain' });
  const clearAfter = computeSoundMix({ progress: 0.72, mode: 'focus', status: 'running', weather: 'clear' });
  const rainAfter = computeSoundMix({ progress: 0.72, mode: 'focus', status: 'running', weather: 'rain' });

  // Rain softens monotonically across sunrise window
  assert.ok(early.beds['rain-soft'] > mid.beds['rain-soft']);
  assert.ok(mid.beds['rain-soft'] > late.beds['rain-soft']);
  assert.ok(late.beds['rain-soft'] > 0);
  assert.equal(rainAfter.beds['rain-soft'], 0);
  assert.equal(rainAfter.beds['rain-water'], 0);

  // Once rain clears by 70%, acoustics match clear sunny sanctuary identically
  assert.deepEqual(rainAfter.beds, clearAfter.beds);
  assert.equal(rainAfter.birdWeight, clearAfter.birdWeight);

  // Zero birdsong dead zone across sunrise + after-rain transition (30%–75%)
  for (let pct = 30; pct <= 75; pct += 2) {
    const rm = computeSoundMix({ progress: pct / 100, mode: 'focus', status: 'running', weather: 'rain' });
    assert.ok(rm.birdWeight > 0.05, `birdWeight dead zone at ${pct}%: ${rm.birdWeight}`);
    assert.equal(rm.allowWildlife, true);
  }
});

test('rain-soft and rain-water remain clearly audible and protected from eviction; break stays moonlit', () => {
  const dry = computeSoundMix({ progress: 0, mode: 'focus', status: 'running', weather: 'rain' });
  const filled = computeSoundMix({ progress: 0.25, mode: 'focus', status: 'running', weather: 'rain' });
  const lateWet = computeSoundMix({ progress: 0.58, mode: 'focus', status: 'running', weather: 'rain' });
  const brk = computeSoundMix({ progress: 1, mode: 'break', status: 'running', weather: 'rain' });

  assert.ok(dry.beds['rain-soft'] >= 0.35, `dry rain-soft too quiet: ${dry.beds['rain-soft']}`);
  assert.equal(dry.beds['rain-water'], 0);

  assert.ok(filled.beds['rain-soft'] >= 0.35, `filled rain-soft too quiet: ${filled.beds['rain-soft']}`);
  assert.ok(filled.beds['rain-water'] >= 0.22, `filled rain-water too quiet: ${filled.beds['rain-water']}`);

  // Even as rain fades toward sunrise at 58%, rain-water stays protected while rain is falling
  assert.ok(lateWet.beds['rain-soft'] > 0);
  assert.ok(lateWet.beds['rain-water'] > 0, 'rain-water must not be evicted by reeds-shore while raining');

  // Break mode must NOT restart morning rain — preserve serene moonlit lake & crickets
  assert.equal(brk.beds['rain-soft'], 0);
  assert.equal(brk.beds['rain-water'], 0);
  assert.ok(brk.beds['water-flow'] > 0.2);
  assert.ok(brk.beds['insects-evening'] > 0.15);
  assert.equal(brk.birdWeight, 0);
});

test('pause hushes beds and completed settles below running level', () => {
  const run = computeSoundMix({ progress: 0.85, mode: 'focus', status: 'running', weather: 'clear' });
  const paused = computeSoundMix({ progress: 0.85, mode: 'focus', status: 'paused', weather: 'clear' });
  const completed = computeSoundMix({ progress: 1.0, mode: 'focus', status: 'completed', weather: 'clear' });
  const runEnd = computeSoundMix({ progress: 1.0, mode: 'focus', status: 'running', weather: 'clear' });

  assert.ok(Math.abs(paused.beds['water-flow'] / run.beds['water-flow'] - PAUSE_HUSH_MULTIPLIER) < 0.03);
  assert.ok(Math.abs(completed.beds['water-flow'] / runEnd.beds['water-flow'] - COMPLETED_DUCK_MULTIPLIER) < 0.03);
  assert.equal(paused.allowWildlife, false);
  assert.equal(completed.allowWildlife, false);
});

test('every manifest asset exists under public/audio with non-empty WebM and MP3 files', () => {
  const publicDir = path.join(process.cwd(), 'public');
  for (const entry of Object.values(AUDIO_MANIFEST)) {
    assert.ok(entry.pan >= -1 && entry.pan <= 1);
    if (entry.category === 'bell') assert.equal(entry.pan, 0);
    for (const rel of entry.files) {
      const full = path.join(publicDir, rel);
      assert.ok(fs.existsSync(full), `missing audio file: ${rel}`);
      const size = fs.statSync(full).size;
      assert.ok(size > 1000, `suspiciously small audio file: ${rel} (${size} bytes)`);
    }
  }
});

test('sanitizeLayerVolumes clamps bounds, ignores invalid values, and defaults safely', () => {
  assert.deepEqual(sanitizeLayerVolumes(null), DEFAULT_LAYER_VOLUMES);
  assert.deepEqual(sanitizeLayerVolumes('bad'), DEFAULT_LAYER_VOLUMES);
  assert.deepEqual(
    sanitizeLayerVolumes({
      rain: -0.5,
      water: 1.8,
      wind: 0.456,
      birds: Number.NaN,
      ambience: Infinity,
    }),
    {
      rain: 0,
      water: 1,
      wind: 0.46,
      birds: 1,
      ambience: 1,
    },
  );
});

test('per-layer volumes scale relative gains cleanly without breaking dry-basin or progression guarantees', () => {
  const base = computeSoundMix({
    progress: 0.45,
    mode: 'focus',
    status: 'running',
    weather: 'rain',
  });
  const half = computeSoundMix({
    progress: 0.45,
    mode: 'focus',
    status: 'running',
    weather: 'rain',
    layerVolumes: { rain: 0.5, water: 0.5, wind: 0, birds: 0 },
  });

  assert.ok(Math.abs(half.beds['rain-soft'] - base.beds['rain-soft'] * 0.5) < 0.002);
  assert.ok(Math.abs(half.beds['rain-water'] - base.beds['rain-water'] * 0.5) < 0.002);
  assert.ok(Math.abs(half.beds['water-flow'] - base.beds['water-flow'] * 0.5) < 0.002);
  assert.equal(half.beds['air-dawn'], 0);
  assert.equal(half.beds['air-canopy'], 0);
  assert.equal(half.beds['reeds-shore'], 0);
  assert.equal(half.birdWeight, 0);
  assert.equal(half.birdGain, 0);

  // Even at 100% water slider, dry basin still strictly outputs zero water audio
  const dryMaxWater = computeSoundMix({
    progress: 0.1,
    mode: 'focus',
    status: 'running',
    weather: 'rain',
    layerVolumes: { water: 1, rain: 1 },
  });
  assert.equal(dryMaxWater.beds['water-trickle'], 0);
  assert.equal(dryMaxWater.beds['water-flow'], 0);
  assert.equal(dryMaxWater.beds['rain-water'], 0);
  assert.ok(dryMaxWater.beds['rain-soft'] > 0);
});
