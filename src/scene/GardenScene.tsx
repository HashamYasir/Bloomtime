import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { QualityTier } from '../utils/detectSoftwareGl';
import { useBloomStore } from '../store/useBloomStore';
import { buildGardenLayoutV2 } from './terrain';
import { createGardenTexturesV2 } from './textures';
import { GardenTerrain } from './GardenTerrain';
import { WaterAndStreams } from './WaterAndStreams';
import { JapaneseVillage } from './JapaneseVillage';
import { GardenFlora } from './GardenFlora';
import { Ecosystem } from './Ecosystem';
import { DistantMountains } from './DistantMountains';
import { ProceduralDetails } from './ProceduralDetails';
import { LIGHTING_CONFIG } from './lightingConfig';
import { computeCameraFraming } from './layout';
import { computeBreakMood, computeSeasonalMood } from './mood';
import {
  type GardenSeason,
  getSeasonEffectiveWeather,
} from './seasons';
import { ContactShadows, MistRibbons, SelectiveBloom } from './AtmosphereFX';
import { GardenEvents } from './GardenEvents';
import { WeatherFX } from './WeatherFX';
import { SunLensFlare } from './SunLensFlare';
import { DEV_PREVIEW_CONFIG } from '../utils/previewConfig';
import { captureGardenTopDown } from './topDownCapture';
import { registerTopDownCaptureHandler } from '../utils/topDownBridge';
import { LivingGardenProps } from './LivingGardenProps';
import { LivingGardenModels } from './LivingGardenModels';

import { WeatherMode } from '../utils/timerMath';
import {
  composePostcardCanvas,
  computeExportPixelRatio,
  downloadCanvasAsPng,
  formatPostcardFilename,
  type PostcardExportResult,
  type PostcardOptions,
} from '../utils/postcardExport';
import { compressCanvasToThumbnail, type ThumbnailResult } from '../utils/journalThumbnail';

interface GardenSceneProps {
  gardenSeed: number;
  completedCount: number;
  step1Done: boolean;
  step2Done: boolean;
  step3Done: boolean;
  finaleActive: boolean;
  reducedMotion: boolean;
  isSoftGl: boolean;
  quality: QualityTier;
  isRunning: boolean;
  isBreakMode?: boolean;
  weather?: WeatherMode;
  season?: GardenSeason;
  forcedProgress?: number;
  exportPostcardRef?: React.MutableRefObject<((options: PostcardOptions) => Promise<PostcardExportResult>) | null>;
  captureThumbnailRef?: React.MutableRefObject<(() => ThumbnailResult | null) | null>;
  onAutoDowngrade?: () => void;
}

/**
 * Fixed-angle sweeping Japanese valley vista with responsive viewport framing.
 * No automatic rotation, no automatic zoom, no floating island bobbing.
 */
