import { Suspense, useEffect, useMemo, useRef } from 'react';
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
import { InstancedRocksGLB, InstancedStonePathwayGLB, ModelErrorBoundary } from './ModelRegistry';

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
    const segs = quality === 'low' ? 58 : 84;
    const ground = new THREE.PlaneGeometry(112, 112, segs, segs);
    ground.rotateX(-Math.PI / 2);
    const pos = ground.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cTmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = groundHeightAt(x, z);
      pos.setY(i, h);

      // Gentle finite-difference slope cue for organic sunlit ridge / shaded hollow tinting
      const hx = groundHeightAt(x + 0.6, z);
      const hz = groundHeightAt(x, z + 0.6);
      const slopeShade = THREE.MathUtils.clamp((h - hx) * 0.14 + (hz - h) * 0.08, -0.07, 0.07);

      const patch =
        Math.sin(x * 0.24 + 1.1) * Math.cos(z * 0.22 - 0.5) * 0.055 +
        Math.sin(x * 0.65 - z * 0.55) * 0.026;
      const distFade = THREE.MathUtils.clamp((Math.hypot(x, z) - 9) / 30, 0, 1);

      // Subtle cool damp moss rim around the standalone pond
      const pd = Math.hypot((x - 2.4) / 1.9, (z + 2.5) / 1.3);
      const pondDamp = pd < 1.55 ? THREE.MathUtils.smoothstep(pd, 1.55, 0.92) : 0;

      // Soft moss darkening beneath hero tree canopies for grounded depth
      const treeShade = Math.max(
        THREE.MathUtils.smoothstep(Math.hypot(x - 5.6, z + 2.4), 2.3, 0.35),
        THREE.MathUtils.smoothstep(Math.hypot(x + 5.8, z + 4.4), 2.5, 0.35),
        THREE.MathUtils.smoothstep(Math.hypot(x - 7.8, z + 5.4), 2.6, 0.4),
      );

      // Subtle elevation brightening on hill crests & cooling blue-sage shift in distance
      const elevBoost = THREE.MathUtils.clamp(h * 0.036, -0.04, 0.1);
      const luma = 0.96 + patch + slopeShade + elevBoost + distFade * 0.06 - treeShade * 0.11 - pondDamp * 0.1;

      cTmp.setRGB(
        THREE.MathUtils.clamp(luma * (1.01 + patch * 0.35 - pondDamp * 0.1 - distFade * 0.04), 0.72, 1.1),
        THREE.MathUtils.clamp(luma * (1.01 + pondDamp * 0.02 + treeShade * 0.03), 0.74, 1.1),
        THREE.MathUtils.clamp(luma * (0.93 + distFade * 0.11 + pondDamp * 0.04), 0.7, 1.08),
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

    const soilPatches = PLANTING_BEDS.map((b) => makeSoilPatch(b.x, b.z, b.rx * 0.78, b.rz * 0.78, b.rot));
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
            color="#C9CCBC"
            opacity={0.44}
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

      {/* Winding flagstone stepping-stone path (Stone_Pathway.glb) + Focus Path Step 1 glowing rings */}
      {(() => {
        const proceduralStones = STEPPING_STONES.map((st, i) => {
          const sy = groundHeightAt(st.x, st.z);
          return (
            <mesh
              key={`ps-${i}`}
              geometry={geos.stone}
              position={[st.x, sy - 0.015, st.z]}
              rotation={[0, st.rotY, 0]}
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
          );
        });
        return (
          <ModelErrorBoundary fallback={<>{proceduralStones}</>}>
            <Suspense fallback={<>{proceduralStones}</>}>
              <InstancedStonePathwayGLB
                stones={STEPPING_STONES}
                getHeight={groundHeightAt}
                castShadow={castShadow}
              />
            </Suspense>
          </ModelErrorBoundary>
        );
      })()}

      {STEPPING_STONES.map((st, i) => {
        const sy = groundHeightAt(st.x, st.z);
        return (
          <mesh
            key={`path-ring-${i}`}
            ref={(el) => {
              stoneRingRefs.current[i] = el;
            }}
            position={[st.x, sy + 0.058, st.z]}
            rotation={[-Math.PI / 2, 0, st.rotY]}
            visible={false}
          >
            <ringGeometry args={[st.rx * 1.02, st.rx * 1.38, 22]} />
            <meshBasicMaterial color="#FFDC7A" transparent opacity={0.88} depthWrite={false} />
          </mesh>
        );
      })}

      {/* Mossy waterfall cliff boulders & pond shoreline pebbles (Rocks.glb) */}
      {(() => {
        const proceduralRocks = layout.rocks.map((rk, i) => (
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
        ));
        return (
          <ModelErrorBoundary fallback={<>{proceduralRocks}</>}>
            <Suspense fallback={<>{proceduralRocks}</>}>
              <InstancedRocksGLB rocks={layout.rocks} castShadow={castShadow} />
            </Suspense>
          </ModelErrorBoundary>
        );
      })()}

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
