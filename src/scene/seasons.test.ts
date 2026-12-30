import assert from 'node:assert/strict';
import test from 'node:test';
import { computeMood } from './mood.ts';
import {
  DEFAULT_SEASON,
  SEASON_OPTIONS,
  applySeasonToMood,
  computeWinterSnowAmount,
  formatSeasonLabel,
  getSeasonEffectiveWeather,
  getSeasonPalette,
  isValidGardenSeason,
  sanitizeGardenSeason,
} from './seasons.ts';

const HEX_RE = /^#[0-9a-f]{6}$/i;

test('Original Spring is default, unlocked, and returns computeMood verbatim', () => {
  assert.equal(DEFAULT_SEASON, 'spring');
  assert.equal(SEASON_OPTIONS.length, 4);
  assert.equal(SEASON_OPTIONS[0].label, 'Original Spring');
  for (const p of [0, 0.25, 0.5, 0.85, 1]) {
    const base = computeMood(p);
    const out = applySeasonToMood(base, 'spring');
    assert.strictEqual(out, base, `Expected exact reference identity at p=${p}`);
  }
});

test('all four seasons produce valid hex colors and finite lighting values across 0..1', () => {
  const colorKeys = [
    'skyZenith',
    'skyMid',
    'skyHorizon',
    'cloudColor',
    'cloudHighlight',
    'sunCoreColor',
    'sunHaloColor',
    'fogColor',
    'keyColor',
    'fillColor',
    'hemiSky',
    'hemiGround',
    'terrainTint',
    'grassTint',
    'sakuraTint',
    'mapleTint',
    'waterShallow',
    'waterDeep',
    'mountainScatter',
  ] as const;

  for (const opt of SEASON_OPTIONS) {
    for (const p of [0, 0.15, 0.5, 0.85, 1]) {
      const m = applySeasonToMood(computeMood(p), opt.id);
      for (const k of colorKeys) {
        assert.match(m[k], HEX_RE, `${opt.id} ${k} at p=${p} should be hex, got ${m[k]}`);
      }
      assert.ok(Number.isFinite(m.keyIntensity) && m.keyIntensity > 0);
      assert.ok(Number.isFinite(m.exposure) && m.exposure > 0.5 && m.exposure < 1.5);
      assert.ok(Number.isFinite(m.fogNear) && Number.isFinite(m.fogFar) && m.fogFar > m.fogNear);
      assert.equal(m.lanternLevels.length, 5);
    }
  }
});

test('autumn maple palette contains varied crimson, russet, and gold tones (never uniform orange)', () => {
  const palette = getSeasonPalette('autumn');
  const unique = new Set(palette.mapleCanopy);
  assert.ok(unique.size >= 5, 'Expected rich variety in autumn maple palette');
  assert.equal(palette.driftVisible, true);
  assert.ok(palette.driftColors.length >= 3);
});

test('winter uses gentle snow, monotonic snow accumulation, and keeps insects/petals quiet', () => {
  assert.equal(getSeasonEffectiveWeather('winter', 'rain'), 'snow');
  assert.equal(getSeasonEffectiveWeather('winter', 'clear'), 'snow');
  assert.equal(getSeasonEffectiveWeather('spring', 'rain'), 'rain');
  assert.equal(getSeasonEffectiveWeather('summer', 'clear'), 'clear');
  assert.equal(getSeasonEffectiveWeather('autumn', 'rain'), 'rain');

  assert.equal(computeWinterSnowAmount(0.5, 'spring'), 0);
  assert.equal(computeWinterSnowAmount(0.5, 'summer'), 0);
  assert.equal(computeWinterSnowAmount(0.5, 'autumn'), 0);

  let prev = computeWinterSnowAmount(0, 'winter');
  assert.ok(prev > 0.1 && prev < 0.25);
  for (let i = 1; i <= 10; i++) {
    const cur = computeWinterSnowAmount(i / 10, 'winter');
    assert.ok(cur >= prev, `Snow amount should grow monotonically at step ${i}`);
    prev = cur;
  }
  assert.ok(prev > 0.7 && prev < 0.9);

  const wPal = getSeasonPalette('winter');
  assert.equal(wPal.insectsActive, false);
  assert.equal(wPal.driftVisible, false);
  assert.equal(wPal.canopySnowFrost, true);
});

test('season validation and sanitization safely reject invalid input', () => {
  assert.equal(isValidGardenSeason('spring'), true);
  assert.equal(isValidGardenSeason('winter'), true);
  assert.equal(isValidGardenSeason('monsoon'), false);
  assert.equal(sanitizeGardenSeason('autumn'), 'autumn');
  assert.equal(sanitizeGardenSeason(null), 'spring');
  assert.equal(sanitizeGardenSeason('original'), 'spring');
  assert.equal(formatSeasonLabel('summer'), 'Summer');
  assert.equal(formatSeasonLabel(undefined), 'Original Spring');
});
