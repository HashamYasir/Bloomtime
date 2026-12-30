import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QualityTier } from '../utils/detectSoftwareGl';
import { WeatherMode } from '../utils/timerMath';
import { computeGardenGrowth, computeRainPresence, hash01 } from '../utils/growthMath';
import { POND_CENTER, POND_RX, POND_RZ, computeWaterSurfaceY } from './terrain';
import {
  BREAK_RAIN_PRESENCE,
  computeRainVisualEnvelope,
  getWeatherQualityConfig,
} from './weatherConfig';

interface WeatherFXProps {
  weather: WeatherMode;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  quality: QualityTier;
  isBreakMode?: boolean;
}

const _dummy = new THREE.Object3D();

/**
 * Generates a delicate vertically tapered streak texture so raindrops look like
 * soft, translucent falling ribbons rather than hard-edged rectangles.
 */
function createRainStreakTexture(): THREE.CanvasTexture {
  const w = 8;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.28)');
  grad.addColorStop(0.56, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.86, 'rgba(255,255,255,1.0)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft horizontal feathering so thin streaks resist sub-pixel aliasing
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0.0, 'rgba(255,255,255,0.12)');
  hGrad.addColorStop(0.32, 'rgba(255,255,255,0.92)');
  hGrad.addColorStop(0.5, 'rgba(255,255,255,1.0)');
  hGrad.addColorStop(0.68, 'rgba(255,255,255,0.92)');
  hGrad.addColorStop(1.0, 'rgba(255,255,255,0.12)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Calm per-session weather layer:
 * - 'clear': none
 * - 'rain': soft feathered diagonal translucent streaks with natural speed,
 *   width, length, and gentle wind variation + concentric pond rain ripples
 *   that gradually slow down, thin out, and clear as the sun rises
 * - 'snow': gentle drifting snowflakes across the valley
 */
export function WeatherFX({
  weather,
  growthRef,
  reducedMotion,
  quality,
  isBreakMode = false,
}: WeatherFXProps) {
  const rainMeshRef = useRef<THREE.InstancedMesh>(null);
  const rainMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const snowMeshRef = useRef<THREE.InstancedMesh>(null);
  const rippleInstRef = useRef<THREE.InstancedMesh>(null);
  const rainPhaseRef = useRef(0);
  const ripplePhaseRef = useRef(0);
  const rainCoolCol = useMemo(() => new THREE.Color('#EDF4FA'), []);
  const rainWarmCol = useMemo(() => new THREE.Color('#FBF2E4'), []);

  const { rainCount, snowCount, rippleCount } = getWeatherQualityConfig(quality);

  const rainGeo = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const rainTex = useMemo(() => createRainStreakTexture(), []);
  const snowGeo = useMemo(() => new THREE.SphereGeometry(0.026, 6, 5), []);
  const rippleAssets = useMemo(() => {
    const geo = new THREE.RingGeometry(0.72, 0.94, 24);
    geo.rotateX(-Math.PI / 2);
    const opacities = new Float32Array(rippleCount);
    const opacityAttr = new THREE.InstancedBufferAttribute(opacities, 1);
    opacityAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aOpacity', opacityAttr);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(isBreakMode ? '#C8DCF6' : '#EEF6F8') },
      },
      vertexShader: `
        attribute float aOpacity;
        varying float vOpacity;
        void main() {
          vOpacity = aOpacity;
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vOpacity;
        void main() {
          if (vOpacity <= 0.002) discard;
          gl_FragColor = vec4(uColor, vOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return { geo, opacities, opacityAttr, mat };
  }, [rippleCount, isBreakMode]);

  useEffect(() => {
    return () => {
      rainGeo.dispose();
      rainTex.dispose();
      snowGeo.dispose();
    };
  }, [rainGeo, rainTex, snowGeo]);

  useEffect(() => {
    return () => {
      rippleAssets.geo.dispose();
      rippleAssets.mat.dispose();
    };
  }, [rippleAssets]);

  const rainSeeds = useMemo(
    () =>
      Array.from({ length: rainCount }, (_, i) => {
        const h1 = hash01(i * 12.9898 + 1.7);
        const h2 = hash01(i * 78.233 + 3.1);
        const h3 = hash01(i * 45.164 + 5.3);
        const h4 = hash01(i * 93.719 + 8.9);
        const depthBias = h2 < 0.78 ? h2 / 0.78 : (h2 - 0.78) / 0.22;
        // Favor midground band across pagoda, bridge, lake, and trees; stay >= 5.3m from camera
        const z = h2 < 0.78 ? -8.5 + depthBias * 16.5 : -12.5 + depthBias * 4.5;
        const speed = 9.2 + h3 * 4.8;
        return {
          x: (h1 - 0.5) * 24,
          z,
          yOff: h4 * 11,
          speed,
          width: 0.017 + h3 * 0.008,
          length: 0.52 + h4 * 0.54,
          // Gentle individual slant variation so streaks never look stamped in parallel
          slantJitter: (hash01(i * 27.13 + 4.2) - 0.5) * 0.035,
          // Staggered fade threshold so individual drops thin gracefully into drizzle
          fadeAt: hash01(i * 19.37 + 7.1) * 0.80,
        };
      }),
    [rainCount],
  );

  const snowSeeds = useMemo(
    () =>
      Array.from({ length: snowCount }, (_, i) => ({
        x: (((i * 89) % 1000) / 1000 - 0.5) * 26,
        z: (((i * 223) % 1000) / 1000 - 0.5) * 20 - 2,
        yOff: (((i * 401) % 1000) / 1000) * 12,
        speed: 0.72 + (i % 6) * 0.14,
        sway: i * 1.13,
        scale: 0.65 + (i % 5) * 0.22,
      })),
    [snowCount],
  );

  const rippleSeeds = useMemo(
    () =>
      Array.from({ length: rippleCount }, (_, i) => {
        const ang = (i / rippleCount) * Math.PI * 2 + 0.5;
        const rad = 0.20 + hash01(i * 37.3 + 2.1) * 0.60;
        return {
          x: POND_CENTER[0] + Math.cos(ang) * POND_RX * rad,
          z: POND_CENTER[1] + Math.sin(ang) * POND_RZ * rad,
          period: 1.55 + (i % 4) * 0.32,
          phase: i * 0.58,
          fadeAt: hash01(i * 31.1 + 3.4) * 0.68,
        };
      }),
    [rippleCount],
  );

  useFrame(({ clock }, rawDelta) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const dt = Math.min(rawDelta, 0.1);
    const t = clock.getElapsedTime();
    const p = growthRef.current;
    const g = computeGardenGrowth(p);
    const rainPresence = isBreakMode ? BREAK_RAIN_PRESENCE : computeRainPresence(p);
    const env = computeRainVisualEnvelope(rainPresence, isBreakMode);
    const wetPond = isBreakMode || g.pondFill > 0.08;
    const liveWaterY = computeWaterSurfaceY(isBreakMode ? 1 : g.pondFill) + 0.016;

    if (weather === 'rain' && !isBreakMode) {
      // Smoothly decelerate integrated fall phase so drops never snap backwards
      const rainSpeedMul = (reducedMotion ? 0.42 : 1) * env.speedScale;
      const rippleSpeedMul = (reducedMotion ? 0.36 : 1) * (0.42 + 0.58 * rainPresence);
      rainPhaseRef.current += dt * rainSpeedMul;
      ripplePhaseRef.current += dt * rippleSpeedMul;
    }

    if (weather === 'rain' && !isBreakMode && rainMeshRef.current && rainMatRef.current) {
      rainMeshRef.current.visible = env.visible;
      if (env.visible) {
        rainMatRef.current.opacity = env.opacity;
        rainMatRef.current.color.copy(rainCoolCol).lerp(rainWarmCol, (1 - rainPresence) * 0.55);
        // Slow, peaceful wind breeze shifting diagonal angle gently and easing as skies clear
        const breezeCalm = 0.45 + 0.55 * rainPresence;
        const breeze = reducedMotion
          ? 0
          : (Math.sin(t * 0.28) * 0.022 + Math.cos(t * 0.17) * 0.012) * breezeCalm;
        const baseSlant = env.slantBase + breeze;
        const driftSlope = -baseSlant * 0.92;

        for (let i = 0; i < rainSeeds.length; i++) {
          const r = rainSeeds[i];
          const dropFade = Math.min(
            1,
            Math.max(0, (rainPresence - r.fadeAt) / Math.max(0.14, 1 - r.fadeAt)),
          );
          if (dropFade <= 0.01) {
            _dummy.position.set(0, -50, 0);
            _dummy.scale.setScalar(0.0001);
            _dummy.updateMatrix();
            rainMeshRef.current.setMatrixAt(i, _dummy.matrix);
            continue;
          }
          const y = (((r.yOff - rainPhaseRef.current * r.speed) % 11) + 11) % 11 - 0.5;
          const x = r.x - (10.5 - y) * driftSlope;
          _dummy.position.set(x, y, r.z);
          _dummy.rotation.set(0, 0, baseSlant + r.slantJitter);
          _dummy.scale.set(
            r.width * (0.72 + 0.28 * dropFade),
            r.length * env.lengthScale * (0.48 + 0.52 * dropFade),
            1,
          );
          _dummy.updateMatrix();
          rainMeshRef.current.setMatrixAt(i, _dummy.matrix);
        }
        rainMeshRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    if (weather === 'rain' && !isBreakMode && rippleInstRef.current) {
      const fillFade = Math.min(1, g.pondFill * 1.45);
      const inst = rippleInstRef.current;
      const opacities = rippleAssets.opacities;
      for (let i = 0; i < rippleSeeds.length; i++) {
        const rs = rippleSeeds[i];
        const localRain = Math.min(
          1,
          Math.max(0, (rainPresence - rs.fadeAt) / Math.max(0.2, 1 - rs.fadeAt)),
        );
        if (!wetPond || localRain <= 0.01) {
          opacities[i] = 0;
          _dummy.position.set(0, -50, 0);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.setScalar(0.0001);
          _dummy.updateMatrix();
          inst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const cycle = (((ripplePhaseRef.current + rs.phase) % rs.period) + rs.period) % rs.period;
        const u = cycle / rs.period;
        _dummy.position.set(rs.x, liveWaterY, rs.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar((0.06 + u * 0.46) * (0.68 + 0.32 * localRain));
        _dummy.updateMatrix();
        inst.setMatrixAt(i, _dummy.matrix);
        opacities[i] = (1 - u) * env.rippleOpacityScale * localRain * fillFade;
      }
      inst.instanceMatrix.needsUpdate = true;
      rippleAssets.opacityAttr.needsUpdate = true;
    }

    if (weather === 'snow' && snowMeshRef.current) {
      const speedMul = reducedMotion ? 0.35 : 1;
      for (let i = 0; i < snowSeeds.length; i++) {
        const s = snowSeeds[i];
        const y = (((s.yOff - t * s.speed * speedMul) % 12) + 12) % 12 - 0.4;
        const x = s.x + Math.sin(t * 0.65 + s.sway) * 0.55;
        const z = s.z + Math.cos(t * 0.52 + s.sway) * 0.3;
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(s.scale);
        _dummy.updateMatrix();
        snowMeshRef.current.setMatrixAt(i, _dummy.matrix);
      }
      snowMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  if (weather === 'clear' || (isBreakMode && weather === 'rain')) return null;

  return (
    <group name={`weather-fx-${weather}`}>
      {weather === 'rain' && (
        <>
          <instancedMesh
            ref={rainMeshRef}
            args={[rainGeo, undefined, rainCount]}
            frustumCulled={false}
            renderOrder={4}
          >
            <meshBasicMaterial
              ref={rainMatRef}
              map={rainTex}
              color={isBreakMode ? '#C4DCF6' : '#EDF4FA'}
              transparent
              opacity={isBreakMode ? 0.48 : 0.52}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </instancedMesh>
          <instancedMesh
            ref={rippleInstRef}
            args={[rippleAssets.geo, rippleAssets.mat, rippleCount]}
            frustumCulled={false}
            renderOrder={3}
          />
        </>
      )}

      {weather === 'snow' && (
        <instancedMesh ref={snowMeshRef} args={[snowGeo, undefined, snowCount]} frustumCulled={false}>
          <meshBasicMaterial
            color={isBreakMode ? '#E4EEFF' : '#FAFBF8'}
            transparent
            opacity={0.78}
            depthWrite={false}
          />
        </instancedMesh>
      )}
    </group>
  );
}
