import { type WeatherMode, formatDurationLabel } from './timerMath';
import { type GardenSeason, sanitizeGardenSeason } from '../scene/seasons';

export const JOURNAL_SCHEMA_VERSION = 1;
export const JOURNAL_GARDEN_CONFIG_VERSION = 2;
export const JOURNAL_RETENTION_PREF_KEY = 'bloomtime.journal.retainIntentions.v1';
export const JOURNAL_PAGE_SIZE = 8;

export type JournalStorageStatus = 'ok' | 'unavailable' | 'quota-exceeded' | 'corrupted';

export interface JournalEntry {
  id: string;
  schemaVersion: number;
  completedAtMs: number;
  durationMinutes: number;
  durationMs: number;
  intention: string | null;
  totalSteps: number;
  completedSteps: number;
  gardenSeed: number;
  gardenConfigVersion: number;
  theme: 'japanese-sanctuary';
  weather: WeatherMode;
  season?: GardenSeason;
  finalStage: string;
  stepFlags: [boolean, boolean, boolean];
  thumbnailDataUrl: string | null;
  thumbnailMime: string | null;
}

export interface JournalDayActivity {
  dateKey: string;
  shortLabel: string;
  fullLabel: string;
  minutes: number;
  sessionCount: number;
  intensity: 0 | 1 | 2 | 3;
}

export interface JournalInsights {
  todayMinutes: number;
  weekMinutes: number;
  totalMinutes: number;
  totalHours: number;
  completedGardens: number;
  completedStones: number;
  days: JournalDayActivity[];
}

export interface JournalSessionInput {
  sessionId: string;
  mode: 'focus' | 'break';
  completedAtMs: number;
  durationMinutes: number;
  durationMs: number;
  focusTask: string;
  totalSteps: number;
  completedSteps: number;
  stepFlags: [boolean, boolean, boolean];
  gardenSeed: number;
  weather: WeatherMode;
  season?: GardenSeason;
  retainIntention: boolean;
  thumbnailDataUrl?: string | null;
  thumbnailMime?: string | null;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

/**
 * Returns local calendar date key YYYY-MM-DD using the user's local timezone.
 */
export function getLocalDateKey(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function normalizeWeather(raw: unknown): WeatherMode {
  return raw === 'rain' || raw === 'snow' || raw === 'clear' ? raw : 'clear';
}

function isSafeThumbnailUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  if (raw.length === 0 || raw.length > 350_000) return false;
  return (
    raw.startsWith('data:image/webp;base64,') ||
    raw.startsWith('data:image/jpeg;base64,') ||
    raw.startsWith('data:image/png;base64,')
  );
}

/**
 * Constructs a validated JournalEntry from a completed focus session.
 * Returns null for break sessions or invalid durations so break/paused time is never recorded.
 */
export function buildJournalEntryFromSession(input: JournalSessionInput): JournalEntry | null {
  if (input.mode !== 'focus') return null;
  const id = typeof input.sessionId === 'string' ? input.sessionId.trim() : '';
  if (!id) return null;

  const durationMs =
    typeof input.durationMs === 'number' && Number.isFinite(input.durationMs)
      ? Math.max(0, Math.round(input.durationMs))
      : 0;
  const durationMinutes =
    typeof input.durationMinutes === 'number' && Number.isFinite(input.durationMinutes) && input.durationMinutes > 0
      ? Math.max(1, Math.min(180, Math.round(input.durationMinutes)))
      : durationMs > 0
        ? Math.max(1, Math.min(180, Math.round(durationMs / 60_000)))
        : 0;
  if (durationMinutes <= 0 || durationMs <= 0) return null;

  const completedAtMs =
    typeof input.completedAtMs === 'number' && Number.isFinite(input.completedAtMs) && input.completedAtMs > 0
      ? Math.round(input.completedAtMs)
      : Date.now();

  const totalSteps = Math.max(0, Math.min(3, Math.floor(Number.isFinite(input.totalSteps) ? input.totalSteps : 0)));
  const completedSteps = Math.max(
    0,
    Math.min(totalSteps, Math.floor(Number.isFinite(input.completedSteps) ? input.completedSteps : 0)),
  );
  const rawIntention = input.retainIntention && typeof input.focusTask === 'string' ? input.focusTask.trim() : '';
  const intention = rawIntention ? rawIntention.slice(0, 90) : null;

  const seed =
    typeof input.gardenSeed === 'number' && Number.isFinite(input.gardenSeed) && input.gardenSeed > 0
      ? Math.round(input.gardenSeed)
      : 108;

  const safeThumb = isSafeThumbnailUrl(input.thumbnailDataUrl) ? input.thumbnailDataUrl : null;
  const safeMime =
    safeThumb && typeof input.thumbnailMime === 'string' && input.thumbnailMime.startsWith('image/')
      ? input.thumbnailMime
      : safeThumb
        ? safeThumb.slice(5, safeThumb.indexOf(';'))
        : null;

  return {
    id,
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    completedAtMs,
    durationMinutes,
    durationMs,
    intention,
    totalSteps,
    completedSteps,
    gardenSeed: seed,
    gardenConfigVersion: JOURNAL_GARDEN_CONFIG_VERSION,
    theme: 'japanese-sanctuary',
    weather: normalizeWeather(input.weather),
    season: sanitizeGardenSeason(input.season),
    finalStage: 'Sanctuary in full bloom',
    stepFlags: [
      Boolean(input.stepFlags?.[0]),
      Boolean(input.stepFlags?.[1]),
      Boolean(input.stepFlags?.[2]),
    ],
    thumbnailDataUrl: safeThumb,
    thumbnailMime: safeMime,
  };
}

/**
 * Sanitizes and migrates an arbitrary persisted record loaded from IndexedDB.
 * Returns null for corrupted, malformed, or non-focus entries.
 */
export function sanitizeJournalEntry(raw: unknown): JournalEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  if (r.mode === 'break') return null;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  if (!id || id.length > 160) return null;

