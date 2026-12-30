import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GardenTextureSet } from './textures';

/**
 * Shared materials, procedural geometries, and runtime texture-downsampling
 * utilities for the Living Garden additions. Keeps draw calls, shader variants,
 * and VRAM minimal by reusing existing garden textures and shared materials.
 */

export interface LivingGardenMaterials {
  weatheredCedar: THREE.MeshStandardMaterial;
  darkTimber: THREE.MeshStandardMaterial;
  bambooGreen: THREE.MeshStandardMaterial;
  bambooYellow: THREE.MeshStandardMaterial;
  naturalStone: THREE.MeshStandardMaterial;
  wetStone: THREE.MeshStandardMaterial;
  moss: THREE.MeshStandardMaterial;
  ceramicTerracotta: THREE.MeshStandardMaterial;
  ceramicIndigo: THREE.MeshStandardMaterial;
  ceramicSage: THREE.MeshStandardMaterial;
  lanternPaper: THREE.MeshStandardMaterial;
  floatingLanternPaper: THREE.MeshStandardMaterial;
  floatingLanternBase: THREE.MeshStandardMaterial;
  agedBronze: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  fernMat: THREE.MeshStandardMaterial;
  reedStem: THREE.MeshStandardMaterial;
  cattailHead: THREE.MeshStandardMaterial;
  hydrangeaMat: THREE.MeshStandardMaterial;
  mushroomStem: THREE.MeshStandardMaterial;
  mushroomCap: THREE.MeshStandardMaterial;
  barkMat: THREE.MeshStandardMaterial;
  woodRingMat: THREE.MeshStandardMaterial;
  fallenLeafMat: THREE.MeshStandardMaterial;
  waterStream: THREE.MeshBasicMaterial;
  basinRipple: THREE.MeshBasicMaterial;
  potSoil: THREE.MeshStandardMaterial;
  chimeStrip: THREE.MeshStandardMaterial;
  teaCeramic: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createLivingGardenMaterials(textures: GardenTextureSet): LivingGardenMaterials {
  const weatheredCedar = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.02,
    color: '#8B735C',
    roughness: 0.9,
    metalness: 0,
  });

  const darkTimber = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.022,
    color: '#5B4534',
    roughness: 0.9,
    metalness: 0,
  });

  const bambooGreen = new THREE.MeshStandardMaterial({
    color: '#566147',
    roughness: 0.82,
    metalness: 0,
  });

  const bambooYellow = new THREE.MeshStandardMaterial({
    color: '#A89B62',
    roughness: 0.76,
    metalness: 0,
  });

  const naturalStone = new THREE.MeshStandardMaterial({
    map: textures.stoneMap,
    bumpMap: textures.stoneBump,
    bumpScale: 0.026,
    color: '#8B8B82',
    roughness: 0.92,
    metalness: 0,
  });

  const wetStone = new THREE.MeshStandardMaterial({
    map: textures.stoneMap,
    bumpMap: textures.stoneBump,
    bumpScale: 0.022,
    color: '#5F635D',
    roughness: 0.42,
    metalness: 0.04,
  });

  const moss = new THREE.MeshStandardMaterial({
    color: '#5A7643',
    roughness: 0.96,
    metalness: 0,
  });

  const ceramicTerracotta = new THREE.MeshStandardMaterial({
    color: '#9C6A4D',
    roughness: 0.84,
    metalness: 0,
  });

  const ceramicIndigo = new THREE.MeshStandardMaterial({
    color: '#46586C',
    roughness: 0.62,
    metalness: 0.04,
  });

  const ceramicSage = new THREE.MeshStandardMaterial({
    color: '#7A8C78',
    roughness: 0.68,
    metalness: 0.02,
  });

  const lanternPaper = new THREE.MeshStandardMaterial({
    color: '#F3E5C8',
    emissive: '#FFB358',
    emissiveIntensity: 0.35,
    roughness: 0.78,
    metalness: 0,
  });

  const floatingLanternPaper = new THREE.MeshStandardMaterial({
    color: '#FFF0C8',
    emissive: '#FFB652',
    emissiveIntensity: 1.05,
    roughness: 0.62,
    metalness: 0,
  });

  const floatingLanternBase = new THREE.MeshStandardMaterial({
    color: '#5E4230',
    roughness: 0.88,
    metalness: 0,
  });

  const agedBronze = new THREE.MeshStandardMaterial({
    color: '#5A6258',
    roughness: 0.48,
    metalness: 0.58,
  });

  const foliage = new THREE.MeshStandardMaterial({
    color: '#527044',
    roughness: 0.86,
    metalness: 0,
  });

  const fernMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.84,
    metalness: 0,
    side: THREE.DoubleSide,
  });

  const reedStem = new THREE.MeshStandardMaterial({
    color: '#72804C',
    roughness: 0.86,
    metalness: 0,
    side: THREE.DoubleSide,
  });

  const cattailHead = new THREE.MeshStandardMaterial({
    color: '#5B3C29',
    roughness: 0.94,
    metalness: 0,
  });

  const hydrangeaMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.78,
    metalness: 0,
  });

  const mushroomStem = new THREE.MeshStandardMaterial({
    color: '#DFD4BF',
    roughness: 0.88,
    metalness: 0,
  });

  const mushroomCap = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.82,
    metalness: 0,
  });

  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.barkSakuraMap,
    bumpMap: textures.barkBump,
    bumpScale: 0.03,
    color: '#7A6453',
    roughness: 0.94,
    metalness: 0,
  });

  const woodRingMat = new THREE.MeshStandardMaterial({
    color: '#B89B74',
    roughness: 0.9,
    metalness: 0,
  });

  const fallenLeafMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.86,
    metalness: 0,
    side: THREE.DoubleSide,
  });

  const waterStream = new THREE.MeshBasicMaterial({
    color: '#CFE4E6',
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });

  const basinRipple = new THREE.MeshBasicMaterial({
    color: '#E6F2F2',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });

  const potSoil = new THREE.MeshStandardMaterial({
    color: '#4C3D31',
    roughness: 0.96,
    metalness: 0,
  });

  const chimeStrip = new THREE.MeshStandardMaterial({
    color: '#E9DFCE',
    roughness: 0.82,
    metalness: 0,
    side: THREE.DoubleSide,
  });

  const teaCeramic = new THREE.MeshStandardMaterial({
    color: '#5C4F46',
    roughness: 0.52,
    metalness: 0.05,
  });

  const all: THREE.Material[] = [
    weatheredCedar,
    darkTimber,
    bambooGreen,
    bambooYellow,
    naturalStone,
    wetStone,
    moss,
    ceramicTerracotta,
    ceramicIndigo,
    ceramicSage,
    lanternPaper,
    floatingLanternPaper,
    floatingLanternBase,
    agedBronze,
    foliage,
    fernMat,
    reedStem,
    cattailHead,
    hydrangeaMat,
    mushroomStem,
    mushroomCap,
    barkMat,
    woodRingMat,
    fallenLeafMat,
    waterStream,
    basinRipple,
    potSoil,
    chimeStrip,
    teaCeramic,
  ];

  return {
    weatheredCedar,
    darkTimber,
    bambooGreen,
    bambooYellow,
    naturalStone,
    wetStone,
    moss,
    ceramicTerracotta,
    ceramicIndigo,
    ceramicSage,
    lanternPaper,
    floatingLanternPaper,
    floatingLanternBase,
    agedBronze,
    foliage,
    fernMat,
    reedStem,
    cattailHead,
    hydrangeaMat,
    mushroomStem,
    mushroomCap,
    barkMat,
    woodRingMat,
    fallenLeafMat,
    waterStream,
    basinRipple,
    potSoil,
    chimeStrip,
    teaCeramic,
    dispose: () => {
      for (const m of all) m.dispose();
    },
  };
}

