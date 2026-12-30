import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  JOURNAL_GARDEN_CONFIG_VERSION,
  JOURNAL_SCHEMA_VERSION,
  buildJournalEntryFromSession,
  computeJournalInsights,
  dedupeAndSortJournalEntries,
  getLocalDateKey,
  sanitizeJournalEntry,
  sliceJournalPage,
  type JournalEntry,
} from './journalTypes.ts';

function makeEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: overrides.id ?? 'sess-1',
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    completedAtMs: overrides.completedAtMs ?? new Date(2026, 11, 30, 14, 0).getTime(),
    durationMinutes: overrides.durationMinutes ?? 25,
    durationMs: overrides.durationMs ?? 25 * 60_000,
    intention: overrides.intention ?? null,
    totalSteps: overrides.totalSteps ?? 3,
    completedSteps: overrides.completedSteps ?? 2,
    gardenSeed: overrides.gardenSeed ?? 108,
    gardenConfigVersion: overrides.gardenConfigVersion ?? JOURNAL_GARDEN_CONFIG_VERSION,
    theme: 'japanese-sanctuary',
    weather: overrides.weather ?? 'clear',
    finalStage: overrides.finalStage ?? 'Sanctuary in full bloom',
    stepFlags: overrides.stepFlags ?? [true, true, false],
    thumbnailDataUrl: overrides.thumbnailDataUrl ?? null,
    thumbnailMime: overrides.thumbnailMime ?? null,
  };
}

describe('Garden Journal record building & sanitization', () => {
  it('builds a valid entry for a completed focus session and rejects breaks/zero durations', () => {
    const ok = buildJournalEntryFromSession({
      sessionId: 'focus-001',
      mode: 'focus',
      completedAtMs: new Date(2026, 11, 30, 9, 30).getTime(),
      durationMinutes: 25,
      durationMs: 25 * 60_000,
      focusTask: '  Write chapter draft  ',
      totalSteps: 3,
      completedSteps: 2,
      stepFlags: [true, true, false],
      gardenSeed: 404,
      weather: 'rain',
      retainIntention: true,
    });
    assert.ok(ok);
    assert.equal(ok.id, 'focus-001');
    assert.equal(ok.intention, 'Write chapter draft');
    assert.equal(ok.completedSteps, 2);
    assert.equal(ok.totalSteps, 3);
    assert.equal(ok.gardenSeed, 404);
    assert.equal(ok.gardenConfigVersion, JOURNAL_GARDEN_CONFIG_VERSION);

    const noBreak = buildJournalEntryFromSession({
      sessionId: 'break-001',
      mode: 'break',
      completedAtMs: Date.now(),
      durationMinutes: 5,
      durationMs: 5 * 60_000,
      focusTask: 'Stretch',
      totalSteps: 0,
      completedSteps: 0,
      stepFlags: [false, false, false],
      gardenSeed: 108,
      weather: 'clear',
      retainIntention: true,
    });
    assert.equal(noBreak, null);

    const noZero = buildJournalEntryFromSession({
      sessionId: 'zero-001',
      mode: 'focus',
      completedAtMs: Date.now(),
      durationMinutes: 0,
      durationMs: 0,
      focusTask: '',
      totalSteps: 0,
      completedSteps: 0,
      stepFlags: [false, false, false],
      gardenSeed: 108,
      weather: 'clear',
      retainIntention: true,
    });
    assert.equal(noZero, null);
  });

  it('respects intention retention preference when recording', () => {
    const privateEntry = buildJournalEntryFromSession({
      sessionId: 'priv-001',
      mode: 'focus',
      completedAtMs: Date.now(),
      durationMinutes: 15,
      durationMs: 15 * 60_000,
      focusTask: 'Personal reflection',
      totalSteps: 2,
      completedSteps: 2,
      stepFlags: [true, true, false],
      gardenSeed: 108,
      weather: 'clear',
      retainIntention: false,
    });
    assert.ok(privateEntry);
    assert.equal(privateEntry.intention, null);
    assert.equal(privateEntry.completedSteps, 2);
  });

  it('rejects corrupted records, break records, and unsafe thumbnails while migrating valid legacy records', () => {
    assert.equal(sanitizeJournalEntry(null), null);
    assert.equal(sanitizeJournalEntry({ id: 'x', mode: 'break', completedAtMs: 1000, durationMinutes: 5 }), null);
    assert.equal(sanitizeJournalEntry({ id: '', completedAtMs: 1000, durationMinutes: 25 }), null);

    const migrated = sanitizeJournalEntry({
      id: 'legacy-1',
      completedAtMs: 1700000000000,
      durationMinutes: 45,
      totalSteps: 3,
      completedSteps: 9, // clamped to totalSteps
      thumbnailDataUrl: 'javascript:alert(1)',
    });
    assert.ok(migrated);
    assert.equal(migrated.schemaVersion, JOURNAL_SCHEMA_VERSION);
    assert.equal(migrated.durationMs, 45 * 60_000);
    assert.equal(migrated.completedSteps, 3);
    assert.equal(migrated.thumbnailDataUrl, null);
  });

  it('deduplicates repeated IDs (keeping thumbnail copy) and sorts newest-first', () => {
    const merged = dedupeAndSortJournalEntries([
      makeEntry({ id: 'a', completedAtMs: 1000, thumbnailDataUrl: null }),
      makeEntry({ id: 'b', completedAtMs: 3000 }),
      makeEntry({
        id: 'a',
        completedAtMs: 1000,
        thumbnailDataUrl: 'data:image/webp;base64,AAAA',
        thumbnailMime: 'image/webp',
      }),
    ]);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].id, 'b');
    assert.equal(merged[1].id, 'a');
    assert.equal(merged[1].thumbnailDataUrl, 'data:image/webp;base64,AAAA');
  });
});

