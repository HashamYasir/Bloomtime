import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QualityTier } from '../utils/detectSoftwareGl';
import { smootherstep } from '../utils/growthMath';
import { LIGHTING_CONFIG } from './lightingConfig';
import { computeBreakMood, computeSeasonalMood } from './mood';
import type { GardenSeason } from './seasons';

interface DistantMountainsProps {
  growthRef: React.MutableRefObject<number>;
  quality: QualityTier;
  isBreakMode?: boolean;
  season?: GardenSeason;
}

type MountainRangeSpec = (typeof LIGHTING_CONFIG.mountains.ranges)[number];

const MOUNTAIN_VERTEX = `
  varying vec2 vUv;
  varying float vElev;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vElev = uv.y;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * Painterly Japanese shakkei (borrowed scenery) mountain shader:
 * muted dusty lavender-grey / blue-rose atmospheric gradients with golden-hour
 * forward sun scattering behind the central valley saddle so the visible sun
 * and distant mountain ridges dissolve harmoniously into horizon mist.
 */
const MOUNTAIN_FRAGMENT = `
  uniform vec3 uBaseColor;
  uniform vec3 uRidgeColor;
  uniform vec3 uMistColor;
  uniform vec3 uSunScatterColor;
  uniform vec3 uSunDir;
  uniform float uHazeStrength;
  uniform float uBloom;
  varying vec2 vUv;
  varying float vElev;
  varying vec3 vWorldPos;

  void main() {
    float ridgeNoise = sin(vUv.x * 38.0) * 0.028 + cos(vUv.x * 82.0 + 1.4) * 0.015;
    float grad = clamp(vElev + ridgeNoise, 0.0, 1.0);

    vec3 body = mix(uBaseColor, uRidgeColor, smoothstep(0.08, 0.92, grad));

    // Sun forward-scattering atmospheric veil radiating gently around the visible sun
    vec3 viewDir = normalize(vWorldPos);
    float sunGlow = pow(max(0.0, dot(viewDir, normalize(uSunDir))), 8.5);
    body = mix(body, uSunScatterColor, sunGlow * (0.22 + uHazeStrength * 0.28));

    // Soft backlit golden-peach rim along mountain crests near sunset azimuth
    float crestLight = smoothstep(0.84, 1.0, vElev) * (0.10 + sunGlow * 0.28 + uBloom * 0.08);
    body = mix(body, uSunScatterColor, clamp(crestLight * 0.45, 0.0, 0.48));

    // Pooling valley floor mist blending ridges smoothly into garden hills & sky
    float lowerMist = (1.0 - smoothstep(0.0, 0.48, vElev)) * (0.42 + uHazeStrength * 0.32);
    vec3 finalCol = mix(body, uMistColor, clamp(lowerMist + uHazeStrength * 0.42, 0.0, 0.9));

    gl_FragColor = vec4(finalCol, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function buildMountainRidgeGeometry(spec: MountainRangeSpec, segments: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const angle = (u - 0.5) * 2 * spec.arcHalfAngle;
    const x = Math.sin(angle) * spec.radius;
    const z = -Math.cos(angle) * spec.radius;

    const n1 = Math.sin(u * 9.5 + spec.seed) * 0.5 + 0.5;
    const n2 = Math.sin(u * 19.3 + spec.seed * 1.9 + 0.7) * 0.5 + 0.5;
    const n3 = Math.cos(u * 33.7 - spec.seed * 2.4) * 0.5 + 0.5;
    const n4 = Math.sin(u * 59.0 + spec.seed * 3.1) * 0.5 + 0.5;

    // Open a soft valley saddle centered slightly right of mid-frame (sun azimuth!)
    const saddleDist = (u - (0.5 + spec.saddleOffset)) * 2;
    const saddle = 1 - Math.exp(-(saddleDist * saddleDist) / 0.18) * spec.valleyDip;
    const edgeTaper = Math.sin(Math.PI * Math.pow(u, 0.96));

    const rawProfile = n1 * 0.44 + n2 * 0.28 + n3 * 0.18 + n4 * 0.1;
    const shaped = Math.pow(rawProfile, 1.18);
    const height =
      spec.baseY +
      spec.peakHeight * (0.3 + shaped * 0.88) * saddle * (0.38 + edgeTaper * 0.62);

    positions.push(x, -3.8, z);
    uvs.push(u, 0);

    positions.push(x, height, z);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Layered distant Japanese mountain silhouettes (shakkei — borrowed scenery)
 * tuned to the centralized golden-hour palette with sun-azimuth scattering.
 */
export function DistantMountains({
  growthRef,
  quality,
  isBreakMode = false,
  season = 'spring',
}: DistantMountainsProps) {
  const matRefs = useRef<(THREE.ShaderMaterial | null)[]>([]);

  const tmpMist = useMemo(() => new THREE.Color(), []);
  const tmpScatter = useMemo(() => new THREE.Color(), []);

  const rangeAssets = useMemo(() => {
    const segs = quality === 'low' ? 68 : 104;
    return LIGHTING_CONFIG.mountains.ranges.map((spec) => {
      const geometry = buildMountainRidgeGeometry(spec, segs);
      const uniforms = {
        uBaseColor: { value: new THREE.Color(spec.baseTintMorning) },
        uRidgeColor: { value: new THREE.Color(spec.colorMorning) },
        uMistColor: { value: new THREE.Color(LIGHTING_CONFIG.fog.colorMorning) },
        uSunScatterColor: { value: new THREE.Color(LIGHTING_CONFIG.mountains.sunScatterMorning) },
        uSunDir: { value: LIGHTING_CONFIG.sunDirection.clone() },
        uHazeStrength: { value: spec.hazeStrength as number },
        uBloom: { value: 0 },
      };
      return {
        spec,
        geometry,
        uniforms,
        baseM: new THREE.Color(spec.baseTintMorning),
        baseB: new THREE.Color(spec.baseTintBloom),
        ridgeM: new THREE.Color(spec.colorMorning),
        ridgeB: new THREE.Color(spec.colorBloom),
      };
    });
  }, [quality]);

  useEffect(() => {
    return () => {
      rangeAssets.forEach((r) => r.geometry.dispose());
    };
  }, [rangeAssets]);

  const lastStateRef = useRef<{ p: number; brk: boolean; season: GardenSeason }>({
    p: -1,
    brk: false,
    season: 'spring',
  });

  useFrame(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const p = growthRef.current;
    if (
      lastStateRef.current.brk === isBreakMode &&
      lastStateRef.current.season === season &&
      Math.abs(lastStateRef.current.p - p) < 0.0005
    ) {
      return;
    }
    lastStateRef.current.p = p;
    lastStateRef.current.brk = isBreakMode;
    lastStateRef.current.season = season;

    const m = isBreakMode ? computeBreakMood() : computeSeasonalMood(p, season);
    const toneT = smootherstep(p);
    tmpMist.set(m.fogColor);
    tmpScatter.set(m.mountainScatter);
    for (let i = 0; i < rangeAssets.length; i++) {
      const ra = rangeAssets[i];
      if (isBreakMode) {
        ra.uniforms.uBaseColor.value.set('#0E1628').lerp(tmpMist, 0.22);
        ra.uniforms.uRidgeColor.value.set('#16233E').lerp(tmpMist, 0.26);
      } else {
        ra.uniforms.uBaseColor.value.copy(ra.baseM).lerp(ra.baseB, toneT).lerp(tmpMist, m.mountainHazeBoost * 0.34);
        ra.uniforms.uRidgeColor.value.copy(ra.ridgeM).lerp(ra.ridgeB, toneT).lerp(tmpMist, m.mountainHazeBoost * 0.38);
      }
      ra.uniforms.uSunDir.value
        .set(
          isBreakMode ? -0.14 : LIGHTING_CONFIG.sunDirection.x,
          m.sunElevation,
          LIGHTING_CONFIG.sunDirection.z,
        )
        .normalize();
      ra.uniforms.uMistColor.value.copy(tmpMist);
      ra.uniforms.uSunScatterColor.value.copy(tmpScatter);
      ra.uniforms.uHazeStrength.value = Math.min(0.84, ra.spec.hazeStrength + m.mountainHazeBoost * 0.82);
      ra.uniforms.uBloom.value = m.sunOpacity;
    }
  });

  return (
    <group name="distant-japanese-mountains" renderOrder={-2}>
      {rangeAssets.map((ra, i) => (
        <mesh
          key={ra.spec.id}
          geometry={ra.geometry}
          frustumCulled={false}
          position={[0, 0, -2.5]}
        >
          <shaderMaterial
            ref={(el) => {
              matRefs.current[i] = el;
            }}
            uniforms={ra.uniforms}
            vertexShader={MOUNTAIN_VERTEX}
            fragmentShader={MOUNTAIN_FRAGMENT}
            side={THREE.DoubleSide}
            fog={false}
          />
        </mesh>
      ))}
    </group>
  );
}
