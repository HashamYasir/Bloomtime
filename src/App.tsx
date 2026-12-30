import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SvgGardenFallback } from './components/SvgGardenFallback';
import { TopBar } from './components/TopBar';
import { ControlDock } from './components/ControlDock';
import { CompletionPanel } from './components/CompletionPanel';
import { RecoveryPrompt } from './components/RecoveryPrompt';
import { GardenPreview } from './components/GardenPreview';
import { PlayfulReminder } from './components/PlayfulReminder';
import { OnboardingHint } from './components/OnboardingHint';
import { PostcardModal } from './components/PostcardModal';
import { GardenJournalModal } from './components/GardenJournalModal';
import { useFocusReminders } from './hooks/useFocusReminders';

const LazyGardenCanvas = lazy(() =>
  import('./scene/GardenCanvas').then((m) => ({ default: m.GardenCanvas })),
);
import { registerFocusCompletionListener, useBloomStore, type CompletedFocusEvent } from './store/useBloomStore';
import { bloomAudio } from './utils/ambientAudio';
import {
  SAVE_INTERVAL_MS,
  computeRemainingMs,
  countCompletedSteps,
  getFocusStepFlags,
  formatCountdown,
} from './utils/timerMath';
import { DEV_PREVIEW_CONFIG } from './utils/previewConfig';
import { type QualityTier, isSoftwareGl, resolveQualityTier } from './utils/detectSoftwareGl';
import { computeSeasonalMood } from './scene/mood';
import type { WeatherMode } from './utils/timerMath';
import {
  createDefaultOnboardingState,
  getActiveOnboardingHint,
  hasAnyOnboardingHistory,
  readOnboardingState,
  writeOnboardingState,
  type OnboardingState,
} from './utils/onboardingState';
import type { PostcardExportResult, PostcardOptions } from './utils/postcardExport';
import {
  buildJournalEntryFromSession,
  dedupeAndSortJournalEntries,
  formatEntryDuration,
  formatJournalDate,
  readRetainIntentionsPref,
  writeRetainIntentionsPref,
  type JournalEntry,
  type JournalStorageStatus,
} from './utils/journalTypes';
import {
  attachJournalThumbnail,
  clearJournalEntries,
  deleteJournalEntry,
  loadJournalEntries,
  saveJournalEntry,
} from './utils/journalDb';
import { exportJournalEntryPostcard, type ThumbnailResult } from './utils/journalThumbnail';

function DelayedSanctuaryFallback({
  progress,
  weather,
}: {
  progress: number;
  weather: WeatherMode;
}) {
  const [showMessage, setShowMessage] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setShowMessage(true), 450);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="relative h-full w-full">
      <SvgGardenFallback progress={progress} weather={weather} />
      {showMessage && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-16 flex justify-center px-4"
        >
          <p className="text-[12px] tracking-[0.04em] text-[#FAF9F3]/92 [text-shadow:0_1px_8px_rgba(12,20,14,0.72)]">
            Preparing your sanctuary…
          </p>
        </div>
      )}
    </div>
  );
}

