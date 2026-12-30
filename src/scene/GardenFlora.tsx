import { Suspense, memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QualityTier } from '../utils/detectSoftwareGl';
import { JAPANESE_THEME } from '../utils/japaneseTheme';
import { computeGardenGrowth, computePlantProgress, computeRainPresence, spatialGrowth, staggeredGrowth } from '../utils/growthMath';
import {
  createFernFrondGeometry,
  createFoliageCardClusterGeometry,
  createGrassTuftGeometry,
  createLeafGeometry,
  createPetalGeometry,
  createTaperedTubeGeometry,
} from './geometries';
import {
  BambooCulm,
  FernPlacement,
  GardenLayoutV2,
  POND_CENTER,
  PlantPlacement,
  ShrubPlacement,
  TreePlacement,
} from './terrain';
import { GardenTextureSet } from './textures';
import {
  InstancedBambooGLB,
  InstancedFlowersGLB,
  InstancedGrassClumpsGLB,
  ModelErrorBoundary,
} from './ModelRegistry';
import { HandcraftedTree } from './HandcraftedTrees';
import { computeSeasonalMood } from './mood';
import { type GardenSeason, getSeasonPalette } from './seasons';

interface GardenFloraProps {
  layout: GardenLayoutV2;
  textures: GardenTextureSet;
  growthRef: React.MutableRefObject<number>;
  pollinationPulsesRef: React.MutableRefObject<Map<number, number>>;
  quality: QualityTier;
  season?: GardenSeason;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface BranchSpec {
  pts: THREE.Vector3[];
  r0: number;
  r1: number;
  flare?: number;
}

interface FoliageSpec {
  pos: [number, number, number];
  scale: [number, number, number];
  rot: [number, number, number];
  tint: string;
}

function getTreeBlueprint(species: TreePlacement['species']): {
  branches: BranchSpec[];
  clusters: FoliageSpec[];
} {
  if (species === 'pine') {
    return {
      branches: [
        // Rugged wind-sculpted main trunk
        {
          pts: [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0.22, 0.58, 0.08),
            new THREE.Vector3(-0.18, 1.28, -0.06),
            new THREE.Vector3(0.18, 1.98, 0.1),
            new THREE.Vector3(0.06, 2.52, -0.02),
          ],
          r0: 0.16,
          r1: 0.055,
          flare: 1.9,
        },
        // Flared roots
        {
          pts: [new THREE.Vector3(0.06, 0.24, 0.06), new THREE.Vector3(0.36, 0.05, 0.28), new THREE.Vector3(0.56, -0.08, 0.42)],
          r0: 0.075,
          r1: 0.025,
        },
        {
          pts: [new THREE.Vector3(-0.08, 0.22, -0.04), new THREE.Vector3(-0.34, 0.06, -0.22), new THREE.Vector3(-0.54, -0.08, -0.34)],
          r0: 0.07,
          r1: 0.022,
        },
        // Dramatic sweeping niwaki arms
        {
          pts: [new THREE.Vector3(0.04, 1.05, 0.02), new THREE.Vector3(0.68, 1.18, 0.24), new THREE.Vector3(1.18, 1.14, 0.3)],
          r0: 0.082,
          r1: 0.028,
        },
        {
          pts: [new THREE.Vector3(-0.12, 1.48, -0.04), new THREE.Vector3(-0.68, 1.62, 0.14), new THREE.Vector3(-1.12, 1.56, 0.08)],
          r0: 0.075,
          r1: 0.026,
        },
        {
          pts: [new THREE.Vector3(0.14, 1.92, 0.08), new THREE.Vector3(0.62, 2.08, -0.22), new THREE.Vector3(0.95, 2.05, -0.28)],
          r0: 0.058,
          r1: 0.02,
        },
        {
          pts: [new THREE.Vector3(0.06, 2.28, -0.02), new THREE.Vector3(-0.34, 2.46, -0.2), new THREE.Vector3(-0.58, 2.42, -0.18)],
          r0: 0.046,
          r1: 0.018,
        },
      ],
      clusters: [
        // Flat cloud-pruned niwaki pads resting cleanly on each arm
        { pos: [1.14, 1.24, 0.28], scale: [1.44, 0.58, 1.18], rot: [0.06, 0.4, -0.08], tint: '#E6F2E4' },
        { pos: [0.84, 1.28, 0.18], scale: [1.08, 0.5, 0.96], rot: [0, 1.2, 0.04], tint: '#D2E4CF' },
        { pos: [-1.06, 1.66, 0.08], scale: [1.4, 0.56, 1.15], rot: [-0.04, 2.1, 0.06], tint: '#E8F4E6' },
        { pos: [-0.68, 1.72, 0.22], scale: [1.0, 0.46, 0.9], rot: [0.08, 0.6, 0], tint: '#D4E6D1' },
        { pos: [0.88, 2.14, -0.24], scale: [1.22, 0.52, 1.04], rot: [0.04, -0.8, -0.06], tint: '#ECF6EA' },
        { pos: [-0.46, 2.52, -0.14], scale: [1.08, 0.5, 0.96], rot: [0, 1.8, 0.05], tint: '#DCEBDC' },
        { pos: [0.08, 2.66, 0.02], scale: [1.26, 0.56, 1.08], rot: [0.06, 0.2, 0], tint: '#F0F7EE' },
        { pos: [0.32, 2.58, 0.2], scale: [0.94, 0.48, 0.88], rot: [-0.06, 2.4, 0], tint: '#D6E8D3' },
      ],
    };
  }