  const completedAtMs =
    typeof r.completedAtMs === 'number' && Number.isFinite(r.completedAtMs) && r.completedAtMs > 0
      ? Math.round(r.completedAtMs)
      : 0;
  if (!completedAtMs) return null;

  const rawDurationMs =
    typeof r.durationMs === 'number' && Number.isFinite(r.durationMs) && r.durationMs > 0
      ? Math.round(r.durationMs)
      : 0;
  const rawDurationMinutes =
    typeof r.durationMinutes === 'number' && Number.isFinite(r.durationMinutes) && r.durationMinutes > 0
      ? Math.max(1, Math.min(180, Math.round(r.durationMinutes)))
      : rawDurationMs > 0
        ? Math.max(1, Math.min(180, Math.round(rawDurationMs / 60_000)))
        : 0;
  if (rawDurationMinutes <= 0) return null;
  const durationMs = rawDurationMs > 0 ? Math.min(rawDurationMs, 180 * 60_000) : rawDurationMinutes * 60_000;

  const totalSteps =
    typeof r.totalSteps === 'number' && Number.isFinite(r.totalSteps)
      ? Math.max(0, Math.min(3, Math.floor(r.totalSteps)))
      : 0;
  const completedSteps =
    typeof r.completedSteps === 'number' && Number.isFinite(r.completedSteps)
      ? Math.max(0, Math.min(totalSteps, Math.floor(r.completedSteps)))
      : 0;

  const intention =
    typeof r.intention === 'string' && r.intention.trim().length > 0
      ? r.intention.trim().slice(0, 90)
      : null;

  const gardenSeed =
    typeof r.gardenSeed === 'number' && Number.isFinite(r.gardenSeed) && r.gardenSeed > 0
      ? Math.round(r.gardenSeed)
      : 108;

  const gardenConfigVersion =
    typeof r.gardenConfigVersion === 'number' && Number.isFinite(r.gardenConfigVersion) && r.gardenConfigVersion >= 1
      ? Math.floor(r.gardenConfigVersion)
      : JOURNAL_GARDEN_CONFIG_VERSION;

  const rawFlags = Array.isArray(r.stepFlags) ? r.stepFlags : [];
  const stepFlags: [boolean, boolean, boolean] = [
    Boolean(rawFlags[0]),
    Boolean(rawFlags[1]),
    Boolean(rawFlags[2]),
  ];

  const thumbnailDataUrl = isSafeThumbnailUrl(r.thumbnailDataUrl) ? r.thumbnailDataUrl : null;
  const thumbnailMime =
    thumbnailDataUrl && typeof r.thumbnailMime === 'string' && r.thumbnailMime.startsWith('image/')
      ? r.thumbnailMime
      : thumbnailDataUrl
        ? thumbnailDataUrl.slice(5, thumbnailDataUrl.indexOf(';'))
        : null;

  return {
    id,
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    completedAtMs,
    durationMinutes: rawDurationMinutes,
    durationMs,
    intention,
    totalSteps,
    completedSteps,
    gardenSeed,
    gardenConfigVersion,
    theme: 'japanese-sanctuary',
    weather: normalizeWeather(r.weather),
    season: sanitizeGardenSeason(r.season),
    finalStage:
      typeof r.finalStage === 'string' && r.finalStage.trim().length > 0
        ? r.finalStage.trim().slice(0, 80)
        : 'Sanctuary in full bloom',
    stepFlags,
    thumbnailDataUrl,
    thumbnailMime,
  };
}

/**
 * Deduplicates entries by unique session ID (preserving whichever entry has a thumbnail
 * when duplicates collide) and sorts newest-first.
 */