/** Ensures geometries share non-indexed matching attributes before safe merging. */
function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep strictly position/normal/uv for uniform mergeGeometries compatibility
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }
  raw.dispose();
  return g;
}

function safeMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = parts.map(normalizeForMerge);
  const merged = mergeGeometries(norm, false);
  norm.forEach((p) => p.dispose());
  if (!merged) {
    throw new Error('Failed to merge procedural Living Garden geometries.');
  }
  return merged;
}

/** Hollow carved Japanese Tsukubai stone water basin via LatheGeometry. */
export function createTsukubaiBasinGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.29, 0.09),
    new THREE.Vector2(0.31, 0.24),
    new THREE.Vector2(0.295, 0.34),
    new THREE.Vector2(0.24, 0.37),
    new THREE.Vector2(0.195, 0.345),
    new THREE.Vector2(0.165, 0.20),
    new THREE.Vector2(0.0, 0.18),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

/** Traditional tapered ceramic garden pot via LatheGeometry. */
export function createCeramicPotGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.095, 0.0),
    new THREE.Vector2(0.125, 0.09),
    new THREE.Vector2(0.145, 0.2),
    new THREE.Vector2(0.155, 0.24),
    new THREE.Vector2(0.135, 0.26),
    new THREE.Vector2(0.122, 0.22),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.computeVertexNormals();
  return geo;
}

