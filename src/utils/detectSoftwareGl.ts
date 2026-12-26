export type QualityMode = 'auto' | 'balanced' | 'low';
export type QualityTier = 'low' | 'medium' | 'high';

let cachedIsSoftwareGl: boolean | null = null;
let cachedWebGlAvailable: boolean | null = null;

function probeWebGl(): { available: boolean; software: boolean } {
  if (cachedIsSoftwareGl !== null && cachedWebGlAvailable !== null) {
    return { available: cachedWebGlAvailable, software: cachedIsSoftwareGl };
  }
  if (typeof document === 'undefined') {
    return { available: false, software: false };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedWebGlAvailable = false;
      cachedIsSoftwareGl = true;
      return { available: false, software: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedWebGlAvailable = true;
    cachedIsSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { available: true, software: cachedIsSoftwareGl };
  } catch {
    cachedWebGlAvailable = false;
    cachedIsSoftwareGl = true;
    return { available: false, software: true };
  }
}

/**
 * Detects software WebGL rasterizers (SwiftShader, llvmpipe, softpipe, WARP)
 * from the GPU renderer string so rendering cost adapts gracefully without
 * altering visual identity.
 */
export function isSoftwareGl(): boolean {
  return probeWebGl().software;
}

export function isWebGlAvailable(): boolean {
  return probeWebGl().available;
}

export function isValidQualityMode(value: unknown): value is QualityMode {
  return value === 'auto' || value === 'balanced' || value === 'low';
}

/**
 * Resolves the effective rendering quality tier based on user preference,
 * GPU rasterizer type, device cores, memory, and viewport width.
 */
export function resolveQualityTier(
  mode: QualityMode,
  softGl: boolean,
  viewportWidth: number,
): QualityTier {
  if (mode === 'low') return 'low';
  if (mode === 'balanced') return softGl ? 'low' : 'medium';
  if (softGl) return 'low';

  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const mem =
    typeof navigator !== 'undefined'
      ? ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4)
      : 4;

  if (viewportWidth < 640 || cores <= 2 || mem <= 2) return 'medium';
  if (cores >= 6 && mem >= 6 && viewportWidth >= 1024) return 'high';
  return 'medium';
}
