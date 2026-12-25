import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LANDMARK_FOOTPRINTS,
  PAGODA_ANCHOR,
  TORII_ANCHOR,
  VILLAGE_HOUSES,
  computeCameraFraming,
  findLandmarkOverlaps,
  getBridgeEndpoints,
  isPointInsidePond,
} from './layout.ts';

test('no two landmark footprints intersect', () => {
  const overlaps = findLandmarkOverlaps(LANDMARK_FOOTPRINTS);
  assert.deepEqual(overlaps, [], `Unexpected landmark overlaps: ${JSON.stringify(overlaps)}`);
});

test('bridge midpoint spans water while both abutment ends rest solidly on land', () => {
  const { start, mid, end } = getBridgeEndpoints();
  assert.equal(isPointInsidePond(mid[0], mid[1], 0), true, 'bridge midpoint must be over water');
  assert.equal(isPointInsidePond(start[0], start[1], 0.05), false, 'bridge start must rest on land');
  assert.equal(isPointInsidePond(end[0], end[1], 0.05), false, 'bridge end must rest on land');
});

test('torii gate does not block camera line-of-sight to pagoda or tea house', () => {
  const desktopCam = computeCameraFraming(1440, 900);
  const camX = desktopCam.position[0];
  const camZ = desktopCam.position[2];

  const rayXAtZ = (lx: number, lz: number, targetZ: number) =>
    camX + (lx - camX) * ((camZ - targetZ) / (camZ - lz));

  const pagodaXAtTorii = rayXAtZ(PAGODA_ANCHOR.x, PAGODA_ANCHOR.z, TORII_ANCHOR.z);
  const teaHouse = VILLAGE_HOUSES[0];
  const teaXAtTorii = rayXAtZ(teaHouse.x, teaHouse.z, TORII_ANCHOR.z);

  const toriiHalfWidth = 1.35;
  assert.ok(
    Math.abs(pagodaXAtTorii - TORII_ANCHOR.x) > toriiHalfWidth + 0.5,
    `Torii blocks pagoda line-of-sight (pagodaX=${pagodaXAtTorii.toFixed(2)}, toriiX=${TORII_ANCHOR.x})`,
  );
  assert.ok(
    Math.abs(teaXAtTorii - TORII_ANCHOR.x) > toriiHalfWidth + 0.5,
    `Torii blocks tea house line-of-sight (teaX=${teaXAtTorii.toFixed(2)}, toriiX=${TORII_ANCHOR.x})`,
  );
});

test('camera framing returns valid finite bounds across all 6 target viewports', () => {
  const viewports = [
    [320, 568],
    [390, 844],
    [844, 390],
    [768, 1024],
    [1440, 900],
    [2560, 1080],
  ] as const;

  for (const [w, h] of viewports) {
    const cam = computeCameraFraming(w, h);
    assert.ok(cam.position.every(Number.isFinite), `non-finite cam pos for ${w}x${h}`);
    assert.ok(cam.target.every(Number.isFinite), `non-finite cam target for ${w}x${h}`);
    assert.ok(cam.position[2] > 12, `camera too close for ${w}x${h}: z=${cam.position[2]}`);
  }
});

test('pagoda roof tip projects inside top frame margin on desktop and portrait phone', () => {
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    const cam = computeCameraFraming(w, h);
    const tip = [PAGODA_ANCHOR.x, 6.4, PAGODA_ANCHOR.z];
    const f = [
      cam.target[0] - cam.position[0],
      cam.target[1] - cam.position[1],
      cam.target[2] - cam.position[2],
    ];
    const fLen = Math.hypot(...f);
    const fwd = f.map((v) => v / fLen);
    const rRaw = [fwd[1] * 0 - fwd[2] * 1, fwd[2] * 0 - fwd[0] * 0, fwd[0] * 1 - fwd[1] * 0];
    const rLen = Math.hypot(...rRaw);
    const right = rRaw.map((v) => v / rLen);
    const up = [
      right[1] * fwd[2] - right[2] * fwd[1],
      right[2] * fwd[0] - right[0] * fwd[2],
      right[0] * fwd[1] - right[1] * fwd[0],
    ];
    const d = [tip[0] - cam.position[0], tip[1] - cam.position[1], tip[2] - cam.position[2]];
    const zCam = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
    const yCam = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
    const xCam = d[0] * right[0] + d[1] * right[1] + d[2] * right[2];
    const tanV = Math.tan(((cam.fov * Math.PI) / 180) * 0.5);
    const tanH = tanV * (w / h);
    const ndcY = yCam / (zCam * tanV);
    const ndcX = xCam / (zCam * tanH);
    assert.ok(ndcY < 0.94 && ndcY > -0.2, `pagoda tip ndcY out of bounds on ${w}x${h}: ${ndcY.toFixed(3)}`);
    assert.ok(Math.abs(ndcX) < 0.92, `pagoda tip ndcX out of bounds on ${w}x${h}: ${ndcX.toFixed(3)}`);
  }
});

test('basin fills deeper winding channel before upper banks and clears bridge center', async () => {
  const { POND_CENTER, POND_MAX_SURFACE_Y, basinBedElevation, computeWaterSurfaceY, groundHeightAt } = await import('./terrain.ts');
  const { start, end } = getBridgeEndpoints();
  const deepPocketY = basinBedElevation(POND_CENTER[0] - 1.55, POND_CENTER[1] - 0.18);
  const upperBankY = basinBedElevation(POND_CENTER[0], POND_CENTER[1] + 1.38);
  const dryY = computeWaterSurfaceY(0);
  const earlyY = computeWaterSurfaceY(0.18);
  const fullY = computeWaterSurfaceY(1);
  assert.ok(dryY < deepPocketY, `dry water plane (${dryY.toFixed(3)}) must lie below deepest pocket (${deepPocketY.toFixed(3)})`);
  assert.ok(earlyY > deepPocketY && earlyY < upperBankY, `early water (${earlyY.toFixed(3)}) should flood channel (${deepPocketY.toFixed(3)}) before upper bank (${upperBankY.toFixed(3)})`);
  assert.ok(fullY < upperBankY + 0.12, 'full water stays contained inside basin banks');
  const deckEndY = Math.max(groundHeightAt(start[0], start[1]), groundHeightAt(end[0], end[1]), POND_MAX_SURFACE_Y + 0.14) + 0.04;
  const centerUnderside = deckEndY + 0.72 - 0.13;
  assert.ok(centerUnderside - POND_MAX_SURFACE_Y > 0.5, `bridge underside clearance too small: ${(centerUnderside - POND_MAX_SURFACE_Y).toFixed(3)}m`);
});
