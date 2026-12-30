import { useEffect, useMemo, useRef } from 'react';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { QualityTier } from '../utils/detectSoftwareGl';
import type { WeatherMode } from '../utils/timerMath';
import { computeGardenGrowth, staggeredGrowth } from '../utils/growthMath';
import { bloomAudio } from '../utils/ambientAudio';
import { computeBreakMood, computeSeasonalMood } from './mood';
import type { GardenSeason } from './seasons';
import type { GardenTextureSet } from './textures';
import {
  POND_MAX_SURFACE_Y,
  VILLAGE_HOUSES,
  WISTERIA_ANCHOR,
  basinBedElevation,
  createSeededRng,
  groundHeightAt,
} from './terrain';
import {
  ANGEL_STATUE_ANCHOR,
  BENCH_ANCHORS,
  DOCK_ANCHOR,
  FENCE_ANCHORS,
  FOUNTAIN_ANCHOR,
  HYDRANGEA_ANCHORS,
  LOG_ANCHORS,
  SIGNPOST_ANCHORS,
  STUMP_ANCHORS,
  buildFloatingLanternSpecs,
  getDockPostPositions,
  getLivingGardenLimits,
  getShishiOdoshiCycleDuration,
  sampleFloatingLanternPosition,
  sampleShishiOdoshiCycle,
} from './wildlifeConfig';
import {
  createBambooFenceGeometry,
  createBenchGeometry,
  createCeramicPotGeometry,
  createChochinBodyGeometry,
  createDockDeckGeometry,
  createFallenLeafGeometry,
  createFernTuftGeometry,
  createHydrangeaBloomGeometry,
  createLivingGardenMaterials,
  createSignpostGeometry,
  createTeaSetPotGeometry,
  createTsukubaiBasinGeometry,
} from './livingGardenMaterials';

interface LivingGardenPropsProps {
  textures: GardenTextureSet;
  gardenSeed: number;
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  quality: QualityTier;
  castShadow: boolean;
  isBreakMode: boolean;
  weather: WeatherMode;
  season?: GardenSeason;
}

const HYDRANGEA_HUES: Record<'blue' | 'lavender' | 'pink' | 'cream', string> = {
  blue: '#8BA2C2',
  lavender: '#A89AC2',
  pink: '#C99FB0',
  cream: '#DFD9C8',
};

const LEAF_COLORS = ['#E8B8C2', '#C26E4D', '#8B714A', '#6D7E52', '#D8A26A'];
const FERN_COLORS = ['#567642', '#4C6B3B', '#62834A', '#597446'];
const MUSHROOM_COLORS = ['#B28F6B', '#C4A278', '#9D7B5A', '#CFC0A5'];

/**
 * All 18 handcrafted procedural Living Garden environmental additions.
 * Heavy repetitive assets (ferns, reeds, cattails, leaves, mushrooms, moss, fences)
 * use InstancedMesh & merged static geometries with shared materials and zero extra lights.
 */