/** Low-poly curved Japanese garden bench (slatted cedar seat + legs + crossbars). */
export function createBenchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // 4 top seat planks
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.BoxGeometry(1.18, 0.036, 0.088);
    slat.translate(0, 0.36, -0.145 + i * 0.096);
    parts.push(slat);
  }
  // 2 side leg frames + cross-supports
  for (const sx of [-0.46, 0.46]) {
    const frontLeg = new THREE.BoxGeometry(0.068, 0.35, 0.068);
    frontLeg.translate(sx, 0.175, 0.13);
    parts.push(frontLeg);
    const backLeg = new THREE.BoxGeometry(0.068, 0.35, 0.068);
    backLeg.translate(sx, 0.175, -0.13);
    parts.push(backLeg);
    const topBar = new THREE.BoxGeometry(0.06, 0.055, 0.34);
    topBar.translate(sx, 0.32, 0);
    parts.push(topBar);
    const footBar = new THREE.BoxGeometry(0.05, 0.048, 0.32);
    footBar.translate(sx, 0.095, 0);
    parts.push(footBar);
  }
  // Central stretcher rail
  const rail = new THREE.BoxGeometry(0.92, 0.045, 0.052);
  rail.translate(0, 0.12, 0);
  parts.push(rail);
  return safeMerge(parts);
}

/** Short traditional Japanese bamboo fence section (width=1 unit normalized, scaled per anchor). */
export function createBambooFenceGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // End & center posts
  for (const px of [-0.48, 0, 0.48]) {
    const post = new THREE.CylinderGeometry(0.028, 0.032, 0.92, 6);
    post.translate(px, 0.46, 0);
    parts.push(post);
  }
  // Two horizontal bamboo rails
  for (const ry of [0.28, 0.68]) {
    const rail = new THREE.CylinderGeometry(0.018, 0.018, 1.0, 6);
    rail.rotateZ(Math.PI / 2);
    rail.translate(0, ry, 0.025);
    parts.push(rail);
  }
  // Sparse airy vertical bamboo slats
  for (let i = 0; i < 9; i++) {
    const sx = -0.42 + (i / 8) * 0.84;
    if (Math.abs(sx) < 0.04) continue;
    const slat = new THREE.CylinderGeometry(0.013, 0.014, 0.82, 5);
    slat.translate(sx, 0.42, 0);
    parts.push(slat);
  }
  // Top cap rail
  const cap = new THREE.CylinderGeometry(0.024, 0.024, 1.02, 6);
  cap.rotateZ(Math.PI / 2);
  cap.translate(0, 0.84, 0);
  parts.push(cap);
  return safeMerge(parts);
}

/** Minimalist wooden garden signpost (blank weathered plaques, no invented lettering). */
export function createSignpostGeometry(arms: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const post = new THREE.BoxGeometry(0.085, 1.02, 0.085);
  post.translate(0, 0.51, 0);
  parts.push(post);

  const cap = new THREE.ConeGeometry(0.082, 0.065, 4);
  cap.rotateY(Math.PI / 4);
  cap.translate(0, 1.05, 0);
  parts.push(cap);

  // Primary directional board
  const arm1 = new THREE.BoxGeometry(0.42, 0.13, 0.032);
  arm1.translate(0.18, 0.82, 0.052);
  parts.push(arm1);

  if (arms >= 2) {
    const arm2 = new THREE.BoxGeometry(0.38, 0.12, 0.032);
    arm2.rotateY(0.32);
    arm2.translate(-0.15, 0.65, 0.048);
    parts.push(arm2);
  }
  return safeMerge(parts);
}

/** Merged weathered plank decking for the small wooden lakeside dock. */
export function createDockDeckGeometry(width: number, length: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Two longitudinal stringer beams beneath planks
  for (const sx of [-width * 0.36, width * 0.36]) {
    const beam = new THREE.BoxGeometry(0.072, 0.072, length);
    beam.translate(sx, -0.045, 0);
    parts.push(beam);
  }
  // Individual weathered deck boards with crisp narrow shadow gaps
  const plankCount = 9;
  const pitch = length / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const pz = -length * 0.5 + (i + 0.5) * pitch;
    const plank = new THREE.BoxGeometry(width, 0.036, pitch * 0.86);
    plank.translate(0, 0, pz);
    parts.push(plank);
  }
  return safeMerge(parts);
}

