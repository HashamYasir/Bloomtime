import { Component, ReactNode, useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityTier } from '../utils/detectSoftwareGl';
import { computeGardenGrowth, computePlantProgress, spatialGrowth } from '../utils/growthMath';
import {
  ACTIVE_MODEL_PATHS,
  ALL_FLOWER_VARIATION_NAMES,
  FlowerVariationName,
  MODEL_PATHS,
  MODEL_TARGET_HEIGHTS,
  computeNormalizedScaleAndOffset,
  computeSpanScaleAndOffset,
  selectFlowerVariation,
  selectSpacedIndices,
} from './modelPaths';
import { POND_CENTER } from './layout';
import type { BambooCulm, GrassInstanceV2, PlantPlacement, RockPlacement } from './terrain';
import { computeSeasonalMood } from './mood';
import {
  type GardenSeason,
  computeWinterSnowAmount,
  getSeasonPalette,
} from './seasons';

const _GRASS_COL_A = new THREE.Color('#8BA86B');
const _GRASS_COL_B = new THREE.Color('#5F804E');
const _ROOF_BASE_COL = new THREE.Color('#3B4752');
const _ROOF_SNOW_COL = new THREE.Color('#DCE6F0');
const _SEASON_COL_A = new THREE.Color();
const _SEASON_COL_B = new THREE.Color();

// Preload the 8 actively integrated GLB models once into drei's shared cache
for (const path of ACTIVE_MODEL_PATHS) {
  useGLTF.preload(path);
}

/**
 * Per-asset error boundary so any GLB fetch/parse failure transparently falls
 * back to the existing procedural component without crashing the WebGL scene.
 */
export class ModelErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    // Silent graceful fallback to procedural geometry
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

/**
 * Safely prepares a non-indexed BufferGeometry containing only `position` and
 * `normal` (and optional `uv`) so `mergeGeometries` never throws on mismatched
 * attributes across exported sub-meshes.
 */
function sanitizeForMerge(
  source: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4,
  keepUv: boolean,
): THREE.BufferGeometry {
  const geo = source.index ? source.toNonIndexed() : source.clone();
  geo.applyMatrix4(worldMatrix);
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  for (const attr of Object.keys(geo.attributes)) {
    if (attr === 'position' || attr === 'normal') continue;
    if (keepUv && attr === 'uv') continue;
    geo.deleteAttribute(attr);
  }
  if (keepUv && !geo.attributes.uv) {
    const count = geo.attributes.position.count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return geo;
}



/**
 * Loads `Stone_Lantern.glb` (30 raw sub-meshes at 1.33M-unit height) and merges
 * it into exactly 3 shared, grounded BufferGeometries (stone body, firebox, glass)
 * normalized to 1.0m height with bottom-center pivot (minY = 0).
 */
export function useNormalizedStoneLantern() {
  const gltf = useGLTF(MODEL_PATHS.stoneLantern);

  const merged = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const norm = computeNormalizedScaleAndOffset(
      [box.min.x, box.min.y, box.min.z],
      [box.max.x, box.max.y, box.max.z],
      MODEL_TARGET_HEIGHTS.stoneLantern,
    );

    const normMatrix = new THREE.Matrix4()
      .makeTranslation(norm.offset[0], norm.offset[1], norm.offset[2])
      .multiply(new THREE.Matrix4().makeScale(norm.scale, norm.scale, norm.scale));

    const stoneParts: THREE.BufferGeometry[] = [];
    const fireboxParts: THREE.BufferGeometry[] = [];
    const glassParts: THREE.BufferGeometry[] = [];

    const tmpMat = new THREE.Matrix4();
    gltf.scene.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !child.geometry) return;
      const mat = Array.isArray(child.material) ? child.material[0] : child.material;
      const name = (mat?.name || '').toLowerCase();
      tmpMat.multiplyMatrices(normMatrix, child.matrixWorld);
      const geo = sanitizeForMerge(child.geometry, tmpMat, false);

      if (name.includes('crayfish')) {
        fireboxParts.push(geo);
      } else if (name.includes('07___')) {
        glassParts.push(geo);
      } else {
        stoneParts.push(geo);
      }
    });

    const mergeSafe = (list: THREE.BufferGeometry[]) => {
      if (list.length === 0) return null;
      const mergedGeo = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (mergedGeo) {
        mergedGeo.computeBoundingSphere();
      }
      return mergedGeo;
    };

    return {
      stoneGeo: mergeSafe(stoneParts),
      fireboxGeo: mergeSafe(fireboxParts),
      glassGeo: mergeSafe(glassParts),
    };
  }, [gltf.scene]);

  useEffect(() => {
    return () => {
      merged.stoneGeo?.dispose();
      merged.fireboxGeo?.dispose();
      merged.glassGeo?.dispose();
    };
  }, [merged]);

  return merged;
}



