import type { JournalEntry } from './journalTypes';
import {
  composePostcardCanvas,
  downloadCanvasAsPng,
  formatPostcardFilename,
  type PostcardExportResult,
  type PostcardOptions,
} from './postcardExport';

export interface ThumbnailResult {
  dataUrl: string;
  mime: string;
}

/**
 * Compresses the live WebGL canvas into a small data URL thumbnail (default 420px wide,
 * WebP quality 0.72 with JPEG fallback) suitable for IndexedDB storage without slowing completion.
 */
export function compressCanvasToThumbnail(
  sourceCanvas: HTMLCanvasElement,
  maxWidth = 420,
  quality = 0.72,
): ThumbnailResult | null {
  try {
    const srcW = sourceCanvas.width;
    const srcH = sourceCanvas.height;
    if (!srcW || !srcH) return null;

    const scale = Math.min(1, maxWidth / srcW);
    const outW = Math.max(120, Math.round(srcW * scale));
    const outH = Math.max(68, Math.round(srcH * scale));

    const offscreen = document.createElement('canvas');
    offscreen.width = outW;
    offscreen.height = outH;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return null;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, outW, outH);

    // Prefer compact WebP; fall back to JPEG when browser encoder doesn't emit WebP
    const webp = offscreen.toDataURL('image/webp', quality);
    if (webp.startsWith('data:image/webp;base64,')) {
      return { dataUrl: webp, mime: 'image/webp' };
    }
    const jpeg = offscreen.toDataURL('image/jpeg', quality);
    if (jpeg.startsWith('data:image/jpeg;base64,')) {
      return { dataUrl: jpeg, mime: 'image/jpeg' };
    }
    return null;
  } catch {
    return null;
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Thumbnail failed to decode'));
    img.src = src;
  });
}

/**
 * Re-exports a saved journal entry's genuine thumbnail as a clean image or Bloomtime postcard.
 * Never fabricates an unrelated garden if the thumbnail is unavailable.
 */
export async function exportJournalEntryPostcard(
  entry: JournalEntry,
  options: PostcardOptions,
): Promise<PostcardExportResult> {
  if (!entry.thumbnailDataUrl) {
    return {
      ok: false,
      message: 'This entry has no saved preview image to export.',
    };
  }
  try {
    const img = await loadImageElement(entry.thumbnailDataUrl);
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = img.naturalWidth || 420;
    srcCanvas.height = img.naturalHeight || 236;
    const ctx = srcCanvas.getContext('2d');
    if (!ctx) {
      return {
        ok: false,
        message: "Your postcard couldn't be created. Please try again.",
      };
    }
    ctx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);

    const composed = composePostcardCanvas(srcCanvas, {
      ...options,
      durationMinutes: entry.durationMinutes,
      mode: 'focus',
      focusTask: entry.intention ?? '',
      completedSteps: entry.completedSteps,
      totalSteps: entry.totalSteps,
      date: new Date(entry.completedAtMs),
    });
    const filename = formatPostcardFilename(new Date(entry.completedAtMs));
    const ok = await downloadCanvasAsPng(composed, filename);
    if (!ok) {
      return {
        ok: false,
        message: "Your postcard couldn't be created. Please try again.",
      };
    }
    return {
      ok: true,
      filename,
      width: composed.width,
      height: composed.height,
      message: 'Your garden is ready to save.',
    };
  } catch {
    return {
      ok: false,
      message: "Your postcard couldn't be created. Please try again.",
    };
  }
}
