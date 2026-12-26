import { Component, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import {
  QualityMode,
  QualityTier,
  isSoftwareGl,
  isWebGlAvailable,
  resolveQualityTier,
} from '../utils/detectSoftwareGl';
import { useBloomStore } from '../store/useBloomStore';
import { GardenScene } from './GardenScene';
import { LIGHTING_CONFIG } from './lightingConfig';
import { SvgGardenFallback } from '../components/SvgGardenFallback';

import { WeatherMode } from '../utils/timerMath';

interface GardenCanvasProps {
  gardenSeed: number;
  completedCount: number;
  completedSteps: number;
  finaleActive: boolean;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  isRunning: boolean;
  isBreakMode?: boolean;
  weather?: WeatherMode;
  exportPostcardRef?: React.MutableRefObject<(() => Promise<boolean>) | null>;
}

class SceneErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    // Graceful SVG fallback overlay renders
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function LiveSvgFallback() {
  const progress = useBloomStore((s) => s.gardenProgress);
  const weather = useBloomStore((s) => s.weather);
  const mode = useBloomStore((s) => s.mode);
  return <SvgGardenFallback progress={progress} weather={mode === 'break' ? 'clear' : weather} />;
}

export function GardenCanvas({
  gardenSeed,
  completedCount,
  completedSteps,
  finaleActive,
  reducedMotion,
  qualityMode,
  isRunning,
  isBreakMode = false,
  weather = 'clear',
  exportPostcardRef,
}: GardenCanvasProps) {
  const [contextLost, setContextLost] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const webglSupported = useMemo(() => isWebGlAvailable(), []);
  const softGl = useMemo(() => isSoftwareGl(), []);
  const canvasCleanupRef = useRef<(() => void) | null>(null);

  // Track pending quality downgrade / resize changes and only apply tier rebuilds BETWEEN sessions.
  const [autoDowngradeCount, setAutoDowngradeCount] = useState(0);
  const pendingDowngradeRef = useRef(0);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => {
      canvasCleanupRef.current?.();
      canvasCleanupRef.current = null;
    };
  }, []);

  const resolvedTier = useMemo(() => {
    const base = resolveQualityTier(qualityMode, softGl, viewportWidth);
    if (qualityMode !== 'auto' || autoDowngradeCount === 0) return base;
    if (autoDowngradeCount === 1) return base === 'high' ? 'medium' : 'low';
    return 'low';
  }, [qualityMode, softGl, viewportWidth, autoDowngradeCount]);

  // Lock activeQuality while a focus/break session is actively running so layout & textures never rebuild mid-session.
  const [lockedQuality, setLockedQuality] = useState<QualityTier>(resolvedTier);

  useEffect(() => {
    if (!isRunning) {
      if (pendingDowngradeRef.current > autoDowngradeCount) {
        setAutoDowngradeCount(pendingDowngradeRef.current);
      }
      setLockedQuality(resolvedTier);
    }
  }, [isRunning, resolvedTier, autoDowngradeCount]);

  useEffect(() => {
    pendingDowngradeRef.current = 0;
    setAutoDowngradeCount(0);
  }, [qualityMode]);

  const activeQuality = isRunning ? lockedQuality : resolvedTier;

  const handleDeferredDowngrade = useCallback(() => {
    pendingDowngradeRef.current = Math.min(2, pendingDowngradeRef.current + 1);
    if (!useBloomStore.getState().status || useBloomStore.getState().status !== 'running') {
      setAutoDowngradeCount(pendingDowngradeRef.current);
    }
  }, []);

  const glConfig = useMemo(
    () => ({
      antialias: activeQuality !== 'low' && !softGl,
      powerPreference: 'high-performance' as const,
      toneMapping: THREE.ACESFilmicToneMapping,
      toneMappingExposure: LIGHTING_CONFIG.exposure,
      outputColorSpace: THREE.SRGBColorSpace,
      preserveDrawingBuffer: softGl,
    }),
    // Intentionally locked to initial mount so R3F never recreates the WebGLRenderer mid-session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [softGl],
  );

  const cameraConfig = useMemo(
    () => ({ position: [0.35, 3.65, 13.8] as [number, number, number], fov: 38, near: 0.1, far: 120 }),
    [],
  );

  const dpr: number | [number, number] =
    activeQuality === 'low' ? 1 : activeQuality === 'medium' ? [1, 1.35] : [1, 1.75];

  const handleCreated = useCallback(
    ({ gl }: { gl: THREE.WebGLRenderer }) => {
      canvasCleanupRef.current?.();
      const canvas = gl.domElement;
      const handleLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleRestored = () => {
        setContextLost(false);
      };
      canvas.addEventListener('webglcontextlost', handleLost, false);
      canvas.addEventListener('webglcontextrestored', handleRestored, false);
      canvasCleanupRef.current = () => {
        canvas.removeEventListener('webglcontextlost', handleLost, false);
        canvas.removeEventListener('webglcontextrestored', handleRestored, false);
      };
    },
    [],
  );

  if (!webglSupported) {
    return (
      <div className="absolute inset-0" data-testid="garden-fallback">
        <LiveSvgFallback />
      </div>
    );
  }

  return (
    <div
      className="absolute inset-0"
      data-testid="garden-canvas-container"
      data-quality={activeQuality}
      data-context-lost={contextLost ? 'true' : 'false'}
    >
      {/* Keep Canvas permanently mounted so webglcontextrestored can recover cleanly */}
      <SceneErrorBoundary fallback={<LiveSvgFallback />}>
        <Canvas
          role="img"
          aria-label="Living 3D Japanese sanctuary valley that awakens as you focus"
          frameloop={softGl ? 'demand' : 'always'}
          shadows={activeQuality !== 'low' && !softGl}
          dpr={dpr}
          camera={cameraConfig}
          gl={glConfig}
          onCreated={handleCreated}
        >
          <GardenScene
            gardenSeed={gardenSeed}
            completedCount={completedCount}
            completedSteps={completedSteps}
            finaleActive={finaleActive}
            reducedMotion={reducedMotion}
            isSoftGl={softGl}
            quality={activeQuality}
            isRunning={isRunning}
            isBreakMode={isBreakMode}
            weather={weather}
            exportPostcardRef={exportPostcardRef}
            onAutoDowngrade={handleDeferredDowngrade}
          />
        </Canvas>
      </SceneErrorBoundary>

      {activeQuality !== 'low' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 82% 78% at 50% 48%, rgba(0,0,0,0) 60%, rgba(16,22,20,0.22) 100%)',
          }}
        />
      )}

      {contextLost && (
        <div
          className="pointer-events-none absolute inset-0 z-10"
          data-testid="garden-fallback-overlay"
          aria-label="Recovering 3D garden view"
        >
          <LiveSvgFallback />
        </div>
      )}
    </div>
  );
}
