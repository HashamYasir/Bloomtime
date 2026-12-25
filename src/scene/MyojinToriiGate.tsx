import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { GardenTextureSet } from './textures';

interface MyojinToriiGateProps {
  position: [number, number, number];
  rotY: number;
  textures: GardenTextureSet;
  castShadow: boolean;
}

/**
 * Generates a subtle weathered vermilion wood grain canvas texture + matching
 * linear bump map so the Myojin Torii gate catches golden-hour raking light
 * like authentic hand-lacquered Japanese cedar rather than flat red plastic.
 */
function createVermilionWoodTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#A63728';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle vertical cedar grain & gentle sun-weathering tonal drift
  let seed = 918273;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let x = 0; x < size; x += 2) {
    const streak = rng();
    cCtx.fillStyle =
      streak < 0.38
        ? 'rgba(84, 24, 18, 0.24)'
        : streak < 0.72
          ? 'rgba(188, 72, 48, 0.16)'
          : 'rgba(116, 40, 28, 0.18)';
    cCtx.fillRect(x, 0, 1.5 + rng() * 1.5, size);

    const bv = Math.floor(110 + streak * 38);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, 0, 2, size);
  }

  // Soft weathered patina & faint age mottling
  for (let i = 0; i < 160; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const r = 6 + rng() * 20;
    cCtx.fillStyle = rng() < 0.5 ? 'rgba(66, 22, 16, 0.08)' : 'rgba(204, 108, 74, 0.06)';
    cCtx.beginPath();
    cCtx.arc(px, py, r, 0, Math.PI * 2);
    cCtx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 1);

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.colorSpace = THREE.NoColorSpace;
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(1, 1);

  return { map, bump };
}

/**
 * Gently upturned, beveled Myojin-style curved lintel beam (kasagi / shimaki / cap).
 * Smoothly curves upward toward the outer tips (sori) with subtle end flare and
 * chamfered top/bottom edges to eliminate harsh box silhouettes.
 */
function createBeveledCurvedBeam(
  width: number,
  height: number,
  depth: number,
  curveLift: number,
  topTaperX = 0.05,
  depthFlare = 0.0,
  segments = 18,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth, segments, 2, 2);
  const pos = geo.attributes.position;
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const halfD = depth * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / halfW; // -1..1
    const absNx = Math.abs(nx);
    const ny = y / halfH; // -1..1
    const nz = z / halfD; // -1..1

    // Graceful traditional concave curve accelerating gently near tips
    const lift = Math.pow(absNx, 2.2) * curveLift;
    const endFlareX = nx * (ny > 0 ? topTaperX : 0);
    // Subtle bevel pulling outer corner verts inward slightly
    const edgeSoft = (absNx > 0.92 ? 0.94 : 1) * (Math.abs(ny) > 0.92 && Math.abs(nz) > 0.92 ? 0.88 : 1);
    const zScale = (1 + Math.pow(absNx, 2.0) * depthFlare) * (ny > 0 ? 1.03 : 0.96) * edgeSoft;

    pos.setXYZ(i, x + endFlareX, y * (Math.abs(nz) > 0.9 ? 0.93 : 1) + lift, z * zScale);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Handcrafted traditional Japanese Myojin-style wooden Torii gate.
 * Preserves the exact position, footprint, height, orientation, and silhouette
 * of the approved gate while introducing subtle weathered vermilion wood grain,
 * curved beveled lintels, charcoal roof cap, wooden joints/wedges, central
 * framed wooden plaque (hengaku), dark pillar base sleeves (nemaki), carved
 * granite foundation stones (soseki), and muted bronze fittings.
 */