  if (species === 'maple') {
    return {
      branches: [
        // Slender curving trunk
        {
          pts: [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0.14, 0.72, 0.06),
            new THREE.Vector3(0.36, 1.48, -0.05),
            new THREE.Vector3(0.72, 2.14, 0.08),
          ],
          r0: 0.125,
          r1: 0.042,
          flare: 1.8,
        },
        // Flared roots
        {
          pts: [new THREE.Vector3(0.05, 0.22, 0.05), new THREE.Vector3(0.3, 0.04, 0.24), new THREE.Vector3(0.48, -0.07, 0.34)],
          r0: 0.058,
          r1: 0.018,
        },
        {
          pts: [new THREE.Vector3(-0.04, 0.2, -0.05), new THREE.Vector3(-0.28, 0.05, -0.2), new THREE.Vector3(-0.46, -0.07, -0.3)],
          r0: 0.055,
          r1: 0.018,
        },
        // Tiered graceful spreading maple limbs
        {
          pts: [new THREE.Vector3(0.18, 0.98, 0.04), new THREE.Vector3(-0.34, 1.44, 0.22), new THREE.Vector3(-0.84, 1.72, 0.14)],
          r0: 0.072,
          r1: 0.022,
        },
        {
          pts: [new THREE.Vector3(0.32, 1.38, -0.04), new THREE.Vector3(0.88, 1.72, 0.28), new THREE.Vector3(1.36, 1.92, 0.32)],
          r0: 0.064,
          r1: 0.018,
        },
        {
          pts: [new THREE.Vector3(0.36, 1.56, -0.04), new THREE.Vector3(-0.08, 2.02, -0.36), new THREE.Vector3(-0.34, 2.28, -0.5)],
          r0: 0.055,
          r1: 0.016,
        },
        {
          pts: [new THREE.Vector3(0.56, 1.88, 0.04), new THREE.Vector3(0.24, 2.38, 0.24), new THREE.Vector3(0.08, 2.6, 0.2)],
          r0: 0.046,
          r1: 0.014,
        },
      ],
      clusters: [
        { pos: [0.84, 2.28, 0.06], scale: [1.54, 0.82, 1.32], rot: [0.1, 0.3, -0.06], tint: '#FFF2E6' },
        { pos: [1.36, 1.98, 0.28], scale: [1.3, 0.68, 1.12], rot: [0.06, 1.4, -0.14], tint: '#FFD9B8' },
        { pos: [0.14, 2.62, 0.18], scale: [1.38, 0.76, 1.2], rot: [-0.05, 0.9, 0.08], tint: '#FFE7CC' },
        { pos: [-0.36, 2.32, -0.46], scale: [1.32, 0.72, 1.14], rot: [0.08, 2.2, 0.1], tint: '#FFD4BA' },
        { pos: [-0.82, 1.82, 0.14], scale: [1.4, 0.74, 1.22], rot: [-0.06, 1.8, 0.12], tint: '#FFDEC4' },
        { pos: [-0.32, 1.98, 0.34], scale: [1.18, 0.64, 1.06], rot: [0.12, 0.5, 0.06], tint: '#F5C6A8' },
        { pos: [0.52, 2.1, -0.32], scale: [1.14, 0.65, 1.05], rot: [-0.08, -0.7, -0.05], tint: '#FFE0C2' },
        { pos: [0.96, 2.48, -0.14], scale: [1.1, 0.64, 1.0], rot: [0.04, 2.8, 0], tint: '#FFF0DC' },
      ],
    };
  }

  // Hero Sakura (Cherry Blossom) — gnarled leaning trunk, flared roots, multi-branch fork, airy blossom crown
  return {
    branches: [
      {
        pts: [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0.18, 0.78, 0.08),
          new THREE.Vector3(0.52, 1.66, -0.04),
          new THREE.Vector3(0.92, 2.42, 0.1),
        ],
        r0: 0.165,
        r1: 0.05,
        flare: 1.95,
      },
      // Flared surface roots hugging the moss
      {
        pts: [new THREE.Vector3(0.06, 0.25, 0.08), new THREE.Vector3(0.38, 0.06, 0.32), new THREE.Vector3(0.62, -0.08, 0.48)],
        r0: 0.075,
        r1: 0.022,
      },
      {
        pts: [new THREE.Vector3(-0.08, 0.22, -0.02), new THREE.Vector3(-0.34, 0.05, 0.18), new THREE.Vector3(-0.56, -0.08, 0.28)],
        r0: 0.068,
        r1: 0.02,
      },
      {
        pts: [new THREE.Vector3(0.02, 0.24, -0.08), new THREE.Vector3(0.18, 0.06, -0.34), new THREE.Vector3(0.3, -0.08, -0.54)],
        r0: 0.064,
        r1: 0.018,
      },
      // Primary & secondary spreading limbs
      {
        pts: [new THREE.Vector3(0.24, 1.08, 0.04), new THREE.Vector3(-0.34, 1.64, 0.24), new THREE.Vector3(-0.88, 2.02, 0.18)],
        r0: 0.086,
        r1: 0.026,
      },
      {
        pts: [new THREE.Vector3(-0.28, 1.62, 0.22), new THREE.Vector3(-0.56, 2.08, -0.26), new THREE.Vector3(-0.8, 2.34, -0.44)],
        r0: 0.05,
        r1: 0.016,
      },
      {
        pts: [new THREE.Vector3(0.46, 1.54, -0.02), new THREE.Vector3(1.06, 1.92, 0.34), new THREE.Vector3(1.52, 2.18, 0.42)],
        r0: 0.072,
        r1: 0.02,
      },
      {
        pts: [new THREE.Vector3(0.68, 2.0, 0.02), new THREE.Vector3(0.32, 2.58, -0.28), new THREE.Vector3(0.12, 2.86, -0.36)],
        r0: 0.058,
        r1: 0.018,
      },
      {
        pts: [new THREE.Vector3(0.76, 2.18, 0.06), new THREE.Vector3(1.18, 2.66, -0.22), new THREE.Vector3(1.42, 2.82, -0.3)],
        r0: 0.048,
        r1: 0.015,
      },
    ],
    clusters: [
      { pos: [1.0, 2.62, 0.12], scale: [1.46, 1.04, 1.32], rot: [0.06, 0.35, -0.05], tint: '#FFF6F8' },
      { pos: [0.24, 2.9, -0.26], scale: [1.34, 0.96, 1.2], rot: [-0.08, 1.2, 0.08], tint: '#FFFFFF' },
      { pos: [1.54, 2.32, 0.36], scale: [1.22, 0.86, 1.12], rot: [0.1, 2.1, -0.1], tint: '#FCE0E8' },
      { pos: [1.36, 2.82, -0.28], scale: [1.12, 0.82, 1.02], rot: [-0.05, 0.8, 0], tint: '#FFF0F4' },
      { pos: [-0.88, 2.16, 0.16], scale: [1.32, 0.94, 1.2], rot: [0.08, 1.7, 0.1], tint: '#FFF3F6' },
      { pos: [-0.72, 2.42, -0.38], scale: [1.16, 0.86, 1.06], rot: [-0.06, 2.6, 0.08], tint: '#FBE2EA' },
      { pos: [-0.26, 2.48, 0.34], scale: [1.22, 0.88, 1.1], rot: [0.12, 0.5, 0.04], tint: '#FFF8FA' },
      { pos: [0.64, 2.28, 0.44], scale: [1.08, 0.8, 1.0], rot: [0.04, -0.6, -0.04], tint: '#FCE4EC' },
      { pos: [0.62, 2.88, 0.24], scale: [1.04, 0.78, 0.96], rot: [-0.04, 1.9, 0.04], tint: '#FFFFFF' },
    ],
  };
}

