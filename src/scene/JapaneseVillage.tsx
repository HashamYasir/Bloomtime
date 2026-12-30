import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { JAPANESE_THEME } from '../utils/japaneseTheme';
import { computeGardenGrowth } from '../utils/growthMath';
import { createCurvedKasagiGeometry, createCurvedRoofGeometry, createFoliageCardClusterGeometry } from './geometries';
import {
  LANTERN_SPOTS,
  PAGODA_ANCHOR,
  TORII_ANCHOR,
  VILLAGE_HOUSES,
  WISTERIA_ANCHOR,
  groundHeightAt,
} from './terrain';
import { GardenTextureSet } from './textures';
import {
  ModelErrorBoundary,
  PragodaGLB,
  useNormalizedStoneLantern,
} from './ModelRegistry';
import { TaikoBridge } from './TaikoBridge';
import { MyojinToriiGate } from './MyojinToriiGate';
import { LIGHTING_CONFIG } from './lightingConfig';
import { computeBreakMood, computeSeasonalMood } from './mood';
import {
  type GardenSeason,
  computeWinterSnowAmount,
  getSeasonPalette,
} from './seasons';

function createLanternGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 224, 152, 0.95)');
  grad.addColorStop(0.28, 'rgba(255, 174, 72, 0.52)');
  grad.addColorStop(0.62, 'rgba(255, 140, 40, 0.14)');
  grad.addColorStop(1, 'rgba(255, 120, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function GlbStoneLanterns({
  lanternMatsRef,
  lanternHalosRef,
  lanternSpriteMatsRef,
  lanternPoolMatsRef,
  step1Done,
  step2Done,
  step3Done,
  castShadow,
}: {
  lanternMatsRef: React.MutableRefObject<(THREE.MeshStandardMaterial | null)[]>;
  lanternHalosRef: React.MutableRefObject<(THREE.Object3D | null)[]>;
  lanternSpriteMatsRef: React.MutableRefObject<(THREE.SpriteMaterial | null)[]>;
  lanternPoolMatsRef: React.MutableRefObject<(THREE.MeshBasicMaterial | null)[]>;
  step1Done: boolean;
  step2Done: boolean;
  step3Done: boolean;
  glowCol: string;
  castShadow: boolean;
}) {
  const { stoneGeo, fireboxGeo, glassGeo } = useNormalizedStoneLantern();
  const glowTex = useMemo(() => createLanternGlowTexture(), []);
  const shared = useMemo(
    () => ({
      stoneMat: new THREE.MeshStandardMaterial({ color: '#969285', roughness: 0.9, metalness: 0 }),
      glassMat: new THREE.MeshStandardMaterial({
        color: '#FFF2D6',
        transparent: true,
        opacity: 0.28,
        roughness: 0.2,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      poolGeo: new THREE.PlaneGeometry(1.9, 1.9),
    }),
    [],
  );
  useEffect(() => () => glowTex.dispose(), [glowTex]);
  useEffect(
    () => () => {
      shared.stoneMat.dispose();
      shared.glassMat.dispose();
      shared.poolGeo.dispose();
    },
    [shared],
  );

  const rewardFlags = [step1Done, step2Done, step3Done];

  return (
    <group name="stone-lanterns-glb">
      {LANTERN_SPOTS.map((l, idx) => {
        const ly = groundHeightAt(l.x, l.z);
        const litByTask = l.isReward && Boolean(rewardFlags[idx]);
        return (
          <group
            key={`tl-glb-${idx}`}
            position={[l.x, ly - 0.03, l.z]}
            rotation={[0, idx * 0.9, 0]}
            scale={l.scale * 0.9}
          >
            {stoneGeo && (
              <mesh
                geometry={stoneGeo}
                material={shared.stoneMat}
                castShadow={castShadow}
                receiveShadow={castShadow}
              />
            )}
            {fireboxGeo && (
              <mesh geometry={fireboxGeo}>
                <meshStandardMaterial
                  ref={(el) => {
                    lanternMatsRef.current[idx] = el;
                  }}
                  color="#FFE09C"
                  emissive="#FFBC72"
                  emissiveIntensity={0.36}
                  roughness={0.32}
                  metalness={0}
                />
              </mesh>
            )}
            {glassGeo && <mesh geometry={glassGeo} material={shared.glassMat} />}
            <group
              ref={(el) => {
                lanternHalosRef.current[idx] = el;
              }}
              visible={false}
            >
              {/* Soft feathered amber firebox halo billboard */}
              <sprite position={[0, 0.58, 0]} scale={[1.05, 1.05, 1]}>
                <spriteMaterial
                  ref={(el) => {
                    lanternSpriteMatsRef.current[idx] = el;
                  }}
                  map={glowTex}
                  color={litByTask ? '#FFD870' : '#FFB856'}
                  transparent
                  opacity={0}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </sprite>
              {/* Soft feathered amber ground light pool beneath the lantern */}
              <mesh geometry={shared.poolGeo} position={[0, 0.058, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <meshBasicMaterial
                  ref={(el) => {
                    lanternPoolMatsRef.current[idx] = el;
                  }}
                  map={glowTex}
                  color="#FFA83E"
                  transparent
                  opacity={0}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
}

interface JapaneseVillageProps {
  textures: GardenTextureSet;
  growthRef: React.MutableRefObject<number>;
  step1Done: boolean;
  step2Done: boolean;
  step3Done: boolean;
  reducedMotion: boolean;
  castShadow: boolean;
  isBreakMode?: boolean;
  season?: GardenSeason;
}

const VILLAGER_DATA = [
  { x0: -1.4, x1: 1.6, z: -5.3, color: '#5D7085', speed: 0.14, phase: 0 },
  { x0: 2.2, x1: -1.8, z: -5.1, color: '#B06A5C', speed: 0.12, phase: 1.8 },
];

function VillagerActor({
  data,
  growthRef,
  reducedMotion,
}: {
  data: (typeof VILLAGER_DATA)[number];
  growthRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const grp = grpRef.current;
    if (!grp) return;
    const g = computeGardenGrowth(growthRef.current);
    if (g.villagerActivity <= 0.04) {
      grp.visible = false;
      return;
    }
    grp.visible = true;
    const t = clock.getElapsedTime() * (reducedMotion ? 0.35 : 1);
    const wave = Math.sin(t * data.speed + data.phase) * 0.5 + 0.5;
    const x = THREE.MathUtils.lerp(data.x0, data.x1, wave);
    const z = data.z + Math.sin(wave * Math.PI) * 0.14;
    const y = groundHeightAt(x, z) + (data.z > -3 ? 0.28 * Math.sin(wave * Math.PI) : 0);
    const bob = Math.abs(Math.sin(t * 4.5 + data.phase)) * 0.025;
    grp.position.set(x, y + bob, z);
    grp.scale.setScalar(0.88 * Math.min(1, g.villagerActivity * 1.25));
  });

  return (
    <group ref={grpRef}>
      <mesh position={[0, 0.22, 0]}>
        <coneGeometry args={[0.1, 0.42, 7]} />
        <meshStandardMaterial color={data.color} roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.48, 0]}>
        <sphereGeometry args={[0.068, 8, 6]} />
        <meshStandardMaterial color="#EED8C3" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.54, 0]}>
        <coneGeometry args={[0.11, 0.065, 8]} />
        <meshStandardMaterial color="#B59B72" roughness={0.86} />
      </mesh>
    </group>
  );
}

/**
 * Crafted traditional Japanese sanctuary architecture:
 * - 3-tiered temple pagoda with curved sori kawara eaves, balcony rails & bronze sōrin finial
 * - Vermilion Torii gate with sweeping curved kasagi lintel & stone plinths
 * - Arched Taiko-bashi wooden plank bridge with giboshi brass finials & stone abutments
 * - 5 wooden machiya/minka village houses with kawara roofs, shoji lattice & tea-shop steam
 * - Cedar wisteria pergola with cascading alpha-cutout lilac racemes
 * - 6 carved granite tōrō stone lanterns (3 reward halos lit by Focus Path Step 2)
 */
export function JapaneseVillage({
  textures,
  growthRef,
  step1Done,
  step2Done,
  step3Done,
  reducedMotion,
  castShadow,
  isBreakMode = false,
  season = 'spring',
}: JapaneseVillageProps) {
  const windowMatsRef = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const lanternMatsRef = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const lanternHalosRef = useRef<(THREE.Object3D | null)[]>([]);
  const lanternSpriteMatsRef = useRef<(THREE.SpriteMaterial | null)[]>([]);
  const lanternPoolMatsRef = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const houseRoofMatsRef = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const pagodaRoofMatsRef = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const pagodaGroupRef = useRef<THREE.Group>(null);
  const villageGroupRef = useRef<THREE.Group>(null);
  const wisteriaRef = useRef<THREE.Group>(null);
  const wisteriaClusterRefs = useRef<(THREE.Group | null)[]>([]);
  const steamRefs = useRef<(THREE.Mesh | null)[]>([]);
  const roofTmpCol = useMemo(() => new THREE.Color(), []);
  const roofSnowCol = useMemo(() => new THREE.Color('#DCE6F0'), []);
  const roofBaseColors = useMemo(() => VILLAGE_HOUSES.map((h) => new THREE.Color(h.roofColor)), []);
  const pagodaBaseRoofCol = useMemo(() => new THREE.Color('#9AA8B5'), []);
  const lastVillageSnowRef = useRef(-1);

  const WISTERIA_CLUSTERS = useMemo(
    () => [
      { x: -0.82, z: 0.36, len: 0.72, phase: 0.2, tint: 0 },
      { x: -0.68, z: -0.22, len: 0.86, phase: 1.1, tint: 1 },
      { x: -0.52, z: 0.42, len: 0.92, phase: 2.3, tint: 2 },
      { x: -0.44, z: -0.04, len: 0.78, phase: 0.7, tint: 0 },
      { x: -0.26, z: 0.34, len: 0.96, phase: 1.8, tint: 1 },
      { x: -0.18, z: -0.32, len: 0.7, phase: 3.0, tint: 2 },
      { x: -0.02, z: 0.14, len: 0.88, phase: 0.4, tint: 0 },
      { x: 0.14, z: 0.4, len: 0.84, phase: 2.6, tint: 2 },
      { x: 0.24, z: -0.22, len: 0.74, phase: 1.4, tint: 1 },
      { x: 0.38, z: 0.18, len: 0.9, phase: 3.5, tint: 0 },
      { x: 0.52, z: -0.34, len: 0.68, phase: 0.9, tint: 2 },
      { x: 0.64, z: 0.34, len: 0.82, phase: 2.1, tint: 1 },
      { x: 0.76, z: -0.08, len: 0.72, phase: 1.7, tint: 0 },
      { x: 0.84, z: 0.22, len: 0.6, phase: 2.9, tint: 2 },
    ],
    [],
  );

  const geos = useMemo(() => {
    // Tapered hanging raceme plane anchored at top edge (y=0) extending down to y=-1
    const wisteriaRaceme = new THREE.PlaneGeometry(0.3, 1, 2, 3);
    const wPos = wisteriaRaceme.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      const px = wPos.getX(i);
      const py = wPos.getY(i);
      const drop = 0.5 - py;
      const taper = THREE.MathUtils.lerp(1.06, 0.44, drop * drop);
      const curve = Math.sin(drop * Math.PI) * 0.025;
      wPos.setXYZ(i, px * taper, py - 0.5, curve);
    }
    wisteriaRaceme.computeVertexNormals();

    return {
      pagodaRoof: createCurvedRoofGeometry(1.48, 1.48, 0.62, 6),
      houseRoof: createCurvedRoofGeometry(1.18, 1.06, 0.78, 6),
      kasagiMain: createCurvedKasagiGeometry(2.62, 0.14, 0.24, 0.18, 14),
      kasagiCap: createCurvedKasagiGeometry(2.74, 0.075, 0.29, 0.2, 14),
      lanternRoof: createCurvedRoofGeometry(0.24, 0.24, 0.16, 4),
      vineCluster: createFoliageCardClusterGeometry(0.75, 0.14, 0.42),
      wisteriaRaceme,
    };
  }, []);

  const sharedVillageMats = useMemo(() => {
    const pergolaWood = new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      color: '#7A5A42',
      roughness: 0.86,
    });
    const pergolaRafter = new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      color: '#8B6A50',
      roughness: 0.86,
    });
    const vineMat = new THREE.MeshStandardMaterial({
      map: textures.pineNeedleMap,
      alphaTest: 0.38,
      color: '#C5DEB8',
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    const wisteriaTints = [
      new THREE.MeshStandardMaterial({
        map: textures.wisteriaSprayMap,
        alphaTest: 0.32,
        color: '#F6EEFF',
        roughness: 0.58,
        side: THREE.DoubleSide,
      }),
      new THREE.MeshStandardMaterial({
        map: textures.wisteriaSprayMap,
        alphaTest: 0.32,
        color: '#DFCAFA',
        roughness: 0.6,
        side: THREE.DoubleSide,
      }),
      new THREE.MeshStandardMaterial({
        map: textures.wisteriaSprayMap,
        alphaTest: 0.32,
        color: '#CCB2F0',
        roughness: 0.62,
        side: THREE.DoubleSide,
      }),
    ];
    const foundationStone = new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.024,
      color: '#84867A',
      roughness: 0.93,
    });
    const engawaPost = new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      color: '#4F392A',
      roughness: 0.88,
    });
    return { pergolaWood, pergolaRafter, vineMat, wisteriaTints, foundationStone, engawaPost };
  }, [textures]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  useEffect(() => {
    return () => {
      sharedVillageMats.pergolaWood.dispose();
      sharedVillageMats.pergolaRafter.dispose();
      sharedVillageMats.vineMat.dispose();
      sharedVillageMats.wisteriaTints.forEach((m) => m.dispose());
      sharedVillageMats.foundationStone.dispose();
      sharedVillageMats.engawaPost.dispose();
    };
  }, [sharedVillageMats]);

  const pagodaY = useMemo(() => groundHeightAt(PAGODA_ANCHOR.x, PAGODA_ANCHOR.z), []);
  const toriiY = useMemo(() => groundHeightAt(TORII_ANCHOR.x, TORII_ANCHOR.z), []);
  const wisteriaY = useMemo(() => groundHeightAt(WISTERIA_ANCHOR.x, WISTERIA_ANCHOR.z), []);
  const rewardFlags = [step1Done, step2Done, step3Done];
  const glowCol = JAPANESE_THEME.lanternGlow;

  useEffect(() => {
    const pal = getSeasonPalette(season);
    const baseWisteria = ['#F6EEFF', '#DFCAFA', '#CCB2F0'];
    const baseCol = new THREE.Color();
    const tintCol = new THREE.Color(pal.wisteriaTint);
    sharedVillageMats.wisteriaTints.forEach((mat, idx) => {
      baseCol.set(baseWisteria[idx % baseWisteria.length]);
      if (season !== 'spring') baseCol.multiply(tintCol);
      mat.color.copy(baseCol);
    });
    sharedVillageMats.vineMat.color.set(
      season === 'spring'
        ? '#C5DEB8'
        : season === 'summer'
          ? '#9FC896'
          : season === 'autumn'
            ? '#B59668'
            : '#C9D3DC',
    );
    lastVillageSnowRef.current = -1;
  }, [season, sharedVillageMats]);

  useFrame(({ clock }) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const t = clock.getElapsedTime();
    const g = computeGardenGrowth(growthRef.current);
    const m = isBreakMode ? computeBreakMood() : computeSeasonalMood(growthRef.current, season);
    const pal = getSeasonPalette(season);
    const snow = computeWinterSnowAmount(growthRef.current, season);

    // Subtle snow blanket on kawara roofs in winter (Torii pillars, shoji & lanterns remain crisp)
    if (Math.abs(snow - lastVillageSnowRef.current) > 0.004) {
      lastVillageSnowRef.current = snow;
      houseRoofMatsRef.current.forEach((mat, i) => {
        if (!mat) return;
        roofTmpCol.copy(roofBaseColors[i] ?? pagodaBaseRoofCol).lerp(roofSnowCol, snow * 0.72);
        mat.color.copy(roofTmpCol);
        mat.roughness = THREE.MathUtils.lerp(0.72, 0.9, snow);
      });
      pagodaRoofMatsRef.current.forEach((mat) => {
        if (!mat) return;
        roofTmpCol.copy(pagodaBaseRoofCol).lerp(roofSnowCol, snow * 0.72);
        mat.color.copy(roofTmpCol);
        mat.roughness = THREE.MathUtils.lerp(0.72, 0.9, snow);
      });
    }

    // Subtle independent grounded settles for village (55-86%) and pagoda (58-88%)
    if (pagodaGroupRef.current) {
      const s = isBreakMode ? 1 : g.pagodaSettle;
      pagodaGroupRef.current.position.y = -(1 - s) * 0.06;
    }
    if (villageGroupRef.current) {
      const s = isBreakMode ? 1 : g.villageSettle;
      villageGroupRef.current.position.y = -(1 - s) * 0.04;
    }

    // Warm shoji windows illuminate gracefully across 72-97% (or full moonlight break)
    const winLevel = isBreakMode ? 1 : g.windowLight * 0.85 + m.windowGlow * 0.15;
    windowMatsRef.current.forEach((mat) => {
      if (!mat) return;
      mat.emissiveIntensity = THREE.MathUtils.lerp(0.03, LIGHTING_CONFIG.emissive.windowBaseBloom, winLevel);
    });

    // Continuous overlapping per-lantern glow (each reward lantern reacts to its own Focus Path stone)
    lanternMatsRef.current.forEach((mat, i) => {
      if (!mat) return;
      const isRewardLit = Boolean(LANTERN_SPOTS[i]?.isReward && rewardFlags[i]);
      const level = isBreakMode ? 1 : m.lanternLevels[i] ?? 0;
      const boost = isRewardLit ? LIGHTING_CONFIG.emissive.lanternStep2Boost : 0;
      const flicker = level > 0.05 || boost > 0 ? Math.sin(t * 3.1 + i * 1.7) * 0.05 * Math.max(level, boost > 0 ? 0.6 : 0) : 0;
      const moodBase = level * (0.28 + m.lanternGlow * 0.8);
      mat.emissiveIntensity = Math.max(0.0, moodBase + boost + flicker);
    });

    lanternHalosRef.current.forEach((obj, i) => {
      if (!obj) return;
      const isRewardLit = Boolean(LANTERN_SPOTS[i]?.isReward && rewardFlags[i]);
      const level = isBreakMode ? 1 : m.lanternLevels[i] ?? 0;
      const effectiveLevel = isRewardLit ? Math.max(level, 0.9) : level;
      const visible = effectiveLevel > 0.015;
      obj.visible = visible;
      if (visible) {
        const s =
          (isRewardLit ? 1.48 : 0.65 + effectiveLevel * 0.56) *
          (0.95 + Math.sin(t * 2.4 + i) * 0.06);
        obj.scale.setScalar(s);
      }
      const spMat = lanternSpriteMatsRef.current[i];
      if (spMat) {
        spMat.opacity = effectiveLevel * (isRewardLit ? 0.92 : 0.72);
      }
      const poolMat = lanternPoolMatsRef.current[i];
      if (poolMat) {
        poolMat.opacity = effectiveLevel * (isRewardLit ? 0.62 : 0.4);
      }
    });

    if (wisteriaRef.current) {
      const bloom = g.treeBloom * pal.wisteriaScale;
      wisteriaRef.current.visible = bloom > 0.02;
      if (bloom > 0.02) {
        const swayScale = reducedMotion ? 0.28 : 1;
        WISTERIA_CLUSTERS.forEach((c, idx) => {
          const grp = wisteriaClusterRefs.current[idx];
          if (!grp) return;
          grp.scale.set(0.92 + bloom * 0.14, bloom * c.len, 0.92 + bloom * 0.14);
          grp.rotation.z = Math.sin(t * 0.85 + c.phase) * 0.042 * swayScale;
          grp.rotation.x = Math.cos(t * 0.68 + c.phase * 1.3) * 0.028 * swayScale;
        });
      }
    }

    // Soft rising tea-house warmth steam wisps
    steamRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const active = g.villagerActivity > 0.15;
      mesh.visible = active;
      if (!active) return;
      const cyc = ((t * (reducedMotion ? 0.18 : 0.34) + idx * 0.33) % 1);
      mesh.position.set(
        0.92 + Math.sin(cyc * Math.PI * 2 + idx) * 0.09,
        0.22 + cyc * 0.95,
        0.65,
      );
      mesh.scale.setScalar(0.1 + cyc * 0.22);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(cyc * Math.PI) * 0.24 * Math.min(1, g.villagerActivity * 1.4);
    });
  });

  return (
    <group name="japanese-village">
      {/* 1. Temple Pagoda crowning the upper-left hill (merged Pragoda.glb + procedural fallback) */}
      {(() => {
        const proceduralPagoda = (
          <group
            name="temple-pagoda"
            position={[PAGODA_ANCHOR.x, pagodaY - 0.12, PAGODA_ANCHOR.z]}
            rotation={[0, PAGODA_ANCHOR.rotY, 0]}
            scale={PAGODA_ANCHOR.scale}
          >
            {/* Stepped granite plinth */}
            <mesh position={[0, 0.22, 0]} castShadow={castShadow} receiveShadow={castShadow}>
              <boxGeometry args={[2.38, 0.44, 2.38]} />
              <meshStandardMaterial
                map={textures.stoneMap}
                bumpMap={textures.stoneBump}
                bumpScale={0.025}
                color="#9B9B90"
                roughness={0.92}
              />
            </mesh>
            <mesh position={[0, 0.46, 0]}>
              <boxGeometry args={[2.06, 0.08, 2.06]} />
              <meshStandardMaterial map={textures.woodMap} color="#6A4D38" roughness={0.86} />
            </mesh>
            {[0, 1, 2].map((tier) => {
              const s = 1 - tier * 0.2;
              const yBase = 0.5 + tier * 1.18;
              return (
                <group key={`tier-${tier}`} position={[0, yBase, 0]} scale={[s, 1, s]}>
                  <mesh position={[0, 0.42, 0]} castShadow={castShadow}>
                    <boxGeometry args={[1.64, 0.84, 1.64]} />
                    <meshStandardMaterial color="#F2ECE0" roughness={0.88} />
                  </mesh>
                  <mesh position={[0, 0.12, 0]}>
                    <boxGeometry args={[1.88, 0.06, 1.88]} />
                    <meshStandardMaterial color="#A83E33" roughness={0.76} />
                  </mesh>
                  <mesh position={[0, 0.42, 0.83]}>
                    <planeGeometry args={[0.88, 0.46]} />
                    <meshStandardMaterial
                      ref={(el) => {
                        windowMatsRef.current[tier] = el;
                      }}
                      color="#FAF0D4"
                      emissive={glowCol}
                      emissiveIntensity={0.22}
                      roughness={0.48}
                    />
                  </mesh>
                  {[-0.22, 0, 0.22].map((mx) => (
                    <mesh key={`pm-${mx}`} position={[mx, 0.42, 0.84]}>
                      <boxGeometry args={[0.026, 0.48, 0.02]} />
                      <meshStandardMaterial color="#584030" roughness={0.85} />
                    </mesh>
                  ))}
                  <mesh position={[0, 0.42, 0.84]}>
                    <boxGeometry args={[0.9, 0.026, 0.02]} />
                    <meshStandardMaterial color="#584030" roughness={0.85} />
                  </mesh>
                  {[
                    [-0.82, 0.82],
                    [0.82, 0.82],
                    [-0.82, -0.82],
                    [0.82, -0.82],
                  ].map(([px, pz], idx) => (
                    <mesh key={idx} position={[px, 0.42, pz]}>
                      <boxGeometry args={[0.12, 0.88, 0.12]} />
                      <meshStandardMaterial color="#A83E33" roughness={0.76} />
                    </mesh>
                  ))}
                  <mesh position={[0, 0.84, 0]}>
                    <boxGeometry args={[1.9, 0.08, 1.9]} />
                    <meshStandardMaterial color="#614231" roughness={0.84} />
                  </mesh>
                  <mesh geometry={geos.pagodaRoof} position={[0, 0.84, 0]} castShadow={castShadow}>
                    <meshStandardMaterial
                      ref={(el) => {
                        pagodaRoofMatsRef.current[tier] = el;
                      }}
                      map={textures.roofTileMap}
                      bumpMap={textures.roofTileBump}
                      bumpScale={0.048}
                      color="#9AA8B5"
                      roughness={0.72}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                  {[
                    [-1.36, 1.36],
                    [1.36, 1.36],
                  ].map(([bx, bz], bi) => (
                    <mesh key={`bell-${bi}`} position={[bx, 0.82, bz]}>
                      <coneGeometry args={[0.045, 0.08, 6]} />
                      <meshStandardMaterial color="#C8A256" metalness={0.55} roughness={0.35} />
                    </mesh>
                  ))}
                </group>
              );
            })}
            <mesh position={[0, 4.78, 0]}>
              <cylinderGeometry args={[0.03, 0.068, 1.08, 8]} />
              <meshStandardMaterial color="#C49F55" metalness={0.62} roughness={0.34} />
            </mesh>
            {[0, 1, 2, 3].map((r) => (
              <mesh key={`sr-${r}`} position={[0, 4.5 + r * 0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.085 - r * 0.01, 0.016, 6, 14]} />
                <meshStandardMaterial color="#D4B064" metalness={0.6} roughness={0.35} />
              </mesh>
            ))}
          </group>
        );
        return (
          <group ref={pagodaGroupRef}>
            {/* Subtle granite hillside plinth skirt seating the GLB pagoda firmly into the right slope */}
            <mesh
              position={[PAGODA_ANCHOR.x, pagodaY - 0.14, PAGODA_ANCHOR.z]}
              rotation={[0, PAGODA_ANCHOR.rotY, 0]}
              material={sharedVillageMats.foundationStone}
              receiveShadow={castShadow}
            >
              <boxGeometry args={[2.1 * PAGODA_ANCHOR.scale, 0.42, 2.1 * PAGODA_ANCHOR.scale]} />
            </mesh>
            <ModelErrorBoundary fallback={proceduralPagoda}>
              <Suspense fallback={proceduralPagoda}>
                <PragodaGLB
                  position={[PAGODA_ANCHOR.x, pagodaY, PAGODA_ANCHOR.z]}
                  rotY={PAGODA_ANCHOR.rotY}
                  scale={PAGODA_ANCHOR.scale}
                  castShadow={castShadow}
                  season={season}
                  growthRef={growthRef}
                />
              </Suspense>
            </ModelErrorBoundary>
          </group>
        );
      })()}



      {/* 2. Handcrafted Myojin-style wooden Torii gate */}
      <MyojinToriiGate
        position={[TORII_ANCHOR.x, toriiY, TORII_ANCHOR.z]}
        rotY={TORII_ANCHOR.rotY}
        textures={textures}
        castShadow={castShadow}
      />

      {/* 3. Custom Procedural Japanese Taiko-bashi Arched Bridge */}
      <TaikoBridge
        textures={textures}
        growthRef={growthRef}
        castShadow={castShadow}
        isBreakMode={isBreakMode}
      />

      {/* 4. Traditional village houses: tea-shop (noren/steam) & west cottage */}
      <group ref={villageGroupRef} name="village-houses">
        {VILLAGE_HOUSES.map((house, idx) => {
          const hy = groundHeightAt(house.x, house.z);
          const proceduralHouse = (
            <group
              key={house.id}
              position={[house.x, hy - 0.12, house.z]}
              rotation={[0, house.rotY, 0]}
            >
              {/* Stone foundation */}
              <mesh position={[0, 0.1, 0]} castShadow={castShadow} receiveShadow={castShadow}>
                <boxGeometry args={[house.w + 0.14, 0.22, house.d + 0.14]} />
                <meshStandardMaterial
                  map={textures.stoneMap}
                  bumpMap={textures.stoneBump}
                  bumpScale={0.025}
                  color="#96968C"
                  roughness={0.92}
                />
              </mesh>
              {/* Plaster walls */}
              <mesh position={[0, house.h * 0.5 + 0.16, 0]} castShadow={castShadow}>
                <boxGeometry args={[house.w, house.h, house.d]} />
                <meshStandardMaterial color="#EFE7D8" roughness={0.88} />
              </mesh>
              {/* Dark cedar timber siding skirt (lower wall) */}
              <mesh position={[0, 0.34, 0]}>
                <boxGeometry args={[house.w + 0.02, 0.34, house.d + 0.02]} />
                <meshStandardMaterial
                  map={textures.woodMap}
                  bumpMap={textures.woodBump}
                  bumpScale={0.02}
                  color="#644A36"
                  roughness={0.88}
                />
              </mesh>
              {/* Timber corner posts */}
              {[
                [-house.w * 0.49, house.d * 0.49],
                [house.w * 0.49, house.d * 0.49],
                [-house.w * 0.49, -house.d * 0.49],
                [house.w * 0.49, -house.d * 0.49],
              ].map(([px, pz], i) => (
                <mesh key={i} position={[px, house.h * 0.5 + 0.16, pz]}>
                  <boxGeometry args={[0.1, house.h + 0.04, 0.1]} />
                  <meshStandardMaterial color="#584030" roughness={0.86} />
                </mesh>
              ))}
              {/* Glowing shoji sliding window with dark cedar lattice */}
              <group position={[0, house.h * 0.42 + 0.18, house.d * 0.5 + 0.015]}>
                <mesh>
                  <planeGeometry args={[house.w * 0.62, Math.min(0.62, house.h * 0.55)]} />
                  <meshStandardMaterial
                    ref={(el) => {
                      windowMatsRef.current[3 + idx] = el;
                    }}
                    color="#FAF0D2"
                    emissive={glowCol}
                    emissiveIntensity={0.2}
                    roughness={0.48}
                  />
                </mesh>
                {[-0.22, 0, 0.22].map((frac) => (
                  <mesh key={`hm-${frac}`} position={[house.w * 0.62 * frac, 0, 0.012]}>
                    <boxGeometry args={[0.026, Math.min(0.63, house.h * 0.56), 0.018]} />
                    <meshStandardMaterial color="#563E2F" roughness={0.86} />
                  </mesh>
                ))}
                <mesh position={[0, 0, 0.012]}>
                  <boxGeometry args={[house.w * 0.64, 0.026, 0.018]} />
                  <meshStandardMaterial color="#563E2F" roughness={0.86} />
                </mesh>
              </group>
              {/* Extended engawa wooden veranda deck with support posts & bamboo eave poles */}
              <mesh position={[0, 0.19, house.d * 0.5 + 0.22]} castShadow={castShadow} receiveShadow={castShadow}>
                <boxGeometry args={[house.w + 0.12, 0.06, 0.44]} />
                <meshStandardMaterial map={textures.woodMap} color="#5B4230" roughness={0.86} />
              </mesh>
              {[-house.w * 0.44, 0, house.w * 0.44].map((sx, si) => (
                <mesh
                  key={`es-${si}`}
                  position={[sx, 0.03, house.d * 0.5 + 0.36]}
                  material={sharedVillageMats.engawaPost}
                >
                  <boxGeometry args={[0.065, 0.34, 0.065]} />
                </mesh>
              ))}
              {[-house.w * 0.46, house.w * 0.46].map((ex, ei) => (
                <mesh key={`ep-${ei}`} position={[ex, 0.62, house.d * 0.5 + 0.36]}>
                  <cylinderGeometry args={[0.036, 0.04, 0.88, 6]} />
                  <meshStandardMaterial color="#6D7A4D" roughness={0.78} />
                </mesh>
              ))}
              {/* Subtle bamboo front eave overhang with fascia trim */}
              <mesh position={[0, house.h * 0.84, house.d * 0.5 + 0.26]} rotation={[0.24, 0, 0]}>
                <boxGeometry args={[house.w + 0.28, 0.045, 0.56]} />
                <meshStandardMaterial color="#455058" roughness={0.78} />
              </mesh>
              <mesh
                position={[0, house.h * 0.84 - 0.072, house.d * 0.5 + 0.525]}
                material={sharedVillageMats.engawaPost}
              >
                <boxGeometry args={[house.w + 0.29, 0.036, 0.04]} />
              </mesh>
              {/* Curved flared kawara tiled roof */}
              <mesh
                geometry={geos.houseRoof}
                position={[0, house.h + 0.12, 0]}
                scale={[house.w * 0.58, 1, house.d * 0.68]}
                castShadow={castShadow}
              >
                <meshStandardMaterial
                  ref={(el) => {
                    houseRoofMatsRef.current[idx] = el;
                  }}
                  map={textures.roofTileMap}
                  bumpMap={textures.roofTileBump}
                  bumpScale={0.048}
                  color={house.roofColor}
                  roughness={0.72}
                  side={THREE.DoubleSide}
                />
              </mesh>
              {/* Ridge cap beam with traditional end-caps (onigawara) */}
              <mesh position={[0, house.h + 0.9, 0]}>
                <boxGeometry args={[house.w * 0.26, 0.085, 0.12]} />
                <meshStandardMaterial color="#2D3338" roughness={0.8} />
              </mesh>
              {[-house.w * 0.14, house.w * 0.14].map((ox, oi) => (
                <mesh key={`og-${oi}`} position={[ox, house.h + 0.93, 0]}>
                  <boxGeometry args={[0.055, 0.13, 0.14]} />
                  <meshStandardMaterial color="#252B30" roughness={0.82} />
                </mesh>
              ))}
              {/* Tea shop indigo noren curtain, warm chochin lantern & gentle steam wisps */}
              {house.isShop && (
                <group position={[0, 0.84, house.d * 0.5 + 0.12]}>
                  {[-0.45, 0, 0.45].map((nx, i) => (
                    <mesh key={i} position={[nx, -0.1, 0]}>
                      <boxGeometry args={[0.38, 0.28, 0.025]} />
                      <meshStandardMaterial color="#304564" roughness={0.86} />
                    </mesh>
                  ))}
                  <mesh position={[0.92, -0.05, 0.08]}>
                    <sphereGeometry args={[0.11, 10, 8]} />
                    <meshStandardMaterial
                      color="#FFF0C8"
                      emissive="#FFBC72"
                      emissiveIntensity={0.95}
                      roughness={0.42}
                    />
                  </mesh>
                  {[0, 1, 2].map((si) => (
                    <mesh
                      key={`st-${si}`}
                      ref={(el) => {
                        steamRefs.current[si] = el;
                      }}
                      visible={false}
                    >
                      <sphereGeometry args={[1, 7, 6]} />
                      <meshBasicMaterial color="#F8F5EE" transparent opacity={0.18} depthWrite={false} />
                    </mesh>
                  ))}
                </group>
              )}
            </group>
          );

          return proceduralHouse;
        })}
      </group>

      {/* 5. Open-beam Wisteria Trellis Pergola draped with tapered lilac racemes */}
      <group
        name="wisteria-pergola"
        position={[WISTERIA_ANCHOR.x, wisteriaY - 0.06, WISTERIA_ANCHOR.z]}
        rotation={[0, WISTERIA_ANCHOR.rotY, 0]}
      >
        {[
          [-0.85, -0.45],
          [0.85, -0.45],
          [-0.85, 0.45],
          [0.85, 0.45],
        ].map(([px, pz], i) => (
          <group key={i} position={[px, 0, pz]}>
            {/* Grounded stone post plinth */}
            <mesh
              position={[0, 0.06, 0]}
              material={sharedVillageMats.foundationStone}
              castShadow={castShadow}
              receiveShadow={castShadow}
            >
              <cylinderGeometry args={[0.095, 0.125, 0.16, 7]} />
            </mesh>
            <mesh
              position={[0, 0.92, 0]}
              material={sharedVillageMats.pergolaWood}
              castShadow={castShadow}
            >
              <cylinderGeometry args={[0.055, 0.065, 1.74, 7]} />
            </mesh>
            {/* Angled corner knee brace joining post to main longitudinal beam */}
            <mesh
              position={[px < 0 ? 0.14 : -0.14, 1.62, 0]}
              rotation={[0, 0, px < 0 ? -0.78 : 0.78]}
              material={sharedVillageMats.pergolaRafter}
            >
              <boxGeometry args={[0.042, 0.34, 0.046]} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 1.76, -0.45]} material={sharedVillageMats.pergolaWood}>
          <boxGeometry args={[2.12, 0.085, 0.085]} />
        </mesh>
        <mesh position={[0, 1.76, 0.45]} material={sharedVillageMats.pergolaWood}>
          <boxGeometry args={[2.12, 0.085, 0.085]} />
        </mesh>
        {[-0.82, -0.5, -0.18, 0.14, 0.46, 0.78].map((rx) => (
          <mesh key={`rf-${rx}`} position={[rx, 1.82, 0]} material={sharedVillageMats.pergolaRafter}>
            <boxGeometry args={[0.055, 0.055, 1.18]} />
          </mesh>
        ))}
        {/* Layered green vine canopy clusters */}
        {[
          [-0.64, 1.9, 0.2],
          [0.0, 1.92, -0.1],
          [0.62, 1.9, 0.16],
          [-0.18, 1.93, 0.22],
        ].map(([vx, vy, vz], idx) => (
          <mesh
            key={`vn-${idx}`}
            geometry={geos.vineCluster}
            material={sharedVillageMats.vineMat}
            position={[vx, vy, vz]}
            rotation={[0, idx * 1.1, 0]}
          />
        ))}
        {/* Cascading tapered lilac wisteria blossom racemes anchored at the rafters */}
        <group ref={wisteriaRef} position={[0, 1.77, 0]}>
          {WISTERIA_CLUSTERS.map((c, i) => (
            <group
              key={`wg-${i}`}
              ref={(el) => {
                wisteriaClusterRefs.current[i] = el;
              }}
              position={[c.x, 0, c.z]}
              scale={[1, c.len, 1]}
            >
              {[0, Math.PI / 2].map((ry) => (
                <mesh
                  key={ry}
                  geometry={geos.wisteriaRaceme}
                  material={sharedVillageMats.wisteriaTints[c.tint]}
                  rotation={[0, ry + i * 0.37, 0]}
                />
              ))}
            </group>
          ))}
        </group>
      </group>

      {/* 6. Six traditional Japanese Stone Lanterns (merged Stone_Lantern.glb + procedural fallback) */}
      {(() => {
        const proceduralLanterns = (
          <group name="stone-lanterns">
            {LANTERN_SPOTS.map((l, idx) => {
              const ly = groundHeightAt(l.x, l.z);
              const litByTask = l.isReward && Boolean(rewardFlags[idx]);
              return (
                <group key={`tl-${idx}`} position={[l.x, ly - 0.04, l.z]} scale={l.scale}>
                  <mesh position={[0, 0.07, 0]} castShadow={castShadow}>
                    <cylinderGeometry args={[0.16, 0.21, 0.14, 8]} />
                    <meshStandardMaterial map={textures.stoneMap} color="#B4B1A5" roughness={0.9} />
                  </mesh>
                  <mesh position={[0, 0.35, 0]} castShadow={castShadow}>
                    <cylinderGeometry args={[0.052, 0.066, 0.48, 8]} />
                    <meshStandardMaterial map={textures.stoneMap} color="#A6A397" roughness={0.9} />
                  </mesh>
                  <mesh position={[0, 0.61, 0]}>
                    <boxGeometry args={[0.25, 0.05, 0.25]} />
                    <meshStandardMaterial map={textures.stoneMap} color="#969287" roughness={0.9} />
                  </mesh>
                  <mesh position={[0, 0.72, 0]}>
                    <boxGeometry args={[0.145, 0.18, 0.145]} />
                    <meshStandardMaterial
                      ref={(el) => {
                        lanternMatsRef.current[idx] = el;
                      }}
                      color="#FCF4DA"
                      emissive={glowCol}
                      emissiveIntensity={0.25}
                      roughness={0.42}
                    />
                  </mesh>
                  <mesh
                    ref={(el) => {
                      lanternHalosRef.current[idx] = el;
                    }}
                    position={[0, 0.72, 0]}
                    visible={false}
                  >
                    <sphereGeometry args={[0.32, 10, 8]} />
                    <meshBasicMaterial
                      color={litByTask ? '#FFD466' : glowCol}
                      transparent
                      opacity={litByTask ? 0.42 : 0.24}
                      depthWrite={false}
                    />
                  </mesh>
                  <mesh geometry={geos.lanternRoof} position={[0, 0.81, 0]} castShadow={castShadow}>
                    <meshStandardMaterial map={textures.stoneMap} color="#8D8A7E" roughness={0.88} side={THREE.DoubleSide} />
                  </mesh>
                  <mesh position={[0, 0.98, 0]}>
                    <sphereGeometry args={[0.036, 7, 6]} />
                    <meshStandardMaterial map={textures.stoneMap} color="#7F7E73" roughness={0.88} />
                  </mesh>
                </group>
              );
            })}
          </group>
        );

        return (
          <ModelErrorBoundary fallback={proceduralLanterns}>
            <Suspense fallback={proceduralLanterns}>
              <GlbStoneLanterns
                lanternMatsRef={lanternMatsRef}
                lanternHalosRef={lanternHalosRef}
                lanternSpriteMatsRef={lanternSpriteMatsRef}
                lanternPoolMatsRef={lanternPoolMatsRef}
                step1Done={step1Done}
                step2Done={step2Done}
                step3Done={step3Done}
                glowCol={glowCol}
                castShadow={castShadow}
              />
            </Suspense>
          </ModelErrorBoundary>
        );
      })()}

      {/* 7. Subtle strolling village inhabitants */}
      <group name="villagers">
        {VILLAGER_DATA.map((v, idx) => (
          <VillagerActor key={idx} data={v} growthRef={growthRef} reducedMotion={reducedMotion} />
        ))}
      </group>
    </group>
  );
}
