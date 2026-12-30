import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { computeGardenGrowth, computeRainPresence, growth, staggeredGrowth } from '../utils/growthMath';
import { BREAK_RAIN_PRESENCE } from './weatherConfig';
import { bloomAudio } from '../utils/ambientAudio';
import { QualityTier } from '../utils/detectSoftwareGl';
import { WeatherMode } from '../utils/timerMath';
import { DEV_PREVIEW_CONFIG } from '../utils/previewConfig';
import { emitGardenInteraction } from '../utils/reminderLogic';
import { useBloomStore } from '../store/useBloomStore';
import { createLilyPadGeometry, createPetalGeometry } from './geometries';
import { LIGHTING_CONFIG } from './lightingConfig';
import { computeSeasonalMood } from './mood';
import {
  type GardenSeason,
  getSeasonEffectiveWeather,
  getSeasonPalette,
} from './seasons';
import {
  KoiAgent,
  KoiProfile,
  MAX_TOTAL_RIPPLES,
  countActiveRipples,
  createKoiAgent,
  createKoiProfile,
  createRipplePool,
  createSurfacingScheduler,
  getLakeSessionProfile,
  getQualityLakeLimits,
  isClickableWaterPoint,
  notifyKoiDisturbance,
  pruneRipplePool,
  sampleLilyPadMotion,
  screenXToPan,
  stepKoiAgent,
  stepSurfacingScheduler,
  trySpawnAutoRipple,
  trySpawnUserRipple,
} from './lakeSimulation';
import {
  GardenLayoutV2,
  POND_CENTER,
  POND_MAX_SURFACE_Y,
  POND_RX,
  POND_RZ,
  basinBedElevation,
  basinNormalizedDist,
  computeWaterSurfaceY,
  createSeededRng,
  groundHeightAt,
  pondShoreWarp,
  streamChannelFactor,
} from './terrain';
import { getDockPostPositions } from './wildlifeConfig';

const DOCK_POST_OBSTACLES = getDockPostPositions();

interface WaterAndStreamsProps {
  layout: GardenLayoutV2;
  growthRef: React.MutableRefObject<number>;
  step3Done: boolean;
  reducedMotion: boolean;
  castShadow?: boolean;
  isBreakMode?: boolean;
  quality?: QualityTier;
  weather?: WeatherMode;
  gardenSeed?: number;
  petalRippleQueueRef?: React.MutableRefObject<{ x: number; z: number }[]>;
  season?: GardenSeason;
}

