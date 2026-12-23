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
