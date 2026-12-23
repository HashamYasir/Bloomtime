import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { JAPANESE_THEME } from '../utils/japaneseTheme';
import { computeGardenGrowth } from '../utils/growthMath';
import { createLilyPadGeometry, createPetalGeometry } from './geometries';
import {
  GardenLayoutV2,
  MAIN_STREAM_POINTS,
  POND_CENTER,
  POND_RX,
  POND_RZ,
  TRIBUTARY_STREAM_POINTS,
  WATERFALL_POS,
  groundHeightAt,
} from './terrain';

interface WaterAndStreamsProps {
  layout: GardenLayoutV2;
  growthRef: React.MutableRefObject<number>;
  completedSteps: number;
  reducedMotion: boolean;
}

function createStreamRibbonGeometry(
  points: [number, number][],
  widthStart: number,
  widthEnd: number,
  segments = 44,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, z]) => new THREE.Vector3(x, groundHeightAt(x, z) + 0.22, z)),
  );
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPoint(t);
    const tangent = curve.getTangent(t);
    const nx = -tangent.z;
    const nz = tangent.x;
    const len = Math.hypot(nx, nz) || 1;
    const halfW = THREE.MathUtils.lerp(widthStart, widthEnd, t) * 0.5;
    const wx = (nx / len) * halfW;
    const wz = (nz / len) * halfW;
    const yL = Math.max(p.y, groundHeightAt(p.x - wx, p.z - wz) + 0.17);
    const yR = Math.max(p.y, groundHeightAt(p.x + wx, p.z + wz) + 0.17);

    positions.push(p.x - wx, yL, p.z - wz);
    positions.push(p.x + wx, yR, p.z + wz);
    uvs.push(0, t);
    uvs.push(1, t);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const STREAM_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STREAM_FRAGMENT = `
  uniform float uTime;
  uniform float uFlow;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  varying vec2 vUv;

  void main() {
    float edgeMask = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
    float head = smoothstep(uFlow + 0.04, uFlow - 0.06, vUv.y);
    if (uFlow <= 0.005 || head <= 0.01) discard;

    float ripple1 = sin(vUv.y * 30.0 - uTime * 3.1 + sin(vUv.x * 9.0) * 1.1) * 0.5 + 0.5;
    float ripple2 = sin(vUv.y * 46.0 - uTime * 4.4 - vUv.x * 11.0) * 0.5 + 0.5;
    float foamHead = smoothstep(0.13, 0.0, abs(vUv.y - uFlow)) * 0.85;
    float edgeFoam = (1.0 - edgeMask) * 0.52;
    float shimmer = pow(ripple1 * ripple2, 1.4) * 0.72;

    vec3 baseCol = mix(uDeep, uShallow, 0.58 + 0.3 * (1.0 - edgeMask) + shimmer * 0.22);
    vec3 col = mix(baseCol, vec3(0.96, 0.99, 1.0), clamp(shimmer * 0.72 + foamHead + edgeFoam * 0.45, 0.0, 0.92));
    float alpha = head * smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x) * 0.96;
    gl_FragColor = vec4(col, alpha);
  }
`;

