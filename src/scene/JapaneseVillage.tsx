import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { JAPANESE_THEME } from '../utils/japaneseTheme';
import { computeGardenGrowth } from '../utils/growthMath';
import { createCurvedKasagiGeometry, createCurvedRoofGeometry, createFoliageCardClusterGeometry } from './geometries';
import {
  BRIDGE_ANCHOR,
  LANTERN_SPOTS,
  PAGODA_ANCHOR,
  POND_CENTER,
  TORII_ANCHOR,
  VILLAGE_HOUSES,
  WISTERIA_ANCHOR,
  groundHeightAt,
} from './terrain';
import { GardenTextureSet } from './textures';
import {
  BridgeGLB,
  ModelErrorBoundary,
  PragodaGLB,
  ToriiGateGLB,
  useNormalizedStoneLantern,
} from './ModelRegistry';
import { getBridgeEndpoints } from './layout';
import { LIGHTING_CONFIG } from './lightingConfig';
import { computeBreakMood, computeMood } from './mood';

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
  lanternsLitByTask,
  castShadow,
}: {
  lanternMatsRef: React.MutableRefObject<(THREE.MeshStandardMaterial | null)[]>;
  lanternHalosRef: React.MutableRefObject<(THREE.Mesh | null)[]>;
  lanternsLitByTask: boolean;
  glowCol: string;
  castShadow: boolean;
}) {
  const { stoneGeo, fireboxGeo, glassGeo } = useNormalizedStoneLantern();
  const glowTex = useMemo(() => createLanternGlowTexture(), []);
  useEffect(() => () => glowTex.dispose(), [glowTex]);

  return (
    <group name="stone-lanterns-glb">
      {LANTERN_SPOTS.map((l, idx) => {
        const ly = groundHeightAt(l.x, l.z);
        return (
          <group
            key={`tl-glb-${idx}`}
            position={[l.x, ly - 0.03, l.z]}
            rotation={[0, idx * 0.9, 0]}
            scale={l.scale * 0.9}
          >
            {stoneGeo && (
              <mesh geometry={stoneGeo} castShadow={castShadow} receiveShadow={castShadow}>
                <meshStandardMaterial color="#969285" roughness={0.9} metalness={0} />
              </mesh>
            )}
            {fireboxGeo && (
              <mesh geometry={fireboxGeo}>
                <meshStandardMaterial
                  ref={(el) => {
                    lanternMatsRef.current[idx] = el;
                  }}
                  color="#FFE09C"
                  emissive="#FF9420"
                  emissiveIntensity={0.48}
                  roughness={0.32}
                  metalness={0}
                />
              </mesh>
            )}
            {glassGeo && (
              <mesh geometry={glassGeo}>
                <meshStandardMaterial
                  color="#FFF2D6"
                  transparent
                  opacity={0.28}
                  roughness={0.2}
                  depthWrite={false}
                  side={THREE.DoubleSide}
                />
              </mesh>
            )}
            <group
              ref={(el) => {
                lanternHalosRef.current[idx] = el as unknown as THREE.Mesh;
              }}
              visible={false}
            >
              {/* Soft feathered amber firebox halo billboard */}
              <sprite position={[0, 0.58, 0]} scale={[1.05, 1.05, 1]}>
                <spriteMaterial
                  map={glowTex}
                  color={l.isReward && lanternsLitByTask ? '#FFD870' : '#FFB856'}
                  transparent
                  opacity={l.isReward && lanternsLitByTask ? 0.95 : 0.72}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </sprite>
              {/* Soft feathered amber ground light pool beneath the lantern */}
              <mesh position={[0, 0.058, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[1.9, 1.9]} />
                <meshBasicMaterial
                  map={glowTex}
                  color="#FFA83E"
                  transparent
                  opacity={l.isReward && lanternsLitByTask ? 0.65 : 0.42}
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
  completedSteps: number;
  reducedMotion: boolean;
  castShadow: boolean;
  isBreakMode?: boolean;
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
  completedSteps,
  reducedMotion,
  castShadow,
  isBreakMode = false,
}: JapaneseVillageProps) {
  const windowMatsRef = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const lanternMatsRef = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const lanternHalosRef = useRef<(THREE.Mesh | null)[]>([]);
  const wisteriaRef = useRef<THREE.Group>(null);
  const steamRefs = useRef<(THREE.Mesh | null)[]>([]);

  const geos = useMemo(() => {
    return {
      pagodaRoof: createCurvedRoofGeometry(1.48, 1.48, 0.62, 6),
      houseRoof: createCurvedRoofGeometry(1.18, 1.06, 0.78, 6),
      kasagiMain: createCurvedKasagiGeometry(2.62, 0.14, 0.24, 0.18, 14),
      kasagiCap: createCurvedKasagiGeometry(2.74, 0.075, 0.29, 0.2, 14),
      lanternRoof: createCurvedRoofGeometry(0.24, 0.24, 0.16, 4),
      vineCluster: createFoliageCardClusterGeometry(0.75, 0.14, 0.42),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const pagodaY = useMemo(() => groundHeightAt(PAGODA_ANCHOR.x, PAGODA_ANCHOR.z), []);
  const toriiY = useMemo(() => groundHeightAt(TORII_ANCHOR.x, TORII_ANCHOR.z), []);
  const bridgeY = useMemo(() => {
    const { start, end } = getBridgeEndpoints();
    const startY = groundHeightAt(start[0], start[1]);
    const endY = groundHeightAt(end[0], end[1]);
    const pondBase = groundHeightAt(POND_CENTER[0], POND_CENTER[1]);
    return Math.max(startY, endY, pondBase + 0.34) + 0.04;
  }, []);
  const wisteriaY = useMemo(() => groundHeightAt(WISTERIA_ANCHOR.x, WISTERIA_ANCHOR.z), []);
  const lanternsLitByTask = completedSteps >= 2;
  const glowCol = JAPANESE_THEME.lanternGlow;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const g = computeGardenGrowth(growthRef.current);
    const m = isBreakMode ? computeBreakMood() : computeMood(growthRef.current);

    windowMatsRef.current.forEach((mat) => {
      if (!mat) return;
      mat.emissiveIntensity = THREE.MathUtils.lerp(0.04, 1.65, m.windowGlow);
    });

    lanternMatsRef.current.forEach((mat, i) => {
      if (!mat) return;
      const isReward = LANTERN_SPOTS[i]?.isReward;
      const isLitByMood = i < m.lanternLitCount;
      const boost = isReward && lanternsLitByTask ? LIGHTING_CONFIG.emissive.lanternStep2Boost : 0;
      const flicker = isLitByMood || boost > 0 ? Math.sin(t * 3.1 + i * 1.7) * 0.08 : 0;
      const moodBase = isLitByMood ? 0.35 + m.lanternGlow * 1.35 : m.lanternGlow * 0.12;
      mat.emissiveIntensity = Math.max(0.0, moodBase + boost + flicker);
    });

    lanternHalosRef.current.forEach((mesh, i) => {
      if (!mesh) return;
      const isReward = LANTERN_SPOTS[i]?.isReward;
      const isLitByMood = i < m.lanternLitCount;
      const visible = (isReward && lanternsLitByTask) || isLitByMood;
      mesh.visible = visible;
      if (visible) {
        const s =
          (isReward && lanternsLitByTask ? 1.55 : 0.72 + m.lanternGlow * 0.48) *
          (0.94 + Math.sin(t * 2.4 + i) * 0.08);
        mesh.scale.setScalar(s);
      }
    });

    if (wisteriaRef.current) {
      const bloom = Math.max(0.18, g.treeBloom);
      wisteriaRef.current.scale.set(1, bloom, 1);
      wisteriaRef.current.rotation.z = Math.sin(t * 0.9) * 0.025;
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
          <ModelErrorBoundary fallback={proceduralPagoda}>
            <Suspense fallback={proceduralPagoda}>
              <PragodaGLB
                position={[PAGODA_ANCHOR.x, pagodaY, PAGODA_ANCHOR.z]}
                rotY={PAGODA_ANCHOR.rotY}
                scale={PAGODA_ANCHOR.scale}
                castShadow={castShadow}
              />
            </Suspense>
          </ModelErrorBoundary>
        );
      })()}

      {/* 2. Vermilion Torii Gate (tori_gate.glb aligned + procedural fallback) */}
      {(() => {
        const proceduralTorii = (
          <group
            name="torii-gate-fallback"
            position={[TORII_ANCHOR.x, toriiY - 0.08, TORII_ANCHOR.z]}
            rotation={[0, TORII_ANCHOR.rotY, 0]}
          >
            {[-0.82, 0.82].map((px, i) => (
              <group key={i} position={[px, 0, 0]}>
                <mesh position={[0, 0.15, 0]} castShadow={castShadow}>
                  <cylinderGeometry args={[0.155, 0.19, 0.3, 10]} />
                  <meshStandardMaterial map={textures.stoneMap} color="#585B56" roughness={0.9} />
                </mesh>
                <mesh position={[0, 1.06, 0]} castShadow={castShadow}>
                  <cylinderGeometry args={[0.092, 0.118, 1.88, 10]} />
                  <meshStandardMaterial color="#C04332" roughness={0.68} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 1.56, 0]} castShadow={castShadow}>
              <boxGeometry args={[2.26, 0.12, 0.12]} />
              <meshStandardMaterial color="#C04332" roughness={0.68} />
            </mesh>
            <mesh position={[0, 1.78, 0.04]}>
              <boxGeometry args={[0.26, 0.36, 0.06]} />
              <meshStandardMaterial color="#C8A256" metalness={0.45} roughness={0.42} />
            </mesh>
            <mesh position={[0, 1.78, 0.058]}>
              <boxGeometry args={[0.2, 0.3, 0.04]} />
              <meshStandardMaterial color="#252320" roughness={0.74} />
            </mesh>
            <mesh geometry={geos.kasagiMain} position={[0, 1.98, 0]} castShadow={castShadow}>
              <meshStandardMaterial color="#B83E2F" roughness={0.68} />
            </mesh>
            <mesh geometry={geos.kasagiCap} position={[0, 2.08, 0]}>
              <meshStandardMaterial color="#2F3438" roughness={0.78} />
            </mesh>
          </group>
        );
        return (
          <ModelErrorBoundary fallback={proceduralTorii}>
            <Suspense fallback={proceduralTorii}>
              <ToriiGateGLB
                position={[TORII_ANCHOR.x, toriiY, TORII_ANCHOR.z]}
                rotY={TORII_ANCHOR.rotY}
                castShadow={castShadow}
              />
            </Suspense>
          </ModelErrorBoundary>
        );
      })()}

      {/* 3. Arched Japanese Bridge (Bridge.glb + procedural fallback) */}
      {(() => {
        const proceduralBridge = (
          <group
            name="arched-bridge"
            position={[BRIDGE_ANCHOR.x, bridgeY + 0.02, BRIDGE_ANCHOR.z]}
            rotation={[0, BRIDGE_ANCHOR.rotY, 0]}
          >
            {[-1.18, 1.18].map((ax, i) => (
              <mesh key={`ab-${i}`} position={[ax, 0.04, 0]} receiveShadow={castShadow}>
                <boxGeometry args={[0.32, 0.2, 1.05]} />
                <meshStandardMaterial map={textures.stoneMap} color="#9C9A8E" roughness={0.92} />
              </mesh>
            ))}
            {[-0.86, -0.43, 0, 0.43, 0.86].map((bx, i) => {
              const archY = Math.cos((bx / 1.15) * (Math.PI * 0.46)) * 0.36;
              const tilt = -Math.sin((bx / 1.15) * (Math.PI * 0.46)) * 0.38;
              return (
                <group key={`bd-${i}`} position={[bx, archY, 0]} rotation={[0, 0, tilt]}>
                  <mesh castShadow={castShadow} receiveShadow={castShadow}>
                    <boxGeometry args={[0.48, 0.09, 0.88]} />
                    <meshStandardMaterial
                      map={textures.woodMap}
                      bumpMap={textures.woodBump}
                      bumpScale={0.025}
                      color="#9C7552"
                      roughness={0.82}
                    />
                  </mesh>
                  {[-0.41, 0.41].map((rz, j) => (
                    <group key={j} position={[0, 0.22, rz]}>
                      <mesh position={[0, -0.02, 0]} castShadow={castShadow}>
                        <boxGeometry args={[0.062, 0.42, 0.062]} />
                        <meshStandardMaterial color="#B94132" roughness={0.66} />
                      </mesh>
                      <mesh position={[0, 0.02, 0]}>
                        <boxGeometry args={[0.52, 0.04, 0.045]} />
                        <meshStandardMaterial color="#A83A2C" roughness={0.68} />
                      </mesh>
                      <mesh position={[0, 0.19, 0]} castShadow={castShadow}>
                        <boxGeometry args={[0.54, 0.068, 0.078]} />
                        <meshStandardMaterial color="#C64B3B" roughness={0.64} />
                      </mesh>
                      {(i === 0 || i === 2 || i === 4) && (
                        <mesh position={[0, 0.26, 0]}>
                          <sphereGeometry args={[i === 2 ? 0.052 : 0.042, 8, 6]} />
                          <meshStandardMaterial color="#D4B064" metalness={0.58} roughness={0.32} />
                        </mesh>
                      )}
                    </group>
                  ))}
                </group>
              );
            })}
          </group>
        );
        return (
          <ModelErrorBoundary fallback={proceduralBridge}>
            <Suspense fallback={proceduralBridge}>
              <BridgeGLB
                position={[BRIDGE_ANCHOR.x, bridgeY, BRIDGE_ANCHOR.z]}
                rotY={BRIDGE_ANCHOR.rotY}
                castShadow={castShadow}
              />
            </Suspense>
          </ModelErrorBoundary>
        );
      })()}

      {/* 4. Traditional village houses: House_2 (inn), House_1 (east-cottage, west-home), tea-shop (procedural noren/steam) & tucked pavilion */}
      <group name="village-houses">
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
              {/* Extended engawa wooden veranda deck & bamboo eave poles for authentic Japanese minka silhouette */}
              <mesh position={[0, 0.19, house.d * 0.5 + 0.22]} castShadow={castShadow} receiveShadow={castShadow}>
                <boxGeometry args={[house.w + 0.12, 0.06, 0.44]} />
                <meshStandardMaterial map={textures.woodMap} color="#5B4230" roughness={0.86} />
              </mesh>
              {[-house.w * 0.46, house.w * 0.46].map((ex, ei) => (
                <mesh key={`ep-${ei}`} position={[ex, 0.62, house.d * 0.5 + 0.36]}>
                  <cylinderGeometry args={[0.036, 0.04, 0.88, 6]} />
                  <meshStandardMaterial color="#6D7A4D" roughness={0.78} />
                </mesh>
              ))}
              {/* Subtle bamboo front eave overhang */}
              <mesh position={[0, house.h * 0.84, house.d * 0.5 + 0.26]} rotation={[0.24, 0, 0]}>
                <boxGeometry args={[house.w + 0.28, 0.045, 0.56]} />
                <meshStandardMaterial color="#455058" roughness={0.78} />
              </mesh>
              {/* Curved flared kawara tiled roof */}
              <mesh
                geometry={geos.houseRoof}
                position={[0, house.h + 0.12, 0]}
                scale={[house.w * 0.58, 1, house.d * 0.68]}
                castShadow={castShadow}
              >
                <meshStandardMaterial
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
                      emissive="#FFBA5A"
                      emissiveIntensity={1.25}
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

      {/* 5. Open-beam Wisteria Trellis Pergola draped with cutout lilac racemes */}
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
          <mesh key={i} position={[px, 0.88, pz]} castShadow={castShadow}>
            <cylinderGeometry args={[0.055, 0.065, 1.82, 7]} />
            <meshStandardMaterial map={textures.woodMap} color="#7A5A42" roughness={0.86} />
          </mesh>
        ))}
        <mesh position={[0, 1.76, -0.45]}>
          <boxGeometry args={[2.08, 0.08, 0.08]} />
          <meshStandardMaterial map={textures.woodMap} color="#7E5E46" roughness={0.86} />
        </mesh>
        <mesh position={[0, 1.76, 0.45]}>
          <boxGeometry args={[2.08, 0.08, 0.08]} />
          <meshStandardMaterial map={textures.woodMap} color="#7E5E46" roughness={0.86} />
        </mesh>
        {[-0.78, -0.46, -0.15, 0.16, 0.48, 0.78].map((rx) => (
          <mesh key={`rf-${rx}`} position={[rx, 1.82, 0]}>
            <boxGeometry args={[0.055, 0.055, 1.16]} />
            <meshStandardMaterial map={textures.woodMap} color="#8B6A50" roughness={0.86} />
          </mesh>
        ))}
        {/* Layered green vine canopy clusters */}
        {[
          [-0.64, 1.9, 0.2],
          [0.0, 1.92, -0.1],
          [0.62, 1.9, 0.16],
          [-0.18, 1.93, 0.22],
        ].map(([vx, vy, vz], idx) => (
          <mesh key={`vn-${idx}`} geometry={geos.vineCluster} position={[vx, vy, vz]} rotation={[0, idx * 1.1, 0]}>
            <meshStandardMaterial
              map={textures.pineNeedleMap}
              alphaTest={0.38}
              color="#CBE2C3"
              roughness={0.86}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
        {/* Cascading alpha-cutout lilac wisteria blossom racemes */}
        <group ref={wisteriaRef} position={[0, 1.74, 0]}>
          {[
            [-0.74, 0.34, 0.72],
            [-0.48, -0.16, 0.84],
            [-0.24, 0.4, 0.78],
            [-0.04, -0.28, 0.66],
            [0.18, 0.36, 0.8],
            [0.38, -0.18, 0.68],
            [0.58, 0.3, 0.74],
            [0.74, -0.06, 0.62],
          ].map(([wx, wz, len], i) => (
            <group key={`wg-${i}`} position={[wx, -len * 0.48, wz]}>
              {[0, Math.PI / 2].map((ry) => (
                <mesh key={ry} rotation={[0, ry + i * 0.3, 0]}>
                  <planeGeometry args={[0.3, len]} />
                  <meshStandardMaterial
                    map={textures.wisteriaSprayMap}
                    alphaTest={0.34}
                    color="#FFFFFF"
                    roughness={0.56}
                    side={THREE.DoubleSide}
                  />
                </mesh>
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
                      color={l.isReward && lanternsLitByTask ? '#FFD466' : glowCol}
                      transparent
                      opacity={l.isReward && lanternsLitByTask ? 0.42 : 0.24}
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
                lanternsLitByTask={lanternsLitByTask}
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
