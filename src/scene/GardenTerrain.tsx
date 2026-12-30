import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QualityTier } from '../utils/detectSoftwareGl';
import { JAPANESE_THEME } from '../utils/japaneseTheme';
import { computeGardenGrowth } from '../utils/growthMath';
import { getSteppingStoneSegment } from '../utils/timerMath';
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
import { computeSeasonalMood } from './mood';
import {
  type GardenSeason,
  computeWinterSnowAmount,
  getSeasonPalette,
} from './seasons';

interface GardenTerrainProps {
  layout: GardenLayoutV2;
  textures: GardenTextureSet;
  growthRef: React.MutableRefObject<number>;
  step1Done: boolean;
  step2Done: boolean;
  step3Done: boolean;
  quality: QualityTier;
  season?: GardenSeason;
}

/**
 * Continuous 92m × 92m Japanese valley terrain that smoothly awakens from quiet
 * dry earth into vibrant emerald moss and meadow grass as focus progresses.
 * Includes independent per-segment Focus Path stepping-stone glows and distant trees.
 */
export function GardenTerrain({
  layout,
  textures,
  growthRef,
  step1Done,
  step2Done,
  step3Done,
  quality,
  season = 'spring',
}: GardenTerrainProps) {
  const terrainMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const stoneRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const shaderUniformsRef = useRef<{
    uMossSpread: { value: number };
    uWaterY: { value: number };
    uWetness: { value: number };
    uDryShift: { value: THREE.Vector3 };
    uLushShift: { value: THREE.Vector3 };
    uSnowAmount: { value: number };
  }>({
    uMossSpread: { value: 0 },
    uWaterY: { value: computeWaterSurfaceY(0) },
    uWetness: { value: 0 },
    uDryShift: { value: new THREE.Vector3(1.06, 0.96, 0.88) },
    uLushShift: { value: new THREE.Vector3(0.86, 1.06, 0.84) },
    uSnowAmount: { value: 0 },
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
      const mossPocket = Math.sin(x * 0.42 - 0.6) * Math.cos(z * 0.38 + 0.9) * 0.032;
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
          1 - THREE.MathUtils.smoothstep(Math.hypot(x - tr.x, z - tr.z), 0.35, 2.7),
        );
      }

      // Subtle elevation brightening on hill crests & cooling blue-sage shift in distance
      const elevBoost = THREE.MathUtils.clamp(h * 0.036, -0.04, 0.1);
      const luma =
        0.97 + patch + mossPocket * 0.4 + slopeShade + elevBoost + distFade * 0.06 - treeShade * 0.125 - pondDamp * 0.08 + dryBedTint * 0.14;

      cTmp.setRGB(
        THREE.MathUtils.clamp(luma * (1.01 + patch * 0.35 - mossPocket * 0.25 - pondDamp * 0.1 - distFade * 0.04), 0.7, 1.1),
        THREE.MathUtils.clamp(luma * (1.01 + mossPocket * 0.2 + pondDamp * 0.02 + treeShade * 0.035), 0.72, 1.1),
        THREE.MathUtils.clamp(luma * (0.93 + distFade * 0.11 + pondDamp * 0.04 - mossPocket * 0.15), 0.68, 1.08),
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

    const soilPatches = [
      ...PLANTING_BEDS.map((b) => makeSoilPatch(b.x, b.z, b.rx * 0.78, b.rz * 0.78, b.rot)),
      // Subtle earthy root rings grounding hero trees into the mossy banks
      ...HERO_TREE_ANCHORS.map((tr) => makeSoilPatch(tr.x, tr.z, 0.92, 0.86, 0.4)),
    ];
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

  const anyStepReward = step1Done || step2Done || step3Done;

  const handleTerrainBeforeCompile = useMemo(
    () => (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uMossSpread = shaderUniformsRef.current.uMossSpread;
      shader.uniforms.uWaterY = shaderUniformsRef.current.uWaterY;
      shader.uniforms.uWetness = shaderUniformsRef.current.uWetness;
      shader.uniforms.uDryShift = shaderUniformsRef.current.uDryShift;
      shader.uniforms.uLushShift = shaderUniformsRef.current.uLushShift;
      shader.uniforms.uSnowAmount = shaderUniformsRef.current.uSnowAmount;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uMossSpread;
           uniform float uWaterY;
           uniform float uWetness;
           uniform vec3 uDryShift;
           uniform vec3 uLushShift;
           uniform float uSnowAmount;
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;`,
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
             vec3 dryShift = diffuseColor.rgb * uDryShift;
             vec3 lushShift = diffuseColor.rgb * uLushShift;
             diffuseColor.rgb = mix(dryShift, lushShift, mossMask * smoothstep(0.0, 0.4, uMossSpread));

             // Darken soil physically around & beneath rising water edge
             float basinDist = length(vec2(relB.x / ${POND_RX.toFixed(2)}, relB.y / ${POND_RZ.toFixed(2)}));
             float basinMask = 1.0 - smoothstep(1.05, 1.55, basinDist);
             float aboveW = vTerrainWorldPos.y - uWaterY;
             float wetMask = (1.0 - smoothstep(-0.04, 0.22, aboveW)) * basinMask * uWetness;
             diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.50, 0.54, 0.52), wetMask * 0.72);

             // Subtle seasonal winter snow blanket on upward-facing terrain outside pond basin
             if (uSnowAmount > 0.005) {
               float slopeKeep = smoothstep(0.66, 0.96, vTerrainWorldNormal.y);
               float snowPatch = sin(vTerrainWorldPos.x * 0.48 - vTerrainWorldPos.z * 0.36) * 0.16 + cos(vTerrainWorldPos.x * 1.1 + vTerrainWorldPos.z * 0.9) * 0.10;
               float outBasin = smoothstep(0.88, 1.18, basinDist);
               float snowMask = clamp((uSnowAmount * 0.94 + snowPatch) * slopeKeep * outBasin, 0.0, 0.88);
               vec3 snowCol = vec3(0.76, 0.81, 0.87);
               diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowMask);
             }
           }`,
        );
    },
    [],
  );

  const lastTerrainPRef = useRef(-1);
  const lastSeasonRef = useRef<GardenSeason>(season);

  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const p = growthRef.current;
    const seasonChanged = lastSeasonRef.current !== season;
    if (seasonChanged || Math.abs(p - lastTerrainPRef.current) >= 0.0005) {
      lastTerrainPRef.current = p;
      lastSeasonRef.current = season;
      const m = computeSeasonalMood(p, season);
      const g = computeGardenGrowth(p);
      const pal = getSeasonPalette(season);
      if (terrainMatRef.current) {
        terrainMatRef.current.color.set(m.terrainTint);
      }
      shaderUniformsRef.current.uMossSpread.value = g.terrainLushness;
      shaderUniformsRef.current.uWaterY.value = computeWaterSurfaceY(g.pondFill);
      shaderUniformsRef.current.uWetness.value = g.shoreWetness;
      shaderUniformsRef.current.uDryShift.value.set(
        pal.terrainDryShift[0],
        pal.terrainDryShift[1],
        pal.terrainDryShift[2],
      );
      shaderUniformsRef.current.uLushShift.value.set(
        pal.terrainLushShift[0],
        pal.terrainLushShift[1],
        pal.terrainLushShift[2],
      );
      shaderUniformsRef.current.uSnowAmount.value = computeWinterSnowAmount(p, season);

      const bgBloom =
        season === 'winter'
          ? 0.22 + p * 0.16
          : THREE.MathUtils.smoothstep(p, 0.30, 0.86);
      const scaleDeciduous = (
        mesh: THREE.InstancedMesh | null,
        parts: { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }[],
      ) => {
        if (!mesh) return;
        mesh.visible = bgBloom > 0.01;
        if (!mesh.visible) return;
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i];
          bgScratchScale.copy(part.scale).multiplyScalar(bgBloom);
          bgScratchMat.compose(part.pos, part.quat, bgScratchScale);
          mesh.setMatrixAt(i, bgScratchMat);
        }
        mesh.instanceMatrix.needsUpdate = true;
      };
      scaleDeciduous(mapleCanopyRef.current, hedgerowAssets.mapleCanopyParts);
      scaleDeciduous(sakuraCanopyRef.current, hedgerowAssets.sakuraCanopyParts);
    }

    if (anyStepReward) {
      const t = clock.getElapsedTime();
      stoneRingRefs.current.forEach((mesh, idx) => {
        if (!mesh) return;
        const seg = getSteppingStoneSegment(idx);
        const lit = seg === 0 ? step1Done : seg === 1 ? step2Done : step3Done;
        mesh.visible = lit;
        if (!lit) return;
        const pulse = 1 + Math.sin(t * 2.2 - idx * 0.45) * 0.06;
        mesh.scale.set(pulse, pulse, 1);
      });
    } else {
      stoneRingRefs.current.forEach((mesh) => {
        if (mesh && mesh.visible) mesh.visible = false;
      });
    }
  });

  // Shared hoisted materials & instanced distant-hedgerow assets (cuts ~100+ draw calls/geometries)
  const sharedMats = useMemo(() => {
    const soil = new THREE.MeshStandardMaterial({
      map: textures.soilMap,
      bumpMap: textures.soilBump,
      bumpScale: 0.03,
      color: '#C9CCBC',
      opacity: 0.44,
      roughness: 0.96,
      metalness: 0,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const stoneEven = new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.022,
      color: '#E0D9CA',
      roughness: 0.86,
    });
    const stoneOdd = new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.022,
      color: '#D5CFC0',
      roughness: 0.86,
    });
    const stepRing = new THREE.MeshBasicMaterial({
      color: '#FFE29E',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { soil, stoneEven, stoneOdd, stepRing };
  }, [textures]);

  useEffect(() => {
    return () => {
      Object.values(sharedMats).forEach((m) => m.dispose());
    };
  }, [sharedMats]);

  const hedgerowAssets = useMemo(() => {
    const cedarTrunkGeo = new THREE.CylinderGeometry(0.065, 0.155, 1.85, 6);
    const otherTrunkGeo = new THREE.CylinderGeometry(0.075, 0.14, 1.24, 6);
    // Stylized Japanese sugi cedar tiered whorl (soft flared skirt tapering gently to a rounded crown, never razor-sharp)
    const cedarBlobGeo = new THREE.CylinderGeometry(0.16, 1.0, 1.12, 9, 2);
    const cPos = cedarBlobGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const x = cPos.getX(i);
      const y = cPos.getY(i);
      const z = cPos.getZ(i);
      const ang = Math.atan2(z, x);
      const flute = 1 + Math.sin(ang * 5 + 0.4) * 0.15 + Math.cos(ang * 3 - 0.8) * 0.08;
      // Gently droop lower skirt outward for natural layered Japanese conifer silhouette
      const hNorm = (y + 0.56) / 1.12;
      const skirtFlare = hNorm < 0.25 ? 1.06 : hNorm < 0.68 ? 0.94 : 0.78;
      const droop = (1 - hNorm) * Math.sin(ang * 5 + 0.4) * 0.075;
      cPos.setXYZ(i, x * flute * skirtFlare, y + droop + 0.12, z * flute * skirtFlare);
    }
    cedarBlobGeo.computeVertexNormals();

    const cedarTrunkMat = new THREE.MeshStandardMaterial({
      map: textures.barkPineMap,
      color: '#685649',
      roughness: 0.94,
    });
    const pineMapleTrunkMat = new THREE.MeshStandardMaterial({
      map: textures.barkPineMap,
      color: '#968170',
      roughness: 0.94,
    });
    const sakuraTrunkMat = new THREE.MeshStandardMaterial({
      map: textures.barkSakuraMap,
      color: '#968170',
      roughness: 0.94,
    });
    const cedarFoliageMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.95,
    });
    const pineFoliageMat = new THREE.MeshStandardMaterial({
      map: textures.pineNeedleMap,
      alphaTest: 0.38,
      color: '#FFFFFF',
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    const mapleFoliageMat = new THREE.MeshStandardMaterial({
      map: textures.mapleClusterMap,
      alphaTest: 0.38,
      color: '#FFE6D2',
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    const sakuraFoliageMat = new THREE.MeshStandardMaterial({
      map: textures.sakuraClusterMap,
      alphaTest: 0.38,
      color: '#FFF1F4',
      roughness: 0.92,
      side: THREE.DoubleSide,
    });

    const cedarTrunkMats: THREE.Matrix4[] = [];
    const cedarBlobEntries: { matrix: THREE.Matrix4; color: string }[] = [];
    const pineMapleTrunkMats: THREE.Matrix4[] = [];
    const sakuraTrunkMats: THREE.Matrix4[] = [];
    const pineCanopyEntries: { matrix: THREE.Matrix4; color: string }[] = [];
    const mapleCanopyMats: THREE.Matrix4[] = [];
    const sakuraCanopyMats: THREE.Matrix4[] = [];

    const parentObj = new THREE.Object3D();
    const childObj = new THREE.Object3D();
    const worldMat = new THREE.Matrix4();

    const pushChild = (
      lx: number,
      ly: number,
      lz: number,
      rx: number,
      ry: number,
      rz: number,
      sx: number,
      sy: number,
      sz: number,
    ): THREE.Matrix4 => {
      childObj.position.set(lx, ly, lz);
      childObj.rotation.set(rx, ry, rz);
      childObj.scale.set(sx, sy, sz);
      childObj.updateMatrix();
      return worldMat.copy(parentObj.matrix).multiply(childObj.matrix).clone();
    };

    layout.bgTrees.forEach((bt, idx) => {
      const leanZ = ((idx % 5) - 2) * 0.022;
      const yaw = idx * 1.15;
      parentObj.position.set(bt.x, bt.y - 0.3, bt.z);
      parentObj.rotation.set(0, yaw, leanZ);
      parentObj.scale.setScalar(bt.scale);
      parentObj.updateMatrix();

      if (bt.kind === 'cedar') {
        const cedarBase = idx % 2 === 0 ? '#324B3B' : '#375241';
        const cedarMid = idx % 2 === 0 ? '#44624F' : '#4D6C57';
        const cedarTip = idx % 2 === 0 ? '#567860' : '#5D8066';
        cedarTrunkMats.push(pushChild(0, 0.82, 0, 0, 0, 0, 1, 1, 1));
        cedarBlobEntries.push({
          matrix: pushChild(0, 0.92, 0, 0, yaw * 0.3, 0, 0.94, 0.72, 0.92),
          color: cedarBase,
        });
        cedarBlobEntries.push({
          matrix: pushChild(0.05, 1.38, -0.04, leanZ * 0.6, yaw * 0.7 + 0.8, 0, 0.75, 0.74, 0.73),
          color: cedarMid,
        });
        cedarBlobEntries.push({
          matrix: pushChild(-0.04, 1.82, 0.04, 0, yaw * 1.1 + 1.6, -leanZ * 0.6, 0.58, 0.72, 0.56),
          color: cedarMid,
        });
        cedarBlobEntries.push({
          matrix: pushChild(0.01, 2.24, 0.01, 0, yaw * 0.5 + 2.4, 0, 0.42, 0.68, 0.42),
          color: cedarTip,
        });
      } else {
        const tMat = pushChild(0, 0.56, 0, 0, 0, 0, 1, 1, 1);
        if (bt.kind === 'sakura') sakuraTrunkMats.push(tMat);
        else pineMapleTrunkMats.push(tMat);

        const c0 = pushChild(0, 1.06, 0, 0, 0, 0, 1.34, 0.96, 1.18);
        const c1 = pushChild(idx % 2 === 0 ? 0.42 : -0.42, 0.9, -0.14, 0, 1.35, 0, 0.96, 0.74, 0.88);
        const c2 = pushChild(idx % 2 === 0 ? -0.32 : 0.32, 1.24, 0.12, 0, 2.4, 0, 0.84, 0.68, 0.78);
        if (bt.kind === 'pine') {
          const tint = idx % 2 === 0 ? '#DCEBDC' : '#E6F2E5';
          pineCanopyEntries.push({ matrix: c0, color: tint }, { matrix: c1, color: tint }, { matrix: c2, color: tint });
        } else if (bt.kind === 'maple') {
          mapleCanopyMats.push(c0, c1, c2);
        } else {
          sakuraCanopyMats.push(c0, c1, c2);
        }
      }
    });

    const toParts = (mats: THREE.Matrix4[]) =>
      mats.map((m) => {
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        m.decompose(pos, quat, scale);
        return { pos, quat, scale };
      });

    return {
      cedarTrunkGeo,
      otherTrunkGeo,
      cedarBlobGeo,
      cedarTrunkMat,
      pineMapleTrunkMat,
      sakuraTrunkMat,
      cedarFoliageMat,
      pineFoliageMat,
      mapleFoliageMat,
      sakuraFoliageMat,
      cedarTrunkMats,
      cedarBlobEntries,
      pineMapleTrunkMats,
      sakuraTrunkMats,
      pineCanopyEntries,
      mapleCanopyMats,
      sakuraCanopyMats,
      mapleCanopyParts: toParts(mapleCanopyMats),
      sakuraCanopyParts: toParts(sakuraCanopyMats),
    };
  }, [layout.bgTrees, textures]);

  const cedarTrunksRef = useRef<THREE.InstancedMesh>(null);
  const cedarBlobsRef = useRef<THREE.InstancedMesh>(null);
  const pineMapleTrunksRef = useRef<THREE.InstancedMesh>(null);
  const sakuraTrunksRef = useRef<THREE.InstancedMesh>(null);
  const pineCanopyRef = useRef<THREE.InstancedMesh>(null);
  const mapleCanopyRef = useRef<THREE.InstancedMesh>(null);
  const sakuraCanopyRef = useRef<THREE.InstancedMesh>(null);

  const bgScratchMat = useMemo(() => new THREE.Matrix4(), []);
  const bgScratchScale = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const tmpCol = new THREE.Color();
    const applyMatrices = (mesh: THREE.InstancedMesh | null, mats: THREE.Matrix4[]) => {
      if (!mesh) return;
      for (let i = 0; i < mats.length; i++) mesh.setMatrixAt(i, mats[i]);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    const applyColored = (
      mesh: THREE.InstancedMesh | null,
      entries: { matrix: THREE.Matrix4; color: string }[],
    ) => {
      if (!mesh) return;
      for (let i = 0; i < entries.length; i++) {
        mesh.setMatrixAt(i, entries[i].matrix);
        tmpCol.set(entries[i].color);
        mesh.setColorAt(i, tmpCol);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    };

    applyMatrices(cedarTrunksRef.current, hedgerowAssets.cedarTrunkMats);
    applyColored(cedarBlobsRef.current, hedgerowAssets.cedarBlobEntries);
    applyMatrices(pineMapleTrunksRef.current, hedgerowAssets.pineMapleTrunkMats);
    applyMatrices(sakuraTrunksRef.current, hedgerowAssets.sakuraTrunkMats);
    applyColored(pineCanopyRef.current, hedgerowAssets.pineCanopyEntries);
    applyMatrices(mapleCanopyRef.current, hedgerowAssets.mapleCanopyMats);
    applyMatrices(sakuraCanopyRef.current, hedgerowAssets.sakuraCanopyMats);
    const pInit = growthRef.current;
    const bgBloomInit = THREE.MathUtils.smoothstep(pInit, 0.30, 0.86);
    if (mapleCanopyRef.current) {
      mapleCanopyRef.current.visible = bgBloomInit > 0.01;
      if (mapleCanopyRef.current.visible) {
        hedgerowAssets.mapleCanopyParts.forEach((part, i) => {
          bgScratchScale.copy(part.scale).multiplyScalar(bgBloomInit);
          bgScratchMat.compose(part.pos, part.quat, bgScratchScale);
          mapleCanopyRef.current!.setMatrixAt(i, bgScratchMat);
        });
        mapleCanopyRef.current.instanceMatrix.needsUpdate = true;
      }
    }
    if (sakuraCanopyRef.current) {
      sakuraCanopyRef.current.visible = bgBloomInit > 0.01;
      if (sakuraCanopyRef.current.visible) {
        hedgerowAssets.sakuraCanopyParts.forEach((part, i) => {
          bgScratchScale.copy(part.scale).multiplyScalar(bgBloomInit);
          bgScratchMat.compose(part.pos, part.quat, bgScratchScale);
          sakuraCanopyRef.current!.setMatrixAt(i, bgScratchMat);
        });
        sakuraCanopyRef.current.instanceMatrix.needsUpdate = true;
      }
    }
    lastTerrainPRef.current = pInit;
  }, [hedgerowAssets, growthRef, bgScratchMat, bgScratchScale]);

  // Dynamically re-tint distant hedgerow trees on season change (Original Spring preserves exact colors)
  useEffect(() => {
    const pal = getSeasonPalette(season);
    const tmpCol = new THREE.Color();
    if (cedarBlobsRef.current) {
      const [cBase, cMid, cTip] = pal.cedarTiers;
      hedgerowAssets.cedarBlobEntries.forEach((_, idx) => {
        const tier = idx % 4;
        const hex = tier === 0 ? cBase : tier === 3 ? cTip : cMid;
        tmpCol.set(hex);
        cedarBlobsRef.current!.setColorAt(idx, tmpCol);
      });
      if (cedarBlobsRef.current.instanceColor) cedarBlobsRef.current.instanceColor.needsUpdate = true;
    }
    if (pineCanopyRef.current) {
      const pineHex =
        season === 'winter'
          ? '#BCCCD6'
          : season === 'autumn'
            ? '#CAD2BC'
            : season === 'summer'
              ? '#CBE3C4'
              : '#DCEBDC';
      hedgerowAssets.pineCanopyEntries.forEach((_, idx) => {
        tmpCol.set(season === 'spring' ? hedgerowAssets.pineCanopyEntries[idx].color : pineHex);
        pineCanopyRef.current!.setColorAt(idx, tmpCol);
      });
      if (pineCanopyRef.current.instanceColor) pineCanopyRef.current.instanceColor.needsUpdate = true;
    }
    hedgerowAssets.mapleFoliageMat.color.set(
      season === 'spring'
        ? '#FFE6D2'
        : season === 'summer'
          ? '#6E9A62'
          : season === 'autumn'
            ? '#D25838'
            : '#DDE6EE',
    );
    hedgerowAssets.sakuraFoliageMat.color.set(
      season === 'spring'
        ? '#FFF1F4'
        : season === 'summer'
          ? '#7EA872'
          : season === 'autumn'
            ? '#D99E4E'
            : '#E5EDF5',
    );
    if (sharedMats.stoneEven && sharedMats.stoneOdd) {
      sharedMats.stoneEven.color.set(season === 'winter' ? '#DAE0E6' : '#E0D9CA');
      sharedMats.stoneOdd.color.set(season === 'winter' ? '#CDD4DC' : '#D5CFC0');
    }
    if (sharedMats.soil) {
      sharedMats.soil.opacity = season === 'winter' ? 0.16 : 0.44;
    }
    lastTerrainPRef.current = -1;
  }, [season, hedgerowAssets, sharedMats]);

  useEffect(() => {
    return () => {
      hedgerowAssets.cedarTrunkGeo.dispose();
      hedgerowAssets.otherTrunkGeo.dispose();
      hedgerowAssets.cedarBlobGeo.dispose();
      hedgerowAssets.cedarTrunkMat.dispose();
      hedgerowAssets.pineMapleTrunkMat.dispose();
      hedgerowAssets.sakuraTrunkMat.dispose();
      hedgerowAssets.cedarFoliageMat.dispose();
      hedgerowAssets.pineFoliageMat.dispose();
      hedgerowAssets.mapleFoliageMat.dispose();
      hedgerowAssets.sakuraFoliageMat.dispose();
    };
  }, [hedgerowAssets]);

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
        <mesh key={`bed-${idx}`} geometry={patch} material={sharedMats.soil} receiveShadow={castShadow} />
      ))}

      {/* Clean sculpted flagstone stepping stones tracing dawn route → bridge → torii → pagoda */}
      {STEPPING_STONES.map((st, i) => {
        const sy = groundHeightAt(st.x, st.z);
        return (
          <mesh
            key={`ps-${i}`}
            geometry={geos.stone}
            material={i % 2 === 0 ? sharedMats.stoneEven : sharedMats.stoneOdd}
            position={[st.x, sy - 0.018, st.z]}
            rotation={[0, st.rotY, 0]}
            scale={[st.rx * 1.14, 0.072, st.rz * 1.14]}
            receiveShadow={castShadow}
            castShadow={castShadow}
          />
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
            material={sharedMats.stepRing}
            position={[st.x, sy + 0.058, st.z]}
            rotation={[-Math.PI / 2, 0, st.rotY]}
            visible={false}
          >
            <ringGeometry args={[st.rx * 0.96, st.rx * 1.12, 28]} />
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

      {/* Mist-veiled distant hillside forest (instanced sugi cedars, pines, sakura & maple accents) */}
      <group name="distant-hedgerow">
        {hedgerowAssets.cedarTrunkMats.length > 0 && (
          <instancedMesh
            ref={cedarTrunksRef}
            args={[hedgerowAssets.cedarTrunkGeo, hedgerowAssets.cedarTrunkMat, hedgerowAssets.cedarTrunkMats.length]}
            frustumCulled={false}
          />
        )}
        {hedgerowAssets.cedarBlobEntries.length > 0 && (
          <instancedMesh
            ref={cedarBlobsRef}
            args={[hedgerowAssets.cedarBlobGeo, hedgerowAssets.cedarFoliageMat, hedgerowAssets.cedarBlobEntries.length]}
            frustumCulled={false}
          />
        )}
        {hedgerowAssets.pineMapleTrunkMats.length > 0 && (
          <instancedMesh
            ref={pineMapleTrunksRef}
            args={[hedgerowAssets.otherTrunkGeo, hedgerowAssets.pineMapleTrunkMat, hedgerowAssets.pineMapleTrunkMats.length]}
            frustumCulled={false}
          />
        )}
        {hedgerowAssets.sakuraTrunkMats.length > 0 && (
          <instancedMesh
            ref={sakuraTrunksRef}
            args={[hedgerowAssets.otherTrunkGeo, hedgerowAssets.sakuraTrunkMat, hedgerowAssets.sakuraTrunkMats.length]}
            frustumCulled={false}
          />
        )}
        {hedgerowAssets.pineCanopyEntries.length > 0 && (
          <instancedMesh
            ref={pineCanopyRef}
            args={[geos.bgCluster, hedgerowAssets.pineFoliageMat, hedgerowAssets.pineCanopyEntries.length]}
            frustumCulled={false}
          />
        )}
        {hedgerowAssets.mapleCanopyMats.length > 0 && (
          <instancedMesh
            ref={mapleCanopyRef}
            args={[geos.bgCluster, hedgerowAssets.mapleFoliageMat, hedgerowAssets.mapleCanopyMats.length]}
            frustumCulled={false}
          />
        )}
        {hedgerowAssets.sakuraCanopyMats.length > 0 && (
          <instancedMesh
            ref={sakuraCanopyRef}
            args={[geos.bgCluster, hedgerowAssets.sakuraFoliageMat, hedgerowAssets.sakuraCanopyMats.length]}
            frustumCulled={false}
          />
        )}
      </group>
    </group>
  );
}
