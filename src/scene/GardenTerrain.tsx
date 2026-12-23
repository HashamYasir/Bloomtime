import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QualityTier } from '../utils/detectSoftwareGl';
import { JAPANESE_THEME } from '../utils/japaneseTheme';
import { computeGardenGrowth } from '../utils/growthMath';
import { createFoliageCardClusterGeometry, createSmoothStoneGeometry } from './geometries';
import {
  GardenLayoutV2,
  PLANTING_BEDS,
  STEPPING_STONES,
  groundHeightAt,
} from './terrain';
import { GardenTextureSet } from './textures';

interface GardenTerrainProps {
  layout: GardenLayoutV2;
  textures: GardenTextureSet;
  growthRef: React.MutableRefObject<number>;
  completedSteps: number;
  quality: QualityTier;
}

/**
 * Continuous 92m × 92m Japanese valley terrain that smoothly awakens from quiet
 * dry earth into vibrant emerald moss and meadow grass as focus progresses.
 * Includes Focus Path Step 1 glowing stepping-stone rewards and layered distant trees.
 */
export function GardenTerrain({
  layout,
  textures,
  growthRef,
  completedSteps,
  quality,
}: GardenTerrainProps) {
  const terrainMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const stoneRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const dryColor = useMemo(() => new THREE.Color(JAPANESE_THEME.groundDry), []);
  const lushColor = useMemo(() => new THREE.Color('#FFFFFF'), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);
  const castShadow = quality !== 'low';

  const geos = useMemo(() => {
    const segs = quality === 'low' ? 54 : 72;
    const ground = new THREE.PlaneGeometry(92, 92, segs, segs);
    ground.rotateX(-Math.PI / 2);
    const pos = ground.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cTmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = groundHeightAt(x, z);
      pos.setY(i, h);
      const patch =
        Math.sin(x * 0.24 + 1.1) * Math.cos(z * 0.22 - 0.5) * 0.048 +
        Math.sin(x * 0.65 - z * 0.55) * 0.02;
      const distFade = THREE.MathUtils.clamp((Math.hypot(x, z) - 8) / 26, 0, 1);
      const luma = 0.96 + patch + h * 0.015 + distFade * 0.05;
      cTmp.setRGB(
        THREE.MathUtils.clamp(luma * (1.02 + patch * 0.4), 0.78, 1.08),
        THREE.MathUtils.clamp(luma * 1.0, 0.8, 1.08),
        THREE.MathUtils.clamp(luma * (0.94 + distFade * 0.09), 0.76, 1.06),
      );
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    ground.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    ground.computeVertexNormals();

    const makeSoilPatch = (bx: number, bz: number, rx: number, rz: number, rot: number) => {
      const disc = new THREE.CircleGeometry(1, 24);
      disc.rotateX(-Math.PI / 2);
      const dp = disc.attributes.position;
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      for (let i = 0; i < dp.count; i++) {
        const lx = dp.getX(i) * rx;
        const lz = dp.getZ(i) * rz;
        const wx = bx + lx * c - lz * s;
        const wz = bz + lx * s + lz * c;
        dp.setXYZ(i, wx, groundHeightAt(wx, wz) + 0.022, wz);
      }
      disc.computeVertexNormals();
      return disc;
    };

    const soilPatches = PLANTING_BEDS.map((b) => makeSoilPatch(b.x, b.z, b.rx * 1.08, b.rz * 1.08, b.rot));
    return {
      ground,
      soilPatches,
      stone: createSmoothStoneGeometry(1),
      bgCluster: createFoliageCardClusterGeometry(1.15, 0.16, 0.76),
    };
  }, [quality]);

  useEffect(() => {
    return () => {
      geos.ground.dispose();
      geos.soilPatches.forEach((p) => p.dispose());
      geos.stone.dispose();
      geos.bgCluster.dispose();
    };
  }, [geos]);

  const hasStep1Reward = completedSteps >= 1;

  useFrame(({ clock }) => {
    const g = computeGardenGrowth(growthRef.current);
    if (terrainMatRef.current) {
      tmpColor.copy(dryColor).lerp(lushColor, g.terrainLushness);
      terrainMatRef.current.color.copy(tmpColor);
    }

    const t = clock.getElapsedTime();
    stoneRingRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      mesh.visible = hasStep1Reward;
      if (hasStep1Reward) {
        const pulse = 1 + Math.sin(t * 2.2 - idx * 0.45) * 0.06;
        mesh.scale.set(pulse, pulse, 1);
      }
    });
  });

  return (
    <group name="japanese-valley-terrain">
      {/* Continuous rolling terrain transforming dry earth → lush moss */}
      <mesh geometry={geos.ground} receiveShadow={castShadow} castShadow={false}>
        <meshStandardMaterial
          ref={terrainMatRef}
          map={textures.grassMap}
          bumpMap={textures.grassBump}
          bumpScale={0.028}
          color={JAPANESE_THEME.groundDry}
          vertexColors
          roughness={0.94}
          metalness={0}
        />
      </mesh>

      {/* Subtle feathered garden soil planting zones */}
      {geos.soilPatches.map((patch, idx) => (
        <mesh key={`bed-${idx}`} geometry={patch} receiveShadow={castShadow}>
          <meshStandardMaterial
            map={textures.soilMap}
            bumpMap={textures.soilBump}
            bumpScale={0.03}
            color="#FFFFFF"
            opacity={0.78}
            roughness={0.96}
            metalness={0}
            transparent
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
          />
        </mesh>
      ))}

      {/* Winding flagstone stepping-stone path + Focus Path Step 1 glowing rings */}
      {STEPPING_STONES.map((st, i) => {
        const sy = groundHeightAt(st.x, st.z);
        return (
          <group key={`path-${i}`} position={[st.x, sy, st.z]} rotation={[0, st.rotY, 0]}>
            <mesh
              geometry={geos.stone}
              position={[0, -0.015, 0]}
              scale={[st.rx, 0.06, st.rz]}
              receiveShadow={castShadow}
              castShadow={castShadow}
            >
              <meshStandardMaterial
                map={textures.stoneMap}
                bumpMap={textures.stoneBump}
                bumpScale={0.02}
                color="#D6CFC1"
                roughness={0.86}
              />
            </mesh>
            <mesh
              ref={(el) => {
                stoneRingRefs.current[i] = el;
              }}
              position={[0, 0.048, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
            >
              <ringGeometry args={[st.rx * 0.95, st.rx * 1.32, 22]} />
              <meshBasicMaterial color="#FFDC7A" transparent opacity={0.88} depthWrite={false} />
            </mesh>
          </group>
        );
      })}

      {/* Mossy waterfall cliff boulders & pond shoreline pebbles */}
      {layout.rocks.map((rk, i) => (
        <mesh
          key={`rk-${i}`}
          geometry={geos.stone}
          position={[rk.x, rk.y - 0.03, rk.z]}
          rotation={[0, rk.rotY, 0]}
          scale={[rk.sx, rk.sy, rk.sz]}
          castShadow={castShadow}
          receiveShadow={castShadow}
        >
          <meshStandardMaterial
            map={textures.stoneMap}
            bumpMap={textures.stoneBump}
            bumpScale={0.035}
            color={rk.colorHex}
            roughness={0.88}
          />
        </mesh>
      ))}

      {/* Mist-veiled distant hillside forest (LOD alpha-cutout sugi cedars, pines, sakura & maple accents) */}
      <group name="distant-hedgerow">
        {layout.bgTrees.map((bt, idx) => {
          const leanZ = ((idx % 5) - 2) * 0.022;
          const yaw = idx * 1.15;
          const cedarTintA = idx % 2 === 0 ? '#BCCFB7' : '#C9DAC4';
          const cedarTintB = '#A5BDA0';
          const nonCedarTint =
            bt.kind === 'pine'
              ? idx % 2 === 0
                ? '#DCEBDC'
                : '#E6F2E5'
              : bt.kind === 'maple'
                ? '#FFE6D2'
                : '#FFF1F4';
          const leafMap =
            bt.kind === 'sakura'
              ? textures.sakuraClusterMap
              : bt.kind === 'maple'
                ? textures.mapleClusterMap
                : textures.pineNeedleMap;

          return (
            <group
              key={`bg-${idx}`}
              position={[bt.x, bt.y - 0.3, bt.z]}
              rotation={[0, yaw, leanZ]}
              scale={bt.scale}
            >
              {/* Tapered bark trunk grounded deeply into hillside */}
              <mesh position={[0, bt.kind === 'cedar' ? 0.92 : 0.56, 0]}>
                <cylinderGeometry
                  args={bt.kind === 'cedar' ? [0.055, 0.14, 1.98, 6] : [0.075, 0.14, 1.24, 6]}
                />
                <meshStandardMaterial
                  map={bt.kind === 'sakura' ? textures.barkSakuraMap : textures.barkPineMap}
                  color={bt.kind === 'cedar' ? '#7D6A5B' : '#968170'}
                  roughness={0.94}
                />
              </mesh>
              {bt.kind === 'cedar' ? (
                <>
                  {/* 4 layered volumetric alpha-cutout sugi foliage tiers — zero flat triangles */}
                  <mesh geometry={geos.bgCluster} position={[0, 1.02, 0]} scale={[1.22, 0.72, 1.16]}>
                    <meshStandardMaterial
                      map={textures.pineNeedleMap}
                      alphaTest={0.38}
                      color={cedarTintB}
                      roughness={0.92}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                  <mesh
                    geometry={geos.bgCluster}
                    position={[0.04, 1.48, -0.02]}
                    rotation={[0, 0.9, 0]}
                    scale={[1.0, 0.7, 0.96]}
                  >
                    <meshStandardMaterial
                      map={textures.pineNeedleMap}
                      alphaTest={0.38}
                      color={cedarTintA}
                      roughness={0.92}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                  <mesh
                    geometry={geos.bgCluster}
                    position={[-0.03, 1.92, 0.03]}
                    rotation={[0, 1.9, 0]}
                    scale={[0.78, 0.66, 0.76]}
                  >
                    <meshStandardMaterial
                      map={textures.pineNeedleMap}
                      alphaTest={0.38}
                      color={cedarTintB}
                      roughness={0.92}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                  <mesh
                    geometry={geos.bgCluster}
                    position={[0, 2.32, 0]}
                    rotation={[0, 2.7, 0]}
                    scale={[0.52, 0.62, 0.5]}
                  >
                    <meshStandardMaterial
                      map={textures.pineNeedleMap}
                      alphaTest={0.38}
                      color={cedarTintA}
                      roughness={0.92}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                </>
              ) : (
                <>
                  <mesh geometry={geos.bgCluster} position={[0, 1.06, 0]} scale={[1.34, 0.96, 1.18]}>
                    <meshStandardMaterial
                      map={leafMap}
                      alphaTest={0.38}
                      color={nonCedarTint}
                      roughness={0.92}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                  <mesh
                    geometry={geos.bgCluster}
                    position={[idx % 2 === 0 ? 0.42 : -0.42, 0.9, -0.14]}
                    rotation={[0, 1.35, 0]}
                    scale={[0.96, 0.74, 0.88]}
                  >
                    <meshStandardMaterial
                      map={leafMap}
                      alphaTest={0.38}
                      color={nonCedarTint}
                      roughness={0.92}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                  <mesh
                    geometry={geos.bgCluster}
                    position={[idx % 2 === 0 ? -0.32 : 0.32, 1.24, 0.12]}
                    rotation={[0, 2.4, 0]}
                    scale={[0.84, 0.68, 0.78]}
                  >
                    <meshStandardMaterial
                      map={leafMap}
                      alphaTest={0.38}
                      color={nonCedarTint}
                      roughness={0.92}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                </>
              )}
            </group>
          );
        })}
      </group>
    </group>
  );
}