function JapaneseTree({
  data,
  textures,
  clusterGeo,
  growthRef,
  castShadow,
  quality,
}: {
  data: TreePlacement;
  textures: GardenTextureSet;
  clusterGeo: THREE.BufferGeometry;
  growthRef: React.MutableRefObject<number>;
  castShadow: boolean;
  quality: QualityTier;
}) {
  const canopyRef = useRef<THREE.Group>(null);
  const clusterRefs = useRef<(THREE.Mesh | null)[]>([]);
  const blueprint = useMemo(() => getTreeBlueprint(data.species), [data.species]);

  const branchGeos = useMemo(() => {
    const radSeg = quality === 'low' ? 6 : 8;
    const tubSeg = quality === 'low' ? 9 : 13;
    return blueprint.branches.map((b) =>
      createTaperedTubeGeometry(b.pts, b.r0, b.r1, tubSeg, radSeg, b.flare ?? 1),
    );
  }, [blueprint, quality]);

  useEffect(() => {
    return () => {
      branchGeos.forEach((g) => g.dispose());
    };
  }, [branchGeos]);

  const barkMap = data.species === 'pine' ? textures.barkPineMap : textures.barkSakuraMap;
  const leafMap =
    data.species === 'pine'
      ? textures.pineNeedleMap
      : data.species === 'maple'
        ? textures.mapleClusterMap
        : textures.sakuraClusterMap;
  const barkTint = data.species === 'maple' ? '#8A7B74' : '#FFFFFF';
  const clustersToShow =
    quality === 'low' ? blueprint.clusters.slice(0, Math.max(6, blueprint.clusters.length - 1)) : blueprint.clusters;

  const treeMats = useMemo(() => {
    const bark = new THREE.MeshStandardMaterial({
      map: barkMap,
      bumpMap: textures.barkBump,
      bumpScale: 0.04,
      color: barkTint,
      roughness: 0.92,
    });
    const byTint = new Map<string, THREE.MeshStandardMaterial>();
    for (const cl of blueprint.clusters) {
      if (!byTint.has(cl.tint)) {
        byTint.set(
          cl.tint,
          new THREE.MeshStandardMaterial({
            map: leafMap,
            alphaTest: 0.38,
            color: cl.tint,
            roughness: data.species === 'pine' ? 0.86 : 0.78,
            side: THREE.DoubleSide,
          }),
        );
      }
    }
    return { bark, byTint };
  }, [barkMap, textures.barkBump, barkTint, blueprint.clusters, leafMap, data.species]);

  useEffect(() => {
    return () => {
      treeMats.bark.dispose();
      treeMats.byTint.forEach((m) => m.dispose());
    };
  }, [treeMats]);

  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const p = growthRef.current;
    const t = clock.getElapsedTime();
    if (canopyRef.current) {
      const windCalm = 0.62 + 0.38 * computeRainPresence(p);
      canopyRef.current.rotation.z = Math.sin(t * 0.6 + data.x * 0.7) * 0.018 * windCalm;
    }
    const startW = data.species === 'pine' ? 0.22 : 0.30;
    const endW = data.species === 'pine' ? 0.65 : 0.78;
    const minS = data.species === 'pine' ? 0.56 : 0.24;
    clusterRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const cl = blueprint.clusters[idx];
      if (!cl) return;
      const wave = staggeredGrowth(p, idx * 17 + data.x * 11, startW, endW, 0.58);
      const s = minS + wave * (1 - minS);
      mesh.scale.set(cl.scale[0] * s, cl.scale[1] * s, cl.scale[2] * s);
    });
  });

  return (
    <group
      position={[data.x, data.y - 0.06, data.z]}
      rotation={[0, data.rotY, 0]}
      scale={data.scale}
    >
      {/* Flared roots, tapered gnarled trunk, primary limbs & secondary branches */}
      {branchGeos.map((geo, idx) => (
        <mesh
          key={idx}
          geometry={geo}
          material={treeMats.bark}
          castShadow={castShadow}
          receiveShadow={castShadow}
        />
      ))}

      {/* Volumetric crossed alpha-cutout blossom / maple leaf / pine needle canopy */}
      <group ref={canopyRef}>
        {clustersToShow.map((cl, idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              clusterRefs.current[idx] = el;
            }}
            geometry={clusterGeo}
            material={treeMats.byTint.get(cl.tint)}
            position={cl.pos}
            rotation={cl.rot}
            scale={cl.scale}
            castShadow={castShadow}
          />
        ))}
      </group>
    </group>
  );
}