interface ExtractedFlowerVariation {
  name: FlowerVariationName;
  geometry: THREE.BufferGeometry;
}

const _dummy = new THREE.Object3D();

interface InstancedFlowersGLBProps {
  plants: PlantPlacement[];
  growthRef: React.MutableRefObject<number>;
  pollinationPulsesRef: React.MutableRefObject<Map<number, number>>;
  pondCenter: [number, number];
  quality: QualityTier;
  castShadow: boolean;
  season?: GardenSeason;
}

/**
 * Extracts all 7 flower meshes from `Flowers.glb` (5 distinct clump variations
 * + 2 single-stem variations), bakes each node's FBX rotation & scale, centers
 * X/Z to 0 and grounds minY = 0, then distributes them across the entire garden
 * using just 7 InstancedMesh draw calls sharing 1 material & 1 texture!
 */
export function InstancedFlowersGLB({
  plants,
  growthRef,
  pollinationPulsesRef,
  pondCenter,
  quality,
  castShadow,
  season = 'spring',
}: InstancedFlowersGLBProps) {
  const gltf = useGLTF(MODEL_PATHS.flowers);
  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([]);

  const { variations, sharedMaterial } = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    let sourceMat: THREE.MeshStandardMaterial | null = null;
    const found = new Map<FlowerVariationName, ExtractedFlowerVariation>();

    gltf.scene.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !child.geometry) return;
      const nodeName = child.name as FlowerVariationName;
      if (!ALL_FLOWER_VARIATION_NAMES.includes(nodeName)) return;

      const geo = child.geometry.clone();
      geo.applyMatrix4(child.matrixWorld);
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      if (bb) {
        const isSingle = nodeName === 'Flower_1' || nodeName === 'Flower_2';
        const targetH = isSingle
          ? MODEL_TARGET_HEIGHTS.flowerSingle
          : MODEL_TARGET_HEIGHTS.flowerClump;
        const norm = computeNormalizedScaleAndOffset(
          [bb.min.x, bb.min.y, bb.min.z],
          [bb.max.x, bb.max.y, bb.max.z],
          targetH,
        );
        geo.scale(norm.scale, norm.scale, norm.scale);
        geo.translate(norm.offset[0], norm.offset[1], norm.offset[2]);
      }
      geo.computeBoundingSphere();

      if (!sourceMat) {
        const raw = Array.isArray(child.material) ? child.material[0] : child.material;
        if (raw instanceof THREE.MeshStandardMaterial) {
          sourceMat = raw.clone();
        }
      }
      found.set(nodeName, { name: nodeName, geometry: geo });
    });

    const ordered = ALL_FLOWER_VARIATION_NAMES.map((n) => found.get(n)).filter(
      (v): v is ExtractedFlowerVariation => Boolean(v),
    );

    const mat = sourceMat ?? new THREE.MeshStandardMaterial({ color: '#FFFFFF' });
    mat.metalness = 0;
    mat.roughness = 0.78;
    // Preserve embedded Flowers.png original colors cleanly with alphaTest for mobile
    mat.alphaTest = 0.34;
    mat.transparent = false;
    mat.side = THREE.DoubleSide;
    mat.color.set('#FFFFFF');
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
    }
    mat.needsUpdate = true;

    return { variations: ordered, sharedMaterial: mat };
  }, [gltf.scene]);

  useEffect(() => {
    return () => {
      variations.forEach((v) => v.geometry.dispose());
      sharedMaterial.dispose();
    };
  }, [variations, sharedMaterial]);

  // Bucket plant placements deterministically across all 7 extracted variations
  const buckets = useMemo(() => {
    const map = new Map<FlowerVariationName, PlantPlacement[]>();
    ALL_FLOWER_VARIATION_NAMES.forEach((n) => map.set(n, []));

    for (const pl of plants) {
      const nearWater = Math.hypot(pl.x - pondCenter[0], pl.z - pondCenter[1]) < 2.65;
      const choice = selectFlowerVariation(pl.id, quality, nearWater);
      map.get(choice)?.push(pl);
    }
    return map;
  }, [plants, quality, pondCenter]);

  useEffect(() => {
    const pal = getSeasonPalette(season);
    sharedMaterial.color.set(pal.flowerTint);
    lastFlowerProgressRef.current = -1;
  }, [season, sharedMaterial]);

  const lastFlowerUpdateRef = useRef(-1);
  const lastFlowerProgressRef = useRef(-1);

  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const t = clock.getElapsedTime();
    const gNow = growthRef.current;
    const pal = getSeasonPalette(season);
    const hasActivePulse = pollinationPulsesRef.current.size > 0;
    const progressChanged = Math.abs(gNow - lastFlowerProgressRef.current) > 0.001;
    const minInterval = quality === 'low' ? 0.05 : 0.033;
    if (!hasActivePulse && !progressChanged && t - lastFlowerUpdateRef.current < minInterval) {
      return;
    }
    lastFlowerUpdateRef.current = t;
    lastFlowerProgressRef.current = gNow;

    for (let vIdx = 0; vIdx < variations.length; vIdx++) {
      const mesh = meshRefs.current[vIdx];
      if (!mesh) continue;
      const list = buckets.get(variations[vIdx].name);
      if (!list || list.length === 0) continue;

      let dirty = false;
      for (let i = 0; i < list.length; i++) {
        const data = list[i];
        const pg = computePlantProgress(gNow, data.emergeStart, data.emergeEnd);
        if (pg.overall <= 0.005) {
          if (progressChanged || lastFlowerProgressRef.current < 0.01) {
            _dummy.position.set(data.x, data.y - 5, data.z);
            _dummy.scale.setScalar(0.0001);
            _dummy.updateMatrix();
            mesh.setMatrixAt(i, _dummy.matrix);
            dirty = true;
          }
          continue;
        }

        const pulseTime = pollinationPulsesRef.current.get(data.id);
        let visitNod = 0;
        if (pulseTime !== undefined) {
          const age = t - pulseTime;
          if (age >= 0 && age < 1.1) {
            visitNod = Math.sin(age * 16) * Math.exp(-age * 3.8) * 0.18;
          } else if (age >= 1.1) {
            pollinationPulsesRef.current.delete(data.id);
          }
        }

        const sway = Math.sin(t * 1.28 + data.phase + data.x * 0.75) * (0.022 + pg.stem * 0.032);
        const fScale = pal.flowerScale;
        const sXZ = data.scale * (0.45 + pg.leaves * 0.42 + pg.bloom * 0.18) * fScale;
        const sY = data.scale * (0.28 + pg.stem * 0.52 + pg.bloom * 0.22) * (1 + Math.abs(visitNod) * 0.18) * fScale;

        _dummy.position.set(data.x, data.y - 0.025, data.z);
        _dummy.rotation.set(
          data.tiltX * 0.65 + sway * 0.45 + visitNod,
          data.rotY,
          data.tiltZ * 0.65 + sway + visitNod * 0.6,
        );
        _dummy.scale.set(sXZ, sY, sXZ);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
        dirty = true;
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    }
  });

  if (variations.length === 0) return null;

  return (
    <group name="garden-flowers-glb">
      {variations.map((v, vIdx) => {
        const list = buckets.get(v.name) ?? [];
        if (list.length === 0) return null;
        return (
          <instancedMesh
            key={v.name}
            ref={(el) => {
              meshRefs.current[vIdx] = el;
            }}
            name={`flowers-${v.name}`}
            args={[v.geometry, sharedMaterial, list.length]}
            frustumCulled={false}
            castShadow={castShadow}
            receiveShadow={castShadow}
          />
        );
      })}
    </group>
  );
}

