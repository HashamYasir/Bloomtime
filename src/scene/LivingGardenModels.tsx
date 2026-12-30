import { Component, ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { QualityTier } from '../utils/detectSoftwareGl';
import { computeGardenGrowth } from '../utils/growthMath';
import {
  MODEL_PATHS,
  MODEL_TARGET_HEIGHTS,
  computeNormalizedScaleAndOffset,
  computeSpanScaleAndOffset,
} from './modelPaths';
import {
  POND_MAX_SURFACE_Y,
  VILLAGE_HOUSES,
  basinBedElevation,
  computeWaterSurfaceY,
  groundHeightAt,
} from './terrain';
import {
  ANGEL_STATUE_ANCHOR,
  DOCK_ANCHOR,
  EGRET_ANCHOR,
  HERON_ANCHOR,
  RABBIT_SPOTS,
  SPARROW_PERCHES,
  getLivingGardenLimits,
  sampleDeerSchedule,
} from './wildlifeConfig';
import { downsampleTexture } from './livingGardenMaterials';

class LivingModelErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    // Fail gracefully without crashing the garden if a secondary GLB fails to load.
  }
  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

interface LivingGardenModelsProps {
  gardenSeed: number;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  quality: QualityTier;
  castShadow: boolean;
  isBreakMode: boolean;
}

interface PreparedStaticAsset {
  scene: THREE.Group;
  scale: number;
  offset: [number, number, number];
  cleanup: () => void;
}

