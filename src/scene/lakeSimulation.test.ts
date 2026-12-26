import test from 'node:test';
import assert from 'node:assert/strict';
import {
  USER_RIPPLE_COOLDOWN_SEC,
  RAPID_DISTURBANCE_THRESHOLD,
  countActiveRipples,
  createKoiAgent,
  createKoiProfile,
  createRipplePool,
  createSurfacingScheduler,
  getLakeSessionProfile,
  getQualityLakeLimits,
  isClickableWaterPoint,
  notifyKoiDisturbance,
  pruneRipplePool,
  sampleLilyPadMotion,
  sampleTotalWaveSurface,
  screenXToPan,
  stepKoiAgent,
  stepSurfacingScheduler,
  trySpawnAutoRipple,
  trySpawnUserRipple,
} from './lakeSimulation';
import { basinNormalizedDist, computeWaterSurfaceY, basinBedElevation } from './terrain';
import { POND_CENTER } from './layout';

test('user ripple cooldown blocks rapid spam and respects per-quality max concurrent cap', () => {
  const pool = createRipplePool(123);
  const first = trySpawnUserRipple(pool, POND_CENTER[0], POND_CENTER[1], 10.0, 'high', 1);
  assert.equal(first.spawned, true);

  // Within 600ms cooldown -> rejected
  const blocked = trySpawnUserRipple(pool, POND_CENTER[0] + 0.3, POND_CENTER[1], 10.3, 'high', 1);
  assert.equal(blocked.spawned, false);

  // Fill up to high cap (4)
  for (let i = 1; i <= 5; i++) {
    trySpawnUserRipple(pool, POND_CENTER[0] + i * 0.1, POND_CENTER[1], 10 + i * (USER_RIPPLE_COOLDOWN_SEC + 0.05), 'high', 1);
  }
  assert.equal(countActiveRipples(pool, 'user'), getQualityLakeLimits('high').maxUserRipples);

  // Low quality caps at 2
  const lowPool = createRipplePool(456);
  for (let i = 0; i < 4; i++) {
    trySpawnUserRipple(lowPool, POND_CENTER[0], POND_CENTER[1], 2 + i * 0.75, 'low', 1);
  }
  assert.equal(countActiveRipples(lowPool, 'user'), 2);
});

test('ripples expire cleanly with zero leaks and attenuate with distance', () => {
  const pool = createRipplePool(77);
  const res = trySpawnUserRipple(pool, 0, 0.5, 1.0, 'high', 1);
  assert.equal(res.spawned, true);
  assert.ok(res.slot);

  const near = { height: 0, dhdx: 0, dhdz: 0 };
  const far = { height: 0, dhdx: 0, dhdz: 0 };
  const sampleT = 1.0 + 0.65;
  const crestDist = res.slot.speed * 0.65 + res.slot.wavelength * 0.25;
  sampleTotalWaveSurface(pool, crestDist, 0.5, sampleT, near);
  sampleTotalWaveSurface(pool, res.slot.maxRadius + 1.5, 0.5, sampleT, far);

  assert.ok(Math.abs(near.height) > 0.0005, 'expected measurable ripple near expanding front');
  assert.equal(far.height, 0, 'ripple must vanish outside maxRadius');

  // After lifetime -> pruned cleanly
  pruneRipplePool(pool, 1.0 + res.slot.lifetime + 0.2);
  assert.equal(countActiveRipples(pool), 0);
});

test('lily pad reactions bob gently, weaken with distance, and return to rest', () => {
  const pool = createRipplePool(33);
  const res = trySpawnUserRipple(pool, 0.2, 0.5, 0.0, 'high', 1);
  assert.ok(res.slot);

  const t = 0.7;
  const frontR = res.slot.speed * t;
  const close = sampleLilyPadMotion(pool, 0.2 + frontR, 0.5, t, 1, true);
  const distant = sampleLilyPadMotion(pool, 3.2, 2.8, t, 1, true);

  assert.ok(Math.abs(close.dy) + Math.abs(close.tiltZ) > 0.001);
  assert.equal(distant.dy, 0);
  assert.equal(distant.tiltX, 0);

  // Low quality disables tilt
  const noTilt = sampleLilyPadMotion(pool, 0.2 + frontR, 0.5, t, 1, false);
  assert.equal(noTilt.tiltX, 0);
  assert.equal(noTilt.tiltZ, 0);

  // Returns to exact rest after expiry
  const rest = sampleLilyPadMotion(pool, 0.2 + frontR, 0.5, 6.0, 1, true);
  assert.equal(rest.dy, 0);
  assert.equal(rest.tiltX, 0);
  assert.equal(rest.driftX, 0);
});

test('clickable water rejection blocks dry lakebed and dry land', () => {
  assert.equal(isClickableWaterPoint(POND_CENTER[0], POND_CENTER[1], 0.0), false);
  assert.equal(isClickableWaterPoint(POND_CENTER[0], POND_CENTER[1], 0.04), false);
  assert.equal(isClickableWaterPoint(POND_CENTER[0], POND_CENTER[1], 0.65), true);
  // Way outside shoreline
  assert.equal(isClickableWaterPoint(10, 10, 1.0), false);
});