export function LivingGardenProps({
  textures,
  gardenSeed,
  growthRef,
  reducedMotion,
  quality,
  castShadow,
  isBreakMode,
  weather,
  season = 'spring',
}: LivingGardenPropsProps) {
  const limits = useMemo(() => getLivingGardenLimits(quality), [quality]);
  const mats = useMemo(() => createLivingGardenMaterials(textures), [textures]);
  const hydrangeaPaletteMats = useMemo(() => ({
    blue: new THREE.MeshStandardMaterial({ color: HYDRANGEA_HUES.blue, roughness: 0.82, metalness: 0 }),
    lavender: new THREE.MeshStandardMaterial({ color: HYDRANGEA_HUES.lavender, roughness: 0.82, metalness: 0 }),
    pink: new THREE.MeshStandardMaterial({ color: HYDRANGEA_HUES.pink, roughness: 0.82, metalness: 0 }),
    cream: new THREE.MeshStandardMaterial({ color: HYDRANGEA_HUES.cream, roughness: 0.82, metalness: 0 }),
  }), []);
  useEffect(() => () => {
    mats.dispose();
    Object.values(hydrangeaPaletteMats).forEach((m) => m.dispose());
  }, [mats, hydrangeaPaletteMats]);

  const geos = useMemo(() => {
    return {
      tsukubai: createTsukubaiBasinGeometry(),
      pot: createCeramicPotGeometry(),
      bench: createBenchGeometry(),
      fence: createBambooFenceGeometry(),
      sign1: createSignpostGeometry(1),
      sign2: createSignpostGeometry(2),
      dockDeck: createDockDeckGeometry(DOCK_ANCHOR.width, DOCK_ANCHOR.length),
      fern: createFernTuftGeometry(),
      hydrangeaBloom: createHydrangeaBloomGeometry(),
      leaf: createFallenLeafGeometry(),
      chochin: createChochinBodyGeometry(),
      teapot: createTeaSetPotGeometry(),
      reedBlade: new THREE.CylinderGeometry(0.008, 0.015, 0.62, 5),
      cattailTop: new THREE.CylinderGeometry(0.022, 0.022, 0.14, 6),
      mossCap: new THREE.SphereGeometry(0.24, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.5),
      mushroomCap: new THREE.SphereGeometry(0.036, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55),
      mushroomStem: new THREE.CylinderGeometry(0.009, 0.013, 0.048, 5),
      bambooTube: new THREE.CylinderGeometry(0.034, 0.038, 0.68, 8),
      rippleRing: new THREE.RingGeometry(0.04, 0.068, 16),
      stumpCyl: new THREE.CylinderGeometry(0.26, 0.34, 0.36, 9),
      unitBox: new THREE.BoxGeometry(1, 1, 1),
      unitCyl: new THREE.CylinderGeometry(1, 1, 1, 7),
      dodec0: new THREE.DodecahedronGeometry(1, 0),
      basinDisc: new THREE.CircleGeometry(0.17, 12),
      chimeBell: new THREE.SphereGeometry(0.04, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.65),
      chimeStrip: new THREE.PlaneGeometry(0.036, 0.16),
      potSoil: new THREE.CylinderGeometry(0.115, 0.115, 0.02, 10),
      stumpCap: new THREE.CircleGeometry(1, 9),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  // Ground heights for static props computed once
  const fountainY = useMemo(
    () => groundHeightAt(FOUNTAIN_ANCHOR.x, FOUNTAIN_ANCHOR.z) - 0.03,
    [],
  );
  const dockDeckY = POND_MAX_SURFACE_Y + DOCK_ANCHOR.deckOffsetY;
  const dockPosts = useMemo(() => {
    const raw = getDockPostPositions();
    return raw.map(([px, pz]) => {
      const bed = basinBedElevation(px, pz);
      const top = dockDeckY - 0.03;
      const h = Math.max(0.28, top - bed + 0.08);
      return { x: px, z: pz, h, centerY: top - h * 0.5 };
    });
  }, [dockDeckY]);

  const teaHouse = VILLAGE_HOUSES[0];
  const teaY = useMemo(() => groundHeightAt(teaHouse.x, teaHouse.z) - 0.12, [teaHouse.x, teaHouse.z]);
  const cottage = VILLAGE_HOUSES[1];
  const cottageY = useMemo(() => groundHeightAt(cottage.x, cottage.z) - 0.12, [cottage.x, cottage.z]);
  const wisteriaY = useMemo(
    () => groundHeightAt(WISTERIA_ANCHOR.x, WISTERIA_ANCHOR.z) - 0.06,
    [],
  );

  // Deterministic instanced scatter data
  const fernData = useMemo(() => {
    const rng = createSeededRng(gardenSeed + 101);
    const pockets: [number, number][] = [
      [FOUNTAIN_ANCHOR.x - 0.45, FOUNTAIN_ANCHOR.z - 0.38],
      [FOUNTAIN_ANCHOR.x + 0.38, FOUNTAIN_ANCHOR.z - 0.52],
      [ANGEL_STATUE_ANCHOR.x + 0.38, ANGEL_STATUE_ANCHOR.z + 0.25],
      [ANGEL_STATUE_ANCHOR.x - 0.42, ANGEL_STATUE_ANCHOR.z - 0.15],
      [STUMP_ANCHORS[0].x + 0.32, STUMP_ANCHORS[0].z - 0.18],
      [STUMP_ANCHORS[1].x - 0.35, STUMP_ANCHORS[1].z + 0.22],
      [LOG_ANCHORS[0].x + 0.24, LOG_ANCHORS[0].z + 0.36],
      [LOG_ANCHORS[1].x - 0.28, LOG_ANCHORS[1].z + 0.28],
      [-5.6, 1.35],
      [-4.85, -5.85],
      [5.45, 0.95],
      [6.95, -2.55],
    ];
    const items = [];
    for (let i = 0; i < limits.fernCount; i++) {
      const pk = pockets[i % pockets.length];
      const x = pk[0] + (rng() - 0.5) * 0.92;
      const z = pk[1] + (rng() - 0.5) * 0.85;
      items.push({
        x,
        y: groundHeightAt(x, z) - 0.02,
        z,
        s: 0.72 + rng() * 0.62,
        rotY: rng() * Math.PI * 2,
        phase: rng() * Math.PI * 2,
        col: FERN_COLORS[Math.floor(rng() * FERN_COLORS.length)],
      });
    }
    return items;
  }, [gardenSeed, limits.fernCount]);

  const reedData = useMemo(() => {
    const rng = createSeededRng(gardenSeed + 207);
    const pockets: [number, number][] = [
      [-3.55, 0.42],
      [-3.42, 0.78],
      [-2.95, 1.28],
      [-2.42, -0.58],
      [3.88, 1.05],
      [4.12, 0.62],
      [3.35, -1.05],
      [2.82, 1.48],
    ];
    const items = [];
    for (let i = 0; i < limits.reedExtraCount; i++) {
      const pk = pockets[i % pockets.length];
      const x = pk[0] + (rng() - 0.5) * 0.48;
      const z = pk[1] + (rng() - 0.5) * 0.36;
      const y = Math.max(basinBedElevation(x, z), groundHeightAt(x, z) - 0.08);
      items.push({
        x,
        y,
        z,
        h: 0.78 + rng() * 0.55,
        lean: (rng() - 0.5) * 0.16,
        rotY: rng() * Math.PI * 2,
        phase: rng() * Math.PI * 2,
        hasCattail: i % 3 === 0,
      });
    }
    return items;
  }, [gardenSeed, limits.reedExtraCount]);

  const mossData = useMemo(() => {
    const rng = createSeededRng(gardenSeed + 311);
    const anchors: [number, number, number][] = [
      [FOUNTAIN_ANCHOR.x - 0.25, FOUNTAIN_ANCHOR.z + 0.12, 1.2],
      [FOUNTAIN_ANCHOR.x + 0.32, FOUNTAIN_ANCHOR.z - 0.16, 1.0],
      [ANGEL_STATUE_ANCHOR.x, ANGEL_STATUE_ANCHOR.z + 0.1, 1.45],
      [ANGEL_STATUE_ANCHOR.x - 0.32, ANGEL_STATUE_ANCHOR.z - 0.22, 1.0],
      ...STUMP_ANCHORS.map((s): [number, number, number] => [s.x + 0.14, s.z + 0.1, 1.15]),
      ...LOG_ANCHORS.map((l): [number, number, number] => [l.x, l.z, 1.35]),
      [-5.45, 0.32, 1.2],
      [6.25, -0.55, 1.0],
      [4.25, -2.75, 0.9],
      [-1.92, 4.02, 0.85],
    ];
    return anchors.map(([x, z, sc]) => ({
      x,
      y: groundHeightAt(x, z) - 0.04,
      z,
      sx: sc * (0.85 + rng() * 0.55),
      sy: 0.24 + rng() * 0.14,
      sz: sc * (0.8 + rng() * 0.5),
      rotY: rng() * Math.PI * 2,
    }));
  }, [gardenSeed]);

  const leafData = useMemo(() => {
    const rng = createSeededRng(gardenSeed + 419);
    const zones: [number, number, number][] = [
      [-5.6, 0.4, 2.2], // under hero sakura
      [8.6, -4.4, 1.9], // under east maple
      [BENCH_ANCHORS[0].x, BENCH_ANCHORS[0].z, 1.25],
      [BENCH_ANCHORS[1].x, BENCH_ANCHORS[1].z, 1.1],
      [-1.1, 3.6, 1.35], // beside path edge
      [ANGEL_STATUE_ANCHOR.x, ANGEL_STATUE_ANCHOR.z, 1.2],
    ];
    const items = [];
    for (let i = 0; i < limits.leafClusterCount; i++) {
      const zn = zones[i % zones.length];
      const ang = rng() * Math.PI * 2;
      const rad = 0.25 + rng() * zn[2];
      const x = zn[0] + Math.cos(ang) * rad;
      const z = zn[1] + Math.sin(ang) * rad;
      items.push({
        x,
        y: groundHeightAt(x, z) + 0.016,
        z,
        s: 0.72 + rng() * 0.95,
        rotY: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.22,
        tiltZ: (rng() - 0.5) * 0.22,
        col: LEAF_COLORS[Math.floor(rng() * LEAF_COLORS.length)],
      });
    }
    return items;
  }, [gardenSeed, limits.leafClusterCount]);

  const mushroomData = useMemo(() => {
    const rng = createSeededRng(gardenSeed + 523);
    const spots: [number, number][] = [
      ...STUMP_ANCHORS.map((s): [number, number] => [s.x, s.z]),
      ...LOG_ANCHORS.map((l): [number, number] => [l.x, l.z]),
      [FOUNTAIN_ANCHOR.x - 0.42, FOUNTAIN_ANCHOR.z - 0.18],
      [ANGEL_STATUE_ANCHOR.x + 0.42, ANGEL_STATUE_ANCHOR.z - 0.12],
    ];
    const items = [];
    for (let i = 0; i < limits.mushroomCount; i++) {
      const sp = spots[i % spots.length];
      const a = rng() * Math.PI * 2;
      const r = 0.22 + rng() * 0.48;
      const x = sp[0] + Math.cos(a) * r;
      const z = sp[1] + Math.sin(a) * r;
      items.push({
        x,
        y: groundHeightAt(x, z) - 0.005,
        z,
        s: 0.65 + rng() * 0.95,
        rotY: rng() * Math.PI * 2,
        col: MUSHROOM_COLORS[Math.floor(rng() * MUSHROOM_COLORS.length)],
      });
    }
    return items;
  }, [gardenSeed, limits.mushroomCount]);

  const floatingSpecs = useMemo(
    () => buildFloatingLanternSpecs(gardenSeed, limits.maxFloatingLanterns),
    [gardenSeed, limits.maxFloatingLanterns],
  );

  // Refs for animated elements
  const fountainGroupRef = useRef<THREE.Group>(null);
  const bambooPivotRef = useRef<THREE.Group>(null);
  const pourStreamRef = useRef<THREE.Mesh>(null);
  const basinRippleRef = useRef<THREE.Mesh>(null);
  const fountainTimeRef = useRef({ localT: 18, cycleIdx: 0, dur: getShishiOdoshiCycleDuration(gardenSeed, 0) });

  const furinRefs = useRef<(THREE.Group | null)[]>([]);
  const benchRefs = useRef<(THREE.Group | null)[]>([]);
  const signRefs = useRef<(THREE.Group | null)[]>([]);
  const hydrangeaRefs = useRef<(THREE.Group | null)[]>([]);
  const dockRef = useRef<THREE.Group>(null);
  const verandaPropsRef = useRef<THREE.Group>(null);
  const floatingRefs = useRef<(THREE.Group | null)[]>([]);
  const floatScratch = useRef({ x: 0, z: 0, rotY: 0, bobY: 0 });

  const fenceInstRef = useRef<THREE.InstancedMesh>(null);
  const fernInstRef = useRef<THREE.InstancedMesh>(null);
  const reedInstRef = useRef<THREE.InstancedMesh>(null);
  const cattailInstRef = useRef<THREE.InstancedMesh>(null);
  const mossInstRef = useRef<THREE.InstancedMesh>(null);
  const leafInstRef = useRef<THREE.InstancedMesh>(null);
  const mushCapInstRef = useRef<THREE.InstancedMesh>(null);
  const mushStemInstRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  // Populate static instances & instance colors once
  useEffect(() => {
    if (fenceInstRef.current) {
      for (let i = 0; i < limits.fenceCount; i++) {
        const f = FENCE_ANCHORS[i];
        dummy.position.set(f.x, groundHeightAt(f.x, f.z) - 0.05, f.z);
        dummy.rotation.set(0, f.rotY, 0);
        dummy.scale.set(f.length, 0.78, 1);
        dummy.updateMatrix();
        fenceInstRef.current.setMatrixAt(i, dummy.matrix);
      }
      fenceInstRef.current.instanceMatrix.needsUpdate = true;
    }

    if (fernInstRef.current) {
      fernData.forEach((f, i) => {
        tmpColor.set(f.col);
        fernInstRef.current!.setColorAt(i, tmpColor);
      });
      if (fernInstRef.current.instanceColor) fernInstRef.current.instanceColor.needsUpdate = true;
    }

    if (mossInstRef.current) {
      mossData.forEach((m, i) => {
        dummy.position.set(m.x, m.y, m.z);
        dummy.rotation.set(0, m.rotY, 0);
        dummy.scale.set(m.sx, m.sy, m.sz);
        dummy.updateMatrix();
        mossInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      mossInstRef.current.instanceMatrix.needsUpdate = true;
    }

    if (leafInstRef.current) {
      leafData.forEach((l, i) => {
        dummy.position.set(l.x, l.y, l.z);
        dummy.rotation.set(l.tiltX, l.rotY, l.tiltZ);
        dummy.scale.setScalar(l.s);
        dummy.updateMatrix();
        leafInstRef.current!.setMatrixAt(i, dummy.matrix);
        tmpColor.set(l.col);
        leafInstRef.current!.setColorAt(i, tmpColor);
      });
      leafInstRef.current.instanceMatrix.needsUpdate = true;
      if (leafInstRef.current.instanceColor) leafInstRef.current.instanceColor.needsUpdate = true;
    }

    if (mushCapInstRef.current && mushStemInstRef.current) {
      mushroomData.forEach((m, i) => {
        tmpColor.set(m.col);
        mushCapInstRef.current!.setColorAt(i, tmpColor);
      });
      if (mushCapInstRef.current.instanceColor) {
        mushCapInstRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (cattailInstRef.current) {
      let idx = 0;
      reedData.forEach((r) => {
        if (!r.hasCattail) return;
        dummy.position.set(r.x, r.y + r.h * 0.56, r.z);
        dummy.rotation.set(r.lean, r.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        cattailInstRef.current!.setMatrixAt(idx++, dummy.matrix);
      });
      cattailInstRef.current.count = idx;
      cattailInstRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [limits.fenceCount, fernData, mossData, leafData, mushroomData, reedData, dummy, tmpColor]);

  // Unified lightweight animation loop (no per-object useFrame overhead)
  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.15);
    const t = clock.getElapsedTime();
    const p = growthRef.current;
    const g = computeGardenGrowth(p);
    const m = isBreakMode ? computeBreakMood() : computeSeasonalMood(p, season);

    // Sync hanging chochin lantern paper glow with scene dusk/night mood (zero point lights!)
    mats.lanternPaper.emissiveIntensity = isBreakMode ? 1.18 : 0.18 + m.lanternGlow * 0.95;

    // 1. Shishi-Odoshi fountain irregular tipping cycle + audio knock sync
    if (fountainGroupRef.current) {
      const fActive = p >= 0.24 || g.pondFill > 0.25;
      fountainGroupRef.current.visible = fActive;
      if (fActive && bambooPivotRef.current) {
        const ft = fountainTimeRef.current;
        const prevT = ft.localT;
        ft.localT += reducedMotion ? dt * 0.45 : dt;
        if (ft.localT >= ft.dur) {
          ft.localT -= ft.dur;
          ft.cycleIdx++;
          ft.dur = getShishiOdoshiCycleDuration(gardenSeed, ft.cycleIdx);
        }
        const sample = sampleShishiOdoshiCycle(ft.localT, prevT, ft.dur);
        bambooPivotRef.current.rotation.z = sample.angleRad;
        if (pourStreamRef.current) {
          pourStreamRef.current.visible = sample.pourOpacity > 0.04;
          mats.waterStream.opacity = sample.pourOpacity * 0.62;
        }
        if (basinRippleRef.current) {
          basinRippleRef.current.visible = sample.basinRipple > 0.03;
          const rScale = 0.55 + sample.basinRipple * 2.1;
          basinRippleRef.current.scale.setScalar(rScale);
          mats.basinRipple.opacity = (1 - sample.basinRipple * 0.65) * 0.45 * Math.min(1, sample.basinRipple * 3);
        }
        if (sample.knockTriggered && !reducedMotion) {
          bloomAudio.playBambooKnockSynced();
        }
      }
    }

    // 2. Wooden lakeside dock arrival
    if (dockRef.current) {
      const showDock = p >= 0.42 || isBreakMode;
      dockRef.current.visible = showDock;
      if (showDock) {
        dockRef.current.scale.setScalar(isBreakMode ? 1 : Math.min(1, (p - 0.42) / 0.12));
      }
    }

    // 3. Veranda props (tea set, ceramic pots, hanging lanterns)
    if (verandaPropsRef.current) {
      verandaPropsRef.current.visible = p >= 0.25 || isBreakMode;
    }

    // 4. Furin wind chimes gentle breeze sway
    const swayAmp = reducedMotion ? 0.03 : 0.11;
    furinRefs.current.forEach((grp, i) => {
      if (!grp) return;
      grp.rotation.z = Math.sin(t * 1.45 + i * 2.1) * swayAmp;
      grp.rotation.x = Math.cos(t * 1.15 + i * 1.3) * swayAmp * 0.6;
    });

    // 5. Benches & signposts progressive appearance
    benchRefs.current.forEach((grp) => {
      if (!grp) return;
      const show = p >= 0.46 || isBreakMode;
      grp.visible = show;
      if (show) grp.scale.setScalar(isBreakMode ? 1 : Math.min(1, (p - 0.46) / 0.14));
    });
    signRefs.current.forEach((grp) => {
      if (!grp) return;
      const show = p >= 0.42 || isBreakMode;
      grp.visible = show;
      if (show) grp.scale.setScalar(isBreakMode ? 1 : Math.min(1, (p - 0.42) / 0.12));
    });

    // 6. Hydrangea bushes staggered bloom
    hydrangeaRefs.current.forEach((grp, idx) => {
      if (!grp) return;
      const cfg = HYDRANGEA_ANCHORS[idx];
      if (!cfg) return;
      const gr = isBreakMode ? 1 : staggeredGrowth(p, 700 + idx * 17, cfg.start, cfg.start + 0.34, 0.55);
      grp.visible = gr > 0.01;
      if (grp.visible) {
        grp.scale.setScalar(cfg.scale * (0.28 + gr * 0.72));
      }
    });

    // 7. Instanced ferns & shoreline reeds gentle breeze sway
    const fSway = reducedMotion ? 0.015 : 0.055;
    if (fernInstRef.current) {
      const lush = isBreakMode ? 1 : Math.min(1, 0.35 + p * 0.85);
      fernData.forEach((f, i) => {
        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.set(Math.sin(t * 1.15 + f.phase) * fSway, f.rotY, 0);
        dummy.scale.setScalar(f.s * lush);
        dummy.updateMatrix();
        fernInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      fernInstRef.current.instanceMatrix.needsUpdate = true;
    }

    if (reedInstRef.current) {
      const rSway = reducedMotion ? 0.02 : 0.075;
      let catIdx = 0;
      reedData.forEach((r, i) => {
        const tiltX = r.lean + Math.sin(t * 1.3 + r.phase) * rSway;
        dummy.position.set(r.x, r.y + r.h * 0.25, r.z);
        dummy.rotation.set(tiltX, r.rotY, 0);
        dummy.scale.set(1, r.h, 1);
        dummy.updateMatrix();
        reedInstRef.current!.setMatrixAt(i, dummy.matrix);

        if (r.hasCattail && cattailInstRef.current) {
          const tipDist = r.h * 0.56;
          dummy.position.set(
            r.x + Math.sin(r.rotY) * Math.sin(tiltX) * tipDist,
            r.y + Math.cos(tiltX) * tipDist,
            r.z + Math.cos(r.rotY) * Math.sin(tiltX) * tipDist,
          );
          dummy.rotation.set(tiltX, r.rotY, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          cattailInstRef.current.setMatrixAt(catIdx++, dummy.matrix);
        }
      });
      reedInstRef.current.instanceMatrix.needsUpdate = true;
      if (cattailInstRef.current) {
        cattailInstRef.current.count = catIdx;
        cattailInstRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    // 8. Rain-responsive mushrooms (noticeably fuller during rainy sessions)
    if (mushCapInstRef.current && mushStemInstRef.current) {
      const rainBoost = weather === 'rain' ? 1.24 : 0.82;
      const mushGrow = isBreakMode ? 0.75 : Math.min(1, 0.3 + p * 0.75);
      mushroomData.forEach((mu, i) => {
        const sc = mu.s * mushGrow * rainBoost;
        dummy.position.set(mu.x, mu.y + 0.02 * sc, mu.z);
        dummy.rotation.set(0, mu.rotY, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        mushStemInstRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(mu.x, mu.y + 0.044 * sc, mu.z);
        dummy.scale.set(sc * 1.15, sc * 0.85, sc * 1.15);
        dummy.updateMatrix();
        mushCapInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      mushStemInstRef.current.instanceMatrix.needsUpdate = true;
      mushCapInstRef.current.instanceMatrix.needsUpdate = true;
    }

    // 9. Break Mode Floating Paper Lanterns (Tōrō Nagashi) on safe open water
    const fs = floatScratch.current;
    floatingSpecs.forEach((spec, idx) => {
      const grp = floatingRefs.current[idx];
      if (!grp) return;
      grp.visible = isBreakMode;
      if (!isBreakMode) return;
      sampleFloatingLanternPosition(spec, reducedMotion ? 0 : t, fs);
      grp.position.set(fs.x, POND_MAX_SURFACE_Y + 0.015 + fs.bobY, fs.z);
      grp.rotation.y = fs.rotY;
    });
  });

  // Prevent pointer taps on solid wooden dock planks from triggering water ripples underneath
  const stopDockPointer = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
  };

  return (
    <group name="living-garden-props">
      {/* 1 & 2. Shishi-Odoshi Bamboo Tipping Fountain + Tsukubai Stone Water Basin */}
      <group
        ref={fountainGroupRef}
        position={[FOUNTAIN_ANCHOR.x, fountainY, FOUNTAIN_ANCHOR.z]}
        rotation={[0, FOUNTAIN_ANCHOR.rotY, 0]}
        visible={false}
      >
        {/* Tsukubai carved stone water basin */}
        <mesh geometry={geos.tsukubai} position={[0.26, 0, 0]} castShadow={castShadow} receiveShadow={castShadow} material={mats.wetStone} />
        {/* Still dark basin water disc */}
        <mesh geometry={geos.basinDisc} position={[0.26, 0.31, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <meshStandardMaterial color="#3A5454" roughness={0.18} metalness={0.08} />
        </mesh>
        {/* Animated expanding basin ripple ring synced to pour */}
        <mesh
          ref={basinRippleRef}
          geometry={geos.rippleRing}
          position={[0.26, 0.315, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={mats.basinRipple}
          visible={false}
        />
        {/* Bamboo feed pipe & support posts */}
        <mesh geometry={geos.unitCyl} position={[-0.42, 0.34, 0]} scale={[0.026, 0.72, 0.026]} castShadow={castShadow} material={mats.bambooGreen} />
        <mesh geometry={geos.unitCyl} position={[-0.28, 0.62, 0]} rotation={[0, 0, -1.42]} scale={[0.022, 0.38, 0.022]} material={mats.bambooGreen} />
        {/* Y-frame fulcrum posts holding pivoting tipping tube */}
        {[-0.08, 0.08].map((pz, i) => (
          <mesh key={`fp-${i}`} geometry={geos.unitCyl} position={[-0.06, 0.24, pz]} scale={[0.019, 0.48, 0.019]} material={mats.bambooGreen} />
        ))}
        {/* Pivoting shishi-odoshi bamboo tube */}
        <group ref={bambooPivotRef} position={[-0.06, 0.42, 0]}>
          <mesh
            geometry={geos.bambooTube}
            rotation={[0, 0, Math.PI / 2]}
            castShadow={castShadow}
            material={mats.bambooYellow}
          />
        </group>
        {/* Subtle thin pouring stream ribbon */}
        <mesh
          ref={pourStreamRef}
          geometry={geos.unitCyl}
          position={[0.22, 0.44, 0]}
          rotation={[0, 0, 0.14]}
          scale={[0.011, 0.28, 0.011]}
          material={mats.waterStream}
          visible={false}
        />
        {/* Striking stone & natural wet surround rocks */}
        <mesh geometry={geos.dodec0} position={[-0.32, 0.06, 0]} scale={0.11} receiveShadow={castShadow} material={mats.naturalStone} />
        {[
          [0.08, 0.05, 0.34],
          [0.48, 0.04, 0.28],
          [0.44, 0.05, -0.32],
        ].map(([rx, ry, rz], idx) => (
          <mesh key={`fs-${idx}`} geometry={geos.dodec0} position={[rx, ry, rz]} scale={[0.12 * 1.2, 0.12 * 0.72, 0.12]} material={mats.naturalStone} />
        ))}
      </group>

      {/* 3. Small Wooden Lakeside Dock */}
      <group ref={dockRef} visible={false}>
        <mesh
          geometry={geos.dockDeck}
          position={[DOCK_ANCHOR.x, dockDeckY, DOCK_ANCHOR.z]}
          rotation={[0, DOCK_ANCHOR.rotY, 0]}
          castShadow={castShadow}
          receiveShadow={castShadow}
          material={mats.weatheredCedar}
          onPointerDown={stopDockPointer}
          onPointerUp={stopDockPointer}
        />
        {dockPosts.map((post, idx) => (
          <mesh
            key={`dp-${idx}`}
            geometry={geos.unitCyl}
            position={[post.x, post.centerY, post.z]}
            scale={[0.039, post.h, 0.039]}
            castShadow={castShadow}
            receiveShadow={castShadow}
            material={mats.darkTimber}
          />
        ))}
      </group>

      {/* 4. Tea House Veranda Props: Tea Set, Ceramic Pots, Hanging Chochin Lanterns, Furin */}
      <group ref={verandaPropsRef} visible={false}>
        <group position={[teaHouse.x, teaY, teaHouse.z]} rotation={[0, teaHouse.rotY, 0]}>
          {/* Japanese Tea Set resting on engawa deck beside the sleeping cat */}
          <group position={[-0.22, 0.22, teaHouse.d * 0.5 + 0.24]}>
            <mesh geometry={geos.unitBox} position={[0, 0.012, 0]} scale={[0.36, 0.022, 0.24]} material={mats.darkTimber} />
            <mesh geometry={geos.teapot} position={[-0.07, 0.022, -0.02]} material={mats.teaCeramic} />
            <mesh geometry={geos.unitCyl} position={[0.07, 0.046, 0.02]} scale={[0.025, 0.048, 0.025]} material={mats.ceramicSage} />
            <mesh geometry={geos.unitCyl} position={[0.12, 0.046, -0.05]} scale={[0.025, 0.048, 0.025]} material={mats.ceramicSage} />
            <mesh geometry={geos.unitCyl} position={[-0.02, 0.029, 0.07]} scale={[0.042, 0.012, 0.042]} material={mats.lanternPaper} />
          </group>

          {/* 3 Ceramic Flower Pots flanking Tea House entrance */}
          {[
            [-0.95, 0.22, teaHouse.d * 0.5 + 0.24, mats.ceramicTerracotta],
            [-0.78, 0.22, teaHouse.d * 0.5 + 0.32, mats.ceramicIndigo],
            [0.92, 0.22, teaHouse.d * 0.5 + 0.26, mats.ceramicSage],
          ].map(([px, py, pz, mat], i) => (
            <group key={`tp-${i}`} position={[px as number, py as number, pz as number]} scale={i === 1 ? 0.85 : 1.0}>
              <mesh geometry={geos.pot} castShadow={castShadow} material={mat as THREE.Material} />
              <mesh geometry={geos.potSoil} position={[0, 0.22, 0]} material={mats.potSoil} />
              <mesh geometry={geos.dodec0} position={[0, 0.32, 0]} scale={0.12} material={mats.foliage} />
            </group>
          ))}

          {/* 3 Hanging Paper Chochin Lanterns under front eave (zero point lights) */}
          {[-0.86, 0.0, 0.86].map((lx, i) => (
            <group key={`ch-t-${i}`} position={[lx, 0.86, teaHouse.d * 0.5 + 0.36]}>
              <mesh geometry={geos.unitCyl} position={[0, 0.16, 0]} scale={[0.005, 0.14, 0.005]} material={mats.darkTimber} />
              <mesh geometry={geos.chochin} scale={0.78} material={mats.lanternPaper} />
              <mesh geometry={geos.unitCyl} position={[0, 0.115, 0]} scale={[0.042, 0.022, 0.042]} material={mats.darkTimber} />
              <mesh geometry={geos.unitCyl} position={[0, -0.115, 0]} scale={[0.04, 0.02, 0.04]} material={mats.darkTimber} />
            </group>
          ))}

          {/* 2 Furin Wind Chimes hanging from tea house eave corners */}
          {[-0.58, 0.58].map((fx, i) => (
            <group
              key={`fr-${i}`}
              ref={(el) => {
                furinRefs.current[i] = el;
              }}
              position={[fx, 0.96, teaHouse.d * 0.5 + 0.48]}
            >
              <mesh geometry={geos.chimeBell} position={[0, -0.05, 0]} material={mats.agedBronze} />
              <mesh geometry={geos.chimeStrip} position={[0, -0.17, 0]} material={mats.chimeStrip} />
            </group>
          ))}
        </group>

        {/* West Cottage Ceramic Pots & 2 Hanging Chochin Lanterns */}
        <group position={[cottage.x, cottageY, cottage.z]} rotation={[0, cottage.rotY, 0]}>
          {[
            [-0.84, 0.22, cottage.d * 0.5 + 0.24, mats.ceramicTerracotta],
            [0.86, 0.22, cottage.d * 0.5 + 0.22, mats.ceramicIndigo],
          ].map(([px, py, pz, mat], i) => (
            <group key={`cp-${i}`} position={[px as number, py as number, pz as number]}>
              <mesh geometry={geos.pot} material={mat as THREE.Material} />
              <mesh geometry={geos.dodec0} position={[0, 0.31, 0]} scale={0.11} material={mats.foliage} />
            </group>
          ))}
          {[-0.68, 0.68].map((lx, i) => (
            <group key={`ch-c-${i}`} position={[lx, 0.82, cottage.d * 0.5 + 0.36]}>
              <mesh geometry={geos.chochin} scale={0.72} material={mats.lanternPaper} />
            </group>
          ))}
        </group>

        {/* 1 Furin Wind Chime on Wisteria Pergola front beam */}
        <group position={[WISTERIA_ANCHOR.x, wisteriaY, WISTERIA_ANCHOR.z]} rotation={[0, WISTERIA_ANCHOR.rotY, 0]}>
          <group
            ref={(el) => {
              furinRefs.current[2] = el;
            }}
            position={[0.45, 1.72, 0.45]}
          >
            <mesh geometry={geos.chimeBell} position={[0, -0.05, 0]} material={mats.agedBronze} />
            <mesh geometry={geos.chimeStrip} position={[0, -0.17, 0]} scale={[1, 1.06, 1]} material={mats.chimeStrip} />
          </group>
        </group>
      </group>

      {/* 5. Wooden Benches (max 2) */}
      {BENCH_ANCHORS.slice(0, limits.benchCount).map((b, idx) => (
        <group
          key={`bn-${idx}`}
          ref={(el) => {
            benchRefs.current[idx] = el;
          }}
          position={[b.x, groundHeightAt(b.x, b.z) - 0.02, b.z]}
          rotation={[0, b.rotY, 0]}
          visible={false}
        >
          <mesh
            geometry={geos.bench}
            castShadow={castShadow}
            receiveShadow={castShadow}
            material={mats.weatheredCedar}
          />
        </group>
      ))}

      {/* 6. Short Bamboo Fences (instanced 3–5 sections) */}
      <instancedMesh
        ref={fenceInstRef}
        args={[geos.fence, mats.bambooGreen, limits.fenceCount]}
        castShadow={castShadow}
        receiveShadow={castShadow}
      />

      {/* 7. Wooden Signposts (max 2, blank weathered plaques) */}
      {SIGNPOST_ANCHORS.map((s, idx) => (
        <group
          key={`sg-${idx}`}
          ref={(el) => {
            signRefs.current[idx] = el;
          }}
          position={[s.x, groundHeightAt(s.x, s.z) - 0.03, s.z]}
          rotation={[0, s.rotY, 0]}
          visible={false}
        >
          <mesh
            geometry={s.arms >= 2 ? geos.sign2 : geos.sign1}
            castShadow={castShadow}
            receiveShadow={castShadow}
            material={mats.weatheredCedar}
          />
        </group>
      ))}

      {/* 8. Hydrangea Bushes (5–9 staggered bloom, muted coastal blues/lavenders/pinks/creams) */}
      {HYDRANGEA_ANCHORS.slice(0, limits.hydrangeaCount).map((h, idx) => (
        <group
          key={`hy-${idx}`}
          ref={(el) => {
            hydrangeaRefs.current[idx] = el;
          }}
          position={[h.x, groundHeightAt(h.x, h.z) - 0.02, h.z]}
          visible={false}
        >
          <mesh geometry={geos.dodec0} position={[0, 0.22, 0]} scale={[0.32 * 1.18, 0.32 * 0.78, 0.32 * 1.08]} castShadow={castShadow} material={mats.foliage} />
          {[
            [0.14, 0.36, 0.14],
            [-0.16, 0.34, 0.11],
            [0.02, 0.42, -0.06],
            [-0.08, 0.29, -0.2],
            [0.2, 0.27, -0.1],
          ].map(([bx, by, bz], bi) => (
            <mesh
              key={`hb-${bi}`}
              geometry={geos.hydrangeaBloom}
              position={[bx, by, bz]}
              material={hydrangeaPaletteMats[h.hue]}
            />
          ))}
        </group>
      ))}

      {/* 9. Instanced Fern Clusters */}
      <instancedMesh
        ref={fernInstRef}
        args={[geos.fern, mats.fernMat, fernData.length]}
        castShadow={false}
        receiveShadow={castShadow}
      />

      {/* 10. Additional Shoreline Reeds & Cattails */}
      <instancedMesh
        ref={reedInstRef}
        args={[geos.reedBlade, mats.reedStem, reedData.length]}
        castShadow={false}
        receiveShadow={castShadow}
      />
      <instancedMesh
        ref={cattailInstRef}
        args={[geos.cattailTop, mats.cattailHead, reedData.length]}
        castShadow={false}
        receiveShadow={false}
      />

      {/* 11. Moss Patches */}
      <instancedMesh
        ref={mossInstRef}
        args={[geos.mossCap, mats.moss, mossData.length]}
        castShadow={false}
        receiveShadow={castShadow}
      />

      {/* 12. Instanced Fallen Leaves */}
      <instancedMesh
        ref={leafInstRef}
        args={[geos.leaf, mats.fallenLeafMat, leafData.length]}
        castShadow={false}
        receiveShadow={castShadow}
      />

      {/* 13. Small Rain-Responsive Mushrooms */}
      <instancedMesh
        ref={mushStemInstRef}
        args={[geos.mushroomStem, mats.mushroomStem, mushroomData.length]}
        castShadow={false}
        receiveShadow={false}
      />
      <instancedMesh
        ref={mushCapInstRef}
        args={[geos.mushroomCap, mats.mushroomCap, mushroomData.length]}
        castShadow={false}
        receiveShadow={false}
      />

      {/* 14. Tree Stumps (3) & Fallen Logs (2) */}
      {STUMP_ANCHORS.map((st, idx) => (
        <group
          key={`stump-${idx}`}
          position={[st.x, groundHeightAt(st.x, st.z) - 0.04, st.z]}
          rotation={[0, st.rotY, 0]}
        >
          <mesh
            geometry={geos.stumpCyl}
            position={[0, st.height * 0.45, 0]}
            scale={[st.radius / 0.26, st.height / 0.36, st.radius / 0.26]}
            castShadow={castShadow}
            receiveShadow={castShadow}
            material={mats.barkMat}
          />
          <mesh geometry={geos.stumpCap} position={[0, st.height * 0.9, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={st.radius * 0.94} material={mats.woodRingMat} />
        </group>
      ))}
      {LOG_ANCHORS.map((lg, idx) => (
        <group
          key={`log-${idx}`}
          position={[lg.x, groundHeightAt(lg.x, lg.z) + lg.radius * 0.32, lg.z]}
          rotation={[0, lg.rotY, 0.05]}
        >
          <mesh geometry={geos.unitCyl} rotation={[0, 0, Math.PI / 2]} scale={[lg.radius * 0.94, lg.length, lg.radius * 0.94]} castShadow={castShadow} receiveShadow={castShadow} material={mats.barkMat} />
          <mesh geometry={geos.stumpCap} position={[lg.length * 0.5, 0, 0]} rotation={[0, Math.PI / 2, 0]} scale={lg.radius * 0.84} material={mats.woodRingMat} />
          <mesh geometry={geos.unitCyl} position={[-0.22, lg.radius * 0.72, 0.06]} rotation={[0.4, 0, -0.5]} scale={[0.035, 0.24, 0.035]} material={mats.barkMat} />
        </group>
      ))}

      {/* 16. Break Mode Only Floating Paper Lanterns (Tōrō Nagashi, zero point lights) */}
      {floatingSpecs.map((spec, idx) => (
        <group
          key={`fl-${spec.id}`}
          ref={(el) => {
            floatingRefs.current[idx] = el;
          }}
          visible={false}
        >
          <mesh geometry={geos.unitBox} position={[0, 0.012, 0]} scale={[0.19, 0.024, 0.19]} material={mats.floatingLanternBase} />
          <mesh geometry={geos.unitBox} position={[0, 0.095, 0]} scale={[0.125, 0.145, 0.125]} material={mats.floatingLanternPaper} />
          <mesh geometry={geos.unitBox} position={[0, 0.17, 0]} scale={[0.145, 0.016, 0.145]} material={mats.floatingLanternBase} />
        </group>
      ))}
    </group>
  );
}
