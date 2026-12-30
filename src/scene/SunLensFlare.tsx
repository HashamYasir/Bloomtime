import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { computeRainPresence } from '../utils/growthMath';
import { WeatherMode } from '../utils/timerMath';
import { LIGHTING_CONFIG } from './lightingConfig';
import { computeSeasonalMood } from './mood';
import type { GardenSeason } from './seasons';

interface SunLensFlareProps {
  growthRef: React.MutableRefObject<number>;
  bloomBoostRef?: React.MutableRefObject<number>;
  weather: WeatherMode;
  isBreakMode?: boolean;
  season?: GardenSeason;
}

interface FlareGhostSpec {
  /** Optical axis factor: +1 = at sun, 0 = screen center, negative = opposite side */
  axisT: number;
  /** Size relative to view height */
  size: number;
  color: string;
  opacity: number;
  kind: 'halo' | 'streak' | 'bokeh' | 'ring';
}

const FLARE_SPECS: readonly FlareGhostSpec[] = [
  // Gentle atmospheric veiling glow hugging the sun on the lens
  { axisT: 1.0, size: 0.84, color: '#FFE0B2', opacity: 0.23, kind: 'halo' },
  // Soft cinematic horizontal anamorphic sunlight reflection sheen
  { axisT: 1.0, size: 1.12, color: '#FFD6A2', opacity: 0.14, kind: 'streak' },
  // Delicate warm bokeh ghosts trailing smoothly along the optical axis
  { axisT: 0.56, size: 0.15, color: '#FFDEA8', opacity: 0.085, kind: 'bokeh' },
  { axisT: 0.22, size: 0.095, color: '#F5C4A8', opacity: 0.065, kind: 'ring' },
  { axisT: -0.18, size: 0.19, color: '#E2D0DC', opacity: 0.056, kind: 'bokeh' },
  { axisT: -0.48, size: 0.12, color: '#F5C2AC', opacity: 0.058, kind: 'bokeh' },
  { axisT: -0.78, size: 0.22, color: '#EBC0C6', opacity: 0.045, kind: 'ring' },
];

