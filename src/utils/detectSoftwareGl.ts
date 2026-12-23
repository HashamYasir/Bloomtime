export type QualityMode = 'auto' | 'balanced' | 'low';
export type QualityTier = 'low' | 'medium' | 'high';

let cachedIsSoftwareGl: boolean | null = null;

/**
 * Detects software WebGL rasterizers (SwiftShader, llvmpipe, softpipe, WARP)
 * from the GPU renderer string so rendering cost adapts gracefully without
 * altering visual identity.
 */
export function isSoftwareGl(): boolean {
  if (cachedIsSoftwareGl !== null) return cachedIsSoftwareGl;
  if (typeof document === 'undefined') return false;

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedIsSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedIsSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedIsSoftwareGl;
  } catch {
    cachedIsSoftwareGl = true;
    return true;
  }
}

export function isWebGlAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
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
