import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QualityTier } from '../utils/detectSoftwareGl';
import { WeatherMode } from '../utils/timerMath';
import { computeGardenGrowth, computeRainPresence, hash01 } from '../utils/growthMath';
import { POND_CENTER, POND_RX, POND_RZ, computeWaterSurfaceY } from './terrain';

interface WeatherFXProps {
  weather: WeatherMode;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  quality: QualityTier;
  isBreakMode?: boolean;
}

const _dummy = new THREE.Object3D();

/**
 * Calm per-session weather layer:
 * - 'clear': none
 * - 'rain': gentle diagonal translucent streaks + concentric pond rain ripples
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
  const rippleMeshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const rippleMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const rainPhaseRef = useRef(0);
  const ripplePhaseRef = useRef(0);

  const rainCount = quality === 'low' ? 110 : quality === 'medium' ? 190 : 280;
  const snowCount = quality === 'low' ? 85 : quality === 'medium' ? 145 : 220;
  const rippleCount = quality === 'low' ? 4 : 8;

  const rainGeo = useMemo(() => new THREE.PlaneGeometry(0.014, 0.56), []);
  const snowGeo = useMemo(() => new THREE.SphereGeometry(0.026, 6, 5), []);
  const ringGeo = useMemo(() => new THREE.RingGeometry(0.75, 0.94, 24), []);

  useEffect(() => {
    return () => {
      rainGeo.dispose();
      snowGeo.dispose();
      ringGeo.dispose();
    };
  }, [rainGeo, snowGeo, ringGeo]);

  const rainSeeds = useMemo(
    () =>
      Array.from({ length: rainCount }, (_, i) => ({
        x: (((i * 73) % 1000) / 1000 - 0.5) * 28,
        z: (((i * 197) % 1000) / 1000 - 0.5) * 22 - 2,
        yOff: (((i * 313) % 1000) / 1000) * 14,
        speed: 8.5 + (i % 7) * 0.9,
        // Staggered fade threshold so individual drops vanish gradually as rain clears
        fadeAt: hash01(i * 19.37 + 7.1) * 0.88,
      })),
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
        const rad = 0.22 + ((i * 37) % 100) / 100 * 0.58;
        return {
          x: POND_CENTER[0] + Math.cos(ang) * POND_RX * rad,
          z: POND_CENTER[1] + Math.sin(ang) * POND_RZ * rad,
          period: 1.8 + (i % 4) * 0.35,
          phase: i * 0.7,
          fadeAt: hash01(i * 31.1 + 3.4) * 0.7,
        };
      }),
    [rippleCount],
  );

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const t = clock.getElapsedTime();
    const p = growthRef.current;
    const g = computeGardenGrowth(p);
    const rainPresence = isBreakMode ? 0.72 : computeRainPresence(p);
    const wetPond = isBreakMode || g.pondFill > 0.08;
    const liveWaterY = computeWaterSurfaceY(isBreakMode ? 1 : g.pondFill) + 0.015;

    if (weather === 'rain') {
      // Smoothly decelerate integrated fall phase so drops never snap backwards
      const rainSpeedMul = (reducedMotion ? 0.42 : 1) * (0.28 + 0.72 * rainPresence);
      const rippleSpeedMul = (reducedMotion ? 0.36 : 1) * (0.38 + 0.62 * rainPresence);
      rainPhaseRef.current += dt * rainSpeedMul;
      ripplePhaseRef.current += dt * rippleSpeedMul;
    }

    if (weather === 'rain' && rainMeshRef.current && rainMatRef.current) {
      const visibleRain = rainPresence > 0.005;
      rainMeshRef.current.visible = visibleRain;
      if (visibleRain) {
        const baseOpacity = isBreakMode ? 0.32 : 0.32;
        rainMatRef.current.opacity = baseOpacity * Math.pow(rainPresence, 0.78);
        const dropLenMul = 0.42 + 0.58 * rainPresence;
        const slant = -0.09 * (0.45 + 0.55 * rainPresence);

        for (let i = 0; i < rainSeeds.length; i++) {
          const r = rainSeeds[i];
          // Individual drops thin out gracefully into light drizzle before clearing completely
          const dropFade = Math.min(1, Math.max(0, (rainPresence - r.fadeAt) / Math.max(0.12, 1 - r.fadeAt)));
          if (dropFade <= 0.01) {
            _dummy.position.set(0, -50, 0);
            _dummy.scale.setScalar(0.0001);
            _dummy.updateMatrix();
            rainMeshRef.current.setMatrixAt(i, _dummy.matrix);
            continue;
          }
          const y = (((r.yOff - rainPhaseRef.current * r.speed) % 14) + 14) % 14 - 0.5;
          const x = r.x - (13.5 - y) * 0.08 * (0.5 + 0.5 * rainPresence);
          _dummy.position.set(x, y, r.z);
          _dummy.rotation.set(0, 0, slant);
          _dummy.scale.set(0.65 + 0.35 * dropFade, dropLenMul * (0.35 + 0.65 * dropFade), 1);
          _dummy.updateMatrix();
          rainMeshRef.current.setMatrixAt(i, _dummy.matrix);
        }
        rainMeshRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    if (weather === 'rain') {
      for (let i = 0; i < rippleSeeds.length; i++) {
        const mesh = rippleMeshRefs.current[i];
        const mat = rippleMatRefs.current[i];
        if (!mesh || !mat) continue;
        const rs = rippleSeeds[i];
        const localRain = Math.min(1, Math.max(0, (rainPresence - rs.fadeAt) / Math.max(0.2, 1 - rs.fadeAt)));
        if (!wetPond || localRain <= 0.01) {
          mesh.visible = false;
          continue;
        }
        const cycle = (((ripplePhaseRef.current + rs.phase) % rs.period) + rs.period) % rs.period;
        const u = cycle / rs.period;
        mesh.visible = true;
        mesh.position.set(rs.x, liveWaterY, rs.z);
        mesh.scale.setScalar((0.06 + u * 0.42) * (0.65 + 0.35 * localRain));
        mat.opacity =
          (1 - u) *
          0.44 *
          localRain *
          (isBreakMode ? 0.85 : Math.min(1, g.pondFill * 1.4));
      }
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

  if (weather === 'clear') return null;

  return (
    <group name={`weather-fx-${weather}`}>
      {weather === 'rain' && (
        <>
          <instancedMesh ref={rainMeshRef} args={[rainGeo, undefined, rainCount]} frustumCulled={false}>
            <meshBasicMaterial
              ref={rainMatRef}
              color={isBreakMode ? '#B7CBE8' : '#DCE7EE'}
              transparent
              opacity={isBreakMode ? 0.32 : 0.32}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </instancedMesh>
          {rippleSeeds.map((_, i) => (
            <mesh
              key={`rain-ripple-${i}`}
              ref={(el) => {
                rippleMeshRefs.current[i] = el;
              }}
              geometry={ringGeo}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              renderOrder={3}
            >
              <meshBasicMaterial
                ref={(el) => {
                  rippleMatRefs.current[i] = el;
                }}
                color={isBreakMode ? '#BFD4F0' : '#E6F2F4'}
                transparent
                opacity={0}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          ))}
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