/* ============================================================================
 * STAGE 3 — Remaining 10 Japanese-theme GLB Components
 * ============================================================================ */

const _colorTmp = new THREE.Color();

/**
 * Helper to extract a single normalized, bottom-centered BufferGeometry + cloned
 * MeshStandardMaterial from a 1-mesh GLB asset.
 */
function extractNormalizedSingleMesh(
  scene: THREE.Object3D,
  mode: 'height' | 'span' | 'unitBox' | 'stonePath',
  targetValue: number,
  options?: {
    centerY?: boolean;
    keepWhiteColor?: boolean;
    roughness?: number;
    alphaTest?: number;
    doubleSide?: boolean;
  },
): { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } | null {
  scene.updateMatrixWorld(true);
  let mesh: THREE.Mesh | null = null;
  scene.traverse((child) => {
    if (!mesh && child instanceof THREE.Mesh && child.geometry) {
      mesh = child;
    }
  });
  if (!mesh) return null;
  const targetMesh = mesh as THREE.Mesh;

  const geo = targetMesh.geometry.clone();
  geo.applyMatrix4(targetMesh.matrixWorld);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (bb) {
    if (mode === 'unitBox') {
      const sx = 1 / Math.max(1e-6, bb.max.x - bb.min.x);
      const sy = 1 / Math.max(1e-6, bb.max.y - bb.min.y);
      const sz = 1 / Math.max(1e-6, bb.max.z - bb.min.z);
      const cx = (bb.min.x + bb.max.x) * 0.5;
      const cz = (bb.min.z + bb.max.z) * 0.5;
      geo.scale(sx, sy, sz);
      geo.translate(-cx * sx, -bb.min.y * sy, -cz * sz);
    } else if (mode === 'stonePath') {
      // Fit horizontal X/Z to [-1, 1] diameter so instance scale (rx, 1, rz) matches stepping-stone radii
      const sx = 2 / Math.max(1e-6, bb.max.x - bb.min.x);
      const sz = 2 / Math.max(1e-6, bb.max.z - bb.min.z);
      const sy = targetValue / Math.max(1e-6, bb.max.y - bb.min.y);
      const cx = (bb.min.x + bb.max.x) * 0.5;
      const cz = (bb.min.z + bb.max.z) * 0.5;
      geo.scale(sx, sy, sz);
      geo.translate(-cx * sx, -bb.min.y * sy, -cz * sz);
    } else if (mode === 'span') {
      const norm = computeSpanScaleAndOffset(
        [bb.min.x, bb.min.y, bb.min.z],
        [bb.max.x, bb.max.y, bb.max.z],
        targetValue,
        options?.centerY ?? false,
      );
      geo.scale(norm.scale, norm.scale, norm.scale);
      geo.translate(norm.offset[0], norm.offset[1], norm.offset[2]);
    } else {
      const norm = computeNormalizedScaleAndOffset(
        [bb.min.x, bb.min.y, bb.min.z],
        [bb.max.x, bb.max.y, bb.max.z],
        targetValue,
      );
      geo.scale(norm.scale, norm.scale, norm.scale);
      geo.translate(norm.offset[0], norm.offset[1], norm.offset[2]);
    }
  }
  geo.computeBoundingSphere();

  const rawMat = Array.isArray(targetMesh.material) ? targetMesh.material[0] : targetMesh.material;
  const mat =
    rawMat instanceof THREE.MeshStandardMaterial
      ? rawMat.clone()
      : new THREE.MeshStandardMaterial({ color: '#FFFFFF' });
  mat.metalness = 0;
  mat.roughness = options?.roughness ?? Math.max(0.75, mat.roughness);
  if (options?.keepWhiteColor || mat.map) {
    mat.color.set('#FFFFFF');
  }
  if (mat.map) {
    mat.map.colorSpace = THREE.SRGBColorSpace;
  }
  if (options?.alphaTest !== undefined) {
    mat.alphaTest = options.alphaTest;
    mat.transparent = false;
  }
  if (options?.doubleSide) {
    mat.side = THREE.DoubleSide;
  }
  mat.needsUpdate = true;
  return { geometry: geo, material: mat };
}