function BambooGrove({
  culms,
  textures,
  growthRef,
  castShadow,
}: {
  culms: BambooCulm[];
  textures: GardenTextureSet;
  growthRef: React.MutableRefObject<number>;
  castShadow: boolean;
}) {
  const stalkRef = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<THREE.InstancedMesh>(null);
  const leafRef = useRef<THREE.InstancedMesh>(null);

  const ringCount = culms.length * 4;
  const leafCount = culms.length * 3;

  useEffect(() => {
    if (stalkRef.current) {
      culms.forEach((_, idx) => {
        const shade = idx % 3 === 0 ? '#5D8652' : idx % 3 === 1 ? '#6B965D' : '#4E7748';
        _color.set(shade);
        stalkRef.current!.setColorAt(idx, _color);
      });
      if (stalkRef.current.instanceColor) stalkRef.current.instanceColor.needsUpdate = true;
    }
    if (leafRef.current) {
      for (let i = 0; i < leafCount; i++) {
        _color.set(i % 2 === 0 ? '#E8F2E2' : '#D4E6CC');
        leafRef.current.setColorAt(i, _color);
      }
      if (leafRef.current.instanceColor) leafRef.current.instanceColor.needsUpdate = true;
    }
  }, [culms, leafCount]);

  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const t = clock.getElapsedTime();
    const g = computeGardenGrowth(growthRef.current);

    if (stalkRef.current && ringRef.current && leafRef.current) {
      for (let i = 0; i < culms.length; i++) {
        const c = culms[i];
        const grow = THREE.MathUtils.clamp((g.treeBloom - c.delay * 0.48) / (1 - c.delay * 0.48), 0.34, 1);
        const h = c.height * grow;
        const swayX = Math.sin(t * 0.72 + c.phase + c.x * 0.4) * 0.032;
        const swayZ = Math.cos(t * 0.62 + c.phase) * 0.022;
        const rx = c.leanX + swayX;
        const rz = c.leanZ + swayZ;

        _dummy.position.set(c.x, c.y + h * 0.5 - 0.06, c.z);
        _dummy.rotation.set(rx, 0, rz);
        _dummy.scale.set(c.radius, h, c.radius);
        _dummy.updateMatrix();
        stalkRef.current.setMatrixAt(i, _dummy.matrix);

        for (let r = 0; r < 4; r++) {
          const frac = 0.18 + r * 0.21;
          const ry = h * frac;
          _dummy.position.set(
            c.x + Math.sin(rz) * -ry,
            c.y + ry - 0.06,
            c.z + Math.sin(rx) * ry,
          );
          _dummy.rotation.set(rx, 0, rz);
          _dummy.scale.set(c.radius * 1.28, 0.028, c.radius * 1.28);
          _dummy.updateMatrix();
          ringRef.current.setMatrixAt(i * 4 + r, _dummy.matrix);
        }

        // 3 graceful alpha-cutout bamboo leaf sprays along upper culm
        for (let l = 0; l < 3; l++) {
          const ly = h * (0.64 + l * 0.14);
          const ls = 0.42 + grow * 0.24 - l * 0.05;
          const side = l % 2 === 0 ? 1 : -1;
          _dummy.position.set(
            c.x + Math.sin(rz) * -ly + side * 0.18,
            c.y + ly,
            c.z + Math.sin(rx) * ly + (l === 1 ? 0.12 : -0.06),
          );
          _dummy.rotation.set(rx + 0.2, c.phase + l * 2.15, rz - side * 0.35);
          _dummy.scale.set(ls, ls, ls);
          _dummy.updateMatrix();
          leafRef.current.setMatrixAt(i * 3 + l, _dummy.matrix);
        }
      }
      stalkRef.current.instanceMatrix.needsUpdate = true;
      ringRef.current.instanceMatrix.needsUpdate = true;
      leafRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  if (culms.length === 0) return null;

  return (
    <group name="bamboo-groves">
      <instancedMesh ref={stalkRef} args={[undefined, undefined, culms.length]} frustumCulled={false} castShadow={castShadow}>
        <cylinderGeometry args={[0.88, 1.05, 1, 7]} />
        <meshStandardMaterial color="#FFFFFF" roughness={0.58} />
      </instancedMesh>
      <instancedMesh ref={ringRef} args={[undefined, undefined, ringCount]} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 7]} />
        <meshStandardMaterial color="#C2CFA2" roughness={0.72} />
      </instancedMesh>
      <instancedMesh ref={leafRef} args={[undefined, undefined, leafCount]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial
          map={textures.bambooLeafMap}
          alphaTest={0.36}
          color="#FFFFFF"
          roughness={0.76}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
    </group>
  );
}

/** Graceful arching woodland fern rosettes framing rocks, pond & bamboo */
function FernCluster({
  data,
  frondGeo,
  frondMatEven,
  frondMatOdd,
  growthRef,
}: {
  data: FernPlacement;
  frondGeo: THREE.BufferGeometry;
  frondMatEven: THREE.Material;
  frondMatOdd: THREE.Material;
  growthRef: React.MutableRefObject<number>;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!ref.current) return;
    const g = computeGardenGrowth(growthRef.current);
    const local = THREE.MathUtils.clamp((g.shrubGrowth - data.delay * 0.45) / (1 - data.delay * 0.45), 0.25, 1);
    const sway = Math.sin(clock.getElapsedTime() * 1.15 + data.x) * 0.03;
    ref.current.scale.setScalar(data.scale * local);
    ref.current.rotation.z = sway;
  });

  return (
    <group ref={ref} position={[data.x, data.y - 0.02, data.z]} rotation={[0, data.rotY, 0]}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <group key={i} rotation={[0, (i / 6) * Math.PI * 2 + (i % 2) * 0.14, 0]}>
          <mesh
            geometry={frondGeo}
            material={i % 2 === 0 ? frondMatEven : frondMatOdd}
            rotation={[i % 2 === 0 ? -0.35 : -0.58, 0, 0]}
            scale={[1, i % 2 === 0 ? 1 : 0.85, i % 2 === 0 ? 1 : 0.88]}
          />
        </group>
      ))}
    </group>
  );
}

interface ShrubSharedAssets {
  blossomGeo: THREE.BufferGeometry;
  leafMats: THREE.Material[];
  getBlossomMat: (hex: string) => THREE.Material;
}

function ShrubCluster({
  data,
  shared,
  clusterGeo,
  growthRef,
  castShadow,
}: {
  data: ShrubPlacement;
  shared: ShrubSharedAssets;
  clusterGeo: THREE.BufferGeometry;
  growthRef: React.MutableRefObject<number>;
  castShadow: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const blossomRef = useRef<THREE.Group>(null);
  const baseMat = shared.leafMats[data.colorIndex % shared.leafMats.length];
  const hiMat = shared.leafMats[(data.colorIndex + 1) % shared.leafMats.length];
  const blossomMat = data.hasBlossoms ? shared.getBlossomMat(data.blossomColor) : undefined;

  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const p = growthRef.current;
    const raw = THREE.MathUtils.clamp(
      (p - data.emergeStart) / (data.emergeEnd - data.emergeStart),
      0,
      1,
    );
    const s = 0.28 + raw * 0.72;
    const t = clock.getElapsedTime();
    if (grpRef.current) {
      grpRef.current.scale.set(
        s * data.scale,
        s * data.scale * (0.96 + Math.sin(t * 0.9 + data.x) * 0.015),
        s * data.scale,
      );
    }
    if (blossomRef.current) {
      const b = THREE.MathUtils.smoothstep(p, data.emergeStart + 0.16, data.emergeEnd + 0.1);
      blossomRef.current.scale.setScalar(Math.max(0.001, b));
      blossomRef.current.visible = b > 0.02;
    }
  });

  return (
    <group ref={grpRef} position={[data.x, data.y - 0.03, data.z]} rotation={[0, data.rotY, 0]}>
      {/* Organic layered foliage shrub built from crossed botanical clusters */}
      <mesh geometry={clusterGeo} material={baseMat} position={[0, 0.22, 0]} scale={[0.92, 0.62, 0.86]} castShadow={castShadow} />
      <mesh geometry={clusterGeo} material={hiMat} position={[0.24, 0.18, 0.1]} rotation={[0, 1.2, 0]} scale={[0.7, 0.5, 0.68]} />
      <mesh geometry={clusterGeo} material={baseMat} position={[-0.22, 0.18, -0.08]} rotation={[0, 2.3, 0]} scale={[0.72, 0.52, 0.68]} />
      {data.hasBlossoms && blossomMat && (
        <group ref={blossomRef}>
          {[
            [0.14, 0.38, 0.16],
            [-0.18, 0.34, 0.12],
            [0.04, 0.44, -0.06],
            [-0.1, 0.32, -0.2],
            [0.24, 0.28, -0.1],
            [-0.26, 0.26, 0.02],
          ].map(([bx, by, bz], i) => (
            <mesh
              key={i}
              geometry={shared.blossomGeo}
              material={blossomMat}
              position={[bx, by, bz]}
              rotation={[0.2, i * 1.1, 0]}
            />
          ))}
        </group>
      )}
    </group>
  );
}

