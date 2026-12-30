import type { QualityTier } from './detectSoftwareGl';
import { TimerMode, formatDurationLabel } from './timerMath';

export type PostcardStyle = 'garden-only' | 'postcard';

export interface PostcardOptions {
  style: PostcardStyle;
  includeIntention: boolean;
  includeSteps: boolean;
  durationMinutes: number;
  mode?: TimerMode;
  focusTask?: string;
  completedSteps?: number;
  totalSteps?: number;
  date?: Date;
}

export interface PostcardExportResult {
  ok: boolean;
  filename?: string;
  width?: number;
  height?: number;
  message: string;
}

export interface PostcardTextMetadata {
  brand: string;
  durationLabel: string;
  dateLabel: string;
  intentionText: string | null;
  stepsText: string | null;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

/**
 * Generates Bloomtime-Garden-YYYY-MM-DD-HHMM.png in local time.
 */
export function formatPostcardFilename(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  return `Bloomtime-Garden-${yyyy}-${mm}-${dd}-${hh}${min}.png`;
}

export function formatPostcardDateLabel(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }
}

/**
 * Builds privacy-safe postcard metadata.
 * Private intention text and stepping-stone counts are excluded unless explicitly opted in.
 */
export function buildPostcardTextMetadata(opts: PostcardOptions): PostcardTextMetadata {
  const durationStr = formatDurationLabel(opts.durationMinutes);
  const durationLabel = opts.mode === 'break' ? `${durationStr} rest` : `${durationStr} focused`;
  const trimmedTask = opts.focusTask?.trim() ?? '';
  const totalSteps = typeof opts.totalSteps === 'number' && opts.totalSteps > 0 ? opts.totalSteps : 0;
  const completedSteps =
    typeof opts.completedSteps === 'number' && opts.completedSteps >= 0
      ? Math.min(totalSteps, opts.completedSteps)
      : 0;

  return {
    brand: 'Bloomtime',
    durationLabel,
    dateLabel: formatPostcardDateLabel(opts.date ?? new Date()),
    intentionText: opts.includeIntention && trimmedTask ? trimmedTask : null,
    stepsText:
      opts.includeSteps && totalSteps > 0 ? `${completedSteps} / ${totalSteps} stepping stones` : null,
  };
}

/**
 * Computes a safe high-resolution capture pixelRatio respecting device quality
 * tier, software WebGL, and GPU maxTextureSize so screenshots never exhaust memory.
 */
export function computeExportPixelRatio(
  viewWidth: number,
  viewHeight: number,
  quality: QualityTier,
  isSoftGl: boolean,
  maxTextureSize = 4096,
): number {
  const w = Math.max(1, viewWidth);
  const h = Math.max(1, viewHeight);
  const longEdge = Math.max(w, h);
  const maxDesiredEdge = isSoftGl || quality === 'low' ? 1920 : 2560;
  const desiredRatio = Math.max(1, maxDesiredEdge / longEdge);
  const textureLimit = Math.max(512, maxTextureSize);
  const maxSafeRatio = Math.max(1, (textureLimit * 0.9) / longEdge);
  const tierCap = isSoftGl ? 2.0 : quality === 'low' ? 1.75 : 3.0;
  return Math.max(1, Math.min(tierCap, desiredRatio, maxSafeRatio));
}

function drawBloomMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle botanical circle mark matching Bloomtime's identity
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#3F6142';
  ctx.fill();

  // Left soft sage half
  ctx.beginPath();
  ctx.arc(0, 0, radius, Math.PI * 0.5, Math.PI * 1.5);
  ctx.closePath();
  ctx.fillStyle = '#8FA68B';
  ctx.fill();

  // Delicate sakura petal dot on right side
  ctx.beginPath();
  ctx.arc(radius * 0.34, -radius * 0.08, radius * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = '#E8B8C4';
  ctx.fill();

  ctx.restore();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
): void {
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  const ellipsis = '…';
  let truncated = text;
  while (truncated.length > 1 && ctx.measureText(truncated + ellipsis).width > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  ctx.fillText(truncated.trimEnd() + ellipsis, x, y);
}

/**
 * Composites the rendered 3D garden WebGL canvas into either:
 * - 'garden-only': exact crisp sanctuary image with zero text or borders
 * - 'postcard': minimal warm-washi composition with small Bloomtime branding,
 *   focused duration, date, and optional opted-in intention/stepping-stone count
 */
export function composePostcardCanvas(
  sourceCanvas: HTMLCanvasElement,
  options: PostcardOptions,
): HTMLCanvasElement {
  const srcW = Math.max(1, sourceCanvas.width);
  const srcH = Math.max(1, sourceCanvas.height);

  if (options.style === 'garden-only') {
    const clean = document.createElement('canvas');
    clean.width = srcW;
    clean.height = srcH;
    const ctx = clean.getContext('2d');
    if (ctx) {
      ctx.drawImage(sourceCanvas, 0, 0, srcW, srcH);
    }
    return clean;
  }

  const meta = buildPostcardTextMetadata(options);
  const hasSecondaryLine = Boolean(meta.intentionText || meta.stepsText);

  const sidePad = Math.max(20, Math.round(Math.min(srcW, srcH) * 0.042));
  const topPad = sidePad;
  const footerHeight = Math.max(
    68,
    Math.round(Math.min(srcW, srcH) * (hasSecondaryLine ? 0.132 : 0.102)),
  );

  const out = document.createElement('canvas');
  out.width = srcW + sidePad * 2;
  out.height = srcH + topPad + footerHeight;

  const ctx = out.getContext('2d');
  if (!ctx) return sourceCanvas;

  // Warm washi paper background
  ctx.fillStyle = '#F4F1E7';
  ctx.fillRect(0, 0, out.width, out.height);

  // Crisp garden render framed inside soft hairline border
  ctx.drawImage(sourceCanvas, sidePad, topPad, srcW, srcH);
  ctx.strokeStyle = 'rgba(44, 58, 46, 0.14)';
  ctx.lineWidth = Math.max(1, Math.round(sidePad * 0.035));
  ctx.strokeRect(sidePad + 0.5, topPad + 0.5, srcW - 1, srcH - 1);

  const footerTop = topPad + srcH;
  const baselineY = footerTop + Math.round(footerHeight * (hasSecondaryLine ? 0.44 : 0.56));
  const baseFont = Math.max(14, Math.round(footerHeight * (hasSecondaryLine ? 0.24 : 0.3)));

  // Left: small Bloomtime mark & wordmark
  const markRadius = Math.max(8, Math.round(baseFont * 0.48));
  drawBloomMark(ctx, sidePad + markRadius, baselineY - Math.round(baseFont * 0.32), markRadius);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2C3A2E';
  ctx.font = `500 ${Math.round(baseFont * 1.05)}px Georgia, "Times New Roman", serif`;
  ctx.fillText(meta.brand, sidePad + markRadius * 2 + Math.round(baseFont * 0.45), baselineY);

  // Right: focused duration · date
  ctx.textAlign = 'right';
  ctx.fillStyle = '#4B5A4D';
  ctx.font = `500 ${Math.round(baseFont * 0.72)}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText(`${meta.durationLabel}  ·  ${meta.dateLabel}`, out.width - sidePad, baselineY);

  // Optional opted-in intention / stepping-stone line
  if (hasSecondaryLine) {
    const parts: string[] = [];
    if (meta.intentionText) parts.push(meta.intentionText);
    if (meta.stepsText) parts.push(meta.stepsText);
    const secondLine = parts.join('  ·  ');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5C6B5E';
    ctx.font = `400 ${Math.round(baseFont * 0.66)}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    drawTruncatedText(
      ctx,
      secondLine,
      sidePad,
      footerTop + Math.round(footerHeight * 0.76),
      srcW,
    );
  }

  return out;
}

/**
 * Initiates a browser PNG download for the composed canvas.
 * Note: browsers cannot verify final disk save completion, so callers should
 * display accurate copy such as "Your garden is ready to save."
 */
export function downloadCanvasAsPng(canvas: HTMLCanvasElement, filename: string): Promise<boolean> {
  return new Promise((resolve) => {
    const triggerDownload = (href: string, revoke?: () => void) => {
      try {
        const link = document.createElement('a');
        link.download = filename;
        link.href = href;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        if (revoke) {
          window.setTimeout(revoke, 2500);
        }
        resolve(true);
      } catch {
        revoke?.();
        resolve(false);
      }
    };

    try {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              try {
                const url = canvas.toDataURL('image/png');
                triggerDownload(url);
              } catch {
                resolve(false);
              }
              return;
            }
            const objectUrl = URL.createObjectURL(blob);
            triggerDownload(objectUrl, () => URL.revokeObjectURL(objectUrl));
          },
          'image/png',
          1.0,
        );
      } else {
        const url = canvas.toDataURL('image/png');
        triggerDownload(url);
      }
    } catch {
      resolve(false);
    }
  });
}