/** Single arching fern frond blade clustered into a lush low-poly tuft. */
export function createFernTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const fronds = 6;
  for (let i = 0; i < fronds; i++) {
    const angle = (i / fronds) * Math.PI * 2 + (i % 2) * 0.18;
    const g = new THREE.PlaneGeometry(0.11, 0.42, 1, 3);
    const pos = g.getAttribute('position');
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v);
      const y = pos.getY(v) + 0.21; // 0..0.42 from base to tip
      const u = y / 0.42;
      const taper = Math.sin(u * Math.PI * 0.92 + 0.18);
      const archZ = u * u * 0.22;
      const droopY = y * 0.88 - u * u * 0.14;
      pos.setXYZ(v, x * taper, droopY, archZ);
    }
    g.rotateY(angle);
    g.computeVertexNormals();
    parts.push(g);
  }
  return safeMerge(parts);
}

/** Clustered spherical hydrangea flowerhead geometry (low-poly faceted organic puff). */
export function createHydrangeaBloomGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const offsets: [number, number, number, number][] = [
    [0, 0.02, 0, 0.088],
    [0.055, 0, 0.03, 0.068],
    [-0.052, 0.006, 0.035, 0.064],
    [0.025, -0.01, -0.055, 0.062],
    [-0.035, -0.012, -0.045, 0.06],
  ];
  for (const [x, y, z, r] of offsets) {
    const floret = new THREE.DodecahedronGeometry(r, 0);
    floret.translate(x, y, z);
    parts.push(floret);
  }
  return safeMerge(parts);
}

/** Tiny curled fallen leaf quad (scaled per instance). */
export function createFallenLeafGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.082, 0.105, 1, 2);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const curl = Math.abs(x) * 0.22 + y * y * 0.85;
    pos.setZ(i, curl);
  }
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/** Smooth hanging Japanese chochin paper lantern body via LatheGeometry. */
export function createChochinBodyGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.145),
    new THREE.Vector2(0.052, -0.135),
    new THREE.Vector2(0.088, -0.085),
    new THREE.Vector2(0.102, 0.0),
    new THREE.Vector2(0.088, 0.085),
    new THREE.Vector2(0.052, 0.135),
    new THREE.Vector2(0.0, 0.145),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.computeVertexNormals();
  return geo;
}

/** Small ceramic kyusu teapot + two teacups merged for veranda tea set. */
export function createTeaSetPotGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.052, 0.0),
    new THREE.Vector2(0.068, 0.032),
    new THREE.Vector2(0.062, 0.072),
    new THREE.Vector2(0.04, 0.088),
    new THREE.Vector2(0.032, 0.098),
    new THREE.Vector2(0.0, 0.108),
  ];
  const body = new THREE.LatheGeometry(pts, 10);
  const spout = new THREE.CylinderGeometry(0.008, 0.014, 0.055, 6);
  spout.rotateZ(-0.92);
  spout.translate(0.072, 0.052, 0);
  const handle = new THREE.CylinderGeometry(0.007, 0.01, 0.065, 6);
  handle.rotateX(Math.PI / 2);
  handle.rotateY(0.28);
  handle.translate(-0.02, 0.048, 0.078);
  return safeMerge([body, spout, handle]);
}

/**
 * Downsamples an oversized embedded GLB texture (such as `egret.glb`'s 2048×2048 PNG)
 * in memory using an offscreen 2D canvas without modifying the original GLB file on disk.
 * Disposes the original texture safely when replaced.
 */
export function downsampleTexture(
  tex: THREE.Texture | null | undefined,
  maxDim: number,
): THREE.Texture | null {
  if (!tex || !tex.image) return tex ?? null;
  const img = tex.image as { width?: number; height?: number };
  const w = img.width ?? 0;
  const h = img.height ?? 0;
  if (w <= maxDim && h <= maxDim) return tex;

  if (typeof document === 'undefined') return tex;
  const scale = maxDim / Math.max(w, h);
  const nw = Math.max(16, Math.round(w * scale));
  const nh = Math.max(16, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = nw;
  canvas.height = nh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return tex;

  try {
    ctx.drawImage(tex.image as CanvasImageSource, 0, 0, nw, nh);
  } catch {
    return tex;
  }

  const next = new THREE.CanvasTexture(canvas);
  next.colorSpace = tex.colorSpace;
  next.flipY = tex.flipY;
  next.wrapS = tex.wrapS;
  next.wrapT = tex.wrapT;
  next.minFilter = THREE.LinearMipmapLinearFilter;
  next.magFilter = THREE.LinearFilter;
  next.generateMipmaps = true;
  next.needsUpdate = true;
  tex.dispose();
  return next;
}
