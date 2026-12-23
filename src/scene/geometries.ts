import * as THREE from 'three';

/**
 * Creates a sculpted, natural curved leaf blade with subtle midrib crease.
 * Pivots cleanly at the leaf stem attachment (0, 0, 0) pointing along +Z / +Y.
 */
export function createLeafGeometry(length = 0.7, width = 0.32, arch = 0.18): THREE.BufferGeometry {
  const segL = 10;
  const segW = 4;
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segL; i++) {
    const v = i / segL;
    const profile = Math.sin(Math.pow(v, 0.75) * Math.PI);
    const halfW = width * 0.5 * profile;
    const z = v * length;
    const yArch = Math.sin(v * Math.PI * 0.92) * arch - v * v * arch * 0.45;

    for (let j = 0; j <= segW; j++) {
      const u = j / segW;
      const xOffset = (u - 0.5) * 2 * halfW;
      const midribDip = Math.abs(u - 0.5) * 2 * 0.045 * profile;
      positions.push(xOffset, yArch + midribDip, z);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * (segW + 1) + j;
      const b = a + 1;
      const c = a + (segW + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a delicate cupped botanical petal pivoting at its base (0,0,0).
 */
export function createPetalGeometry(length = 0.55, width = 0.34, cup = 0.14): THREE.BufferGeometry {
  const segL = 9;
  const segW = 6;
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segL; i++) {
    const v = i / segL;
    const profile = Math.sin(Math.pow(v, 0.52) * Math.PI) * (0.34 + 0.66 * Math.pow(v, 0.18));
    const halfW = width * 0.5 * profile;
    const y = v * length;
    const zCurve = Math.sin(v * Math.PI) * cup * 0.55 - v * v * cup * 0.42;

    for (let j = 0; j <= segW; j++) {
      const u = j / segW;
      const xn = (u - 0.5) * 2;
      const x = xn * halfW;
      const bowl = (1 - xn * xn) * cup * 0.5 * profile;
      positions.push(x, y, zCurve - bowl);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * (segW + 1) + j;
      const b = a + 1;
      const c = a + (segW + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an organically tapered branching tube along a 3D Catmull-Rom curve.
 * Gives trees flared bases, natural trunk taper, and delicate tapering twigs.
 */
export function createTaperedTubeGeometry(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  tubularSegments = 14,
  radialSegments = 8,
  flareFactor = 1,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Root flare near base (t < 0.25) smoothly blending into tapered trunk
    const flare = flareFactor > 1 && t < 0.28 ? 1 + (flareFactor - 1) * Math.pow(1 - t / 0.28, 2.2) : 1;
    const baseR = THREE.MathUtils.lerp(radiusStart, radiusEnd, Math.pow(t, 0.86)) * flare;

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      // Subtle bark rib undulation near base
      const rib = flareFactor > 1 && t < 0.25 ? 1 + Math.sin(theta * 5) * 0.14 * (1 - t / 0.25) : 1;
      const r = baseR * rib;
      const sin = Math.sin(theta);
      const cos = -Math.cos(theta);
      const vx = p.x + r * (cos * N.x + sin * B.x);
      const vy = p.y + r * (cos * N.y + sin * B.y);
      const vz = p.z + r * (cos * N.z + sin * B.z);
      positions.push(vx, vy, vz);
      uvs.push(u, t);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + (j + 1);
      const d = i * (radialSegments + 1) + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a volumetric 3-plane crossed & gently arched botanical foliage card cluster.
 * Used with alpha-cutout blossom/leaf/needle textures so canopies read lush and airy
 * from every camera angle without solid sphere silhouettes.
 */
export function createFoliageCardClusterGeometry(
  size = 1.0,
  arch = 0.16,
  flattenY = 0.85,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const planes = [
    { rotY: 0, tiltX: 0.22 },
    { rotY: Math.PI / 3, tiltX: -0.26 },
    { rotY: (Math.PI * 2) / 3, tiltX: 0.18 },
    // Horizontal crown canopy layer so looking down shows rich fullness
    { rotY: Math.PI / 6, tiltX: Math.PI / 2 - 0.14 },
  ];

  const half = size * 0.5;
  const seg = 2;
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();

  for (const pl of planes) {
    e.set(pl.tiltX, pl.rotY, 0, 'YXZ');
    m.makeRotationFromEuler(e);

    for (let iy = 0; iy <= seg; iy++) {
      const ty = iy / seg;
      const ly = (ty - 0.5) * size * flattenY;
      for (let ix = 0; ix <= seg; ix++) {
        const tx = ix / seg;
        const lx = (tx - 0.5) * size;
        const r2 = ((tx - 0.5) * 2) ** 2 + ((ty - 0.5) * 2) ** 2;
        const lz = -r2 * arch * half;
        v.set(lx, ly, lz).applyMatrix4(m);
        positions.push(v.x, v.y, v.z);
        uvs.push(tx, ty);
      }
    }

    for (let iy = 0; iy < seg; iy++) {
      for (let ix = 0; ix < seg; ix++) {
        const a = vOffset + iy * (seg + 1) + ix;
        const b = a + 1;
        const c = a + (seg + 1);
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    vOffset += (seg + 1) * (seg + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Gently arched single fern frond card pivoting at base (0,0,0).
 */
export function createFernFrondGeometry(length = 0.62, width = 0.28): THREE.BufferGeometry {
  const segL = 5;
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segL; i++) {
    const v = i / segL;
    const z = v * length;
    const y = Math.sin(v * Math.PI * 0.78) * (length * 0.28) - v * v * (length * 0.08);
    positions.push(-width * 0.5, y, z);
    positions.push(width * 0.5, y, z);
    uvs.push(0, v, 1, v);
  }
  for (let i = 0; i < segL; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Swept concave Japanese kawara roof pyramid (flares gracefully outward at the eaves).
 * Base centered at y = 0, peak at y = height.
 */
export function createCurvedRoofGeometry(
  halfW: number,
  halfD: number,
  height: number,
  rings = 6,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sides = 4;

  for (let r = 0; r <= rings; r++) {
    const v = r / rings; // 0 = eaves, 1 = apex
    // Concave sori curve: broad gentle eaves curving up steeply near ridge
    const s = Math.pow(1 - v, 1.32);
    const y = height * Math.pow(v, 0.88);
    // Subtle corner lift (sori eaves flourish)
    const eaveLift = v < 0.35 ? Math.pow(1 - v / 0.35, 2) * 0.095 * height : 0;

    for (let i = 0; i <= sides; i++) {
      const idx = i % sides;
      const sx = idx === 0 || idx === 3 ? -1 : 1;
      const sz = idx === 0 || idx === 1 ? -1 : 1;
      const x = sx * halfW * s;
      const z = sz * halfD * s;
      positions.push(x, y + eaveLift, z);
      uvs.push(i, v);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < sides; i++) {
      const a = r * (sides + 1) + i;
      const b = a + 1;
      const c = a + (sides + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Gently upturned curved lintel (kasagi) for the sacred vermilion Torii gate.
 */
export function createCurvedKasagiGeometry(
  width = 2.6,
  height = 0.14,
  depth = 0.24,
  curveLift = 0.16,
  segments = 14,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth, segments, 1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / (width * 0.5);
    const lift = nx * nx * curveLift;
    // Slight outward flare at the very ends
    const endFlare = nx * (y > 0 ? 0.08 : 0);
    pos.setXYZ(i, x + endFlare, y + lift, pos.getZ(i));
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a gracefully arched tuft of 5 lush grass blades fused into one BufferGeometry
 * for dense, painterly instancing across the valley.
 */
export function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  const blades = [
    { angle: 0.0, height: 0.44, width: 0.056, lean: 0.14 },
    { angle: 1.28, height: 0.36, width: 0.05, lean: 0.15 },
    { angle: 2.52, height: 0.4, width: 0.052, lean: 0.13 },
    { angle: 3.78, height: 0.3, width: 0.046, lean: 0.12 },
    { angle: 5.05, height: 0.25, width: 0.042, lean: 0.11 },
  ];

  const segs = 4;
  for (const blade of blades) {
    const cosA = Math.cos(blade.angle);
    const sinA = Math.sin(blade.angle);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const w = blade.width * (1 - t * 0.88);
      const rOff = t * t * blade.lean;
      const y = t * blade.height;
      const px = rOff * cosA;
      const pz = rOff * sinA;
      const tx = -sinA * w * 0.5;
      const tz = cosA * w * 0.5;

      positions.push(px - tx, y, pz - tz);
      positions.push(px + tx, y, pz + tz);
      uvs.push(0, t, 1, t);
    }

    for (let i = 0; i < segs; i++) {
      const a = vertexOffset + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    vertexOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth river-worn stepping stone or mossy garden boulder with bottom-center pivot.
 */
export function createSmoothStoneGeometry(detail = 1): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const flatten = y < 0 ? 0.45 : 0.72;
    const organic = 1 + Math.sin(x * 3.1 + z * 2.7) * 0.08 + Math.cos(y * 4.2 - x * 2.1) * 0.05;
    pos.setXYZ(i, x * organic, y * flatten + 0.35, z * organic);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a rounded lily pad with a crisp V-notch cut out.
 */
export function createLilyPadGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.absarc(0, 0, 1, 0.22, Math.PI * 2 - 0.22, false);
  shape.lineTo(0, 0);
  const geo = new THREE.ShapeGeometry(shape, 20);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Delicate notched drifting sakura petal silhouette.
 */
export function createDriftingPetalGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.5);
  shape.bezierCurveTo(-0.52, -0.22, -0.58, 0.38, -0.18, 0.56);
  shape.lineTo(0, 0.36);
  shape.lineTo(0.18, 0.56);
  shape.bezierCurveTo(0.58, 0.38, 0.52, -0.22, 0, -0.5);
  const geo = new THREE.ShapeGeometry(shape, 6);
  geo.rotateX(-Math.PI / 2);
  return geo;
}
