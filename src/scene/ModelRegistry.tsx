import { Component, ReactNode, useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityTier } from '../utils/detectSoftwareGl';
import { computeGardenGrowth, computePlantProgress } from '../utils/growthMath';
import {
  ACTIVE_MODEL_PATHS,
  ALL_FLOWER_VARIATION_NAMES,
  FlowerVariationName,
  MODEL_PATHS,
  MODEL_TARGET_HEIGHTS,
  computeFootprintTransform,
  computeNormalizedScaleAndOffset,
  computeSpanScaleAndOffset,
  selectFlowerVariation,
  selectSpacedIndices,
} from './modelPaths';
import type { BambooCulm, PlantPlacement, RockPlacement } from './terrain';

// Preload all 13 actively integrated GLB models once into drei's shared cache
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

interface SakuraTreeGLBProps {
  position: [number, number, number];
  rotY: number;
  scale: number;
  growthRef: React.MutableRefObject<number>;
  castShadow: boolean;
  phase: number;
}

/**
 * Shared normalized template cache for `Sakura_Tree.glb`.
 */
let _sakuraTemplateCache: {
  group: THREE.Group;
  scale: number;
  offset: [number, number, number];
} | null = null;

export function SakuraTreeGLB({
  position,
  rotY,
  scale,
  growthRef,
  castShadow,
  phase,
}: SakuraTreeGLBProps) {
  const gltf = useGLTF(MODEL_PATHS.sakuraTree);
  const rootRef = useRef<THREE.Group>(null);

  const instance = useMemo(() => {
    if (!_sakuraTemplateCache) {
      const base = gltf.scene.clone(true);
      base.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(base);
      const norm = computeNormalizedScaleAndOffset(
        [box.min.x, box.min.y, box.min.z],
        [box.max.x, box.max.y, box.max.z],
        MODEL_TARGET_HEIGHTS.sakuraTree,
      );

      base.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const nextMats = mats.map((m) => {
          if (!(m instanceof THREE.MeshStandardMaterial)) return m;
          const mat = m.clone();
          mat.metalness = 0;
          if (mat.name.toLowerCase().includes('leaf') || mat.map) {
            // Preserve the original embedded texture UVs/orientation (zero extra VRAM/flipY issues)
            // and tint its soft foliage card to authentic cherry-blossom sakura pink.
            mat.color.set('#F7B9CC');
            mat.emissive.set('#4A2030');
            mat.emissiveIntensity = 0.12;
            mat.alphaTest = 0.3;
            mat.transparent = false;
            mat.side = THREE.DoubleSide;
            mat.roughness = 0.72;
            mat.needsUpdate = true;
          } else {
            // Warm cherry-bark wood trunk
            mat.color.set('#4A3229');
            mat.roughness = 0.9;
          }
          return mat;
        });
        child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
      });

      _sakuraTemplateCache = {
        group: base,
        scale: norm.scale,
        offset: norm.offset,
      };
    }

    const cloned = _sakuraTemplateCache.group.clone(true);
    cloned.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = castShadow;
        child.receiveShadow = castShadow;
      }
    });
    return {
      object: cloned,
      scale: _sakuraTemplateCache.scale,
      offset: _sakuraTemplateCache.offset,
    };
  }, [gltf.scene, castShadow]);

  useFrame(({ clock }) => {
    if (!rootRef.current) return;
    const g = computeGardenGrowth(growthRef.current);
    const t = clock.getElapsedTime();
    const s = scale * (0.72 + g.treeBloom * 0.32);
    rootRef.current.scale.setScalar(s);
    rootRef.current.rotation.z = Math.sin(t * 0.58 + phase) * 0.014;
  });

  return (
    <group position={[position[0], position[1] - 0.05, position[2]]} rotation={[0, rotY, 0]}>
      <group ref={rootRef}>
        <primitive
          object={instance.object}
          scale={instance.scale}
          position={instance.offset}
        />
      </group>
    </group>
  );
}

/**
 * Loads `Stone_Lantern.glb` (30 raw sub-meshes at 1.33M-unit height) and merges
 * it into exactly 3 shared, grounded BufferGeometries (stone body, firebox, glass)
 * normalized to 1.0m height with bottom-center pivot (minY = 0).
 */
export function useNormalizedStoneLantern() {
  const gltf = useGLTF(MODEL_PATHS.stoneLantern);

  return useMemo(() => {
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
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (merged) {
        merged.computeBoundingSphere();
      }
      return merged;
    };

    return {
      stoneGeo: mergeSafe(stoneParts),
      fireboxGeo: mergeSafe(fireboxParts),
      glassGeo: mergeSafe(glassParts),
    };
  }, [gltf.scene]);
}

