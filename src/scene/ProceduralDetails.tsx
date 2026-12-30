import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QualityTier } from '../utils/detectSoftwareGl';
import { computeGardenGrowth } from '../utils/growthMath';
import { GardenTextureSet } from './textures';
import {
  POND_CENTER,
  POND_RX,
  POND_RZ,
  STEPPING_STONES,
  TORII_ANCHOR,
  WISTERIA_ANCHOR,
  computeWaterSurfaceY,
  createSeededRng,
  groundHeightAt,
  isInsidePond,
} from './terrain';
import { HERO_TREE_ANCHORS, LANTERN_SPOTS } from './layout';
import { ANGEL_STATUE_ANCHOR } from './wildlifeConfig';

interface ProceduralDetailsProps {
  textures: GardenTextureSet;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  quality: QualityTier;
  castShadow: boolean;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Custom river-worn boulder BufferGeometry with vertex-colored velvet moss caps
 * blending muted granite slate on lower sides into soft olive moss on upper faces.
 */
function createMossyBoulderGeometry(detail = 2): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const flatten = y < 0 ? 0.42 : 0.68;
    const lobe =
      1 +
      Math.sin(x * 2.8 + z * 2.3) * 0.12 +
      Math.cos(y * 3.6 - x * 2.4) * 0.08 +
      Math.sin(z * 4.4 + y * 1.9) * 0.04;
    pos.setXYZ(i, x * lobe, y * flatten + 0.34, z * lobe * 0.94);
  }
  geo.computeVertexNormals();

  const nrm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const stoneCol = new THREE.Color('#80847B');
  const mossCol = new THREE.Color('#6D8556');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const up = THREE.MathUtils.clamp((nrm.getY(i) - 0.32) / 0.55, 0, 1);
    const noise = Math.sin(pos.getX(i) * 5.2 + pos.getZ(i) * 4.6) * 0.15;
    const mossMix = THREE.MathUtils.clamp(up * 0.92 + noise * up, 0, 1);
    tmp.copy(stoneCol).lerp(mossCol, mossMix);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Soft flattened cushion-moss mound (sugigoke) for organic transitions around
 * trunks, lanterns, Torii posts, and stepping-stone edges.
 */
function createMossCushionGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const lump = 1 + Math.sin(x * 3.4 + z * 2.8) * 0.12 + Math.cos(x * 5.0 - z * 4.1) * 0.06;
    pos.setXYZ(i, x * lump, y * 0.34, z * lump);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Slender gracefully arching pond reed / tall susuki wild-grass blade cluster.
 * Pivots cleanly at bottom-center (0, 0, 0).
 */