interface PlantSharedAssets {
  stemGeo: THREE.BufferGeometry;
  sphereGeo: THREE.BufferGeometry;
  wisteriaGeo: THREE.BufferGeometry;
  irisStemMat: THREE.Material;
  defaultStemMat: THREE.Material;
  irisLeafMats: THREE.Material[];
  defaultLeafMats: THREE.Material[];
  wisteriaMat: THREE.Material;
  peonyInnerMat: THREE.Material;
  getPetalMat: (hex: string, roughness: number) => THREE.Material;
  getCenterMat: (hex: string, roughness: number) => THREE.Material;
}

function GardenPlant({
  data,
  shared,
  growthRef,
  pollinationPulsesRef,
  petalGeo,
  leafGeo,
  castShadow,
}: {
  data: PlantPlacement;
  shared: PlantSharedAssets;
  growthRef: React.MutableRefObject<number>;
  pollinationPulsesRef: React.MutableRefObject<Map<number, number>>;
  petalGeo: THREE.BufferGeometry;
  leafGeo: THREE.BufferGeometry;
  castShadow: boolean;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const stemRef = useRef<THREE.Group>(null);
  const leavesRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const t = clock.getElapsedTime();
    const pg = computePlantProgress(growthRef.current, data.emergeStart, data.emergeEnd);

    if (!rootRef.current) return;
    if (pg.overall <= 0.005) {
      rootRef.current.visible = false;
      return;
    }
    rootRef.current.visible = true;

    const pulseTime = pollinationPulsesRef.current.get(data.id);
    let visitNod = 0;
    if (pulseTime !== undefined) {
      const age = t - pulseTime;
      if (age >= 0 && age < 1.1) {
        visitNod = Math.sin(age * 16) * Math.exp(-age * 3.8) * 0.22;
      }
    }

    const sway = Math.sin(t * 1.3 + data.phase + data.x * 0.8) * (0.025 + pg.stem * 0.035);
    rootRef.current.rotation.set(
      data.tiltX + sway * 0.55 + visitNod,
      data.rotY,
      data.tiltZ + sway + visitNod * 0.7,
    );

    if (stemRef.current) {
      const sy = Math.max(0.01, pg.stem * data.scale);
      stemRef.current.scale.set(
        data.scale * (0.7 + pg.stem * 0.3),
        sy,
        data.scale * (0.7 + pg.stem * 0.3),
      );
    }

    if (leavesRef.current) {
      const ls = Math.max(0.001, pg.leaves);
      leavesRef.current.scale.setScalar(ls);
      leavesRef.current.visible = pg.leaves > 0.02;
    }

    if (headRef.current) {
      const bs = Math.max(0.001, pg.bloom * (1 + Math.abs(visitNod) * 0.28));
      headRef.current.scale.setScalar(bs);
      headRef.current.visible = pg.bloom > 0.02;
    }
  });

  const isIris = data.kind === 'iris';

  return (
    <group ref={rootRef} position={[data.x, data.y - 0.02, data.z]}>
      <group ref={stemRef}>
        <mesh
          geometry={shared.stemGeo}
          material={isIris ? shared.irisStemMat : shared.defaultStemMat}
          position={[0, data.height * 0.5, 0]}
          scale={[1, data.height, 1]}
          castShadow={castShadow}
        />

        <group ref={leavesRef} position={[0, isIris ? 0.08 : data.height * 0.22, 0]}>
          {isIris ? (
            <>
              <mesh geometry={leafGeo} material={shared.irisLeafMats[0]} rotation={[-0.18, 0.2, 0]} scale={[0.28, 0.92, 0.36]} />
              <mesh geometry={leafGeo} material={shared.irisLeafMats[1]} rotation={[-0.22, Math.PI * 0.72, 0]} scale={[0.26, 0.85, 0.34]} />
              <mesh geometry={leafGeo} material={shared.irisLeafMats[2]} rotation={[-0.16, Math.PI * 1.38, 0]} scale={[0.24, 0.78, 0.32]} />
            </>
          ) : (
            <>
              <mesh geometry={leafGeo} material={shared.defaultLeafMats[0]} rotation={[-0.45, 0.35, 0]} scale={[0.56, 0.54, 0.56]} />
              <mesh geometry={leafGeo} material={shared.defaultLeafMats[1]} rotation={[-0.48, Math.PI + 0.3, 0]} scale={[0.52, 0.5, 0.52]} />
              <mesh geometry={leafGeo} material={shared.defaultLeafMats[2]} position={[0, 0.14, 0]} rotation={[-0.58, 1.8, 0]} scale={[0.42, 0.4, 0.42]} />
            </>
          )}
        </group>

        <group
          ref={headRef}
          position={[0, data.height, 0]}
          rotation={[data.kind === 'wisteria' ? 0.08 : 0.28, 0, 0]}
        >
          {data.kind === 'hydrangea' ? (
            <group>
              {[
                [0, 0.08, 0, 0],
                [0.075, 0.04, 0.045, 0.6],
                [-0.075, 0.04, 0.04, 1.8],
                [0.04, 0.035, -0.075, 2.7],
                [-0.045, 0.038, -0.07, 4.1],
                [0, 0.125, 0.02, 5.2],
              ].map(([hx, hy, hz, ry], idx) => (
                <group key={idx} position={[hx, hy, hz]} rotation={[0.3 * (idx % 2 === 0 ? 1 : -1), ry, 0]}>
                  {[0, 1, 2, 3].map((p) => (
                    <mesh
                      key={p}
                      geometry={petalGeo}
                      material={shared.getPetalMat(idx % 3 === 0 ? data.centerColor : data.petalColor, 0.5)}
                      rotation={[1.25, (p / 4) * Math.PI * 2, 0]}
                      scale={[0.36, 0.32, 0.32]}
                    />
                  ))}
                </group>
              ))}
            </group>
          ) : data.kind === 'wisteria' ? (
            <group position={[0.02, -0.14, 0]}>
              {[0, Math.PI / 2].map((ry) => (
                <mesh key={ry} geometry={shared.wisteriaGeo} material={shared.wisteriaMat} rotation={[0.14, ry, 0]} />
              ))}
            </group>
          ) : data.kind === 'iris' ? (
            <group>
              {[0, 1, 2].map((i) => (
                <group key={`f-${i}`} rotation={[0, (i / 3) * Math.PI * 2, 0]}>
                  <mesh geometry={petalGeo} material={shared.getPetalMat(data.petalColor, 0.46)} rotation={[1.82, 0, 0]} scale={[0.58, 0.86, 0.56]} />
                </group>
              ))}
              {[0, 1, 2].map((i) => (
                <group key={`s-${i}`} rotation={[0, (i / 3) * Math.PI * 2 + Math.PI / 3, 0]}>
                  <mesh geometry={petalGeo} material={shared.getPetalMat(data.petalColor, 0.42)} rotation={[0.45, 0, 0]} scale={[0.48, 0.72, 0.48]} />
                </group>
              ))}
              <mesh geometry={shared.sphereGeo} material={shared.getCenterMat(data.centerColor, 0.55)} position={[0, 0.035, 0]} scale={0.048} />
            </group>
          ) : data.kind === 'peony' ? (
            <group>
              {Array.from({ length: 7 }, (_, i) => (
                <group key={i} rotation={[0, (i / 7) * Math.PI * 2, 0]}>
                  <mesh geometry={petalGeo} material={shared.getPetalMat(data.petalColor, 0.44)} rotation={[1.08, 0, 0]} scale={[0.78, 0.74, 0.7]} />
                </group>
              ))}
              {Array.from({ length: 5 }, (_, i) => (
                <group key={`in-${i}`} rotation={[0, (i / 5) * Math.PI * 2 + 0.3, 0]}>
                  <mesh geometry={petalGeo} material={shared.peonyInnerMat} rotation={[0.62, 0, 0]} scale={[0.58, 0.56, 0.54]} />
                </group>
              ))}
              <mesh geometry={shared.sphereGeo} material={shared.getCenterMat(data.centerColor, 0.54)} position={[0, 0.045, 0]} scale={0.072} />
            </group>
          ) : data.kind === 'chrysanthemum' ? (
            <group>
              {Array.from({ length: 9 }, (_, i) => (
                <group key={i} rotation={[0, (i / 9) * Math.PI * 2, 0]}>
                  <mesh geometry={petalGeo} material={shared.getPetalMat(data.petalColor, 0.46)} rotation={[1.45, 0, 0]} scale={[0.42, 0.82, 0.42]} />
                </group>
              ))}
              {Array.from({ length: 6 }, (_, i) => (
                <group key={`c-${i}`} rotation={[0, (i / 6) * Math.PI * 2 + 0.25, 0]}>
                  <mesh geometry={petalGeo} material={shared.getPetalMat(data.petalColor, 0.44)} rotation={[0.92, 0, 0]} scale={[0.38, 0.62, 0.38]} />
                </group>
              ))}
              <mesh geometry={shared.sphereGeo} material={shared.getCenterMat(data.centerColor, 0.58)} position={[0, 0.036, 0]} scale={0.068} />
            </group>
          ) : (
            <group>
              {Array.from({ length: 5 }, (_, i) => (
                <group key={i} rotation={[0, (i / 5) * Math.PI * 2, 0]}>
                  <mesh geometry={petalGeo} material={shared.getPetalMat(data.petalColor, 0.4)} rotation={[1.18, 0, 0]} scale={[0.76, 0.68, 0.7]} />
                </group>
              ))}
              {Array.from({ length: 5 }, (_, i) => (
                <group key={`ci-${i}`} rotation={[0, (i / 5) * Math.PI * 2 + 0.32, 0]}>
                  <mesh geometry={petalGeo} material={shared.getPetalMat(data.petalColor, 0.38)} rotation={[0.74, 0, 0]} scale={[0.56, 0.52, 0.54]} />
                </group>
              ))}
              <mesh geometry={shared.sphereGeo} material={shared.getCenterMat(data.centerColor, 0.5)} position={[0, 0.045, 0]} scale={0.074} />
            </group>
          )}
        </group>
      </group>
    </group>
  );
}