export function MyojinToriiGate({
  position,
  rotY,
  textures,
  castShadow,
}: MyojinToriiGateProps) {
  const assets = useMemo(() => {
    const vermilionTex = createVermilionWoodTextures();

    // Gently upturned curved double lintel stack + dark charcoal protective cap
    const shimakiGeo = createBeveledCurvedBeam(2.58, 0.11, 0.20, 0.145, 0.04, 0.04, 18);
    const kasagiGeo = createBeveledCurvedBeam(2.86, 0.135, 0.26, 0.195, 0.11, 0.06, 20);
    const capGeo = createBeveledCurvedBeam(2.94, 0.068, 0.30, 0.205, 0.125, 0.07, 20);

    // Beveled lower tie beam (nuki) with gently rounded end overhang
    const nukiGeo = new THREE.BoxGeometry(2.38, 0.105, 0.095, 6, 1, 1);
    const nPos = nukiGeo.attributes.position;
    for (let i = 0; i < nPos.count; i++) {
      const y = nPos.getY(i);
      const z = nPos.getZ(i);
      const x = nPos.getX(i);
      if (Math.abs(x) > 1.15) {
        nPos.setXYZ(i, x, y * 0.94, z * 0.88);
      }
    }
    nukiGeo.computeVertexNormals();

    // Shared materials (6 total — minimal GPU state changes)
    const vermilionMat = new THREE.MeshStandardMaterial({
      map: vermilionTex.map,
      bumpMap: vermilionTex.bump,
      bumpScale: 0.016,
      color: '#D8B4AC',
      roughness: 0.72,
      metalness: 0.02,
    });

    const deepVermilionMat = new THREE.MeshStandardMaterial({
      map: vermilionTex.map,
      bumpMap: vermilionTex.bump,
      bumpScale: 0.018,
      color: '#C29B92',
      roughness: 0.76,
      metalness: 0.02,
    });

    const charcoalCapMat = new THREE.MeshStandardMaterial({
      color: '#282D32',
      bumpMap: textures.woodBump,
      bumpScale: 0.01,
      roughness: 0.74,
      metalness: 0.08,
    });

    const darkWoodMat = new THREE.MeshStandardMaterial({
      color: '#26201D',
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.018,
      roughness: 0.84,
      metalness: 0.02,
    });

    const bronzeMat = new THREE.MeshStandardMaterial({
      color: '#9C7E4A',
      roughness: 0.44,
      metalness: 0.56,
    });

    const stoneMat = new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.024,
      color: '#73766F',
      roughness: 0.9,
      metalness: 0,
    });

    return {
      vermilionTex,
      shimakiGeo,
      kasagiGeo,
      capGeo,
      nukiGeo,
      vermilionMat,
      deepVermilionMat,
      charcoalCapMat,
      darkWoodMat,
      bronzeMat,
      stoneMat,
    };
  }, [textures.stoneMap, textures.stoneBump, textures.woodMap, textures.woodBump]);

  useEffect(() => {
    return () => {
      assets.vermilionTex.map.dispose();
      assets.vermilionTex.bump.dispose();
      assets.shimakiGeo.dispose();
      assets.kasagiGeo.dispose();
      assets.capGeo.dispose();
      assets.nukiGeo.dispose();
      assets.vermilionMat.dispose();
      assets.deepVermilionMat.dispose();
      assets.charcoalCapMat.dispose();
      assets.darkWoodMat.dispose();
      assets.bronzeMat.dispose();
      assets.stoneMat.dispose();
    };
  }, [assets]);

  // Subtle inward lean (korobi ~2.2 degrees) for authentic Myojin proportions
  const korobi = 0.038;

  return (
    <group
      name="torii-gate-myojin"
      position={[position[0], position[1] - 0.06, position[2]]}
      rotation={[0, rotY, 0]}
    >
      {/* Left & Right Pillars (hashira), dark protective sleeves (nemaki), and stone foundations (soseki) */}
      {[-0.84, 0.84].map((px, i) => {
        const leanSign = i === 0 ? -1 : 1;
        return (
          <group key={`pillar-${i}`} position={[px, 0, 0]}>
            {/* Grounded carved granite foundation stone (soseki) */}
            <mesh
              position={[0, 0.09, 0]}
              material={assets.stoneMat}
              castShadow={castShadow}
              receiveShadow={castShadow}
            >
              <cylinderGeometry args={[0.17, 0.215, 0.22, 12]} />
            </mesh>
            {/* Subtle octagonal stone bevel ring */}
            <mesh
              position={[0, 0.205, 0]}
              material={assets.stoneMat}
              castShadow={castShadow}
              receiveShadow={castShadow}
            >
              <cylinderGeometry args={[0.145, 0.168, 0.045, 12]} />
            </mesh>

            {/* Slightly battered main pillar assembly */}
            <group rotation={[0, 0, leanSign * korobi]}>
              {/* Dark weathered protective timber sleeve (nemaki) */}
              <mesh
                position={[0, 0.34, 0]}
                material={assets.darkWoodMat}
                castShadow={castShadow}
                receiveShadow={castShadow}
              >
                <cylinderGeometry args={[0.122, 0.136, 0.34, 12]} />
              </mesh>
              {/* Bronze protective band encircling top of sleeve */}
              <mesh position={[0, 0.505, 0]} material={assets.bronzeMat}>
                <cylinderGeometry args={[0.125, 0.127, 0.024, 12]} />
              </mesh>

              {/* Main weathered vermilion tapered wooden pillar (hashira) */}
              <mesh
                position={[0, 1.24, 0]}
                material={assets.vermilionMat}
                castShadow={castShadow}
                receiveShadow={castShadow}
              >
                <cylinderGeometry args={[0.094, 0.114, 1.54, 14]} />
              </mesh>

              {/* Dark collar ring (daiwa) right beneath upper lintel */}
              <mesh
                position={[0, 1.93, 0]}
                material={assets.charcoalCapMat}
                castShadow={castShadow}
              >
                <cylinderGeometry args={[0.116, 0.108, 0.08, 12]} />
              </mesh>
              {/* Thin bronze collar rim trim */}
              <mesh position={[0, 1.885, 0]} material={assets.bronzeMat}>
                <cylinderGeometry args={[0.109, 0.109, 0.018, 12]} />
              </mesh>

              {/* Wooden locking wedges (kusabi) flanking the lower tie beam (nuki) */}
              {[-0.135, 0.135].map((wx, wi) => (
                <mesh
                  key={`kusabi-${wi}`}
                  position={[wx, 1.58, 0]}
                  material={assets.charcoalCapMat}
                >
                  <boxGeometry args={[0.055, 0.175, 0.115]} />
                </mesh>
              ))}
              {/* Subtle bronze pin cap on tie-beam joint */}
              <mesh position={[0, 1.58, 0.068]} material={assets.bronzeMat}>
                <boxGeometry args={[0.075, 0.06, 0.016]} />
              </mesh>
              <mesh position={[0, 1.58, -0.068]} material={assets.bronzeMat}>
                <boxGeometry args={[0.075, 0.06, 0.016]} />
              </mesh>
            </group>
          </group>
        );
      })}

      {/* Lower tie beam (nuki) piercing cleanly through both pillars */}
      <mesh
        geometry={assets.nukiGeo}
        position={[0, 1.58, 0]}
        material={assets.deepVermilionMat}
        castShadow={castShadow}
        receiveShadow={castShadow}
      />

      {/* End-cap dark metal fittings on nuki tips */}
      {[-1.185, 1.185].map((ex, ei) => (
        <mesh key={`nuki-cap-${ei}`} position={[ex, 1.58, 0]} material={assets.charcoalCapMat}>
          <boxGeometry args={[0.032, 0.106, 0.092]} />
        </mesh>
      ))}

      {/* Central wooden strut (gakuzuka) joining nuki and curved shimaki */}
      <mesh
        position={[0, 1.77, 0]}
        material={assets.deepVermilionMat}
        castShadow={castShadow}
      >
        <boxGeometry args={[0.14, 0.34, 0.11]} />
      </mesh>
      <mesh position={[0, 1.635, 0]} material={assets.bronzeMat}>
        <boxGeometry args={[0.155, 0.022, 0.122]} />
      </mesh>

      {/* Small central wooden plaque (hengaku): dark frame, recessed face, restrained bronze trim (no text) */}
      <group position={[0, 1.77, 0.068]} rotation={[-0.08, 0, 0]}>
        {/* Outer dark lacquered frame */}
        <mesh material={assets.charcoalCapMat} castShadow={castShadow}>
          <boxGeometry args={[0.25, 0.33, 0.045]} />
        </mesh>
        {/* Restrained muted bronze inner border */}
        <mesh position={[0, 0, 0.018]} material={assets.bronzeMat}>
          <boxGeometry args={[0.208, 0.285, 0.02]} />
        </mesh>
        {/* Clean dark timber center panel (no text) */}
        <mesh position={[0, 0, 0.026]} material={assets.darkWoodMat}>
          <boxGeometry args={[0.172, 0.245, 0.018]} />
        </mesh>
      </group>

      {/* Lower curved vermilion lintel beam (shimaki) */}
      <mesh
        geometry={assets.shimakiGeo}
        position={[0, 1.98, 0]}
        material={assets.deepVermilionMat}
        castShadow={castShadow}
        receiveShadow={castShadow}
      />

      {/* Upper curved beveled main lintel (kasagi) with raised sori ends */}
      <mesh
        geometry={assets.kasagiGeo}
        position={[0, 2.085, 0]}
        material={assets.vermilionMat}
        castShadow={castShadow}
        receiveShadow={castShadow}
      />

      {/* Refined dark charcoal protective roof cap (kasagi-buki) */}
      <mesh
        geometry={assets.capGeo}
        position={[0, 2.165, 0]}
        material={assets.charcoalCapMat}
        castShadow={castShadow}
        receiveShadow={castShadow}
      />

      {/* Small bronze end-cap bands beneath raised kasagi tips */}
      {[-1.36, 1.36].map((kx, ki) => (
        <mesh
          key={`kasagi-trim-${ki}`}
          position={[kx, 2.25, 0]}
          rotation={[0, 0, ki === 0 ? -0.22 : 0.22]}
          material={assets.bronzeMat}
        >
          <boxGeometry args={[0.024, 0.145, 0.265]} />
        </mesh>
      ))}
    </group>
  );
}
