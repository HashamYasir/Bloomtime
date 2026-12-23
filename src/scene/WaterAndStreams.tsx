import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { JAPANESE_THEME } from '../utils/japaneseTheme';
import { computeGardenGrowth } from '../utils/growthMath';
import { createLilyPadGeometry, createPetalGeometry } from './geometries';
import { MODEL_TARGET_HEIGHTS } from './modelPaths';
import { ModelErrorBoundary, PondGLB } from './ModelRegistry';
import { LIGHTING_CONFIG } from './lightingConfig';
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
 * Calm standalone botanical pond water shader: gentle concentric ripples,
 * soft teal-jade depth gradient, subtle sunlit shimmer, and feathered rim.
 */
const POND_FRAGMENT = `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSunStrength;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uSunColor;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ring1 = sin(r * 24.0 - uTime * 1.45) * 0.5 + 0.5;
    float ring2 = sin(length(p - vec2(-0.32, 0.16)) * 20.0 - uTime * 1.15) * 0.5 + 0.5;
    float ripple = pow(ring1 * 0.55 + ring2 * 0.45, 2.2) * (1.0 - r * 0.7);
    float glint = smoothstep(0.66, 0.94, ripple) * 0.24;

    // Warm golden-hour sunset reflection column rippling gently toward the viewer
    float sunX = exp(-pow((p.x - 0.1) * 1.95, 2.0));
    float sunWave = sin(p.y * 22.0 + uTime * 1.65 + p.x * 5.0) * 0.5 + 0.5;
    float sunSparkle = sunX * (0.26 + smoothstep(0.28, 0.92, sunWave) * 0.74) * (1.0 - r * 0.48) * uSunStrength;

    vec3 col = mix(uDeep, uShallow, 0.38 + (1.0 - r) * 0.4 + glint * 0.45);
    col = mix(col, vec3(0.95, 0.98, 0.99), glint);
    col = mix(col, uSunColor, clamp(sunSparkle * 0.78, 0.0, 0.85));

    float edge = smoothstep(1.0, 0.86, r);
    gl_FragColor = vec4(col, edge * uOpacity);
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
    if (g.koiActivity <= 0.04) {
      grp.visible = false;
      return;
    }
    grp.visible = true;
    const t = clock.getElapsedTime();
    const speed = (reducedMotion ? 0.16 : 0.36) + (index % 3) * 0.06;
    const ang = t * speed + index * 1.28;
    const rx = 0.52 + (index % 3) * 0.28;
    const rz = 0.34 + (index % 2) * 0.22;

    const x = POND_CENTER[0] + Math.cos(ang) * rx;
    const z = POND_CENTER[1] + Math.sin(ang * (index % 2 === 0 ? 1 : 2)) * rz * (index % 2 === 0 ? 1 : 0.65);
    const dx = -Math.sin(ang) * rx;
    const dz = Math.cos(ang * (index % 2 === 0 ? 1 : 2)) * rz * (index % 2 === 0 ? 1 : 1.3);

    grp.position.set(x, pondY - 0.025 + Math.sin(t * 2.0 + index) * 0.008, z);
    grp.rotation.y = Math.atan2(dx, dz);
    grp.scale.setScalar(0.55 + g.koiActivity * 0.42);
    if (tailRef.current) {
      tailRef.current.rotation.y = Math.sin(t * (reducedMotion ? 4 : 8.5) + index * 2) * 0.38;
    }
  });

  return (
    <group ref={grpRef}>
      <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1, 1.55, 0.72]}>
        <capsuleGeometry args={[0.042, 0.09, 4, 8]} />
        <meshStandardMaterial color={palette.body} roughness={0.42} />
      </mesh>
      <mesh position={[0, 0.015, 0.025]} scale={[0.9, 0.6, 1.1]}>
        <sphereGeometry args={[0.036, 7, 6]} />
        <meshStandardMaterial color={palette.spot} roughness={0.46} />
      </mesh>
      <mesh ref={tailRef} position={[0, 0, -0.115]}>
        <boxGeometry args={[0.012, 0.055, 0.095]} />
        <meshStandardMaterial color={palette.body} roughness={0.48} transparent opacity={0.85} />
      </mesh>
    </group>
  );
}

/**
 * Standalone serene Japanese koi pond (`Pond.glb`) with subtle concentric ripple
 * water animation, lily pads, swimming koi fish, and Focus Path Step 3 lotus ring.
 * Waterfall cliff and stream ribbons removed per approved Stage 1 blueprint.
 */
export function WaterAndStreams({
  layout,
  growthRef,
  completedSteps,
  reducedMotion,
  castShadow = false,
}: WaterAndStreamsProps) {
  const lotusGroupRef = useRef<THREE.Group>(null);
  const rewardLotusRef = useRef<THREE.Group>(null);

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
      uOpacity: { value: 0.78 },
      uSunStrength: { value: LIGHTING_CONFIG.pond.sunGlintStrengthMorning as number },
      uShallow: { value: new THREE.Color(JAPANESE_THEME.waterShallow) },
      uDeep: { value: new THREE.Color(JAPANESE_THEME.waterDeep) },
      uSunColor: { value: new THREE.Color(LIGHTING_CONFIG.pond.sunGlintColor) },
    }),
    [],
  );

  const pondBaseY = useMemo(() => groundHeightAt(POND_CENTER[0], POND_CENTER[1]), []);
  const pondSurfaceY = pondBaseY + 0.36;
  const hasStep3Reward = completedSteps >= 3;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() * (reducedMotion ? 0.32 : 1);
    const g = computeGardenGrowth(growthRef.current);

    pondUniforms.uTime.value = t;
    // Always calmly visible on landing; deepens in clarity as focus awakens
    pondUniforms.uOpacity.value = 0.74 + g.pondFill * 0.18;
    pondUniforms.uSunStrength.value = THREE.MathUtils.lerp(
      LIGHTING_CONFIG.pond.sunGlintStrengthMorning,
      LIGHTING_CONFIG.pond.sunGlintStrengthBloom,
      g.sunWarmth,
    );

    if (lotusGroupRef.current) {
      const vis = 0.38 + g.pondFill * 0.62;
      lotusGroupRef.current.position.y = pondSurfaceY + 0.02;
      lotusGroupRef.current.scale.setScalar(vis);
    }

    if (rewardLotusRef.current) {
      rewardLotusRef.current.visible = hasStep3Reward;
      if (hasStep3Reward) {
        const glow = 0.96 + Math.sin(t * 2.2) * 0.04;
        rewardLotusRef.current.scale.setScalar(glow);
      }
    }
  });

  return (
    <group name="japanese-standalone-pond">
      {/* Sculpted Japanese pond basin (Pond.glb) nestled cleanly in the meadow dip */}
      <ModelErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <PondGLB
            center={POND_CENTER}
            baseY={pondBaseY}
            targetWidth={MODEL_TARGET_HEIGHTS.pondWidth}
            targetDepth={MODEL_TARGET_HEIGHTS.pondDepth}
            targetHeight={MODEL_TARGET_HEIGHTS.pondHeight}
            castShadow={castShadow}
          />
        </Suspense>
      </ModelErrorBoundary>

      {/* Calm animated ripple water surface */}
      <mesh
        position={[POND_CENTER[0], pondSurfaceY, POND_CENTER[1]]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[POND_RX * 1.02, POND_RZ * 1.02, 1]}
      >
        <planeGeometry args={[2, 2, 1, 1]} />
        <shaderMaterial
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

      {/* Focus Path Step 3 visual reward: soft golden lotus ring around pond */}
      <group ref={rewardLotusRef} position={[POND_CENTER[0], pondSurfaceY + 0.035, POND_CENTER[1]]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[POND_RX * 0.94, POND_RZ * 0.9, 1]}>
          <ringGeometry args={[0.86, 0.98, 42]} />
          <meshBasicMaterial color="#FFE48A" transparent opacity={0.78} depthWrite={false} />
        </mesh>
        {[0, 1, 2, 3, 4].map((idx) => {
          const a = (idx / 5) * Math.PI * 2 + 0.4;
          const rx = Math.cos(a) * (POND_RX * 0.76);
          const rz = Math.sin(a) * (POND_RZ * 0.74);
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

      {[0, 1, 2, 3, 4].map((idx) => (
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