/**
 * Distributed Japanese sanctuary flora:
 * Sculpted branching Sakura, Momiji maples, cloud-pruned Black Pines (matsu),
 * flanking bamboo groves with cutout sprays, woodland ferns, layered shrubs,
 * camellia/iris/peony/chrysanthemum/hydrangea/wisteria flowers, grass & florets.
 */
export const GardenFlora = memo(function GardenFlora({
  layout,
  textures,
  growthRef,
  pollinationPulsesRef,
  quality,
  season = 'spring',
}: GardenFloraProps) {
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const grassMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const floretsRef = useRef<THREE.InstancedMesh>(null);
  const castShadow = quality !== 'low';

  const geos = useMemo(() => {
    return {
      grassTuft: createGrassTuftGeometry(),
      petal: createPetalGeometry(0.4, 0.28, 0.1),
      leaf: createLeafGeometry(0.68, 0.3, 0.15),
      floret: new THREE.DodecahedronGeometry(0.062, 0),
      cluster: createFoliageCardClusterGeometry(1.05, 0.2, 0.86),
      fernFrond: createFernFrondGeometry(0.62, 0.3),
    };
  }, []);

  const fernMats = useMemo(
    () => ({
      even: new THREE.MeshStandardMaterial({
        map: textures.fernFrondMap,
        alphaTest: 0.38,
        color: '#FFFFFF',
        roughness: 0.78,
        side: THREE.DoubleSide,
      }),
      odd: new THREE.MeshStandardMaterial({
        map: textures.fernFrondMap,
        alphaTest: 0.38,
        color: '#DDEBD5',
        roughness: 0.78,
        side: THREE.DoubleSide,
      }),
    }),
    [textures.fernFrondMap],
  );

  const shrubShared = useMemo<ShrubSharedAssets & { dispose: () => void }>(() => {
    const blossomGeo = new THREE.DodecahedronGeometry(0.066, 0);
    const tints = ['#CFE4C6', '#E2F0DA', '#B8D6B0', '#D9ECD1'];
    const leafMats = tints.map(
      (color) =>
        new THREE.MeshStandardMaterial({
          map: textures.pineNeedleMap,
          alphaTest: 0.38,
          color,
          roughness: 0.88,
          side: THREE.DoubleSide,
        }),
    );
    const blossomMap = new Map<string, THREE.MeshStandardMaterial>();
    return {
      blossomGeo,
      leafMats,
      getBlossomMat: (hex: string) => {
        let mat = blossomMap.get(hex);
        if (!mat) {
          mat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.44 });
          blossomMap.set(hex, mat);
        }
        return mat;
      },
      dispose: () => {
        blossomGeo.dispose();
        leafMats.forEach((m) => m.dispose());
        blossomMap.forEach((m) => m.dispose());
        blossomMap.clear();
      },
    };
  }, [textures.pineNeedleMap]);

  const plantShared = useMemo<PlantSharedAssets & { dispose: () => void }>(() => {
    const stemGeo = new THREE.CylinderGeometry(0.012, 0.019, 1, 6);
    const sphereGeo = new THREE.SphereGeometry(1, 8, 6);
    const wisteriaGeo = new THREE.PlaneGeometry(0.24, 0.44);
    const irisStemMat = new THREE.MeshStandardMaterial({ color: '#4B7850', roughness: 0.72 });
    const defaultStemMat = new THREE.MeshStandardMaterial({ color: '#567D52', roughness: 0.72 });
    const irisLeafMats = ['#588459', '#689566', '#4D784F'].map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, side: THREE.DoubleSide }),
    );
    const defaultLeafMats = ['#6D9668', '#7FA876', '#628A5D'].map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, side: THREE.DoubleSide }),
    );
    const wisteriaMat = new THREE.MeshStandardMaterial({
      map: textures.wisteriaSprayMap,
      alphaTest: 0.35,
      color: '#FFFFFF',
      roughness: 0.58,
      side: THREE.DoubleSide,
    });
    const peonyInnerMat = new THREE.MeshStandardMaterial({
      color: '#FAF0E3',
      roughness: 0.4,
      side: THREE.DoubleSide,
    });
    const petalMap = new Map<string, THREE.MeshStandardMaterial>();
    const centerMap = new Map<string, THREE.MeshStandardMaterial>();

    return {
      stemGeo,
      sphereGeo,
      wisteriaGeo,
      irisStemMat,
      defaultStemMat,
      irisLeafMats,
      defaultLeafMats,
      wisteriaMat,
      peonyInnerMat,
      getPetalMat: (hex: string, roughness: number) => {
        const key = `${hex}-${roughness}`;
        let mat = petalMap.get(key);
        if (!mat) {
          mat = new THREE.MeshStandardMaterial({ color: hex, roughness, side: THREE.DoubleSide });
          petalMap.set(key, mat);
        }
        return mat;
      },
      getCenterMat: (hex: string, roughness: number) => {
        const key = `${hex}-${roughness}`;
        let mat = centerMap.get(key);
        if (!mat) {
          mat = new THREE.MeshStandardMaterial({ color: hex, roughness });
          centerMap.set(key, mat);
        }
        return mat;
      },
      dispose: () => {
        stemGeo.dispose();
        sphereGeo.dispose();
        wisteriaGeo.dispose();
        irisStemMat.dispose();
        defaultStemMat.dispose();
        irisLeafMats.forEach((m) => m.dispose());
        defaultLeafMats.forEach((m) => m.dispose());
        wisteriaMat.dispose();
        peonyInnerMat.dispose();
        petalMap.forEach((m) => m.dispose());
        centerMap.forEach((m) => m.dispose());
        petalMap.clear();
        centerMap.clear();
      },
    };
  }, [textures.wisteriaSprayMap]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  useEffect(() => {
    return () => {
      fernMats.even.dispose();
      fernMats.odd.dispose();
      shrubShared.dispose();
      plantShared.dispose();
    };
  }, [fernMats, shrubShared, plantShared]);

  useEffect(() => {
    const pal = getSeasonPalette(season);
    if (grassRef.current) {
      layout.grass.forEach((g, idx) => {
        const hex = season === 'spring' ? g.colorHex : pal.grassColors[idx % pal.grassColors.length];
        _color.set(hex);
        grassRef.current!.setColorAt(idx, _color);
      });
      if (grassRef.current.instanceColor) grassRef.current.instanceColor.needsUpdate = true;
    }
    if (floretsRef.current) {
      layout.florets.forEach((f, idx) => {
        const hex = season === 'spring' ? f.colorHex : pal.flowerTint;
        _color.set(hex);
        floretsRef.current!.setColorAt(idx, _color);
      });
      if (floretsRef.current.instanceColor) floretsRef.current.instanceColor.needsUpdate = true;
      floretsRef.current.visible = pal.flowerScale > 0.05;
    }
    // Re-tint woodland ferns & shrub foliage for seasonal cohesion
    const fernTints = season === 'spring'
      ? ['#FFFFFF', '#DDEBD5']
      : season === 'summer'
        ? ['#DCEFD4', '#C4E2BC']
        : season === 'autumn'
          ? ['#CFC094', '#BA9E72']
          : ['#DCE3E8', '#C6D2DC'];
    fernMats.even.color.set(fernTints[0]);
    fernMats.odd.color.set(fernTints[1]);
    const shrubBase = season === 'spring'
      ? ['#CFE4C6', '#E2F0DA', '#B8D6B0', '#D9ECD1']
      : season === 'summer'
        ? ['#A7CFA2', '#BEE0B8', '#8EB88C', '#B2D6AC']
        : season === 'autumn'
          ? ['#C8A06C', '#B87A52', '#A89464', '#CEB176']
          : ['#C9D4DE', '#D8E2EA', '#B4C1CD', '#CFD9E2'];
    shrubShared.leafMats.forEach((mat, i) => {
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.color.set(shrubBase[i % shrubBase.length]);
      }
    });
    if (plantShared.wisteriaMat instanceof THREE.MeshStandardMaterial) {
      plantShared.wisteriaMat.color.set(pal.wisteriaTint);
    }
    lastFloraTintRef.current = '';
    lastFloraPRef.current = -1;
  }, [layout, season, fernMats, shrubShared, plantShared]);

  const lastFloraTintRef = useRef('');
  const lastFloraUpdateRef = useRef(-1);
  const lastFloraPRef = useRef(-1);

  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const t = clock.getElapsedTime();
    const p = growthRef.current;
    const minInterval = quality === 'low' ? 0.06 : 0.033;
    if (Math.abs(p - lastFloraPRef.current) < 0.001 && t - lastFloraUpdateRef.current < minInterval) {
      return;
    }
    lastFloraUpdateRef.current = t;
    lastFloraPRef.current = p;

    const m = computeSeasonalMood(p, season);
    const windCalm = 0.62 + 0.38 * computeRainPresence(p);
    if (grassMatRef.current && lastFloraTintRef.current !== m.grassTint) {
      lastFloraTintRef.current = m.grassTint;
      grassMatRef.current.color.set(m.grassTint);
    }

    if (grassRef.current) {
      const list = layout.grass;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        // Pioneer shoots near spring emerge 2-30%; density fills smoothly outward 12-78%
        const wave = spatialGrowth(
          p,
          b.x,
          b.z,
          POND_CENTER[0],
          POND_CENTER[1],
          0.02,
          0.78,
          12.5,
          i + 1,
        );
        const local = 0.08 + wave * 0.98;
        const sway = Math.sin(t * 1.4 + b.phase + b.x * 0.55) * (0.03 + local * 0.055) * windCalm;
        _dummy.position.set(b.x, b.y - 0.02, b.z);
        _dummy.rotation.set(b.tiltX + sway, b.rotY, sway * 0.45);
        _dummy.scale.set(b.scaleXZ * (0.65 + wave * 0.35), b.scaleY * local, b.scaleXZ * (0.65 + wave * 0.35));
        _dummy.updateMatrix();
        grassRef.current.setMatrixAt(i, _dummy.matrix);
      }
      grassRef.current.instanceMatrix.needsUpdate = true;
    }

    if (floretsRef.current) {
      const fls = layout.florets;
      for (let i = 0; i < fls.length; i++) {
        const f = fls[i];
        const vis = spatialGrowth(
          p,
          f.x,
          f.z,
          POND_CENTER[0],
          POND_CENTER[1],
          0.26,
          0.88,
          11.0,
          i + 41,
        );
        const s = Math.max(0.0001, vis * f.scale);
        _dummy.position.set(f.x, f.y + Math.sin(t * 1.5 + f.phase) * 0.008, f.z);
        _dummy.rotation.set(0, f.phase, 0);
        _dummy.scale.set(s, s * 0.65, s);
        _dummy.updateMatrix();
        floretsRef.current.setMatrixAt(i, _dummy.matrix);
      }
      floretsRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="garden-flora">
      <instancedMesh
        ref={grassRef}
        args={[geos.grassTuft, undefined, layout.grass.length]}
        frustumCulled={false}
        receiveShadow={castShadow}
      >
        <meshStandardMaterial ref={grassMatRef} color="#FFFFFF" roughness={0.86} side={THREE.DoubleSide} />
      </instancedMesh>

      <ModelErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <InstancedGrassClumpsGLB
            grass={layout.grass}
            growthRef={growthRef}
            quality={quality}
            castShadow={castShadow}
            season={season}
          />
        </Suspense>
      </ModelErrorBoundary>

      <instancedMesh ref={floretsRef} args={[geos.floret, undefined, layout.florets.length]} frustumCulled={false}>
        <meshStandardMaterial color="#FFFFFF" roughness={0.55} />
      </instancedMesh>

      {/* Hero Japanese trees: Handcrafted twisting-trunk Sakura & Maple, plus sculpted Black Pine */}
      {layout.trees.map((tr, i) => {
        if (tr.species === 'sakura' || tr.species === 'maple') {
          return (
            <HandcraftedTree
              key={`tree-${i}`}
              position={[tr.x, tr.y, tr.z]}
              rotY={tr.rotY}
              scale={tr.scale}
              growthRef={growthRef}
              textures={textures}
              quality={quality}
              castShadow={castShadow}
              seed={101 + i * 73}
              species={tr.species}
              season={season}
            />
          );
        }
        return (
          <group key={`tree-${i}`}>
            <JapaneseTree
              data={tr}
              textures={textures}
              clusterGeo={geos.cluster}
              growthRef={growthRef}
              castShadow={castShadow}
              quality={quality}
            />
          </group>
        );
      })}

      {/* Flanking jade bamboo groves (Instanced Bamboo.glb + procedural fallback) */}
      {(() => {
        const proceduralBamboo = (
          <BambooGrove culms={layout.bamboo} textures={textures} growthRef={growthRef} castShadow={castShadow} />
        );
        return (
          <ModelErrorBoundary fallback={proceduralBamboo}>
            <Suspense fallback={proceduralBamboo}>
              <InstancedBambooGLB
                culms={layout.bamboo}
                growthRef={growthRef}
                quality={quality}
                castShadow={castShadow}
                season={season}
              />
            </Suspense>
          </ModelErrorBoundary>
        );
      })()}

      {/* Woodland fern rosettes */}
      {layout.ferns.map((fn, i) => (
        <FernCluster
          key={`fern-${i}`}
          data={fn}
          frondGeo={geos.fernFrond}
          frondMatEven={fernMats.even}
          frondMatOdd={fernMats.odd}
          growthRef={growthRef}
        />
      ))}

      {/* Layered flowering shrubs */}
      {layout.shrubs.map((sh, i) => (
        <ShrubCluster
          key={`sh-${i}`}
          data={sh}
          shared={shrubShared}
          clusterGeo={geos.cluster}
          growthRef={growthRef}
          castShadow={castShadow}
        />
      ))}

      {/* Instanced 7-variation Flowers.glb (5 clumps + 2 singles) with procedural fallback */}
      {(() => {
        const proceduralPlants = (
          <>
            {layout.plants.map((pl) => (
              <GardenPlant
                key={`pl-${pl.id}`}
                data={pl}
                shared={plantShared}
                growthRef={growthRef}
                pollinationPulsesRef={pollinationPulsesRef}
                petalGeo={geos.petal}
                leafGeo={geos.leaf}
                castShadow={castShadow}
              />
            ))}
          </>
        );
        return (
          <ModelErrorBoundary fallback={proceduralPlants}>
            <Suspense fallback={proceduralPlants}>
              <InstancedFlowersGLB
                plants={layout.plants}
                growthRef={growthRef}
                pollinationPulsesRef={pollinationPulsesRef}
                pondCenter={POND_CENTER}
                quality={quality}
                castShadow={castShadow}
                season={season}
              />
            </Suspense>
          </ModelErrorBoundary>
        );
      })()}
    </group>
  );
});