describe('Garden Journal insights & date boundaries', () => {
  it('handles local midnight boundaries, multiple sessions on one day, and exact totals', () => {
    const nowMs = new Date(2026, 11, 30, 15, 0).getTime();
    const todayEarly = new Date(2026, 11, 30, 0, 1).getTime();
    const todayLate = new Date(2026, 11, 30, 14, 30).getTime();
    const yesterdayLate = new Date(2026, 11, 29, 23, 59).getTime();
    const sixDaysAgo = new Date(2026, 11, 24, 12, 0).getTime();
    const eightDaysAgo = new Date(2026, 11, 22, 12, 0).getTime();

    const entries = [
      makeEntry({ id: 't1', completedAtMs: todayEarly, durationMinutes: 25, durationMs: 25 * 60_000, completedSteps: 2 }),
      makeEntry({ id: 't2', completedAtMs: todayLate, durationMinutes: 45, durationMs: 45 * 60_000, completedSteps: 3 }),
      makeEntry({ id: 'y1', completedAtMs: yesterdayLate, durationMinutes: 15, durationMs: 15 * 60_000, completedSteps: 1 }),
      makeEntry({ id: 'd6', completedAtMs: sixDaysAgo, durationMinutes: 30, durationMs: 30 * 60_000, completedSteps: 0 }),
      makeEntry({ id: 'old', completedAtMs: eightDaysAgo, durationMinutes: 60, durationMs: 60 * 60_000, completedSteps: 3 }),
      // Duplicate ID must not double-count
      makeEntry({ id: 't1', completedAtMs: todayEarly, durationMinutes: 25, durationMs: 25 * 60_000, completedSteps: 2 }),
    ];

    const insights = computeJournalInsights(entries, nowMs);
    assert.equal(insights.todayMinutes, 70);
    assert.equal(insights.weekMinutes, 115);
    assert.equal(insights.totalMinutes, 175);
    assert.equal(insights.totalHours, 2.9);
    assert.equal(insights.completedGardens, 5);
    assert.equal(insights.completedStones, 9);
    assert.equal(insights.days.length, 7);
    assert.equal(insights.days[6].dateKey, getLocalDateKey(nowMs));
    assert.equal(insights.days[6].shortLabel, 'Today');
    assert.equal(insights.days[6].minutes, 70);
    assert.equal(insights.days[6].intensity, 3);
    assert.equal(insights.days[5].minutes, 15);
    assert.equal(insights.days[5].intensity, 1);
    assert.equal(insights.days[0].minutes, 30);
    assert.equal(insights.days[0].intensity, 2);
  });

  it('updates statistics accurately when an entry is deleted', () => {
    const nowMs = new Date(2026, 11, 30, 15, 0).getTime();
    const a = makeEntry({ id: 'a', completedAtMs: nowMs - 10_000, durationMinutes: 25, durationMs: 25 * 60_000, completedSteps: 3 });
    const b = makeEntry({ id: 'b', completedAtMs: nowMs - 20_000, durationMinutes: 15, durationMs: 15 * 60_000, completedSteps: 1 });

    const before = computeJournalInsights([a, b], nowMs);
    const after = computeJournalInsights([b], nowMs);
    assert.equal(before.todayMinutes, 40);
    assert.equal(before.completedStones, 4);
    assert.equal(after.todayMinutes, 15);
    assert.equal(after.completedGardens, 1);
    assert.equal(after.completedStones, 1);
  });

  it('slices journal gallery pages incrementally', () => {
    const list = Array.from({ length: 19 }, (_, idx) =>
      makeEntry({ id: `s-${idx}`, completedAtMs: 1000 + idx }),
    );
    assert.equal(sliceJournalPage(list, 1, 8).length, 8);
    assert.equal(sliceJournalPage(list, 2, 8).length, 16);
    assert.equal(sliceJournalPage(list, 3, 8).length, 19);
  });
});
