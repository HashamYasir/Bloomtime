import type { QualityTier } from './detectSoftwareGl';

export interface TopDownCaptureRequest {
  canvas: HTMLCanvasElement;
  quality: QualityTier;
  progress: number;
  isBreakMode: boolean;
}

export interface TopDownResolution {
  width: number;
  height: number;
}

/**
 * Exact internal capture resolutions for the orthographic top-down view:
 * High 640x384, Balanced 480x288, Low 320x192 (all 1.667:1 ≈ 1.65:1).
 */
export function getTopDownResolution(quality: QualityTier): TopDownResolution {
  if (quality === 'high') return { width: 640, height: 384 };
  if (quality === 'medium') return { width: 480, height: 288 };
  return { width: 320, height: 192 };
}

type CaptureListener = (req: TopDownCaptureRequest) => boolean;
let activeHandler: CaptureListener | null = null;
const readyListeners = new Set<() => void>();

/**
 * Lightweight zero-dependency pub/sub bridge keeping Three.js completely out of
 * the initial UI bundle while connecting GardenPreview to the live GardenScene.
 */
export function registerTopDownCaptureHandler(handler: CaptureListener | null): void {
  activeHandler = handler;
  if (handler) {
    readyListeners.forEach((fn) => fn());
  }
}

export function onTopDownCaptureReady(listener: () => void): () => void {
  readyListeners.add(listener);
  if (activeHandler) listener();
  return () => {
    readyListeners.delete(listener);
  };
}

export function requestTopDownCapture(req: TopDownCaptureRequest): boolean {
  if (!activeHandler) return false;
  return activeHandler(req);
}