/** Normalizes a static GLB clone, adjusts materials, and returns disposal cleanup. */
function prepareStaticGLB(
  source: THREE.Object3D,
  opts: {
    mode: 'height' | 'span';
    target: number;
    castShadow: boolean;
    receiveShadow: boolean;
    maxTexDim?: number;
    nearestFilter?: boolean;
    matteOverride?: {
      roughness?: number;
      metalness?: number;
      tintPalette?: THREE.Color[];
      desaturateToStone?: boolean;
    };
  },
): PreparedStaticAsset {
  const clone = source.clone(true) as THREE.Group;
  const ownedMats: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  let matIndex = 0;
  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = opts.castShadow;
    obj.receiveShadow = opts.receiveShadow;

    const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedMats = srcMats.map((rawMat) => {
      if (!(rawMat instanceof THREE.MeshStandardMaterial)) return rawMat;
      const m = rawMat.clone();
      ownedMats.push(m);

      // Optional runtime texture downsampling (e.g., egret 2048px -> 512px/1024px)
      if (opts.maxTexDim && m.map) {
        const down = downsampleTexture(m.map.clone(), opts.maxTexDim);
        if (down) {
          m.map = down;
          ownedTextures.push(down);
        }
      }

      // Crisp palette sampling for tiny 32x32 textures (sparrow, rabbit)
      if (opts.nearestFilter && m.map) {
        const tex = m.map.clone();
        tex.minFilter = THREE.NearestFilter;
        tex.magFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        m.map = tex;
        ownedTextures.push(tex);
      }

      if (opts.matteOverride) {
        if (opts.matteOverride.roughness !== undefined) {
          m.roughness = opts.matteOverride.roughness;
        }
        if (opts.matteOverride.metalness !== undefined) {
          m.metalness = opts.matteOverride.metalness;
        }
        if (opts.matteOverride.desaturateToStone) {
          const pal = opts.matteOverride.tintPalette;
          const col = pal ? pal[matIndex % pal.length] : new THREE.Color('#7C7F76');
          m.color.copy(col);
          m.map = null;
          m.emissive.set('#000000');
          m.emissiveIntensity = 0;
        }
      }
      matIndex++;
      return m;
    });

    obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
  });

  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const min: [number, number, number] = [box.min.x, box.min.y, box.min.z];
  const max: [number, number, number] = [box.max.x, box.max.y, box.max.z];
  const norm =
    opts.mode === 'height'
      ? computeNormalizedScaleAndOffset(min, max, opts.target)
      : computeSpanScaleAndOffset(min, max, opts.target, false);

  return {
    scene: clone,
    scale: norm.scale,
    offset: norm.offset,
    cleanup: () => {
      ownedMats.forEach((m) => m.dispose());
      ownedTextures.forEach((t) => t.dispose());
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Sleeping Cat (Tea House Veranda)
// ---------------------------------------------------------------------------
function SleepingCatActor({
  castShadow,
  growthRef,
  reducedMotion,
}: {
  castShadow: boolean;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.sleepingCat);
  const groupRef = useRef<THREE.Group>(null);
  const breathRef = useRef<THREE.Group>(null);
  const teaHouse = VILLAGE_HOUSES[0];
  const teaY = useMemo(() => groundHeightAt(teaHouse.x, teaHouse.z) - 0.12, [teaHouse.x, teaHouse.z]);

  const asset = useMemo(
    () =>
      prepareStaticGLB(gltf.scene, {
        mode: 'span',
        target: MODEL_TARGET_HEIGHTS.sleepingCatSpan,
        castShadow,
        receiveShadow: true,
        matteOverride: { roughness: 0.9, metalness: 0 },
      }),
    [gltf.scene, castShadow],
  );
  useEffect(() => () => asset.cleanup(), [asset]);

  useFrame(({ clock }) => {
    const grp = groupRef.current;
    if (!grp) return;
    const p = growthRef.current;
    grp.visible = p >= 0.45;
    if (!grp.visible) return;
    const scaleFade = Math.min(1, (p - 0.45) / 0.12);
    grp.scale.setScalar(scaleFade);
    if (breathRef.current && !reducedMotion) {
      const b = Math.sin(clock.getElapsedTime() * 1.35) * 0.025;
      breathRef.current.scale.set(1 + b * 0.35, 1 + b, 1 + b * 0.35);
    }
  });

  return (
    <group position={[teaHouse.x, teaY, teaHouse.z]} rotation={[0, teaHouse.rotY, 0]}>
      <group ref={groupRef} position={[0.56, 0.22, teaHouse.d * 0.5 + 0.22]} rotation={[0, -0.45, 0]} visible={false}>
        <group ref={breathRef}>
          <primitive
            object={asset.scene}
            scale={asset.scale}
            position={asset.offset}
          />
        </group>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// 2. Egret (West Shallow Lakebed near Reeds)
// ---------------------------------------------------------------------------
function EgretActor({
  castShadow,
  quality,
  growthRef,
  reducedMotion,
}: {
  castShadow: boolean;
  quality: QualityTier;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.egret);
  const groupRef = useRef<THREE.Group>(null);
  const maxTexDim = quality === 'low' ? 512 : 1024;
  const bedY = useMemo(() => basinBedElevation(EGRET_ANCHOR.x, EGRET_ANCHOR.z), []);

  const asset = useMemo(
    () =>
      prepareStaticGLB(gltf.scene, {
        mode: 'height',
        target: MODEL_TARGET_HEIGHTS.egretHeight,
        castShadow,
        receiveShadow: true,
        maxTexDim,
        matteOverride: { roughness: 0.84, metalness: 0 },
      }),
    [gltf.scene, castShadow, maxTexDim],
  );
  useEffect(() => () => asset.cleanup(), [asset]);

  useFrame(({ clock }) => {
    const grp = groupRef.current;
    if (!grp) return;
    const p = growthRef.current;
    const g = computeGardenGrowth(p);
    const vis = p >= 0.34 && g.pondFill > 0.32;
    grp.visible = vis;
    if (!vis) return;
    const fade = Math.min(1, (p - 0.34) / 0.14);
    grp.scale.setScalar(fade);
    if (!reducedMotion) {
      const t = clock.getElapsedTime();
      // Subtle slow watchful head/body poise sway
      grp.rotation.y = EGRET_ANCHOR.rotY + Math.sin(t * 0.24) * 0.16;
      grp.rotation.z = Math.sin(t * 0.65) * 0.015;
    }
  });

  return (
    <group
      ref={groupRef}
      position={[EGRET_ANCHOR.x, bedY - 0.015, EGRET_ANCHOR.z]}
      rotation={[0, EGRET_ANCHOR.rotY, 0]}
      visible={false}
    >
      <primitive object={asset.scene} scale={asset.scale} position={asset.offset} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// 3. Heron (East Wooden Dock)
// ---------------------------------------------------------------------------
function HeronActor({
  castShadow,
  growthRef,
  reducedMotion,
}: {
  castShadow: boolean;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.heron);
  const groupRef = useRef<THREE.Group>(null);
  const deckTopY = POND_MAX_SURFACE_Y + DOCK_ANCHOR.deckOffsetY + 0.018;

  const asset = useMemo(
    () =>
      prepareStaticGLB(gltf.scene, {
        mode: 'height',
        target: MODEL_TARGET_HEIGHTS.heronHeight,
        castShadow,
        receiveShadow: true,
        matteOverride: { roughness: 0.86, metalness: 0 },
      }),
    [gltf.scene, castShadow],
  );
  useEffect(() => () => asset.cleanup(), [asset]);

  useFrame(({ clock }) => {
    const grp = groupRef.current;
    if (!grp) return;
    const p = growthRef.current;
    const vis = p >= 0.52;
    grp.visible = vis;
    if (!vis) return;
    const fade = Math.min(1, (p - 0.52) / 0.14);
    grp.scale.setScalar(fade);
    if (!reducedMotion) {
      const t = clock.getElapsedTime();
      grp.rotation.y = HERON_ANCHOR.rotY + Math.sin(t * 0.19 + 1.4) * 0.14;
    }
  });

  return (
    <group
      ref={groupRef}
      position={[HERON_ANCHOR.x, deckTopY, HERON_ANCHOR.z]}
      rotation={[0, HERON_ANCHOR.rotY, 0]}
      visible={false}
    >
      <primitive object={asset.scene} scale={asset.scale} position={asset.offset} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// 4. Deer (Distant Woodland Edge, Embedded Skeleton + AnimationMixer)
// ---------------------------------------------------------------------------
function DeerActor({
  castShadow,
  quality,
  growthRef,
  reducedMotion,
  isBreakMode,
}: {
  castShadow: boolean;
  quality: QualityTier;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  isBreakMode: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.deer);
  const groupRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Partial<Record<'idle' | 'grazing' | 'walking', THREE.AnimationAction>>>({});
  const curStateRef = useRef<'hidden' | 'idle' | 'grazing' | 'walking'>('hidden');
  const allowWalking = quality !== 'low' && !reducedMotion;

  const asset = useMemo(() => {
    const clone = cloneSkinned(gltf.scene) as THREE.Group;
    const ownedMats: THREE.Material[] = [];

    clone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = castShadow;
      obj.receiveShadow = true;
      const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const fixed = srcMats.map((raw) => {
        if (!(raw instanceof THREE.MeshStandardMaterial)) return raw;
        const m = raw.clone();
        ownedMats.push(m);
        const name = (m.name || '').toLowerCase();
        // Original deer.glb materials are overly metallic (0.4) & glossy (0.415).
        // Shift fur to matte organic roughness while keeping eyes subtly reflective.
        m.metalness = 0;
        m.roughness = name.includes('eye') ? 0.28 : 0.88;
        return m;
      });
      obj.material = Array.isArray(obj.material) ? fixed : fixed[0];
    });

    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const norm = computeNormalizedScaleAndOffset(
      [box.min.x, box.min.y, box.min.z],
      [box.max.x, box.max.y, box.max.z],
      MODEL_TARGET_HEIGHTS.deerHeight,
    );
    return {
      scene: clone,
      scale: norm.scale,
      offset: norm.offset,
      cleanup: () => ownedMats.forEach((m) => m.dispose()),
    };
  }, [gltf.scene, castShadow]);

  useEffect(() => {
    const mixer = new THREE.AnimationMixer(asset.scene);
    mixerRef.current = mixer;

    const findClip = (names: string[]) =>
      gltf.animations.find((c) => names.includes(c.name)) ?? null;

    const idleClip = findClip(['AnimalArmature|Idle', 'Idle', 'AnimalArmature|Idle_2']);
    const eatClip = findClip(['AnimalArmature|Eating', 'Eating', 'AnimalArmature|Idle_Headlow']);
    const walkClip = findClip(['AnimalArmature|Walk', 'Walk']);

    const actions: Partial<Record<'idle' | 'grazing' | 'walking', THREE.AnimationAction>> = {};
    if (idleClip) {
      actions.idle = mixer.clipAction(idleClip);
      actions.idle.play();
    }
    if (eatClip) {
      actions.grazing = mixer.clipAction(eatClip);
    }
    if (walkClip) {
      actions.walking = mixer.clipAction(walkClip);
    }
    actionsRef.current = actions;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(asset.scene);
      mixerRef.current = null;
      actionsRef.current = {};
      asset.cleanup();
    };
  }, [asset, gltf.animations]);

  useFrame(({ clock }, rawDelta) => {
    const grp = groupRef.current;
    if (!grp) return;
    const dt = Math.min(rawDelta, 0.1);
    const sample = sampleDeerSchedule(
      clock.getElapsedTime(),
      growthRef.current,
      isBreakMode,
      allowWalking,
    );

    if (sample.visibility <= 0.01) {
      grp.visible = false;
      curStateRef.current = 'hidden';
      return;
    }

    grp.visible = true;
    const y = groundHeightAt(sample.x, sample.z) - 0.02;
    grp.position.set(sample.x, y, sample.z);
    grp.rotation.y = sample.rotY;
    grp.scale.setScalar(0.84 + sample.visibility * 0.16);

    const actions = actionsRef.current;
    const desired =
      sample.state === 'walking'
        ? 'walking'
        : sample.state === 'grazing'
          ? 'grazing'
          : 'idle';

    if (curStateRef.current !== desired) {
      const prev = curStateRef.current === 'hidden' ? null : actions[curStateRef.current];
      const next = actions[desired] ?? actions.idle;
      if (next) {
        next.reset().fadeIn(0.65).play();
        if (prev && prev !== next) prev.fadeOut(0.65);
      }
      curStateRef.current = desired;
    }

    if (mixerRef.current && !reducedMotion) {
      const speedScale = desired === 'walking' ? sample.walkSpeedFactor : 0.72;
      mixerRef.current.update(dt * speedScale);
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <primitive object={asset.scene} scale={asset.scale} position={asset.offset} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// 5. Sparrows (Shared geometry/material, 1–3 instances hopping between perches)
// ---------------------------------------------------------------------------
function SparrowFlock({
  gardenSeed,
  castShadow,
  quality,
  growthRef,
  reducedMotion,
  isBreakMode,
}: {
  gardenSeed: number;
  castShadow: boolean;
  quality: QualityTier;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  isBreakMode: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.sparrow);
  const limits = getLivingGardenLimits(quality);
  const count = limits.maxSparrows;
  const refs = useRef<(THREE.Group | null)[]>([]);

  const base = useMemo(
    () =>
      prepareStaticGLB(gltf.scene, {
        mode: 'span',
        target: MODEL_TARGET_HEIGHTS.sparrowSpan,
        castShadow,
        receiveShadow: true,
        nearestFilter: true,
        matteOverride: { roughness: 0.88, metalness: 0 },
      }),
    [gltf.scene, castShadow],
  );
  useEffect(() => () => base.cleanup(), [base]);

  const clones = useMemo(() => {
    const arr: THREE.Object3D[] = [base.scene];
    for (let i = 1; i < count; i++) {
      arr.push(base.scene.clone(true));
    }
    return arr;
  }, [base.scene, count]);

  useFrame(({ clock }) => {
    const p = growthRef.current;
    const t = clock.getElapsedTime();
    const visibleAll = !isBreakMode && p >= 0.42;

    for (let i = 0; i < count; i++) {
      const grp = refs.current[i];
      if (!grp) continue;
      if (!visibleAll) {
        grp.visible = false;
        continue;
      }
      grp.visible = true;

      // Calm slow hop cadence between curated perches every ~18–26 seconds
      const cycleDur = 19 + i * 5.5;
      const offsetSeed = (gardenSeed % 17) + i * 3;
      const phaseIdx = Math.floor((t + offsetSeed) / cycleDur);
      const perch = SPARROW_PERCHES[(phaseIdx * 2 + i * 3) % SPARROW_PERCHES.length];
      const groundY = groundHeightAt(perch.x, perch.z);

      const hop = reducedMotion ? 0 : Math.max(0, Math.sin(t * 2.1 + i * 1.9));
      const hopTrigger = Math.pow(hop, 14) * 0.032; // rare tiny perch bounce
      const lookYaw = reducedMotion ? 0 : Math.sin(t * 0.65 + i * 2.4) * 0.52;

      grp.position.set(perch.x, groundY + perch.yOffset + hopTrigger, perch.z);
      grp.rotation.y = perch.rotY + lookYaw;
      const emerge = Math.min(1, (p - 0.42) / 0.14);
      grp.scale.setScalar(emerge);
    }
  });

  return (
    <group name="living-sparrows">
      {clones.map((obj, idx) => (
        <group
          key={`sp-${idx}`}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          visible={false}
        >
          <primitive object={obj} scale={base.scale} position={base.offset} />
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// 6. Rabbit (Quiet Discovery near Hydrangeas / Shaded Garden Edge)
// ---------------------------------------------------------------------------
function RabbitActor({
  gardenSeed,
  castShadow,
  growthRef,
  reducedMotion,
  isBreakMode,
}: {
  gardenSeed: number;
  castShadow: boolean;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  isBreakMode: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS.rabbit);
  const groupRef = useRef<THREE.Group>(null);
  const spot = RABBIT_SPOTS[Math.abs(gardenSeed) % RABBIT_SPOTS.length];
  const spotY = useMemo(() => groundHeightAt(spot.x, spot.z) - 0.015, [spot.x, spot.z]);

  const asset = useMemo(
    () =>
      prepareStaticGLB(gltf.scene, {
        mode: 'height',
        target: MODEL_TARGET_HEIGHTS.rabbitHeight,
        castShadow,
        receiveShadow: true,
        nearestFilter: true,
        matteOverride: { roughness: 0.9, metalness: 0 },
      }),
    [gltf.scene, castShadow],
  );
  useEffect(() => () => asset.cleanup(), [asset]);

  useFrame(({ clock }) => {
    const grp = groupRef.current;
    if (!grp) return;
    const p = growthRef.current;
    const vis = !isBreakMode && p >= 0.48;
    grp.visible = vis;
    if (!vis) return;
    const t = clock.getElapsedTime();
    const fade = Math.min(1, (p - 0.48) / 0.14);
    grp.scale.setScalar(fade);
    if (!reducedMotion) {
      const twitch = Math.pow(Math.max(0, Math.sin(t * 1.45)), 24) * 0.18;
      grp.rotation.y = spot.rotY + twitch;
      const microHop = Math.pow(Math.max(0, Math.sin(t * 0.55 + 0.8)), 30) * 0.025;
      grp.position.y = spotY + microHop;
    }
  });

  return (
    <group
      ref={groupRef}
      position={[spot.x, spotY, spot.z]}
      rotation={[0, spot.rotY, 0]}
      visible={false}
    >
      <primitive object={asset.scene} scale={asset.scale} position={asset.offset} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// 7. Weathered Mossy Angel Statue (Secluded West Side Corner)
// ---------------------------------------------------------------------------
function AngelStatueActor({ castShadow }: { castShadow: boolean }) {
  const gltf = useGLTF(MODEL_PATHS.angelStatue);
  const y = useMemo(
    () => groundHeightAt(ANGEL_STATUE_ANCHOR.x, ANGEL_STATUE_ANCHOR.z) - 0.02,
    [],
  );

  const stonePalette = useMemo(
    () => [
      new THREE.Color('#7B7E74'),
      new THREE.Color('#6F7268'),
      new THREE.Color('#676B61'),
      new THREE.Color('#74776E'),
      new THREE.Color('#5F6359'),
    ],
    [],
  );

  const asset = useMemo(
    () =>
      prepareStaticGLB(gltf.scene, {
        mode: 'height',
        target: MODEL_TARGET_HEIGHTS.angelStatueHeight,
        castShadow,
        receiveShadow: true,
        matteOverride: {
          roughness: 0.94,
          metalness: 0,
          desaturateToStone: true,
          tintPalette: stonePalette,
        },
      }),
    [gltf.scene, castShadow, stonePalette],
  );
  useEffect(() => () => asset.cleanup(), [asset]);

  return (
    <group
      position={[ANGEL_STATUE_ANCHOR.x, y, ANGEL_STATUE_ANCHOR.z]}
      rotation={[0, ANGEL_STATUE_ANCHOR.rotY, 0]}
    >
      {/* Deeply embedded weathered granite step seating the statue pedestal naturally into the slope */}
      <mesh position={[0, -0.05, 0]} castShadow={castShadow} receiveShadow={castShadow}>
        <boxGeometry args={[0.68, 0.46, 0.68]} />
        <meshStandardMaterial color="#676B61" roughness={0.96} metalness={0} />
      </mesh>
      <mesh position={[0, 0.18, 0]} castShadow={castShadow} receiveShadow={castShadow}>
        <boxGeometry args={[0.56, 0.06, 0.56]} />
        <meshStandardMaterial color="#73766C" roughness={0.95} metalness={0} />
      </mesh>
      <group position={[0, 0.2, 0]}>
        <primitive object={asset.scene} scale={asset.scale} position={asset.offset} />
      </group>
    </group>
  );
}

/**
 * Unified lazy-loaded manager for all 7 supplied GLB models.
 * Staggers model fetching softly after core garden boot so initial startup stays fast.
 */
export function LivingGardenModels({
  gardenSeed,
  growthRef,
  reducedMotion,
  quality,
  castShadow,
  isBreakMode,
}: LivingGardenModelsProps) {
  const [stageReady, setStageReady] = useState(0);
  const limits = getLivingGardenLimits(quality);

  // Progressive lazy loading (statue early -> wildlife slightly later)
  useEffect(() => {
    const t1 = window.setTimeout(() => setStageReady(1), 400);
    const t2 = window.setTimeout(() => setStageReady(2), 1100);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  // On Low quality alternate egret/heron deterministically per session seed
  const showEgret = limits.showBothWadingBirds || Math.abs(gardenSeed) % 2 === 0;
  const showHeron = limits.showBothWadingBirds || Math.abs(gardenSeed) % 2 === 1;

  // Guard tiny water height reference so TypeScript keeps computeWaterSurfaceY cleanly used
  void computeWaterSurfaceY;

  return (
    <group name="living-garden-models">
      {/* Secluded stone statue visible right from dawn */}
      <LivingModelErrorBoundary>
        <Suspense fallback={null}>
          <AngelStatueActor castShadow={castShadow} />
        </Suspense>
      </LivingModelErrorBoundary>

      {stageReady >= 1 && (
        <>
          <LivingModelErrorBoundary>
            <Suspense fallback={null}>
              <SleepingCatActor
                castShadow={castShadow}
                growthRef={growthRef}
                reducedMotion={reducedMotion}
              />
            </Suspense>
          </LivingModelErrorBoundary>

          {showEgret && (
            <LivingModelErrorBoundary>
              <Suspense fallback={null}>
                <EgretActor
                  castShadow={castShadow}
                  quality={quality}
                  growthRef={growthRef}
                  reducedMotion={reducedMotion}
                />
              </Suspense>
            </LivingModelErrorBoundary>
          )}

          {showHeron && (
            <LivingModelErrorBoundary>
              <Suspense fallback={null}>
                <HeronActor
                  castShadow={castShadow}
                  growthRef={growthRef}
                  reducedMotion={reducedMotion}
                />
              </Suspense>
            </LivingModelErrorBoundary>
          )}
        </>
      )}

      {stageReady >= 2 && (
        <>
          <LivingModelErrorBoundary>
            <Suspense fallback={null}>
              <SparrowFlock
                gardenSeed={gardenSeed}
                castShadow={castShadow}
                quality={quality}
                growthRef={growthRef}
                reducedMotion={reducedMotion}
                isBreakMode={isBreakMode}
              />
            </Suspense>
          </LivingModelErrorBoundary>

          <LivingModelErrorBoundary>
            <Suspense fallback={null}>
              <RabbitActor
                gardenSeed={gardenSeed}
                castShadow={castShadow}
                growthRef={growthRef}
                reducedMotion={reducedMotion}
                isBreakMode={isBreakMode}
              />
            </Suspense>
          </LivingModelErrorBoundary>

          <LivingModelErrorBoundary>
            <Suspense fallback={null}>
              <DeerActor
                castShadow={castShadow}
                quality={quality}
                growthRef={growthRef}
                reducedMotion={reducedMotion}
                isBreakMode={isBreakMode}
              />
            </Suspense>
          </LivingModelErrorBoundary>
        </>
      )}
    </group>
  );
}
