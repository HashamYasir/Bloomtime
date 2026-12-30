import * as THREE from 'three';
import {
  getTopDownResolution,
  onTopDownCaptureReady,
  registerTopDownCaptureHandler,
  requestTopDownCapture,
  type TopDownCaptureRequest,
  type TopDownResolution,
} from '../utils/topDownBridge';

export {
  getTopDownResolution,
  onTopDownCaptureReady,
  registerTopDownCaptureHandler,
  requestTopDownCapture,
  type TopDownCaptureRequest,
  type TopDownResolution,
};

/**
 * Group names temporarily hidden ONLY during the orthographic miniature render so
 * distant mountains, sky haze ribbons, lens flare, and weather streaks never wash out
 * or obstruct the overhead sanctuary diorama.
 */
const HIDDEN_GROUP_NAMES = new Set([
  'distant-japanese-mountains',
  'valley-mist-ribbons',
  'sun-camera-lens-flare',
  'weather-fx-rain',
  'weather-fx-snow',
  'weather-fx-clear',
]);

// Reusable orthographic camera & math scratch objects (zero allocations per capture)
const orthoCam = new THREE.OrthographicCamera(-12.2, 12.2, 7.35, -7.35, 0.5, 95);
const targetVec = new THREE.Vector3(0.35, 1.05, -3.85);
const tmpBg = new THREE.Color();
const tmpFogColor = new THREE.Color();
const tmpClearColor = new THREE.Color();
const tmpViewport = new THREE.Vector4();
const tmpScissor = new THREE.Vector4();
const MOON_HEMI_TINT = new THREE.Color('#6C95BF');
const MOON_KEY_TINT = new THREE.Color('#A7C6E6');

// Angled ~52° above horizontal so pagoda spire + warm facades, tea shop, cottage,
// red torii gate, curved bridge, lake, stepping stones, bamboo, and hero sakura/maple
// trees all read clearly with natural diorama depth.
const ELEVATION_RAD = (52 * Math.PI) / 180;
const CAM_DIST = 26;

function updateOrthoFraming(aspect: number): void {
  const safeAspect = Math.max(1.2, Math.min(2.1, aspect));
  // Frame primary sanctuary landmarks tightly (~88–94% of preview):
  // pagoda (6,-9.2), cottage (-7.6,-8.4), tea shop (-3.6,-6.4), torii (1.9,-4.2),
  // bridge/lake (0.4,0.5), wisteria (6.8,-0.8), sakura (-5.6,0.4), maple (8.6,-4.4),
  // foreground stepping stones (z=5.4), and outer bamboo edges.
  const halfH = 8.75;
  const halfW = Math.max(12.6, halfH * safeAspect);

  orthoCam.left = -halfW;
  orthoCam.right = halfW;
  orthoCam.top = halfH;
  orthoCam.bottom = -halfH;
  orthoCam.near = 0.5;
  orthoCam.far = 95;

  orthoCam.position.set(
    targetVec.x,
    targetVec.y + Math.sin(ELEVATION_RAD) * CAM_DIST,
    targetVec.z + Math.cos(ELEVATION_RAD) * CAM_DIST,
  );
  orthoCam.lookAt(targetVec);
  orthoCam.updateProjectionMatrix();
  orthoCam.updateMatrixWorld(true);
}



/**
 * Renders the live Three.js scene once from an elevated orthographic camera into a
 * region of the existing WebGL backbuffer, blits it immediately via GPU-accelerated
 * Canvas 2D drawImage (zero readRenderTargetPixels / toDataURL stall!), and restores
 * every single scene/renderer state before the browser composites the frame.
 */
