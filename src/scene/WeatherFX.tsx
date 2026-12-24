import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QualityTier } from '../utils/detectSoftwareGl';
import { WeatherMode } from '../utils/timerMath';
import { computeGardenGrowth } from '../utils/growthMath';
import { POND_CENTER, POND_RX, POND_RZ, groundHeightAt } from './terrain';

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
 * - 'rain': subtle diagonal translucent streaks + concentric pond rain ripples when water is present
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
  const snowMeshRef = useRef<THREE.InstancedMesh>(null);
  const rippleMeshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const rippleMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const rainCount = quality === 'low' ? 110 : quality === 'medium' ? 190 : 280;
  const snowCount = quality === 'low' ? 85 : quality === 'medium' ? 145 : 220;
  const rippleCount = quality === 'low' ? 4 : 8;

  const pondSurfaceY = useMemo(() => groundHeightAt(POND_CENTER[0], POND_CENTER[1]) + 0.455, []);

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
        };
      }),
    [rippleCount],
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const g = computeGardenGrowth(growthRef.current);
    const wetPond = isBreakMode || g.pondFill > 0.15;

    if (weather === 'rain' && rainMeshRef.current) {
      const speedMul = reducedMotion ? 0.45 : 1;
      for (let i = 0; i < rainSeeds.length; i++) {
        const r = rainSeeds[i];
        const y = (((r.yOff - t * r.speed * speedMul) % 14) + 14) % 14 - 0.5;
        const x = r.x - (13.5 - y) * 0.08;
        _dummy.position.set(x, y, r.z);
        _dummy.rotation.set(0, 0, -0.09);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        rainMeshRef.current.setMatrixAt(i, _dummy.matrix);
      }
      rainMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (weather === 'rain') {
      for (let i = 0; i < rippleSeeds.length; i++) {
        const mesh = rippleMeshRefs.current[i];
        const mat = rippleMatRefs.current[i];
        if (!mesh || !mat) continue;
        if (!wetPond) {
          mesh.visible = false;
          continue;
        }
        const rs = rippleSeeds[i];
        const cycle = (((t * (reducedMotion ? 0.4 : 1) + rs.phase) % rs.period) + rs.period) % rs.period;
        const u = cycle / rs.period;
        mesh.visible = true;
        mesh.position.set(rs.x, pondSurfaceY, rs.z);
        mesh.scale.setScalar(0.06 + u * 0.42);
        mat.opacity = (1 - u) * 0.44 * (isBreakMode ? 0.9 : Math.min(1, g.pondFill * 1.4));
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
              color={isBreakMode ? '#B7CBE8' : '#DCE7EE'}
              transparent
              opacity={isBreakMode ? 0.36 : 0.32}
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