test('koi stay inside navigable water bounds, avoid drying/jumping, and remain varied', () => {
  const profiles = Array.from({ length: 6 }, (_, i) => createKoiProfile(i, 4200));
  const agents = profiles.map((p) => createKoiAgent(p, 4200, 0.75));

  // Verify deterministic personality variety
  const curiosities = profiles.map((p) => p.curiosity);
  assert.ok(Math.max(...curiosities) - Math.min(...curiosities) > 0.25);

  const waterY = computeWaterSurfaceY(0.75);
  for (let step = 0; step < 600; step++) {
    const nowSec = step * 0.033;
    for (let i = 0; i < agents.length; i++) {
      stepKoiAgent(
        agents[i],
        profiles[i],
        agents,
        { nowSec, fill: 0.75, curiosityScale: 1.0, reducedMotion: false, allowCuriosity: true },
        0.033,
      );
      const a = agents[i];
      const nDist = basinNormalizedDist(a.x, a.z);
      const bedY = basinBedElevation(a.x, a.z);
      assert.ok(nDist < 0.96, `koi ${i} drifted out of pond shoreline (nDist=${nDist})`);
      assert.ok(a.y <= waterY - 0.015, `koi ${i} breached water surface`);
      assert.ok(a.y >= bedY + 0.01, `koi ${i} clipped below lake bed`);
    }
  }
});

test('koi respond naturally: only 1-2 curious koi investigate, timid ignore, rapid triggers cautious', () => {
  const profiles = [
    { ...createKoiProfile(0, 10), curiosity: 0.92, reactionDelaySec: 0.3 },
    { ...createKoiProfile(1, 20), curiosity: 0.85, reactionDelaySec: 0.3 },
    { ...createKoiProfile(2, 30), curiosity: 0.75, reactionDelaySec: 0.3 },
    { ...createKoiProfile(3, 40), curiosity: 0.12, reactionDelaySec: 0.3 },
  ];
  const agents = profiles.map((p) => {
    const a = createKoiAgent(p, 100, 0.8);
    a.x = POND_CENTER[0] + (p.index - 1.5) * 0.25;
    a.z = POND_CENTER[1];
    return a;
  });

  notifyKoiDisturbance(agents, profiles, POND_CENTER[0], POND_CENTER[1], 5.0, 1, 1.0, true);
  for (let i = 0; i < agents.length; i++) {
    stepKoiAgent(
      agents[i],
      profiles[i],
      agents,
      { nowSec: 5.5, fill: 0.8, curiosityScale: 1.0, reducedMotion: false, allowCuriosity: true },
      0.03,
    );
  }
  const curiousCount = agents.filter((a) => a.state === 'curious').length;
  assert.ok(curiousCount >= 1 && curiousCount <= 2, `expected 1-2 curious koi, got ${curiousCount}`);
  assert.equal(agents[3].state, 'idle', 'timid koi should ignore a single gentle ripple');

  // Repeated rapid disturbance triggers cautious retreat
  notifyKoiDisturbance(agents, profiles, POND_CENTER[0], POND_CENTER[1], 6.0, RAPID_DISTURBANCE_THRESHOLD, 1.0, true);
  stepKoiAgent(
    agents[0],
    profiles[0],
    agents,
    { nowSec: 6.5, fill: 0.8, curiosityScale: 1.0, reducedMotion: false, allowCuriosity: true },
    0.03,
  );
  assert.equal(agents[0].state, 'cautious');
});

test('surfacing scheduler emits occasional single fish ripples within 25-70s spacing', () => {
  const profiles = Array.from({ length: 4 }, (_, i) => createKoiProfile(i, 999));
  const agents = profiles.map((p) => createKoiAgent(p, 999, 0.8));
  const sched = createSurfacingScheduler(555, 10);

  let emitted = 0;
  for (let t = 0; t <= 90; t += 0.5) {
    const idx = stepSurfacingScheduler(sched, agents, t, 0.8, 1.0, true);
    if (idx >= 0) emitted++;
  }
  assert.ok(emitted >= 1 && emitted <= 3, `expected sparse natural surfacing, got ${emitted}`);
});

test('session profiles restrain focus mode, soften reducedMotion, and clamp stereo pan', () => {
  const idle = getLakeSessionProfile('focus', 'idle', false, false);
  const focus = getLakeSessionProfile('focus', 'running', false, false);
  const brk = getLakeSessionProfile('break', 'running', true, false);
  const red = getLakeSessionProfile('focus', 'running', false, true);

  assert.ok(focus.rippleAmplitudeScale < idle.rippleAmplitudeScale);
  assert.ok(focus.soundGainScale < brk.soundGainScale);
  assert.ok(red.rippleAmplitudeScale < focus.rippleAmplitudeScale);
  assert.equal(screenXToPan(-5), -0.38);
  assert.equal(screenXToPan(5), 0.38);
});

test('autonomous petal ripples disable on low quality', () => {
  const pool = createRipplePool(12);
  assert.equal(trySpawnAutoRipple(pool, 'petal', 0, 0.5, 1, 'low', 1), false);
  assert.equal(trySpawnAutoRipple(pool, 'petal', 0, 0.5, 1, 'high', 1), true);
});