const WATER_VERTEX = `
  attribute float aBedY;
  uniform float uWaterY;
  varying vec2 vWorldXZ;
  varying float vDepth;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldXZ = worldPos.xz;
    vDepth = uWaterY - aBedY;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

/**
 * Physically flooded lake shader:
 * - Renders ONLY where waterLevel >= basinBedElevation(x, z)
 * - Fills the winding stream channel & spring pocket FIRST at 8-22%, then climbs shelves
 * - Translucent aqua-slate shallows transitioning into deep teal-jade pools
 * - Irregular multi-directional ripples, sky/sun/moon shimmer column, soft edge feather & foam
 */
const WATER_FRAGMENT = `
  uniform float uTime;
  uniform float uSimTime;
  uniform float uWaterY;
  uniform float uFill;
  uniform float uSunStrength;
  uniform float uMoonlight;
  uniform float uRainStrength;
  uniform float uBreezeStrength;
  uniform float uWaveDetail;
  uniform vec3 uSkyReflect;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec4 uRippleOriginTime[${MAX_TOTAL_RIPPLES}];
  uniform vec4 uRippleParams[${MAX_TOTAL_RIPPLES}];
  uniform float uRippleSeed[${MAX_TOTAL_RIPPLES}];
  varying vec2 vWorldXZ;
  varying float vDepth;
  varying vec2 vUv;

  void main() {
    if (uFill <= 0.002 || vDepth <= -0.004) discard;

    // Gentle animated meniscus wave around physical shoreline intersection (preserved undisturbed look)
    float w1 = sin(vWorldXZ.x * 3.8 + vWorldXZ.y * 2.4 - uTime * 1.15) * 0.5 + 0.5;
    float w2 = sin(length(vWorldXZ - vec2(${(POND_CENTER[0] - 1.2).toFixed(2)}, ${(POND_CENTER[1] - 0.1).toFixed(2)})) * 5.2 - uTime * 0.92) * 0.5 + 0.5;
    float w3 = sin(vWorldXZ.x * 6.4 - vWorldXZ.y * 5.1 + uTime * 0.74) * 0.5 + 0.5;
    float ripple = w1 * 0.38 + w2 * 0.34 + w3 * 0.28;

    // Accumulate delicate interactive + autonomous concentric wave packets (analytic normal gradient)
    float waveH = 0.0;
    vec2 waveGrad = vec2(0.0);

    // Subtle wind-consistent traveling breeze micro-slope
    if (uBreezeStrength > 0.01 && uWaveDetail > 0.5) {
      float bPhase = vWorldXZ.x * 2.1 + vWorldXZ.y * 1.4 - uSimTime * 0.85;
      float bSlope = cos(bPhase) * 0.0075 * uBreezeStrength;
      waveGrad += vec2(bSlope * 0.82, bSlope * 0.56);
    }

    // Integrated rain micro-ripples during active rain sessions (always active on Low quality too)
    if (uRainStrength > 0.01) {
      vec2 rg = vWorldXZ * 2.35;
      vec2 cell = floor(rg);
      vec2 f = fract(rg) - 0.5;
      float hc = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
      float rp = fract(uSimTime * 0.88 + hc * 7.1);
      vec2 off = vec2(fract(hc * 17.3) - 0.5, fract(hc * 31.7) - 0.5) * 0.38;
      vec2 dv = f - off;
      float d = length(dv);
      float front = rp * 0.45;
      float ringEnv = exp(-pow((d - front) / 0.072, 2.0)) * (1.0 - rp) * smoothstep(0.0, 0.12, rp);
      float rw = cos((d - front) * 52.0) * ringEnv * uRainStrength * 0.095;
      if (d > 0.005) {
        waveGrad += (dv / d) * rw;
        waveH += sin((d - front) * 52.0) * ringEnv * uRainStrength * 0.015;
      }
      // Subtle second offset ripple cell on medium/high for fuller calm shower feel
      if (uWaveDetail > 0.5) {
        vec2 rg2 = vWorldXZ * 3.15 + vec2(4.3, -2.7);
        vec2 c2 = floor(rg2);
        vec2 f2 = fract(rg2) - 0.5;
        float h2 = fract(sin(dot(c2, vec2(269.5, 183.3))) * 43758.5453);
        float rp2 = fract(uSimTime * 1.04 + h2 * 5.9);
        vec2 off2 = vec2(fract(h2 * 13.7) - 0.5, fract(h2 * 29.3) - 0.5) * 0.36;
        vec2 dv2 = f2 - off2;
        float d2 = length(dv2);
        float front2 = rp2 * 0.42;
        float env2 = exp(-pow((d2 - front2) / 0.068, 2.0)) * (1.0 - rp2) * smoothstep(0.0, 0.12, rp2);
        float rw2 = cos((d2 - front2) * 56.0) * env2 * uRainStrength * 0.065;
        if (d2 > 0.005) {
          waveGrad += (dv2 / d2) * rw2;
          waveH += sin((d2 - front2) * 56.0) * env2 * uRainStrength * 0.011;
        }
      }
    }

    for (int i = 0; i < ${MAX_TOTAL_RIPPLES}; i++) {
      vec4 ot = uRippleOriginTime[i];
      vec4 pr = uRippleParams[i];
      float amp = pr.x;
      if (amp <= 0.0001) continue;
      float age = uSimTime - ot.z;
      float life = ot.w;
      if (age <= 0.0 || age >= life) continue;

      vec2 dv = vWorldXZ - ot.xy;
      float distSq = dot(dv, dv);
      float maxR = pr.w;
      if (distSq > maxR * maxR * 1.12) continue;

      float dist = max(0.003, sqrt(distSq));
      float ang = atan(dv.y, dv.x);
      float seed = uRippleSeed[i];
      float wobble = 1.0 + sin(ang * 3.0 + seed) * 0.032 + cos(ang * 5.0 - seed * 1.4) * 0.016;
      float rEff = dist * wobble;

      float speed = pr.y;
      float wavelength = max(0.06, pr.z);
      float lifeU = age / life;
      float attack = min(1.0, age / 0.14);
      float decay = (1.0 - lifeU) * (1.0 - lifeU);
      float frontR = age * speed;

      float sigma = wavelength * 1.18;
      float diff = rEff - frontR;
      float envArg = -(diff * diff) / max(0.004, 2.0 * sigma * sigma);
      if (envArg < -9.0) continue;

      float radialFade = max(0.0, 1.0 - dist / maxR);
      float packet = exp(envArg) * radialFade * radialFade * attack * decay;
      float k = 6.2831853 / wavelength;
      float ph = k * diff;
      float s = sin(ph);
      float c = cos(ph);

      waveH += amp * packet * s;
      float dPacket = -(diff / (sigma * sigma)) * packet;
      float radialDeriv = amp * (dPacket * s + packet * k * c);
      waveGrad += (dv / dist) * radialDeriv;
    }

    float depth = vDepth + (ripple - 0.5) * 0.012 + waveH * 0.35;
    if (depth <= 0.0) discard;

    float depthNorm = clamp(depth / 0.36, 0.0, 1.0);
    float glint = smoothstep(0.66, 0.94, ripple) * smoothstep(0.015, 0.12, depth);

    // Focused golden-hour sun / silver moon shimmer ribbon across the open lake
    float sunX = mix(${(POND_CENTER[0] + 0.55).toFixed(2)}, ${(POND_CENTER[0] - 0.25).toFixed(2)}, uMoonlight);
    float dx = (vWorldXZ.x - sunX + waveGrad.x * 0.42) * 0.62;
    float dy = (vWorldXZ.y - ${(POND_CENTER[1] - 0.08).toFixed(2)} + waveGrad.y * 0.42) * 0.95;
    float sunColumn = exp(-(dx * dx)) * exp(-(dy * dy));
    float sunShimmer = sunColumn * (0.42 + w3 * 0.58) * mix(uSunStrength, 0.96, uMoonlight) * smoothstep(0.015, 0.09, depth);

    // Perturbed water surface normal for natural light bending & Fresnel response
    float nScale = mix(1.8, 3.2, uWaveDetail);
    vec3 N = normalize(vec3(-waveGrad.x * nScale, 1.0, -waveGrad.y * nScale));
    vec3 V = normalize(cameraPosition - vec3(vWorldXZ.x, uWaterY, vWorldXZ.y));
    float fresnelTilt = 1.0 - max(0.0, dot(N, V));
    float gradEnergy = clamp(length(waveGrad) * 4.5, 0.0, 1.0);

    // Subtle soft sky-reflected tint & grazing Fresnel feel (reduced milky haze for clear jade depth)
    vec3 waterBase = mix(uShallowColor, uDeepColor, pow(depthNorm, 0.78));
    float skyBlend = 0.16 + 0.12 * (1.0 - depthNorm) + ripple * 0.06 + fresnelTilt * gradEnergy * 0.14;
    vec3 col = mix(waterBase, uSkyReflect, clamp(skyBlend, 0.0, 0.46));

    // Gentle peach-gold sun / silver moon shimmer & fine surface glints
    vec3 reflCol = mix(vec3(0.95, 0.72, 0.50), vec3(0.76, 0.86, 1.0), uMoonlight);
    col += reflCol * (sunShimmer * 0.62 + glint * 0.14);

    // Delicate ripple crest refraction / specular glint driven strictly by normal perturbation
    vec3 lightDir = normalize(vec3(mix(0.32, -0.14, uMoonlight), mix(0.28, 0.42, uMoonlight), -0.88));
    vec3 H = normalize(lightDir + V);
    float rippleSpec = pow(max(0.0, dot(N, H)), mix(34.0, 26.0, uMoonlight));
    float waveMask = clamp(length(waveGrad) * 3.1, 0.0, 1.0) * smoothstep(0.015, 0.075, depth);
    // Faint crest brightness contrast (never opaque white rings) so ripples remain readable even in cool dawn shade
    float crestLight = clamp(waveGrad.y * 0.58 - waveGrad.x * 0.36, -0.48, 0.48) * nScale * 0.068;
    vec3 crestTint = mix(uSkyReflect, reflCol, 0.40 + uMoonlight * 0.28);
    col += crestTint * (crestLight * waveMask + rippleSpec * waveMask * mix(0.42, 0.52, uMoonlight) * (0.58 + sunColumn * 0.85));
    // Subtle dark trough cue so ripples feel carved into liquid rather than painted on top
    col *= 1.0 - clamp(-crestLight * waveMask * 0.95, 0.0, 0.11);

    // Soft organic meniscus rim feather & delicate shallow ripple foam
    float shoreFade = smoothstep(0.0, 0.055, depth);
    float foam = smoothstep(0.042, 0.008, depth) * (0.35 + w1 * 0.65) * 0.28;
    col = mix(col, mix(vec3(0.78, 0.74, 0.66), vec3(0.62, 0.70, 0.80), uMoonlight), foam);

    // Smooth opacity: clearer translucent shallows revealing cobbles & koi, calm jade deep pools
    float alpha = shoreFade * mix(0.36, 0.74, pow(depthNorm, 0.76)) * smoothstep(0.002, 0.08, uFill);

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const BASIN_FLOOR_VERTEX = `
  attribute vec3 color;
  attribute float aBedY;
  varying vec3 vColor;
  varying vec2 vWorldXZ;
  varying float vBedY;
  varying float vEdge;

  void main() {
    vColor = color;
    vBedY = aBedY;
    vEdge = uv.x; // unused; computed from local radial coords
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldXZ = worldPos.xz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

/**
 * Natural dry lakebed shader:
 * - Muted earthy soil, fine silt & subtle gravel variation (linear-calibrated for ACES+sRGB)
 * - Permanent darker damp mud meandering through the lowest bed channel
 * - Dynamic capillary wet darkening band tracking the rising water surface uWaterY
 * - Irregular organic shoreline dissolving seamlessly into mossy surrounding grass
 */
const BASIN_FLOOR_FRAGMENT = `
  uniform float uWaterY;
  uniform float uWetness;
  uniform float uMoss;
  uniform float uFill;
  varying vec3 vColor;
  varying vec2 vWorldXZ;
  varying float vBedY;
  varying float vEdge;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec2 pd = (vWorldXZ - vec2(${POND_CENTER[0].toFixed(2)}, ${POND_CENTER[1].toFixed(2)})) / vec2(${POND_RX.toFixed(2)}, ${POND_RZ.toFixed(2)});
    float ang = atan(pd.y, pd.x);
    float warp = 1.0
      + sin(ang * 3.0 + 0.6) * 0.085
      + cos(ang * 5.0 - 1.1) * 0.048
      + sin(ang * 2.0 - 0.8) * 0.042;
    float nDist = length(pd) / warp;

    // Multi-frequency soil, gravel & pebble speckling
    float nCoarse = valueNoise(vWorldXZ * 1.45);
    float nMed = valueNoise(vWorldXZ * 4.2 + 7.3);
    float nFine = valueNoise(vWorldXZ * 12.5 - 3.1);
    float texVar = 0.78 + nCoarse * 0.22 + (nMed - 0.5) * 0.2 + (nFine - 0.5) * 0.14;

    // Irregular organic shoreline wobble dissolving softly into grass terrain
    float shoreNoise = (nCoarse - 0.5) * 0.14 + (nMed - 0.5) * 0.07;
    float dEdge = nDist + shoreNoise;
    float alpha = 1.0 - smoothstep(0.84, 1.09, dEdge);
    if (alpha <= 0.008) discard;

    vec3 col = vColor * texVar;

    // Subtle sandy-gravel flecks on drier raised shelves
    float gravelMask = smoothstep(-0.36, -0.14, vBedY) * smoothstep(0.62, 0.86, nFine);
    col = mix(col, col * vec3(1.22, 1.18, 1.10), gravelMask * 0.35);

    // Permanent darker damp mud/silt inside the lowest meandering channel even at 0%
    float deepDamp = smoothstep(-0.28, -0.58, vBedY);
    col *= mix(1.0, 0.58, deepDamp * 0.78);

    // Subtle damp mossy grass rim blending seamlessly into surrounding lawn
    vec3 dryMossRim = vec3(0.088, 0.098, 0.056);
    vec3 lushMossRim = vec3(0.068, 0.092, 0.050);
    vec3 mossRim = mix(dryMossRim, lushMossRim, uMoss) * (0.88 + nMed * 0.24);
    float rimMix = smoothstep(0.70, 0.98, dEdge);
    col = mix(col, mossRim, rimMix * 0.74);

    // Dynamic capillary wet darkening as water emerges & climbs the banks
    float submergedOrBand = 1.0 - smoothstep(uWaterY - 0.02, uWaterY + 0.17, vBedY);
    float wetAmt = submergedOrBand * max(uWetness, smoothstep(0.01, 0.12, uFill));
    col *= mix(1.0, 0.56, wetAmt * 0.82);

    // Slight cool satin sheen hint on freshly damp mud inside the deepest channel
    float sheenHint = smoothstep(-0.38, -0.66, vBedY) * (0.04 + wetAmt * 0.06);
    col += vec3(0.06, 0.075, 0.085) * sheenHint;

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const KOI_COLORS = [
  { body: '#E86E42', spot: '#FAF6F0' },
  { body: '#FAF6F0', spot: '#DC533B' },
  { body: '#EBB44A', spot: '#FBF3DC' },
  { body: '#E05D42', spot: '#332C2A' },
  { body: '#F4F0EA', spot: '#E38446' },
];

const KOI_COUNT = 6;
const KOI_SCALES = [1.06, 0.94, 1.12, 0.88, 1.02, 0.92];

/** Tapered stylized koi body (rounded broad shoulders tapering smoothly to narrow peduncle) */
function createKoiBodyGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.046, 10, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const zNorm = z / 0.046; // -1 tail .. +1 nose
    const lengthZ = z * 2.55;
    // Broad shoulder near zNorm = +0.28, narrow tapered tail toward zNorm = -1
    const widthTaper =
      zNorm >= 0
        ? 1.0 + Math.sin(zNorm * Math.PI * 0.7) * 0.14 - Math.pow(zNorm, 2.2) * 0.28
        : THREE.MathUtils.lerp(1.0, 0.28, Math.pow(-zNorm, 1.25));
    const heightTaper = zNorm >= 0 ? 0.72 : THREE.MathUtils.lerp(0.72, 0.34, -zNorm);
    pos.setXYZ(i, x * widthTaper, y * heightTaper, lengthZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Graceful forked crescent koi tail fin pivoting cleanly at peduncle (z = 0 -> -0.115) */
function createKoiTailGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0, 0.012, 0,
    0, -0.012, 0,
    0, 0.062, -0.108,
    0, 0.0, -0.068,
    0, -0.056, -0.102,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex([0, 3, 2, 0, 1, 3, 1, 4, 3]);
  geo.computeVertexNormals();
  return geo;
}

/** Swept translucent pectoral fin blade */
function createKoiFinGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0, 0, 0.018,
    0, 0, -0.016,
    0.068, -0.004, -0.022,
    0.054, -0.006, -0.048,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex([0, 2, 1, 1, 2, 3]);
  geo.computeVertexNormals();
  return geo;
}

