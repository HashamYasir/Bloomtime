import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  HERO_TREE_ANCHORS,
  LANTERN_SPOTS,
  POND_CENTER,
  STEPPING_STONES,
} from './layout';
import { groundHeightAt } from './terrain';
import { buildGardenKeepsakes } from './keepsakes';

interface GardenEventsProps {
  gardenSeed: number;
  completedCount: number;
  step1Done: boolean;
  step2Done: boolean;
  step3Done: boolean;
  growthRef: React.MutableRefObject<number>;
  finaleTimeRef: React.MutableRefObject<number>;
  elapsedSecRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

interface RippleState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  duration: number;
  maxScale: number;
  color: string;
}

const MAX_RIPPLES = 8;
const MAX_BURST_PETALS = 96;
const _dummy = new THREE.Object3D();

/**
 * In-world milestone moments (25% lantern ignition, 50% pond shimmer ripple,
 * 75% sakura puff), Focus Path stone completion ripples, 6.5s completion finale
 * petal celebration, and persistent deterministic keepsakes from completed sessions.
 */
export function GardenEvents({
  gardenSeed,
  completedCount,
  step1Done,
  step2Done,
  step3Done,
  growthRef,
  finaleTimeRef,
  elapsedSecRef,
  reducedMotion,
}: GardenEventsProps) {
  const prevProgressRef = useRef<number>(growthRef.current);
  const prevFlagsRef = useRef<[boolean, boolean, boolean]>([step1Done, step2Done, step3Done]);
  const firedMilestonesRef = useRef<{ m25: boolean; m50: boolean; m75: boolean }>({
    m25: growthRef.current >= 0.25,
    m50: growthRef.current >= 0.5,
    m75: growthRef.current >= 0.75,
  });
  const finalePulseRef = useRef<{ p0: boolean; p1: boolean; p2: boolean; p3: boolean; p4: boolean; burst: boolean }>({
    p0: false,
    p1: false,
    p2: false,
    p3: false,
    p4: false,
    burst: false,
  });

  // Expanding horizontal light/ripple rings
  const rippleMeshesRef = useRef<(THREE.Mesh | null)[]>([]);
  const rippleMatsRef = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const ripplesRef = useRef<RippleState[]>(
    Array.from({ length: MAX_RIPPLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      age: 0,
      duration: 2.8,
      maxScale: 2.4,
      color: '#FFD994',
    })),
  );
  const nextRippleIdxRef = useRef(0);

  // Burst petals for 75% milestone & completion finale
  const petalsMeshRef = useRef<THREE.InstancedMesh>(null);
  const petalData = useMemo(
    () =>
      Array.from({ length: MAX_BURST_PETALS }, () => ({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        age: 0,
        life: 3.4,
        scale: 0.08,
      })),
    [],
  );

  const ringGeo = useMemo(() => new THREE.RingGeometry(0.68, 0.92, 48), []);
  const petalGeo = useMemo(() => new THREE.CircleGeometry(0.085, 6), []);
  const miniLanternGeo = useMemo(
    () => ({
      base: new THREE.CylinderGeometry(0.09, 0.12, 0.1, 6),
      post: new THREE.CylinderGeometry(0.045, 0.055, 0.22, 6),
      box: new THREE.CylinderGeometry(0.075, 0.075, 0.12, 6),
      roof: new THREE.ConeGeometry(0.16, 0.11, 6),
    }),
    [],
  );
  const keepsakeGeos = useMemo(
    () => ({
      shrubA: new THREE.DodecahedronGeometry(0.17, 1),
      shrubB: new THREE.DodecahedronGeometry(0.11, 1),
      shrubBerry: new THREE.SphereGeometry(0.045, 7, 7),
      flowerLeaf: new THREE.SphereGeometry(0.065, 7, 7),
      flowerA: new THREE.DodecahedronGeometry(0.055, 0),
      flowerB: new THREE.DodecahedronGeometry(0.042, 0),
    }),
    [],
  );
  const keepsakeMats = useMemo(
    () => ({
      stoneBase: new THREE.MeshStandardMaterial({ color: '#8E8B82', roughness: 0.92 }),
      stonePost: new THREE.MeshStandardMaterial({ color: '#9A968D', roughness: 0.9 }),
      stoneRoof: new THREE.MeshStandardMaterial({ color: '#7C7A74', roughness: 0.92 }),
      lanternGlow: new THREE.MeshStandardMaterial({
        color: '#FFE0A6',
        emissive: '#FFB957',
        emissiveIntensity: 0.85,
        roughness: 0.5,
        toneMapped: false,
      }),
      shrubDark: new THREE.MeshStandardMaterial({ color: '#587A4E', roughness: 0.86 }),
      shrubLight: new THREE.MeshStandardMaterial({ color: '#678A5B', roughness: 0.86 }),
      flowerLeaf: new THREE.MeshStandardMaterial({ color: '#5B7C50', roughness: 0.88 }),
      byColor: new Map<string, { berry: THREE.MeshStandardMaterial; flower: THREE.MeshStandardMaterial }>(),
    }),
    [],
  );
  const hasActivePetalsRef = useRef(false);

  useEffect(() => {
    const inst = petalsMeshRef.current;
    if (!inst) return;
    _dummy.position.set(0, -100, 0);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(0.0001);
    _dummy.updateMatrix();
    for (let i = 0; i < MAX_BURST_PETALS; i++) {
      inst.setMatrixAt(i, _dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }, []);

  useEffect(() => {
    return () => {
      ringGeo.dispose();
      petalGeo.dispose();
      miniLanternGeo.base.dispose();
      miniLanternGeo.post.dispose();
      miniLanternGeo.box.dispose();
      miniLanternGeo.roof.dispose();
      Object.values(keepsakeGeos).forEach((g) => g.dispose());
      keepsakeMats.stoneBase.dispose();
      keepsakeMats.stonePost.dispose();
      keepsakeMats.stoneRoof.dispose();
      keepsakeMats.lanternGlow.dispose();
      keepsakeMats.shrubDark.dispose();
      keepsakeMats.shrubLight.dispose();
      keepsakeMats.flowerLeaf.dispose();
      keepsakeMats.byColor.forEach((entry) => {
        entry.berry.dispose();
        entry.flower.dispose();
      });
      keepsakeMats.byColor.clear();
    };
  }, [ringGeo, petalGeo, miniLanternGeo, keepsakeGeos, keepsakeMats]);

  const getColorMats = (hex: string) => {
    let entry = keepsakeMats.byColor.get(hex);
    if (!entry) {
      entry = {
        berry: new THREE.MeshStandardMaterial({ color: hex, roughness: 0.7 }),
        flower: new THREE.MeshStandardMaterial({ color: hex, roughness: 0.68 }),
      };
      keepsakeMats.byColor.set(hex, entry);
    }
    return entry;
  };

  const spawnRipple = (
    x: number,
    y: number,
    z: number,
    color: string,
    maxScale: number,
    duration = 2.8,
  ) => {
    const idx = nextRippleIdxRef.current % MAX_RIPPLES;
    nextRippleIdxRef.current++;
    ripplesRef.current[idx] = {
      active: true,
      x,
      y,
      z,
      age: 0,
      duration,
      maxScale,
      color,
    };
  };

  const spawnSakuraBurst = (count: number, lifeBase: number, speedScale = 1) => {
    const sakuras = HERO_TREE_ANCHORS.filter((t) => t.species === 'sakura');
    let spawned = 0;
    for (let i = 0; i < MAX_BURST_PETALS && spawned < count; i++) {
      const p = petalData[i];
      if (p.active && p.age < p.life * 0.7) continue;
      const anchor = sakuras[spawned % Math.max(1, sakuras.length)];
      const angle = (spawned / Math.max(1, count)) * Math.PI * 2 + (spawned % 7) * 0.37;
      const r = 0.55 + ((spawned * 19) % 100) / 100 * 1.45;
      p.active = true;
      p.x = anchor.x + Math.cos(angle) * r;
      p.y = groundHeightAt(anchor.x, anchor.z) + 2.55 + ((spawned * 29) % 100) / 100 * 1.35;
      p.z = anchor.z + Math.sin(angle) * r;
      p.vx = (Math.cos(angle) * 0.55 + 0.25) * speedScale;
      p.vy = (0.35 + ((spawned * 13) % 10) * 0.06) * speedScale;
      p.vz = Math.sin(angle) * 0.45 * speedScale;
      p.rx = angle;
      p.ry = angle * 0.5;
      p.rz = 0;
      p.vrx = 1.6 + (spawned % 5) * 0.4;
      p.vry = 1.2 + (spawned % 4) * 0.5;
      p.age = 0;
      p.life = lifeBase + (spawned % 7) * 0.28;
      p.scale = 0.85 + (spawned % 4) * 0.16;
      spawned++;
    }
    if (spawned > 0) hasActivePetalsRef.current = true;
  };

  // Focus Path stone completion triggers a warm ripple from that exact stone's path & lantern
  useEffect(() => {
    const nextFlags: [boolean, boolean, boolean] = [step1Done, step2Done, step3Done];
    const prevFlags = prevFlagsRef.current;
    const sampleStones = [1, 4, 8];
    for (let idx = 0; idx < 3; idx++) {
      if (nextFlags[idx] && !prevFlags[idx]) {
        const st = STEPPING_STONES[sampleStones[idx]];
        if (st) {
          spawnRipple(st.x, groundHeightAt(st.x, st.z) + 0.06, st.z, '#FFE0A3', 2.6, 2.8);
        }
        const lantern = LANTERN_SPOTS[idx];
        if (lantern) {
          spawnRipple(lantern.x, groundHeightAt(lantern.x, lantern.z) + 0.12, lantern.z, '#FFD480', 1.85, 2.5);
        }
      }
    }
    prevFlagsRef.current = nextFlags;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step1Done, step2Done, step3Done]);

  // Persistent keepsakes capped at 20 representing completed sessions
  const keepsakes = useMemo(
    () => buildGardenKeepsakes(completedCount, gardenSeed),
    [completedCount, gardenSeed],
  );

  useFrame((_, rawDelta) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const dt = Math.min(rawDelta, 0.12);
    const p = growthRef.current;
    const prevP = prevProgressRef.current;

    // Reset milestone triggers when a new session starts near 0%
    if (p < 0.08 && prevP > 0.2) {
      firedMilestonesRef.current = { m25: false, m50: false, m75: false };
    }

    // 25%: Lantern #0 ignites with warm flare ring
    if (!firedMilestonesRef.current.m25 && prevP < 0.25 && p >= 0.25) {
      firedMilestonesRef.current.m25 = true;
      const l = LANTERN_SPOTS[0];
      spawnRipple(l.x, groundHeightAt(l.x, l.z) + 0.14, l.z, '#FFD788', 2.4, 3.0);
    }

    // 50%: Pond concentric ripple shimmer across POND_CENTER
    if (!firedMilestonesRef.current.m50 && prevP < 0.5 && p >= 0.5) {
      firedMilestonesRef.current.m50 = true;
      const py = groundHeightAt(POND_CENTER[0], POND_CENTER[1]) + 0.16;
      spawnRipple(POND_CENTER[0], py, POND_CENTER[1], '#FFECC2', 2.6, 3.2);
      spawnRipple(POND_CENTER[0] + 0.2, py + 0.01, POND_CENTER[1] - 0.15, '#D7E8EE', 2.1, 2.8);
    }

    // 75%: Soft sakura petal puff burst
    if (!firedMilestonesRef.current.m75 && prevP < 0.75 && p >= 0.75) {
      firedMilestonesRef.current.m75 = true;
      if (!reducedMotion) {
        spawnSakuraBurst(48, 3.8, 0.95);
      }
    }

    prevProgressRef.current = p;

    // 10s completion finale choreography (all 5 route lanterns ripple toward the pagoda)
    const ft = finaleTimeRef.current;
    if (ft <= 0) {
      finalePulseRef.current = { p0: false, p1: false, p2: false, p3: false, p4: false, burst: false };
    } else {
      if (!finalePulseRef.current.burst) {
        finalePulseRef.current.burst = true;
        if (!reducedMotion) spawnSakuraBurst(96, 6.8, 1.18);
        spawnRipple(
          POND_CENTER[0],
          groundHeightAt(POND_CENTER[0], POND_CENTER[1]) + 0.18,
          POND_CENTER[1],
          '#FFE6AE',
          3.6,
          4.6,
        );
      }
      const thresholds: [number, keyof typeof finalePulseRef.current, number][] = [
        [0.4, 'p0', 0],
        [1.1, 'p1', 1],
        [1.8, 'p2', 2],
        [2.5, 'p3', 3],
        [3.2, 'p4', 4],
      ];
      for (const [sec, key, idx] of thresholds) {
        if (ft >= sec && !finalePulseRef.current[key]) {
          finalePulseRef.current[key] = true;
          const l = LANTERN_SPOTS[idx];
          if (l) {
            spawnRipple(l.x, groundHeightAt(l.x, l.z) + 0.18, l.z, '#FFE2A0', 2.6, 3.2);
          }
        }
      }
    }

    // Animate active ripple rings
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const r = ripplesRef.current[i];
      const mesh = rippleMeshesRef.current[i];
      const mat = rippleMatsRef.current[i];
      if (!mesh || !mat) continue;
      if (!r.active) {
        mesh.visible = false;
        continue;
      }
      r.age += dt;
      if (r.age >= r.duration) {
        r.active = false;
        mesh.visible = false;
        continue;
      }
      const t = r.age / r.duration;
      const eased = 1 - Math.pow(1 - t, 3);
      mesh.visible = true;
      mesh.position.set(r.x, r.y, r.z);
      mesh.scale.setScalar(0.25 + eased * r.maxScale);
      mat.color.set(r.color);
      mat.opacity = Math.sin(t * Math.PI) * 0.62 * (1 - t * 0.35);
    }

    // Animate burst petals (skip loop entirely when idle)
    const petalsMesh = petalsMeshRef.current;
    if (petalsMesh && hasActivePetalsRef.current) {
      const swayT = elapsedSecRef.current;
      let anyUpdated = false;
      let stillActive = false;
      for (let i = 0; i < MAX_BURST_PETALS; i++) {
        const pt = petalData[i];
        if (!pt.active) continue;
        pt.age += dt;
        if (pt.age >= pt.life || pt.y < -0.5) {
          pt.active = false;
          _dummy.position.set(0, -100, 0);
          _dummy.scale.setScalar(0.0001);
          _dummy.updateMatrix();
          petalsMesh.setMatrixAt(i, _dummy.matrix);
          anyUpdated = true;
          continue;
        }
        stillActive = true;
        const tNorm = pt.age / pt.life;
        pt.vy -= dt * 0.38;
        pt.vx += Math.sin(swayT * 1.4 + i) * dt * 0.18;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        pt.rx += pt.vrx * dt;
        pt.ry += pt.vry * dt;

        const fadeScale = pt.scale * Math.min(1, tNorm * 5) * (1 - Math.pow(tNorm, 2.2));
        _dummy.position.set(pt.x, pt.y, pt.z);
        _dummy.rotation.set(pt.rx, pt.ry, pt.rz);
        _dummy.scale.setScalar(Math.max(0.001, fadeScale));
        _dummy.updateMatrix();
        petalsMesh.setMatrixAt(i, _dummy.matrix);
        anyUpdated = true;
      }
      hasActivePetalsRef.current = stillActive;
      if (anyUpdated) {
        petalsMesh.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group name="garden-events-and-keepsakes">
      {/* Expanding milestone, Focus Path, and finale light ripples */}
      {Array.from({ length: MAX_RIPPLES }).map((_, i) => (
        <mesh
          key={`ripple-${i}`}
          ref={(el) => {
            rippleMeshesRef.current[i] = el;
          }}
          geometry={ringGeo}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
          renderOrder={3}
        >
          <meshBasicMaterial
            ref={(el) => {
              rippleMatsRef.current[i] = el;
            }}
            color="#FFE0A3"
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}

      {/* Instanced burst petals for 75% milestone & completion finale */}
      <instancedMesh
        ref={petalsMeshRef}
        args={[petalGeo, undefined, MAX_BURST_PETALS]}
        frustumCulled={false}
      >
        <meshBasicMaterial color="#F8C8D4" side={THREE.DoubleSide} transparent opacity={0.9} />
      </instancedMesh>

      {/* Permanent deterministic keepsakes (max 20) from completed sessions */}
      {keepsakes.length > 0 && (
        <group name="garden-keepsakes">
          {keepsakes.map((k) => {
            const y = groundHeightAt(k.x, k.z);
            if (k.kind === 'mini-lantern') {
              return (
                <group
                  key={k.id}
                  position={[k.x, y, k.z]}
                  rotation={[0, k.rotY, 0]}
                  scale={k.scale}
                >
                  <mesh geometry={miniLanternGeo.base} material={keepsakeMats.stoneBase} position={[0, 0.05, 0]} />
                  <mesh geometry={miniLanternGeo.post} material={keepsakeMats.stonePost} position={[0, 0.2, 0]} />
                  <mesh geometry={miniLanternGeo.box} material={keepsakeMats.lanternGlow} position={[0, 0.36, 0]} />
                  <mesh geometry={miniLanternGeo.roof} material={keepsakeMats.stoneRoof} position={[0, 0.47, 0]} />
                </group>
              );
            }

            const colorMats = getColorMats(k.color);

            if (k.kind === 'mini-shrub') {
              return (
                <group
                  key={k.id}
                  position={[k.x, y, k.z]}
                  rotation={[0, k.rotY, 0]}
                  scale={k.scale}
                >
                  <mesh geometry={keepsakeGeos.shrubA} material={keepsakeMats.shrubDark} position={[0, 0.14, 0]} />
                  <mesh geometry={keepsakeGeos.shrubB} material={keepsakeMats.shrubLight} position={[0.12, 0.1, 0.06]} />
                  <mesh geometry={keepsakeGeos.shrubBerry} material={colorMats.berry} position={[-0.08, 0.24, 0.04]} />
                </group>
              );
            }

            return (
              <group
                key={k.id}
                position={[k.x, y, k.z]}
                rotation={[0, k.rotY, 0]}
                scale={k.scale}
              >
                <mesh geometry={keepsakeGeos.flowerLeaf} material={keepsakeMats.flowerLeaf} position={[0, 0.08, 0]} />
                <mesh geometry={keepsakeGeos.flowerA} material={colorMats.flower} position={[0, 0.15, 0]} />
                <mesh geometry={keepsakeGeos.flowerB} material={colorMats.flower} position={[0.08, 0.11, -0.05]} />
              </group>
            );
          })}
        </group>
      )}
    </group>
  );
}
