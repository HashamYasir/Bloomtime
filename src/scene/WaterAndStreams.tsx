import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { computeGardenGrowth, growth, staggeredGrowth } from '../utils/growthMath';
import { createLilyPadGeometry, createPetalGeometry } from './geometries';
import { LIGHTING_CONFIG } from './lightingConfig';
import { computeMood } from './mood';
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

interface WaterAndStreamsProps {
  layout: GardenLayoutV2;
  growthRef: React.MutableRefObject<number>;
  completedSteps: number;
  reducedMotion: boolean;
  castShadow?: boolean;
  isBreakMode?: boolean;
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
  uniform float uFill;
  uniform float uSunStrength;
  uniform float uMoonlight;
  uniform vec3 uSkyReflect;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  varying vec2 vWorldXZ;
  varying float vDepth;
  varying vec2 vUv;

  void main() {
    if (uFill <= 0.002 || vDepth <= -0.004) discard;

    // Gentle animated meniscus wave around physical shoreline intersection
    float w1 = sin(vWorldXZ.x * 3.8 + vWorldXZ.y * 2.4 - uTime * 1.15) * 0.5 + 0.5;
    float w2 = sin(length(vWorldXZ - vec2(${(POND_CENTER[0] - 1.2).toFixed(2)}, ${(POND_CENTER[1] - 0.1).toFixed(2)})) * 5.2 - uTime * 0.92) * 0.5 + 0.5;
    float w3 = sin(vWorldXZ.x * 6.4 - vWorldXZ.y * 5.1 + uTime * 0.74) * 0.5 + 0.5;
    float ripple = w1 * 0.38 + w2 * 0.34 + w3 * 0.28;

    float depth = vDepth + (ripple - 0.5) * 0.012;
    if (depth <= 0.0) discard;

    float depthNorm = clamp(depth / 0.36, 0.0, 1.0);
    float glint = smoothstep(0.66, 0.94, ripple) * smoothstep(0.015, 0.12, depth);

    // Focused golden-hour sun / silver moon shimmer ribbon across the open lake
    float sunX = mix(${(POND_CENTER[0] + 0.55).toFixed(2)}, ${(POND_CENTER[0] - 0.25).toFixed(2)}, uMoonlight);
    float dx = (vWorldXZ.x - sunX) * 0.62;
    float dy = (vWorldXZ.y - ${(POND_CENTER[1] - 0.08).toFixed(2)}) * 0.95;
    float sunColumn = exp(-(dx * dx)) * exp(-(dy * dy));
    float sunShimmer = sunColumn * (0.42 + w3 * 0.58) * mix(uSunStrength, 0.96, uMoonlight) * smoothstep(0.015, 0.09, depth);

    // Subtle soft sky-reflected tint & grazing Fresnel feel
    vec3 waterBase = mix(uShallowColor, uDeepColor, pow(depthNorm, 0.85));
    float skyBlend = 0.24 + 0.16 * (1.0 - depthNorm) + ripple * 0.08;
    vec3 col = mix(waterBase, uSkyReflect, clamp(skyBlend, 0.0, 0.58));

    // Gentle peach-gold sun / silver moon shimmer & fine surface glints
    vec3 reflCol = mix(vec3(0.95, 0.72, 0.50), vec3(0.76, 0.86, 1.0), uMoonlight);
    col += reflCol * (sunShimmer * 0.62 + glint * 0.14);

    // Soft organic meniscus rim feather & delicate shallow ripple foam
    float shoreFade = smoothstep(0.0, 0.055, depth);
    float foam = smoothstep(0.042, 0.008, depth) * (0.35 + w1 * 0.65) * 0.28;
    col = mix(col, mix(vec3(0.78, 0.74, 0.66), vec3(0.62, 0.70, 0.80), uMoonlight), foam);

    // Smooth opacity: translucent shallows revealing cobbles & koi, richer deep pools
    float alpha = shoreFade * mix(0.46, 0.86, pow(depthNorm, 0.72)) * smoothstep(0.002, 0.08, uFill);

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

function KoiFish({
  index,
  growthRef,
  reducedMotion,
  isBreakMode,
}: {
  index: number;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  isBreakMode: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Mesh>(null);
  const matBodyRef = useRef<THREE.MeshStandardMaterial>(null);
  const matSpotRef = useRef<THREE.MeshStandardMaterial>(null);
  const matTailRef = useRef<THREE.MeshStandardMaterial>(null);
  const palette = KOI_COLORS[index % KOI_COLORS.length];

  useFrame(({ clock }) => {
    const grp = grpRef.current;
    if (!grp) return;
    const p = isBreakMode ? 1 : growthRef.current;
    const g = computeGardenGrowth(p);
    const fillVal = isBreakMode ? 1 : g.pondFill;
    // Per-koi staggered emergence (35–80%) so fish appear one by one smoothly
    const emerge = isBreakMode ? 1 : staggeredGrowth(p, 50 + index * 13, 0.35, 0.80, 0.5);
    const waterY = computeWaterSurfaceY(fillVal);

    const alpha = emerge * Math.min(1, fillVal * 1.4);
    if (alpha <= 0.005) {
      grp.visible = false;
      return;
    }
    grp.visible = true;

    const t = clock.getElapsedTime();
    const speed = (reducedMotion ? 0.16 : 0.34) + (index % 3) * 0.055;
    const ang = t * speed + index * 1.32;
    const maxWet = Math.max(0.28, fillVal * 0.82);
    const sideShift = index % 2 === 0 ? -1.45 * maxWet : 1.5 * maxWet;
    const rx = (0.68 + (index % 3) * 0.25) * maxWet;
    const rz = (0.34 + (index % 2) * 0.16) * maxWet;

    const x = POND_CENTER[0] + sideShift + Math.cos(ang) * rx;
    const z = POND_CENTER[1] + Math.sin(ang) * rz;
    const dx = -Math.sin(ang) * rx;
    const dz = Math.cos(ang) * rz;
    const bedY = basinBedElevation(x, z);
    const swimY = Math.max(bedY + 0.06, waterY - 0.055) + Math.sin(t * 2.0 + index) * 0.008;

    grp.position.set(x, swimY, z);
    grp.rotation.y = Math.atan2(dx, dz);
    grp.scale.setScalar(0.54 + emerge * 0.46);

    if (matBodyRef.current) matBodyRef.current.opacity = alpha;
    if (matSpotRef.current) matSpotRef.current.opacity = alpha;
    if (matTailRef.current) matTailRef.current.opacity = alpha * 0.86;

    if (tailRef.current) {
      tailRef.current.rotation.y = Math.sin(t * (reducedMotion ? 4 : 8.5) + index * 2) * 0.42;
    }
  });

  return (
    <group ref={grpRef}>
      <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1, 1.55, 0.72]}>
        <capsuleGeometry args={[0.044, 0.095, 4, 8]} />
        <meshStandardMaterial ref={matBodyRef} color={palette.body} roughness={0.42} transparent opacity={0} />
      </mesh>
      <mesh position={[0, 0.015, 0.026]} scale={[0.9, 0.6, 1.1]}>
        <sphereGeometry args={[0.036, 7, 6]} />
        <meshStandardMaterial ref={matSpotRef} color={palette.spot} roughness={0.46} transparent opacity={0} />
      </mesh>
      <mesh ref={tailRef} position={[0, 0, -0.118]}>
        <boxGeometry args={[0.012, 0.058, 0.1]} />
        <meshStandardMaterial ref={matTailRef} color={palette.body} roughness={0.48} transparent opacity={0} />
      </mesh>
    </group>
  );
}

/**
 * Wide centerpiece Lake View basin:
 * - Sculpted asymmetrical clay/gravel depression with pale meandering stream channel
 * - Clustered river cobbles & dry marginal reeds framing the basin at 0%
 * - Physical rising water sheet where waterLevel >= basinBedElevation(x, z)
 * - Staggered lily pads, lotus blooms, koi fish & Focus Path Step 3 golden lotus ring
 */
export function WaterAndStreams({
  layout,
  growthRef,
  completedSteps,
  reducedMotion,
  castShadow = false,
  isBreakMode = false,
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

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const pondUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWaterY: { value: computeWaterSurfaceY(0) },
      uFill: { value: 0 },
      uSunStrength: { value: LIGHTING_CONFIG.pond.sunGlintStrengthMorning as number },
      uMoonlight: { value: 0 },
      uSkyReflect: { value: new THREE.Color(LIGHTING_CONFIG.sky.midMorning) },
      uShallowColor: { value: new THREE.Color('#528794') },
      uDeepColor: { value: new THREE.Color('#1B4858') },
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

  const hasStep3Reward = completedSteps >= 3;

  useFrame(({ clock }) => {
    const p = isBreakMode ? 1 : growthRef.current;
    const m = computeMood(p);
    const t = clock.getElapsedTime() * (reducedMotion ? 0.32 : 1) * m.rippleSpeed;
    const g = computeGardenGrowth(p);
    const fillVal = isBreakMode ? 1 : g.pondFill;
    const waterY = computeWaterSurfaceY(fillVal);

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
      pondMatRef.current.uniforms.uTime.value = t;
      pondMatRef.current.uniforms.uWaterY.value = waterY;
      pondMatRef.current.uniforms.uFill.value = fillVal;
      pondMatRef.current.uniforms.uMoonlight.value = isBreakMode ? 1 : 0;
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

    // Individual staggered lily pads (32–65%) and lotus blooms (45–80%) with zero pop
    layout.lilyPads.forEach((pad, i) => {
      const grp = lotusItemRefs.current[i];
      if (!grp) return;
      const padGrow = isBreakMode ? 1 : staggeredGrowth(p, 200 + i * 19, 0.32, 0.65, 0.55);
      const localBedY = basinBedElevation(pad.x, pad.z);
      const padY = Math.max(localBedY + 0.025, waterY + 0.018);
      grp.visible = padGrow > 0.005;
      if (grp.visible) {
        grp.position.set(pad.x, padY, pad.z);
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
            <mesh geometry={geos.lilyPad}>
              <meshStandardMaterial
                color={i % 2 === 0 ? '#5D8A5E' : '#719E6A'}
                roughness={0.62}
                side={THREE.DoubleSide}
              />
            </mesh>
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
                    rotation={[0.95, (pIdx / 6) * Math.PI * 2, 0]}
                  >
                    <meshStandardMaterial color="#FAD6E0" roughness={0.44} side={THREE.DoubleSide} />
                  </mesh>
                ))}
                <mesh position={[0, 0.025, 0]}>
                  <sphereGeometry args={[0.032, 8, 6]} />
                  <meshStandardMaterial color="#F2DA7C" roughness={0.52} />
                </mesh>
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
        <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[POND_RX * 0.78, POND_RZ * 0.78, 1]}>
          <ringGeometry args={[0.88, 0.96, 56]} />
          <meshBasicMaterial color="#FFE48A" transparent opacity={0.72} depthWrite={false} />
        </mesh>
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
                  rotation={[1.05, (p / 6) * Math.PI * 2, 0]}
                  scale={[1.4, 1.32, 1.32]}
                >
                  <meshStandardMaterial
                    color="#FFF0BC"
                    emissive="#FFC74D"
                    emissiveIntensity={0.82}
                    roughness={0.32}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              ))}
              <mesh position={[0, 0.04, 0]}>
                <sphereGeometry args={[0.046, 8, 6]} />
                <meshStandardMaterial color="#FFF6D1" emissive="#FFD25A" emissiveIntensity={1.1} />
              </mesh>
            </group>
          );
        })}
      </group>

      {[0, 1, 2, 3, 4, 5].map((idx) => (
        <KoiFish
          key={`koi-${idx}`}
          index={idx}
          growthRef={growthRef}
          reducedMotion={reducedMotion}
          isBreakMode={isBreakMode}
        />
      ))}
    </group>
  );
}
