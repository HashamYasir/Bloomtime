import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QualityTier } from '../utils/detectSoftwareGl';
import { JAPANESE_THEME } from '../utils/japaneseTheme';
import { computeGardenGrowth, computePlantProgress } from '../utils/growthMath';
import { createDriftingPetalGeometry } from './geometries';
import { POND_CENTER, PlantPlacement, TORII_ANCHOR, groundHeightAt } from './terrain';

interface EcosystemProps {
  plants: PlantPlacement[];
  growthRef: React.MutableRefObject<number>;
  pollinationPulsesRef: React.MutableRefObject<Map<number, number>>;
  reducedMotion: boolean;
  quality: QualityTier;
}

const BURST_POOL = 24;
const _dummy = new THREE.Object3D();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _bloomedPool: PlantPlacement[] = [];

interface PollenBurstParticle {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

function ButterflyActor({
  color,
  plants,
  growthRef,
  pollinationPulsesRef,
  triggerBurst,
  index,
  reducedMotion,
}: {
  color: string;
  plants: PlantPlacement[];
  growthRef: React.MutableRefObject<number>;
  pollinationPulsesRef: React.MutableRefObject<Map<number, number>>;
  triggerBurst: (x: number, y: number, z: number) => void;
  index: number;
  reducedMotion: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const leftRef = useRef<THREE.Mesh>(null);
  const rightRef = useRef<THREE.Mesh>(null);

  const navRef = useRef({
    targetPlantId: -1,
    nextSwitchTime: index * 1.4 + 0.5,
    landed: false,
    fromX: -4 + index * 3,
    fromY: 2.2,
    fromZ: -1.5,
    toX: 0,
    toY: 1.4,
    toZ: 0,
    flightStart: 0,
    flightDur: 3.2,
  });

  const wingGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(0.11, 0.14, 0.21, 0.05);
    s.quadraticCurveTo(0.22, -0.02, 0.12, -0.08);
    s.quadraticCurveTo(0.16, -0.17, 0.06, -0.19);
    s.quadraticCurveTo(0, -0.12, 0, 0);
    const geo = new THREE.ShapeGeometry(s, 10);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }, []);

  useEffect(() => () => wingGeo.dispose(), [wingGeo]);

  useFrame(({ clock }) => {
    const grp = grpRef.current;
    if (!grp) return;
    const g = computeGardenGrowth(growthRef.current);
    const vis = g.butterflyActivity;
    if (vis <= 0.02) {
      grp.visible = false;
      return;
    }
    grp.visible = true;
    const t = clock.getElapsedTime();
    const nav = navRef.current;

    if (t >= nav.nextSwitchTime) {
      _bloomedPool.length = 0;
      for (let i = 0; i < plants.length; i++) {
        const pl = plants[i];
        if (computePlantProgress(growthRef.current, pl.emergeStart, pl.emergeEnd).bloom > 0.35) {
          _bloomedPool.push(pl);
        }
      }
      if (nav.landed) {
        nav.landed = false;
        nav.fromX = grp.position.x;
        nav.fromY = grp.position.y;
        nav.fromZ = grp.position.z;
        if (_bloomedPool.length > 0) {
          const next = _bloomedPool[(Math.floor(t * 7) + index * 5) % _bloomedPool.length];
          nav.targetPlantId = next.id;
          nav.toX = next.x;
          nav.toY = next.y + next.height * next.scale + 0.14;
          nav.toZ = next.z;
        } else {
          nav.targetPlantId = -1;
          nav.toX = Math.sin(t + index * 2) * 2.8;
          nav.toY = 1.2 + (index % 2) * 0.45;
          nav.toZ = Math.cos(t * 0.8 + index) * 1.8;
        }
        nav.flightStart = t;
        nav.flightDur = reducedMotion ? 4.8 : 2.6 + (index % 2) * 0.7;
        nav.nextSwitchTime = t + nav.flightDur;
      } else {
        nav.landed = true;
        nav.nextSwitchTime = t + 1.5 + (index % 2) * 0.6;
        if (nav.targetPlantId >= 0) {
          pollinationPulsesRef.current.set(nav.targetPlantId, t);
          triggerBurst(nav.toX, nav.toY, nav.toZ);
        }
      }
    }

    if (nav.landed) {
      grp.position.set(nav.toX, nav.toY + Math.sin(t * 3.2 + index) * 0.02, nav.toZ);
    } else {
      const u = THREE.MathUtils.clamp((t - nav.flightStart) / nav.flightDur, 0, 1);
      const ease = u * u * (3 - 2 * u);
      const arcLift = Math.sin(u * Math.PI) * (0.75 + (index % 2) * 0.25);
      const wobbleX = Math.sin(u * Math.PI * 3 + index) * 0.26 * Math.sin(u * Math.PI);
      const x = THREE.MathUtils.lerp(nav.fromX, nav.toX, ease) + wobbleX;
      const y = THREE.MathUtils.lerp(nav.fromY, nav.toY, ease) + arcLift;
      const z = THREE.MathUtils.lerp(nav.fromZ, nav.toZ, ease);

      _vA.set(x - grp.position.x, 0, z - grp.position.z);
      if (_vA.lengthSq() > 0.00001) {
        grp.rotation.y = Math.atan2(_vA.x, _vA.z);
      }
      grp.position.set(x, y, z);
    }

    grp.scale.setScalar(0.78 + vis * 0.28);
    const flapSpeed = nav.landed ? 2.4 : reducedMotion ? 6.0 : 12.5;
    const flapAmp = nav.landed ? 0.35 : 0.72;
    const flap = Math.sin(t * flapSpeed + index * 2) * flapAmp + 0.22;
    if (leftRef.current) leftRef.current.rotation.z = flap;
    if (rightRef.current) rightRef.current.rotation.z = -flap;
  });