/**
 * `Bamboo.glb` — multi-stalk bamboo cluster instanced spaciously at flanking
 * valley boundaries (1 draw call total, replacing procedural culm/ring/leaf stacks).
 */
export function InstancedBambooGLB({
  culms,
  growthRef,
  quality,
  castShadow,
  season = 'spring',
}: {
  culms: BambooCulm[];
  growthRef: React.MutableRefObject<number>;
  quality: QualityTier;
  castShadow: boolean;
  season?: GardenSeason;
}) {
  const gltf = useGLTF(MODEL_PATHS.bamboo);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const asset = useMemo(
    () =>
      extractNormalizedSingleMesh(gltf.scene, 'height', MODEL_TARGET_HEIGHTS.bamboo, {
        roughness: 0.72,
        doubleSide: true,
      }),
    [gltf.scene],
  );

  useEffect(() => {
    return () => {
      asset?.geometry.dispose();
      asset?.material.dispose();
    };
  }, [asset]);

  // Strictly cap to the approved maximum of 6 outer-edge bamboo clumps
  const clumps = useMemo(() => {
    void quality;
    return selectSpacedIndices(culms, 1.0, 6);
  }, [culms, quality]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || clumps.length === 0) return;
    const bambooTints = getSeasonPalette(season).bambooTints;
    clumps.forEach((_, idx) => {
      _colorTmp.set(bambooTints[idx % bambooTints.length]);
      mesh.setColorAt(idx, _colorTmp);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [clumps, season]);

  const lastBambooUpdateRef = useRef(-1);
  const lastBambooProgressRef = useRef(-1);

  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const mesh = meshRef.current;
    if (!mesh || clumps.length === 0) return;
    const t = clock.getElapsedTime();
    const p = growthRef.current;
    const minInterval = quality === 'low' ? 0.06 : 0.033;
    if (Math.abs(p - lastBambooProgressRef.current) < 0.001 && t - lastBambooUpdateRef.current < minInterval) {
      return;
    }
    lastBambooUpdateRef.current = t;
    lastBambooProgressRef.current = p;

    const g = computeGardenGrowth(p);

    for (let i = 0; i < clumps.length; i++) {
      const c = clumps[i];
      const grow = THREE.MathUtils.clamp(
        (g.treeBloom - c.delay * 0.35) / (1 - c.delay * 0.35),
        0.72,
        1,
      );
      const heightVar = 0.94 + ((i * 37) % 10) * 0.02;
      const hScale = (c.height / MODEL_TARGET_HEIGHTS.bamboo) * grow * heightVar;
      const wScale = 0.4 + (i % 3) * 0.055;
      const swayX = Math.sin(t * 0.68 + c.phase + c.x * 0.4) * 0.022;
      const swayZ = Math.cos(t * 0.56 + c.phase) * 0.018;

      _dummy.position.set(c.x, c.y - 0.1, c.z);
      _dummy.rotation.set(c.leanX * 0.78 + swayX, c.phase * 1.7, c.leanZ * 0.72 + swayZ);
      _dummy.scale.set(wScale, hScale, wScale);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (!asset || clumps.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      name="bamboo-groves-glb"
      args={[asset.geometry, asset.material, clumps.length]}
      frustumCulled={false}
      castShadow={castShadow}
      receiveShadow={castShadow}
    />
  );
}

/**
 * `Rocks.glb` — single `InstancedMesh` draw call replacing procedural rock spheres
 * across the waterfall cliff, pond shoreline, and tributary spring.
 */
export function InstancedRocksGLB({
  rocks,
  castShadow,
}: {
  rocks: RockPlacement[];
  castShadow: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.rocks);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const asset = useMemo(
    () =>
      extractNormalizedSingleMesh(gltf.scene, 'unitBox', 1, {
        keepWhiteColor: true,
        roughness: 0.9,
      }),
    [gltf.scene],
  );

  useEffect(() => {
    return () => {
      asset?.geometry.dispose();
      asset?.material.dispose();
    };
  }, [asset]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || rocks.length === 0) return;
    rocks.forEach((rk, i) => {
      // Keep Rocks.glb true to its broad flat natural ratio (3.79 : 1 : 3.27) along pond rim
      _dummy.position.set(rk.x, rk.y - 0.04, rk.z);
      _dummy.rotation.set(0, rk.rotY, 0);
      _dummy.scale.set(rk.sx, rk.sy, rk.sz);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);

      _colorTmp.set(rk.colorHex).multiplyScalar(0.84);
      mesh.setColorAt(i, _colorTmp);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [rocks]);

  if (!asset || rocks.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      name="garden-rocks-glb"
      args={[asset.geometry, asset.material, rocks.length]}
      frustumCulled={false}
      castShadow={castShadow}
      receiveShadow={castShadow}
    />
  );
}





/**
 * `Pragoda.glb` (exact filename spelling) — merges 285 raw sub-meshes down into
 * just 3 shared BufferGeometries by material for mobile/60 FPS efficiency.
 */
export function PragodaGLB({
  position,
  rotY,
  scale,
  castShadow,
  season = 'spring',
  growthRef,
}: {
  position: [number, number, number];
  rotY: number;
  scale: number;
  castShadow: boolean;
  season?: GardenSeason;
  growthRef?: React.MutableRefObject<number>;
}) {
  const gltf = useGLTF(MODEL_PATHS.pragoda);
  const roofMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const lastSnowRef = useRef(-1);

  const merged = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const norm = computeNormalizedScaleAndOffset(
      [box.min.x, box.min.y, box.min.z],
      [box.max.x, box.max.y, box.max.z],
      MODEL_TARGET_HEIGHTS.pragoda,
    );
    const normMatrix = new THREE.Matrix4()
      .makeTranslation(norm.offset[0], norm.offset[1], norm.offset[2])
      .multiply(new THREE.Matrix4().makeScale(norm.scale, norm.scale, norm.scale));

    const darkWood: THREE.BufferGeometry[] = [];
    const warmTrim: THREE.BufferGeometry[] = [];
    const roofTiles: THREE.BufferGeometry[] = [];
    const tmpMat = new THREE.Matrix4();

    gltf.scene.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !child.geometry) return;
      const mat = Array.isArray(child.material) ? child.material[0] : child.material;
      const name = (mat?.name || '').toLowerCase();
      tmpMat.multiplyMatrices(normMatrix, child.matrixWorld);
      const geo = sanitizeForMerge(child.geometry, tmpMat, false);

      if (name.includes('crayfish')) {
        warmTrim.push(geo);
      } else if (name.includes('03___')) {
        roofTiles.push(geo);
      } else {
        darkWood.push(geo);
      }
    });

    const mergeList = (list: THREE.BufferGeometry[]) => {
      if (list.length === 0) return null;
      const out = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (out) out.computeBoundingSphere();
      return out;
    };

    return {
      darkWoodGeo: mergeList(darkWood),
      warmTrimGeo: mergeList(warmTrim),
      roofGeo: mergeList(roofTiles),
    };
  }, [gltf.scene]);

  useEffect(() => {
    return () => {
      merged.darkWoodGeo?.dispose();
      merged.warmTrimGeo?.dispose();
      merged.roofGeo?.dispose();
    };
  }, [merged]);

  useFrame(() => {
    if (!roofMatRef.current) return;
    const p = growthRef ? growthRef.current : 0;
    const snow = computeWinterSnowAmount(p, season);
    if (Math.abs(snow - lastSnowRef.current) < 0.004) return;
    lastSnowRef.current = snow;
    _colorTmp.copy(_ROOF_BASE_COL).lerp(_ROOF_SNOW_COL, snow * 0.72);
    roofMatRef.current.color.copy(_colorTmp);
    roofMatRef.current.roughness = THREE.MathUtils.lerp(0.64, 0.88, snow);
  });

  useEffect(() => {
    lastSnowRef.current = -1;
  }, [season]);

  return (
    <group
      name="temple-pagoda-glb"
      position={[position[0], position[1] - 0.14, position[2]]}
      rotation={[0, rotY, 0]}
      scale={scale}
    >
      {merged.darkWoodGeo && (
        <mesh geometry={merged.darkWoodGeo} castShadow={castShadow} receiveShadow={castShadow}>
          <meshStandardMaterial color="#563928" roughness={0.84} metalness={0} />
        </mesh>
      )}
      {merged.warmTrimGeo && (
        <mesh geometry={merged.warmTrimGeo} castShadow={castShadow} receiveShadow={castShadow}>
          <meshStandardMaterial color="#BE9368" roughness={0.76} metalness={0} />
        </mesh>
      )}
      {merged.roofGeo && (
        <mesh geometry={merged.roofGeo} castShadow={castShadow} receiveShadow={castShadow}>
          <meshStandardMaterial ref={roofMatRef} color="#3B4752" roughness={0.64} metalness={0.04} />
        </mesh>
      )}
    </group>
  );
}