const DEFAULT_TITLE = 'Bloomtime — 3D Japanese Garden Focus Timer';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const r = Math.round(((n >> 16) & 255) * 0.22 + 248 * 0.78);
  const g = Math.round(((n >> 8) & 255) * 0.22 + 246 * 0.78);
  const b = Math.round((n & 255) * 0.22 + 240 * 0.78);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function App() {
  const mode = useBloomStore((s) => s.mode);
  const status = useBloomStore((s) => s.status);
  const durationMinutes = useBloomStore((s) => s.durationMinutes);
  const durationMs = useBloomStore((s) => s.durationMs);
  const elapsedMs = useBloomStore((s) => s.elapsedMs);
  const gardenProgress = useBloomStore((s) => s.gardenProgress);
  const gardenSeed = useBloomStore((s) => s.gardenSeed);
  const completedCount = useBloomStore((s) => s.completedCount);
  const weather = useBloomStore((s) => s.weather);
  const season = useBloomStore((s) => s.season);
  const breakDurationMinutes = useBloomStore((s) => s.breakDurationMinutes);
  const notificationsEnabled = useBloomStore((s) => s.notificationsEnabled);
  const remindersEnabled = useBloomStore((s) => s.remindersEnabled);
  const reminderFrequency = useBloomStore((s) => s.reminderFrequency);
  const muted = useBloomStore((s) => s.muted);
  const audioLayerVolumes = useBloomStore((s) => s.audioLayerVolumes);
  const reducedMotion = useBloomStore((s) => s.reducedMotion);
  const qualityMode = useBloomStore((s) => s.qualityMode);
  const controlsHidden = useBloomStore((s) => s.controlsHidden);
  const settingsOpen = useBloomStore((s) => s.settingsOpen);
  const focusPathExpanded = useBloomStore((s) => s.focusPathExpanded);
  const focusPath = useBloomStore((s) => s.focusPath);
  const isFullscreen = useBloomStore((s) => s.isFullscreen);
  const pendingRecovery = useBloomStore((s) => s.pendingRecovery);
  const customOpen = useBloomStore((s) => s.customOpen);

  const setDuration = useBloomStore((s) => s.setDuration);
  const setSeason = useBloomStore((s) => s.setSeason);
  const setBreakDuration = useBloomStore((s) => s.setBreakDuration);
  const setNotificationsEnabled = useBloomStore((s) => s.setNotificationsEnabled);
  const setCustomOpen = useBloomStore((s) => s.setCustomOpen);
  const setSettingsOpen = useBloomStore((s) => s.setSettingsOpen);
  const setFocusPathExpanded = useBloomStore((s) => s.setFocusPathExpanded);
  const setQualityMode = useBloomStore((s) => s.setQualityMode);
  const setFocusTask = useBloomStore((s) => s.setFocusTask);
  const addFocusStep = useBloomStore((s) => s.addFocusStep);
  const toggleFocusStep = useBloomStore((s) => s.toggleFocusStep);
  const removeFocusStep = useBloomStore((s) => s.removeFocusStep);
  const clearFocusPath = useBloomStore((s) => s.clearFocusPath);
  const start = useBloomStore((s) => s.start);
  const pause = useBloomStore((s) => s.pause);
  const resume = useBloomStore((s) => s.resume);
  const reset = useBloomStore((s) => s.reset);
  const startBreak = useBloomStore((s) => s.startBreak);
  const growAnotherGarden = useBloomStore((s) => s.growAnotherGarden);
  const continueRecoveredSession = useBloomStore((s) => s.continueRecoveredSession);
  const dismissRecoveredSession = useBloomStore((s) => s.dismissRecoveredSession);
  const toggleMute = useBloomStore((s) => s.toggleMute);
  const setAudioLayerVolume = useBloomStore((s) => s.setAudioLayerVolume);
  const resetAudioLayerVolumes = useBloomStore((s) => s.resetAudioLayerVolumes);
  const toggleReducedMotion = useBloomStore((s) => s.toggleReducedMotion);
  const toggleReminders = useBloomStore((s) => s.toggleReminders);
  const setReminderFrequency = useBloomStore((s) => s.setReminderFrequency);
  const toggleControlsHidden = useBloomStore((s) => s.toggleControlsHidden);
  const setFullscreen = useBloomStore((s) => s.setFullscreen);
  const tick = useBloomStore((s) => s.tick);
  const persistSnapshot = useBloomStore((s) => s.persistSnapshot);

  const completedSteps = countCompletedSteps(focusPath);
  const [step1Done, step2Done, step3Done] = getFocusStepFlags(focusPath);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  useEffect(() => {
    const onResize = () => {
      setViewportWidth(window.innerWidth);
      if (useBloomStore.getState().status === 'running') {
        tick();
      }
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [tick]);
  const resolvedQuality = useMemo(
    () => resolveQualityTier(qualityMode, isSoftwareGl(), viewportWidth),
    [qualityMode, viewportWidth],
  );
  const [activeCanvasQuality, setActiveCanvasQuality] = useState<QualityTier | null>(null);
  const effectiveQuality = activeCanvasQuality ?? resolvedQuality;
  const activeReminder = useFocusReminders({
    remindersEnabled,
    reminderFrequency,
    mode,
    status,
    durationMinutes,
    durationMs,
    elapsedMs,
    gardenSeed,
    settingsOpen,
    customOpen,
    controlsHidden,
  });
  const prevStatusRef = useRef(status);
  const prevModeRef = useRef(mode);
  const prevCompletedStepsRef = useRef(focusPath.steps.map((s) => `${s.id}:${s.done}`).join('|'));
  const [announcement, setAnnouncement] = useState('');
  const [finaleActive, setFinaleActive] = useState(false);
  const [idleFaded, setIdleFaded] = useState(false);
  const [postcardBusy, setPostcardBusy] = useState(false);
  const [postcardModalOpen, setPostcardModalOpen] = useState(false);
  const [capturingPostcard, setCapturingPostcard] = useState(false);
  const [exportToast, setExportToast] = useState<{ message: string; ok: boolean } | null>(null);
  const exportToastTimerRef = useRef<number | null>(null);
  const exportPostcardRef = useRef<((options: PostcardOptions) => Promise<PostcardExportResult>) | null>(null);
  const captureThumbnailRef = useRef<(() => ThumbnailResult | null) | null>(null);
  const [onboarding, setOnboarding] = useState<OnboardingState>(() =>
    readOnboardingState(Boolean(DEV_PREVIEW_CONFIG)),
  );
  const [journalOpen, setJournalOpen] = useState(false);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [journalLoading, setJournalLoading] = useState(true);
  const [journalStorageStatus, setJournalStorageStatus] = useState<JournalStorageStatus>('ok');
  const [journalCorruptedCount, setJournalCorruptedCount] = useState(0);
  const [selectedJournalEntry, setSelectedJournalEntry] = useState<JournalEntry | null>(null);
  const [inspectingJournalEntry, setInspectingJournalEntry] = useState<JournalEntry | null>(null);
  const [postcardSourceEntry, setPostcardSourceEntry] = useState<JournalEntry | null>(null);
  const [retainIntentions, setRetainIntentions] = useState<boolean>(() =>
    readRetainIntentionsPref(Boolean(DEV_PREVIEW_CONFIG)),
  );
  const retainIntentionsRef = useRef(retainIntentions);
  useEffect(() => {
    retainIntentionsRef.current = retainIntentions;
  }, [retainIntentions]);

  // Single polite live-region announcer for meaningful state transitions only (never every second)
  useEffect(() => {
    const prevStatus = prevStatusRef.current;
    const prevMode = prevModeRef.current;
    prevModeRef.current = mode;

    if (prevStatus === status && prevMode === mode) return;
    if (prevStatus === 'idle' && status === 'running') {
      setAnnouncement(
        mode === 'break'
          ? `${durationMinutes} minute break started.`
          : `${durationMinutes} minute focus session started.`,
      );
    } else if (prevStatus === 'completed' && status === 'running' && mode === 'break') {
      setAnnouncement(`${durationMinutes} minute break started.`);
    } else if (prevStatus === 'running' && status === 'paused') {
      setAnnouncement(mode === 'break' ? 'Break paused.' : 'Focus session paused.');
    } else if (prevStatus === 'paused' && status === 'running') {
      setAnnouncement(mode === 'break' ? 'Break resumed.' : 'Focus session resumed.');
    } else if (prevStatus === 'running' && status === 'completed') {
      setAnnouncement(
        mode === 'break'
          ? 'Break completed. Ready when you are.'
          : 'Focus session completed. Your sanctuary is in full bloom.',
      );
    }
  }, [status, mode, durationMinutes]);

  useEffect(() => {
    const signature = focusPath.steps.map((s) => `${s.id}:${s.done}`).join('|');
    if (signature === prevCompletedStepsRef.current) return;
    const prevParts = new Set(prevCompletedStepsRef.current.split('|').filter(Boolean));
    prevCompletedStepsRef.current = signature;
    const newlyDone = focusPath.steps.find((s) => s.done && !prevParts.has(`${s.id}:true`));
    if (newlyDone) {
      setAnnouncement(`Milestone completed: ${newlyDone.text}`);
    }
  }, [focusPath.steps]);

  // Trigger a calm 10s celebration finale when a focus session transitions live from running -> completed
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (prev === 'running' && status === 'completed') {
      if (
        !DEV_PREVIEW_CONFIG &&
        notificationsEnabled &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification('Bloomtime', {
            body:
              mode === 'break'
                ? 'Your break has ended. Ready when you are.'
                : 'Your sanctuary is in full bloom.',
            tag: 'bloomtime-session-complete',
          });
        } catch {
          // Ignore environments that block Notification constructor
        }
      }

      if (mode === 'focus') {
        setFinaleActive(true);
        const delayMs = reducedMotion ? 1200 : 5200;
        const id = window.setTimeout(() => setFinaleActive(false), delayMs);
        return () => window.clearTimeout(id);
      }
    }
    if (status !== 'completed') {
      setFinaleActive(false);
    }
    return undefined;
  }, [status, mode, reducedMotion, notificationsEnabled]);

  // Allow tapping/clicking anywhere or pressing a key to reveal the completion panel sooner
  useEffect(() => {
    if (!finaleActive) return;
    const revealNow = (e: Event) => {
      if (e instanceof KeyboardEvent && (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey)) {
        return;
      }
      setFinaleActive(false);
    };
    const armId = window.setTimeout(() => {
      window.addEventListener('pointerdown', revealNow, { passive: true, once: true });
      window.addEventListener('keydown', revealNow, { passive: true, once: true });
    }, 250);
    return () => {
      window.clearTimeout(armId);
      window.removeEventListener('pointerdown', revealNow);
      window.removeEventListener('keydown', revealNow);
    };
  }, [finaleActive]);

  const updateOnboarding = useCallback((updater: (prev: OnboardingState) => OnboardingState) => {
    setOnboarding((prev) => {
      const next = updater(prev);
      if (
        next.dismissed === prev.dismissed &&
        next.seenIdle === prev.seenIdle &&
        next.seenFocusPath === prev.seenFocusPath &&
        next.seenActiveHint === prev.seenActiveHint
      ) {
        return prev;
      }
      writeOnboardingState(next, Boolean(DEV_PREVIEW_CONFIG));
      return next;
    });
  }, []);

  const handleDismissOnboarding = useCallback(() => {
    updateOnboarding((prev) => ({ ...prev, dismissed: true }));
  }, [updateOnboarding]);

  const handleReplayGuidance = useCallback(() => {
    const fresh = createDefaultOnboardingState();
    setOnboarding(fresh);
    writeOnboardingState(fresh, Boolean(DEV_PREVIEW_CONFIG));
    setSettingsOpen(false);
  }, [setSettingsOpen]);

  // Mark guidance steps completed automatically as users naturally progress
  useEffect(() => {
    if (status === 'running' && mode === 'focus' && !onboarding.seenIdle) {
      updateOnboarding((prev) => ({ ...prev, seenIdle: true }));
    }
    if (completedSteps > 0 && !onboarding.seenFocusPath) {
      updateOnboarding((prev) => ({ ...prev, seenFocusPath: true }));
    }
    if (status === 'completed' && mode === 'focus' && !onboarding.dismissed) {
      updateOnboarding((prev) => ({
        ...prev,
        dismissed: true,
        seenIdle: true,
        seenFocusPath: true,
        seenActiveHint: true,
      }));
    }
  }, [status, mode, completedSteps, onboarding.seenIdle, onboarding.seenFocusPath, onboarding.dismissed, updateOnboarding]);

  useEffect(() => {
    return () => {
      if (exportToastTimerRef.current !== null) {
        window.clearTimeout(exportToastTimerRef.current);
      }
    };
  }, []);

  // Load local Garden Journal entries asynchronously without blocking homepage render
  useEffect(() => {
    if (DEV_PREVIEW_CONFIG) {
      setJournalLoading(false);
      return;
    }
    let alive = true;
    loadJournalEntries().then((res) => {
      if (!alive) return;
      setJournalEntries(res.entries);
      setJournalStorageStatus(res.status);
      setJournalCorruptedCount(res.corruptedCount);
      setJournalLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Record every completed focus session (live or offline-recovered) idempotently to IndexedDB
  useEffect(() => {
    if (DEV_PREVIEW_CONFIG) return;
    const handleCompletedFocus = async (evt: CompletedFocusEvent) => {
      const entry = buildJournalEntryFromSession({
        sessionId: evt.sessionId,
        mode: 'focus',
        completedAtMs: evt.completedAtMs,
        durationMinutes: evt.durationMinutes,
        durationMs: evt.durationMs,
        focusTask: evt.focusTask,
        totalSteps: evt.totalSteps,
        completedSteps: evt.completedSteps,
        stepFlags: evt.stepFlags,
        gardenSeed: evt.gardenSeed,
        weather: evt.weather,
        season: evt.season,
        retainIntention: retainIntentionsRef.current,
        thumbnailDataUrl: null,
        thumbnailMime: null,
      });
      if (!entry) return;

      const saveRes = await saveJournalEntry(entry);
      if (saveRes.status !== 'ok') {
        setJournalStorageStatus(saveRes.status);
      }
      if (saveRes.ok && !saveRes.duplicate) {
        setJournalEntries((prev) => dedupeAndSortJournalEntries([entry, ...prev]));
      }

      // Attach a lightweight compressed thumbnail asynchronously for live completions only
      if (evt.source === 'live' && saveRes.ok && !saveRes.duplicate && !saveRes.thumbnailDropped) {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            const thumb = captureThumbnailRef.current?.() ?? null;
            if (!thumb) return;
            attachJournalThumbnail(entry.id, thumb.dataUrl, thumb.mime).then((res) => {
              if (!res.ok) {
                if (res.status !== 'ok') setJournalStorageStatus(res.status);
                return;
              }
              setJournalEntries((prev) =>
                prev.map((item) =>
                  item.id === entry.id
                    ? { ...item, thumbnailDataUrl: thumb.dataUrl, thumbnailMime: thumb.mime }
                    : item,
                ),
              );
            });
          });
        });
      }
    };
    registerFocusCompletionListener(handleCompletedFocus);
    return () => {
      registerFocusCompletionListener(null);
    };
  }, []);

  // Automatically leave read-only 3D journal inspection if a live session becomes active
  useEffect(() => {
    if (inspectingJournalEntry && (status === 'running' || status === 'paused')) {
      setInspectingJournalEntry(null);
    }
  }, [status, inspectingJournalEntry]);

  useEffect(() => {
    document.body.dataset.state = status;
    document.body.dataset.mode = mode;
    document.body.dataset.weather = weather;
    document.body.dataset.progress = String(Math.round(gardenProgress * 100));
    document.body.dataset.stepsDone = String(completedSteps);
    document.body.dataset.qualityMode = qualityMode;
    document.body.dataset.reducedMotion = String(reducedMotion);
    document.body.dataset.season = season;
  }, [status, mode, weather, season, gardenProgress, completedSteps, qualityMode, reducedMotion]);

  // Keep Howler soundscape aligned with the live garden's normalized state (no-op while muted)
  useEffect(() => {
    bloomAudio.syncState({
      progress: gardenProgress,
      mode,
      status,
      weather,
      durationMinutes,
    });
  }, [gardenProgress, mode, status, weather, durationMinutes]);

  // Subtle sky-tinted frosted surface variables that shift calmly from dawn pearl -> dusk peach
  const lastSurfaceHexRef = useRef<string>('');
  useEffect(() => {
    const root = document.documentElement.style;
    if (mode === 'break' && !inspectingJournalEntry) {
      if (lastSurfaceHexRef.current !== 'break') {
        lastSurfaceHexRef.current = 'break';
        root.removeProperty('--surface-bg');
        root.removeProperty('--surface-subtle-bg');
        root.removeProperty('--surface-border');
      }
      return;
    }
    const surfaceProgress = inspectingJournalEntry ? 1 : gardenProgress;
    const m = computeSeasonalMood(surfaceProgress, season);
    if (lastSurfaceHexRef.current === m.skyHorizon) return;
    lastSurfaceHexRef.current = m.skyHorizon;
    root.setProperty('--surface-bg', hexToRgba(m.skyHorizon, 0.84));
    root.setProperty('--surface-subtle-bg', hexToRgba(m.skyHorizon, 0.78));
    root.setProperty('--surface-border', 'rgba(255, 252, 245, 0.62)');
  }, [mode, gardenProgress, season, inspectingJournalEntry]);

  // 3s idle auto-fade while running (never fades while hovering controls, editing, or in overlays)
  const resetIdleTimer = useCallback(() => {
    setIdleFaded(false);
  }, []);

  useEffect(() => {
    if (status !== 'running' || settingsOpen || focusPathExpanded || customOpen) {
      setIdleFaded(false);
      return;
    }
    const interactiveSelector = '[data-control-dock="true"], header, [data-testid="garden-preview"]';
    let hovered = false;
    const isEditing = () => {
      const active = document.activeElement;
      return Boolean(active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA'));
    };
    const isControlFocused = () => {
      const active = document.activeElement as HTMLElement | null;
      return Boolean(active && active !== document.body && active.closest?.(interactiveSelector));
    };
    const tryFade = () => {
      if (hovered || isEditing() || isControlFocused()) {
        setIdleFaded(false);
        return;
      }
      setIdleFaded(true);
    };

    let timer = window.setTimeout(tryFade, 3000);
    const bump = () => {
      setIdleFaded(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(tryFade, 3000);
    };
    const onPointerOver = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.(interactiveSelector)) {
        hovered = true;
        bump();
      }
    };
    const onPointerOut = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const related = e.relatedTarget as HTMLElement | null;
      if (target?.closest?.(interactiveSelector) && !related?.closest?.(interactiveSelector)) {
        hovered = false;
        bump();
      }
    };

    window.addEventListener('pointermove', bump, { passive: true });
    window.addEventListener('pointerdown', bump, { passive: true });
    window.addEventListener('touchstart', bump, { passive: true });
    window.addEventListener('wheel', bump, { passive: true });
    window.addEventListener('keydown', bump, { passive: true });
    window.addEventListener('focusin', bump, { passive: true });
    document.addEventListener('pointerover', onPointerOver, { passive: true });
    document.addEventListener('pointerout', onPointerOut, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', bump);
      window.removeEventListener('pointerdown', bump);
      window.removeEventListener('touchstart', bump);
      window.removeEventListener('wheel', bump);
      window.removeEventListener('keydown', bump);
      window.removeEventListener('focusin', bump);
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointerout', onPointerOut);
    };
  }, [status, settingsOpen, focusPathExpanded, customOpen]);

  // Screen Wake Lock while actively running (silent fallback on unsupported devices)
  useEffect(() => {
    if (status !== 'running' || DEV_PREVIEW_CONFIG) return;
    type WakeLockLike = { release: () => Promise<void> };
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockLike> };
    };
    if (!nav.wakeLock) return;
    let active = true;
    let sentinel: WakeLockLike | null = null;

    const acquire = () => {
      if (!active || document.visibilityState !== 'visible') return;
      nav.wakeLock
        ?.request('screen')
        .then((s) => {
          if (!active) {
            s.release().catch(() => {});
            return;
          }
          sentinel = s;
        })
        .catch(() => {});
    };

    const onVis = () => {
      if (document.visibilityState === 'visible') acquire();
    };

    acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      sentinel?.release().catch(() => {});
      sentinel = null;
    };
  }, [status]);

  // Display remaining time in the browser tab title during active/paused sessions
  const remainingSec = Math.ceil(computeRemainingMs(elapsedMs, durationMs) / 1000);
  useEffect(() => {
    if (status === 'running' || status === 'paused') {
      const label = formatCountdown(remainingSec * 1000);
      const prefix = mode === 'break' ? 'Break' : 'Focus';
      document.title = `${label} · ${prefix} — Bloomtime`;
    } else {
      document.title = DEFAULT_TITLE;
    }
  }, [status, mode, remainingSec]);

  // 1 Hz UI clock tick (wall-clock accurate) + 5 s persistence snapshot while running
  useEffect(() => {
    if (status !== 'running') return;
    tick();
    const tickId = window.setInterval(() => {
      tick();
    }, 1000);
    const saveId = window.setInterval(() => {
      persistSnapshot();
    }, SAVE_INTERVAL_MS);
    return () => {
      window.clearInterval(tickId);
      window.clearInterval(saveId);
    };
  }, [status, tick, persistSnapshot]);

  useEffect(() => {
    const handleResync = () => {
      tick();
      const s = useBloomStore.getState();
      bloomAudio.reconcile({
        progress: s.gardenProgress,
        mode: s.mode,
        status: s.status,
        weather: s.weather,
        durationMinutes: s.durationMinutes,
      });
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleResync();
      } else if (useBloomStore.getState().status === 'running') {
        persistSnapshot();
      }
    };
    const handlePageHide = () => {
      if (useBloomStore.getState().status === 'running') {
        persistSnapshot();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleResync);
    window.addEventListener('pageshow', handleResync);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleResync);
      window.removeEventListener('pageshow', handleResync);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [tick, persistSnapshot]);

  useEffect(() => {
    // Support React Strict Mode mount -> cleanup -> mount cleanly
    bloomAudio.reactivateAfterDispose();
    return () => bloomAudio.dispose();
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setFullscreen(Boolean(document.fullscreenElement));
      if (useBloomStore.getState().status === 'running') {
        tick();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [setFullscreen, tick]);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleToggleNotifications = useCallback(() => {
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      return;
    }
    if (typeof Notification === 'undefined') {
      setNotificationsEnabled(false);
      return;
    }
    if (Notification.permission === 'granted') {
      setNotificationsEnabled(true);
      return;
    }
    if (Notification.permission === 'denied') {
      setNotificationsEnabled(false);
      return;
    }
    Notification.requestPermission()
      .then((perm) => setNotificationsEnabled(perm === 'granted'))
      .catch(() => setNotificationsEnabled(false));
  }, [notificationsEnabled, setNotificationsEnabled]);

  const showExportToast = useCallback((message: string, ok: boolean) => {
    if (exportToastTimerRef.current !== null) {
      window.clearTimeout(exportToastTimerRef.current);
    }
    setExportToast({ message, ok });
    exportToastTimerRef.current = window.setTimeout(() => {
      setExportToast(null);
      exportToastTimerRef.current = null;
    }, 3600);
  }, []);

  const handleOpenPostcardModal = useCallback(() => {
    setSettingsOpen(false);
    setPostcardSourceEntry(null);
    setPostcardModalOpen(true);
  }, [setSettingsOpen]);

  const handleOpenJournal = useCallback(() => {
    setSettingsOpen(false);
    setInspectingJournalEntry(null);
    setSelectedJournalEntry(null);
    setJournalOpen(true);
  }, [setSettingsOpen]);

  const handleCloseJournal = useCallback(() => {
    setJournalOpen(false);
    setSelectedJournalEntry(null);
  }, []);

  const handleInspectJournalIn3D = useCallback((entry: JournalEntry) => {
    setJournalOpen(false);
    setInspectingJournalEntry(entry);
  }, []);

  const handleReturnFrom3DPreview = useCallback(() => {
    const prev = inspectingJournalEntry;
    setInspectingJournalEntry(null);
    setSelectedJournalEntry(prev);
    setJournalOpen(true);
  }, [inspectingJournalEntry]);

  const handleExportJournalPostcard = useCallback((entry: JournalEntry) => {
    setPostcardSourceEntry(entry);
    setPostcardModalOpen(true);
  }, []);

  const handleDeleteJournalEntry = useCallback(async (id: string) => {
    const res = await deleteJournalEntry(id);
    if (!res.ok) {
      setJournalStorageStatus(res.status);
      showExportToast("Couldn't remove that entry right now.", false);
      return;
    }
    setJournalEntries((prev) => prev.filter((item) => item.id !== id));
    setSelectedJournalEntry((prev) => (prev?.id === id ? null : prev));
    setInspectingJournalEntry((prev) => (prev?.id === id ? null : prev));
    showExportToast('Entry removed from your journal.', true);
  }, [showExportToast]);

  const handleClearJournal = useCallback(async () => {
    const res = await clearJournalEntries();
    if (!res.ok) {
      setJournalStorageStatus(res.status);
      showExportToast("Couldn't clear journal history right now.", false);
      return;
    }
    setJournalEntries([]);
    setSelectedJournalEntry(null);
    setInspectingJournalEntry(null);
    setJournalStorageStatus('ok');
    setJournalCorruptedCount(0);
    showExportToast('Journal history cleared.', true);
  }, [showExportToast]);

  const handleToggleRetainIntentions = useCallback(() => {
    setRetainIntentions((prev) => {
      const next = !prev;
      writeRetainIntentionsPref(next, Boolean(DEV_PREVIEW_CONFIG));
      return next;
    });
  }, []);

  const handleExportPostcard = useCallback(
    async (options: PostcardOptions) => {
      if (postcardBusy) return;
      setPostcardBusy(true);
      setPostcardModalOpen(false);
      setSettingsOpen(false);

      if (postcardSourceEntry && !inspectingJournalEntry) {
        try {
          const result = await exportJournalEntryPostcard(postcardSourceEntry, options);
          showExportToast(result.message, result.ok);
        } catch {
          showExportToast("Your postcard couldn't be created. Please try again.", false);
        } finally {
          setPostcardBusy(false);
          setPostcardSourceEntry(null);
        }
        return;
      }

      if (!exportPostcardRef.current) {
        setPostcardBusy(false);
        setPostcardSourceEntry(null);
        showExportToast("Your postcard couldn't be created. Please try again.", false);
        return;
      }

      setCapturingPostcard(true);
      try {
        await new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
        const exportOpts: PostcardOptions = inspectingJournalEntry
          ? { ...options, date: new Date(inspectingJournalEntry.completedAtMs) }
          : options;
        const result = await exportPostcardRef.current(exportOpts);
        showExportToast(result.message, result.ok);
      } catch {
        showExportToast("Your postcard couldn't be created. Please try again.", false);
      } finally {
        setCapturingPostcard(false);
        setPostcardBusy(false);
        setPostcardSourceEntry(null);
      }
    },
    [postcardBusy, postcardSourceEntry, inspectingJournalEntry, setSettingsOpen, showExportToast],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (journalOpen || postcardModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'h' || e.key === 'H') {
        if (status === 'running' || status === 'paused') {
          toggleControlsHidden();
        }
      } else if (e.key === ' ') {
        if (status === 'running') {
          e.preventDefault();
          pause();
        } else if (status === 'paused') {
          e.preventDefault();
          resume();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [journalOpen, postcardModalOpen, status, pause, resume, toggleControlsHidden]);

  const showChrome = (!DEV_PREVIEW_CONFIG || DEV_PREVIEW_CONFIG.showUi) && !capturingPostcard;

  return (
    <main className="relative h-full h-[100dvh] w-full overflow-hidden bg-[#9DA9B6] text-[#2C3A2E]">
      <h1 className="sr-only">Bloomtime — 3D Focus Timer and Japanese Sanctuary Valley</h1>

      <Suspense
        fallback={
          <div className="absolute inset-0">
            <DelayedSanctuaryFallback
              progress={gardenProgress}
              weather={mode === 'break' ? 'clear' : weather}
            />
          </div>
        }
      >
        <LazyGardenCanvas
          gardenSeed={inspectingJournalEntry ? inspectingJournalEntry.gardenSeed : gardenSeed}
          completedCount={completedCount}
          step1Done={inspectingJournalEntry ? inspectingJournalEntry.stepFlags[0] : step1Done}
          step2Done={inspectingJournalEntry ? inspectingJournalEntry.stepFlags[1] : step2Done}
          step3Done={inspectingJournalEntry ? inspectingJournalEntry.stepFlags[2] : step3Done}
          finaleActive={inspectingJournalEntry ? false : finaleActive}
          reducedMotion={reducedMotion}
          qualityMode={qualityMode}
          isRunning={status === 'running'}
          isBreakMode={inspectingJournalEntry ? false : mode === 'break'}
          weather={inspectingJournalEntry ? inspectingJournalEntry.weather : weather}
          season={inspectingJournalEntry ? (inspectingJournalEntry.season ?? 'spring') : season}
          forcedProgress={inspectingJournalEntry ? 1 : undefined}
          exportPostcardRef={exportPostcardRef}
          captureThumbnailRef={captureThumbnailRef}
          onActiveQualityChange={setActiveCanvasQuality}
        />
      </Suspense>

      {showChrome && (
        <>
          <TopBar
            muted={muted}
            audioLayerVolumes={audioLayerVolumes}
            reducedMotion={reducedMotion}
            qualityMode={qualityMode}
            season={season}
            breakDurationMinutes={breakDurationMinutes}
            notificationsEnabled={notificationsEnabled}
            remindersEnabled={remindersEnabled}
            reminderFrequency={reminderFrequency}
            postcardBusy={postcardBusy}
            guidanceReplayAvailable={hasAnyOnboardingHistory(onboarding)}
            settingsOpen={settingsOpen}
            isFullscreen={isFullscreen}
            controlsHidden={controlsHidden}
            idleFaded={idleFaded && status === 'running'}
            onToggleMute={toggleMute}
            onSetAudioLayerVolume={setAudioLayerVolume}
            onResetAudioLayerVolumes={resetAudioLayerVolumes}
            onToggleReducedMotion={toggleReducedMotion}
            onToggleReminders={toggleReminders}
            onSelectReminderFrequency={setReminderFrequency}
            onSelectQualityMode={setQualityMode}
            onSelectSeason={setSeason}
            onSelectBreakDuration={setBreakDuration}
            onToggleNotifications={handleToggleNotifications}
            onExportPostcard={handleOpenPostcardModal}
            onOpenJournal={handleOpenJournal}
            onReplayGuidance={handleReplayGuidance}
            onSetSettingsOpen={setSettingsOpen}
            onToggleFullscreen={handleToggleFullscreen}
            onResetHome={reset}
          />

          {!postcardModalOpen && !exportToast && !journalOpen && !inspectingJournalEntry && (
            <OnboardingHint
              hintId={getActiveOnboardingHint({
                state: onboarding,
                mode,
                status,
                focusPathExpanded,
                controlsHidden,
                idleFaded,
                settingsOpen,
                customOpen,
                pendingRecovery: Boolean(pendingRecovery),
                gardenProgress,
              })}
              onDismiss={handleDismissOnboarding}
            />
          )}

          {inspectingJournalEntry ? (
            <div
              className="fixed inset-x-0 bottom-5 z-20 flex justify-center px-3 sm:bottom-8"
              data-testid="journal-3d-preview-bar"
            >
              <div className="botanical-surface flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl px-3.5 py-2 text-[12px] shadow-md sm:gap-3 sm:px-4">
                <span className="text-[var(--surface-ink)]">
                  {formatJournalDate(inspectingJournalEntry.completedAtMs)} ·{' '}
                  {formatEntryDuration(inspectingJournalEntry.durationMinutes)}
                </span>
                <button
                  type="button"
                  onClick={() => handleExportJournalPostcard(inspectingJournalEntry)}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#466849]/14 px-2.5 text-[11.5px] font-medium text-[#223825] hover:bg-[#466849]/22"
                >
                  Save postcard
                </button>
                <button
                  type="button"
                  onClick={handleReturnFrom3DPreview}
                  data-testid="journal-return-btn"
                  className="inline-flex min-h-[32px] items-center rounded-lg bg-[#466849] px-3 text-[11.5px] font-medium text-[#FAF9F3] hover:bg-[#3B593E]"
                >
                  Return to journal
                </button>
              </div>
            </div>
          ) : pendingRecovery && status === 'idle' ? (
            <RecoveryPrompt
              recovery={pendingRecovery}
              onContinue={continueRecoveredSession}
              onStartFresh={dismissRecoveredSession}
            />
          ) : status === 'completed' && !finaleActive ? (
            <CompletionPanel
              mode={mode}
              durationMinutes={durationMinutes}
              focusTask={focusPath.task}
              completedSteps={completedSteps}
              totalSteps={focusPath.steps.length}
              postcardBusy={postcardBusy}
              onGrowAnother={growAnotherGarden}
              onTakeBreak={startBreak}
              onSavePostcard={handleOpenPostcardModal}
            />
          ) : status === 'completed' && finaleActive ? (
            <div
              className="pointer-events-none fixed inset-x-0 bottom-8 z-20 flex justify-center px-4"
              aria-hidden="true"
              data-testid="completion-reveal-hint"
            >
              <p className="text-[11px] font-medium tracking-[0.02em] text-[#FAF9F3]/90 [text-shadow:0_1px_8px_rgba(12,18,14,0.8)]">
                Tap anywhere to continue
              </p>
            </div>
          ) : (
            <ControlDock
              mode={mode}
              status={status}
              durationMinutes={durationMinutes}
              durationMs={durationMs}
              elapsedMs={elapsedMs}
              gardenProgress={gardenProgress}
              customOpen={customOpen}
              controlsHidden={controlsHidden}
              focusPath={focusPath}
              focusPathExpanded={focusPathExpanded}
              idleFaded={idleFaded}
              onRevealControls={resetIdleTimer}
              onSelectDuration={setDuration}
              onSetCustomOpen={setCustomOpen}
              onSetFocusPathExpanded={setFocusPathExpanded}
              onSetFocusTask={setFocusTask}
              onAddFocusStep={addFocusStep}
              onToggleFocusStep={toggleFocusStep}
              onRemoveFocusStep={removeFocusStep}
              onClearFocusPath={clearFocusPath}
              onStart={start}
              onPause={pause}
              onResume={resume}
              onReset={reset}
              onToggleControlsHidden={toggleControlsHidden}
            />
          )}

          {!inspectingJournalEntry && (
            <GardenPreview
              gardenProgress={gardenProgress}
              gardenSeed={gardenSeed}
              status={status}
              isBreakMode={mode === 'break'}
              weather={weather}
              quality={effectiveQuality}
              controlsHidden={controlsHidden}
              settingsOpen={settingsOpen}
              idleFaded={idleFaded}
              reducedMotion={reducedMotion}
            />
          )}

          {/* Single understated footer credit; fades out during active focus and hides in UI-free views */}
          {!controlsHidden && (
            <footer
              aria-label="Developer credit"
              className={`pointer-events-none fixed inset-x-0 bottom-0 z-10 flex items-center justify-center px-3 pb-[max(0.32rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-[max(0.45rem,env(safe-area-inset-bottom))] transition-opacity duration-300 ease-out ${
                idleFaded && status === 'running' ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}
            >
              <p className="pointer-events-auto text-[9.5px] sm:text-[10.5px] leading-none tracking-[0.02em] text-[#FAF9F3]/95 [text-shadow:0_1px_6px_rgba(10,16,12,0.94)]">
                <span>Made by Hasham Yasir</span>
                <span className="mx-1.5 opacity-70" aria-hidden="true">·</span>
                <a
                  href="https://github.com/HashamYasir/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-[#FAF9F3]/60 underline-offset-2 transition-[color,text-decoration-color] duration-150 ease-out hover:text-white hover:decoration-white"
                >
                  View GitHub profile ↗
                </a>
              </p>
            </footer>
          )}
        </>
      )}

      {/* Single polite live region announcing meaningful session & milestone events */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="sr-announcer"
        className="sr-only"
      >
        {announcement}
      </div>

      {!capturingPostcard && (!DEV_PREVIEW_CONFIG || DEV_PREVIEW_CONFIG.showUi) && (
        <>
          <GardenJournalModal
            open={journalOpen}
            entries={journalEntries}
            loading={journalLoading}
            storageStatus={journalStorageStatus}
            corruptedCount={journalCorruptedCount}
            retainIntentions={retainIntentions}
            canInspectIn3D={status === 'idle' || status === 'completed'}
            selectedEntry={selectedJournalEntry}
            onSelectEntry={setSelectedJournalEntry}
            onInspectIn3D={handleInspectJournalIn3D}
            onExportEntryPostcard={handleExportJournalPostcard}
            onDeleteEntry={handleDeleteJournalEntry}
            onClearAll={handleClearJournal}
            onToggleRetainIntentions={handleToggleRetainIntentions}
            onClose={handleCloseJournal}
          />
          <PostcardModal
            open={postcardModalOpen}
            busy={postcardBusy}
            mode={postcardSourceEntry ? 'focus' : mode}
            durationMinutes={postcardSourceEntry ? postcardSourceEntry.durationMinutes : durationMinutes}
            focusTask={postcardSourceEntry ? (postcardSourceEntry.intention ?? '') : focusPath.task}
            completedSteps={postcardSourceEntry ? postcardSourceEntry.completedSteps : completedSteps}
            totalSteps={postcardSourceEntry ? postcardSourceEntry.totalSteps : focusPath.steps.length}
            onExport={handleExportPostcard}
            onClose={() => {
              setPostcardModalOpen(false);
              setPostcardSourceEntry(null);
            }}
          />
          {exportToast && (
            <div
              role="status"
              aria-live="polite"
              data-testid="postcard-export-toast"
              className={`pointer-events-none fixed left-1/2 top-[max(4rem,calc(env(safe-area-inset-top)+3.5rem))] z-[60] -translate-x-1/2 rounded-full px-4 py-1.5 text-[11.5px] font-medium shadow-sm ${
                exportToast.ok
                  ? 'botanical-surface-subtle text-[var(--surface-ink)]'
                  : 'border border-[#8C4A3E]/30 bg-[#FBF6F3]/95 text-[#5E3028]'
              }`}
            >
              {exportToast.message}
            </div>
          )}
          {!postcardModalOpen && !journalOpen && !inspectingJournalEntry && (
            <PlayfulReminder toast={activeReminder} reducedMotion={reducedMotion} />
          )}
        </>
      )}
    </main>
  );
}

export default App;
