import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  HERO_TREE_ANCHORS,
  LANTERN_SPOTS,
  PAGODA_ANCHOR,
  TORII_ANCHOR,
  VILLAGE_HOUSES,
  WISTERIA_ANCHOR,
} from './layout';
import { groundHeightAt } from './terrain';
import { computeSeasonalMood } from './mood';
import type { GardenSeason } from './seasons';

const _dummy = new THREE.Object3D();

function createRadialShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(18, 26, 22, 0.52)');
  grad.addColorStop(0.55, 'rgba(18, 26, 22, 0.22)');
  grad.addColorStop(1, 'rgba(18, 26, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMistTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0, 'rgba(255,255,255,0)');
  vGrad.addColorStop(0.42, 'rgba(255,255,255,0.65)');
  vGrad.addColorStop(0.62, 'rgba(255,255,255,0.55)');
  vGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft horizontal feathering so edges dissolve seamlessly
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0, 'rgba(255,255,255,0)');
  hGrad.addColorStop(0.22, 'rgba(255,255,255,1)');
  hGrad.addColorStop(0.78, 'rgba(255,255,255,1)');
  hGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Single instanced draw call placing soft radial contact shadows beneath every
 * landmark, hero tree, Torii post, pergola, and stone lantern so nothing floats.
 */
export function ContactShadows() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const texture = useMemo(() => createRadialShadowTexture(), []);

  const spots = useMemo(() => {
    const list: { x: number; z: number; rx: number; rz: number }[] = [
      { x: PAGODA_ANCHOR.x, z: PAGODA_ANCHOR.z, rx: 2.3, rz: 2.3 },
      { x: VILLAGE_HOUSES[0].x, z: VILLAGE_HOUSES[0].z, rx: 1.9, rz: 1.5 },
      { x: VILLAGE_HOUSES[1].x, z: VILLAGE_HOUSES[1].z, rx: 1.85, rz: 1.45 },
      { x: WISTERIA_ANCHOR.x, z: WISTERIA_ANCHOR.z, rx: 1.75, rz: 1.15 },
      { x: TORII_ANCHOR.x - 0.82, z: TORII_ANCHOR.z, rx: 0.55, rz: 0.55 },
      { x: TORII_ANCHOR.x + 0.82, z: TORII_ANCHOR.z, rx: 0.55, rz: 0.55 },
    ];
    for (const tr of HERO_TREE_ANCHORS) {
      list.push({ x: tr.x, z: tr.z, rx: 1.85, rz: 1.85 });
    }
    for (const l of LANTERN_SPOTS) {
      list.push({ x: l.x, z: l.z, rx: 0.58, rz: 0.58 });
    }
    return list;
  }, []);

  useEffect(() => () => texture.dispose(), [texture]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    spots.forEach((s, i) => {
      _dummy.position.set(s.x, groundHeightAt(s.x, s.z) + 0.028, s.z);
      _dummy.rotation.set(-Math.PI / 2, 0, 0);
      _dummy.scale.set(s.rx, s.rz, 1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [spots]);

  return (
    <instancedMesh
      ref={meshRef}
      name="contact-shadow-decals"
      args={[undefined, undefined, spots.length]}
      frustumCulled={false}
    >
      <planeGeometry args={[2, 2]} />
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        opacity={0.78}
        polygonOffset
        polygonOffsetFactor={-2}
      />
    </instancedMesh>
  );
}

/**
 * Layered translucent drifting mist ribbons floating calmly across the valley.
 * Thick and atmospheric at 0%, dissolving gently into warm golden haze at 100%.
 */
export function MistRibbons({
  growthRef,
  elapsedSecRef,
  reducedMotion,
  season = 'spring',
}: {
  growthRef: React.MutableRefObject<number>;
  elapsedSecRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  season?: GardenSeason;
}) {
  const matRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const texture = useMemo(() => createMistTexture(), []);
  const tmpSunCol = useMemo(() => new THREE.Color(), []);

  const ribbons = useMemo(
    () => [
      { baseX: -2.0, y: 2.35, z: -13.4, w: 30, h: 3.4, speed: 0.12, phase: 0.2 },
      { baseX: 2.8, y: 3.1, z: -17.2, w: 36, h: 4.4, speed: 0.09, phase: 2.1 },
      { baseX: -3.5, y: 3.85, z: -21.8, w: 44, h: 5.2, speed: 0.06, phase: 4.4 },
    ],
    [],
  );

  useEffect(() => () => texture.dispose(), [texture]);

  useFrame(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const t = elapsedSecRef.current * (reducedMotion ? 0.25 : 1);
    const m = computeSeasonalMood(growthRef.current, season);
    tmpSunCol.set(m.sunHaloColor);
    for (let i = 0; i < ribbons.length; i++) {
      const r = ribbons[i];
      const mesh = meshRefs.current[i];
      const mat = matRefs.current[i];
      if (mesh) {
        mesh.position.x = r.baseX + Math.sin(t * r.speed + r.phase) * 2.4;
        mesh.position.y = r.y + Math.cos(t * r.speed * 0.65 + r.phase) * 0.14;
      }
      if (mat) {
        mat.opacity = m.mistRibbonOpacity * (i === 0 ? 0.40 : i === 1 ? 0.54 : 0.46);
        mat.color.set(m.fogColor).lerp(tmpSunCol, 0.18 * m.sunOpacity);
      }
    }
  });

  return (
    <group name="valley-mist-ribbons" renderOrder={1}>
      {ribbons.map((r, i) => (
        <mesh
          key={`mist-${i}`}
          ref={(el) => {
            meshRefs.current[i] = el;
          }}
          position={[r.baseX, r.y, r.z]}
        >
          <planeGeometry args={[r.w, r.h]} />
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[i] = el;
            }}
            map={texture}
            transparent
            opacity={0.32}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Selective UnrealBloomPass post-processing active ONLY on high quality tier
 * with real GPU WebGL so glowing lanterns and shoji windows emit a soft warm
 * halo without washing out the sky or grass. Zero extra npm dependencies.
 */
function ActiveSelectiveBloom({
  bloomBoostRef,
}: {
  bloomBoostRef?: React.MutableRefObject<number>;
}) {
  const { gl, scene, camera, size } = useThree();

  const composer = useMemo(() => {
    const comp = new EffectComposer(gl);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, size.width), Math.max(1, size.height)),
      0.26,
      0.40,
      1.12,
    );
    const outputPass = new OutputPass();
    comp.addPass(renderPass);
    comp.addPass(bloomPass);
    comp.addPass(outputPass);
    return { comp, bloomPass };
  }, [gl, scene, camera]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    composer.comp.setSize(Math.max(1, size.width), Math.max(1, size.height));
    composer.bloomPass.setSize(Math.max(1, size.width), Math.max(1, size.height));
  }, [composer, size.width, size.height]);

  useEffect(() => {
    return () => {
      composer.bloomPass.dispose?.();
      composer.comp.dispose();
    };
  }, [composer]);

  useFrame(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const boost = bloomBoostRef ? bloomBoostRef.current : 0;
    composer.bloomPass.strength = 0.26 + boost * 0.20;
    composer.comp.render();
  }, 1);

  return null;
}

export function SelectiveBloom({
  enabled,
  bloomBoostRef,
}: {
  enabled: boolean;
  bloomBoostRef?: React.MutableRefObject<number>;
}) {
  if (!enabled) return null;
  return <ActiveSelectiveBloom bloomBoostRef={bloomBoostRef} />;
}