function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.18, 'rgba(255,248,232,0.72)');
  g.addColorStop(0.45, 'rgba(255,228,185,0.24)');
  g.addColorStop(0.75, 'rgba(255,208,155,0.06)');
  g.addColorStop(1.0, 'rgba(255,200,140,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStreakTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0.0, 'rgba(255,225,175,0.0)');
  hGrad.addColorStop(0.28, 'rgba(255,230,185,0.16)');
  hGrad.addColorStop(0.5, 'rgba(255,248,228,0.92)');
  hGrad.addColorStop(0.72, 'rgba(255,230,185,0.16)');
  hGrad.addColorStop(1.0, 'rgba(255,225,175,0.0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'destination-in';
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  vGrad.addColorStop(0.38, 'rgba(255,255,255,0.55)');
  vGrad.addColorStop(0.5, 'rgba(255,255,255,1.0)');
  vGrad.addColorStop(0.62, 'rgba(255,255,255,0.55)');
  vGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBokehTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, 'rgba(255,252,240,0.68)');
  g.addColorStop(0.58, 'rgba(255,238,205,0.42)');
  g.addColorStop(0.84, 'rgba(255,222,175,0.52)');
  g.addColorStop(0.95, 'rgba(255,212,165,0.12)');
  g.addColorStop(1.0, 'rgba(255,205,155,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRingTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, half * 0.42, half, half, half);
  g.addColorStop(0.0, 'rgba(255,235,200,0.0)');
  g.addColorStop(0.5, 'rgba(255,232,195,0.08)');
  g.addColorStop(0.76, 'rgba(255,235,205,0.65)');
  g.addColorStop(0.9, 'rgba(255,215,170,0.22)');
  g.addColorStop(1.0, 'rgba(255,205,155,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Subtle camera-space sunlight reflection and soft golden-hour lens flare.
 * Tracks the exact live 3D sun vector projected through the active camera,
 * intensifying softly as the sun rises and clearing rain reveals warm light.
 * Zero extra post-processing passes; safe on both GPU and software WebGL.
 */
export function SunLensFlare({
  growthRef,
  bloomBoostRef,
  weather,
  isBreakMode = false,
  season = 'spring',
}: SunLensFlareProps) {
  const { camera } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const matRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const textures = useMemo(
    () => ({
      halo: createSoftGlowTexture(),
      streak: createStreakTexture(),
      bokeh: createBokehTexture(),
      ring: createRingTexture(),
    }),
    [],
  );

  const planeGeo = useMemo(() => new THREE.PlaneGeometry(1, 1), []);

  const scratch = useMemo(
    () => ({
      sunWorld: new THREE.Vector3(),
      sunNdc: new THREE.Vector3(),
      camDir: new THREE.Vector3(),
      camRight: new THREE.Vector3(),
      camUp: new THREE.Vector3(),
      pos: new THREE.Vector3(),
      tmpCol: new THREE.Color(),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      textures.halo.dispose();
      textures.streak.dispose();
      textures.bokeh.dispose();
      textures.ring.dispose();
      planeGeo.dispose();
    };
  }, [textures, planeGeo]);

  useFrame(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const grp = groupRef.current;
    if (!grp) return;

    if (isBreakMode) {
      grp.visible = false;
      return;
    }

    const p = growthRef.current;
    const m = computeSeasonalMood(p, season);
    const rainPresence = weather === 'rain' ? computeRainPresence(p) : 0;
    const weatherTransmission =
      weather === 'rain'
        ? 0.52 + 0.48 * (1 - rainPresence)
        : weather === 'snow'
          ? 0.65
          : 1.0;

    // Fade in gracefully as the sun disc breaks through dawn haze
    const sunVis = Math.max(0, Math.min(1, (m.sunOpacity - 0.14) / 0.86));
    const boost = bloomBoostRef ? bloomBoostRef.current : 0;
    const masterStrength = sunVis * sunVis * (3 - 2 * sunVis) * weatherTransmission * (1 + boost * 0.28);

    if (masterStrength <= 0.008) {
      grp.visible = false;
      return;
    }

    // Match the exact sky-dome sun direction vector
    scratch.sunWorld
      .set(LIGHTING_CONFIG.sunDirection.x, m.sunElevation, LIGHTING_CONFIG.sunDirection.z)
      .normalize();

    camera.getWorldDirection(scratch.camDir);
    // Hide softly when sun is behind the camera plane
    const forwardDot = scratch.sunWorld.dot(scratch.camDir);
    if (forwardDot <= 0.08) {
      grp.visible = false;
      return;
    }

    // Place lens reflection plane just inside the frustum in front of camera
    const planeDist = camera instanceof THREE.PerspectiveCamera ? Math.max(1.5, camera.near + 1.4) : 2.0;
    const fovRad =
      camera instanceof THREE.PerspectiveCamera
        ? THREE.MathUtils.degToRad(camera.fov)
        : THREE.MathUtils.degToRad(40);
    const aspect = camera instanceof THREE.PerspectiveCamera ? camera.aspect : 16 / 9;
    const viewH = 2 * Math.tan(fovRad / 2) * planeDist;
    const viewW = viewH * aspect;

    // Project distant sun position into live camera NDC [-1..1]
    scratch.sunWorld.multiplyScalar(120).add(camera.position);
    scratch.sunNdc.copy(scratch.sunWorld).project(camera);

    // Gracefully fade out if sun drifts far beyond viewport edges
    const edgeDist = Math.max(Math.abs(scratch.sunNdc.x), Math.abs(scratch.sunNdc.y));
    const edgeFade = 1 - Math.max(0, Math.min(1, (edgeDist - 0.85) / 0.55));
    const finalStrength = masterStrength * edgeFade;

    if (finalStrength <= 0.008) {
      grp.visible = false;
      return;
    }

    grp.visible = true;
    scratch.camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    scratch.camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    scratch.tmpCol.set(m.sunHaloColor);

    for (let i = 0; i < FLARE_SPECS.length; i++) {
      const spec = FLARE_SPECS[i];
      const mesh = meshRefs.current[i];
      const mat = matRefs.current[i];
      if (!mesh || !mat) continue;

      const ndcX = scratch.sunNdc.x * spec.axisT;
      const ndcY = scratch.sunNdc.y * spec.axisT;

      // Tiny depth offset prevents Z-fighting among overlapping additive layers
      const layerDist = planeDist - i * 0.004;
      scratch.pos
        .copy(camera.position)
        .addScaledVector(scratch.camDir, layerDist)
        .addScaledVector(scratch.camRight, ndcX * viewW * 0.5)
        .addScaledVector(scratch.camUp, ndcY * viewH * 0.5);

      mesh.position.copy(scratch.pos);
      mesh.quaternion.copy(camera.quaternion);

      if (spec.kind === 'streak') {
        mesh.scale.set(spec.size * viewH * 1.15, viewH * 0.095, 1);
      } else {
        const s = spec.size * viewH;
        mesh.scale.set(s, s, 1);
      }

      mat.color.set(spec.color).lerp(scratch.tmpCol, 0.25);
      mat.opacity = Math.min(0.38, spec.opacity * finalStrength);
    }
  });

  return (
    <group ref={groupRef} name="sun-camera-lens-flare" visible={false} renderOrder={20}>
      {FLARE_SPECS.map((spec, i) => (
        <mesh
          key={`flare-${i}`}
          ref={(el) => {
            meshRefs.current[i] = el;
          }}
          geometry={planeGeo}
          frustumCulled={false}
          renderOrder={20 + i}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[i] = el;
            }}
            map={textures[spec.kind]}
            color={spec.color}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthTest={false}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}