  return (
    <group ref={grpRef} position={[-3 + index * 2.5, 1.5, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <capsuleGeometry args={[0.015, 0.085, 4, 6]} />
        <meshStandardMaterial color="#4A3F38" roughness={0.78} />
      </mesh>
      <mesh ref={leftRef} geometry={wingGeo} position={[0.01, 0, 0]}>
        <meshStandardMaterial color={color} roughness={0.44} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={rightRef} geometry={wingGeo} position={[-0.01, 0, 0]} scale={[-1, 1, 1]}>
        <meshStandardMaterial color={color} roughness={0.44} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function BeeActor({
  plants,
  growthRef,
  pollinationPulsesRef,
  triggerBurst,
  index,
  reducedMotion,
}: {
  plants: PlantPlacement[];
  growthRef: React.MutableRefObject<number>;
  pollinationPulsesRef: React.MutableRefObject<Map<number, number>>;
  triggerBurst: (x: number, y: number, z: number) => void;
  index: number;
  reducedMotion: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const wLRef = useRef<THREE.Mesh>(null);
  const wRRef = useRef<THREE.Mesh>(null);
  const navRef = useRef({
    plantId: -1,
    switchAt: index * 1.1 + 0.8,
    hovering: false,
    x0: 2.5 - index * 2.2,
    y0: 1.4,
    z0: -1,
    x1: 0,
    y1: 1,
    z1: 0,
    start: 0,
    dur: 2.2,
  });

  useFrame(({ clock }) => {
    const grp = grpRef.current;
    if (!grp) return;
    const g = computeGardenGrowth(growthRef.current);
    if (g.beeActivity <= 0.02) {
      grp.visible = false;
      return;
    }
    grp.visible = true;
    const t = clock.getElapsedTime();
    const nav = navRef.current;

    if (t >= nav.switchAt) {
      _bloomedPool.length = 0;
      for (let i = 0; i < plants.length; i++) {
        const pl = plants[i];
        if (computePlantProgress(growthRef.current, pl.emergeStart, pl.emergeEnd).bloom > 0.45) {
          _bloomedPool.push(pl);
        }
      }
      if (nav.hovering) {
        nav.hovering = false;
        nav.x0 = grp.position.x;
        nav.y0 = grp.position.y;
        nav.z0 = grp.position.z;
        if (_bloomedPool.length > 0) {
          const target = _bloomedPool[(Math.floor(t * 5) + index * 7) % _bloomedPool.length];
          nav.plantId = target.id;
          nav.x1 = target.x;
          nav.y1 = target.y + target.height * target.scale + 0.16;
          nav.z1 = target.z;
        }
        nav.start = t;
        nav.dur = reducedMotion ? 3.8 : 1.9 + (index % 2) * 0.4;
        nav.switchAt = t + nav.dur;
      } else {
        nav.hovering = true;
        nav.switchAt = t + 1.45;
        if (nav.plantId >= 0) {
          pollinationPulsesRef.current.set(nav.plantId, t);
          triggerBurst(nav.x1, nav.y1, nav.z1);
        }
      }
    }

    if (nav.hovering) {
      grp.position.set(
        nav.x1 + Math.sin(t * 6.5 + index) * 0.06,
        nav.y1 + Math.cos(t * 8 + index) * 0.04,
        nav.z1 + Math.cos(t * 6.1 + index) * 0.06,
      );
    } else {
      const u = THREE.MathUtils.clamp((t - nav.start) / nav.dur, 0, 1);
      const ease = u * u * (3 - 2 * u);
      const nx = THREE.MathUtils.lerp(nav.x0, nav.x1, ease);
      const ny = THREE.MathUtils.lerp(nav.y0, nav.y1, ease) + Math.sin(u * Math.PI) * 0.42;
      const nz = THREE.MathUtils.lerp(nav.z0, nav.z1, ease);
      _vB.set(nx - grp.position.x, 0, nz - grp.position.z);
      if (_vB.lengthSq() > 0.00001) {
        grp.rotation.y = Math.atan2(_vB.x, _vB.z);
      }
      grp.position.set(nx, ny, nz);
    }

    grp.scale.setScalar(0.85 * Math.min(1, g.beeActivity * 1.2));
    const flutter = Math.sin(t * (reducedMotion ? 10 : 38) + index) * 0.55 + 0.25;
    if (wLRef.current) wLRef.current.rotation.z = flutter;
    if (wRRef.current) wRRef.current.rotation.z = -flutter;
  });

  return (
    <group ref={grpRef} position={[1.5, 1.3, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <capsuleGeometry args={[0.036, 0.055, 4, 8]} />
        <meshStandardMaterial color="#E6BA4D" roughness={0.58} />
      </mesh>
      <mesh position={[0, 0, -0.015]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.037, 0.037, 0.022, 8]} />
        <meshStandardMaterial color="#3A2E25" roughness={0.78} />
      </mesh>
      <mesh position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.037, 0.037, 0.02, 8]} />
        <meshStandardMaterial color="#3A2E25" roughness={0.78} />
      </mesh>
      <mesh ref={wLRef} position={[0.04, 0.028, 0.01]} rotation={[-0.1, 0.2, 0.2]}>
        <circleGeometry args={[0.048, 8]} />
        <meshBasicMaterial color="#FAF8F0" transparent opacity={0.7} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={wRRef} position={[-0.04, 0.028, 0.01]} rotation={[-0.1, -0.2, -0.2]}>
        <circleGeometry args={[0.048, 8]} />
        <meshBasicMaterial color="#FAF8F0" transparent opacity={0.7} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function DragonflyActor({
  index,
  growthRef,
  reducedMotion,
}: {
  index: number;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const w1Ref = useRef<THREE.Mesh>(null);
  const w2Ref = useRef<THREE.Mesh>(null);
  const bodyColors = ['#48A5A8', '#5E8ED1', '#6BB59A'];

  useFrame(({ clock }) => {
    const grp = grpRef.current;
    if (!grp) return;
    const g = computeGardenGrowth(growthRef.current);
    if (g.dragonflyActivity <= 0.04) {
      grp.visible = false;
      return;
    }
    grp.visible = true;
    const t = clock.getElapsedTime() * (reducedMotion ? 0.35 : 0.95) + index * 2.3;
    const rx = 1.45 + (index % 2) * 0.45;
    const rz = 0.95 + (index % 3) * 0.18;
    const x = POND_CENTER[0] + Math.sin(t * 0.85) * rx;
    const z = POND_CENTER[1] - 0.35 + Math.sin(t * 1.7) * rz * 0.65;
    const y = 0.56 + Math.sin(t * 2.4 + index) * 0.16 + (index % 2) * 0.15;

    _vA.set(x - grp.position.x, 0, z - grp.position.z);
    if (_vA.lengthSq() > 0.00001) {
      grp.rotation.y = Math.atan2(_vA.x, _vA.z);
    }
    grp.position.set(x, y, z);
    grp.scale.setScalar(0.85 * Math.min(1, g.dragonflyActivity * 1.25));

    const flutter = Math.sin(clock.getElapsedTime() * (reducedMotion ? 10 : 42) + index) * 0.35;
    if (w1Ref.current) w1Ref.current.rotation.z = flutter;
    if (w2Ref.current) w2Ref.current.rotation.z = -flutter;
  });

  return (
    <group ref={grpRef} position={[POND_CENTER[0], 0.65, POND_CENTER[1]]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.011, 0.006, 0.24, 6]} />
        <meshStandardMaterial color={bodyColors[index % bodyColors.length]} roughness={0.35} metalness={0.3} />
      </mesh>
      <mesh ref={w1Ref} position={[0.09, 0.014, 0.04]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.18, 0.048]} />
        <meshBasicMaterial color="#EEF7F8" transparent opacity={0.62} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={w2Ref} position={[-0.09, 0.014, 0.04]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.18, 0.048]} />
        <meshBasicMaterial color="#EEF7F8" transparent opacity={0.62} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function PerchedBirds({
  growthRef,
  reducedMotion,
}: {
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}) {
  const b1Ref = useRef<THREE.Group>(null);
  const b2Ref = useRef<THREE.Group>(null);

  const toriiY = useMemo(() => groundHeightAt(TORII_ANCHOR.x, TORII_ANCHOR.z), []);
  const sakuraY = useMemo(() => groundHeightAt(-4.25, -2.1), []);

  useFrame(({ clock }) => {
    const g = computeGardenGrowth(growthRef.current);
    const vis = g.birdActivity > 0.08;
    const t = clock.getElapsedTime();
    const scale = vis ? Math.min(1, g.birdActivity * 1.35) : 0.001;

    if (b1Ref.current) {
      b1Ref.current.visible = vis;
      b1Ref.current.scale.setScalar(scale);
      b1Ref.current.rotation.y = 0.65 + (reducedMotion ? 0 : Math.sin(t * 0.9) * 0.25);
    }
    if (b2Ref.current) {
      b2Ref.current.visible = vis;
      b2Ref.current.scale.setScalar(scale);
      b2Ref.current.rotation.y = -0.8 + (reducedMotion ? 0 : Math.sin(t * 0.7 + 1.8) * 0.22);
    }
  });

  const renderBird = (bodyColor: string, bellyColor: string) => (
    <>
      <mesh rotation={[0.35, 0, 0]}>
        <sphereGeometry args={[0.075, 8, 7]} />
        <meshStandardMaterial color={bodyColor} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.065, 0.048]}>
        <sphereGeometry args={[0.048, 8, 7]} />
        <meshStandardMaterial color={bodyColor} roughness={0.78} />
      </mesh>
      <mesh position={[0, -0.015, 0.028]}>
        <sphereGeometry args={[0.056, 7, 6]} />
        <meshStandardMaterial color={bellyColor} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.062, 0.095]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.016, 0.042, 6]} />
        <meshStandardMaterial color="#D9A84E" roughness={0.5} />
      </mesh>
      <mesh position={[0, -0.02, -0.088]} rotation={[-0.45, 0, 0]}>
        <boxGeometry args={[0.042, 0.015, 0.12]} />
        <meshStandardMaterial color={bodyColor} roughness={0.8} />
      </mesh>
    </>
  );

  return (
    <group name="perched-birds">
      <group ref={b1Ref} position={[TORII_ANCHOR.x + 0.52, toriiY + 2.1, TORII_ANCHOR.z + 0.08]}>
        {renderBird('#7A6252', '#EFE8DC')}
      </group>
      <group ref={b2Ref} position={[-3.9, sakuraY + 1.9, -2.05]}>
        {renderBird('#6A7E8A', '#F2EEE6')}
      </group>
    </group>
  );
}

function DistantBirds({
  growthRef,
  reducedMotion,
}: {
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const birds = useMemo(
    () => [
      { ox: 0, oy: 0.15, oz: 0 },
      { ox: -0.9, oy: -0.1, oz: 0.4 },
      { ox: -1.65, oy: 0.22, oz: -0.3 },
    ],
    [],
  );

  useFrame(({ clock }) => {
    if (!grpRef.current) return;
    const g = computeGardenGrowth(growthRef.current);
    if (g.birdActivity <= 0.05) {
      grpRef.current.visible = false;
      return;
    }
    grpRef.current.visible = true;
    const t = clock.getElapsedTime();
    const speed = reducedMotion ? 0.28 : 0.68;
    const cycle = ((t * speed) % 34) - 17;
    grpRef.current.position.set(cycle, 6.2 + Math.sin(t * 0.4) * 0.35, -16.5);
  });

  return (
    <group ref={grpRef}>
      {birds.map((b, i) => (
        <group key={i} position={[b.ox, b.oy, b.oz]} scale={0.72}>
          <mesh rotation={[0, 0, 0.32]} position={[-0.18, 0, 0]}>
            <boxGeometry args={[0.42, 0.035, 0.08]} />
            <meshBasicMaterial color="#6A786D" transparent opacity={0.55} />
          </mesh>
          <mesh rotation={[0, 0, -0.32]} position={[0.18, 0, 0]}>
            <boxGeometry args={[0.42, 0.035, 0.08]} />
            <meshBasicMaterial color="#6A786D" transparent opacity={0.55} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Full living Japanese sanctuary ecosystem: seamless sky gradient dome, butterflies,
 * bees with pollination bursts, iridescent dragonflies over water, glowing twilight
 * fireflies, perched garden birds, drifting notched sakura petals, and distant birds.
 */
export function Ecosystem({
  plants,
  growthRef,
  pollinationPulsesRef,
  reducedMotion,
  quality,
}: EcosystemProps) {
  const skyMatRef = useRef<THREE.ShaderMaterial>(null);
  const pollenRef = useRef<THREE.InstancedMesh>(null);
  const petalsRef = useRef<THREE.InstancedMesh>(null);
  const fireflyRef = useRef<THREE.InstancedMesh>(null);
  const fireflyMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const burstsRef = useRef<THREE.InstancedMesh>(null);

  const pollenCount = quality === 'low' ? 18 : quality === 'medium' ? 28 : 38;
  const petalCount = quality === 'low' ? 26 : quality === 'medium' ? 42 : 58;
  const fireflyCount = quality === 'low' ? 16 : quality === 'medium' ? 24 : 34;

  const petalGeo = useMemo(() => createDriftingPetalGeometry(), []);
  useEffect(() => () => petalGeo.dispose(), [petalGeo]);

  const burstPoolRef = useRef<PollenBurstParticle[]>(
    Array.from({ length: BURST_POOL }, () => ({
      active: false,
      age: 0,
      maxAge: 0.9,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
    })),
  );
  const burstCursorRef = useRef(0);

  const triggerBurst = useMemo(
    () => (x: number, y: number, z: number) => {
      const pool = burstPoolRef.current;
      for (let i = 0; i < 4; i++) {
        const p = pool[burstCursorRef.current % BURST_POOL];
        burstCursorRef.current++;
        const a = (i / 4) * Math.PI * 2 + Math.random() * 0.8;
        p.active = true;
        p.age = 0;
        p.maxAge = 0.8 + Math.random() * 0.35;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = Math.cos(a) * (0.28 + Math.random() * 0.22);
        p.vy = 0.38 + Math.random() * 0.25;
        p.vz = Math.sin(a) * (0.28 + Math.random() * 0.22);
      }
    },
    [],
  );

  const pollenSeeds = useMemo(
    () =>
      Array.from({ length: pollenCount }, (_, i) => ({
        x: (((i * 47) % 100) / 100 - 0.5) * 11.5,
        z: (((i * 61) % 100) / 100 - 0.5) * 8.2 - 1.2,
        y: 0.45 + (((i * 31) % 100) / 100) * 2.8,
        speed: 0.2 + (((i * 19) % 100) / 100) * 0.22,
        phase: i * 1.15,
        size: 0.022 + (i % 5) * 0.005,
      })),
    [pollenCount],
  );

  const petalSeeds = useMemo(
    () =>
      Array.from({ length: petalCount }, (_, i) => ({
        x: (((i * 73) % 100) / 100 - 0.5) * 14.5,
        z: (((i * 37) % 100) / 100 - 0.5) * 10.5 - 1.4,
        yOff: (((i * 29) % 100) / 100) * 5.2,
        speed: 0.32 + (i % 6) * 0.06,
        phase: i * 0.85,
      })),
    [petalCount],
  );

  const fireflySeeds = useMemo(
    () =>
      Array.from({ length: fireflyCount }, (_, i) => {
        const cluster = i % 3;
        const cx = cluster === 0 ? POND_CENTER[0] : cluster === 1 ? -3.4 : 0.4;
        const cz = cluster === 0 ? POND_CENTER[1] : cluster === 1 ? -0.8 : -3.4;
        return {
          x: cx + (((i * 53) % 100) / 100 - 0.5) * 4.4,
          z: cz + (((i * 41) % 100) / 100 - 0.5) * 3.4,
          y: 0.48 + (((i * 23) % 100) / 100) * 1.7,
          phase: i * 1.37,
          speed: 0.65 + (i % 5) * 0.14,
        };
      }),
    [fireflyCount],
  );

  const skyUniforms = useMemo(
    () => ({
      uTopColor: { value: new THREE.Color(JAPANESE_THEME.skyTopMorning) },
      uBottomColor: { value: new THREE.Color(JAPANESE_THEME.skyBottomMorning) },
      uWarmGlow: { value: new THREE.Color('#F5DCAC') },
      uWarmth: { value: 0 },
    }),
    [],
  );

  const topM = useMemo(() => new THREE.Color(JAPANESE_THEME.skyTopMorning), []);
  const topB = useMemo(() => new THREE.Color(JAPANESE_THEME.skyTopBloom), []);
  const botM = useMemo(() => new THREE.Color(JAPANESE_THEME.skyBottomMorning), []);
  const botB = useMemo(() => new THREE.Color(JAPANESE_THEME.skyBottomBloom), []);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const g = computeGardenGrowth(growthRef.current);

    if (skyMatRef.current) {
      skyMatRef.current.uniforms.uTopColor.value.copy(topM).lerp(topB, g.sunWarmth);
      skyMatRef.current.uniforms.uBottomColor.value.copy(botM).lerp(botB, g.sunWarmth);
      skyMatRef.current.uniforms.uWarmth.value = g.sunWarmth;
    }

    if (pollenRef.current) {
      const act = g.atmosphereActivity;
      for (let idx = 0; idx < pollenSeeds.length; idx++) {
        const p = pollenSeeds[idx];
        const y = p.y + Math.sin(t * p.speed + p.phase) * 0.25;
        const x = p.x + Math.cos(t * p.speed * 0.7 + p.phase) * 0.22;
        const z = p.z + Math.sin(t * p.speed * 0.6 + p.phase) * 0.18;
        _dummy.position.set(x, y, z);
        _dummy.scale.setScalar(Math.max(0.0001, p.size * act));
        _dummy.updateMatrix();
        pollenRef.current.setMatrixAt(idx, _dummy.matrix);
      }
      pollenRef.current.instanceMatrix.needsUpdate = true;
    }

    if (petalsRef.current) {
      const act = 0.45 + g.atmosphereActivity * 0.62;
      for (let idx = 0; idx < petalSeeds.length; idx++) {
        const pt = petalSeeds[idx];
        const fall = (((pt.yOff - t * pt.speed * (reducedMotion ? 0.35 : 1)) % 5.2) + 5.2) % 5.2;
        const swayX = Math.sin(t * 0.9 + pt.phase) * 0.5;
        _dummy.position.set(pt.x + swayX, fall + 0.1, pt.z + Math.cos(t * 0.7 + pt.phase) * 0.32);
        _dummy.rotation.set(t * 0.9 + pt.phase, t * 0.6, Math.sin(t + pt.phase) * 0.8);
        _dummy.scale.setScalar(0.078 * act);
        _dummy.updateMatrix();
        petalsRef.current.setMatrixAt(idx, _dummy.matrix);
      }
      petalsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (fireflyRef.current && fireflyMatRef.current) {
      const ff = g.fireflyActivity;
      fireflyMatRef.current.opacity = ff * 0.92;
      fireflyRef.current.visible = ff > 0.03;
      if (ff > 0.03) {
        for (let idx = 0; idx < fireflySeeds.length; idx++) {
          const f = fireflySeeds[idx];
          const pulse = 0.55 + Math.sin(t * 2.8 + f.phase) * 0.45;
          const x = f.x + Math.sin(t * f.speed * 0.5 + f.phase) * 0.36;
          const y = f.y + Math.cos(t * f.speed * 0.7 + f.phase) * 0.22;
          const z = f.z + Math.sin(t * f.speed * 0.4 + f.phase * 1.3) * 0.3;
          _dummy.position.set(x, y, z);
          _dummy.scale.setScalar(Math.max(0.0001, 0.038 * ff * pulse));
          _dummy.updateMatrix();
          fireflyRef.current.setMatrixAt(idx, _dummy.matrix);
        }
        fireflyRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    if (burstsRef.current) {
      const pool = burstPoolRef.current;
      for (let i = 0; i < BURST_POOL; i++) {
        const p = pool[i];
        if (!p.active) {
          _dummy.position.set(0, -10, 0);
          _dummy.scale.setScalar(0.0001);
        } else {
          p.age += dt;
          if (p.age >= p.maxAge) {
            p.active = false;
            _dummy.scale.setScalar(0.0001);
          } else {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
            p.vy -= 0.42 * dt;
            const fade = 1 - p.age / p.maxAge;
            _dummy.position.set(p.x, p.y, p.z);
            _dummy.scale.setScalar(0.036 * fade);
          }
        }
        _dummy.updateMatrix();
        burstsRef.current.setMatrixAt(i, _dummy.matrix);
      }
      burstsRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="garden-ecosystem">
      <mesh scale={[-1, 1, 1]}>
        <sphereGeometry args={[60, 24, 16]} />
        <shaderMaterial
          ref={skyMatRef}
          uniforms={skyUniforms}
          side={THREE.BackSide}
          depthWrite={false}
          vertexShader={`
            varying vec3 vWorldPos;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorldPos = wp.xyz;
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `}
          fragmentShader={`
            uniform vec3 uTopColor;
            uniform vec3 uBottomColor;
            uniform vec3 uWarmGlow;
            uniform float uWarmth;
            varying vec3 vWorldPos;
            void main() {
              float h = normalize(vWorldPos).y;
              float mixVal = smoothstep(-0.08, 0.65, h);
              vec3 col = mix(uBottomColor, uTopColor, mixVal);
              float sunDir = max(0.0, dot(normalize(vWorldPos), normalize(vec3(0.45, 0.32, -0.82))));
              col += uWarmGlow * pow(sunDir, 5.0) * (0.14 + uWarmth * 0.22);
              gl_FragColor = vec4(col, 1.0);
            }
          `}
        />
      </mesh>

      <instancedMesh ref={pollenRef} args={[undefined, undefined, pollenCount]} frustumCulled={false}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshBasicMaterial color="#F7E6A4" transparent opacity={0.76} depthWrite={false} />
      </instancedMesh>

      <instancedMesh ref={fireflyRef} args={[undefined, undefined, fireflyCount]} frustumCulled={false}>
        <sphereGeometry args={[1, 7, 6]} />
        <meshBasicMaterial ref={fireflyMatRef} color="#FFE88D" transparent opacity={0} depthWrite={false} />
      </instancedMesh>

      <instancedMesh ref={burstsRef} args={[undefined, undefined, BURST_POOL]} frustumCulled={false}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshBasicMaterial color="#FBE89E" transparent opacity={0.85} depthWrite={false} />
      </instancedMesh>

      {/* Delicate notched drifting sakura petals */}
      <instancedMesh ref={petalsRef} args={[petalGeo, undefined, petalCount]} frustumCulled={false}>
        <meshBasicMaterial
          color={JAPANESE_THEME.petalDriftColor}
          transparent
          opacity={0.92}
          side={THREE.DoubleSide}
        />
      </instancedMesh>

      {JAPANESE_THEME.butterflyColors.map((col, idx) => (
        <ButterflyActor
          key={`bf-${idx}`}
          color={col}
          plants={plants}
          growthRef={growthRef}
          pollinationPulsesRef={pollinationPulsesRef}
          triggerBurst={triggerBurst}
          index={idx}
          reducedMotion={reducedMotion}
        />
      ))}

      {[0, 1, 2].map((idx) => (
        <BeeActor
          key={`bee-${idx}`}
          plants={plants}
          growthRef={growthRef}
          pollinationPulsesRef={pollinationPulsesRef}
          triggerBurst={triggerBurst}
          index={idx}
          reducedMotion={reducedMotion}
        />
      ))}

      {[0, 1, 2].map((idx) => (
        <DragonflyActor key={`df-${idx}`} index={idx} growthRef={growthRef} reducedMotion={reducedMotion} />
      ))}

      <PerchedBirds growthRef={growthRef} reducedMotion={reducedMotion} />
      <DistantBirds growthRef={growthRef} reducedMotion={reducedMotion} />
    </group>
  );
}
