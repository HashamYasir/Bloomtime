import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { SvgGardenFallback } from './components/SvgGardenFallback';
import { TopBar } from './components/TopBar';
import { ControlDock } from './components/ControlDock';
import { CompletionPanel } from './components/CompletionPanel';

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

const DEFAULT_TITLE = 'Bloomtime — 3D Japanese Garden Focus Timer';

export function App() {
  const mode = useBloomStore((s) => s.mode);
  const status = useBloomStore((s) => s.status);
  const durationMinutes = useBloomStore((s) => s.durationMinutes);
  const durationMs = useBloomStore((s) => s.durationMs);
  const elapsedMs = useBloomStore((s) => s.elapsedMs);
  const gardenProgress = useBloomStore((s) => s.gardenProgress);
  const gardenSeed = useBloomStore((s) => s.gardenSeed);
  const completedCount = useBloomStore((s) => s.completedCount);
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
  const toggleControlsHidden = useBloomStore((s) => s.toggleControlsHidden);
  const setFullscreen = useBloomStore((s) => s.setFullscreen);
  const tick = useBloomStore((s) => s.tick);
  const persistSnapshot = useBloomStore((s) => s.persistSnapshot);

  const completedSteps = countCompletedSteps(focusPath);
  const prevStatusRef = useRef(status);
  const [finaleActive, setFinaleActive] = useState(false);

  // Trigger a calm 6.5s celebration finale when a focus session transitions live from running -> completed
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (prev === 'running' && status === 'completed' && mode === 'focus') {
      setFinaleActive(true);
      const delayMs = reducedMotion ? 1200 : 6500;
      const id = window.setTimeout(() => setFinaleActive(false), delayMs);
      return () => window.clearTimeout(id);
    }
    if (status !== 'completed') {
      setFinaleActive(false);
    }
    return undefined;
  }, [status, mode, reducedMotion]);

  useEffect(() => {
    document.body.dataset.state = status;
    document.body.dataset.mode = mode;
    document.body.dataset.progress = String(Math.round(gardenProgress * 100));
    document.body.dataset.stepsDone = String(completedSteps);
    document.body.dataset.qualityMode = qualityMode;
  }, [status, mode, gardenProgress, completedSteps, qualityMode]);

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

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#FAF9F3] text-[#2C3A2E]">
      <h1 className="sr-only">Bloomtime — 3D Focus Timer and Japanese Sanctuary Valley</h1>

      <Suspense fallback={<div className="absolute inset-0"><SvgGardenFallback progress={gardenProgress} /></div>}>
        <LazyGardenCanvas
          gardenSeed={gardenSeed}
          completedCount={completedCount}
          completedSteps={completedSteps}
          finaleActive={finaleActive}
          reducedMotion={reducedMotion}
          qualityMode={qualityMode}
          isRunning={status === 'running'}
        />
      </Suspense>

      <TopBar
        muted={muted}
        reducedMotion={reducedMotion}
        qualityMode={qualityMode}
        settingsOpen={settingsOpen}
        isFullscreen={isFullscreen}
        controlsHidden={controlsHidden}
        onToggleMute={toggleMute}
        onToggleReducedMotion={toggleReducedMotion}
        onSelectQualityMode={setQualityMode}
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

      {/* Very small, understated footer credit & developer GitHub link */}
      <footer
        aria-label="Developer credit"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-10 flex items-center justify-center px-4 pb-[max(0.35rem,env(safe-area-inset-bottom))]"
      >
        <p className="pointer-events-auto text-[10px] leading-none tracking-[0.02em] text-[#FAF9F3]/85 [text-shadow:0_1px_4px_rgba(16,26,18,0.9)] sm:text-[10.5px]">
          <span>By Hasham Yasir</span>
          <span className="mx-1.5 opacity-60" aria-hidden="true">·</span>
          <a
            href="https://github.com/HashamYasir/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-[#FAF9F3]/45 underline-offset-2 transition-opacity hover:opacity-100 hover:decoration-[#FAF9F3]/90"
          >
            GitHub
          </a>
        </p>
      </footer>
    </main>
  );
}

export default App;