export function captureGardenTopDown(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  mainCamera: THREE.Camera,
  req: TopDownCaptureRequest,
): boolean {
  const { canvas: destCanvas, quality, progress, isBreakMode } = req;
  if (typeof document !== 'undefined' && document.hidden) return false;

  const ctx2d = destCanvas.getContext('2d');
  if (!ctx2d) return false;

  const srcCanvas = gl.domElement;
  const srcW = srcCanvas.width;
  const srcH = srcCanvas.height;
  if (srcW < 64 || srcH < 64) return false;

  const desired = getTopDownResolution(quality, req.enlarged);
  const scaleDown = Math.min(1, srcW / desired.width, srcH / desired.height);
  const capW = Math.max(160, Math.floor(desired.width * scaleDown));
  const capH = Math.max(96, Math.floor(desired.height * scaleDown));

  if (destCanvas.width !== capW || destCanvas.height !== capH) {
    destCanvas.width = capW;
    destCanvas.height = capH;
  }

  // Save renderer & scene state so the main garden is 100% untouched
  const prevViewport = gl.getViewport(tmpViewport).clone();
  const prevScissor = gl.getScissor(tmpScissor).clone();
  const prevScissorTest = gl.getScissorTest();
  const prevClearAlpha = gl.getClearAlpha();
  const prevClearColor = gl.getClearColor(tmpClearColor).clone();
  const prevExposure = gl.toneMappingExposure;
  const prevShadowAuto = gl.shadowMap.autoUpdate;
  const prevRenderTarget = gl.getRenderTarget();

  const prevBg = scene.background instanceof THREE.Color ? tmpBg.copy(scene.background) : null;
  const prevEnvIntensity = scene.environmentIntensity;

  const fog = scene.fog instanceof THREE.Fog ? scene.fog : null;
  const prevFogNear = fog ? fog.near : 0;
  const prevFogFar = fog ? fog.far : 0;
  if (fog) tmpFogColor.copy(fog.color);

  const hiddenRestore: Array<{ obj: THREE.Object3D; visible: boolean }> = [];
  const lightRestore: Array<{ light: THREE.Light; intensity: number; color: THREE.Color }> = [];

  try {
    // Temporarily hide background mountains, mist ribbons, lens flare & weather streaks
    for (const child of scene.children) {
      if (child.name && HIDDEN_GROUP_NAMES.has(child.name)) {
        hiddenRestore.push({ obj: child, visible: child.visible });
        child.visible = false;
      }
    }

    // Gentle independent readability boost for miniature diorama (never alters main view!)
    // Rich green terrain, crisp vermilion gate, clear blue-green pond, warm rooftops.
    const clampedP = Math.max(0, Math.min(1, progress));
    const readabilityBoost = isBreakMode ? 1.18 : clampedP < 0.45 ? 1.24 : 1.06;
    for (const child of scene.children) {
      if (child instanceof THREE.HemisphereLight) {
        lightRestore.push({
          light: child,
          intensity: child.intensity,
          color: child.color.clone(),
        });
        child.intensity = isBreakMode
          ? Math.max(0.68, child.intensity * 1.18)
          : Math.max(0.78, child.intensity * (clampedP < 0.5 ? 1.22 : 1.08));
        if (isBreakMode) child.color.lerp(MOON_HEMI_TINT, 0.35);
      } else if (child instanceof THREE.DirectionalLight) {
        lightRestore.push({
          light: child,
          intensity: child.intensity,
          color: child.color.clone(),
        });
        child.intensity = child.intensity * (isBreakMode ? 1.08 : clampedP < 0.35 ? 1.18 : 1.04);
        if (isBreakMode) child.color.lerp(MOON_KEY_TINT, 0.25);
      }
    }

    // Calm mossy background & dramatically reduced fog strictly during miniature capture
    if (scene.background instanceof THREE.Color) {
      scene.background.set(isBreakMode ? '#1A293A' : clampedP < 0.25 ? '#485A4D' : '#3C543B');
    }
    if (fog) {
      fog.near = 68;
      fog.far = 165;
      fog.color.set(isBreakMode ? '#1B2D42' : clampedP < 0.25 ? '#55675A' : '#4E654A');
    }

    scene.environmentIntensity = Math.max(prevEnvIntensity, isBreakMode ? 0.38 : 0.44);
    gl.toneMappingExposure = Math.max(prevExposure, 1.02) * Math.min(1.16, readabilityBoost);

    // Reuse existing shadow maps (zero extra shadow pass!)
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(null);

    updateOrthoFraming(capW / capH);

    // Render into a corner slice of the backbuffer at the exact pixel ratio (no resize!)
    const prevPixelRatio = gl.getPixelRatio();
    const cssCapW = capW / prevPixelRatio;
    const cssCapH = capH / prevPixelRatio;

    gl.setScissorTest(true);
    gl.setViewport(0, 0, cssCapW, cssCapH);
    gl.setScissor(0, 0, cssCapW, cssCapH);
    gl.clear(true, true, false);
    gl.render(scene, orthoCam);

    // Fast GPU canvas-to-canvas blit into miniature canvas (no synchronous readPixels!)
    ctx2d.clearRect(0, 0, capW, capH);
    ctx2d.drawImage(srcCanvas, 0, srcH - capH, capW, capH, 0, 0, capW, capH);
    return true;
  } catch {
    return false;
  } finally {
    // Restore EVERY single scene and renderer property cleanly
    for (const item of hiddenRestore) {
      item.obj.visible = item.visible;
    }
    for (const item of lightRestore) {
      item.light.intensity = item.intensity;
      item.light.color.copy(item.color);
    }
    if (prevBg && scene.background instanceof THREE.Color) {
      scene.background.copy(prevBg);
    }
    if (fog) {
      fog.near = prevFogNear;
      fog.far = prevFogFar;
      fog.color.copy(tmpFogColor);
    }
    scene.environmentIntensity = prevEnvIntensity;
    gl.toneMappingExposure = prevExposure;
    gl.shadowMap.autoUpdate = prevShadowAuto;
    gl.setRenderTarget(prevRenderTarget);
    gl.setClearColor(prevClearColor, prevClearAlpha);
    gl.setScissorTest(prevScissorTest);
    gl.setScissor(prevScissor);
    gl.setViewport(prevViewport);

    // Immediately redraw the main vista before browser composites so zero flicker ever occurs
    gl.render(scene, mainCamera);
  }
}
