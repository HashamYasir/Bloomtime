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
  TORII_GATE_ALIGN_ROT_Y,
  computeFootprintTransform,
  computeNormalizedScaleAndOffset,
  computeSpanScaleAndOffset,
  selectFlowerVariation,
  selectSpacedIndices,
} from './modelPaths';
import type { BambooCulm, GrassInstanceV2, PlantPlacement, RockPlacement } from './terrain';
import { computeMood } from './mood';

// Preload all 14 actively integrated GLB models once into drei's shared cache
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

  const blossomRef = useRef<THREE.InstancedMesh>(null);
  const blossomMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const blossomGeo = useMemo(() => new THREE.IcosahedronGeometry(0.45, 1), []);
  const blossomClusters = useMemo(
    () => [
      // Central crown dome
      { x: 0.0, y: 3.35, z: 0.0, sx: 1.32, sy: 0.88, sz: 1.24 },
      { x: -0.45, y: 3.16, z: 0.35, sx: 1.15, sy: 0.82, sz: 1.1 },
      { x: 0.52, y: 3.22, z: -0.25, sx: 1.2, sy: 0.84, sz: 1.12 },
      // Mid-upper wide Japanese cloud layers
      { x: -1.02, y: 2.86, z: 0.2, sx: 1.14, sy: 0.74, sz: 1.02 },
      { x: 1.05, y: 2.92, z: 0.35, sx: 1.12, sy: 0.72, sz: 1.04 },
      { x: -0.8, y: 2.95, z: -0.76, sx: 1.08, sy: 0.72, sz: 0.98 },
      { x: 0.78, y: 2.84, z: -0.82, sx: 1.12, sy: 0.7, sz: 1.0 },
      { x: 0.05, y: 3.0, z: 0.88, sx: 1.1, sy: 0.72, sz: 0.98 },
      { x: -0.1, y: 3.05, z: -0.92, sx: 1.08, sy: 0.72, sz: 0.96 },
      // Lower sweeping bough blossom tufts
      { x: -1.42, y: 2.52, z: 0.44, sx: 0.88, sy: 0.62, sz: 0.84 },
      { x: 1.44, y: 2.58, z: -0.1, sx: 0.92, sy: 0.64, sz: 0.86 },
      { x: -1.28, y: 2.48, z: -0.56, sx: 0.84, sy: 0.6, sz: 0.8 },
      { x: 1.08, y: 2.42, z: 0.74, sx: 0.84, sy: 0.6, sz: 0.8 },
      { x: -0.56, y: 2.56, z: 1.02, sx: 0.88, sy: 0.62, sz: 0.84 },
      { x: 0.45, y: 2.52, z: 0.98, sx: 0.82, sy: 0.58, sz: 0.78 },
      { x: 0.18, y: 3.55, z: 0.18, sx: 0.92, sy: 0.68, sz: 0.9 },
      { x: -0.42, y: 3.48, z: -0.22, sx: 0.86, sy: 0.65, sz: 0.84 },
      { x: 0.6, y: 3.42, z: 0.34, sx: 0.84, sy: 0.64, sz: 0.82 },
      { x: -1.56, y: 2.3, z: 0.08, sx: 0.7, sy: 0.54, sz: 0.68 },
      { x: 1.6, y: 2.34, z: 0.36, sx: 0.72, sy: 0.54, sz: 0.7 },
    ],
    [],
  );

  const instance = useMemo(() => {
    const base = gltf.scene.clone(true);
    base.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(base);
    const norm = computeNormalizedScaleAndOffset(
      [box.min.x, box.min.y, box.min.z],
      [box.max.x, box.max.y, box.max.z],
      MODEL_TARGET_HEIGHTS.sakuraTree,
    );

    const clonedMaterials: THREE.Material[] = [];
    const leafMaterials: THREE.MeshStandardMaterial[] = [];
    base.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = castShadow;
      child.receiveShadow = castShadow;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const nextMats = mats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        const mat = m.clone();
        clonedMaterials.push(mat);
        mat.metalness = 0;
        if (mat.name.toLowerCase().includes('leaf')) {
          leafMaterials.push(mat);
          mat.color.set('#E3BAC7');
          mat.emissive.set('#6E3048');
          mat.emissiveIntensity = 0.04;
          mat.alphaTest = 0.25;
          mat.transparent = false;
          mat.side = THREE.DoubleSide;
          mat.roughness = 0.78;
          mat.needsUpdate = true;
        } else {
          mat.color.set('#4D362E');
          mat.roughness = 0.9;
        }
        return mat;
      });
      child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
    });

    return {
      object: base,
      scale: norm.scale,
      offset: norm.offset,
      clonedMaterials,
      leafMaterials,
    };
  }, [gltf.scene, castShadow]);

  useEffect(() => {
    const mesh = blossomRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const palette = ['#F9D2DD', '#F4B8CB', '#FCE2EA', '#EDABC0'];
    const c = new THREE.Color();
    blossomClusters.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set((i % 3) * 0.22, i * 0.85, (i % 2) * 0.16);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      c.set(palette[i % palette.length]);
      mesh.setColorAt(i, c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [blossomClusters]);

  useEffect(() => {
    return () => {
      blossomGeo.dispose();
      instance.clonedMaterials.forEach((m) => m.dispose());
    };
  }, [blossomGeo, instance]);

  useFrame(({ clock }) => {
    if (!rootRef.current) return;
    const g = computeGardenGrowth(growthRef.current);
    const m = computeMood(growthRef.current);
    const t = clock.getElapsedTime();
    const s = scale * (0.78 + g.treeBloom * 0.26);
    rootRef.current.scale.setScalar(s);
    rootRef.current.rotation.z = Math.sin(t * 0.58 + phase) * 0.014;
    for (let i = 0; i < instance.leafMaterials.length; i++) {
      instance.leafMaterials[i].color.set(m.sakuraTint);
      instance.leafMaterials[i].emissiveIntensity = 0.02 + m.sunOpacity * 0.12;
    }
    if (blossomRef.current) {
      // Quiet muted buds at 0%, full lush sakura clouds bursting open as session progresses
      const bloomScale = 0.26 + Math.pow(g.treeBloom, 0.72) * 0.78;
      blossomRef.current.scale.setScalar(bloomScale);
      blossomRef.current.position.y = (1 - bloomScale) * 2.1;
    }
    if (blossomMatRef.current) {
      blossomMatRef.current.color.set(m.sakuraTint);
      blossomMatRef.current.emissiveIntensity = 0.04 + m.sunOpacity * 0.16;
    }
  });

  return (
    <group position={[position[0], position[1] - 0.05, position[2]]} rotation={[0, rotY, 0]}>
      <group ref={rootRef}>
        <primitive
          object={instance.object}
          scale={instance.scale}
          position={instance.offset}
        />
        <instancedMesh
          ref={blossomRef}
          name="sakura-blossom-canopy"
          args={[blossomGeo, undefined, blossomClusters.length]}
          castShadow={castShadow}
          receiveShadow={castShadow}
        >
          <meshStandardMaterial
            ref={blossomMatRef}
            color="#F6C8D6"
            emissive="#7A364E"
            emissiveIntensity={0.08}
            roughness={0.82}
            metalness={0}
          />
        </instancedMesh>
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

    const clonedMaterials: THREE.Material[] = [];
    cloned.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = false;
      child.receiveShadow = castShadow;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const next = mats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        const mat = m.clone();
        clonedMaterials.push(mat);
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

    return { object: cloned, scale: fit.scale, offset: fit.offset, clonedMaterials };
  }, [gltf.scene, targetWidth, targetDepth, targetHeight, castShadow]);

  useEffect(() => {
    return () => {
      normalized.clonedMaterials.forEach((m) => m.dispose());
    };
  }, [normalized]);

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
    const base = gltf.scene.clone(true);
    base.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(base);
    const norm = computeNormalizedScaleAndOffset(
      [box.min.x, box.min.y, box.min.z],
      [box.max.x, box.max.y, box.max.z],
      MODEL_TARGET_HEIGHTS.mapleTree,
    );

    const clonedMaterials: THREE.Material[] = [];
    const leafMaterials: THREE.MeshStandardMaterial[] = [];
    base.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = castShadow;
      child.receiveShadow = castShadow;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const nextMats = mats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        const mat = m.clone();
        clonedMaterials.push(mat);
        mat.metalness = 0;
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
        }
        if (mat.name.toLowerCase().includes('leave') || mat.name.toLowerCase().includes('leaf')) {
          leafMaterials.push(mat);
          mat.alphaTest = 0.34;
          mat.transparent = false;
          mat.side = THREE.DoubleSide;
          mat.roughness = 0.78;
          mat.color.set('#8B7D7D');
          mat.needsUpdate = true;
        } else {
          mat.roughness = 0.92;
        }
        return mat;
      });
      child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
    });

    return {
      object: base,
      scale: norm.scale,
      offset: norm.offset,
      clonedMaterials,
      leafMaterials,
    };
  }, [gltf.scene, castShadow]);

  useEffect(() => {
    return () => {
      instance.clonedMaterials.forEach((m) => m.dispose());
    };
  }, [instance]);

  useFrame(({ clock }) => {
    if (!rootRef.current) return;
    const g = computeGardenGrowth(growthRef.current);
    const m = computeMood(growthRef.current);
    const t = clock.getElapsedTime();
    const s = scale * (0.74 + g.treeBloom * 0.28);
    rootRef.current.scale.setScalar(s);
    rootRef.current.rotation.z = Math.sin(t * 0.52 + phase) * 0.012;
    for (let i = 0; i < instance.leafMaterials.length; i++) {
      instance.leafMaterials[i].color.set(m.mapleTint);
    }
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
 * `tori_gate.glb` — PCA-aligned (+0.8419 rad) to face squarely along local Z,
 * normalized to `MODEL_TARGET_HEIGHTS.toriGate` with bottom-center pivot y=0,
 * softened matte vermilion (`#C04332`) & dark charcoal (`#2F3438`) materials.
 */
export function ToriiGateGLB({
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
  const gltf = useGLTF(MODEL_PATHS.toriGate);

  const instance = useMemo(() => {
    const alignGroup = new THREE.Group();
    const cloned = gltf.scene.clone(true);
    // Correct diagonal export orientation so gate width runs cleanly along local X
    cloned.rotation.y = TORII_GATE_ALIGN_ROT_Y;
    alignGroup.add(cloned);
    alignGroup.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(alignGroup);
    const norm = computeNormalizedScaleAndOffset(
      [box.min.x, box.min.y, box.min.z],
      [box.max.x, box.max.y, box.max.z],
      MODEL_TARGET_HEIGHTS.toriGate,
    );

    const clonedMaterials: THREE.Material[] = [];
    cloned.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = castShadow;
      child.receiveShadow = castShadow;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const next = mats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        const mat = m.clone();
        clonedMaterials.push(mat);
        const name = (mat.name || '').toLowerCase();
        // mat14 = bright vermilion wood; mat23 = harsh near-black trim
        if (name.includes('14') || mat.color.r > 0.5) {
          mat.color.set('#C04332');
          mat.roughness = 0.68;
          mat.metalness = 0;
        } else {
          mat.color.set('#2F3438');
          mat.roughness = 0.78;
          mat.metalness = 0.04;
        }
        mat.needsUpdate = true;
        return mat;
      });
      child.material = Array.isArray(child.material) ? next : next[0];
    });

    return {
      object: alignGroup,
      scale: norm.scale,
      offset: norm.offset,
      clonedMaterials,
    };
  }, [gltf.scene, castShadow]);

  useEffect(() => {
    return () => {
      instance.clonedMaterials.forEach((m) => m.dispose());
    };
  }, [instance]);

  return (
    <group
      name="torii-gate-glb"
      position={[position[0], position[1] - 0.04, position[2]]}
      rotation={[0, rotY, 0]}
      scale={scale}
    >
      <primitive
        object={instance.object}
        scale={instance.scale}
        position={instance.offset}
      />
    </group>
  );
}

