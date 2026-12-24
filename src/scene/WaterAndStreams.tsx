import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { computeGardenGrowth } from '../utils/growthMath';
import { createLilyPadGeometry, createPetalGeometry } from './geometries';
import { MODEL_TARGET_HEIGHTS } from './modelPaths';
import { ModelErrorBoundary, PondGLB } from './ModelRegistry';
import { LIGHTING_CONFIG } from './lightingConfig';
import { computeMood } from './mood';
import {
  GardenLayoutV2,
  POND_CENTER,
  POND_RX,
  POND_RZ,
  groundHeightAt,
} from './terrain';

interface WaterAndStreamsProps {
  layout: GardenLayoutV2;
  growthRef: React.MutableRefObject<number>;
  completedSteps: number;
  reducedMotion: boolean;
  castShadow?: boolean;
}

const POND_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Lake View water shader:
 * - Organic irregular shoreline matching terrain.ts basin warp
 * - Expands gently from a calm spring at center as pondFill rises (dry basin at dawn!)
 * - Soft concentric ripples, subtle sky/moon reflection, dark depth center, gentle foam edge
 */
const POND_FRAGMENT = `
  uniform float uTime;
  uniform float uFill;
  uniform float uOpacity;
  uniform float uSunStrength;
  uniform float uMoonlight;
  uniform vec3 uSkyReflect;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * 1.16;
    float lenP = length(p);
    float ang = lenP > 0.0001 ? atan(p.y, p.x) : 0.0;
    float shoreWarp = 1.0 + sin(ang * 3.0 + 0.6) * 0.065 + cos(ang * 5.0 - 1.1) * 0.035;
    float r = lenP / shoreWarp;

    // Water radius spreads outward cleanly from 0 -> 1 as spring fills the dry lakebed
    float waterEdge = smoothstep(0.0, 0.92, uFill);
    if (waterEdge < 0.015 || r > waterEdge) discard;

    // Normalized depth inside current water sheet
    float nr = r / max(0.05, waterEdge);

    // Organic ripples without harsh stripes
    float w1 = sin(r * 14.0 - uTime * 1.15) * 0.5 + 0.5;
    float w2 = sin(length(p - vec2(-0.34, 0.14)) * 11.0 - uTime * 0.85) * 0.5 + 0.5;
    float w3 = sin(p.x * 8.0 + p.y * 5.2 + uTime * 0.68) * 0.5 + 0.5;
    float ripple = (w1 * 0.4 + w2 * 0.34 + w3 * 0.26) * (1.0 - nr * 0.48);
    float glint = smoothstep(0.74, 0.96, ripple);

    // Focused warm dusk / moonlit shimmer column across the lake center (avoid pow(negative, 2.0) NaN in GLSL ES!)
    float sunX = mix(0.18, -0.08, uMoonlight);
    float dx = (p.x - sunX) * 4.2;
    float dy = (p.y + 0.04) * 2.2;
    float sunColumn = exp(-(dx * dx)) * exp(-(dy * dy));
    float sunShimmer = sunColumn * (0.35 + w3 * 0.65) * mix(uSunStrength, 0.92, uMoonlight);

    // Vivid deep jade-cerulean center transitioning to translucent aqua-slate shallows
    vec3 shallowCol = mix(vec3(0.20, 0.48, 0.55), vec3(0.14, 0.32, 0.46), uMoonlight);
    vec3 deepCol = mix(vec3(0.06, 0.24, 0.34), vec3(0.04, 0.12, 0.26), uMoonlight);
    float depthFactor = 1.0 - smoothstep(0.14, 0.96, nr);
    vec3 col = mix(shallowCol, deepCol, depthFactor);

    // Gentle sky bounce + crisp sunlight/moonlight ripple sparkle
    vec3 skyTint = mix(uSkyReflect, vec3(0.24, 0.34, 0.58), uMoonlight);
    col = mix(col, skyTint, 0.14 + glint * 0.18);
    col += mix(vec3(0.10, 0.18, 0.22), vec3(0.14, 0.20, 0.32), uMoonlight) * glint * 0.6;

    // Warm golden sunset / cool silver moon reflection ribbon
    vec3 reflCol = mix(vec3(0.98, 0.78, 0.46), vec3(0.76, 0.86, 1.0), uMoonlight);
    col = mix(col, reflCol, clamp(sunShimmer * 0.76, 0.0, 0.82));

    // Delicate shoreline foam line near expanding edge
    float foam = smoothstep(0.87, 0.955, nr) * (1.0 - smoothstep(0.955, 1.0, nr)) * (0.35 + w2 * 0.35);
    col = mix(col, mix(vec3(0.76, 0.86, 0.88), vec3(0.54, 0.64, 0.78), uMoonlight), foam * 0.45);

    // Translucent (max 0.84) so orange koi glow clearly beneath shimmering water!
    float edgeAlpha = 1.0 - smoothstep(0.84, 1.0, nr);
    gl_FragColor = vec4(col, edgeAlpha * clamp(uOpacity, 0.68, 0.86) * smoothstep(0.0, 0.16, uFill));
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
  pondY,
  reducedMotion,
}: {
  index: number;
  growthRef: React.MutableRefObject<number>;
  pondY: number;
  reducedMotion: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Mesh>(null);
  const palette = KOI_COLORS[index % KOI_COLORS.length];

  useFrame(({ clock }) => {
    const grp = grpRef.current;
    if (!grp) return;
    const g = computeGardenGrowth(growthRef.current);
    if (g.koiActivity <= 0.04 || g.pondFill < 0.25) {
      grp.visible = false;
      return;
    }
    grp.visible = true;
    const t = clock.getElapsedTime();
    const speed = (reducedMotion ? 0.16 : 0.34) + (index % 3) * 0.06;
    const ang = t * speed + index * 1.28;
    // Keep koi swimming gracefully in wide ellipses on both sides of the bridge, strictly inside wet area
    const maxWet = Math.max(0.25, g.pondFill * 0.78);
    const sideShift = index % 2 === 0 ? -1.45 * maxWet : 1.45 * maxWet;
    const rx = (0.72 + (index % 3) * 0.28) * maxWet;
    const rz = (0.36 + (index % 2) * 0.18) * maxWet;

    const x = POND_CENTER[0] + sideShift + Math.cos(ang) * rx;
    const z = POND_CENTER[1] + Math.sin(ang) * rz;
    const dx = -Math.sin(ang) * rx;
    const dz = Math.cos(ang) * rz;

    grp.position.set(x, pondY - 0.02 + Math.sin(t * 2.0 + index) * 0.008, z);
    grp.rotation.y = Math.atan2(dx, dz);
    grp.scale.setScalar(0.58 + g.koiActivity * 0.44);
    if (tailRef.current) {
      tailRef.current.rotation.y = Math.sin(t * (reducedMotion ? 4 : 8.5) + index * 2) * 0.42;
    }
  });

  return (
    <group ref={grpRef}>
      <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1, 1.55, 0.72]}>
        <capsuleGeometry args={[0.044, 0.095, 4, 8]} />
        <meshStandardMaterial color={palette.body} roughness={0.42} />
      </mesh>
      <mesh position={[0, 0.015, 0.026]} scale={[0.9, 0.6, 1.1]}>
        <sphereGeometry args={[0.036, 7, 6]} />
        <meshStandardMaterial color={palette.spot} roughness={0.46} />
      </mesh>
      <mesh ref={tailRef} position={[0, 0, -0.118]}>
        <boxGeometry args={[0.012, 0.058, 0.1]} />
        <meshStandardMaterial color={palette.body} roughness={0.48} transparent opacity={0.86} />
      </mesh>
    </group>
  );
}

/**
 * Wide centerpiece Lake View koi pond:
 * - Pale dry stone/silt basin visible at dawn with stepping stones across center
 * - Expanding spring-fed water surface with ripples, reflection, foam rim & koi
 * - Focus Path Step 3 lotus ring revealed cleanly once water is present
 */
const DRY_BED_FRAGMENT = `
  uniform float uWetness;
  uniform float uFill;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * 1.16;
    float lenP = length(p);
    float ang = lenP > 0.0001 ? atan(p.y, p.x) : 0.0;
    float shoreWarp = 1.0 + sin(ang * 3.0 + 0.6) * 0.065 + cos(ang * 5.0 - 1.1) * 0.035;
    float r = lenP / shoreWarp;
    if (r > 1.08) discard;

    // Subtle river silt & pebble grain
    float n1 = sin(p.x * 26.0 + p.y * 19.0) * 0.5 + 0.5;
    float n2 = cos(p.x * 48.0 - p.y * 37.0) * 0.5 + 0.5;
    float grain = n1 * 0.6 + n2 * 0.4;

    vec3 dryCol = mix(vec3(0.50, 0.48, 0.43), vec3(0.62, 0.60, 0.54), grain);
    vec3 wetRimCol = vec3(0.18, 0.22, 0.20);
    float wetBand = smoothstep(0.62, 0.96, r) * uWetness;
    vec3 col = mix(dryCol, wetRimCol, wetBand * 0.85);
    float fadeUnderWater = 1.0 - smoothstep(0.1, 0.55, uFill);
    float edgeFade = 1.0 - smoothstep(0.74, 1.08, r);
    float alpha = edgeFade * 0.94 * fadeUnderWater;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export function WaterAndStreams({
  layout,
  growthRef,
  completedSteps,
  reducedMotion,
  castShadow = false,
  isBreakMode = false,
}: WaterAndStreamsProps & { isBreakMode?: boolean }) {
  const lotusGroupRef = useRef<THREE.Group>(null);
  const rewardLotusRef = useRef<THREE.Group>(null);
  const pondMatRef = useRef<THREE.ShaderMaterial>(null);
  const dryBedMatRef = useRef<THREE.ShaderMaterial>(null);

  const geos = useMemo(() => {
    return {
      lilyPad: createLilyPadGeometry(),
      lotusPetal: createPetalGeometry(0.14, 0.085, 0.045),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const pondUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uFill: { value: 0 },
      uOpacity: { value: 0.82 },
      uSunStrength: { value: LIGHTING_CONFIG.pond.sunGlintStrengthMorning as number },
      uMoonlight: { value: 0 },
      uSkyReflect: { value: new THREE.Color(LIGHTING_CONFIG.sky.midMorning) },
    }),
    [],
  );

  const dryBedUniforms = useMemo(() => ({ uWetness: { value: 0 }, uFill: { value: 0 } }), []);

  const pondBaseY = useMemo(() => groundHeightAt(POND_CENTER[0], POND_CENTER[1]), []);
  const pondSurfaceY = pondBaseY + 0.42;
  const hasStep3Reward = completedSteps >= 3;

  useFrame(({ clock }) => {
    const m = computeMood(growthRef.current);
    const t = clock.getElapsedTime() * (reducedMotion ? 0.32 : 1) * m.rippleSpeed;
    const g = computeGardenGrowth(growthRef.current);
    const fillVal = isBreakMode ? 1 : g.pondFill;

    if (dryBedMatRef.current) {
      dryBedMatRef.current.uniforms.uWetness.value = g.shoreWetness;
      dryBedMatRef.current.uniforms.uFill.value = fillVal;
    }
    if (pondMatRef.current) {
      pondMatRef.current.uniforms.uTime.value = t;
      pondMatRef.current.uniforms.uFill.value = fillVal;
      pondMatRef.current.uniforms.uMoonlight.value = isBreakMode ? 1 : 0;
      pondMatRef.current.uniforms.uSkyReflect.value.set(m.skyMid);
      pondMatRef.current.uniforms.uOpacity.value = 0.78 + (isBreakMode ? 0.08 : g.pondFill * 0.08);
      pondMatRef.current.uniforms.uSunStrength.value = m.sunGlintStrength;
    }

    if (lotusGroupRef.current) {
      const showLilies = isBreakMode || g.pondFill > 0.35;
      lotusGroupRef.current.visible = showLilies;
      if (showLilies) {
        const vis = isBreakMode ? 1 : Math.min(1, (g.pondFill - 0.35) / 0.45);
        lotusGroupRef.current.position.y = pondSurfaceY + 0.035;
        lotusGroupRef.current.scale.set(1, 0.3 + vis * 0.7, 1);
      }
    }

    if (rewardLotusRef.current) {
      // Wait for water to arrive before revealing the lotus ring floating on the lake
      const showRing = hasStep3Reward && (isBreakMode || g.pondFill > 0.18);
      rewardLotusRef.current.visible = showRing;
      if (showRing) {
        const glow = 0.96 + Math.sin(t * 2.2) * 0.04;
        rewardLotusRef.current.scale.setScalar(glow);
      }
    }
  });

  return (
    <group name="japanese-standalone-pond">
      {/* Pale textured dry basin floor legible at dawn + darkened wet shore rim as water arrives */}
      <mesh
        position={[POND_CENTER[0], pondSurfaceY - 0.035, POND_CENTER[1]]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[POND_RX * 1.16, POND_RZ * 1.16, 1]}
        renderOrder={0}
      >
        <planeGeometry args={[2, 2, 1, 1]} />
        <shaderMaterial
          ref={dryBedMatRef}
          uniforms={dryBedUniforms}
          vertexShader={POND_VERTEX}
          fragmentShader={DRY_BED_FRAGMENT}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Subtle rocky bed under the wide lake (keeps Pond.glb integrated without overpowering shore) */}
      <ModelErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <PondGLB
            center={POND_CENTER}
            baseY={pondBaseY - 0.3}
            targetWidth={MODEL_TARGET_HEIGHTS.pondWidth * 0.92}
            targetDepth={MODEL_TARGET_HEIGHTS.pondDepth * 0.92}
            targetHeight={MODEL_TARGET_HEIGHTS.pondHeight * 0.72}
            castShadow={castShadow}
          />
        </Suspense>
      </ModelErrorBoundary>

      {/* Wide irregular animated ripple water surface */}
      <mesh
        position={[POND_CENTER[0], pondSurfaceY + 0.025, POND_CENTER[1]]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[POND_RX * 1.16, POND_RZ * 1.16, 1]}
        renderOrder={2}
      >
        <planeGeometry args={[2, 2, 1, 1]} />
        <shaderMaterial
          ref={pondMatRef}
          uniforms={pondUniforms}
          vertexShader={POND_VERTEX}
          fragmentShader={POND_FRAGMENT}
          transparent
          depthWrite={false}
        />
      </mesh>

      <group ref={lotusGroupRef}>
        {layout.lilyPads.map((pad, i) => (
          <group key={`lp-${i}`} position={[pad.x, 0, pad.z]} rotation={[0, pad.rotY, 0]}>
            <mesh geometry={geos.lilyPad} scale={[pad.scale, 1, pad.scale]}>
              <meshStandardMaterial color={i % 2 === 0 ? '#5D8A5E' : '#719E6A'} roughness={0.62} side={THREE.DoubleSide} />
            </mesh>
            {pad.hasBloom && (
              <group position={[0, 0.02, 0]}>
                {[0, 1, 2, 3, 4, 5].map((pIdx) => (
                  <mesh key={pIdx} geometry={geos.lotusPetal} rotation={[0.95, (pIdx / 6) * Math.PI * 2, 0]}>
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

      {/* Focus Path Step 3 visual reward: soft golden lotus ring around the wide lake */}
      <group ref={rewardLotusRef} position={[POND_CENTER[0], pondSurfaceY + 0.035, POND_CENTER[1]]}>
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
          pondY={pondSurfaceY}
          reducedMotion={reducedMotion}
        />
      ))}
    </group>
  );
}