export function dedupeAndSortJournalEntries(entries: JournalEntry[]): JournalEntry[] {
  const byId = new Map<string, JournalEntry>();
  for (const entry of entries) {
    const prev = byId.get(entry.id);
    if (!prev) {
      byId.set(entry.id, entry);
    } else if (!prev.thumbnailDataUrl && entry.thumbnailDataUrl) {
      byId.set(entry.id, { ...prev, thumbnailDataUrl: entry.thumbnailDataUrl, thumbnailMime: entry.thumbnailMime });
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.completedAtMs - a.completedAtMs || a.id.localeCompare(b.id));
}

function getLeafIntensity(minutes: number): 0 | 1 | 2 | 3 {
  if (minutes <= 0) return 0;
  if (minutes < 25) return 1;
  if (minutes < 60) return 2;
  return 3;
}

/**
 * Computes gentle local-timezone productivity insights across recorded focus sessions.
 * Uses only deduplicated focus records so breaks, paused time, and deleted entries never skew totals.
 */
export function computeJournalInsights(entries: JournalEntry[], nowMs: number = Date.now()): JournalInsights {
  const unique = dedupeAndSortJournalEntries(entries);
  const nowDate = new Date(nowMs);
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());

  const dayMap = new Map<string, { ms: number; count: number }>();
  let totalMs = 0;
  let completedStones = 0;

  for (const entry of unique) {
    totalMs += Math.max(0, entry.durationMs);
    completedStones += Math.max(0, entry.completedSteps);
    const key = getLocalDateKey(entry.completedAtMs);
    const cur = dayMap.get(key) ?? { ms: 0, count: 0 };
    cur.ms += Math.max(0, entry.durationMs);
    cur.count += 1;
    dayMap.set(key, cur);
  }

  const days: JournalDayActivity[] = [];
  let weekMs = 0;
  const weekdayFmt = (() => {
    try {
      return new Intl.DateTimeFormat('en-US', { weekday: 'short' });
    } catch {
      return null;
    }
  })();
  const fullDateFmt = (() => {
    try {
      return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
    } catch {
      return null;
    }
  })();

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() - offset);
    const dateKey = getLocalDateKey(d.getTime());
    const bucket = dayMap.get(dateKey);
    const ms = bucket?.ms ?? 0;
    const minutes = Math.round(ms / 60_000);
    weekMs += ms;
    days.push({
      dateKey,
      shortLabel: offset === 0 ? 'Today' : weekdayFmt ? weekdayFmt.format(d).slice(0, 3) : pad2(d.getDate()),
      fullLabel: fullDateFmt ? fullDateFmt.format(d) : dateKey,
      minutes,
      sessionCount: bucket?.count ?? 0,
      intensity: getLeafIntensity(minutes),
    });
  }

  const todayKey = getLocalDateKey(todayStart.getTime());
  const todayMs = dayMap.get(todayKey)?.ms ?? 0;
  const todayMinutes = Math.round(todayMs / 60_000);
  const weekMinutes = Math.round(weekMs / 60_000);
  const totalMinutes = Math.round(totalMs / 60_000);
  const totalHours = Math.round((totalMs / 3_600_000) * 10) / 10;

  return {
    todayMinutes,
    weekMinutes,
    totalMinutes,
    totalHours,
    completedGardens: unique.length,
    completedStones,
    days,
  };
}

export function sliceJournalPage(entries: JournalEntry[], pageCount: number, pageSize = JOURNAL_PAGE_SIZE): JournalEntry[] {
  const safeCount = Math.max(1, Math.floor(pageCount));
  return entries.slice(0, safeCount * pageSize);
}

export function formatJournalDate(timestampMs: number): string {
  const d = new Date(timestampMs);
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(d);
  } catch {
    return getLocalDateKey(timestampMs);
  }
}

export function formatJournalTime(timestampMs: number): string {
  const d = new Date(timestampMs);
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  } catch {
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
}

export function formatEntryDuration(durationMinutes: number): string {
  return formatDurationLabel(durationMinutes);
}

export function formatWeatherLabel(weather: WeatherMode): string {
  switch (weather) {
    case 'rain':
      return 'Gentle rain';
    case 'snow':
      return 'Soft snow';
    default:
      return 'Clear light';
  }
}

export function readRetainIntentionsPref(skipPersistence = false): boolean {
  if (skipPersistence || typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(JOURNAL_RETENTION_PREF_KEY);
    if (raw === '0') return false;
    if (raw === '1') return true;
  } catch {
    // ignore storage restrictions
  }
  return true;
}

export function writeRetainIntentionsPref(retain: boolean, skipPersistence = false): void {
  if (skipPersistence || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(JOURNAL_RETENTION_PREF_KEY, retain ? '1' : '0');
  } catch {
    // ignore quota or privacy mode errors
  }
}
