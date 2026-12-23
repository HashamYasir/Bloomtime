import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { QualityTier } from '../utils/detectSoftwareGl';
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

interface GardenSceneProps {
  progress: number;
  gardenSeed: number;
  completedSteps: number;
  reducedMotion: boolean;
  isSoftGl: boolean;
  quality: QualityTier;
  onAutoDowngrade?: () => void;
}

/**
 * Fixed-angle sweeping Japanese valley vista with responsive viewport framing.
 * No automatic rotation, no automatic zoom, no floating island bobbing.
 */
export function GardenScene({
  progress,
  gardenSeed,
  completedSteps,
  reducedMotion,
  isSoftGl,
  quality,
  onAutoDowngrade,
}: GardenSceneProps) {
  const { gl, scene, camera, size, invalidate } = useThree();
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const growthRef = useRef<number>(progress);
  const tweenObjRef = useRef({ value: progress });
  const pollinationPulsesRef = useRef<Map<number, number>>(new Map());
  const castShadow = quality !== 'low' && !isSoftGl;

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
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = LIGHTING_CONFIG.environmentIntensity;
    scene.fog = new THREE.Fog(
      LIGHTING_CONFIG.fog.colorMorning,
      LIGHTING_CONFIG.fog.near,
      LIGHTING_CONFIG.fog.far,
    );
    return () => {
      scene.environment = null;
      envTarget.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  // Fixed sweeping vista framing across desktop, ultrawide, tablet, portrait & landscape phones
  useEffect(() => {
    const aspect = Math.max(0.4, size.width / Math.max(1, size.height));
    const isPortrait = aspect < 0.85;
    const isShortLandscape = size.height < 520 && aspect > 1.35;

    const camX = isShortLandscape ? 0.8 : isPortrait ? 0.25 : 0.35;
    const camY = isPortrait ? 4.65 : isShortLandscape ? 3.1 : 3.65;
    const camZ = isPortrait
      ? 18.8
      : isShortLandscape
        ? 13.2
        : aspect > 1.9
          ? 12.8
          : 13.8;

    const targetX = isPortrait ? 0.15 : 0;
    const targetY = isPortrait ? 0.15 : isShortLandscape ? 1.15 : 1.35;
    const targetZ = isPortrait ? -1.8 : isShortLandscape ? -3.5 : -3.6;

    camera.position.set(camX, camY, camZ);
    camera.lookAt(targetX, targetY, targetZ);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, invalidate]);

  useEffect(() => {
    if (reducedMotion || Math.abs(progress - growthRef.current) > 0.6) {
      gsap.killTweensOf(tweenObjRef.current);
      tweenObjRef.current.value = progress;
      growthRef.current = progress;
      invalidate();
      return;
    }
    const tween = gsap.to(tweenObjRef.current, {
      value: progress,
      duration: 0.75,
      ease: 'power2.out',
      onUpdate: () => {
        growthRef.current = tweenObjRef.current.value;
        invalidate();
      },
    });
    return () => {
      tween.kill();
    };
  }, [progress, reducedMotion, invalidate]);

  // Paced software-WebGL invalidation loop so SwiftShader renders reliably without stalls
  useEffect(() => {
    if (!isSoftGl) return;
    let alive = true;
    let timerId = 0;

    const scheduleNext = () => {
      if (!alive) return;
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
              if (!alive) return;
              invalidate();
              scheduleNext();
            }, 240);
          }
        };
        timerId = window.setTimeout(poll, 8);
      } else {
        timerId = window.setTimeout(() => {
          if (!alive) return;
          invalidate();
          scheduleNext();
        }, 120);
      }
    };

    invalidate();
    scheduleNext();
    return () => {
      alive = false;
      window.clearTimeout(timerId);
    };
  }, [isSoftGl, gl, invalidate]);

  const sunM = useMemo(() => new THREE.Color(LIGHTING_CONFIG.keyLight.colorMorning), []);
  const sunB = useMemo(() => new THREE.Color(LIGHTING_CONFIG.keyLight.colorBloom), []);
  const fillM = useMemo(() => new THREE.Color(LIGHTING_CONFIG.fillLight.colorMorning), []);
  const fillB = useMemo(() => new THREE.Color(LIGHTING_CONFIG.fillLight.colorBloom), []);
  const fogM = useMemo(() => new THREE.Color(LIGHTING_CONFIG.fog.colorMorning), []);
  const fogB = useMemo(() => new THREE.Color(LIGHTING_CONFIG.fog.colorBloom), []);
  const fillLightRef = useRef<THREE.DirectionalLight>(null);
  const sunBasePos = useMemo(
    () => LIGHTING_CONFIG.sunDirection.clone().multiplyScalar(LIGHTING_CONFIG.sunLightDistance),
    [],
  );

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
    const p = growthRef.current;
    if (keyLightRef.current) {
      keyLightRef.current.color.copy(sunM).lerp(sunB, p);
      // Keep primary sunlight strictly aligned with the visible horizon sun direction
      keyLightRef.current.position.set(
        sunBasePos.x,
        sunBasePos.y + 3.2 - p * 0.9,
        sunBasePos.z,
      );
      keyLightRef.current.intensity = THREE.MathUtils.lerp(
        LIGHTING_CONFIG.keyLight.intensityMorning,
        LIGHTING_CONFIG.keyLight.intensityBloom,
        p,
      );
    }
    if (fillLightRef.current) {
      fillLightRef.current.color.copy(fillM).lerp(fillB, p);
      fillLightRef.current.intensity = THREE.MathUtils.lerp(
        LIGHTING_CONFIG.fillLight.intensityMorning,
        LIGHTING_CONFIG.fillLight.intensityBloom,
        p,
      );
    }
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(fogM).lerp(fogB, p);
    }

    // Adaptive 60 FPS frame-time monitor (skipped on software GL or hidden tabs)
    if (isSoftGl || typeof document === 'undefined' || document.hidden) return;
    const perf = perfRef.current;
    if (perf.warmup > 0) {
      perf.warmup--;
      return;
    }
    const dt = Math.min(rawDelta, 0.25);
    perf.emaDelta = perf.emaDelta * 0.92 + dt * 0.08;

    // Sustained drop below ~42 FPS (>23.8ms/frame) triggers graceful DPR scaling then tier step-down
    if (perf.emaDelta > 0.0238) {
      perf.slowAccum += dt;
      if (perf.slowAccum > 2.4) {
        perf.slowAccum = 0;
        const baseDpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.75 : quality === 'medium' ? 1.35 : 1);
        if (perf.dprScale > 0.78) {
          perf.dprScale = perf.dprScale > 0.9 ? 0.85 : 0.75;
          gl.setPixelRatio(Math.max(1, Math.round(baseDpr * perf.dprScale * 100) / 100));
        } else if (!perf.downgraded && quality !== 'low' && onAutoDowngrade) {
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
      <color attach="background" args={[LIGHTING_CONFIG.fog.colorMorning]} />

      <hemisphereLight
        args={[
          LIGHTING_CONFIG.hemiLight.skyColor,
          LIGHTING_CONFIG.hemiLight.groundColor,
          LIGHTING_CONFIG.hemiLight.intensity,
        ]}
      />
      <directionalLight
        ref={keyLightRef}
        position={[sunBasePos.x, sunBasePos.y + 3.2, sunBasePos.z]}
        intensity={LIGHTING_CONFIG.keyLight.intensityMorning}
        color={LIGHTING_CONFIG.keyLight.colorMorning}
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
        intensity={LIGHTING_CONFIG.fillLight.intensityMorning}
        color={LIGHTING_CONFIG.fillLight.colorMorning}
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
    </>
  );
}
