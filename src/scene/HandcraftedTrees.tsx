import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QualityTier } from '../utils/detectSoftwareGl';
import { growth, staggeredGrowth } from '../utils/growthMath';
import { createTaperedTubeGeometry } from './geometries';
import { GardenTextureSet } from './textures';
import { createSeededRng } from './terrain';
import { computeMood } from './mood';

interface HandcraftedTreeProps {
  position: [number, number, number];
  rotY: number;
  scale: number;
  growthRef: React.MutableRefObject<number>;
  textures: GardenTextureSet;
  quality: QualityTier;
  castShadow: boolean;
  seed: number;
  species: 'sakura' | 'maple';
}

interface BranchDef {
  pts: THREE.Vector3[];
  r0: number;
  r1: number;
  flare?: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Builds a single crisp 5-petal sakura blossom geometry (20 tris, zero textures)
 * OR a layered star-shaped maple leaf tuft geometry (16 tris) for InstancedMesh
 * rendering of hundreds of handmade blossoms/leaves in ONE draw call!
 */
function createFivePetalBlossomGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const px = -sinA;
    const pz = cosA;

    const rBase = 0.014;
    const rMid = 0.056;
    const rTip = 0.088;
    const wMid = 0.036;
    const liftMid = 0.016;
    const liftTip = 0.026;

