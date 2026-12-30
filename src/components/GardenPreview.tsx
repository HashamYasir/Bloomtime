import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Leaf, Map as MapIcon, Maximize2, Minimize2 } from 'lucide-react';
import type { QualityTier } from '../utils/detectSoftwareGl';
import type { TimerStatus, WeatherMode } from '../utils/timerMath';
import { emitGardenInteraction } from '../utils/reminderLogic';
import { DEV_PREVIEW_CONFIG } from '../utils/previewConfig';
import {
  onTopDownCaptureReady,
  requestTopDownCapture,
} from '../utils/topDownBridge';

const COLLAPSED_STORAGE_KEY = 'bloomtime.gardenPreview.collapsed';

interface GardenPreviewProps {
  gardenProgress: number;
  gardenSeed: number;
  status: TimerStatus;
  isBreakMode: boolean;
  weather: WeatherMode;
  quality: QualityTier;
  controlsHidden: boolean;
  settingsOpen?: boolean;
  idleFaded: boolean;
  reducedMotion: boolean;
}

function readPersistedCollapsed(): boolean | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(COLLAPSED_STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch {
    // ignore storage access issues
  }
  return null;
}

function writePersistedCollapsed(collapsed: boolean): void {
  if (typeof window === 'undefined' || DEV_PREVIEW_CONFIG) return;
  try {
    window.localStorage.setItem(COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    // ignore quota / private mode
  }
}

function getViewportTier(): 'mobile' | 'tablet' | 'laptop' | 'desktop' | 'landscape' {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerHeight < 520) return 'landscape';
  if (window.innerWidth < 768) return 'mobile';
  if (window.innerWidth < 1024) return 'tablet';
  if (window.innerWidth < 1320) return 'laptop';
  return 'desktop';
}

