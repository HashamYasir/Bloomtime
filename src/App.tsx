import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SvgGardenFallback } from './components/SvgGardenFallback';
import { TopBar } from './components/TopBar';
import { ControlDock } from './components/ControlDock';
import { CompletionPanel } from './components/CompletionPanel';
import { GardenPreview } from './components/GardenPreview';
import { PlayfulReminder } from './components/PlayfulReminder';
import { useFocusReminders } from './hooks/useFocusReminders';

const LazyGardenCanvas = lazy(() =>
  import('./scene/GardenCanvas').then((m) => ({ default: m.GardenCanvas })),
);
import { useBloomStore } from './store/useBloomStore';
import { bloomAudio } from './utils/ambientAudio';
import {
  SAVE_INTERVAL_MS,
  computeRemainingMs,
  countCompletedSteps,
  formatCountdown,
} from './utils/timerMath';
import { DEV_PREVIEW_CONFIG } from './utils/previewConfig';
import { isSoftwareGl, resolveQualityTier } from './utils/detectSoftwareGl';
import { computeMood } from './scene/mood';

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
  const breakDurationMinutes = useBloomStore((s) => s.breakDurationMinutes);
  const notificationsEnabled = useBloomStore((s) => s.notificationsEnabled);
  const remindersEnabled = useBloomStore((s) => s.remindersEnabled);
  const reminderFrequency = useBloomStore((s) => s.reminderFrequency);
  const muted = useBloomStore((s) => s.muted);
  const reducedMotion = useBloomStore((s) => s.reducedMotion);
  const qualityMode = useBloomStore((s) => s.qualityMode);
  const controlsHidden = useBloomStore((s) => s.controlsHidden);
  const settingsOpen = useBloomStore((s) => s.settingsOpen);
  const focusPathExpanded = useBloomStore((s) => s.focusPathExpanded);
  const focusPath = useBloomStore((s) => s.focusPath);
  const isFullscreen = useBloomStore((s) => s.isFullscreen);
  const customOpen = useBloomStore((s) => s.customOpen);

  const setDuration = useBloomStore((s) => s.setDuration);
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
  const toggleMute = useBloomStore((s) => s.toggleMute);
  const toggleReducedMotion = useBloomStore((s) => s.toggleReducedMotion);
  const toggleReminders = useBloomStore((s) => s.toggleReminders);
  const setReminderFrequency = useBloomStore((s) => s.setReminderFrequency);
  const toggleControlsHidden = useBloomStore((s) => s.toggleControlsHidden);
  const setFullscreen = useBloomStore((s) => s.setFullscreen);
  const tick = useBloomStore((s) => s.tick);
  const persistSnapshot = useBloomStore((s) => s.persistSnapshot);

  const completedSteps = countCompletedSteps(focusPath);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const resolvedQuality = useMemo(
    () => resolveQualityTier(qualityMode, isSoftwareGl(), viewportWidth),
    [qualityMode, viewportWidth],
  );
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
  });
  const prevStatusRef = useRef(status);
  const [finaleActive, setFinaleActive] = useState(false);
  const [idleFaded, setIdleFaded] = useState(false);
  const [postcardBusy, setPostcardBusy] = useState(false);
  const [capturingPostcard, setCapturingPostcard] = useState(false);
  const exportPostcardRef = useRef<(() => Promise<boolean>) | null>(null);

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
        const delayMs = reducedMotion ? 1200 : 10000;
        const id = window.setTimeout(() => setFinaleActive(false), delayMs);
        return () => window.clearTimeout(id);
      }
    }
    if (status !== 'completed') {
      setFinaleActive(false);
    }
    return undefined;
  }, [status, mode, reducedMotion, notificationsEnabled]);

  useEffect(() => {
    document.body.dataset.state = status;
    document.body.dataset.mode = mode;
    document.body.dataset.weather = weather;
    document.body.dataset.progress = String(Math.round(gardenProgress * 100));
    document.body.dataset.stepsDone = String(completedSteps);
    document.body.dataset.qualityMode = qualityMode;
  }, [status, mode, weather, gardenProgress, completedSteps, qualityMode]);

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
    if (mode === 'break') {
      if (lastSurfaceHexRef.current !== 'break') {
        lastSurfaceHexRef.current = 'break';
        root.removeProperty('--surface-bg');
        root.removeProperty('--surface-subtle-bg');
        root.removeProperty('--surface-border');
      }
      return;
    }
    const m = computeMood(gardenProgress);
    if (lastSurfaceHexRef.current === m.skyHorizon) return;
    lastSurfaceHexRef.current = m.skyHorizon;
    root.setProperty('--surface-bg', hexToRgba(m.skyHorizon, 0.8));
    root.setProperty('--surface-subtle-bg', hexToRgba(m.skyHorizon, 0.68));
    root.setProperty('--surface-border', 'rgba(255, 252, 245, 0.56)');
  }, [mode, gardenProgress]);

  // 3s idle auto-fade while running (never fades focused controls or when settings/Focus Path are open)
  const resetIdleTimer = useCallback(() => {
    setIdleFaded(false);
  }, []);

  useEffect(() => {
    if (status !== 'running' || settingsOpen || focusPathExpanded) {
      setIdleFaded(false);
      return;
    }
    let timer = window.setTimeout(() => setIdleFaded(true), 3000);
    const bump = () => {
      setIdleFaded(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdleFaded(true), 3000);
    };
    window.addEventListener('pointermove', bump, { passive: true });
    window.addEventListener('pointerdown', bump, { passive: true });
    window.addEventListener('keydown', bump, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', bump);
      window.removeEventListener('pointerdown', bump);
      window.removeEventListener('keydown', bump);
    };
  }, [status, settingsOpen, focusPathExpanded]);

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
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
        const s = useBloomStore.getState();
        bloomAudio.reconcile({
          progress: s.gardenProgress,
          mode: s.mode,
          status: s.status,
          weather: s.weather,
          durationMinutes: s.durationMinutes,
        });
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
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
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
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [setFullscreen]);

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

  const handleExportPostcard = useCallback(async () => {
    if (postcardBusy || !exportPostcardRef.current) return;
    setPostcardBusy(true);
    setSettingsOpen(false);
    setCapturingPostcard(true);
    try {
      await new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
      await exportPostcardRef.current();
    } finally {
      setCapturingPostcard(false);
      setPostcardBusy(false);
    }
  }, [postcardBusy, setSettingsOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
  }, [status, pause, resume, toggleControlsHidden]);

  const showChrome = (!DEV_PREVIEW_CONFIG || DEV_PREVIEW_CONFIG.showUi) && !capturingPostcard;

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#9DA9B6] text-[#2C3A2E]">
      <h1 className="sr-only">Bloomtime — 3D Focus Timer and Japanese Sanctuary Valley</h1>

      <Suspense
        fallback={
          <div className="absolute inset-0">
            <SvgGardenFallback progress={gardenProgress} weather={mode === 'break' ? 'clear' : weather} />
          </div>
        }
      >
        <LazyGardenCanvas
          gardenSeed={gardenSeed}
          completedCount={completedCount}
          completedSteps={completedSteps}
          finaleActive={finaleActive}
          reducedMotion={reducedMotion}
          qualityMode={qualityMode}
          isRunning={status === 'running'}
          isBreakMode={mode === 'break'}
          weather={weather}
          exportPostcardRef={exportPostcardRef}
        />
      </Suspense>

      {showChrome && (
        <>
          <TopBar
            muted={muted}
            reducedMotion={reducedMotion}
            qualityMode={qualityMode}
            breakDurationMinutes={breakDurationMinutes}
            notificationsEnabled={notificationsEnabled}
            remindersEnabled={remindersEnabled}
            reminderFrequency={reminderFrequency}
            postcardBusy={postcardBusy}
            settingsOpen={settingsOpen}
            isFullscreen={isFullscreen}
            controlsHidden={controlsHidden}
            idleFaded={idleFaded && status === 'running'}
            onToggleMute={toggleMute}
            onToggleReducedMotion={toggleReducedMotion}
            onToggleReminders={toggleReminders}
            onSelectReminderFrequency={setReminderFrequency}
            onSelectQualityMode={setQualityMode}
            onSelectBreakDuration={setBreakDuration}
            onToggleNotifications={handleToggleNotifications}
            onExportPostcard={handleExportPostcard}
            onSetSettingsOpen={setSettingsOpen}
            onToggleFullscreen={handleToggleFullscreen}
            onResetHome={reset}
          />

          {status === 'completed' && !finaleActive ? (
            <CompletionPanel
              mode={mode}
              durationMinutes={durationMinutes}
              focusTask={focusPath.task}
              completedSteps={completedSteps}
              totalSteps={focusPath.steps.length}
              onGrowAnother={growAnotherGarden}
              onTakeBreak={startBreak}
            />
          ) : status === 'completed' && finaleActive ? null : (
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

          <GardenPreview
            gardenProgress={gardenProgress}
            gardenSeed={gardenSeed}
            status={status}
            isBreakMode={mode === 'break'}
            weather={weather}
            quality={resolvedQuality}
            controlsHidden={controlsHidden}
            settingsOpen={settingsOpen}
            idleFaded={idleFaded}
            reducedMotion={reducedMotion}
          />

          {/* Single understated footer credit; fades out during active focus and hides in UI-free views */}
          {!controlsHidden && (
            <footer
              aria-label="Developer credit"
              className={`pointer-events-none fixed inset-x-0 bottom-0 z-10 flex items-center justify-center px-3 pb-[max(0.32rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-[max(0.45rem,env(safe-area-inset-bottom))] transition-opacity duration-500 ${
                idleFaded && status === 'running' ? 'opacity-0 pointer-events-none' : 'opacity-90'
              }`}
            >
              <p className="pointer-events-auto text-[9.5px] sm:text-[10.5px] leading-none tracking-[0.02em] text-[#FAF9F3]/88 [text-shadow:0_1px_5px_rgba(12,20,14,0.92)]">
                <span>Made by Hasham Yasir</span>
                <span className="mx-1.5 opacity-60" aria-hidden="true">·</span>
                <a
                  href="https://github.com/HashamYasir/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-[#FAF9F3]/45 underline-offset-2 transition-opacity hover:opacity-100 hover:decoration-[#FAF9F3]/95"
                >
                  View GitHub profile ↗
                </a>
              </p>
            </footer>
          )}
        </>
      )}

      {!capturingPostcard && (!DEV_PREVIEW_CONFIG || DEV_PREVIEW_CONFIG.showUi) && (
        <PlayfulReminder toast={activeReminder} reducedMotion={reducedMotion} />
      )}
    </main>
  );
}

export default App;
