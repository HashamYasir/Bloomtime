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
  POND_CENTER,
  POND_RX,
  POND_RZ,
  STEPPING_STONES,
  computeWaterSurfaceY,
  groundHeightAt,
} from './terrain';
import { HERO_TREE_ANCHORS } from './layout';
import { GardenTextureSet } from './textures';
import { InstancedRocksGLB, ModelErrorBoundary } from './ModelRegistry';
import { computeMood } from './mood';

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
  const shaderUniformsRef = useRef<{
    uMossSpread: { value: number };
    uWaterY: { value: number };
    uWetness: { value: number };
  }>({
    uMossSpread: { value: 0 },
    uWaterY: { value: computeWaterSurfaceY(0) },
    uWetness: { value: 0 },
  });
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

      // Subtle cool damp moss rim around the wide lake basin (wet sand/pebble cue)
      const pd = Math.hypot((x - POND_CENTER[0]) / POND_RX, (z - POND_CENTER[1]) / POND_RZ);
      const pondDamp = pd < 1.38 ? 1 - THREE.MathUtils.smoothstep(pd, 0.85, 1.38) : 0;

      // Subtle pale pebble/silt dry bed tint inside the basin so stepping stones pop at dawn
      const dryBedTint = pd < 1.02 ? 1 - THREE.MathUtils.smoothstep(pd, 0.65, 1.02) : 0;

      // Soft moss darkening beneath hero tree canopies for grounded depth
      let treeShade = 0;
      for (const tr of HERO_TREE_ANCHORS) {
        treeShade = Math.max(
          treeShade,
          1 - THREE.MathUtils.smoothstep(Math.hypot(x - tr.x, z - tr.z), 0.35, 2.5),
        );
      }

      // Subtle elevation brightening on hill crests & cooling blue-sage shift in distance
      const elevBoost = THREE.MathUtils.clamp(h * 0.036, -0.04, 0.1);
      const luma =
        0.97 + patch + slopeShade + elevBoost + distFade * 0.06 - treeShade * 0.1 - pondDamp * 0.08 + dryBedTint * 0.14;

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

  const handleTerrainBeforeCompile = useMemo(
    () => (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uMossSpread = shaderUniformsRef.current.uMossSpread;
      shader.uniforms.uWaterY = shaderUniformsRef.current.uWaterY;
      shader.uniforms.uWetness = shaderUniformsRef.current.uWetness;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vTerrainWorldPos;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uMossSpread;
           uniform float uWaterY;
           uniform float uWetness;
           varying vec3 vTerrainWorldPos;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           {
             vec2 relB = (vTerrainWorldPos.xz - vec2(${POND_CENTER[0].toFixed(2)}, ${POND_CENTER[1].toFixed(2)}));
             float distSpring = length(relB * vec2(0.85, 1.08));
             float noiseW = sin(vTerrainWorldPos.x * 0.55 + vTerrainWorldPos.z * 0.42) * 0.9 + cos(vTerrainWorldPos.x * 1.15 - vTerrainWorldPos.z * 0.95) * 0.45;
             float mossFront = mix(1.0, 26.0, uMossSpread);
             float mossMask = 1.0 - smoothstep(mossFront - 2.6, mossFront + 2.6, distSpring + noiseW);
             // At dawn ground reads muted dry olive-grey; moss washes outward into fresh emerald
             vec3 dryShift = diffuseColor.rgb * vec3(1.06, 0.96, 0.88);
             vec3 lushShift = diffuseColor.rgb * vec3(0.86, 1.06, 0.84);
             diffuseColor.rgb = mix(dryShift, lushShift, mossMask * smoothstep(0.0, 0.4, uMossSpread));

             // Darken soil physically around & beneath rising water edge
             float basinMask = 1.0 - smoothstep(1.05, 1.55, length(vec2(relB.x / ${POND_RX.toFixed(2)}, relB.y / ${POND_RZ.toFixed(2)})));
             float aboveW = vTerrainWorldPos.y - uWaterY;
             float wetMask = (1.0 - smoothstep(-0.04, 0.22, aboveW)) * basinMask * uWetness;
             diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.50, 0.54, 0.52), wetMask * 0.72);
           }`,
        );
    },
    [],
  );

  const lastTerrainPRef = useRef(-1);

  useFrame(({ clock }) => {
    const p = growthRef.current;
    if (Math.abs(p - lastTerrainPRef.current) >= 0.0005) {
      lastTerrainPRef.current = p;
      const m = computeMood(p);
      const g = computeGardenGrowth(p);
      if (terrainMatRef.current) {
        terrainMatRef.current.color.set(m.terrainTint);
      }
      shaderUniformsRef.current.uMossSpread.value = g.terrainLushness;
      shaderUniformsRef.current.uWaterY.value = computeWaterSurfaceY(g.pondFill);
      shaderUniformsRef.current.uWetness.value = g.shoreWetness;
    }

    if (hasStep1Reward) {
      const t = clock.getElapsedTime();
      stoneRingRefs.current.forEach((mesh, idx) => {
        if (!mesh) return;
        mesh.visible = true;
        const pulse = 1 + Math.sin(t * 2.2 - idx * 0.45) * 0.06;
        mesh.scale.set(pulse, pulse, 1);
      });
    } else {
      stoneRingRefs.current.forEach((mesh) => {
        if (mesh && mesh.visible) mesh.visible = false;
      });
    }
  });

  return (
    <group
      name="japanese-valley-terrain"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
    >
      {/* Continuous rolling terrain transforming dry earth → spatially spreading lush moss */}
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
          onBeforeCompile={handleTerrainBeforeCompile}
          customProgramCacheKey={() => 'bloomtime-terrain-moss-wet-v1'}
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

      {/* Clean sculpted flagstone stepping stones tracing dawn route → bridge → torii → pagoda */}
      {STEPPING_STONES.map((st, i) => {
        const sy = groundHeightAt(st.x, st.z);
        return (
          <mesh
            key={`ps-${i}`}
            geometry={geos.stone}
            position={[st.x, sy - 0.012, st.z]}
            rotation={[0, st.rotY, 0]}
            scale={[st.rx * 1.12, 0.058, st.rz * 1.12]}
            receiveShadow={castShadow}
            castShadow={castShadow}
          >
            <meshStandardMaterial
              map={textures.stoneMap}
              bumpMap={textures.stoneBump}
              bumpScale={0.022}
              color={i % 2 === 0 ? '#E0D9CA' : '#D5CFC0'}
              roughness={0.86}
            />
          </mesh>
        );
      })}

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
            <ringGeometry args={[st.rx * 0.96, st.rx * 1.12, 28]} />
            <meshBasicMaterial
              color="#FFE29E"
              transparent
              opacity={0.34}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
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
          const cedarTintA = idx % 2 === 0 ? '#4D6B57' : '#567560';
          const cedarTintB = '#3B5645';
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
              <mesh position={[0, bt.kind === 'cedar' ? 0.8 : 0.56, 0]}>
                <cylinderGeometry
                  args={bt.kind === 'cedar' ? [0.07, 0.16, 1.72, 6] : [0.075, 0.14, 1.24, 6]}
                />
                <meshStandardMaterial
                  map={bt.kind === 'sakura' ? textures.barkSakuraMap : textures.barkPineMap}
                  color={bt.kind === 'cedar' ? '#685649' : '#968170'}
                  roughness={0.94}
                />
              </mesh>
              {bt.kind === 'cedar' ? (
                <>
                  {/* Wide cozy cloud-layered hillside evergreens reading softly through valley mist */}
                  <mesh position={[0, 1.18, 0]} scale={[1.28, 0.68, 1.16]}>
                    <dodecahedronGeometry args={[0.78, 1]} />
                    <meshStandardMaterial color={cedarTintB} roughness={0.95} />
                  </mesh>
                  <mesh position={[0.28, 1.56, 0.08]} scale={[0.92, 0.58, 0.88]}>
                    <dodecahedronGeometry args={[0.68, 1]} />
                    <meshStandardMaterial color={cedarTintA} roughness={0.95} />
                  </mesh>
                  <mesh position={[-0.26, 1.72, -0.06]} scale={[0.88, 0.58, 0.84]}>
                    <dodecahedronGeometry args={[0.64, 1]} />
                    <meshStandardMaterial color={cedarTintA} roughness={0.95} />
                  </mesh>
                  <mesh position={[0.02, 2.08, 0.02]} scale={[0.74, 0.62, 0.7]}>
                    <dodecahedronGeometry args={[0.56, 1]} />
                    <meshStandardMaterial color={cedarTintB} roughness={0.95} />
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