export function GardenPreview({
  gardenProgress,
  gardenSeed,
  status,
  isBreakMode,
  weather,
  quality,
  controlsHidden,
  settingsOpen = false,
  idleFaded,
}: GardenPreviewProps) {
  const [tier, setTier] = useState(() => getViewportTier());
  const prevTierRef = useRef(tier);
  const [dockOffsetPx, setDockOffsetPx] = useState<number | null>(null);
  const [maxMapHeightPx, setMaxMapHeightPx] = useState<number | null>(null);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const [hasCapture, setHasCapture] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    const t = getViewportTier();
    if (t === 'mobile' || t === 'landscape') return true;
    return readPersistedCollapsed() ?? false;
  });
  const [enlarged, setEnlarged] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastCaptureProgressRef = useRef<number>(-1);
  const lastCaptureKeyRef = useRef<string>('');
  const lastCaptureTimeRef = useRef<number>(0);
  const latestRef = useRef({ gardenProgress, gardenSeed, isBreakMode, weather, quality, enlarged });
  latestRef.current = { gardenProgress, gardenSeed, isBreakMode, weather, quality, enlarged };

  const faded = idleFaded && status === 'running';
  const suspended = collapsed || controlsHidden || settingsOpen;

  // Responsive viewport-centered panel sizing matching reference diorama proportions (1.65:1)
  const isCompactTier = tier === 'mobile' || tier === 'landscape';
  const isTabletTier = tier === 'tablet';
  const landscapeMaxW = Math.max(196, viewportWidth - 300);
  const panelWidthStyle: string = enlarged
    ? tier === 'landscape'
      ? `min(${landscapeMaxW}px, 320px)`
      : isCompactTier
        ? 'min(320px, calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right)))'
        : isTabletTier
          ? 'min(380px, calc(100vw - 40px))'
          : 'min(490px, 38vw)'
    : tier === 'landscape'
      ? `min(${landscapeMaxW}px, 260px)`
      : isCompactTier
        ? 'min(264px, calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right)))'
        : isTabletTier
          ? 'clamp(240px, 31vw, 290px)'
          : tier === 'laptop'
            ? 'clamp(300px, 24vw, 340px)'
            : 'clamp(320px, 24.5vw, 372px)';

  useEffect(() => {
    const onResize = () => {
      setViewportWidth(window.innerWidth);
      const next = getViewportTier();
      const prev = prevTierRef.current;
      prevTierRef.current = next;
      setTier(next);
      // Only auto-collapse/expand when crossing between compact and larger layout tiers
      // so mobile address bar resizes or virtual keyboards never close an open map.
      const wasCompact = prev === 'mobile' || prev === 'landscape';
      const nowCompact = next === 'mobile' || next === 'landscape';
      if (wasCompact !== nowCompact) {
        if (nowCompact) {
          setEnlarged(false);
          setCollapsed(true);
        } else {
          setCollapsed(readPersistedCollapsed() ?? false);
        }
      }
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  // Measure ControlDock height & TopBar bottom on centered-dock layouts (tablet & mobile portrait)
  // so Top-Down View floats cleanly between header and dock with zero overlap.
  useEffect(() => {
    if (tier === 'desktop' || tier === 'laptop' || tier === 'landscape') {
      setDockOffsetPx(null);
      setMaxMapHeightPx(null);
      return;
    }

    const measure = () => {
      const dock = document.querySelector<HTMLElement>('[data-control-dock="true"]');
      const header = document.querySelector<HTMLElement>('header');
      const headerBottom = header ? Math.max(48, Math.round(header.getBoundingClientRect().bottom)) : 60;
      if (!dock) {
        setDockOffsetPx(null);
        setMaxMapHeightPx(Math.max(150, window.innerHeight - headerBottom - 36));
        return;
      }
      const rect = dock.getBoundingClientRect();
      if (rect.height <= 0 || rect.top <= 0) {
        setDockOffsetPx(null);
        setMaxMapHeightPx(null);
        return;
      }
      const rawBottom = Math.round(window.innerHeight - rect.top + 12);
      const minReserve = collapsed ? 60 : 180;
      const maxBottom = Math.max(24, Math.round(window.innerHeight - headerBottom - minReserve));
      const clampedBottom = Math.max(24, Math.min(maxBottom, rawBottom));
      setDockOffsetPx(clampedBottom);
      const availableAbove = Math.max(140, Math.round(window.innerHeight - clampedBottom - headerBottom - 12));
      setMaxMapHeightPx(availableAbove);
    };

    let currentDock: HTMLElement | null = null;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    const syncObservedDock = () => {
      const nextDock = document.querySelector<HTMLElement>('[data-control-dock="true"]');
      if (nextDock !== currentDock) {
        if (currentDock && ro) ro.unobserve(currentDock);
        currentDock = nextDock;
        if (currentDock && ro) ro.observe(currentDock);
      }
      measure();
    };

    syncObservedDock();
    const rafId = window.requestAnimationFrame(syncObservedDock);
    const settleId = window.setTimeout(syncObservedDock, 120);
    const mainEl = document.querySelector('main') ?? document.body;
    const mo =
      typeof MutationObserver !== 'undefined' ? new MutationObserver(syncObservedDock) : null;
    mo?.observe(mainEl, { childList: true });
    window.addEventListener('resize', measure, { passive: true });
    window.addEventListener('orientationchange', measure, { passive: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleId);
      mo?.disconnect();
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, [tier, status, collapsed, enlarged, viewportWidth]);

  useEffect(() => {
    if (!enlarged) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setEnlarged(false);
        window.requestAnimationFrame(() => {
          document.querySelector<HTMLButtonElement>('[data-testid="garden-preview-enlarge"]')?.focus();
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enlarged]);

  const performCapture = useCallback((force = false): boolean => {
    const canvas = canvasRef.current;
    if (!canvas || typeof document === 'undefined' || document.hidden) return false;
    const now = performance.now();
    const cur = latestRef.current;
    const key = `${cur.gardenSeed}-${cur.isBreakMode ? 'b' : 'f'}-${cur.weather}-${cur.quality}-${cur.enlarged ? 'lg' : 'sm'}`;
    const progressDelta = Math.abs(cur.gardenProgress - lastCaptureProgressRef.current);
    // Deduplicate back-to-back non-forced captures & unchanged states
    if (!force) {
      if (lastCaptureKeyRef.current === key && progressDelta < 0.02) {
        return hasCapture;
      }
      if (now - lastCaptureTimeRef.current < 1200) {
        return hasCapture;
      }
    }

    const ok = requestTopDownCapture({
      canvas,
      quality: cur.quality,
      progress: cur.gardenProgress,
      isBreakMode: cur.isBreakMode,
      enlarged: cur.enlarged,
    });
    if (ok) {
      lastCaptureProgressRef.current = cur.gardenProgress;
      lastCaptureKeyRef.current = key;
      lastCaptureTimeRef.current = now;
      setHasCapture(true);
    }
    return ok;
  }, [hasCapture]);

  // Initial capture once the 3D GardenScene registers its orthographic capture handler.
  // Retries every 350ms (bounded to ~10s) until the first capture succeeds, preventing
  // blank placeholders when WebGL/GLB assets finish initializing after mount.
  useEffect(() => {
    if (suspended) return;
    let cancelled = false;
    let settledTimer: number | null = null;

    const triggerInitial = () => {
      if (cancelled) return;
      if (performCapture(true)) {
        if (settledTimer === null) {
          settledTimer = window.setTimeout(() => {
            if (!cancelled) performCapture(true);
          }, 1200);
        }
      }
    };

    const unsub = onTopDownCaptureReady(() => {
      window.requestAnimationFrame(triggerInitial);
    });

    let retryCount = 0;
    const retryInterval = hasCapture
      ? null
      : window.setInterval(() => {
          retryCount += 1;
          if (performCapture(true) || retryCount >= 28) {
            window.clearInterval(retryInterval!);
          }
        }, 350);

    return () => {
      cancelled = true;
      unsub();
      if (retryInterval !== null) window.clearInterval(retryInterval);
      if (settledTimer !== null) window.clearTimeout(settledTimer);
    };
  }, [suspended, hasCapture, performCapture]);

  // Refresh promptly after meaningful state jumps (seed, break mode, weather, quality, large progress change)
  useEffect(() => {
    if (suspended || faded) return;
    const t = window.setTimeout(() => performCapture(false), 180);
    return () => window.clearTimeout(t);
  }, [suspended, faded, gardenSeed, isBreakMode, weather, quality, gardenProgress, performCapture]);

  // Throttled live refresh during active growth scaled by quality tier;
  // stops completely when paused, faded, collapsed, hidden, Settings open, or in background tabs.
  useEffect(() => {
    if (suspended || faded || status !== 'running') return;
    const intervalMs =
      quality === 'low'
        ? enlarged
          ? 3500
          : 6000
        : quality === 'medium'
          ? enlarged
            ? 2800
            : 4500
          : enlarged
            ? 2500
            : 3800;
    const id = window.setInterval(() => {
      if (!document.hidden) {
        performCapture(true);
      }
    }, intervalMs);

    const onVisibility = () => {
      if (!document.hidden) {
        performCapture(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [suspended, faded, status, enlarged, quality, performCapture]);

  const handleToggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    if (next) {
      setEnlarged(false);
    } else {
      lastCaptureKeyRef.current = '';
      lastCaptureTimeRef.current = 0;
    }
    if (!isCompactTier) {
      writePersistedCollapsed(next);
    }
  };

  const handleToggleEnlarge = () => {
    const next = !enlarged;
    setEnlarged(next);
    if (next) {
      // Count deliberate miniature expansion independently for playful reminders
      emitGardenInteraction('preview');
      window.requestAnimationFrame(() => performCapture(true));
    }
  };

  // Temporarily hide while controls are hidden or Settings is open (preserving user state)
  if (controlsHidden || settingsOpen) return null;

  const positionClass =
    'fixed z-20 bottom-[max(1.35rem,calc(env(safe-area-inset-bottom)+1.05rem))] right-[max(0.75rem,env(safe-area-inset-right))] md:right-5 lg:right-5 lg:bottom-[max(2.1rem,calc(env(safe-area-inset-bottom)+1.5rem))] [@media(max-height:520px)]:right-auto [@media(max-height:520px)]:left-[max(0.75rem,env(safe-area-inset-left))] [@media(max-height:520px)]:bottom-[max(0.75rem,env(safe-area-inset-bottom))]';
  const positionStyle =
    dockOffsetPx !== null ? ({ bottom: `${dockOffsetPx}px` } as const) : undefined;
  const maxHeightStyle =
    maxMapHeightPx !== null
      ? ({ maxHeight: `${maxMapHeightPx}px` } as const)
      : tier === 'landscape'
        ? ({ maxHeight: 'calc(100dvh - 4.75rem - env(safe-area-inset-top) - env(safe-area-inset-bottom))' } as const)
        : undefined;

  if (collapsed) {
    return (
      <div
        style={positionStyle}
        className={`${positionClass} transition-opacity duration-300 ease-out ${
          faded ? 'opacity-40 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={handleToggleCollapse}
          aria-expanded={false}
          aria-label="Open Top-Down View"
          title="Open Top-Down View"
          data-testid="garden-preview-toggle"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#F3EBDC]/32 bg-[#19231C]/86 text-[#FAF9F3] shadow-[0_8px_22px_-8px_rgba(8,14,10,0.62)] backdrop-blur-md transition-[background-color,transform] duration-150 ease-out hover:bg-[#223026]/95 active:scale-[0.95]"
        >
          <MapIcon className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Top-Down View miniature garden preview"
      data-testid="garden-preview"
      style={positionStyle}
      className={`${positionClass} transition-opacity duration-300 ease-out ${
        faded ? 'opacity-40 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
      }`}
    >
      <div
        className="flex flex-col overflow-hidden rounded-[18px] border border-[#F3EBDC]/28 bg-[#19231C]/84 p-2.5 shadow-[0_14px_34px_-12px_rgba(6,12,8,0.64)] backdrop-blur-md transition-[width] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ width: panelWidthStyle, ...maxHeightStyle }}
      >
        {/* Minimal refined header matching reference diorama */}
        <div className="mb-1.5 flex shrink-0 items-center justify-between gap-2 px-0.5 text-[#FAF9F3]">
          <div className="flex min-w-0 items-center gap-1.5">
            <Leaf className="h-3.5 w-3.5 shrink-0 text-[#A9CEA4]" strokeWidth={1.9} />
            <span className="truncate text-[13.5px] font-medium leading-none tracking-[0.01em] text-[#FAF9F3] sm:text-[14.5px]">
              Top-Down View
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleToggleEnlarge}
              aria-expanded={enlarged}
              aria-label={enlarged ? 'Shrink Top-Down View' : 'Enlarge Top-Down View'}
              title={enlarged ? 'Return to normal size' : 'Enlarge view'}
              data-testid="garden-preview-enlarge"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#FAF9F3]/85 transition-[background-color,color,transform] duration-150 ease-out hover:bg-[#F3EBDC]/14 hover:text-[#FAF9F3] active:scale-[0.94] focus-visible:outline-[#DCEBDD] sm:h-7 sm:w-7 sm:rounded-md"
            >
              {enlarged ? (
                <Minimize2 className="h-3.5 w-3.5 sm:h-3 sm:w-3" strokeWidth={1.9} />
              ) : (
                <Maximize2 className="h-3.5 w-3.5 sm:h-3 sm:w-3" strokeWidth={1.9} />
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleCollapse}
              aria-expanded={true}
              aria-label="Collapse Top-Down View"
              title="Collapse Top-Down View"
              data-testid="garden-preview-collapse"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#FAF9F3]/85 transition-[background-color,color,transform] duration-150 ease-out hover:bg-[#F3EBDC]/14 hover:text-[#FAF9F3] active:scale-[0.94] focus-visible:outline-[#DCEBDD] sm:h-7 sm:w-7 sm:rounded-md"
            >
              <ChevronDown className="h-4 w-4 sm:h-3.5 sm:w-3.5" strokeWidth={1.9} />
            </button>
          </div>
        </div>

        {/* Rounded inner orthographic diorama viewport (~1.65:1 aspect ratio) */}
        <button
          type="button"
          onClick={handleToggleEnlarge}
          aria-label={enlarged ? 'Click to return Top-Down View to normal size' : 'Click to enlarge Top-Down View'}
          className="relative block min-h-0 flex-1 aspect-[1.65/1] w-full cursor-pointer overflow-hidden rounded-[12px] border border-[#F3EBDC]/18 bg-[#2E3F31] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#DCEBDD]"
        >
          <canvas
            ref={canvasRef}
            width={480}
            height={288}
            className={`block h-full w-full object-cover transition-opacity duration-250 ease-out ${
              hasCapture ? 'opacity-100' : 'opacity-0'
            }`}
            aria-hidden="true"
          />

          {/* Subtle clean North compass pointer matching reference style */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-2 top-2 flex flex-col items-center drop-shadow-[0_1px_3px_rgba(0,0,0,0.82)]"
          >
            <span className="text-[8.5px] font-semibold leading-none tracking-[0.08em] text-[#FAF9F3]">
              N
            </span>
            <svg width="11" height="16" viewBox="0 0 12 18" fill="none" className="mt-0.5">
              <polygon points="6,1 10.5,11 6,8.8 1.5,11" fill="#FAF9F3" />
              <polygon points="6,17 9,11.6 6,9.8 3,11.6" fill="rgba(250,249,243,0.52)" />
            </svg>
          </div>
        </button>
      </div>
    </aside>
  );
}
