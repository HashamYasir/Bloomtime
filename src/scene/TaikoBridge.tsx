import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { computeGardenGrowth } from '../utils/growthMath';
import { BRIDGE_ANCHOR, getBridgeEndpoints } from './layout';
import { GardenTextureSet } from './textures';
import { POND_MAX_SURFACE_Y, groundHeightAt } from './terrain';

const PALETTE = {
  cedar: '#9E694B',
  cedarDawn: '#7E756D',
  timber: '#5D4334',
  timberDawn: '#54514E',
  vermilion: '#B45038',
  vermilionDawn: '#896C64',
  bronze: '#665847',
  bronzeDawn: '#646562',
  stone: '#7E8074',
  moss: '#6B7C50',
  mossDawn: '#727666',
} as const;

const HALF_SPAN = BRIDGE_ANCHOR.span * 0.5;
const DECK_HALF_WIDTH = 0.52;
const ARCH_RISE = 0.72;
const PLANK_COUNT = 28;
const RAIL_POST_US = [-0.94, -0.58, -0.22, 0.22, 0.58, 0.94] as const;

/**
 * Shared arch elevation curve (single source of truth for planks, stringers,
 * cross-ties, posts, giboshi caps, handrails, secondary rails & abutments).
 */
export function bridgeArchY(u: number): number {
  const c = Math.max(-1, Math.min(1, u));
  return Math.cos(c * Math.PI * 0.5) * ARCH_RISE;
}

/** First derivative dy/dx in local bridge coordinates (where x = u * HALF_SPAN). */
export function bridgeArchAngle(u: number): number {
  const c = Math.max(-1, Math.min(1, u));
  const dydu = -Math.sin(c * Math.PI * 0.5) * (Math.PI * 0.5) * ARCH_RISE;
  const dydx = dydu / HALF_SPAN;
  return Math.atan(dydx);
}

/** Builds a smooth rectangular bar extruded along the shared bridge arch curve. */
function buildCurvedBeamGeometry(
  yOffset: number,
  height: number,
  width: number,
  uStart = -1.03,
  uEnd = 1.03,
  segments = 32,
  tipLift = 0,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hh = height * 0.5;
  const hw = width * 0.5;
  const r = Math.min(hh, hw) * 0.28;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = THREE.MathUtils.lerp(uStart, uEnd, t);
    const edgeFactor = Math.pow(Math.max(0, Math.abs(u) - 0.88) / 0.15, 2);
    pts.push(new THREE.Vector3(u * HALF_SPAN, bridgeArchY(u) + yOffset + edgeFactor * tipLift, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: segments,
    bevelEnabled: false,
    extrudePath: curve,
  });
  geo.computeVertexNormals();
  return geo;
}

/** Beveled cedar plank geometry with chamfered top & bottom edges. */
function buildBeveledPlankGeometry(lengthX: number, thicknessY: number, widthZ: number): THREE.BufferGeometry {
  const hw = widthZ * 0.5;
  const hl = lengthX * 0.5;
  const ch = 0.008;
  const shape = new THREE.Shape();
  shape.moveTo(-hl + ch, -hw);
  shape.lineTo(hl - ch, -hw);
  shape.lineTo(hl, -hw + ch);
  shape.lineTo(hl, hw - ch);
  shape.lineTo(hl - ch, hw);
  shape.lineTo(-hl + ch, hw);
  shape.lineTo(-hl, hw - ch);
  shape.lineTo(-hl, -hw + ch);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thicknessY,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.009,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, thicknessY * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Traditional lotus-bud bronze giboshi finial cap geometry (turned Lathe). */
function buildGiboshiGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.044, 0.032),
    new THREE.Vector2(0.037, 0.04),
    new THREE.Vector2(0.042, 0.068),
    new THREE.Vector2(0.034, 0.105),
    new THREE.Vector2(0.014, 0.145),
    new THREE.Vector2(0.002, 0.168),
    new THREE.Vector2(0.0, 0.172),
  ];
  const geo = new THREE.LatheGeometry(profile, 14);
  geo.computeVertexNormals();
  return geo;
}

interface TaikoBridgeProps {
  textures: GardenTextureSet;
  growthRef: React.MutableRefObject<number>;
  castShadow: boolean;
  isBreakMode?: boolean;
}

/**
 * Custom procedural Japanese Taiko-bashi arched bridge derived from ONE shared
 * arch curve & `getBridgeEndpoints()`:
 * - Individual beveled cedar planks with narrow gaps & tonal variance
 * - Curved dark timber stringers, spine beam & mortised cross-ties
 * - Upright vermilion posts with aged-bronze giboshi finial caps
 * - Continuous curved vermilion handrails & secondary mid-rails
 * - Mossy stone abutments seated deeply on terrain with contact shadows
 */
