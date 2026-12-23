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
import { computeMood } from './mood';
import { ContactShadows, MistRibbons, SelectiveBloom } from './AtmosphereFX';
import { GardenEvents } from './GardenEvents';

interface GardenSceneProps {
  gardenSeed: number;
  completedCount: number;
  completedSteps: number;
  finaleActive: boolean;
  reducedMotion: boolean;
  isSoftGl: boolean;
  quality: QualityTier;
  isRunning: boolean;
  onAutoDowngrade?: () => void;
}

/**
 * Fixed-angle sweeping Japanese valley vista with responsive viewport framing.
 * No automatic rotation, no automatic zoom, no floating island bobbing.
 */
export function GardenScene({
  gardenSeed,
  completedCount,
  completedSteps,
  finaleActive,
  reducedMotion,
  isSoftGl,
  quality,
  isRunning,
  onAutoDowngrade,
}: GardenSceneProps) {
  const { gl, scene, camera, size, invalidate } = useThree();
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const growthRef = useRef<number>(useBloomStore.getState().gardenProgress);
  const pollinationPulsesRef = useRef<Map<number, number>>(new Map());
  const castShadow = quality !== 'low' && !isSoftGl;
  const elapsedSecRef = useRef(0);
  const finaleTimeRef = useRef(0);
  const bloomBoostRef = useRef(0);
  const fpsRef = useRef(60);

  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const bgColorRef = useRef<THREE.Color>(null);
  const initMood = useMemo(() => computeMood(0), []);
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

  const perfRef = useRef({
    warmup: 45,
    emaDelta: 1 / 60,
    slowAccum: 0,
    dprScale: 1,
    downgraded: false,
  });

  useEffect(() => {
    perfRef.current.slowAccum = 0;
    perfRef.current.warmup = 35;
    perfRef.current.dprScale = 1;
    perfRef.current.downgraded = false;
  }, [quality]);

  useFrame((_, rawDelta) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const dt = Math.min(rawDelta, 0.25);
    elapsedSecRef.current += dt;

    const targetProgress = useBloomStore.getState().gardenProgress;
    if (reducedMotion || Math.abs(targetProgress - growthRef.current) > 0.5) {
      growthRef.current = targetProgress;
    } else {
      growthRef.current = THREE.MathUtils.damp(growthRef.current, targetProgress, 4.2, dt);
    }

    const p = growthRef.current;
    const m = computeMood(p);

    // Advance smooth 6.5s completion finale glow & pulse
    if (finaleActive) {
      finaleTimeRef.current = Math.min(7.5, finaleTimeRef.current + dt);
      bloomBoostRef.current = Math.sin(Math.min(1, finaleTimeRef.current / 6.5) * Math.PI);
    } else {
      finaleTimeRef.current = 0;
      bloomBoostRef.current = THREE.MathUtils.damp(bloomBoostRef.current, 0, 3.0, dt);
    }

    const finaleBoost = bloomBoostRef.current;

    if (keyLightRef.current) {
      keyLightRef.current.color.set(m.keyColor);
      sunDirTmp.set(LIGHTING_CONFIG.sunDirection.x, Math.max(0.06, m.sunElevation), LIGHTING_CONFIG.sunDirection.z).normalize();
      keyLightRef.current.position.copy(sunDirTmp).multiplyScalar(LIGHTING_CONFIG.sunLightDistance);
      keyLightRef.current.position.y += 3.2;
      keyLightRef.current.intensity = m.keyIntensity + finaleBoost * 0.28;
    }
    if (fillLightRef.current) {
      fillLightRef.current.color.set(m.fillColor);
      fillLightRef.current.intensity = m.fillIntensity;
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.color.set(m.hemiSky);
      hemiLightRef.current.groundColor.set(m.hemiGround);
      hemiLightRef.current.intensity = m.hemiIntensity;
    }
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.set(m.fogColor);
      scene.fog.near = m.fogNear;
      scene.fog.far = m.fogFar;
    }
    if (bgColorRef.current) {
      bgColorRef.current.set(m.fogColor);
    }
    gl.toneMappingExposure = m.exposure + finaleBoost * 0.08;
    scene.environmentIntensity = m.environmentIntensity;

    // Gentle living camera drift + pointer parallax (strictly off under reducedMotion)
    const cb = camBaseRef.current;
    if (reducedMotion || isSoftGl) {
      camera.position.set(cb.px, cb.py, cb.pz);
      camera.lookAt(cb.tx, cb.ty, cb.tz);
    } else {
      const t = elapsedSecRef.current;
      const goalX = cb.px + Math.sin(t * 0.14) * 0.22 + pointerRef.current.x * 0.28;
      const goalY = cb.py + Math.sin(t * 0.11 + 1.2) * 0.08 - pointerRef.current.y * 0.14;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, goalX, 2.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, goalY, 2.2, dt);
      camera.position.z = cb.pz;
      camera.lookAt(cb.tx, cb.ty, cb.tz);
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

    // Sustained drop below ~42 FPS (>23.8ms/frame) reduces DPR immediately; tier changes wait until between sessions
    if (perf.emaDelta > 0.0238) {
      perf.slowAccum += dt;
      if (perf.slowAccum > 2.4) {
        perf.slowAccum = 0;
        const baseDpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.75 : quality === 'medium' ? 1.35 : 1);
        if (perf.dprScale > 0.78) {
          perf.dprScale = perf.dprScale > 0.9 ? 0.85 : 0.75;
          gl.setPixelRatio(Math.max(1, Math.round(baseDpr * perf.dprScale * 100) / 100));
        } else if (!perf.downgraded && quality !== 'low' && !isRunning && onAutoDowngrade) {
          perf.downgraded = true;
          onAutoDowngrade();
        }
      }
    } else if (perf.slowAccum > 0) {
      perf.slowAccum = Math.max(0, perf.slowAccum - dt * 0.5);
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
        shadow-camera-left={-11.5}
        shadow-camera-right={11.5}
        shadow-camera-top={11.5}
        shadow-camera-bottom={-11.5}
        shadow-camera-near={1}
        shadow-camera-far={54}
        shadow-bias={-0.0005}
        shadow-normalBias={0.028}
        shadow-radius={3}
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
        reducedMotion={reducedMotion}
        quality={quality}
      />

      <DistantMountains
        growthRef={growthRef}
        quality={quality}
      />

      <GardenTerrain
        layout={layout}
        textures={textures}
        growthRef={growthRef}
        completedSteps={completedSteps}
        quality={quality}
      />

      <WaterAndStreams
        layout={layout}
        growthRef={growthRef}
        completedSteps={completedSteps}
        reducedMotion={reducedMotion}
        castShadow={castShadow}
      />

      <JapaneseVillage
        textures={textures}
        growthRef={growthRef}
        completedSteps={completedSteps}
        reducedMotion={reducedMotion}
        castShadow={castShadow}
      />

      <GardenFlora
        layout={layout}
        textures={textures}
        growthRef={growthRef}
        pollinationPulsesRef={pollinationPulsesRef}
        quality={quality}
      />

      <ProceduralDetails
        textures={textures}
        growthRef={growthRef}
        reducedMotion={reducedMotion}
        quality={quality}
        castShadow={castShadow}
      />

      <ContactShadows />
      <MistRibbons growthRef={growthRef} elapsedSecRef={elapsedSecRef} reducedMotion={reducedMotion} />
      <GardenEvents
        gardenSeed={gardenSeed}
        completedCount={completedCount}
        completedSteps={completedSteps}
        growthRef={growthRef}
        finaleTimeRef={finaleTimeRef}
        elapsedSecRef={elapsedSecRef}
        reducedMotion={reducedMotion}
      />
      <SelectiveBloom enabled={quality === 'high' && !isSoftGl} bloomBoostRef={bloomBoostRef} />
    </>
  );
}
