import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPostcardTextMetadata,
  computeExportPixelRatio,
  formatPostcardFilename,
} from './postcardExport';

test('formatPostcardFilename produces Bloomtime-Garden-YYYY-MM-DD-HHMM.png', () => {
  const dt = new Date(2026, 11, 30, 9, 5, 0);
  assert.equal(formatPostcardFilename(dt), 'Bloomtime-Garden-2026-12-30-0905.png');

  const dt2 = new Date(2026, 0, 4, 21, 42, 0);
  assert.equal(formatPostcardFilename(dt2), 'Bloomtime-Garden-2026-01-04-2142.png');
});

test('buildPostcardTextMetadata strictly excludes private intention and steps unless opted in', () => {
  const date = new Date(2026, 11, 30, 10, 0, 0);
  const privateHidden = buildPostcardTextMetadata({
    style: 'postcard',
    includeIntention: false,
    includeSteps: false,
    durationMinutes: 25,
    mode: 'focus',
    focusTask: 'Private journal entry',
    completedSteps: 2,
    totalSteps: 3,
    date,
  });

  assert.equal(privateHidden.brand, 'Bloomtime');
  assert.equal(privateHidden.durationLabel, '25 min focused');
  assert.equal(privateHidden.intentionText, null);
  assert.equal(privateHidden.stepsText, null);

  const optedIn = buildPostcardTextMetadata({
    style: 'postcard',
    includeIntention: true,
    includeSteps: true,
    durationMinutes: 1,
    mode: 'focus',
    focusTask: 'Draft chapter one',
    completedSteps: 3,
    totalSteps: 3,
    date,
  });
  assert.equal(optedIn.durationLabel, '1 min focused');
  assert.equal(optedIn.intentionText, 'Draft chapter one');
  assert.equal(optedIn.stepsText, '3 / 3 stepping stones');

  // Empty intention or zero steps remain null even when opted in
  const empty = buildPostcardTextMetadata({
    style: 'postcard',
    includeIntention: true,
    includeSteps: true,
    durationMinutes: 10,
    mode: 'break',
    focusTask: '   ',
    completedSteps: 0,
    totalSteps: 0,
    date,
  });
  assert.equal(empty.durationLabel, '10 min rest');
  assert.equal(empty.intentionText, null);
  assert.equal(empty.stepsText, null);
});

test('computeExportPixelRatio respects quality tier, software GL, and maxTextureSize', () => {
  const highDesktop = computeExportPixelRatio(1280, 720, 'high', false, 8192);
  assert.ok(highDesktop >= 1.9 && highDesktop <= 2.1);

  const lowMobile = computeExportPixelRatio(375, 812, 'low', false, 4096);
  assert.ok(lowMobile >= 1 && lowMobile <= 1.75);

  const tinyTexture = computeExportPixelRatio(1440, 900, 'high', false, 1024);
  assert.equal(tinyTexture, 1);

  const soft = computeExportPixelRatio(1280, 720, 'medium', true, 4096);
  assert.ok(soft >= 1 && soft <= 2.0);
});