    // 4 verts per slightly cupped petal
    positions.push(
      cosA * rBase, 0, sinA * rBase,
      cosA * rMid - px * wMid, liftMid, sinA * rMid - pz * wMid,
      cosA * rMid + px * wMid, liftMid, sinA * rMid + pz * wMid,
      cosA * rTip, liftTip, sinA * rTip,
    );
    for (let k = 0; k < 4; k++) {
      normals.push(0, 1, 0);
    }
    indices.push(vOff, vOff + 1, vOff + 3, vOff, vOff + 3, vOff + 2);
    vOff += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createMapleLeafStarGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const lobes = 5;
  positions.push(0, 0.014, 0);
  for (let i = 0; i < lobes; i++) {
    const a = ((i / (lobes - 1)) - 0.5) * Math.PI * 1.48;
    const len = i === 2 ? 0.115 : i === 1 || i === 3 ? 0.095 : 0.068;
    const w = 0.024;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const px = -sinA * w;
    const pz = cosA * w;
    const base = 1 + i * 3;
    positions.push(
      cosA * 0.032 - px, 0.008, sinA * 0.032 - pz,
      cosA * len, 0.022, sinA * len,
      cosA * 0.032 + px, 0.008, sinA * 0.032 + pz,
    );
    indices.push(0, base, base + 1, 0, base + 1, base + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildSakuraSkeleton(): { branches: BranchDef[]; cloudCenters: [number, number, number, number][] } {
  const branches: BranchDef[] = [
    // Twisting leaning main trunk
    {
      pts: [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.14, 0.62, 0.08),
        new THREE.Vector3(0.42, 1.32, -0.05),
        new THREE.Vector3(0.76, 2.02, 0.06),
        new THREE.Vector3(0.92, 2.48, 0.12),
      ],
      r0: 0.19,
      r1: 0.055,
      flare: 2.05,
    },
    // 4 visible surface roots hugging the moss bank
    {
      pts: [new THREE.Vector3(0.06, 0.24, 0.06), new THREE.Vector3(0.36, 0.07, 0.34), new THREE.Vector3(0.68, -0.1, 0.56)],
      r0: 0.085,
      r1: 0.022,
    },
    {
      pts: [new THREE.Vector3(-0.08, 0.22, 0.02), new THREE.Vector3(-0.36, 0.06, 0.22), new THREE.Vector3(-0.62, -0.1, 0.36)],
      r0: 0.078,
      r1: 0.02,
    },
    {
      pts: [new THREE.Vector3(0.02, 0.22, -0.08), new THREE.Vector3(0.24, 0.06, -0.34), new THREE.Vector3(0.4, -0.1, -0.58)],
      r0: 0.074,
      r1: 0.018,
    },
    {
      pts: [new THREE.Vector3(-0.04, 0.2, -0.06), new THREE.Vector3(-0.28, 0.05, -0.28), new THREE.Vector3(-0.48, -0.1, -0.44)],
      r0: 0.066,
      r1: 0.018,
    },
    // Primary limbs (level 2) — curved gently inside rounded blossom clouds
    {
      pts: [new THREE.Vector3(0.28, 1.08, 0.02), new THREE.Vector3(-0.26, 1.54, 0.2), new THREE.Vector3(-0.84, 1.94, 0.14)],
      r0: 0.09,
      r1: 0.024,
    },
    {
      pts: [new THREE.Vector3(0.52, 1.52, -0.02), new THREE.Vector3(1.14, 1.9, 0.28), new THREE.Vector3(1.66, 2.18, 0.32)],
      r0: 0.082,
      r1: 0.02,
    },
    {
      pts: [new THREE.Vector3(0.68, 1.88, 0.02), new THREE.Vector3(0.28, 2.4, -0.28), new THREE.Vector3(-0.1, 2.72, -0.34)],
      r0: 0.065,
      r1: 0.016,
    },
    {
      pts: [new THREE.Vector3(0.78, 2.06, 0.08), new THREE.Vector3(1.22, 2.5, -0.2), new THREE.Vector3(1.52, 2.7, -0.26)],
      r0: 0.052,
      r1: 0.014,
    },
    // Secondary / tertiary twigs (level 3)
    {
      pts: [new THREE.Vector3(-0.3, 1.56, 0.2), new THREE.Vector3(-0.56, 2.04, -0.24), new THREE.Vector3(-0.76, 2.3, -0.38)],
      r0: 0.044,
      r1: 0.012,
    },
    {
      pts: [new THREE.Vector3(1.12, 1.9, 0.26), new THREE.Vector3(1.42, 1.84, 0.62), new THREE.Vector3(1.64, 1.96, 0.78)],
      r0: 0.04,
      r1: 0.012,
    },
    {
      pts: [new THREE.Vector3(0.34, 2.42, -0.26), new THREE.Vector3(0.54, 2.78, 0.1), new THREE.Vector3(0.66, 2.94, 0.16)],
      r0: 0.036,
      r1: 0.01,
    },
    {
      pts: [new THREE.Vector3(0.84, 2.32, 0.1), new THREE.Vector3(1.26, 2.42, -0.04)],
      r0: 0.032,
      r1: 0.01,
    },
  ];

  // Layered airy blossom cloud anchors nestled naturally along branch ends
  const cloudCenters: [number, number, number, number][] = [
    [0.92, 2.66, 0.12, 0.88],
    [0.64, 3.04, 0.18, 0.72],
    [-0.14, 2.86, -0.36, 0.78],
    [1.62, 2.82, -0.28, 0.72],
    [1.72, 2.26, 0.36, 0.82],
    [1.7, 2.02, 0.84, 0.62],
    [-0.92, 2.06, 0.18, 0.78],
    [-0.84, 2.44, -0.44, 0.68],
    [0.18, 2.52, 0.44, 0.68],
    [1.22, 2.52, -0.14, 0.64],
  ];

  return { branches, cloudCenters };
}

function buildMapleSkeleton(): { branches: BranchDef[]; cloudCenters: [number, number, number, number][] } {
  const branches: BranchDef[] = [
    {
      pts: [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.12, 0.68, 0.04),
        new THREE.Vector3(0.32, 1.38, -0.06),
        new THREE.Vector3(0.64, 2.08, 0.08),
      ],
      r0: 0.155,
      r1: 0.045,
      flare: 1.9,
    },
    {
      pts: [new THREE.Vector3(0.05, 0.22, 0.04), new THREE.Vector3(0.32, 0.05, 0.28), new THREE.Vector3(0.54, -0.08, 0.42)],
      r0: 0.068,
      r1: 0.018,
    },
    {
      pts: [new THREE.Vector3(-0.05, 0.2, -0.04), new THREE.Vector3(-0.3, 0.05, -0.24), new THREE.Vector3(-0.5, -0.08, -0.34)],
      r0: 0.064,
      r1: 0.018,
    },
    {
      pts: [new THREE.Vector3(0.2, 1.02, 0.02), new THREE.Vector3(-0.42, 1.48, 0.22), new THREE.Vector3(-1.02, 1.72, 0.16)],
      r0: 0.078,
      r1: 0.02,
    },
    {
      pts: [new THREE.Vector3(0.32, 1.4, -0.04), new THREE.Vector3(0.96, 1.74, 0.26), new THREE.Vector3(1.52, 1.9, 0.28)],
      r0: 0.07,
      r1: 0.018,
    },
    {
      pts: [new THREE.Vector3(0.36, 1.56, -0.04), new THREE.Vector3(-0.12, 2.08, -0.36), new THREE.Vector3(-0.46, 2.34, -0.52)],
      r0: 0.058,
      r1: 0.016,
    },
    {
      pts: [new THREE.Vector3(0.52, 1.88, 0.04), new THREE.Vector3(0.22, 2.42, 0.24), new THREE.Vector3(0.06, 2.66, 0.22)],
      r0: 0.05,
      r1: 0.014,
    },
  ];

  const cloudCenters: [number, number, number, number][] = [
    [0.72, 2.32, 0.08, 0.82],
    [1.46, 1.98, 0.28, 0.78],
    [0.08, 2.68, 0.18, 0.74],
    [-0.44, 2.38, -0.48, 0.72],
    [-0.98, 1.82, 0.14, 0.78],
    [-0.24, 1.98, 0.36, 0.66],
    [0.64, 2.18, -0.34, 0.68],
  ];

  return { branches, cloudCenters };
}

const SAKURA_PALETTE = ['#FBE1E8', '#F2B8C8', '#E491A9', '#FFF9FA'];
const MAPLE_PALETTE = ['#B83B2E', '#CF5230', '#E07A36', '#EAA042'];

/**
 * Handcrafted procedural diorama hero tree (Sakura or Japanese Momiji Maple):
 * - Tapered twisting trunk + flared roots + 3 levels of organic branching
 * - Hundreds of instanced 5-petal sakura blossoms (3 pinks + white) OR
 *   layered star-shaped crimson/orange/amber maple leaves in ONE draw call
 * - Smooth dawn-to-dusk bloom choreography + subtle fallen petal scatter
 */
export function HandcraftedTree({
  position,
  rotY,
  scale,
  growthRef,
  textures,
  quality,
  castShadow,
  seed,
  species,
}: HandcraftedTreeProps) {
  const canopyMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const blossomRef = useRef<THREE.InstancedMesh>(null);
  const canopyGrpRef = useRef<THREE.Group>(null);
  const fallenRef = useRef<THREE.InstancedMesh>(null);
  const lastBloomScaleRef = useRef(-1);

  const skeleton = useMemo(
    () => (species === 'sakura' ? buildSakuraSkeleton() : buildMapleSkeleton()),
    [species],
  );

  const branchGeos = useMemo(() => {
    const radSeg = quality === 'low' ? 6 : 8;
    const tubSeg = quality === 'low' ? 8 : 12;
    return skeleton.branches.map((b) =>
      createTaperedTubeGeometry(b.pts, b.r0, b.r1, tubSeg, radSeg, b.flare ?? 1),
    );
  }, [skeleton, quality]);

  const blossomGeo = useMemo(
    () => (species === 'sakura' ? createFivePetalBlossomGeo() : createMapleLeafStarGeo()),
    [species],
  );

  const instances = useMemo(() => {
    const rng = createSeededRng(seed);
    const total = quality === 'low' ? 190 : quality === 'medium' ? 310 : 420;
    const palette = species === 'sakura' ? SAKURA_PALETTE : MAPLE_PALETTE;
    const list: {
      cx: number;
      cy: number;
      cz: number;
      dx: number;
      dy: number;
      dz: number;
      rx: number;
      ry: number;
      rz: number;
      s: number;
      col: string;
    }[] = [];

    for (let i = 0; i < total; i++) {
      const [cx, cy, cz, rad] = skeleton.cloudCenters[i % skeleton.cloudCenters.length];
      // Flattened organic pillow distribution resembling handmade layered clouds
      const u = rng();
      const v = rng();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = Math.pow(rng(), 0.58) * rad;
      const dx = Math.sin(phi) * Math.cos(theta) * r;
      const dy = Math.cos(phi) * r * (species === 'sakura' ? 0.54 : 0.44);
      const dz = Math.sin(phi) * Math.sin(theta) * r;
      list.push({
        cx,
        cy,
        cz,
        dx,
        dy,
        dz,
        rx: (rng() - 0.5) * 1.4,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 1.4,
        s: (species === 'sakura' ? 1.05 : 1.15) + rng() * 0.95,
        col: palette[Math.floor(rng() * palette.length)],
      });
    }
    return list;
  }, [skeleton, quality, seed, species]);

  const fallenPetals = useMemo(() => {
    const rng = createSeededRng(seed + 421);
    const count = quality === 'low' ? 18 : 34;
    const palette = species === 'sakura' ? SAKURA_PALETTE : MAPLE_PALETTE;
    return Array.from({ length: count }, () => {
      const a = rng() * Math.PI * 2;
      const r = 0.45 + rng() * 1.95;
      return {
        x: Math.cos(a) * r + (species === 'sakura' ? 0.45 : 0.1),
        z: Math.sin(a) * r,
        ry: rng() * Math.PI * 2,
        s: 0.58 + rng() * 0.45,
        col: palette[Math.floor(rng() * palette.length)],
      };
    });
  }, [seed, quality, species]);

  useEffect(() => {
    return () => {
      branchGeos.forEach((g) => g.dispose());
      blossomGeo.dispose();
    };
  }, [branchGeos, blossomGeo]);

  useEffect(() => {
    if (blossomRef.current) {
      instances.forEach((inst, i) => {
        _dummy.position.set(inst.cx + inst.dx, inst.cy + inst.dy, inst.cz + inst.dz);
        _dummy.rotation.set(inst.rx, inst.ry, inst.rz);
        _dummy.scale.setScalar(inst.s);
        _dummy.updateMatrix();
        blossomRef.current!.setMatrixAt(i, _dummy.matrix);
        _color.set(inst.col);
        blossomRef.current!.setColorAt(i, _color);
      });
      blossomRef.current.instanceMatrix.needsUpdate = true;
      if (blossomRef.current.instanceColor) blossomRef.current.instanceColor.needsUpdate = true;
      blossomRef.current.computeBoundingSphere();
    }

    if (fallenRef.current) {
      fallenPetals.forEach((fp, i) => {
        _dummy.position.set(fp.x, 0.045, fp.z);
        _dummy.rotation.set(0, fp.ry, 0);
        _dummy.scale.setScalar(fp.s);
        _dummy.updateMatrix();
        fallenRef.current!.setMatrixAt(i, _dummy.matrix);
        _color.set(fp.col);
        fallenRef.current!.setColorAt(i, _color);
      });
      fallenRef.current.instanceMatrix.needsUpdate = true;
      if (fallenRef.current.instanceColor) fallenRef.current.instanceColor.needsUpdate = true;
      fallenRef.current.computeBoundingSphere();
    }
  }, [instances, fallenPetals]);

  const lastCanopyTintRef = useRef('');

  useFrame(({ clock }) => {
    const p = growthRef.current;
    const m = computeMood(p);
    const t = clock.getElapsedTime();

    const targetTint = species === 'sakura' ? m.sakuraTint : m.mapleTint;
    if (canopyMatRef.current && lastCanopyTintRef.current !== targetTint) {
      lastCanopyTintRef.current = targetTint;
      canopyMatRef.current.color.set(targetTint);
    }

    // Update individual blossoms/leaves on smooth staggered waves (zero uniform pop!)
    if (blossomRef.current && Math.abs(lastBloomScaleRef.current - p) > 0.0025) {
      lastBloomScaleRef.current = p;
      for (let i = 0; i < instances.length; i++) {
        const inst = instances[i];
        let localScale: number;
        let spread: number;
        if (species === 'sakura') {
          // Delicate bare branches with tight twig buds at 0% -> swelling buds (34-68%) -> lush outward clouds (45-90%)
          const bud = staggeredGrowth(p, seed * 1.7 + i * 3.1, 0.34, 0.68, 0.55);
          const open = staggeredGrowth(p, seed * 2.3 + i * 5.7, 0.45, 0.90, 0.52);
          localScale = 0.08 + bud * 0.28 + open * 0.94;
          spread = 0.2 + bud * 0.22 + open * 0.58;
        } else {
          // Maple foliage unfurls outward gradually across 35-82%
          const leaf = staggeredGrowth(p, seed * 1.9 + i * 4.3, 0.35, 0.82, 0.52);
          localScale = 0.1 + leaf * 1.04;
          spread = 0.24 + leaf * 0.76;
        }
        _dummy.position.set(
          inst.cx + inst.dx * spread,
          inst.cy + inst.dy * spread,
          inst.cz + inst.dz * spread,
        );
        _dummy.rotation.set(inst.rx, inst.ry, inst.rz);
        _dummy.scale.setScalar(inst.s * localScale);
        _dummy.updateMatrix();
        blossomRef.current.setMatrixAt(i, _dummy.matrix);
      }
      blossomRef.current.instanceMatrix.needsUpdate = true;
    }

    if (canopyGrpRef.current) {
      canopyGrpRef.current.rotation.z = Math.sin(t * 0.55 + seed * 0.1) * 0.015;
    }
    if (fallenRef.current) {
      const fallenProgress = growth(p, 0.56, 0.98);
      fallenRef.current.visible = fallenProgress > 0.005;
      if (fallenRef.current.visible) {
        const mat = fallenRef.current.material as THREE.MeshStandardMaterial;
        mat.opacity = Math.min(1, fallenProgress * 1.15);
      }
    }
  });

  const barkTint = species === 'sakura' ? '#A48D80' : '#9E8B7F';

  return (
    <group position={[position[0], position[1] - 0.06, position[2]]} rotation={[0, rotY, 0]} scale={scale}>
      {/* Sculpted gnarled trunk, surface roots & 3-level branching */}
      {branchGeos.map((geo, idx) => (
        <mesh key={idx} geometry={geo} castShadow={castShadow} receiveShadow={castShadow}>
          <meshStandardMaterial
            map={textures.barkSakuraMap}
            bumpMap={textures.barkBump}
            bumpScale={0.045}
            color={barkTint}
            roughness={0.9}
          />
        </mesh>
      ))}

      {/* Instanced 5-petal sakura blossoms / star-shaped maple leaves */}
      <group ref={canopyGrpRef}>
        <instancedMesh
          ref={blossomRef}
          args={[blossomGeo, undefined, instances.length]}
          castShadow={castShadow}
          receiveShadow={castShadow}
          frustumCulled={false}
        >
          <meshStandardMaterial
            ref={canopyMatRef}
            color="#FFFFFF"
            roughness={0.72}
            metalness={0}
            side={THREE.DoubleSide}
          />
        </instancedMesh>
      </group>

      {/* Delicate fallen petals resting on the mossy ground beneath */}
      <instancedMesh
        ref={fallenRef}
        args={[blossomGeo, undefined, fallenPetals.length]}
        frustumCulled={false}
        visible={false}
      >
        <meshStandardMaterial color="#FFFFFF" roughness={0.78} side={THREE.DoubleSide} transparent opacity={0} />
      </instancedMesh>
    </group>
  );
}