function createTallReedClumpGeometry(blades = 5, maxHeight = 0.85, width = 0.045): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOff = 0;
  const segs = 5;

  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + (b % 2) * 0.35;
    const h = maxHeight * (0.72 + ((b * 37) % 10) * 0.032);
    const lean = 0.14 + (b % 3) * 0.07;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const w = width * (1 - t * 0.9);
      const rOff = t * t * lean;
      const y = t * h;
      const px = rOff * cosA;
      const pz = rOff * sinA;
      const tx = -sinA * w * 0.5;
      const tz = cosA * w * 0.5;
      positions.push(px - tx, y, pz - tz, px + tx, y, pz + tz);
      uvs.push(0, t, 1, t);
    }

    for (let i = 0; i < segs; i++) {
      const a = vOff + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    vOff += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Compact rosette of arching dwarf bamboo / woodland groundcover blades */
function createDwarfSasaGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOff = 0;
  const blades = 7;

  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2;
    const len = 0.28 + (b % 3) * 0.06;
    const arch = 0.12 + (b % 2) * 0.04;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const segs = 3;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const w = 0.085 * Math.sin(Math.pow(t, 0.72) * Math.PI) + 0.008;
      const r = t * len;
      const y = Math.sin(t * Math.PI * 0.85) * arch + 0.02;
      const px = r * cosA;
      const pz = r * sinA;
      const tx = -sinA * w * 0.5;
      const tz = cosA * w * 0.5;
      positions.push(px - tx, y, pz - tz, px + tx, y, pz + tz);
      uvs.push(0, t, 1, t);
    }
    for (let i = 0; i < segs; i++) {
      const a = vOff + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    vOff += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Modular instanced procedural Three.js landscape enrichment:
 * - Moss-capped garden boulders clustering naturally around trees & slopes
 * - Velvet cushion moss mounds grounding trunks, Torii posts, and lanterns
 * - Swaying pond shoreline water reeds & cattails + miniature floating duckweed leaves
 * - Worn path-edge river pebbles & gravel transitions
 * - Airy wild tall grass tufts (susuki accents) framing slopes & bamboo edges
 * - Dwarf sasa groundcover rosettes beneath trees & boulders
 *
 * Strictly ~8 draw calls total for mobile 60 FPS friendliness.
 * Preserves all 13 GLB assets, approved layout coordinates, and open central lawn.
 */
export function ProceduralDetails({
  textures,
  growthRef,
  reducedMotion,
  quality,
  castShadow,
}: ProceduralDetailsProps) {
  const boulderRef = useRef<THREE.InstancedMesh>(null);
  const mossRef = useRef<THREE.InstancedMesh>(null);
  const reedRef = useRef<THREE.InstancedMesh>(null);
  const cattailRef = useRef<THREE.InstancedMesh>(null);
  const cattailStemRef = useRef<THREE.InstancedMesh>(null);
  const duckweedRef = useRef<THREE.InstancedMesh>(null);
  const pebbleRef = useRef<THREE.InstancedMesh>(null);
  const tallGrassRef = useRef<THREE.InstancedMesh>(null);
  const sasaRef = useRef<THREE.InstancedMesh>(null);

  const geos = useMemo(() => {
    const duckweed = new THREE.CircleGeometry(0.065, 8);
    duckweed.rotateX(-Math.PI / 2);
    return {
      boulder: createMossyBoulderGeometry(quality === 'low' ? 1 : 2),
      moss: createMossCushionGeometry(),
      reed: createTallReedClumpGeometry(5, 0.78, 0.042),
      tallGrass: createTallReedClumpGeometry(6, 0.62, 0.048),
      cattailHead: new THREE.CapsuleGeometry(0.024, 0.14, 4, 6),
      cattailStem: new THREE.CylinderGeometry(0.008, 0.011, 0.92, 5),
      duckweed,
      pebble: new THREE.IcosahedronGeometry(0.085, 0),
      sasa: createDwarfSasaGeometry(),
    };
  }, [quality]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const data = useMemo(() => {
    const rng = createSeededRng(202604);
    const scaleMult = quality === 'low' ? 0.72 : 1.0;

    // 1. Moss-capped boulders framing slopes, pagoda base, wide lake rim & hero trees
    const boulderAnchors: [number, number, number, number, number][] = [
      // Pagoda right-hill terrace accents
      [4.5, -8.4, 0.64, 0.38, 0.52],
      [7.6, -8.8, 0.62, 0.38, 0.48],
      // Tea shop & cottage hillside base
      [-4.9, -6.9, 0.52, 0.32, 0.42],
      [-6.8, -7.8, 0.58, 0.36, 0.46],
      // Wide lake outer mossy rock pockets (left, back, right)
      [-3.9, 0.1, 0.48, 0.32, 0.42],
      [-2.2, -1.05, 0.44, 0.28, 0.38],
      [3.1, -0.85, 0.52, 0.34, 0.44],
      [4.75, 0.35, 0.46, 0.3, 0.38],
      [4.35, 1.35, 0.38, 0.24, 0.32],
      // Framing Hero Sakura left & Wisteria right
      [-6.2, -0.35, 0.56, 0.34, 0.46],
      [-5.1, 1.25, 0.44, 0.28, 0.36],
      [7.3, -1.35, 0.52, 0.32, 0.42],
      // Framing Maple slope
      [8.2, -5.2, 0.56, 0.36, 0.46],
      // Distant background hill outcrops
      [-10.8, -10.8, 0.96, 0.56, 0.78],
      [10.8, -9.8, 0.92, 0.52, 0.74],
    ];
    const boulders = boulderAnchors.map(([x, z, sx, sy, sz], i) => ({
      x,
      y: groundHeightAt(x, z) - 0.08,
      z,
      sx,
      sy,
      sz,
      rotY: rng() * Math.PI * 2,
      shade: 0.9 + (i % 4) * 0.05,
    }));

    // 2. Velvet cushion moss mounds grounding trunks, Torii posts, lanterns & boulders
    const mossList: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number; col: string }[] = [];
    const mossPalette = ['#3E5F33', '#4A6C3D', '#35532C', '#537543'];
    const addMossCluster = (cx: number, cz: number, count: number, rad: number, size: number) => {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + rng() * 0.65;
        const r = rad * (0.45 + rng() * 0.55);
        const mx = cx + Math.cos(a) * r;
        const mz = cz + Math.sin(a) * r;
        if (isInsidePond(mx, mz, 0.05)) continue;
        mossList.push({
          x: mx,
          y: groundHeightAt(mx, mz) - 0.048,
          z: mz,
          sx: size * (0.78 + rng() * 0.45),
          sy: size * (0.34 + rng() * 0.24),
          sz: size * (0.72 + rng() * 0.45),
          rotY: rng() * Math.PI * 2,
          col: mossPalette[Math.floor(rng() * mossPalette.length)],
        });
      }
    };
    HERO_TREE_ANCHORS.forEach((tr) => addMossCluster(tr.x, tr.z, 5, 0.8, 0.58));
    addMossCluster(TORII_ANCHOR.x - 0.85, TORII_ANCHOR.z, 2, 0.36, 0.34);
    addMossCluster(TORII_ANCHOR.x + 0.85, TORII_ANCHOR.z, 2, 0.36, 0.34);
    addMossCluster(WISTERIA_ANCHOR.x - 0.85, WISTERIA_ANCHOR.z, 2, 0.42, 0.38);
    addMossCluster(WISTERIA_ANCHOR.x + 0.85, WISTERIA_ANCHOR.z, 2, 0.42, 0.38);
    addMossCluster(-4.8, 2.35, 4, 0.95, 0.46);
    addMossCluster(5.4, 1.95, 4, 0.9, 0.46);
    LANTERN_SPOTS.forEach((ls) => {
      addMossCluster(ls.x, ls.z, 2, 0.34, 0.3);
    });
    // Soft cushion moss mounds grounding the angel statue plinth on the left slope
    addMossCluster(ANGEL_STATUE_ANCHOR.x, ANGEL_STATUE_ANCHOR.z, 4, 0.56, 0.38);

    // 3. Lake shoreline swaying water reeds (keeping bridge corridor & south reflection open!)
    const reedAngles = [-2.9, -2.55, -2.22, -1.92, -1.05, -0.72, -0.38, -0.05, 0.28, 0.62, 2.48, 2.82];
    const reeds = reedAngles.map((ang, i) => {
      const warp = 1 + Math.sin(ang * 3 + 0.6) * 0.06 + Math.cos(ang * 5 - 1.1) * 0.03;
      const rx = POND_CENTER[0] + Math.cos(ang) * (POND_RX * warp - 0.08 + (i % 2) * 0.14);
      const rz = POND_CENTER[1] + Math.sin(ang) * (POND_RZ * warp - 0.04 + (i % 3) * 0.08);
      return {
        x: rx,
        y: groundHeightAt(rx, rz) - 0.04,
        z: rz,
        scale: 0.76 + rng() * 0.56,
        rotY: rng() * Math.PI * 2,
        phase: rng() * Math.PI * 2,
        hasCattail: i % 2 === 0,
        col: i % 3 === 0 ? '#5D8051' : i % 3 === 1 ? '#6E915B' : '#4E7246',
      };
    });

    // 4. Tiny floating duckweed / miniature pond leaves tucked inside quiet reed pockets
    const duckweed: { x: number; z: number; s: number; rotY: number; col: string }[] = [];
    const pondBaseY = groundHeightAt(POND_CENTER[0], POND_CENTER[1]);
    const pondSurfaceY = pondBaseY + 0.44;
    for (let i = 0; i < Math.round(32 * scaleMult); i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const ang = side < 0 ? Math.PI + (rng() - 0.5) * 1.45 : (rng() - 0.5) * 1.45;
      const rFrac = 0.68 + rng() * 0.24;
      duckweed.push({
        x: POND_CENTER[0] + Math.cos(ang) * POND_RX * rFrac,
        z: POND_CENTER[1] + Math.sin(ang) * POND_RZ * rFrac,
        s: 0.55 + rng() * 0.78,
        rotY: rng() * Math.PI * 2,
        col: i % 3 === 0 ? '#689358' : i % 3 === 1 ? '#79A462' : '#537C4B',
      });
    }

    // 5. Worn path-edge river pebbles & shoreline gravel transitions
    const pebbles: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number; col: string }[] = [];
    const pebCols = ['#9EA096', '#8C8E85', '#B0AEA4', '#7C8078'];
    for (const st of STEPPING_STONES) {
      const count = 3;
      for (let i = 0; i < count; i++) {
        const a = rng() * Math.PI * 2;
        const dist = Math.max(st.rx, st.rz) + 0.14 + rng() * 0.28;
        const px = st.x + Math.cos(a) * dist;
        const pz = st.z + Math.sin(a) * dist;
        pebbles.push({
          x: px,
          y: groundHeightAt(px, pz) - 0.015,
          z: pz,
          sx: 0.55 + rng() * 0.72,
          sy: 0.34 + rng() * 0.28,
          sz: 0.5 + rng() * 0.65,
          rotY: rng() * Math.PI * 2,
          col: pebCols[Math.floor(rng() * pebCols.length)],
        });
      }
    }
    // Additional dry-lakebed river pebbles visible at dawn before water arrives
    for (let i = 0; i < Math.round(36 * scaleMult); i++) {
      const ang = rng() * Math.PI * 2;
      const rad = i < 16 ? 0.2 + rng() * 0.68 : 0.96 + rng() * 0.14;
      const px = POND_CENTER[0] + Math.cos(ang) * POND_RX * rad;
      const pz = POND_CENTER[1] + Math.sin(ang) * POND_RZ * rad;
      pebbles.push({
        x: px,
        y: groundHeightAt(px, pz) - 0.012,
        z: pz,
        sx: 0.75 + rng() * 0.95,
        sy: 0.35 + rng() * 0.28,
        sz: 0.65 + rng() * 0.85,
        rotY: rng() * Math.PI * 2,
        col: pebCols[Math.floor(rng() * pebCols.length)],
      });
    }

    // 6. Airy wild tall grass tufts (susuki accents) framing outer slopes, bamboo bases & boulders
    const tallGrass: { x: number; y: number; z: number; s: number; rotY: number; phase: number; col: string }[] = [];
    const susukiCols = ['#7E9B62', '#8FA56B', '#6A8A55', '#9CA776'];
    const addTallCluster = (cx: number, cz: number, count: number, rad: number, scale: number) => {
      for (let i = 0; i < count; i++) {
        const a = rng() * Math.PI * 2;
        const r = rad * Math.sqrt(rng());
        const gx = cx + Math.cos(a) * r;
        const gz = cz + Math.sin(a) * r;
        if (isInsidePond(gx, gz, 0.14)) continue;
        tallGrass.push({
          x: gx,
          y: groundHeightAt(gx, gz) - 0.03,
          z: gz,
          s: scale * (0.78 + rng() * 0.48),
          rotY: rng() * Math.PI * 2,
          phase: rng() * Math.PI * 2,
          col: susukiCols[Math.floor(rng() * susukiCols.length)],
        });
      }
    };
    addTallCluster(-9.6, -1.6, 6, 1.3, 1.05);
    addTallCluster(-10.2, -8.4, 5, 1.4, 1.15);
    addTallCluster(9.6, -1.2, 6, 1.3, 1.05);
    addTallCluster(8.6, -4.4, 5, 1.5, 1.02);
    addTallCluster(6.2, -8.4, 5, 1.6, 1.0);
    addTallCluster(-3.8, -6.4, 4, 1.2, 0.94);
    addTallCluster(6.8, -0.8, 4, 1.1, 0.85);
    addTallCluster(-5.4, 2.2, 4, 1.2, 0.84);

    // 7. Compact dwarf sasa groundcover rosettes clustering softly beneath trees & boulders
    const sasa: { x: number; y: number; z: number; s: number; rotY: number; col: string }[] = [];
    const sasaCols = ['#4C7444', '#5B8450', '#6B925A', '#43683D'];
    for (let i = 0; i < boulders.length; i++) {
      const b = boulders[i];
      if (i % 2 === 0 || quality !== 'low') {
        for (let k = 0; k < 2; k++) {
          const a = rng() * Math.PI * 2;
          const sx = b.x + Math.cos(a) * (b.sx * 0.85 + 0.14);
          const sz = b.z + Math.sin(a) * (b.sz * 0.85 + 0.14);
          if (isInsidePond(sx, sz, 0.08)) continue;
          sasa.push({
            x: sx,
            y: groundHeightAt(sx, sz) - 0.02,
            z: sz,
            s: 0.78 + rng() * 0.45,
            rotY: rng() * Math.PI * 2,
            col: sasaCols[Math.floor(rng() * sasaCols.length)],
          });
        }
      }
    }

    return {
      boulders,
      mossList,
      reeds,
      cattails: reeds.filter((r) => r.hasCattail),
      duckweed,
      pondSurfaceY,
      pebbles,
      tallGrass,
      sasa,
    };
  }, [quality]);

  // Populate static instanced transforms & per-instance tint variations once
  useEffect(() => {
    if (boulderRef.current) {
      data.boulders.forEach((b, i) => {
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.rotation.set(0, b.rotY, 0);
        _dummy.scale.set(b.sx, b.sy, b.sz);
        _dummy.updateMatrix();
        boulderRef.current!.setMatrixAt(i, _dummy.matrix);
        _color.setRGB(b.shade, b.shade, b.shade);
        boulderRef.current!.setColorAt(i, _color);
      });
      boulderRef.current.instanceMatrix.needsUpdate = true;
      if (boulderRef.current.instanceColor) boulderRef.current.instanceColor.needsUpdate = true;
      boulderRef.current.computeBoundingSphere();
    }

    if (mossRef.current) {
      data.mossList.forEach((m, i) => {
        _dummy.position.set(m.x, m.y, m.z);
        _dummy.rotation.set(0, m.rotY, 0);
        _dummy.scale.set(m.sx, m.sy, m.sz);
        _dummy.updateMatrix();
        mossRef.current!.setMatrixAt(i, _dummy.matrix);
        _color.set(m.col);
        mossRef.current!.setColorAt(i, _color);
      });
      mossRef.current.instanceMatrix.needsUpdate = true;
      if (mossRef.current.instanceColor) mossRef.current.instanceColor.needsUpdate = true;
      mossRef.current.computeBoundingSphere();
    }

    if (duckweedRef.current) {
      data.duckweed.forEach((d, i) => {
        _dummy.position.set(d.x, data.pondSurfaceY, d.z);
        _dummy.rotation.set(0, d.rotY, 0);
        _dummy.scale.set(d.s, 1, d.s);
        _dummy.updateMatrix();
        duckweedRef.current!.setMatrixAt(i, _dummy.matrix);
        _color.set(d.col);
        duckweedRef.current!.setColorAt(i, _color);
      });
      duckweedRef.current.instanceMatrix.needsUpdate = true;
      if (duckweedRef.current.instanceColor) duckweedRef.current.instanceColor.needsUpdate = true;
      duckweedRef.current.computeBoundingSphere();
    }

    if (pebbleRef.current) {
      data.pebbles.forEach((p, i) => {
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, p.rotY, 0);
        _dummy.scale.set(p.sx, p.sy, p.sz);
        _dummy.updateMatrix();
        pebbleRef.current!.setMatrixAt(i, _dummy.matrix);
        _color.set(p.col);
        pebbleRef.current!.setColorAt(i, _color);
      });
      pebbleRef.current.instanceMatrix.needsUpdate = true;
      if (pebbleRef.current.instanceColor) pebbleRef.current.instanceColor.needsUpdate = true;
      pebbleRef.current.computeBoundingSphere();
    }

    if (sasaRef.current) {
      data.sasa.forEach((s, i) => {
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.rotation.set(0, s.rotY, 0);
        _dummy.scale.setScalar(s.s);
        _dummy.updateMatrix();
        sasaRef.current!.setMatrixAt(i, _dummy.matrix);
        _color.set(s.col);
        sasaRef.current!.setColorAt(i, _color);
      });
      sasaRef.current.instanceMatrix.needsUpdate = true;
      if (sasaRef.current.instanceColor) sasaRef.current.instanceColor.needsUpdate = true;
      sasaRef.current.computeBoundingSphere();
    }

    if (reedRef.current) {
      data.reeds.forEach((r, i) => {
        _color.set(r.col);
        reedRef.current!.setColorAt(i, _color);
      });
      if (reedRef.current.instanceColor) reedRef.current.instanceColor.needsUpdate = true;
    }

    if (tallGrassRef.current) {
      data.tallGrass.forEach((g, i) => {
        _color.set(g.col);
        tallGrassRef.current!.setColorAt(i, _color);
      });
      if (tallGrassRef.current.instanceColor) tallGrassRef.current.instanceColor.needsUpdate = true;
    }
  }, [data]);

  // Subtle living breeze sway on water reeds, cattails, tall susuki grass tufts & water-tracked duckweed
  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const t = clock.getElapsedTime();
    const swayAmp = reducedMotion ? 0.015 : 0.048;
    const gState = computeGardenGrowth(growthRef.current);
    const growthScale = 0.62 + gState.grassGrowth * 0.42;

    if (duckweedRef.current) {
      const fill = gState.pondFill;
      const visible = fill >= 0.24;
      duckweedRef.current.visible = visible;
      if (visible) {
        const wy = computeWaterSurfaceY(fill) + 0.014;
        const duckScale = THREE.MathUtils.smoothstep(fill, 0.24, 0.56);
        data.duckweed.forEach((d, i) => {
          const drift = reducedMotion ? 0 : Math.sin(t * 0.42 + i * 1.3) * 0.024;
          const bob = reducedMotion ? 0 : Math.sin(t * 1.1 + i * 0.9) * 0.004;
          _dummy.position.set(d.x + drift, wy + bob, d.z + drift * 0.6);
          _dummy.rotation.set(0, d.rotY + drift * 2.0, 0);
          _dummy.scale.set(d.s * duckScale, 1, d.s * duckScale);
          _dummy.updateMatrix();
          duckweedRef.current!.setMatrixAt(i, _dummy.matrix);
        });
        duckweedRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    if (reedRef.current) {
      data.reeds.forEach((r, i) => {
        const sway = Math.sin(t * 1.15 + r.phase + r.x * 0.6) * swayAmp;
        _dummy.position.set(r.x, r.y, r.z);
        _dummy.rotation.set(sway * 0.6, r.rotY, sway);
        _dummy.scale.set(r.scale, r.scale * growthScale, r.scale);
        _dummy.updateMatrix();
        reedRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      reedRef.current.instanceMatrix.needsUpdate = true;
    }

    if (cattailStemRef.current && cattailRef.current) {
      data.cattails.forEach((r, i) => {
        const sway = Math.sin(t * 1.05 + r.phase + 0.4) * swayAmp * 0.85;
        const h = 0.92 * r.scale * growthScale;
        _dummy.position.set(r.x, r.y + h * 0.5, r.z);
        _dummy.rotation.set(sway * 0.55, r.rotY, sway);
        _dummy.scale.set(1, r.scale * growthScale, 1);
        _dummy.updateMatrix();
        cattailStemRef.current!.setMatrixAt(i, _dummy.matrix);

        // Warm velvety brown spike seated near top of curved reed stem
        _dummy.position.set(
          r.x - Math.sin(sway) * h * 0.88,
          r.y + h * 0.88,
          r.z + Math.sin(sway * 0.55) * h * 0.88,
        );
        _dummy.rotation.set(sway * 0.55, r.rotY, sway);
        _dummy.scale.setScalar(0.95);
        _dummy.updateMatrix();
        cattailRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      cattailStemRef.current.instanceMatrix.needsUpdate = true;
      cattailRef.current.instanceMatrix.needsUpdate = true;
    }

    if (tallGrassRef.current) {
      data.tallGrass.forEach((tg, i) => {
        const sway = Math.sin(t * 1.25 + tg.phase + tg.x * 0.45) * (swayAmp * 1.1);
        _dummy.position.set(tg.x, tg.y, tg.z);
        _dummy.rotation.set(sway * 0.5, tg.rotY, sway);
        _dummy.scale.set(tg.s, tg.s * growthScale, tg.s);
        _dummy.updateMatrix();
        tallGrassRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      tallGrassRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="procedural-landscape-details">
      {/* 1. Moss-capped natural garden boulders (vertex colors + stone bump) */}
      <instancedMesh
        ref={boulderRef}
        args={[geos.boulder, undefined, data.boulders.length]}
        castShadow={castShadow}
        receiveShadow={castShadow}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial
          map={textures.stoneMap}
          bumpMap={textures.stoneBump}
          bumpScale={0.04}
          vertexColors
          roughness={0.92}
        />
      </instancedMesh>

      {/* 2. Velvet sugigoke cushion moss mounds */}
      <instancedMesh
        ref={mossRef}
        args={[geos.moss, undefined, data.mossList.length]}
        receiveShadow={castShadow}
      >
        <meshStandardMaterial
          map={textures.grassMap}
          bumpMap={textures.grassBump}
          bumpScale={0.025}
          color="#FFFFFF"
          roughness={0.96}
        />
      </instancedMesh>

      {/* 3. Swaying pond shoreline water reeds & cattails */}
      <instancedMesh
        ref={reedRef}
        args={[geos.reed, undefined, data.reeds.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial color="#FFFFFF" roughness={0.78} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh
        ref={cattailStemRef}
        args={[geos.cattailStem, undefined, data.cattails.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial color="#587A4B" roughness={0.82} />
      </instancedMesh>
      <instancedMesh
        ref={cattailRef}
        args={[geos.cattailHead, undefined, data.cattails.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial color="#6D4B34" roughness={0.92} />
      </instancedMesh>

      {/* 4. Miniature floating pond duckweed / aquatic edge leaves */}
      <instancedMesh
        ref={duckweedRef}
        args={[geos.duckweed, undefined, data.duckweed.length]}
        visible={false}
      >
        <meshStandardMaterial color="#FFFFFF" roughness={0.68} side={THREE.DoubleSide} />
      </instancedMesh>

      {/* 5. Path-edge & shoreline worn river pebbles */}
      <instancedMesh
        ref={pebbleRef}
        args={[geos.pebble, undefined, data.pebbles.length]}
        receiveShadow={castShadow}
      >
        <meshStandardMaterial color="#FFFFFF" roughness={0.88} />
      </instancedMesh>

      {/* 6. Airy wild tall grass tufts (susuki accents) framing slopes & bamboo */}
      <instancedMesh
        ref={tallGrassRef}
        args={[geos.tallGrass, undefined, data.tallGrass.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial color="#FFFFFF" roughness={0.82} side={THREE.DoubleSide} />
      </instancedMesh>

      {/* 7. Compact dwarf sasa groundcover rosettes */}
      <instancedMesh
        ref={sasaRef}
        args={[geos.sasa, undefined, data.sasa.length]}
        receiveShadow={castShadow}
      >
        <meshStandardMaterial color="#FFFFFF" roughness={0.8} side={THREE.DoubleSide} />
      </instancedMesh>
    </group>
  );
}