interface KoiMeshRefs {
  group: THREE.Group | null;
  tail: THREE.Mesh | null;
  matBody: THREE.MeshStandardMaterial | null;
  matSpot: THREE.MeshStandardMaterial | null;
  matTail: THREE.MeshStandardMaterial | null;
}

/**
 * Wide centerpiece Lake View basin:
 * - Sculpted asymmetrical clay/gravel depression with pale meandering stream channel
 * - Clustered river cobbles & dry marginal reeds framing the basin at 0%
 * - Physical rising water sheet where waterLevel >= basinBedElevation(x, z)
 * - Interactive concentric water ripples (user clicks/taps + rain/breeze/petals/fish surfacing)
 * - Natural seeded koi behavior with personality, curiosity, caution & bridge passage
 * - Reactive floating lily pads, lotus blooms & Focus Path Step 3 golden lotus ring
 */
export function WaterAndStreams({
  layout,
  growthRef,
  step3Done,
  reducedMotion,
  castShadow = false,
  isBreakMode = false,
  quality = 'high',
  weather = 'clear',
  gardenSeed = 101,
  petalRippleQueueRef,
  season = 'spring',
}: WaterAndStreamsProps) {
  const lotusItemRefs = useRef<(THREE.Group | null)[]>([]);
  const bloomRefs = useRef<(THREE.Group | null)[]>([]);
  const rewardLotusRef = useRef<THREE.Group>(null);
  const waterMeshRef = useRef<THREE.Mesh>(null);
  const pondMatRef = useRef<THREE.ShaderMaterial>(null);
  const basinMatRef = useRef<THREE.ShaderMaterial>(null);
  const pebblesRef = useRef<THREE.InstancedMesh>(null);
  const reedsRef = useRef<THREE.InstancedMesh>(null);
  const reedMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const koiRefs = useRef<KoiMeshRefs[]>(
    Array.from({ length: KOI_COUNT }, () => ({
      group: null,
      tail: null,
      matBody: null,
      matSpot: null,
      matTail: null,
    })),
  );

  // Reusable zero-allocation simulation state
  const simTimeRef = useRef(0);
  const ripplePoolRef = useRef(createRipplePool(gardenSeed + 777));
  const surfacingSchedRef = useRef(createSurfacingScheduler(gardenSeed + 313, 22));
  const nextBreezeAtRef = useRef(16);
  const pointerDownRef = useRef<{ x: number; y: number; id: number; time: number } | null>(null);
  const lastClickAcceptedRef = useRef<boolean | null>(null);
  const koiProfilesRef = useRef<KoiProfile[]>([]);
  const koiAgentsRef = useRef<KoiAgent[]>([]);
  const lilyMotionScratch = useRef({ dy: 0, tiltX: 0, tiltZ: 0, driftX: 0, driftZ: 0 });

  const koiSeedData = useMemo(() => {
    const profiles = Array.from({ length: KOI_COUNT }, (_, i) => createKoiProfile(i, gardenSeed + 503));
    const agents = profiles.map((p) => createKoiAgent(p, gardenSeed + 911, 0.72));
    return { profiles, agents };
  }, [gardenSeed]);

  const koiAssets = useMemo(() => {
    const body = createKoiBodyGeometry();
    const spot = new THREE.SphereGeometry(0.036, 7, 6);
    const tail = createKoiTailGeometry();
    const fin = createKoiFinGeometry();
    return { body, spot, tail, fin };
  }, []);

  const koiMats = useMemo(() => {
    return Array.from({ length: KOI_COUNT }, (_, idx) => {
      const palette = KOI_COLORS[idx % KOI_COLORS.length];
      return {
        body: new THREE.MeshStandardMaterial({
          color: palette.body,
          roughness: 0.36,
          transparent: true,
          opacity: 0,
        }),
        spot: new THREE.MeshStandardMaterial({
          color: palette.spot,
          roughness: 0.42,
          transparent: true,
          opacity: 0,
        }),
        tail: new THREE.MeshStandardMaterial({
          color: palette.body,
          roughness: 0.42,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
        }),
      };
    });
  }, []);

  useEffect(() => {
    return () => {
      koiAssets.body.dispose();
      koiAssets.spot.dispose();
      koiAssets.tail.dispose();
      koiAssets.fin.dispose();
    };
  }, [koiAssets]);

  useEffect(() => {
    return () => {
      koiMats.forEach((km) => {
        km.body.dispose();
        km.spot.dispose();
        km.tail.dispose();
      });
    };
  }, [koiMats]);

  useEffect(() => {
    koiProfilesRef.current = koiSeedData.profiles;
    koiAgentsRef.current = koiSeedData.agents;
  }, [koiSeedData]);

  const geos = useMemo(() => {
    const segX = 64;
    const segZ = 40;
    const w = POND_RX * 2.42;
    const d = POND_RZ * 2.42;

    // 1. Sculpted clay/gravel basin overlay conforming exactly to terrain heightfield
    const basinGeo = new THREE.PlaneGeometry(w, d, segX, segZ);
    basinGeo.rotateX(-Math.PI / 2);
    const bPos = basinGeo.attributes.position;
    const bColors = new Float32Array(bPos.count * 3);
    const bBedY = new Float32Array(bPos.count);
    const cClay = new THREE.Color('#564B3C');
    const cGravel = new THREE.Color('#6A5F4D');
    const cChannel = new THREE.Color('#393229');
    const cBank = new THREE.Color('#474D3A');
    const cTmp = new THREE.Color();

    for (let i = 0; i < bPos.count; i++) {
      const wx = POND_CENTER[0] + bPos.getX(i);
      const wz = POND_CENTER[1] + bPos.getZ(i);
      const bedY = basinBedElevation(wx, wz);
      bPos.setY(i, bedY + 0.018);
      bBedY[i] = bedY;

      const ch = streamChannelFactor(wx, wz);
      const nDist = basinNormalizedDist(wx, wz);
      const mottle = Math.sin(wx * 2.1 + wz * 1.7) * 0.5 + 0.5;

      cTmp.copy(cClay).lerp(cGravel, mottle * 0.52);
      const channelMix = Math.min(1, ch * 0.82 + Math.max(0, (-bedY - 0.36) * 1.55));
      cTmp.lerp(cChannel, channelMix * 0.78);
      const bankMix = THREE.MathUtils.smoothstep(nDist, 0.78, 1.12);
      cTmp.lerp(cBank, bankMix * 0.74);

      bColors[i * 3] = cTmp.r;
      bColors[i * 3 + 1] = cTmp.g;
      bColors[i * 3 + 2] = cTmp.b;
    }

    basinGeo.setAttribute('color', new THREE.BufferAttribute(bColors, 3));
    basinGeo.setAttribute('aBedY', new THREE.BufferAttribute(bBedY, 1));
    basinGeo.computeVertexNormals();

    // 2. Flat water surface mesh carrying aBedY per vertex for true physical intersection
    const waterGeo = new THREE.PlaneGeometry(w, d, segX, segZ);
    waterGeo.rotateX(-Math.PI / 2);
    const wPos = waterGeo.attributes.position;
    const wBedY = new Float32Array(wPos.count);
    for (let i = 0; i < wPos.count; i++) {
      const wx = POND_CENTER[0] + wPos.getX(i);
      const wz = POND_CENTER[1] + wPos.getZ(i);
      wBedY[i] = basinBedElevation(wx, wz);
    }
    waterGeo.setAttribute('aBedY', new THREE.BufferAttribute(wBedY, 1));

    // 3. Clustered river cobble geometry for the dry bed & shoreline
    const pebbleGeo = new THREE.DodecahedronGeometry(0.11, 1);
    pebbleGeo.scale(1.18, 0.44, 0.92);

    // 4. Tapered marginal reed blade geometry
    const reedGeo = new THREE.PlaneGeometry(0.036, 0.58, 1, 4);
    const rp = reedGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const t = (rp.getY(i) + 0.29) / 0.58;
      rp.setX(i, rp.getX(i) * (1 - t * 0.85));
      rp.setZ(i, Math.pow(t, 1.8) * 0.08);
      rp.setY(i, t * 0.58);
    }
    reedGeo.computeVertexNormals();

    return {
      basinGeo,
      waterGeo,
      pebbleGeo,
      reedGeo,
      lilyPad: createLilyPadGeometry(),
      lotusPetal: createPetalGeometry(0.14, 0.085, 0.045),
    };
  }, []);

  // 64 subtle river cobbles & exposed channel pebbles seated on the sculpted bed
  const pebbles = useMemo(() => {
    const rng = createSeededRng(4913);
    const items: {
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      rotY: number;
      tone: number;
    }[] = [];

    for (let attempt = 0; attempt < 260 && items.length < 64; attempt++) {
      const ang = rng() * Math.PI * 2;
      const warp = pondShoreWarp(ang);
      // Mix shoreline bank stones & lower channel pebbles
      const rad = attempt < 28 ? 0.62 + rng() * 0.32 : 0.14 + Math.pow(rng(), 0.78) * 0.78;
      const x = POND_CENTER[0] + Math.cos(ang) * POND_RX * rad * warp;
      const z = POND_CENTER[1] + Math.sin(ang) * POND_RZ * rad * warp;
      const nDist = basinNormalizedDist(x, z);
      if (nDist > 0.99) continue;

      const bedY = basinBedElevation(x, z);
      const scale = 0.55 + Math.pow(rng(), 1.35) * 1.15;
      items.push({
        x,
        y: bedY + 0.018 + 0.018 * scale,
        z,
        sx: scale * (0.85 + rng() * 0.45),
        sy: scale * (0.62 + rng() * 0.35),
        sz: scale * (0.82 + rng() * 0.42),
        rotY: rng() * Math.PI * 2,
        tone: 0.74 + rng() * 0.46,
      });
    }
    return items;
  }, []);

  // Dry marginal reed clumps anchored along outer shoreline pockets (kept clear of southern view & bridge!)
  const reeds = useMemo(() => {
    const rng = createSeededRng(7321);
    const clumps: [number, number][] = [
      [POND_CENTER[0] - 3.65, POND_CENTER[1] - 0.45],
      [POND_CENTER[0] - 3.15, POND_CENTER[1] - 0.95],
      [POND_CENTER[0] - 2.35, POND_CENTER[1] - 1.25],
      [POND_CENTER[0] + 2.85, POND_CENTER[1] - 1.12],
      [POND_CENTER[0] + 3.72, POND_CENTER[1] - 0.58],
      [POND_CENTER[0] + 3.88, POND_CENTER[1] + 0.32],
    ];
    const blades: { x: number; y: number; z: number; h: number; rotY: number; lean: number; phase: number }[] = [];
    for (const [cx, cz] of clumps) {
      const count = 9;
      for (let i = 0; i < count; i++) {
        const a = rng() * Math.PI * 2;
        const r = rng() * 0.28;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        blades.push({
          x,
          y: groundHeightAt(x, z) - 0.025,
          z,
          h: 0.72 + rng() * 0.56,
          rotY: rng() * Math.PI * 2,
          lean: (rng() - 0.5) * 0.26,
          phase: rng() * Math.PI * 2,
        });
      }
    }
    return blades;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const dryReedCol = useMemo(() => new THREE.Color('#9E9374'), []);
  const lushReedCol = useMemo(() => new THREE.Color('#5A7A49'), []);
  const tmpReedCol = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const pal = getSeasonPalette(season);
    dryReedCol.set(pal.reedColors[0]);
    lushReedCol.set(pal.reedColors[1]);
  }, [season, dryReedCol, lushReedCol]);

  useEffect(() => {
    const inst = pebblesRef.current;
    if (!inst) return;
    const c = new THREE.Color();
    pebbles.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      c.setRGB(0.42 * p.tone, 0.39 * p.tone, 0.34 * p.tone, THREE.SRGBColorSpace);
      inst.setColorAt(i, c);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }, [dummy, pebbles]);

  const lilyAndRewardAssets = useMemo(
    () => ({
      padMatEven: new THREE.MeshStandardMaterial({ color: '#5D8A5E', roughness: 0.62, side: THREE.DoubleSide }),
      padMatOdd: new THREE.MeshStandardMaterial({ color: '#719E6A', roughness: 0.62, side: THREE.DoubleSide }),
      lotusPetalMat: new THREE.MeshStandardMaterial({ color: '#FAD6E0', roughness: 0.44, side: THREE.DoubleSide }),
      lotusCenterGeo: new THREE.SphereGeometry(0.032, 8, 6),
      lotusCenterMat: new THREE.MeshStandardMaterial({ color: '#F2DA7C', roughness: 0.52 }),
      rewardRingGeo: new THREE.RingGeometry(0.88, 0.96, 56),
      rewardRingMat: new THREE.MeshBasicMaterial({ color: '#FFE48A', transparent: true, opacity: 0.72, depthWrite: false }),
      rewardPetalMat: new THREE.MeshStandardMaterial({
        color: '#FFF0BC',
        emissive: '#FFC74D',
        emissiveIntensity: 0.82,
        roughness: 0.32,
        side: THREE.DoubleSide,
      }),
      rewardCenterGeo: new THREE.SphereGeometry(0.046, 8, 6),
      rewardCenterMat: new THREE.MeshStandardMaterial({ color: '#FFF6D1', emissive: '#FFD25A', emissiveIntensity: 1.1 }),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  useEffect(() => {
    return () => {
      lilyAndRewardAssets.padMatEven.dispose();
      lilyAndRewardAssets.padMatOdd.dispose();
      lilyAndRewardAssets.lotusPetalMat.dispose();
      lilyAndRewardAssets.lotusCenterGeo.dispose();
      lilyAndRewardAssets.lotusCenterMat.dispose();
      lilyAndRewardAssets.rewardRingGeo.dispose();
      lilyAndRewardAssets.rewardRingMat.dispose();
      lilyAndRewardAssets.rewardPetalMat.dispose();
      lilyAndRewardAssets.rewardCenterGeo.dispose();
      lilyAndRewardAssets.rewardCenterMat.dispose();
    };
  }, [lilyAndRewardAssets]);

  const pondUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSimTime: { value: 0 },
      uWaterY: { value: computeWaterSurfaceY(0) },
      uFill: { value: 0 },
      uSunStrength: { value: LIGHTING_CONFIG.pond.sunGlintStrengthMorning as number },
      uMoonlight: { value: 0 },
      uRainStrength: { value: 0 },
      uBreezeStrength: { value: 0.45 },
      uWaveDetail: { value: 1.0 },
      uSkyReflect: { value: new THREE.Color(LIGHTING_CONFIG.sky.midMorning) },
      uShallowColor: { value: new THREE.Color('#528794') },
      uDeepColor: { value: new THREE.Color('#1B4858') },
      uRippleOriginTime: {
        value: Array.from({ length: MAX_TOTAL_RIPPLES }, () => new THREE.Vector4(0, -100, -999, 1)),
      },
      uRippleParams: {
        value: Array.from({ length: MAX_TOTAL_RIPPLES }, () => new THREE.Vector4(0, 0.3, 0.22, 0.8)),
      },
      uRippleSeed: { value: new Float32Array(MAX_TOTAL_RIPPLES) },
    }),
    [],
  );

  const basinUniforms = useMemo(
    () => ({
      uWaterY: { value: computeWaterSurfaceY(0) },
      uWetness: { value: 0 },
      uMoss: { value: 0 },
      uFill: { value: 0 },
    }),
    [],
  );

  // Read-only debug hook active strictly under preview harness (zero visible UI)
  useEffect(() => {
    if (!DEV_PREVIEW_CONFIG) return;
    const w = window as unknown as {
      __BLOOMTIME_LAKE_DEBUG__?: () => {
        activeUserRipples: number;
        activeAutoRipples: number;
        lastClickAccepted: boolean | null;
        koiStates: string[];
        koiPositions: Array<{ x: number; y: number; z: number }>;
        fill: number;
        quality: QualityTier;
      };
    };
    w.__BLOOMTIME_LAKE_DEBUG__ = () => ({
      activeUserRipples: countActiveRipples(ripplePoolRef.current, 'user'),
      activeAutoRipples:
        countActiveRipples(ripplePoolRef.current, 'petal') +
        countActiveRipples(ripplePoolRef.current, 'fish') +
        countActiveRipples(ripplePoolRef.current, 'breeze'),
      lastClickAccepted: lastClickAcceptedRef.current,
      koiStates: koiAgentsRef.current.map((a) => a.state),
      koiPositions: koiAgentsRef.current.map((a) => ({
        x: Math.round(a.x * 100) / 100,
        y: Math.round(a.y * 100) / 100,
        z: Math.round(a.z * 100) / 100,
      })),
      fill: Number(((pondMatRef.current?.uniforms.uFill.value as number | undefined) ?? 0).toFixed(3)),
      quality,
    });
    return () => {
      delete w.__BLOOMTIME_LAKE_DEBUG__;
    };
  }, [pondUniforms, quality]);

  const hasStep3Reward = step3Done;

  const handleWaterPointerDown = (e: {
    pointerId: number;
    clientX: number;
    clientY: number;
    buttons?: number;
    stopPropagation: () => void;
  }) => {
    if (e.buttons !== undefined && e.buttons > 1) return;
    pointerDownRef.current = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      time: performance.now(),
    };
  };

  const handleWaterPointerUp = (e: {
    pointerId: number;
    clientX: number;
    clientY: number;
    point: THREE.Vector3;
    pointer: THREE.Vector2;
    stopPropagation: () => void;
  }) => {
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!start || start.id !== e.pointerId) return;

    // Ignore drags, swipes, or very long holds
    const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (moved > 8 || performance.now() - start.time > 650) return;

    const p = isBreakMode ? 1 : growthRef.current;
    const g = computeGardenGrowth(p);
    const fillVal = isBreakMode ? 1 : g.pondFill;

    if (!isClickableWaterPoint(e.point.x, e.point.z, fillVal)) {
      lastClickAcceptedRef.current = false;
      return;
    }

    const store = useBloomStore.getState();
    const profile = getLakeSessionProfile(store.mode, store.status, isBreakMode, reducedMotion);
    const limits = getQualityLakeLimits(quality);

    const nearKoi = koiAgentsRef.current.some(
      (agent) => Math.hypot(agent.x - e.point.x, agent.z - e.point.z) < 1.35,
    );
    // Count deliberate lake clicks independently of ripple pool caps, koi reaction limits & sound cooldowns
    emitGardenInteraction(nearKoi ? 'koi' : 'water');

    const res = trySpawnUserRipple(
      ripplePoolRef.current,
      e.point.x,
      e.point.z,
      simTimeRef.current,
      quality,
      profile.rippleAmplitudeScale,
    );

    lastClickAcceptedRef.current = res.spawned;
    if (!res.spawned) return;

    e.stopPropagation();

    notifyKoiDisturbance(
      koiAgentsRef.current,
      koiProfilesRef.current,
      e.point.x,
      e.point.z,
      simTimeRef.current,
      res.rapidCount,
      profile.koiCuriosityScale,
      limits.allowKoiCuriosity,
    );

    // Subtle localized water-drop audio (respects mute, preview mode, cooldown & single voice)
    bloomAudio.playWaterDrop(screenXToPan(e.pointer.x), profile.soundGainScale);
  };

  useFrame(({ clock }, rawDelta) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const dt = Math.min(rawDelta, 0.05);
    simTimeRef.current += dt;
    const simTime = simTimeRef.current;

    const p = isBreakMode ? 1 : growthRef.current;
    const m = computeSeasonalMood(p, season);
    const t = clock.getElapsedTime() * (reducedMotion ? 0.32 : 1) * m.rippleSpeed;
    const g = computeGardenGrowth(p);
    const fillVal = isBreakMode ? 1 : g.pondFill;
    const waterY = computeWaterSurfaceY(fillVal);

    const store = useBloomStore.getState();
    const sessionProfile = getLakeSessionProfile(store.mode, store.status, isBreakMode, reducedMotion);
    const limits = getQualityLakeLimits(quality);
    const pool = ripplePoolRef.current;

    // Expire finished ripples in-place (zero allocation)
    pruneRipplePool(pool, simTime);

    // Drain limited falling sakura petal water-touch queue (silent autonomous ripples)
    if (petalRippleQueueRef && petalRippleQueueRef.current.length > 0) {
      const q = petalRippleQueueRef.current;
      for (let i = 0; i < q.length; i++) {
        const pt = q[i];
        if (isClickableWaterPoint(pt.x, pt.z, fillVal)) {
          trySpawnAutoRipple(
            pool,
            'petal',
            pt.x,
            pt.z,
            simTime,
            quality,
            sessionProfile.rippleAmplitudeScale * sessionProfile.autoActivityScale,
          );
        }
      }
      q.length = 0;
    }

    // Occasional gentle breeze wavelet on open water
    if (fillVal > 0.25 && quality !== 'low' && simTime >= nextBreezeAtRef.current) {
      const rngVal = (Math.sin(simTime * 12.9898) * 43758.5453) % 1;
      const frac = Math.abs(rngVal);
      const bx = POND_CENTER[0] + (frac - 0.5) * 4.4;
      const bz = POND_CENTER[1] + (Math.cos(simTime * 1.7) * 0.65);
      if (isClickableWaterPoint(bx, bz, fillVal)) {
        trySpawnAutoRipple(
          pool,
          'breeze',
          bx,
          bz,
          simTime,
          quality,
          sessionProfile.rippleAmplitudeScale * 0.78,
        );
      }
      nextBreezeAtRef.current = simTime + (16 + frac * 18) / Math.max(0.6, sessionProfile.autoActivityScale);
    }

    // Natural koi steering & occasional single fish surfacing ripple (25–70s randomized)
    const agents = koiAgentsRef.current;
    const profiles = koiProfilesRef.current;
    const surfaceEmitIdx = stepSurfacingScheduler(
      surfacingSchedRef.current,
      agents,
      simTime,
      fillVal,
      sessionProfile.autoActivityScale,
      limits.allowFishSurfacing,
    );
    if (surfaceEmitIdx >= 0 && agents[surfaceEmitIdx]) {
      const fa = agents[surfaceEmitIdx];
      trySpawnAutoRipple(
        pool,
        'fish',
        fa.x,
        fa.z,
        simTime,
        quality,
        sessionProfile.rippleAmplitudeScale,
      );
    }

    for (let i = 0; i < agents.length; i++) {
      const agent = agents[i];
      const profile = profiles[i];
      const refs = koiRefs.current[i];
      const grp = refs?.group;
      if (!grp) continue;

      const emerge = isBreakMode ? 1 : staggeredGrowth(p, 50 + i * 13, 0.35, 0.80, 0.5);
      const alpha = emerge * Math.min(1, fillVal * 1.4);
      if (alpha <= 0.005 || fillVal <= 0.14) {
        grp.visible = false;
        continue;
      }
      grp.visible = true;

      stepKoiAgent(
        agent,
        profile,
        agents,
        {
          nowSec: simTime,
          fill: fillVal,
          curiosityScale: sessionProfile.koiCuriosityScale,
          reducedMotion,
          allowCuriosity: limits.allowKoiCuriosity,
        },
        dt,
      );

      // Gentle radial avoidance around wooden dock support posts
      for (let pk = 0; pk < DOCK_POST_OBSTACLES.length; pk++) {
        const [px, pz] = DOCK_POST_OBSTACLES[pk];
        const dx = agent.x - px;
        const dz = agent.z - pz;
        const dSq = dx * dx + dz * dz;
        const minR = 0.28;
        if (dSq > 0.0001 && dSq < minR * minR) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const nz = dz / d;
          agent.x = px + nx * minR;
          agent.z = pz + nz * minR;
          const dot = agent.vx * nx + agent.vz * nz;
          if (dot < 0) {
            agent.vx -= 1.35 * dot * nx;
            agent.vz -= 1.35 * dot * nz;
          }
        }
      }

      const bodySway = Math.sin(agent.tailPhase) * 0.065;
      grp.position.set(agent.x, agent.y, agent.z);
      grp.rotation.set(agent.pitch, Math.atan2(agent.vx, agent.vz) + bodySway, 0);
      grp.scale.setScalar((0.54 + emerge * 0.46) * (KOI_SCALES[i % KOI_SCALES.length] ?? 1));

      if (refs.matBody) refs.matBody.opacity = alpha;
      if (refs.matSpot) refs.matSpot.opacity = alpha;
      if (refs.matTail) refs.matTail.opacity = alpha * 0.78;
      if (refs.tail) {
        refs.tail.rotation.y = Math.sin(agent.tailPhase - 0.55) * 0.44;
      }
    }

    // Upload fixed-size reusable ripple uniform arrays (zero allocations per frame)
    if (pondMatRef.current) {
      const otArr = pondMatRef.current.uniforms.uRippleOriginTime.value as THREE.Vector4[];
      const prArr = pondMatRef.current.uniforms.uRippleParams.value as THREE.Vector4[];
      const sdArr = pondMatRef.current.uniforms.uRippleSeed.value as Float32Array;
      for (let i = 0; i < MAX_TOTAL_RIPPLES; i++) {
        const slot = pool.slots[i];
        if (slot.active) {
          otArr[i].set(slot.x, slot.z, slot.startTime, slot.lifetime);
          prArr[i].set(slot.amplitude, slot.speed, slot.wavelength, slot.maxRadius);
          sdArr[i] = slot.seed;
        } else {
          otArr[i].set(0, -100, -999, 1);
          prArr[i].set(0, 0.3, 0.22, 0.8);
          sdArr[i] = 0;
        }
      }
    }

    if (basinMatRef.current) {
      basinMatRef.current.uniforms.uWaterY.value = waterY;
      basinMatRef.current.uniforms.uWetness.value = isBreakMode ? 1 : g.shoreWetness;
      basinMatRef.current.uniforms.uMoss.value = isBreakMode ? 1 : g.terrainLushness;
      basinMatRef.current.uniforms.uFill.value = fillVal;
    }

    if (waterMeshRef.current) {
      waterMeshRef.current.position.y = waterY;
    }
    if (pondMatRef.current) {
      const effectiveWeather = getSeasonEffectiveWeather(season, weather);
      const rainStr =
        effectiveWeather === 'rain' ? (isBreakMode ? BREAK_RAIN_PRESENCE : computeRainPresence(p)) : 0;
      pondMatRef.current.uniforms.uTime.value = t;
      pondMatRef.current.uniforms.uSimTime.value = simTime;
      pondMatRef.current.uniforms.uWaterY.value = waterY;
      pondMatRef.current.uniforms.uFill.value = fillVal;
      pondMatRef.current.uniforms.uMoonlight.value = isBreakMode ? 1 : 0;
      pondMatRef.current.uniforms.uRainStrength.value = reducedMotion ? rainStr * 0.45 : rainStr;
      pondMatRef.current.uniforms.uBreezeStrength.value = reducedMotion ? 0.22 : 0.48;
      pondMatRef.current.uniforms.uWaveDetail.value = limits.shaderWaveDetail;
      pondMatRef.current.uniforms.uSkyReflect.value.set(m.skyMid);
      pondMatRef.current.uniforms.uShallowColor.value.set(m.waterShallow);
      pondMatRef.current.uniforms.uDeepColor.value.set(m.waterDeep);
      pondMatRef.current.uniforms.uSunStrength.value = m.sunGlintStrength;
    }

    // Marginal reeds present dry at 0%, greening and swaying smoothly as water arrives
    const reedInst = reedsRef.current;
    if (reedInst) {
      const swayAmp = reducedMotion ? 0.02 : 0.06 + fillVal * 0.04;
      const lush = isBreakMode ? 1 : growth(p, 0.08, 0.62);
      if (reedMatRef.current) {
        tmpReedCol.copy(dryReedCol).lerp(lushReedCol, lush);
        reedMatRef.current.color.copy(tmpReedCol);
      }
      reeds.forEach((b, i) => {
        const heightScale = b.h * (0.76 + lush * 0.34);
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(b.lean + Math.sin(t * 1.4 + b.phase) * swayAmp, b.rotY, 0);
        dummy.scale.set(1, heightScale, 1);
        dummy.updateMatrix();
        reedInst.setMatrixAt(i, dummy.matrix);
      });
      reedInst.instanceMatrix.needsUpdate = true;
    }

    // Individual staggered lily pads (32–65%) and lotus blooms (45–80%) reacting gently to ripples
    const lm = lilyMotionScratch.current;
    layout.lilyPads.forEach((pad, i) => {
      const grp = lotusItemRefs.current[i];
      if (!grp) return;
      const padGrow = isBreakMode ? 1 : staggeredGrowth(p, 200 + i * 19, 0.32, 0.65, 0.55);
      const localBedY = basinBedElevation(pad.x, pad.z);
      const padY = Math.max(localBedY + 0.025, waterY + 0.018);
      grp.visible = padGrow > 0.005;
      if (grp.visible) {
        sampleLilyPadMotion(
          pool,
          pad.x,
          pad.z,
          simTime,
          sessionProfile.lilyReactionScale,
          limits.allowLilyTilt,
          lm,
        );
        grp.position.set(pad.x + lm.driftX, padY + lm.dy, pad.z + lm.driftZ);
        grp.rotation.set(lm.tiltX, pad.rotY, lm.tiltZ);
        const s = pad.scale * (0.08 + padGrow * 0.92);
        grp.scale.set(s, 0.25 + padGrow * 0.75, s);
      }
      const bloom = bloomRefs.current[i];
      if (bloom) {
        const bloomGrow = isBreakMode ? 1 : staggeredGrowth(p, 300 + i * 23, 0.45, 0.80, 0.55);
        bloom.visible = bloomGrow > 0.005;
        if (bloom.visible) {
          bloom.scale.setScalar(0.1 + bloomGrow * 0.9);
        }
      }
    });

    // Focus Path Step 3 visual reward: smooth fade-in lotus ring on water surface
    if (rewardLotusRef.current) {
      const ringGrow = hasStep3Reward ? (isBreakMode ? 1 : growth(p, 0.28, 0.55)) : 0;
      rewardLotusRef.current.visible = ringGrow > 0.005;
      if (rewardLotusRef.current.visible) {
        rewardLotusRef.current.position.y = Math.max(POND_MAX_SURFACE_Y - 0.14, waterY + 0.026);
        const glow = (0.96 + Math.sin(t * 2.2) * 0.04) * (0.25 + ringGrow * 0.75);
        rewardLotusRef.current.scale.setScalar(glow);
      }
    }
  });

  return (
    <group name="japanese-standalone-pond">
      {/* Sculpted clay/gravel basin floor with meandering pale channel & wet darkening */}
      <mesh
        geometry={geos.basinGeo}
        position={[POND_CENTER[0], 0, POND_CENTER[1]]}
        receiveShadow={castShadow}
        renderOrder={0}
      >
        <shaderMaterial
          ref={basinMatRef}
          uniforms={basinUniforms}
          vertexShader={BASIN_FLOOR_VERTEX}
          fragmentShader={BASIN_FLOOR_FRAGMENT}
          transparent
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>

      {/* River cobble pebbles resting physically on the sculpted bed */}
      <instancedMesh
        ref={pebblesRef}
        args={[geos.pebbleGeo, undefined, pebbles.length]}
        castShadow={castShadow}
        receiveShadow={castShadow}
      >
        <meshStandardMaterial roughness={0.86} metalness={0.04} />
      </instancedMesh>

      {/* Dry marginal reeds framing the basin banks continuously from dawn */}
      <instancedMesh
        ref={reedsRef}
        args={[geos.reedGeo, undefined, reeds.length]}
        castShadow={false}
        receiveShadow={castShadow}
      >
        <meshStandardMaterial
          ref={reedMatRef}
          color="#9E9374"
          roughness={0.88}
          side={THREE.DoubleSide}
        />
      </instancedMesh>

      {/* Physically rising water surface flooding strictly where waterLevel >= bedHeight(x, z) */}
      <mesh
        ref={waterMeshRef}
        geometry={geos.waterGeo}
        position={[POND_CENTER[0], computeWaterSurfaceY(0), POND_CENTER[1]]}
        renderOrder={2}
        onPointerDown={handleWaterPointerDown}
        onPointerUp={handleWaterPointerUp}
      >
        <shaderMaterial
          ref={pondMatRef}
          uniforms={pondUniforms}
          vertexShader={WATER_VERTEX}
          fragmentShader={WATER_FRAGMENT}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Staggered lily pads & lotus blooms */}
      <group name="lily-pads-and-lotus">
        {layout.lilyPads.map((pad, i) => (
          <group
            key={`lp-${i}`}
            ref={(el) => {
              lotusItemRefs.current[i] = el;
            }}
            position={[pad.x, POND_MAX_SURFACE_Y, pad.z]}
            rotation={[0, pad.rotY, 0]}
            visible={false}
          >
            <mesh
              geometry={geos.lilyPad}
              material={i % 2 === 0 ? lilyAndRewardAssets.padMatEven : lilyAndRewardAssets.padMatOdd}
            />
            {pad.hasBloom && (
              <group
                ref={(el) => {
                  bloomRefs.current[i] = el;
                }}
                position={[0, 0.025, 0]}
                scale={[1 / pad.scale, 1 / pad.scale, 1 / pad.scale]}
                visible={false}
              >
                {[0, 1, 2, 3, 4, 5].map((pIdx) => (
                  <mesh
                    key={pIdx}
                    geometry={geos.lotusPetal}
                    material={lilyAndRewardAssets.lotusPetalMat}
                    rotation={[0.95, (pIdx / 6) * Math.PI * 2, 0]}
                  />
                ))}
                <mesh
                  position={[0, 0.025, 0]}
                  geometry={lilyAndRewardAssets.lotusCenterGeo}
                  material={lilyAndRewardAssets.lotusCenterMat}
                />
              </group>
            )}
          </group>
        ))}
      </group>

      {/* Focus Path Step 3 visual reward: soft golden lotus ring */}
      <group
        ref={rewardLotusRef}
        position={[POND_CENTER[0], POND_MAX_SURFACE_Y + 0.026, POND_CENTER[1]]}
        visible={false}
      >
        <mesh
          geometry={lilyAndRewardAssets.rewardRingGeo}
          material={lilyAndRewardAssets.rewardRingMat}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[POND_RX * 0.78, POND_RZ * 0.78, 1]}
        />
        {[0, 1, 2, 3, 4, 5].map((idx) => {
          const a = (idx / 6) * Math.PI * 2 + 0.35;
          const rx = Math.cos(a) * (POND_RX * 0.68);
          const rz = Math.sin(a) * (POND_RZ * 0.66);
          return (
            <group key={`rl-${idx}`} position={[rx, 0.015, rz]}>
              {[0, 1, 2, 3, 4, 5].map((p) => (
                <mesh
                  key={p}
                  geometry={geos.lotusPetal}
                  material={lilyAndRewardAssets.rewardPetalMat}
                  rotation={[1.05, (p / 6) * Math.PI * 2, 0]}
                  scale={[1.4, 1.32, 1.32]}
                />
              ))}
              <mesh
                position={[0, 0.04, 0]}
                geometry={lilyAndRewardAssets.rewardCenterGeo}
                material={lilyAndRewardAssets.rewardCenterMat}
              />
            </group>
          );
        })}
      </group>

      {Array.from({ length: KOI_COUNT }, (_, idx) => {
        const km = koiMats[idx];
        return (
          <group
            key={`koi-${idx}`}
            ref={(el) => {
              koiRefs.current[idx].group = el;
              koiRefs.current[idx].matBody = km.body;
              koiRefs.current[idx].matSpot = km.spot;
              koiRefs.current[idx].matTail = km.tail;
            }}
          >
            <mesh geometry={koiAssets.body} material={km.body} />
            <mesh
              geometry={koiAssets.spot}
              material={km.spot}
              position={[0, 0.017, 0.028]}
              scale={[0.88, 0.56, 1.18]}
            />
            <mesh
              geometry={koiAssets.fin}
              material={km.tail}
              position={[0.036, -0.004, 0.032]}
            />
            <mesh
              geometry={koiAssets.fin}
              material={km.tail}
              position={[-0.036, -0.004, 0.032]}
              scale={[-1, 1, 1]}
            />
            <mesh
              ref={(el) => {
                koiRefs.current[idx].tail = el;
              }}
              geometry={koiAssets.tail}
              material={km.tail}
              position={[0, 0, -0.106]}
            />
          </group>
        );
      })}
    </group>
  );
}