const WATERFALL_FRAGMENT = `
  uniform float uTime;
  uniform float uFlow;
  uniform vec3 uShallow;
  varying vec2 vUv;

  void main() {
    if (uFlow <= 0.01) discard;
    float vReach = smoothstep(1.0 - uFlow - 0.08, 1.0 - uFlow + 0.06, vUv.y);
    float s1 = sin(vUv.x * 26.0 + sin(vUv.y * 12.0 + uTime * 4.0)) * 0.5 + 0.5;
    float s2 = sin(vUv.y * 36.0 + uTime * 6.5) * 0.5 + 0.5;
    float streak = pow(s1 * 0.6 + s2 * 0.4, 1.6);
    float bottomFoam = smoothstep(0.28, 0.0, vUv.y) * 0.72;
    float topFoam = smoothstep(0.82, 1.0, vUv.y) * 0.45;
    vec3 col = mix(uShallow, vec3(0.96, 0.99, 1.0), clamp(streak * 0.72 + bottomFoam + topFoam, 0.0, 0.94));
    float sideFade = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
    gl_FragColor = vec4(col, vReach * sideFade * 0.92);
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
    const speed = (reducedMotion ? 0.18 : 0.42) + (index % 3) * 0.07;
    const ang = t * speed + index * 1.25;
    const rx = (0.55 + (index % 3) * 0.28) * Math.min(1, g.pondFill * 1.15);
    const rz = (0.36 + (index % 2) * 0.22) * Math.min(1, g.pondFill * 1.15);

    const x = POND_CENTER[0] + Math.cos(ang) * rx;
    const z = POND_CENTER[1] + Math.sin(ang * (index % 2 === 0 ? 1 : 2)) * rz * (index % 2 === 0 ? 1 : 0.65);
    const dx = -Math.sin(ang) * rx;
    const dz = Math.cos(ang * (index % 2 === 0 ? 1 : 2)) * rz * (index % 2 === 0 ? 1 : 1.3);

    grp.position.set(x, pondY - 0.025 + Math.sin(t * 2.2 + index) * 0.008, z);
    grp.rotation.y = Math.atan2(dx, dz);
    grp.scale.setScalar(0.55 + g.koiActivity * 0.45);
    if (tailRef.current) {
      tailRef.current.rotation.y = Math.sin(t * (reducedMotion ? 4 : 9.5) + index * 2) * 0.42;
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
 * Magical awakening water system: waterfall cascade, main winding stream,
 * secondary left tributary, filling Koi Pond with swimming koi, lily pads,
 * and Focus Path Step 3 golden lotus ring.
 */
export function WaterAndStreams({
  layout,
  growthRef,
  completedSteps,
  reducedMotion,
}: WaterAndStreamsProps) {
  const pondSurfRef = useRef<THREE.Mesh>(null);
  const foamRef = useRef<THREE.Mesh>(null);
  const lotusGroupRef = useRef<THREE.Group>(null);
  const rewardLotusRef = useRef<THREE.Group>(null);

  const geos = useMemo(() => {
    return {
      mainStream: createStreamRibbonGeometry(MAIN_STREAM_POINTS, 0.84, 1.24, 48),
      tribStream: createStreamRibbonGeometry(TRIBUTARY_STREAM_POINTS, 0.48, 0.74, 34),
      waterfall: new THREE.PlaneGeometry(1.56, 2.72, 8, 16),
      lilyPad: createLilyPadGeometry(),
      lotusPetal: createPetalGeometry(0.14, 0.085, 0.045),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const mainUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uFlow: { value: 0 },
      uShallow: { value: new THREE.Color(JAPANESE_THEME.waterShallow) },
      uDeep: { value: new THREE.Color(JAPANESE_THEME.waterDeep) },
    }),
    [],
  );

  const tribUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uFlow: { value: 0 },
      uShallow: { value: new THREE.Color(JAPANESE_THEME.waterShallow) },
      uDeep: { value: new THREE.Color(JAPANESE_THEME.waterDeep) },
    }),
    [],
  );

  const wfUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uFlow: { value: 0 },
      uShallow: { value: new THREE.Color(JAPANESE_THEME.waterShallow) },
    }),
    [],
  );

  const pondBaseY = useMemo(() => groundHeightAt(POND_CENTER[0], POND_CENTER[1]), []);
  const wfY = useMemo(() => groundHeightAt(WATERFALL_POS[0], WATERFALL_POS[1]), []);
  const hasStep3Reward = completedSteps >= 3;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() * (reducedMotion ? 0.35 : 1);
    const g = computeGardenGrowth(growthRef.current);

    mainUniforms.uTime.value = t;
    mainUniforms.uFlow.value = g.streamFlow;
    tribUniforms.uTime.value = t * 1.1;
    tribUniforms.uFlow.value = g.tributaryFlow;
    wfUniforms.uTime.value = t;
    wfUniforms.uFlow.value = g.waterfallFlow;

    if (pondSurfRef.current) {
      const fill = g.pondFill;
      pondSurfRef.current.visible = fill > 0.01;
      const sx = POND_RX * (0.3 + fill * 0.78);
      const sz = POND_RZ * (0.3 + fill * 0.78);
      pondSurfRef.current.scale.set(sx, sz, 1);
      pondSurfRef.current.position.y = pondBaseY + 0.12 + fill * 0.28;
    }

    if (foamRef.current) {
      foamRef.current.visible = g.waterfallFlow > 0.3;
      const pulse = 0.88 + Math.sin(t * 3.8) * 0.14;
      foamRef.current.scale.set(0.95 * pulse * g.waterfallFlow, 0.68 * pulse * g.waterfallFlow, 1);
    }

    if (lotusGroupRef.current) {
      const fill = g.pondFill;
      lotusGroupRef.current.position.y = pondBaseY + 0.135 + fill * 0.28;
      lotusGroupRef.current.visible = fill > 0.12;
      lotusGroupRef.current.scale.setScalar(Math.max(0.01, Math.min(1, fill * 1.15)));
    }

    if (rewardLotusRef.current) {
      rewardLotusRef.current.visible = hasStep3Reward;
      if (hasStep3Reward) {
        const glow = 0.96 + Math.sin(t * 2.2) * 0.04;
        rewardLotusRef.current.scale.setScalar(glow);
      }
    }
  });

  const pondSurfaceY = pondBaseY + 0.4;

  return (
    <group name="water-and-streams">
      <mesh geometry={geos.mainStream}>
        <shaderMaterial
          uniforms={mainUniforms}
          vertexShader={STREAM_VERTEX}
          fragmentShader={STREAM_FRAGMENT}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      <mesh geometry={geos.tribStream}>
        <shaderMaterial
          uniforms={tribUniforms}
          vertexShader={STREAM_VERTEX}
          fragmentShader={STREAM_FRAGMENT}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      <mesh
        geometry={geos.waterfall}
        position={[WATERFALL_POS[0], wfY + 1.18, WATERFALL_POS[1] + 0.82]}
        rotation={[-0.24, -0.02, 0]}
      >
        <shaderMaterial
          uniforms={wfUniforms}
          vertexShader={STREAM_VERTEX}
          fragmentShader={WATERFALL_FRAGMENT}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      <mesh
        ref={foamRef}
        position={[WATERFALL_POS[0], wfY + 0.26, WATERFALL_POS[1] + 1.25]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <circleGeometry args={[1.08, 22]} />
        <meshBasicMaterial color="#F2FAFB" transparent opacity={0.86} depthWrite={false} />
      </mesh>

      <mesh
        ref={pondSurfRef}
        position={[POND_CENTER[0], pondBaseY + 0.06, POND_CENTER[1]]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <circleGeometry args={[1, 32]} />
        <meshPhysicalMaterial
          color={JAPANESE_THEME.waterShallow}
          roughness={0.12}
          metalness={0.08}
          clearcoat={0.92}
          clearcoatRoughness={0.1}
          transparent
          opacity={0.92}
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

      {/* Focus Path Step 3 visual reward: radiant golden lotus ring around pond shore */}
      <group ref={rewardLotusRef} position={[POND_CENTER[0], pondSurfaceY + 0.04, POND_CENTER[1]]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[POND_RX * 0.96, POND_RZ * 0.92, 1]}>
          <ringGeometry args={[0.84, 0.98, 42]} />
          <meshBasicMaterial color="#FFE48A" transparent opacity={0.88} depthWrite={false} />
        </mesh>
        {[0, 1, 2, 3, 4].map((idx) => {
          const a = (idx / 5) * Math.PI * 2 + 0.4;
          const rx = Math.cos(a) * (POND_RX * 0.78);
          const rz = Math.sin(a) * (POND_RZ * 0.76);
          return (
            <group key={`rl-${idx}`} position={[rx, 0.015, rz]}>
              {[0, 1, 2, 3, 4, 5].map((p) => (
                <mesh
                  key={p}
                  geometry={geos.lotusPetal}
                  rotation={[1.05, (p / 6) * Math.PI * 2, 0]}
                  scale={[1.45, 1.38, 1.38]}
                >
                  <meshStandardMaterial
                    color="#FFF0BC"
                    emissive="#FFC74D"
                    emissiveIntensity={0.88}
                    roughness={0.32}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              ))}
              <mesh position={[0, 0.04, 0]}>
                <sphereGeometry args={[0.048, 8, 6]} />
                <meshStandardMaterial color="#FFF6D1" emissive="#FFD25A" emissiveIntensity={1.2} />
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