interface PondGLBProps {
  center: [number, number];
  baseY: number;
  targetWidth: number;
  targetDepth: number;
  targetHeight: number;
  castShadow: boolean;
}

/**
 * Integrates `Pond.glb` cleanly beneath the living koi water plane so the
 * procedural ripples, swimming koi fish, lotus pads, and Focus Path Step 3
 * golden lotus ring remain crisp and animated above its sculpted basin.
 */
export function PondGLB({
  center,
  baseY,
  targetWidth,
  targetDepth,
  targetHeight,
  castShadow,
}: PondGLBProps) {
  const gltf = useGLTF(MODEL_PATHS.pond);

  const normalized = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const fit = computeFootprintTransform(
      [box.min.x, box.min.y, box.min.z],
      [box.max.x, box.max.y, box.max.z],
      targetWidth,
      targetHeight,
      targetDepth,
    );

    cloned.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = false;
      child.receiveShadow = castShadow;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const next = mats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        const mat = m.clone();
        mat.metalness = 0;
        mat.roughness = 0.86;
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.color.set('#FFFFFF');
        }
        return mat;
      });
      child.material = Array.isArray(child.material) ? next : next[0];
    });

    return { object: cloned, scale: fit.scale, offset: fit.offset };
  }, [gltf.scene, targetWidth, targetDepth, targetHeight, castShadow]);

  return (
    <group
      name="japanese-pond-glb"
      position={[center[0], baseY - 0.08, center[1]]}
    >
      <primitive
        object={normalized.object}
        scale={normalized.scale}
        position={normalized.offset}
      />
    </group>
  );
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

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const gNow = growthRef.current;

    for (let vIdx = 0; vIdx < variations.length; vIdx++) {
      const mesh = meshRefs.current[vIdx];
      if (!mesh) continue;
      const list = buckets.get(variations[vIdx].name);
      if (!list || list.length === 0) continue;

      for (let i = 0; i < list.length; i++) {
        const data = list[i];
        const pg = computePlantProgress(gNow, data.emergeStart, data.emergeEnd);
        if (pg.overall <= 0.005) {
          _dummy.position.set(data.x, data.y - 5, data.z);
          _dummy.scale.setScalar(0.0001);
          _dummy.updateMatrix();
          mesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }

        const pulseTime = pollinationPulsesRef.current.get(data.id);
        let visitNod = 0;
        if (pulseTime !== undefined) {
          const age = t - pulseTime;
          if (age >= 0 && age < 1.1) {
            visitNod = Math.sin(age * 16) * Math.exp(-age * 3.8) * 0.18;
          }
        }

        const sway = Math.sin(t * 1.28 + data.phase + data.x * 0.75) * (0.022 + pg.stem * 0.032);
        const sXZ = data.scale * (0.45 + pg.leaves * 0.42 + pg.bloom * 0.18);
        const sY = data.scale * (0.28 + pg.stem * 0.52 + pg.bloom * 0.22) * (1 + Math.abs(visitNod) * 0.18);

        _dummy.position.set(data.x, data.y - 0.025, data.z);
        _dummy.rotation.set(
          data.tiltX * 0.65 + sway * 0.45 + visitNod,
          data.rotY,
          data.tiltZ * 0.65 + sway + visitNod * 0.6,
        );
        _dummy.scale.set(sXZ, sY, sXZ);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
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
}: {
  culms: BambooCulm[];
  growthRef: React.MutableRefObject<number>;
  quality: QualityTier;
  castShadow: boolean;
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
    clumps.forEach((_, idx) => {
      // Muted authentic jade-olive bamboo tones
      _colorTmp.set(idx % 3 === 0 ? '#6E895C' : idx % 3 === 1 ? '#5D774C' : '#7C9866');
      mesh.setColorAt(idx, _colorTmp);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [clumps]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh || clumps.length === 0) return;
    const t = clock.getElapsedTime();
    const g = computeGardenGrowth(growthRef.current);

    for (let i = 0; i < clumps.length; i++) {
      const c = clumps[i];
      const grow = THREE.MathUtils.clamp(
        (g.treeBloom - c.delay * 0.35) / (1 - c.delay * 0.35),
        0.72,
        1,
      );
      const hScale = (c.height / MODEL_TARGET_HEIGHTS.bamboo) * grow;
      const wScale = 0.42 + (i % 3) * 0.05;
      const swayX = Math.sin(t * 0.68 + c.phase + c.x * 0.4) * 0.018;
      const swayZ = Math.cos(t * 0.56 + c.phase) * 0.014;

      _dummy.position.set(c.x, c.y - 0.1, c.z);
      _dummy.rotation.set(c.leanX * 0.25 + swayX, c.phase * 1.7, c.leanZ * 0.25 + swayZ);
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
 * `Stone_Pathway.glb` — single `InstancedMesh` draw call for all stepping stones,
 * matching each stone's exact footprint so Focus Path Step 1 golden rings align cleanly.
 */
export function InstancedStonePathwayGLB({
  stones,
  getHeight,
  castShadow,
}: {
  stones: { x: number; z: number; rx: number; rz: number; rotY: number }[];
  getHeight: (x: number, z: number) => number;
  castShadow: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.stonePathway);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const asset = useMemo(
    () =>
      extractNormalizedSingleMesh(gltf.scene, 'stonePath', MODEL_TARGET_HEIGHTS.stonePathwayHeight, {
        roughness: 0.88,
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
    if (!mesh || stones.length === 0) return;
    stones.forEach((st, i) => {
      const sy = getHeight(st.x, st.z);
      _dummy.position.set(st.x, sy - 0.018, st.z);
      _dummy.rotation.set(0, st.rotY, 0);
      _dummy.scale.set(st.rx * 1.15, 1, st.rz * 1.15);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [stones, getHeight]);

  if (!asset || stones.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      name="stone-pathway-glb"
      args={[asset.geometry, asset.material, stones.length]}
      frustumCulled={false}
      castShadow={castShadow}
      receiveShadow={castShadow}
    />
  );
}

/**
 * `Bridge.glb` — arched wooden footbridge spanning the main stream at BRIDGE_ANCHOR.
 */
export function BridgeGLB({
  position,
  rotY,
  castShadow,
}: {
  position: [number, number, number];
  rotY: number;
  castShadow: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.bridge);

  const asset = useMemo(() => {
    const extracted = extractNormalizedSingleMesh(gltf.scene, 'span', MODEL_TARGET_HEIGHTS.bridgeSpan, {
      roughness: 0.84,
    });
    if (extracted) {
      // Warm weathered cedar tint matching village timberwork
      extracted.material.color.set('#8E5A38');
    }
    return extracted;
  }, [gltf.scene]);

  useEffect(() => {
    return () => {
      asset?.geometry.dispose();
      asset?.material.dispose();
    };
  }, [asset]);

  if (!asset) return null;

  return (
    <group
      name="arched-bridge-glb"
      position={[position[0], position[1] - 0.06, position[2]]}
      rotation={[0, rotY, 0]}
    >
      <mesh
        geometry={asset.geometry}
        material={asset.material}
        castShadow={castShadow}
        receiveShadow={castShadow}
      />
    </group>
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
}: {
  position: [number, number, number];
  rotY: number;
  scale: number;
  castShadow: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.pragoda);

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

  return (
    <group
      name="temple-pagoda-glb"
      position={[position[0], position[1] - 0.14, position[2]]}
      rotation={[0, rotY, 0]}
      scale={scale}
    >
      {merged.darkWoodGeo && (
        <mesh geometry={merged.darkWoodGeo} castShadow={castShadow} receiveShadow={castShadow}>
          <meshStandardMaterial color="#593B2A" roughness={0.86} metalness={0} />
        </mesh>
      )}
      {merged.warmTrimGeo && (
        <mesh geometry={merged.warmTrimGeo} castShadow={castShadow} receiveShadow={castShadow}>
          <meshStandardMaterial color="#C5986A" roughness={0.78} metalness={0} />
        </mesh>
      )}
      {merged.roofGeo && (
        <mesh geometry={merged.roofGeo} castShadow={castShadow} receiveShadow={castShadow}>
          <meshStandardMaterial color="#3E4952" roughness={0.74} metalness={0} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Shared normalized template cache for `House_1.glb`.
 */
let _house1Cache: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } | null = null;

export function House1GLB({
  position,
  rotY,
  scale = 1,
  castShadow,
}: {
  position: [number, number, number];
  rotY: number;
  scale?: number;
  castShadow: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.house1);

  const asset = useMemo(() => {
    if (!_house1Cache) {
      _house1Cache = extractNormalizedSingleMesh(gltf.scene, 'height', MODEL_TARGET_HEIGHTS.house1, {
        roughness: 0.86,
      });
    }
    return _house1Cache;
  }, [gltf.scene]);

  if (!asset) return null;

  return (
    <group
      name="village-house1-glb"
      position={[position[0], position[1] - 0.12, position[2]]}
      rotation={[0, rotY, 0]}
      scale={scale}
    >
      <mesh
        geometry={asset.geometry}
        material={asset.material}
        castShadow={castShadow}
        receiveShadow={castShadow}
      />
    </group>
  );
}

/**
 * Shared normalized template cache for `Maple_Tree.glb` (10k tris, 16MB VRAM).
 */
let _mapleTemplateCache: {
  group: THREE.Group;
  scale: number;
  offset: [number, number, number];
} | null = null;

export function MapleTreeGLB({
  position,
  rotY,
  scale,
  growthRef,
  castShadow,
  phase,
}: {
  position: [number, number, number];
  rotY: number;
  scale: number;
  growthRef: React.MutableRefObject<number>;
  castShadow: boolean;
  phase: number;
}) {
  const gltf = useGLTF(MODEL_PATHS.mapleTree);
  const rootRef = useRef<THREE.Group>(null);

  const instance = useMemo(() => {
    if (!_mapleTemplateCache) {
      const base = gltf.scene.clone(true);
      base.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(base);
      const norm = computeNormalizedScaleAndOffset(
        [box.min.x, box.min.y, box.min.z],
        [box.max.x, box.max.y, box.max.z],
        MODEL_TARGET_HEIGHTS.mapleTree,
      );

      base.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const nextMats = mats.map((m) => {
          if (!(m instanceof THREE.MeshStandardMaterial)) return m;
          const mat = m.clone();
          mat.metalness = 0;
          if (mat.map) {
            mat.map.colorSpace = THREE.SRGBColorSpace;
          }
          if (mat.name.toLowerCase().includes('leave') || mat.name.toLowerCase().includes('leaf')) {
            mat.alphaTest = 0.34;
            mat.transparent = false;
            mat.side = THREE.DoubleSide;
            mat.roughness = 0.78;
            mat.color.set('#F5D8C8');
            mat.needsUpdate = true;
          } else {
            mat.roughness = 0.92;
          }
          return mat;
        });
        child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
      });

      _mapleTemplateCache = {
        group: base,
        scale: norm.scale,
        offset: norm.offset,
      };
    }

    const cloned = _mapleTemplateCache.group.clone(true);
    cloned.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = castShadow;
        child.receiveShadow = castShadow;
      }
    });
    return {
      object: cloned,
      scale: _mapleTemplateCache.scale,
      offset: _mapleTemplateCache.offset,
    };
  }, [gltf.scene, castShadow]);

  useFrame(({ clock }) => {
    if (!rootRef.current) return;
    const g = computeGardenGrowth(growthRef.current);
    const t = clock.getElapsedTime();
    const s = scale * (0.74 + g.treeBloom * 0.28);
    rootRef.current.scale.setScalar(s);
    rootRef.current.rotation.z = Math.sin(t * 0.52 + phase) * 0.012;
  });

  return (
    <group
      name="maple-tree-glb"
      position={[position[0], position[1] - 0.08, position[2]]}
      rotation={[0, rotY, 0]}
    >
      <group ref={rootRef}>
        <primitive
          object={instance.object}
          scale={instance.scale}
          position={instance.offset}
        />
      </group>
    </group>
  );
}

/**
 * Shared geometry/material loader hook for `Butterfly.glb` (unrigged — animated
 * via gentle whole-mesh banking and wing-flap squash/stretch).
 */
export function useButterflyAsset() {
  const gltf = useGLTF(MODEL_PATHS.butterfly);
  return useMemo(
    () =>
      extractNormalizedSingleMesh(gltf.scene, 'span', MODEL_TARGET_HEIGHTS.butterflySpan, {
        centerY: true,
        roughness: 0.58,
        doubleSide: true,
      }),
    [gltf.scene],
  );
}

/**
 * Shared geometry/material loader hook for `Flying_Gull.glb` (normalized down
 * from raw 88.5-unit span to ~1.05m soaring silhouette).
 */
export function useFlyingGullAsset() {
  const gltf = useGLTF(MODEL_PATHS.flyingGull);
  return useMemo(
    () =>
      extractNormalizedSingleMesh(gltf.scene, 'span', MODEL_TARGET_HEIGHTS.flyingGullSpan, {
        centerY: true,
        roughness: 0.65,
        doubleSide: true,
      }),
    [gltf.scene],
  );
}

