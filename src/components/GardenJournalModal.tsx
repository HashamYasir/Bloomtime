import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Camera,
  ChevronDown,
  Eye,
  Leaf,
  Trash2,
  X,
} from 'lucide-react';
import {
  JOURNAL_PAGE_SIZE,
  computeJournalInsights,
  formatEntryDuration,
  formatJournalDate,
  formatJournalTime,
  formatWeatherLabel,
  sliceJournalPage,
  type JournalEntry,
  type JournalStorageStatus,
} from '../utils/journalTypes';
import { formatSeasonLabel } from '../scene/seasons';

interface GardenJournalModalProps {
  open: boolean;
  entries: JournalEntry[];
  loading: boolean;
  storageStatus: JournalStorageStatus;
  corruptedCount: number;
  retainIntentions: boolean;
  canInspectIn3D: boolean;
  selectedEntry: JournalEntry | null;
  onSelectEntry: (entry: JournalEntry | null) => void;
  onInspectIn3D: (entry: JournalEntry) => void;
  onExportEntryPostcard: (entry: JournalEntry) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  onToggleRetainIntentions: () => void;
  onClose: () => void;
}

function SevenDayLeafRow({
  days,
}: {
  days: ReturnType<typeof computeJournalInsights>['days'];
}) {
  return (
    <div
      className="mt-3 flex items-end justify-between gap-1 rounded-xl bg-black/[0.035] px-2.5 py-2.5 sm:px-3.5"
      role="list"
      aria-label="Focus activity over the last 7 days"
      data-testid="journal-leaf-chart"
    >
      {days.map((day) => {
        const sizeClass =
          day.intensity === 3
            ? 'h-6 w-6 sm:h-[26px] sm:w-[26px]'
            : day.intensity === 2
              ? 'h-5 w-5 sm:h-[22px] sm:w-[22px]'
              : day.intensity === 1
                ? 'h-4 w-4 sm:h-[18px] sm:w-[18px]'
                : 'h-3.5 w-3.5 sm:h-4 sm:w-4';
        const colorClass =
          day.intensity === 3
            ? 'text-[#3F6142]'
            : day.intensity === 2
              ? 'text-[#5C805E]'
              : day.intensity === 1
                ? 'text-[#89A589]'
                : 'text-[#B5BDB5]';
        return (
          <div
            key={day.dateKey}
            role="listitem"
            aria-label={`${day.fullLabel}: ${day.minutes} ${day.minutes === 1 ? 'minute' : 'minutes'} focused across ${day.sessionCount} ${day.sessionCount === 1 ? 'garden' : 'gardens'}`}
            className="flex min-w-0 flex-1 flex-col items-center gap-1"
          >
            <div className="flex h-7 items-center justify-center">
              <Leaf
                className={`${sizeClass} ${colorClass} transition-transform duration-200 ease-out`}
                strokeWidth={day.intensity === 0 ? 1.45 : 1.75}
                fill={day.intensity > 0 ? 'currentColor' : 'none'}
                fillOpacity={day.intensity === 3 ? 0.36 : day.intensity === 2 ? 0.24 : 0.14}
                aria-hidden="true"
              />
            </div>
            <span className="tabular-nums text-[10px] font-medium leading-none text-[var(--surface-ink)]">
              {day.minutes}m
            </span>
            <span className="text-[9.5px] leading-none text-[var(--surface-ink-muted)]">
              {day.shortLabel}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function StorageNotice({
  storageStatus,
  corruptedCount,
}: {
  storageStatus: JournalStorageStatus;
  corruptedCount: number;
}) {
  if (storageStatus === 'unavailable') {
    return (
      <p
        role="status"
        className="rounded-xl border border-[#8C6D3F]/25 bg-[#FBF6EB]/85 px-3 py-2 text-[11px] leading-relaxed text-[#5E4826]"
      >
        This browser isn&apos;t allowing local journal storage right now. Your focus timer still works normally.
      </p>
    );
  }
  if (storageStatus === 'quota-exceeded') {
    return (
      <p
        role="status"
        className="rounded-xl border border-[#8C6D3F]/25 bg-[#FBF6EB]/85 px-3 py-2 text-[11px] leading-relaxed text-[#5E4826]"
      >
        Local storage is nearly full, so recent entries may save without a preview image.
      </p>
    );
  }
  if (storageStatus === 'corrupted' && corruptedCount > 0) {
    return (
      <p
        role="status"
        className="rounded-xl border border-[#8C6D3F]/25 bg-[#FBF6EB]/85 px-3 py-2 text-[11px] leading-relaxed text-[#5E4826]"
      >
        {corruptedCount === 1
          ? '1 unreadable journal entry was safely skipped.'
          : `${corruptedCount} unreadable journal entries were safely skipped.`}
      </p>
    );
  }
  return null;
}

export function GardenJournalModal({
  open,
  entries,
  loading,
  storageStatus,
  corruptedCount,
  retainIntentions,
  canInspectIn3D,
  selectedEntry,
  onSelectEntry,
  onInspectIn3D,
  onExportEntryPostcard,
  onDeleteEntry,
  onClearAll,
  onToggleRetainIntentions,
  onClose,
}: GardenJournalModalProps) {
  const [pageCount, setPageCount] = useState(1);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      setConfirmClearOpen(false);
      setConfirmDeleteId(null);
      return;
    }
    setPageCount(1);
    window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus({ preventScroll: true });
    });
  }, [open]);

  useEffect(() => {
    setConfirmDeleteId(null);
  }, [selectedEntry?.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (confirmClearOpen) {
          setConfirmClearOpen(false);
        } else if (confirmDeleteId) {
          setConfirmDeleteId(null);
        } else if (selectedEntry) {
          onSelectEntry(null);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, confirmClearOpen, confirmDeleteId, selectedEntry, onSelectEntry, onClose]);

  const insights = useMemo(() => computeJournalInsights(entries), [entries]);
  const visibleEntries = useMemo(() => sliceJournalPage(entries, pageCount, JOURNAL_PAGE_SIZE), [entries, pageCount]);
  const remainingCount = Math.max(0, entries.length - visibleEntries.length);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="journal-modal-title"
      data-testid="garden-journal-modal"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-black/[0.26] backdrop-blur-[4px]"
      />

      <div className="panel-reveal relative z-10 flex max-h-[calc(100dvh-1.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full max-w-[680px] flex-col overflow-hidden rounded-[22px] border border-[#FAF9F3]/75 bg-[#F4F1E7]/[0.94] text-[#2C3A2E] shadow-xl backdrop-blur-md sm:max-h-[min(760px,calc(100dvh-2.5rem))]">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-black/[0.08] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-start gap-2.5">
            {selectedEntry ? (
              <button
                type="button"
                onClick={() => onSelectEntry(null)}
                data-testid="journal-back-btn"
                aria-label="Back to gallery"
                className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--surface-ink-muted)] transition-colors hover:bg-black/[0.06] hover:text-[var(--surface-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142]"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.85} />
              </button>
            ) : (
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#466849]/12 text-[#3F6142]">
                <BookOpen className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <h2
                id="journal-modal-title"
                className="font-display text-[1.22rem] leading-tight tracking-[-0.015em] text-[var(--surface-ink)] sm:text-[1.35rem]"
              >
                {selectedEntry ? formatJournalDate(selectedEntry.completedAtMs) : 'Garden Journal'}
              </h2>
              <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--surface-ink-muted)]">
                {selectedEntry
                  ? `${formatEntryDuration(selectedEntry.durationMinutes)} focused · ${formatJournalTime(selectedEntry.completedAtMs)}`
                  : entries.length > 0
                    ? 'Your attention has grown something beautiful.'
                    : 'Every garden begins with a little time.'}
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close Garden Journal"
            data-testid="journal-close-btn"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--surface-ink-muted)] transition-colors hover:bg-black/[0.06] hover:text-[var(--surface-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142]"
          >
            <X className="h-4 w-4" strokeWidth={1.85} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {selectedEntry ? (
            <div className="flex flex-col gap-4" data-testid="journal-entry-detail">
              <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-[#ECE8DC]">
                {selectedEntry.thumbnailDataUrl ? (
                  <img
                    src={selectedEntry.thumbnailDataUrl}
                    alt={`Completed sanctuary from ${formatJournalDate(selectedEntry.completedAtMs)}`}
                    className="aspect-[16/9] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-1.5 px-4 text-center text-[var(--surface-ink-muted)]">
                    <Leaf className="h-6 w-6 opacity-55" strokeWidth={1.6} aria-hidden="true" />
                    <p className="text-[12px] font-medium text-[var(--surface-ink)]">
                      Saved without preview image
                    </p>
                    <p className="max-w-[260px] text-[11px] leading-snug">
                      {canInspectIn3D
                        ? 'You can revisit this exact sanctuary using View in 3D below.'
                        : 'Your focus duration and details are safely recorded.'}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2 rounded-2xl bg-black/[0.035] p-3.5 text-[12.5px]">
                {selectedEntry.intention && (
                  <p className="font-medium leading-snug text-[var(--surface-ink)]">
                    {selectedEntry.intention}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[var(--surface-ink-muted)]">
                  <span>{formatEntryDuration(selectedEntry.durationMinutes)} focused</span>
                  {selectedEntry.totalSteps > 0 && (
                    <span>
                      {selectedEntry.completedSteps} / {selectedEntry.totalSteps} stepping stones
                    </span>
                  )}
                  <span>{formatSeasonLabel(selectedEntry.season)}</span>
                  <span>{formatWeatherLabel(selectedEntry.weather)}</span>
                  <span>Seed #{selectedEntry.gardenSeed}</span>
                </div>
                {!canInspectIn3D && (
                  <p className="pt-0.5 text-[10.5px] leading-snug text-[var(--surface-ink-muted)]">
                    A live session is currently active, so the main sanctuary stays uninterrupted.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canInspectIn3D && (
                  <button
                    type="button"
                    onClick={() => onInspectIn3D(selectedEntry)}
                    data-testid="journal-view-3d-btn"
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#466849] px-3.5 text-[12.5px] font-medium text-[#FAF9F3] transition-[background-color,transform] duration-150 ease-out hover:bg-[#3B593E] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142]"
                  >
                    <Eye className="h-4 w-4" strokeWidth={1.8} />
                    <span>View in 3D</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!selectedEntry.thumbnailDataUrl}
                  onClick={() => onExportEntryPostcard(selectedEntry)}
                  data-testid="journal-export-postcard-btn"
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-black/[0.12] bg-[#FAF9F3]/90 px-3.5 text-[12.5px] font-medium text-[var(--surface-ink)] transition-[background-color,transform] duration-150 ease-out hover:bg-white active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Camera className="h-4 w-4" strokeWidth={1.8} />
                  <span>Export postcard</span>
                </button>
              </div>

              {confirmDeleteId === selectedEntry.id ? (
                <div
                  className="flex flex-col gap-2.5 rounded-xl border border-[#8C4A3E]/25 bg-[#FBF4F2]/90 p-3 text-[11.5px] text-[#5E3028]"
                  data-testid="journal-delete-confirm"
                >
                  <p className="leading-snug">
                    Remove this garden from your journal? Your active session and settings won&apos;t be affected.
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[34px] rounded-lg px-3 font-medium text-[var(--surface-ink)] hover:bg-black/[0.06]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid="journal-delete-confirm-btn"
                      onClick={() => {
                        onDeleteEntry(selectedEntry.id);
                        setConfirmDeleteId(null);
                      }}
                      className="min-h-[34px] rounded-lg bg-[#8C4A3E] px-3 font-medium text-[#FAF9F3] hover:bg-[#773D33]"
                    >
                      Remove entry
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <button
                    type="button"
                    data-testid="journal-delete-btn"
                    onClick={() => setConfirmDeleteId(selectedEntry.id)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-medium text-[var(--surface-ink-muted)] transition-colors hover:bg-[#8C4A3E]/10 hover:text-[#6D352B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                    <span>Delete entry</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <StorageNotice storageStatus={storageStatus} corruptedCount={corruptedCount} />

              {loading ? (
                <div className="py-12 text-center text-[12.5px] text-[var(--surface-ink-muted)]">
                  Opening your journal…
                </div>
              ) : entries.length === 0 ? (
                <div
                  className="flex flex-col items-center justify-center rounded-2xl border border-black/[0.07] bg-black/[0.025] px-5 py-12 text-center"
                  data-testid="journal-empty-state"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#466849]/12 text-[#3F6142]">
                    <Leaf className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <p className="mt-3 font-display text-[1.1rem] text-[var(--surface-ink)]">
                    Your first garden is waiting to bloom.
                  </p>
                  <p className="mt-1 max-w-[280px] text-[12px] leading-relaxed text-[var(--surface-ink-muted)]">
                    Complete a focus session to begin your journal.
                  </p>
                </div>
              ) : (
                <>
                  {/* Gentle Insights Summary */}
                  <section
                    aria-label="Gentle focus summary"
                    className="rounded-2xl border border-black/[0.07] bg-[#FAF9F3]/72 p-3.5 sm:p-4"
                    data-testid="journal-insights"
                  >
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-5 sm:gap-2">
                      <div>
                        <p className="tabular-nums text-[1rem] font-semibold leading-tight text-[var(--surface-ink)]">
                          {insights.todayMinutes} min
                        </p>
                        <p className="text-[10.5px] text-[var(--surface-ink-muted)]">Today</p>
                      </div>
                      <div>
                        <p className="tabular-nums text-[1rem] font-semibold leading-tight text-[var(--surface-ink)]">
                          {insights.weekMinutes} min
                        </p>
                        <p className="text-[10.5px] text-[var(--surface-ink-muted)]">This week</p>
                      </div>
                      <div>
                        <p className="tabular-nums text-[1rem] font-semibold leading-tight text-[var(--surface-ink)]">
                          {insights.totalHours} hr
                        </p>
                        <p className="text-[10.5px] text-[var(--surface-ink-muted)]">Total focus</p>
                      </div>
                      <div>
                        <p className="tabular-nums text-[1rem] font-semibold leading-tight text-[var(--surface-ink)]">
                          {insights.completedGardens}
                        </p>
                        <p className="text-[10.5px] text-[var(--surface-ink-muted)]">
                          {insights.completedGardens === 1 ? 'Garden' : 'Gardens'}
                        </p>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <p className="tabular-nums text-[1rem] font-semibold leading-tight text-[var(--surface-ink)]">
                          {insights.completedStones}
                        </p>
                        <p className="text-[10.5px] text-[var(--surface-ink-muted)]">
                          {insights.completedStones === 1 ? 'Stone tended' : 'Stones tended'}
                        </p>
                      </div>
                    </div>

                    <SevenDayLeafRow days={insights.days} />
                  </section>

                  {/* Postcard-style Gallery */}
                  <section aria-label="Completed gardens">
                    <div
                      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                      data-testid="journal-gallery"
                    >
                      {visibleEntries.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => onSelectEntry(entry)}
                          data-testid={`journal-card-${entry.id}`}
                          className="group flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-[#FAF9F3]/88 text-left transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-[1px] hover:border-[#3F6142]/35 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142]"
                        >
                          <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#ECE8DC]">
                            {entry.thumbnailDataUrl ? (
                              <img
                                src={entry.thumbnailDataUrl}
                                alt=""
                                loading="lazy"
                                className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-[var(--surface-ink-muted)]/60">
                                <Leaf className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col gap-0.5 px-3 py-2.5">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--surface-ink-muted)]">
                              <span>{formatJournalDate(entry.completedAtMs)}</span>
                              <span className="tabular-nums font-medium text-[var(--surface-ink)]">
                                {formatEntryDuration(entry.durationMinutes)}
                              </span>
                            </div>
                            {entry.intention && (
                              <p className="truncate text-[12px] font-medium text-[var(--surface-ink)]">
                                {entry.intention}
                              </p>
                            )}
                            {entry.totalSteps > 0 && (
                              <p className="text-[10.5px] text-[var(--surface-ink-muted)]">
                                {entry.completedSteps} / {entry.totalSteps} stones tended
                              </p>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>

                    {remainingCount > 0 && (
                      <div className="mt-3 flex justify-center">
                        <button
                          type="button"
                          onClick={() => setPageCount((c) => c + 1)}
                          data-testid="journal-load-more-btn"
                          className="min-h-[38px] rounded-xl border border-black/[0.1] bg-[#FAF9F3]/85 px-4 text-[12px] font-medium text-[var(--surface-ink)] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142]"
                        >
                          Show more gardens ({remainingCount} remaining)
                        </button>
                      </div>
                    )}
                  </section>
                </>
              )}

              {/* Subtle Privacy & Data Management Accordion */}
              <div className="border-t border-black/[0.08] pt-2.5">
                <button
                  type="button"
                  aria-expanded={prefsOpen}
                  data-testid="journal-prefs-toggle"
                  onClick={() => setPrefsOpen((v) => !v)}
                  className="flex min-h-[36px] w-full items-center justify-between rounded-xl px-2 text-left text-[11px] font-medium text-[var(--surface-ink-muted)] transition-colors hover:bg-black/[0.04] hover:text-[var(--surface-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142]"
                >
                  <span>Stored locally in this browser · Privacy &amp; data</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${prefsOpen ? 'rotate-180' : ''}`}
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </button>

                {prefsOpen && (
                  <div className="mt-2 flex flex-col gap-2.5 rounded-xl bg-black/[0.035] p-3 text-[11.5px]">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={retainIntentions}
                      data-testid="journal-retain-intentions-toggle"
                      onClick={onToggleRetainIntentions}
                      className="flex min-h-[40px] w-full items-center justify-between gap-3 text-left"
                    >
                      <span className="leading-snug text-[var(--surface-ink)]">
                        Save intention text for future sessions
                      </span>
                      <span
                        aria-hidden="true"
                        className={`relative inline-flex h-[18px] w-8 shrink-0 rounded-full transition-colors duration-150 ${
                          retainIntentions ? 'bg-[#466849]' : 'bg-[#AEB2AA]'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-[#FAF9F3] shadow-xs transition-transform duration-150 ${
                            retainIntentions ? 'translate-x-[15px]' : 'translate-x-0.5'
                          }`}
                        />
                      </span>
                    </button>

                    <p className="text-[10.5px] leading-relaxed text-[var(--surface-ink-muted)]">
                      Completed gardens and compressed thumbnails are stored only on this browser using IndexedDB. Nothing is sent to external servers.
                    </p>

                    {entries.length > 0 && (
                      confirmClearOpen ? (
                        <div
                          className="flex flex-col gap-2 rounded-xl border border-[#8C4A3E]/25 bg-[#FBF4F2]/90 p-2.5 text-[11px] text-[#5E3028]"
                          data-testid="journal-clear-confirm"
                        >
                          <p className="leading-snug">
                            Delete all {entries.length} saved garden {entries.length === 1 ? 'entry' : 'entries'} from this browser? Your active session, settings, and future garden progress will not be affected.
                          </p>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmClearOpen(false)}
                              className="min-h-[32px] rounded-lg px-2.5 font-medium text-[var(--surface-ink)] hover:bg-black/[0.06]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              data-testid="journal-clear-confirm-btn"
                              onClick={() => {
                                onClearAll();
                                setConfirmClearOpen(false);
                              }}
                              className="min-h-[32px] rounded-lg bg-[#8C4A3E] px-2.5 font-medium text-[#FAF9F3] hover:bg-[#773D33]"
                            >
                              Clear history
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            data-testid="journal-clear-btn"
                            onClick={() => setConfirmClearOpen(true)}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium text-[var(--surface-ink-muted)] hover:bg-[#8C4A3E]/10 hover:text-[#6D352B]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                            <span>Clear journal history</span>
                          </button>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