export function GardenScene({
  gardenSeed,
  completedCount,
  step1Done,
  step2Done,
  step3Done,
  finaleActive,
  reducedMotion,
  isSoftGl,
  quality,
  isRunning,
  isBreakMode = false,
  weather = 'clear',
  season = 'spring',
  forcedProgress,
  exportPostcardRef,
  captureThumbnailRef,
  onAutoDowngrade,
}: GardenSceneProps) {
  const effectiveSeason: GardenSeason = DEV_PREVIEW_CONFIG?.season ?? season;
  const effectiveWeather: WeatherMode = getSeasonEffectiveWeather(
    effectiveSeason,
    DEV_PREVIEW_CONFIG?.weather ?? weather,
  );
  const { gl, scene, camera, size, invalidate } = useThree();
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const forcedProgressRef = useRef<number | undefined>(forcedProgress);
  useEffect(() => {
    forcedProgressRef.current = forcedProgress;
    if (typeof forcedProgress === 'number') {
      growthRef.current = forcedProgress;
    }
    invalidate();
  }, [forcedProgress, invalidate]);
  const growthRef = useRef<number>(
    typeof forcedProgress === 'number' ? forcedProgress : useBloomStore.getState().gardenProgress,
  );
  const pollinationPulsesRef = useRef<Map<number, number>>(new Map());
  const petalRippleQueueRef = useRef<{ x: number; z: number }[]>([]);
  const castShadow = quality !== 'low' && !isSoftGl;
  const elapsedSecRef = useRef(0);
  const finaleTimeRef = useRef(0);
  const startTransRef = useRef(0);
  const prevRunningRef = useRef(isRunning);
  const bloomBoostRef = useRef(0);
  const fpsRef = useRef(60);

  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const bgColorRef = useRef<THREE.Color>(null);
  const initMood = useMemo(() => computeSeasonalMood(0, 'spring'), []);
  const layout = useMemo(() => buildGardenLayoutV2(gardenSeed, quality), [gardenSeed, quality]);

  const textures = useMemo(() => {
    const maxAniso = quality === 'low' ? 1 : (gl.capabilities?.getMaxAnisotropy?.() ?? 4);
    return createGardenTexturesV2(maxAniso);
  }, [gl, quality]);

  useEffect(() => {
    return () => textures.dispose();
  }, [textures]);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new RoomEnvironment();
    const envTarget = pmrem.fromScene(envScene, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = initMood.environmentIntensity;
    scene.fog = new THREE.Fog(initMood.fogColor, initMood.fogNear, initMood.fogFar);
    return () => {
      scene.environment = null;
      envScene.dispose();
      envTarget.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  // Expose lightweight runtime metrics for automated leak/performance verification
  useEffect(() => {
    const w = window as unknown as {
      __BLOOMTIME_STATS__?: () => {
        geometries: number;
        textures: number;
        calls: number;
        triangles: number;
        fps: number;
        pixelRatio: number;
      };
    };
    w.__BLOOMTIME_STATS__ = () => ({
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      fps: Math.round(fpsRef.current),
      pixelRatio: gl.getPixelRatio(),
    });
    return () => {
      delete w.__BLOOMTIME_STATS__;
    };
  }, [gl]);

  // Capability-capped high-resolution postcard capture restoring renderer size,
  // pixelRatio, viewport, and scissor cleanly in finally without resizing CSS layout.
  useEffect(() => {
    if (!exportPostcardRef) return;
    exportPostcardRef.current = async (options: PostcardOptions): Promise<PostcardExportResult> => {
      const prevRatio = gl.getPixelRatio();
      const prevW = size.width;
      const prevH = size.height;
      const prevTarget = gl.getRenderTarget();
      const prevScissorTest = gl.getScissorTest();
      const maxTex = gl.capabilities?.maxTextureSize ?? 4096;
      const targetRatio = computeExportPixelRatio(prevW, prevH, quality, isSoftGl, maxTex);
      const filename = formatPostcardFilename(options.date ?? new Date());
      try {
        gl.setRenderTarget(null);
        gl.setScissorTest(false);
        gl.setPixelRatio(targetRatio);
        gl.setSize(prevW, prevH, false);
        gl.render(scene, camera);

        const composed = composePostcardCanvas(gl.domElement, options);
        const ok = await downloadCanvasAsPng(composed, filename);
        if (!ok) {
          return {
            ok: false,
            message: "Your postcard couldn't be created. Please try again.",
          };
        }
        return {
          ok: true,
          filename,
          width: composed.width,
          height: composed.height,
          message: 'Your garden is ready to save.',
        };
      } catch {
        return {
          ok: false,
          message: "Your postcard couldn't be created. Please try again.",
        };
      } finally {
        gl.setRenderTarget(prevTarget);
        gl.setScissorTest(prevScissorTest);
        gl.setPixelRatio(prevRatio);
        gl.setSize(prevW, prevH, false);
        gl.render(scene, camera);
        invalidate();
      }
    };
    return () => {
      if (exportPostcardRef) exportPostcardRef.current = null;
    };
  }, [exportPostcardRef, gl, scene, camera, size.width, size.height, quality, isSoftGl, invalidate]);

  // Lightweight compressed thumbnail capture using the live scene (zero resize, zero extra context)
  useEffect(() => {
    if (!captureThumbnailRef) return;
    captureThumbnailRef.current = (): ThumbnailResult | null => {
      const prevTarget = gl.getRenderTarget();
      const prevScissorTest = gl.getScissorTest();
      try {
        gl.setRenderTarget(null);
        gl.setScissorTest(false);
        gl.render(scene, camera);
        return compressCanvasToThumbnail(gl.domElement, 420, 0.72);
      } catch {
        return null;
      } finally {
        gl.setRenderTarget(prevTarget);
        gl.setScissorTest(prevScissorTest);
      }
    };
    return () => {
      if (captureThumbnailRef) captureThumbnailRef.current = null;
    };
  }, [captureThumbnailRef, gl, scene, camera]);

  // Register cached orthographic top-down capture reusing the live Three.js scene
  // (zero extra WebGL context, zero duplicated geometry, zero extra shadow maps).
  useEffect(() => {
    const handler = (req: Parameters<typeof captureGardenTopDown>[3]) => {
      // captureGardenTopDown restores renderer state and immediately re-renders
      // the main camera before returning, so no extra invalidate() pass is needed.
      return captureGardenTopDown(gl, scene, camera, req);
    };
    registerTopDownCaptureHandler(handler);
    return () => {
      registerTopDownCaptureHandler(null);
    };
  }, [gl, scene, camera]);

  const camBaseRef = useRef({ px: 0.25, py: 4.15, pz: 16, tx: 0.15, ty: 0.72, tz: -3.9 });
  const pointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (reducedMotion) return;
      pointerRef.current.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      pointerRef.current.y = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [reducedMotion]);

  // Fixed sweeping vista framing mathematically fitted around UI chrome
  useEffect(() => {
    const framing = computeCameraFraming(size.width, size.height);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = framing.fov;
    }
    camBaseRef.current = {
      px: framing.position[0],
      py: framing.position[1],
      pz: framing.position[2],
      tx: framing.target[0],
      ty: framing.target[1],
      tz: framing.target[2],
    };
    camera.position.set(framing.position[0], framing.position[1], framing.position[2]);
    camera.lookAt(framing.target[0], framing.target[1], framing.target[2]);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, invalidate]);

  // Wake software-GL invalidation immediately when progress changes while staying decoupled from React state
  useEffect(() => {
    const unsub = useBloomStore.subscribe((state, prev) => {
      if (state.gardenProgress !== prev.gardenProgress) {
        if (reducedMotion || Math.abs(state.gardenProgress - growthRef.current) > 0.45) {
          growthRef.current = state.gardenProgress;
        }
        invalidate();
      }
    });
    return unsub;
  }, [reducedMotion, invalidate]);

  // Paced software-WebGL invalidation loop; pauses completely in hidden tabs
  useEffect(() => {
    if (!isSoftGl) return;
    let alive = true;
    let timerId = 0;

    const scheduleNext = () => {
      if (!alive || document.hidden) return;
      const webgl = gl.getContext() as WebGL2RenderingContext;
      const canFence = typeof webgl?.fenceSync === 'function';
      if (canFence) {
        const sync = webgl.fenceSync(webgl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        webgl.flush();
        const poll = () => {
          if (!alive) {
            if (sync) webgl.deleteSync(sync);
            return;
          }
          const st = sync ? webgl.getSyncParameter(sync, webgl.SYNC_STATUS) : webgl.SIGNALED;
          if (st === webgl.UNSIGNALED) {
            timerId = window.setTimeout(poll, 8);
          } else {
            if (sync) webgl.deleteSync(sync);
            timerId = window.setTimeout(() => {
              if (!alive || document.hidden) return;
              invalidate();
              scheduleNext();
            }, 240);
          }
        };
        timerId = window.setTimeout(poll, 8);
      } else {
        timerId = window.setTimeout(() => {
          if (!alive || document.hidden) return;
          invalidate();
          scheduleNext();
        }, 120);
      }
    };

    const onVisibility = () => {
      if (!document.hidden && alive) {
        window.clearTimeout(timerId);
        invalidate();
        scheduleNext();
      } else {
        window.clearTimeout(timerId);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      invalidate();
      scheduleNext();
    }
    return () => {
      alive = false;
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isSoftGl, gl, invalidate]);

  const fillLightRef = useRef<THREE.DirectionalLight>(null);
  const sunDirTmp = useMemo(() => LIGHTING_CONFIG.sunDirection.clone(), []);
  const lastLightRef = useRef({
    keyColor: '',
    fillColor: '',
    hemiSky: '',
    hemiGround: '',
    fogColor: '',
    sunElev: -1,
    brk: false,
    season: 'spring' as GardenSeason,
  });

  const perfRef = useRef({
    warmup: 45,
    emaDelta: 1 / 60,
    slowAccum: 0,
    fastAccum: 0,
    dprScale: 1,
    downgraded: false,
  });

  useEffect(() => {
    perfRef.current.slowAccum = 0;
    perfRef.current.fastAccum = 0;
    perfRef.current.warmup = 35;
    perfRef.current.dprScale = 1;
    perfRef.current.downgraded = false;
  }, [quality]);

  useFrame((_, rawDelta) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const dt = Math.min(rawDelta, 0.25);
    elapsedSecRef.current += dt;

    const targetProgress =
      typeof forcedProgressRef.current === 'number'
        ? forcedProgressRef.current
        : useBloomStore.getState().gardenProgress;
    if (reducedMotion || Math.abs(targetProgress - growthRef.current) > 0.5) {
      growthRef.current = targetProgress;
    } else {
      growthRef.current = THREE.MathUtils.damp(growthRef.current, targetProgress, 4.2, dt);
    }

    const p = growthRef.current;
    const breakActive = isBreakMode || DEV_PREVIEW_CONFIG?.mode === 'break';
    const m = breakActive ? computeBreakMood() : computeSeasonalMood(p, effectiveSeason);

    // Track 2s gentle push-in transition when starting focus
    if (isRunning && !prevRunningRef.current && !reducedMotion && !DEV_PREVIEW_CONFIG) {
      startTransRef.current = 0.001;
    }
    prevRunningRef.current = isRunning;
    if (startTransRef.current > 0 && startTransRef.current < 2.0) {
      startTransRef.current = Math.min(2.0, startTransRef.current + dt);
    }

    // Advance smooth completion finale glow & gentle warm lift (~5.2s reveal)
    const previewFinish = DEV_PREVIEW_CONFIG?.cameraPreset === 'finish';
    if (finaleActive || previewFinish) {
      finaleTimeRef.current = previewFinish ? 2.6 : Math.min(5.6, finaleTimeRef.current + dt);
      bloomBoostRef.current = previewFinish
        ? 0.45
        : reducedMotion
          ? 0.25
          : Math.sin(Math.min(1, finaleTimeRef.current / 5.2) * Math.PI);
    } else {
      finaleTimeRef.current = 0;
      bloomBoostRef.current = THREE.MathUtils.damp(bloomBoostRef.current, 0, 3.0, dt);
    }

    const finaleBoost = bloomBoostRef.current;

    const ll = lastLightRef.current;
    if (keyLightRef.current) {
      if (ll.keyColor !== m.keyColor) {
        ll.keyColor = m.keyColor;
        keyLightRef.current.color.set(m.keyColor);
      }
      if (
        ll.brk !== breakActive ||
        ll.season !== effectiveSeason ||
        Math.abs(ll.sunElev - m.sunElevation) > 0.0001
      ) {
        ll.brk = breakActive;
        ll.season = effectiveSeason;
        ll.sunElev = m.sunElevation;
        sunDirTmp
          .set(
            breakActive ? -0.14 : LIGHTING_CONFIG.sunDirection.x,
            Math.max(0.06, m.sunElevation),
            LIGHTING_CONFIG.sunDirection.z,
          )
          .normalize();
        keyLightRef.current.position.copy(sunDirTmp).multiplyScalar(LIGHTING_CONFIG.sunLightDistance);
        keyLightRef.current.position.y += 3.2;
      }
      keyLightRef.current.intensity = m.keyIntensity + finaleBoost * 0.28;
    }
    if (fillLightRef.current) {
      if (ll.fillColor !== m.fillColor) {
        ll.fillColor = m.fillColor;
        fillLightRef.current.color.set(m.fillColor);
      }
      fillLightRef.current.intensity = m.fillIntensity;
    }
    if (hemiLightRef.current) {
      if (ll.hemiSky !== m.hemiSky) {
        ll.hemiSky = m.hemiSky;
        hemiLightRef.current.color.set(m.hemiSky);
      }
      if (ll.hemiGround !== m.hemiGround) {
        ll.hemiGround = m.hemiGround;
        hemiLightRef.current.groundColor.set(m.hemiGround);
      }
      hemiLightRef.current.intensity = m.hemiIntensity;
    }
    const fogChanged = ll.fogColor !== m.fogColor;
    if (fogChanged) ll.fogColor = m.fogColor;
    if (scene.fog instanceof THREE.Fog) {
      if (fogChanged) scene.fog.color.set(m.fogColor);
      const distExtra = Math.max(0, camBaseRef.current.pz - 16.5);
      scene.fog.near = m.fogNear + distExtra * 0.92;
      scene.fog.far = m.fogFar + distExtra * 1.15;
    }
    if (bgColorRef.current && fogChanged) {
      bgColorRef.current.set(m.fogColor);
    }
    gl.toneMappingExposure = m.exposure + finaleBoost * 0.08;
    scene.environmentIntensity = m.environmentIntensity;

    // Choreographed camera: 3s opening settle, 2s start push-in, 10s finish valley pullback
    const cb = camBaseRef.current;
    const finishT = previewFinish
      ? 1.0
      : finaleActive
        ? Math.min(1, finaleTimeRef.current / 8.5)
        : 0;
    const finishEase = finishT * finishT * (3 - 2 * finishT);
    const finishPullZ = finishEase * 5.2;
    const finishRiseY = finishEase * 2.25;
    const finishLookY = finishEase * 0.35;

    if (reducedMotion || isSoftGl) {
      camera.position.set(cb.px, cb.py + finishRiseY, cb.pz + finishPullZ);
      camera.lookAt(cb.tx, cb.ty + finishLookY, cb.tz);
    } else {
      const t = elapsedSecRef.current;
      // Subtle 3s opening arrival settle (skipped under preview harness)
      const openFrac = DEV_PREVIEW_CONFIG ? 1 : Math.min(1, t / 3.0);
      const openEase = 1 - Math.pow(1 - openFrac, 3);
      const openLiftY = (1 - openEase) * 0.45;
      const openPullZ = (1 - openEase) * 1.0;

      // Subtle 2s forward ease when starting a focus session
      const startFrac = startTransRef.current > 0 ? startTransRef.current / 2.0 : 0;
      const startPush = startFrac > 0 ? Math.sin(startFrac * Math.PI * 0.5) * 0.48 : 0;

      const goalX = cb.px + Math.sin(t * 0.14) * 0.22 + pointerRef.current.x * 0.28;
      const goalY = cb.py + openLiftY + finishRiseY + Math.sin(t * 0.11 + 1.2) * 0.08 - pointerRef.current.y * 0.14;
      const goalZ = cb.pz + openPullZ - startPush + finishPullZ;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, goalX, 2.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, goalY, 2.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, goalZ, 2.2, dt);
      camera.lookAt(cb.tx, cb.ty + finishLookY, cb.tz);
    }

    // Track smoothed FPS & adaptive DPR scaling (tier step-down defers until session ends)
    const perf = perfRef.current;
    if (perf.warmup > 0) {
      perf.warmup--;
      return;
    }
    perf.emaDelta = perf.emaDelta * 0.92 + dt * 0.08;
    fpsRef.current = perf.emaDelta > 0.0001 ? 1 / perf.emaDelta : 60;

    if (isSoftGl) return;

    // Sustained drop below ~42 FPS (>23.8ms/frame) reduces DPR immediately; tier changes wait until between sessions.
    // Sustained headroom above ~55 FPS (<18.2ms/frame) gently restores DPR after 8s to avoid oscillation.
    const baseDpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.75 : quality === 'medium' ? 1.35 : 1);
    if (perf.emaDelta > 0.0238) {
      perf.fastAccum = 0;
      perf.slowAccum += dt;
      if (perf.slowAccum > 2.4) {
        perf.slowAccum = 0;
        if (perf.dprScale > 0.78) {
          perf.dprScale = perf.dprScale > 0.9 ? 0.85 : 0.75;
          gl.setPixelRatio(Math.max(1, Math.round(baseDpr * perf.dprScale * 100) / 100));
        } else if (!perf.downgraded && quality !== 'low' && !isRunning && onAutoDowngrade) {
          perf.downgraded = true;
          onAutoDowngrade();
        }
      }
    } else {
      if (perf.slowAccum > 0) {
        perf.slowAccum = Math.max(0, perf.slowAccum - dt * 0.5);
      }
      if (perf.dprScale < 1 && perf.emaDelta < 0.0182) {
        perf.fastAccum += dt;
        if (perf.fastAccum > 8.0) {
          perf.fastAccum = 0;
          perf.dprScale = perf.dprScale < 0.8 ? 0.85 : 1;
          gl.setPixelRatio(Math.max(1, Math.round(baseDpr * perf.dprScale * 100) / 100));
        }
      } else if (perf.fastAccum > 0) {
        perf.fastAccum = Math.max(0, perf.fastAccum - dt * 0.5);
      }
    }
  });

  const shadowMapRes = quality === 'high' ? 1024 : 512;

  return (
    <>
      <color ref={bgColorRef} attach="background" args={[initMood.fogColor]} />

      <hemisphereLight
        ref={hemiLightRef}
        args={[initMood.hemiSky, initMood.hemiGround, initMood.hemiIntensity]}
      />
      <directionalLight
        ref={keyLightRef}
        position={[
          LIGHTING_CONFIG.sunDirection.x * LIGHTING_CONFIG.sunLightDistance,
          4.2,
          LIGHTING_CONFIG.sunDirection.z * LIGHTING_CONFIG.sunLightDistance,
        ]}
        intensity={initMood.keyIntensity}
        color={initMood.keyColor}
        castShadow={castShadow}
        shadow-mapSize-width={shadowMapRes}
        shadow-mapSize-height={shadowMapRes}
        shadow-camera-left={-10.5}
        shadow-camera-right={10.5}
        shadow-camera-top={9.5}
        shadow-camera-bottom={-9.5}
        shadow-camera-near={4}
        shadow-camera-far={48}
        shadow-bias={-0.00035}
        shadow-normalBias={0.024}
        shadow-radius={3.5}
      />
      <directionalLight
        ref={fillLightRef}
        position={LIGHTING_CONFIG.fillLight.position}
        intensity={initMood.fillIntensity}
        color={initMood.fillColor}
      />

      <Ecosystem
        plants={layout.plants}
        growthRef={growthRef}
        pollinationPulsesRef={pollinationPulsesRef}
        petalRippleQueueRef={petalRippleQueueRef}
        reducedMotion={reducedMotion}
        quality={quality}
        isBreakMode={isBreakMode || DEV_PREVIEW_CONFIG?.mode === 'break'}
        season={effectiveSeason}
      />

      <DistantMountains
        growthRef={growthRef}
        quality={quality}
        isBreakMode={isBreakMode || DEV_PREVIEW_CONFIG?.mode === 'break'}
        season={effectiveSeason}
      />

      <GardenTerrain
        layout={layout}
        textures={textures}
        growthRef={growthRef}
        step1Done={step1Done}
        step2Done={step2Done}
        step3Done={step3Done}
        quality={quality}
        season={effectiveSeason}
      />

      <WaterAndStreams
        layout={layout}
        growthRef={growthRef}
        step3Done={step3Done}
        reducedMotion={reducedMotion}
        castShadow={castShadow}
        isBreakMode={isBreakMode || DEV_PREVIEW_CONFIG?.mode === 'break'}
        quality={quality}
        weather={effectiveWeather}
        gardenSeed={gardenSeed}
        petalRippleQueueRef={petalRippleQueueRef}
        season={effectiveSeason}
      />

      <JapaneseVillage
        textures={textures}
        growthRef={growthRef}
        step1Done={step1Done}
        step2Done={step2Done}
        step3Done={step3Done}
        reducedMotion={reducedMotion}
        castShadow={castShadow}
        isBreakMode={isBreakMode || DEV_PREVIEW_CONFIG?.mode === 'break'}
        season={effectiveSeason}
      />

      <GardenFlora
        layout={layout}
        textures={textures}
        growthRef={growthRef}
        pollinationPulsesRef={pollinationPulsesRef}
        quality={quality}
        season={effectiveSeason}
      />

      <ProceduralDetails
        textures={textures}
        growthRef={growthRef}
        reducedMotion={reducedMotion}
        quality={quality}
        castShadow={castShadow}
      />

      <LivingGardenProps
        textures={textures}
        gardenSeed={gardenSeed}
        growthRef={growthRef}
        reducedMotion={reducedMotion}
        quality={quality}
        castShadow={castShadow}
        isBreakMode={isBreakMode || DEV_PREVIEW_CONFIG?.mode === 'break'}
        weather={effectiveWeather}
        season={effectiveSeason}
      />

      <LivingGardenModels
        gardenSeed={gardenSeed}
        growthRef={growthRef}
        reducedMotion={reducedMotion}
        quality={quality}
        castShadow={castShadow}
        isBreakMode={isBreakMode || DEV_PREVIEW_CONFIG?.mode === 'break'}
      />

      <ContactShadows />
      <MistRibbons
        growthRef={growthRef}
        elapsedSecRef={elapsedSecRef}
        reducedMotion={reducedMotion}
        season={effectiveSeason}
      />
      <WeatherFX
        weather={effectiveWeather}
        growthRef={growthRef}
        reducedMotion={reducedMotion}
        quality={quality}
        isBreakMode={isBreakMode || DEV_PREVIEW_CONFIG?.mode === 'break'}
      />
      <GardenEvents
        gardenSeed={gardenSeed}
        completedCount={completedCount}
        step1Done={step1Done}
        step2Done={step2Done}
        step3Done={step3Done}
        growthRef={growthRef}
        finaleTimeRef={finaleTimeRef}
        elapsedSecRef={elapsedSecRef}
        reducedMotion={reducedMotion}
      />
      <SunLensFlare
        growthRef={growthRef}
        bloomBoostRef={bloomBoostRef}
        weather={effectiveWeather}
        isBreakMode={isBreakMode || DEV_PREVIEW_CONFIG?.mode === 'break'}
        season={effectiveSeason}
      />
      <SelectiveBloom enabled={quality === 'high' && !isSoftGl} bloomBoostRef={bloomBoostRef} />
    </>
  );
}