/**
 * `grass_opt.glb` — lightweight blade-subsampled clumps (368 tris, 2 draw calls)
 * instanced cleanly around water margins, rocks, path edges & roots with gentle
 * wind sway and mood-synced grass tinting.
 */
export function InstancedGrassClumpsGLB({
  grass,
  growthRef,
  quality,
  castShadow,
}: {
  grass: GrassInstanceV2[];
  growthRef: React.MutableRefObject<number>;
  quality: QualityTier;
  castShadow: boolean;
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
    const cap = quality === 'low' ? 28 : quality === 'medium' ? 56 : 84;
    return selectSpacedIndices(grass, 0.72, cap);
  }, [grass, quality]);

  useFrame(({ clock }) => {
    if (clumps.length === 0) return;
    const t = clock.getElapsedTime();
    const gState = computeGardenGrowth(growthRef.current);
    const m = computeMood(growthRef.current);

    if (matARef.current) {
      _colorTmp.set(m.grassTint).multiply(new THREE.Color('#8BA86B'));
      matARef.current.color.copy(_colorTmp);
    }
    if (matBRef.current) {
      _colorTmp.set(m.grassTint).multiply(new THREE.Color('#5F804E'));
      matBRef.current.color.copy(_colorTmp);
    }

    const mA = meshARef.current;
    const mB = meshBRef.current;
    for (let i = 0; i < clumps.length; i++) {
      const b = clumps[i];
      const local = THREE.MathUtils.clamp(
        (gState.grassGrowth - b.delay * 0.45) / (1 - b.delay * 0.45),
        0.16,
        1.05,
      );
      const sway = Math.sin(t * 1.15 + b.phase + b.x * 0.5) * (0.025 + local * 0.035);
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