export function TaikoBridge({
  textures,
  growthRef,
  castShadow,
  isBreakMode = false,
}: TaikoBridgeProps) {
  const bridgeRef = useRef<THREE.Group>(null);
  const planksRef = useRef<THREE.InstancedMesh>(null);
  const cedarMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const timberMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const vermilionMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const bronzeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const mossMatRef = useRef<THREE.MeshStandardMaterial>(null);

  // Reusable color refs to avoid per-frame allocations
  const colors = useMemo(
    () => ({
      cedarDawn: new THREE.Color(PALETTE.cedarDawn),
      cedarFull: new THREE.Color(PALETTE.cedar),
      timberDawn: new THREE.Color(PALETTE.timberDawn),
      timberFull: new THREE.Color(PALETTE.timber),
      vermilionDawn: new THREE.Color(PALETTE.vermilionDawn),
      vermilionFull: new THREE.Color(PALETTE.vermilion),
      bronzeDawn: new THREE.Color(PALETTE.bronzeDawn),
      bronzeFull: new THREE.Color(PALETTE.bronze),
      mossDawn: new THREE.Color(PALETTE.mossDawn),
      mossFull: new THREE.Color(PALETTE.moss),
      tmp: new THREE.Color(),
    }),
    [],
  );

  // Compute solid landing height from actual endpoints & guarantee water clearance
  const placement = useMemo(() => {
    const { start, end } = getBridgeEndpoints();
    const startY = groundHeightAt(start[0], start[1]);
    const endY = groundHeightAt(end[0], end[1]);
    const deckEndY = Math.max(startY, endY, POND_MAX_SURFACE_Y + 0.14) + 0.04;
    return {
      deckEndY,
      startGroundDelta: startY - deckEndY,
      endGroundDelta: endY - deckEndY,
    };
  }, []);

  const geos = useMemo(() => {
    const plankStep = (BRIDGE_ANCHOR.span * 0.96) / PLANK_COUNT;
    return {
      plank: buildBeveledPlankGeometry(plankStep * 0.84, 0.048, DECK_HALF_WIDTH * 2.02),
      stringer: buildCurvedBeamGeometry(-0.075, 0.115, 0.088, -1.03, 1.03, 30, 0),
      spine: buildCurvedBeamGeometry(-0.09, 0.085, 0.082, -1.0, 1.0, 26, 0),
      topRail: buildCurvedBeamGeometry(0.495, 0.064, 0.076, -1.04, 1.04, 34, 0.055),
      midRail: buildCurvedBeamGeometry(0.245, 0.042, 0.05, -0.99, 0.99, 30, 0.02),
      giboshi: buildGiboshiGeometry(),
      crossTie: new THREE.BoxGeometry(0.08, 0.062, DECK_HALF_WIDTH * 2.18),
      post: new THREE.BoxGeometry(0.068, 0.56, 0.068),
      postCollar: new THREE.BoxGeometry(0.088, 0.048, 0.088),
      abutmentBase: new THREE.BoxGeometry(0.56, 0.68, DECK_HALF_WIDTH * 2.52),
      abutmentCap: new THREE.BoxGeometry(0.64, 0.11, DECK_HALF_WIDTH * 2.66),
      abutmentWing: new THREE.BoxGeometry(0.32, 0.44, 0.24),
      mossCap: new THREE.DodecahedronGeometry(0.16, 1),
      shadowPlane: new THREE.PlaneGeometry(0.95, DECK_HALF_WIDTH * 3.1),
    };
  }, []);

  // Populate individual beveled cedar planks with narrow gaps & gentle color variation
  useEffect(() => {
    const mesh = planksRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < PLANK_COUNT; i++) {
      const t = (i + 0.5) / PLANK_COUNT;
      const u = THREE.MathUtils.lerp(-0.96, 0.96, t);
      const x = u * HALF_SPAN;
      const y = bridgeArchY(u);
      const angle = bridgeArchAngle(u);
      dummy.position.set(x, y, 0);
      dummy.rotation.set(0, 0, angle);
      dummy.scale.set(1, 1, 1 + Math.sin(i * 1.9) * 0.015);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const shade = 0.88 + Math.sin(i * 2.7 + 0.4) * 0.1 + ((i % 3) - 1) * 0.025;
      c.setRGB(shade, shade * 0.98, shade * 0.95);
      mesh.setColorAt(i, c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [geos]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  // Continuous patina/material warming across 50–78% while keeping bridge legible at 0%
  useFrame(() => {
    const p = isBreakMode ? 1 : growthRef.current;
    const g = computeGardenGrowth(p);
    const settle = isBreakMode ? 1 : g.bridgeSettle;

    if (bridgeRef.current) {
      // Subtle grounded settle (only 3.5cm down at dawn -> crisp flush at 78%)
      bridgeRef.current.position.y = placement.deckEndY - (1 - settle) * 0.035;
    }
    const patina = 0.25 + settle * 0.75;
    if (cedarMatRef.current) {
      cedarMatRef.current.color.copy(colors.tmp.copy(colors.cedarDawn).lerp(colors.cedarFull, patina));
    }
    if (timberMatRef.current) {
      timberMatRef.current.color.copy(colors.tmp.copy(colors.timberDawn).lerp(colors.timberFull, patina));
    }
    if (vermilionMatRef.current) {
      vermilionMatRef.current.color.copy(colors.tmp.copy(colors.vermilionDawn).lerp(colors.vermilionFull, settle));
    }
    if (bronzeMatRef.current) {
      bronzeMatRef.current.color.copy(colors.tmp.copy(colors.bronzeDawn).lerp(colors.bronzeFull, settle));
    }
    if (mossMatRef.current) {
      mossMatRef.current.color.copy(colors.tmp.copy(colors.mossDawn).lerp(colors.mossFull, g.terrainLushness));
    }
  });

  const sideOffsets = [-DECK_HALF_WIDTH + 0.055, DECK_HALF_WIDTH - 0.055] as const;

  return (
    <group
      ref={bridgeRef}
      name="taiko-bashi-bridge"
      position={[BRIDGE_ANCHOR.x, placement.deckEndY, BRIDGE_ANCHOR.z]}
      rotation={[0, BRIDGE_ANCHOR.rotY, 0]}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
    >
      {/* 1. Individual beveled cedar deck planks with narrow realistic gaps */}
      <instancedMesh
        ref={planksRef}
        args={[geos.plank, undefined, PLANK_COUNT]}
        castShadow={castShadow}
        receiveShadow={castShadow}
      >
        <meshStandardMaterial
          ref={cedarMatRef}
          map={textures.woodMap}
          bumpMap={textures.woodBump}
          bumpScale={0.022}
          color={PALETTE.cedar}
          roughness={0.82}
          metalness={0}
        />
      </instancedMesh>

      {/* 2. Curved laminated dark timber stringers & central spine beam */}
      <group name="bridge-structure">
        {sideOffsets.map((rz, idx) => (
          <mesh
            key={`str-${idx}`}
            geometry={geos.stringer}
            position={[0, 0, rz]}
            castShadow={castShadow}
            receiveShadow={castShadow}
          >
            <meshStandardMaterial
              ref={idx === 0 ? timberMatRef : undefined}
              map={textures.woodMap}
              color={PALETTE.timber}
              roughness={0.88}
              metalness={0}
            />
          </mesh>
        ))}
        <mesh geometry={geos.spine} castShadow={castShadow} receiveShadow={castShadow}>
          <meshStandardMaterial map={textures.woodMap} color={PALETTE.timber} roughness={0.88} metalness={0} />
        </mesh>

        {/* Cross-ties & mortise brackets spaced beneath the cedar deck */}
        {[-0.86, -0.58, -0.3, 0, 0.3, 0.58, 0.86].map((u, idx) => (
          <mesh
            key={`ct-${idx}`}
            geometry={geos.crossTie}
            position={[u * HALF_SPAN, bridgeArchY(u) - 0.115, 0]}
            rotation={[0, 0, bridgeArchAngle(u)]}
            castShadow={castShadow}
            receiveShadow={castShadow}
          >
            <meshStandardMaterial map={textures.woodMap} color={PALETTE.timber} roughness={0.88} />
          </mesh>
        ))}
      </group>

      {/* 3. Continuous vermilion curved handrails, secondary mid-rails, posts & aged-bronze giboshi */}
      <group name="bridge-railings">
        {sideOffsets.map((rz, si) => (
          <group key={`rail-side-${si}`} position={[0, 0, rz]}>
            <mesh geometry={geos.topRail} castShadow={castShadow} receiveShadow={castShadow}>
              <meshStandardMaterial
                ref={si === 0 ? vermilionMatRef : undefined}
                color={PALETTE.vermilion}
                roughness={0.62}
                metalness={0.04}
              />
            </mesh>
            <mesh geometry={geos.midRail} castShadow={castShadow} receiveShadow={castShadow}>
              <meshStandardMaterial color={PALETTE.vermilion} roughness={0.66} metalness={0.04} />
            </mesh>

            {RAIL_POST_US.map((u, pi) => {
              const px = u * HALF_SPAN;
              const py = bridgeArchY(u);
              const isMainPost = pi === 0 || pi === RAIL_POST_US.length - 1;
              const hasGiboshi = isMainPost || pi === 2 || pi === 3;
              return (
                <group key={`post-${pi}`} position={[px, py, 0]}>
                  <mesh geometry={geos.post} position={[0, 0.25, 0]} castShadow={castShadow} receiveShadow={castShadow}>
                    <meshStandardMaterial color={PALETTE.vermilion} roughness={0.64} metalness={0.04} />
                  </mesh>
                  <mesh geometry={geos.postCollar} position={[0, 0.015, 0]}>
                    <meshStandardMaterial color={PALETTE.timber} roughness={0.86} />
                  </mesh>
                  {hasGiboshi && (
                    <mesh
                      geometry={geos.giboshi}
                      position={[0, 0.515, 0]}
                      scale={isMainPost ? 1.08 : 0.86}
                      castShadow={castShadow}
                    >
                      <meshStandardMaterial
                        ref={si === 0 && pi === 0 ? bronzeMatRef : undefined}
                        color={PALETTE.bronze}
                        metalness={0.62}
                        roughness={0.36}
                      />
                    </mesh>
                  )}
                </group>
              );
            })}
          </group>
        ))}
      </group>

      {/* 4. Mossy dressed granite stone abutments seated deeply into both banks */}
      {([-1, 1] as const).map((side, idx) => {
        const ax = side * (HALF_SPAN + 0.08);
        const groundDelta = side < 0 ? placement.startGroundDelta : placement.endGroundDelta;
        return (
          <group key={`abut-${idx}`} position={[ax, 0, 0]}>
            {/* Deep foundation stone masonry block */}
            <mesh
              geometry={geos.abutmentBase}
              position={[0, -0.34, 0]}
              castShadow={castShadow}
              receiveShadow={castShadow}
            >
              <meshStandardMaterial
                map={textures.stoneMap}
                bumpMap={textures.stoneBump}
                bumpScale={0.032}
                color={PALETTE.stone}
                roughness={0.92}
              />
            </mesh>
            {/* Chamfered cap slab flush beneath end cedar plank */}
            <mesh
              geometry={geos.abutmentCap}
              position={[0, -0.025, 0]}
              castShadow={castShadow}
              receiveShadow={castShadow}
            >
              <meshStandardMaterial
                map={textures.stoneMap}
                bumpMap={textures.stoneBump}
                bumpScale={0.026}
                color="#848578"
                roughness={0.9}
              />
            </mesh>
            {/* Wing stones flanking the stepping-stone approach */}
            {sideOffsets.map((wz, wi) => (
              <mesh
                key={`wing-${wi}`}
                geometry={geos.abutmentWing}
                position={[side * 0.24, -0.14, wz * 1.25]}
                castShadow={castShadow}
                receiveShadow={castShadow}
              >
                <meshStandardMaterial
                  map={textures.stoneMap}
                  color={PALETTE.stone}
                  roughness={0.92}
                />
              </mesh>
            ))}
            {/* Natural moss tufts nestled into abutment ledges */}
            {[
              [-side * 0.14, 0.03, DECK_HALF_WIDTH + 0.14, 1.0, 0.34, 0.9],
              [side * 0.12, 0.03, -DECK_HALF_WIDTH - 0.12, 1.15, 0.32, 0.85],
              [side * 0.26, -0.08, DECK_HALF_WIDTH + 0.18, 0.8, 0.3, 0.72],
            ].map(([mx, my, mz, sx, sy, sz], mi) => (
              <mesh
                key={`moss-${mi}`}
                geometry={geos.mossCap}
                position={[mx, my, mz]}
                scale={[sx, sy, sz]}
                receiveShadow={castShadow}
              >
                <meshStandardMaterial
                  ref={idx === 0 && mi === 0 ? mossMatRef : undefined}
                  color={PALETTE.moss}
                  roughness={0.96}
                />
              </mesh>
            ))}
            {/* Soft contact shadow grounded onto the bank terrain */}
            <mesh
              geometry={geos.shadowPlane}
              position={[side * 0.1, groundDelta + 0.028, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              renderOrder={1}
            >
              <meshBasicMaterial color="#1A2018" transparent opacity={0.28} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
