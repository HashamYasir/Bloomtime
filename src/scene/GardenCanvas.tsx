import { Component, ReactNode, useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import {
  QualityMode,
  isSoftwareGl,
  isWebGlAvailable,
  resolveQualityTier,
} from '../utils/detectSoftwareGl';
import { GardenScene } from './GardenScene';
import { LIGHTING_CONFIG } from './lightingConfig';
import { SvgGardenFallback } from '../components/SvgGardenFallback';

interface GardenCanvasProps {
  progress: number;
  gardenSeed: number;
  completedSteps: number;
  reducedMotion: boolean;
  qualityMode: QualityMode;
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
    // Graceful SVG fallback renders
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function GardenCanvas({
  progress,
  gardenSeed,
  completedSteps,
  reducedMotion,
  qualityMode,
}: GardenCanvasProps) {
  const [contextLost, setContextLost] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const webglSupported = useMemo(() => isWebGlAvailable(), []);
  const softGl = useMemo(() => isSoftwareGl(), []);

  useEffect(() => {
    setContextLost(false);
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const [autoDowngradeCount, setAutoDowngradeCount] = useState(0);

  useEffect(() => {
    setAutoDowngradeCount(0);
  }, [qualityMode]);

  const baseQuality = useMemo(
    () => resolveQualityTier(qualityMode, softGl, viewportWidth),
    [qualityMode, softGl, viewportWidth],
  );

  const quality = useMemo(() => {
    if (qualityMode !== 'auto' || autoDowngradeCount === 0) return baseQuality;
    if (autoDowngradeCount === 1) return baseQuality === 'high' ? 'medium' : 'low';
    return 'low';
  }, [baseQuality, qualityMode, autoDowngradeCount]);

  const fallback = <SvgGardenFallback progress={progress} />;

  if (!webglSupported || contextLost) {
    return (
      <div className="absolute inset-0" data-testid="garden-fallback">
        {fallback}
      </div>
    );
  }

  const dpr: number | [number, number] = quality === 'low' ? 1 : quality === 'medium' ? [1, 1.35] : [1, 1.75];

  return (
    <div className="absolute inset-0" data-testid="garden-canvas-container" data-quality={quality}>
      <SceneErrorBoundary fallback={fallback}>
        <Canvas
          role="img"
          aria-label="Living 3D Japanese sanctuary valley that awakens as you focus"
          frameloop={softGl ? 'demand' : 'always'}
          shadows={quality !== 'low' && !softGl}
          dpr={dpr}
          camera={{ position: [0.35, 3.65, 13.8], fov: 38, near: 0.1, far: 120 }}
          gl={{
            antialias: quality !== 'low' && !softGl,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: LIGHTING_CONFIG.exposure,
            outputColorSpace: THREE.SRGBColorSpace,
            preserveDrawingBuffer: softGl,
          }}
          onCreated={({ gl }) => {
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
          }}
        >
          <GardenScene
            progress={progress}
            gardenSeed={gardenSeed}
            completedSteps={completedSteps}
            reducedMotion={reducedMotion}
            isSoftGl={softGl}
            quality={quality}
            onAutoDowngrade={() => setAutoDowngradeCount((c) => Math.min(2, c + 1))}
          />
        </Canvas>
      </SceneErrorBoundary>
    </div>
  );
}