/**
 * Shared geometry/material loader hook for `Butterfly.glb` (unrigged — animated
 * via gentle whole-mesh banking and wing-flap squash/stretch).
 */
export function useButterflyAsset() {
  const gltf = useGLTF(MODEL_PATHS.butterfly);
  const asset = useMemo(
    () =>
      extractNormalizedSingleMesh(gltf.scene, 'span', MODEL_TARGET_HEIGHTS.butterflySpan, {
        centerY: true,
        roughness: 0.58,
        doubleSide: true,
      }),
    [gltf.scene],
  );
  useEffect(() => {
    return () => {
      asset?.geometry.dispose();
      asset?.material.dispose();
    };
  }, [asset]);
  return asset;
}



/**
 * `grass.glb` — instanced clumps around water margins, rocks, path edges & roots
 * with modest instance caps (8,540 tris/source), spatial outward growth, and
 * gentle wind sway.
 */
export function InstancedGrassClumpsGLB({
  grass,
  growthRef,
  quality,
  castShadow,
  season = 'spring',
}: {
  grass: GrassInstanceV2[];
  growthRef: React.MutableRefObject<number>;
  quality: QualityTier;
  castShadow: boolean;
  season?: GardenSeason;
}) {
  const gltf = useGLTF(MODEL_PATHS.grass);
  const meshARef = useRef<THREE.InstancedMesh>(null);
  const meshBRef = useRef<THREE.InstancedMesh>(null);
  const matARef = useRef<THREE.MeshStandardMaterial | null>(null);
  const matBRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const parts = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry) {
        meshes.push(child);
      }
    });
    const out = meshes.slice(0, 2).map((m, idx) => {
      const geo = m.geometry.clone();
      geo.applyMatrix4(m.matrixWorld);
      geo.computeBoundingSphere();
      const rawMat = Array.isArray(m.material) ? m.material[0] : m.material;
      const mat =
        rawMat instanceof THREE.MeshStandardMaterial
          ? rawMat.clone()
          : new THREE.MeshStandardMaterial({ color: idx === 0 ? '#5D863F' : '#3C6E3A' });
      mat.metalness = 0;
      mat.roughness = 0.88;
      mat.side = THREE.DoubleSide;
      // Soften raw neon glTF greens toward peaceful Japanese garden moss tones
      mat.color.set(idx === 0 ? '#7E9E62' : '#587A4A');
      mat.needsUpdate = true;
      return { geometry: geo, material: mat };
    });
    return out;
  }, [gltf.scene]);

  useEffect(() => {
    matARef.current = parts[0]?.material ?? null;
    matBRef.current = parts[1]?.material ?? null;
    return () => {
      parts.forEach((p) => {
        p.geometry.dispose();
        p.material.dispose();
      });
    };
  }, [parts]);

  const clumps = useMemo(() => {
    const cap = quality === 'low' ? 10 : quality === 'medium' ? 20 : 32;
    return selectSpacedIndices(grass, 0.95, cap);
  }, [grass, quality]);

  const lastTintRef = useRef('');
  const lastGrassUpdateRef = useRef(-1);
  const lastGrassProgressRef = useRef(-1);

  useEffect(() => {
    lastTintRef.current = '';
    lastGrassProgressRef.current = -1;
  }, [season]);

  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (clumps.length === 0) return;
    const t = clock.getElapsedTime();
    const p = growthRef.current;
    const minInterval = quality === 'low' ? 0.06 : 0.033;
    if (Math.abs(p - lastGrassProgressRef.current) < 0.001 && t - lastGrassUpdateRef.current < minInterval) {
      return;
    }
    lastGrassUpdateRef.current = t;
    lastGrassProgressRef.current = p;

    const m = computeSeasonalMood(p, season);
    const pal = getSeasonPalette(season);
    const tintKey = `${season}:${m.grassTint}`;
    if (lastTintRef.current !== tintKey) {
      lastTintRef.current = tintKey;
      const gA = season === 'spring' ? _GRASS_COL_A : _SEASON_COL_A.set(pal.grassColors[0]);
      const gB = season === 'spring' ? _GRASS_COL_B : _SEASON_COL_B.set(pal.grassColors[1] ?? pal.grassColors[0]);
      if (matARef.current) {
        _colorTmp.set(m.grassTint).multiply(gA);
        matARef.current.color.copy(_colorTmp);
      }
      if (matBRef.current) {
        _colorTmp.set(m.grassTint).multiply(gB);
        matBRef.current.color.copy(_colorTmp);
      }
    }

    const mA = meshARef.current;
    const mB = meshBRef.current;
    for (let i = 0; i < clumps.length; i++) {
      const b = clumps[i];
      // Expand organically outward from lake spring across 12–78%
      const local =
        0.12 + 0.92 * spatialGrowth(p, b.x, b.z, POND_CENTER[0], POND_CENTER[1], 0.12, 0.78, 12.0, i + 1);
      const sway = Math.sin(t * 1.15 + b.phase + b.x * 0.5) * (0.022 + local * 0.032);
      _dummy.position.set(b.x, b.y - 0.025, b.z);
      _dummy.rotation.set(b.tiltX * 0.4 + sway, b.rotY, sway * 0.4);
      _dummy.scale.set(b.scaleXZ * 0.82, b.scaleY * local * 0.92, b.scaleXZ * 0.82);
      _dummy.updateMatrix();
      mA?.setMatrixAt(i, _dummy.matrix);
      mB?.setMatrixAt(i, _dummy.matrix);
    }
    if (mA) mA.instanceMatrix.needsUpdate = true;
    if (mB) mB.instanceMatrix.needsUpdate = true;
  });

  if (parts.length === 0 || clumps.length === 0) return null;

  return (
    <group name="grass-clumps-glb">
      {parts[0] && (
        <instancedMesh
          ref={meshARef}
          args={[parts[0].geometry, parts[0].material, clumps.length]}
          frustumCulled={false}
          receiveShadow={castShadow}
        />
      )}
      {parts[1] && (
        <instancedMesh
          ref={meshBRef}
          args={[parts[1].geometry, parts[1].material, clumps.length]}
          frustumCulled={false}
          receiveShadow={castShadow}
        />
      )}
    </group>
  );
}


/**
 * Shared geometry/material loader hook for `Flying_Gull.glb` (normalized down
 * from raw 88.5-unit span to ~1.05m soaring silhouette).
 */
export function useFlyingGullAsset() {
  const gltf = useGLTF(MODEL_PATHS.flyingGull);
  const asset = useMemo(
    () =>
      extractNormalizedSingleMesh(gltf.scene, 'span', MODEL_TARGET_HEIGHTS.flyingGullSpan, {
        centerY: true,
        roughness: 0.65,
        doubleSide: true,
      }),
    [gltf.scene],
  );
  useEffect(() => {
    return () => {
      asset?.geometry.dispose();
      asset?.material.dispose();
    };
  }, [asset]);
  return asset;
}

