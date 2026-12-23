import * as THREE from 'three';
import { JAPANESE_THEME } from '../utils/japaneseTheme';

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export interface GardenTextureSet {
  grassMap: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  soilMap: THREE.CanvasTexture;
  soilBump: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  barkSakuraMap: THREE.CanvasTexture;
  barkPineMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  roofTileMap: THREE.CanvasTexture;
  roofTileBump: THREE.CanvasTexture;
  sakuraClusterMap: THREE.CanvasTexture;
  mapleClusterMap: THREE.CanvasTexture;
  pineNeedleMap: THREE.CanvasTexture;
  bambooLeafMap: THREE.CanvasTexture;
  fernFrondMap: THREE.CanvasTexture;
  wisteriaSprayMap: THREE.CanvasTexture;
  dispose: () => void;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = repeatX,
  maxAniso = 4,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, Math.min(8, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function finalizeCutoutTexture(canvas: HTMLCanvasElement, maxAniso = 4): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.max(1, Math.min(8, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function drawWrappedCircle(
  ctx: CanvasRenderingContext2D,
  size: number,
  x: number,
  y: number,
  r: number,
  fill: string | CanvasGradient,
  makeGrad?: (ox: number, oy: number) => CanvasGradient,
) {
  for (let dx = -size; dx <= size; dx += size) {
    if (x + dx + r < 0 || x + dx - r > size) continue;
    for (let dy = -size; dy <= size; dy += size) {
      if (y + dy + r < 0 || y + dy - r > size) continue;
      ctx.fillStyle = makeGrad ? makeGrad(dx, dy) : fill;
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Draws a single 5-petal sakura blossom with subtle notch and golden stamen center */
function drawSakuraBlossom(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  rot: number,
  petalCol: string,
  heartCol: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  for (let p = 0; p < 5; p++) {
    ctx.save();
    ctx.rotate((p / 5) * Math.PI * 2);
    ctx.fillStyle = petalCol;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-r * 0.42, -r * 0.35, -r * 0.48, -r * 0.92, -r * 0.14, -r * 1.0);
    ctx.lineTo(0, -r * 0.86);
    ctx.lineTo(r * 0.14, -r * 1.0);
    ctx.bezierCurveTo(r * 0.48, -r * 0.92, r * 0.42, -r * 0.35, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = heartCol;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F7DF88';
  for (let s = 0; s < 5; s++) {
    const a = (s / 5) * Math.PI * 2 + 0.2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24, r * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Draws an authentic 7-lobed palmate Japanese Momiji maple leaf */
function drawMapleLeaf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  rot: number,
  color: string,
  highlight: string,
) {
  const lobeAngles = [-2.05, -1.35, -0.68, 0, 0.68, 1.35, 2.05];
  const lobeLens = [0.46, 0.72, 0.92, 1.08, 0.92, 0.72, 0.46];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);

  // Tiny stem
  ctx.strokeStyle = '#6A4434';
  ctx.lineWidth = Math.max(1.5, size * 0.05);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, size * 0.45);
  ctx.stroke();

  const grad = ctx.createRadialGradient(0, -size * 0.2, 0, 0, -size * 0.1, size * 1.1);
  grad.addColorStop(0, highlight);
  grad.addColorStop(1, color);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.06);
  for (let i = 0; i < lobeAngles.length; i++) {
    const a = lobeAngles[i] - Math.PI / 2;
    const len = lobeLens[i] * size;
    const prevA = a - 0.24;
    const nextA = a + 0.24;
    const valleyR = len * 0.34;
    ctx.lineTo(Math.cos(prevA) * valleyR, Math.sin(prevA) * valleyR);
    ctx.quadraticCurveTo(
      Math.cos(a - 0.11) * len * 0.74,
      Math.sin(a - 0.11) * len * 0.74,
      Math.cos(a) * len,
      Math.sin(a) * len,
    );
    ctx.quadraticCurveTo(
      Math.cos(a + 0.11) * len * 0.74,
      Math.sin(a + 0.11) * len * 0.74,
      Math.cos(nextA) * valleyR,
      Math.sin(nextA) * valleyR,
    );
  }
  ctx.closePath();
  ctx.fill();

  // Delicate leaf veins
  ctx.strokeStyle = 'rgba(255, 224, 185, 0.35)';
  ctx.lineWidth = Math.max(1, size * 0.025);
  for (let i = 1; i < lobeAngles.length - 1; i++) {
    const a = lobeAngles[i] - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * lobeLens[i] * size * 0.8, Math.sin(a) * lobeLens[i] * size * 0.8);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Generates high-craft procedural PBR & alpha-cutout botanical textures
 * for the single Japanese Sanctuary theme.
 */
export function createGardenTexturesV2(maxAniso = 4): GardenTextureSet {
  const rng = createRng(202607);
  const t = JAPANESE_THEME;

  // 1. Seamless mossy valley ground albedo & bump
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 512;
  grassCanvas.height = 512;
  const gCtx = grassCanvas.getContext('2d')!;
  gCtx.fillStyle = t.groundBase;
  gCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 650; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 16 + rng() * 48;
    const col = rng() < 0.48 ? t.groundDark : t.groundLight;
    gCtx.globalAlpha = 0.18;
    drawWrappedCircle(gCtx, 512, x, y, r, col, (dx, dy) => {
      const grad = gCtx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      grad.addColorStop(0, col);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      return grad;
    });
  }
  gCtx.globalAlpha = 0.16;
  for (let i = 0; i < 2200; i++) {
    gCtx.fillStyle = rng() > 0.48 ? t.groundLight : t.groundDark;
    gCtx.fillRect(rng() * 512, rng() * 512, 2, 5 + rng() * 3);
  }
  gCtx.globalAlpha = 1;

  const grassBumpCanvas = document.createElement('canvas');
  grassBumpCanvas.width = 512;
  grassBumpCanvas.height = 512;
  const gbCtx = grassBumpCanvas.getContext('2d')!;
  gbCtx.fillStyle = '#808080';
  gbCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1400; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 2 + rng() * 6;
    const v = Math.floor(92 + rng() * 72);
    drawWrappedCircle(gbCtx, 512, x, y, r, `rgb(${v},${v},${v})`);
  }

  // 2. Feathered organic soil patch texture
  const soilCanvas = document.createElement('canvas');
  soilCanvas.width = 512;
  soilCanvas.height = 512;
  const sCtx = soilCanvas.getContext('2d')!;
  sCtx.clearRect(0, 0, 512, 512);
  const edgeGrad = sCtx.createRadialGradient(256, 256, 70, 256, 256, 248);
  edgeGrad.addColorStop(0, t.soilColor);
  edgeGrad.addColorStop(0.58, t.soilColor);
  edgeGrad.addColorStop(0.84, 'rgba(86, 65, 49, 0.34)');
  edgeGrad.addColorStop(1, 'rgba(86, 65, 49, 0)');
  sCtx.fillStyle = edgeGrad;
  sCtx.beginPath();
  sCtx.arc(256, 256, 250, 0, Math.PI * 2);
  sCtx.fill();
  sCtx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 2400; i++) {
    sCtx.fillStyle = rng() < 0.45 ? 'rgba(34, 22, 14, 0.3)' : 'rgba(130, 100, 74, 0.25)';
    sCtx.beginPath();
    sCtx.arc(rng() * 512, rng() * 512, 1 + rng() * 3.8, 0, Math.PI * 2);
    sCtx.fill();
  }
  sCtx.globalCompositeOperation = 'source-over';

  const soilBumpCanvas = document.createElement('canvas');
  soilBumpCanvas.width = 256;
  soilBumpCanvas.height = 256;
  const sbCtx = soilBumpCanvas.getContext('2d')!;
  sbCtx.fillStyle = '#7a7a7a';
  sbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = Math.floor(60 + rng() * 140);
    sbCtx.fillStyle = `rgb(${v},${v},${v})`;
    sbCtx.beginPath();
    sbCtx.arc(rng() * 256, rng() * 256, 1 + rng() * 2.8, 0, Math.PI * 2);
    sbCtx.fill();
  }

  // 3. Weathered granite & mossy river stone texture
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 256;
  stoneCanvas.height = 256;
  const stCtx = stoneCanvas.getContext('2d')!;
  stCtx.fillStyle = '#C1BCB0';
  stCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 520; i++) {
    const c =
      rng() < 0.42
        ? 'rgba(128, 122, 108, 0.34)'
        : rng() < 0.78
          ? 'rgba(226, 221, 210, 0.26)'
          : 'rgba(92, 122, 74, 0.22)';
    stCtx.fillStyle = c;
    stCtx.beginPath();
    stCtx.arc(rng() * 256, rng() * 256, 2 + rng() * 12, 0, Math.PI * 2);
    stCtx.fill();
  }

  const stoneBumpCanvas = document.createElement('canvas');
  stoneBumpCanvas.width = 256;
  stoneBumpCanvas.height = 256;
  const stbCtx = stoneBumpCanvas.getContext('2d')!;
  stbCtx.fillStyle = '#808080';
  stbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) {
    const lum = Math.floor(78 + rng() * 98);
    stbCtx.fillStyle = `rgb(${lum},${lum},${lum})`;
    stbCtx.beginPath();
    stbCtx.arc(rng() * 256, rng() * 256, 1 + rng() * 5.5, 0, Math.PI * 2);
    stbCtx.fill();
  }

  // 4. Aged cedar wood plank grain albedo & bump
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wCtx = woodCanvas.getContext('2d')!;
  wCtx.fillStyle = '#8B6849';
  wCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    wCtx.fillStyle = rng() > 0.5 ? 'rgba(78, 52, 32, 0.3)' : 'rgba(168, 134, 100, 0.22)';
    wCtx.fillRect(0, y, 256, 1.5 + rng() * 2);
  }
  // Subtle plank seams
  wCtx.strokeStyle = 'rgba(46, 30, 18, 0.48)';
  wCtx.lineWidth = 2;
  for (let p = 64; p < 256; p += 64) {
    wCtx.beginPath();
    wCtx.moveTo(0, p);
    wCtx.lineTo(256, p);
    wCtx.stroke();
  }

  const woodBumpCanvas = document.createElement('canvas');
  woodBumpCanvas.width = 256;
  woodBumpCanvas.height = 256;
  const wbCtx = woodBumpCanvas.getContext('2d')!;
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const v = Math.floor(104 + rng() * 48);
    wbCtx.fillStyle = `rgb(${v},${v},${v})`;
    wbCtx.fillRect(0, y, 256, 2);
  }
  wbCtx.strokeStyle = '#383838';
  wbCtx.lineWidth = 2;
  for (let p = 64; p < 256; p += 64) {
    wbCtx.beginPath();
    wbCtx.moveTo(0, p);
    wbCtx.lineTo(256, p);
    wbCtx.stroke();
  }

  // 5. Sakura cherry bark (warm reddish-brown with crisp horizontal lenticels!)
  const barkSakuraCanvas = document.createElement('canvas');
  barkSakuraCanvas.width = 256;
  barkSakuraCanvas.height = 256;
  const bsCtx = barkSakuraCanvas.getContext('2d')!;
  bsCtx.fillStyle = '#5E463E';
  bsCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    bsCtx.fillStyle = rng() < 0.5 ? 'rgba(66, 48, 42, 0.45)' : 'rgba(116, 86, 74, 0.35)';
    bsCtx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 6, 18 + rng() * 42);
  }
  // Horizontal lenticels characteristic of Prunus serrulata bark
  for (let i = 0; i < 180; i++) {
    bsCtx.fillStyle = rng() < 0.65 ? 'rgba(148, 114, 98, 0.48)' : 'rgba(180, 148, 130, 0.32)';
    const lx = rng() * 256;
    const ly = rng() * 256;
    bsCtx.fillRect(lx, ly, 10 + rng() * 22, 1.5 + rng() * 2);
  }
  // Vertical base moss streaks
  for (let i = 0; i < 55; i++) {
    bsCtx.fillStyle = 'rgba(78, 108, 62, 0.24)';
    bsCtx.fillRect(rng() * 256, rng() * 140 + 116, 3 + rng() * 6, 14 + rng() * 32);
  }

  // 6. Japanese black pine bark (rugged flaky charcoal-brown plates)
  const barkPineCanvas = document.createElement('canvas');
  barkPineCanvas.width = 256;
  barkPineCanvas.height = 256;
  const bpCtx = barkPineCanvas.getContext('2d')!;
  bpCtx.fillStyle = '#4B3E36';
  bpCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 340; i++) {
    const dark = rng() < 0.48;
    bpCtx.fillStyle = dark ? 'rgba(42, 33, 28, 0.6)' : 'rgba(110, 88, 70, 0.48)';
    bpCtx.fillRect(rng() * 256, rng() * 256, 8 + rng() * 14, 16 + rng() * 28);
  }

  const barkBumpCanvas = document.createElement('canvas');
  barkBumpCanvas.width = 256;
  barkBumpCanvas.height = 256;
  const bbCtx = barkBumpCanvas.getContext('2d')!;
  bbCtx.fillStyle = '#808080';
  bbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 480; i++) {
    const v = Math.floor(46 + rng() * 150);
    bbCtx.fillStyle = `rgb(${v},${v},${v})`;
    bbCtx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 8, 8 + rng() * 28);
  }

  // 7. Scalloped Japanese Kawara clay roof tiles albedo & bump
  const roofCanvas = document.createElement('canvas');
  roofCanvas.width = 256;
  roofCanvas.height = 256;
  const rfCtx = roofCanvas.getContext('2d')!;
  rfCtx.fillStyle = '#3F474E';
  rfCtx.fillRect(0, 0, 256, 256);
  const roofBumpCanvas = document.createElement('canvas');
  roofBumpCanvas.width = 256;
  roofBumpCanvas.height = 256;
  const rbCtx = roofBumpCanvas.getContext('2d')!;
  rbCtx.fillStyle = '#505050';
  rbCtx.fillRect(0, 0, 256, 256);

  const cols = 12;
  const rows = 10;
  const cw = 256 / cols;
  const rh = 256 / rows;
  for (let x = 0; x < cols; x++) {
    const grad = rfCtx.createLinearGradient(x * cw, 0, (x + 1) * cw, 0);
    grad.addColorStop(0, '#2E353B');
    grad.addColorStop(0.32, '#4F5961');
    grad.addColorStop(0.65, '#59636C');
    grad.addColorStop(1, '#293036');
    rfCtx.fillStyle = grad;
    rfCtx.fillRect(x * cw, 0, cw, 256);

    const bGrad = rbCtx.createLinearGradient(x * cw, 0, (x + 1) * cw, 0);
    bGrad.addColorStop(0, '#222222');
    bGrad.addColorStop(0.5, '#E8E8E8');
    bGrad.addColorStop(1, '#222222');
    rbCtx.fillStyle = bGrad;
    rbCtx.fillRect(x * cw, 0, cw, 256);
  }
  rfCtx.strokeStyle = 'rgba(24, 28, 32, 0.55)';
  rfCtx.lineWidth = 2;
  rbCtx.strokeStyle = '#181818';
  rbCtx.lineWidth = 3;
  for (let y = 0; y <= rows; y++) {
    rfCtx.beginPath();
    rfCtx.moveTo(0, y * rh);
    rfCtx.lineTo(256, y * rh);
    rfCtx.stroke();
    rbCtx.beginPath();
    rbCtx.moveTo(0, y * rh);
    rbCtx.lineTo(256, y * rh);
    rbCtx.stroke();
  }
  // Subtle lichen/moss dusting near eaves
  for (let i = 0; i < 65; i++) {
    rfCtx.fillStyle = 'rgba(92, 114, 78, 0.14)';
    rfCtx.beginPath();
    rfCtx.arc(rng() * 256, rng() * 256, 3 + rng() * 8, 0, Math.PI * 2);
    rfCtx.fill();
  }

  // 8. Alpha-cutout Sakura blossom sprig cluster (256x256)
  const sakCanvas = document.createElement('canvas');
  sakCanvas.width = 256;
  sakCanvas.height = 256;
  const skCtx = sakCanvas.getContext('2d')!;
  skCtx.clearRect(0, 0, 256, 256);
  // Subtle fine inner dark twig skeleton
  skCtx.strokeStyle = '#563E37';
  skCtx.lineWidth = 4;
  skCtx.lineCap = 'round';
  skCtx.beginPath();
  skCtx.moveTo(128, 224);
  skCtx.quadraticCurveTo(124, 152, 128, 88);
  skCtx.moveTo(126, 170);
  skCtx.quadraticCurveTo(84, 140, 56, 108);
  skCtx.moveTo(128, 154);
  skCtx.quadraticCurveTo(176, 126, 198, 92);
  skCtx.stroke();

  const sakCols = ['#F9D2DC', '#FCE9EF', '#F3B4C5', '#FCE4EB', '#EC9FB6'];
  const sakSpots = [
    [128, 72, 27], [90, 96, 24], [166, 90, 25], [64, 134, 24], [190, 128, 24],
    [118, 116, 28], [150, 132, 25], [88, 162, 22], [168, 164, 22], [126, 160, 24],
    [52, 98, 18], [202, 98, 19], [108, 60, 19], [150, 58, 20], [128, 196, 19],
    [76, 190, 17], [180, 188, 17], [44, 156, 17], [212, 156, 17],
  ];
  sakSpots.forEach(([sx, sy, sr], idx) => {
    drawSakuraBlossom(
      skCtx,
      sx + (rng() - 0.5) * 10,
      sy + (rng() - 0.5) * 10,
      sr * (0.9 + rng() * 0.22),
      rng() * Math.PI * 2,
      sakCols[idx % sakCols.length],
      idx % 3 === 0 ? '#D86A84' : '#E78FA4',
    );
  });

  // 9. Alpha-cutout Momiji Japanese Maple palmate leaf cluster (256x256)
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = 256;
  mapCanvas.height = 256;
  const mpCtx = mapCanvas.getContext('2d')!;
  mpCtx.clearRect(0, 0, 256, 256);
  const maplePairs: [string, string][] = [
    ['#B63E2E', '#E37448'],
    ['#C8523A', '#F09A55'],
    ['#9E342A', '#D6613E'],
    ['#D9783E', '#F4C16A'],
  ];
  const mapleSpots = [
    [128, 86, 48], [76, 114, 42], [180, 116, 42], [116, 148, 46],
    [154, 162, 40], [72, 172, 36], [186, 172, 36], [128, 196, 34],
    [100, 66, 34], [160, 68, 34], [46, 140, 32], [210, 140, 32],
  ];
  mapleSpots.forEach(([mx, my, ms], idx) => {
    const [base, hi] = maplePairs[idx % maplePairs.length];
    drawMapleLeaf(mpCtx, mx + (rng() - 0.5) * 12, my + (rng() - 0.5) * 10, ms, (rng() - 0.5) * 1.4, base, hi);
  });

  // 10. Alpha-cutout Japanese Black Pine needle fan cluster (256x256)
  const pineCanvas = document.createElement('canvas');
  pineCanvas.width = 256;
  pineCanvas.height = 256;
  const pnCtx = pineCanvas.getContext('2d')!;
  pnCtx.clearRect(0, 0, 256, 256);
  const pineCols = ['#24422D', '#305438', '#3D6844', '#4B774E'];
  const fanCenters = [
    [128, 118], [84, 132], [172, 132], [108, 164], [148, 164], [60, 152], [196, 152], [128, 86],
  ];
  fanCenters.forEach(([fx, fy], fi) => {
    const needles = 28;
    for (let n = 0; n < needles; n++) {
      const ang = -Math.PI * 0.92 + (n / (needles - 1)) * Math.PI * 0.84 + (rng() - 0.5) * 0.12;
      const len = 34 + rng() * 24;
      pnCtx.strokeStyle = pineCols[(fi + n) % pineCols.length];
      pnCtx.lineWidth = 3.2 + rng() * 1.4;
      pnCtx.lineCap = 'round';
      pnCtx.beginPath();
      pnCtx.moveTo(fx, fy);
      pnCtx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
      pnCtx.stroke();
    }
    // Warm woody tuft bud at center of each needle rosette
    pnCtx.fillStyle = '#584434';
    pnCtx.beginPath();
    pnCtx.arc(fx, fy, 4.5, 0, Math.PI * 2);
    pnCtx.fill();
  });

  // 11. Alpha-cutout Bamboo leaf spray (256x256)
  const bamCanvas = document.createElement('canvas');
  bamCanvas.width = 256;
  bamCanvas.height = 256;
  const bmCtx = bamCanvas.getContext('2d')!;
  bmCtx.clearRect(0, 0, 256, 256);
  bmCtx.strokeStyle = '#4B6B40';
  bmCtx.lineWidth = 3;
  bmCtx.beginPath();
  bmCtx.moveTo(28, 224);
  bmCtx.quadraticCurveTo(118, 146, 212, 82);
  bmCtx.stroke();
  const drawBamBlade = (x: number, y: number, ang: number, len: number, col: string) => {
    bmCtx.save();
    bmCtx.translate(x, y);
    bmCtx.rotate(ang);
    bmCtx.fillStyle = col;
    bmCtx.beginPath();
    bmCtx.moveTo(0, 0);
    bmCtx.quadraticCurveTo(len * 0.36, -len * 0.12, len, 0);
    bmCtx.quadraticCurveTo(len * 0.36, len * 0.12, 0, 0);
    bmCtx.fill();
    bmCtx.restore();
  };
  [
    [76, 178, -0.95, 76, '#507A48'],
    [82, 174, -0.35, 84, '#629055'],
    [88, 172, 0.25, 72, '#476E40'],
    [136, 134, -0.82, 88, '#66965A'],
    [142, 130, -0.25, 92, '#73A262'],
    [148, 128, 0.42, 74, '#54824B'],
    [186, 102, -0.68, 70, '#5E8D52'],
    [192, 98, -0.1, 78, '#77A866'],
    [196, 98, 0.55, 64, '#4E7A45'],
  ].forEach(([bx, by, ba, bl, bc]) => {
    drawBamBlade(bx as number, by as number, ba as number, bl as number, bc as string);
  });

  // 12. Alpha-cutout woodland Fern frond (128x256)
  const fernCanvas = document.createElement('canvas');
  fernCanvas.width = 128;
  fernCanvas.height = 256;
  const fnCtx = fernCanvas.getContext('2d')!;
  fnCtx.clearRect(0, 0, 128, 256);
  fnCtx.strokeStyle = '#3F693A';
  fnCtx.lineWidth = 3.5;
  fnCtx.beginPath();
  fnCtx.moveTo(64, 248);
  fnCtx.lineTo(64, 16);
  fnCtx.stroke();
  for (let i = 0; i < 15; i++) {
    const frac = i / 14;
    const py = 228 - frac * 204;
    const w = Math.sin(Math.pow(1 - frac * 0.85, 0.72) * Math.PI * 0.92) * 52 + 8;
    const col = i % 2 === 0 ? '#4D7D47' : '#619356';
    drawBamBlade(64, py, -0.22 - frac * 0.22, w, col);
    drawBamBlade(64, py, Math.PI + 0.22 + frac * 0.22, w, col);
  }

  // 13. Alpha-cutout cascading Wisteria lilac blossom raceme (128x256)
  const wisCanvas = document.createElement('canvas');
  wisCanvas.width = 128;
  wisCanvas.height = 256;
  const wsCtx = wisCanvas.getContext('2d')!;
  wsCtx.clearRect(0, 0, 128, 256);
  wsCtx.strokeStyle = '#6A5B7B';
  wsCtx.lineWidth = 2.5;
  wsCtx.beginPath();
  wsCtx.moveTo(64, 8);
  wsCtx.lineTo(64, 232);
  wsCtx.stroke();
  const wisCols = ['#9E78C9', '#B897DE', '#D2BCEB', '#EAE0F7'];
  for (let y = 20; y < 236; y += 11) {
    const f = (y - 20) / 216;
    const spread = (1 - f * 0.72) * 34 + 6;
    const count = Math.max(2, Math.round((1 - f * 0.55) * 6));
    for (let k = 0; k < count; k++) {
      const ox = (rng() - 0.5) * spread * 2;
      const r = (1 - f * 0.45) * 9.5 + 4;
      wsCtx.fillStyle = wisCols[Math.min(3, Math.floor(f * 3 + rng() * 1.4))];
      wsCtx.beginPath();
      wsCtx.ellipse(64 + ox, y + (rng() - 0.5) * 5, r * 0.9, r * 1.15, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
      wsCtx.fill();
    }
  }

  const grassMap = finalizeTexture(grassCanvas, true, 12, 12, maxAniso);
  const grassBump = finalizeTexture(grassBumpCanvas, false, 12, 12, maxAniso);
  const soilMap = finalizeTexture(soilCanvas, true, 1, 1, maxAniso);
  soilMap.wrapS = THREE.ClampToEdgeWrapping;
  soilMap.wrapT = THREE.ClampToEdgeWrapping;
  const soilBump = finalizeTexture(soilBumpCanvas, false, 2, 2, maxAniso);
  const stoneMap = finalizeTexture(stoneCanvas, true, 1, 1, maxAniso);
  const stoneBump = finalizeTexture(stoneBumpCanvas, false, 1, 1, maxAniso);
  const woodMap = finalizeTexture(woodCanvas, true, 1, 1, maxAniso);
  const woodBump = finalizeTexture(woodBumpCanvas, false, 1, 1, maxAniso);
  const barkSakuraMap = finalizeTexture(barkSakuraCanvas, true, 1, 2, maxAniso);
  const barkPineMap = finalizeTexture(barkPineCanvas, true, 1, 2, maxAniso);
  const barkBump = finalizeTexture(barkBumpCanvas, false, 1, 2, maxAniso);
  const roofTileMap = finalizeTexture(roofCanvas, true, 2, 1, maxAniso);
  const roofTileBump = finalizeTexture(roofBumpCanvas, false, 2, 1, maxAniso);

  const sakuraClusterMap = finalizeCutoutTexture(sakCanvas, maxAniso);
  const mapleClusterMap = finalizeCutoutTexture(mapCanvas, maxAniso);
  const pineNeedleMap = finalizeCutoutTexture(pineCanvas, maxAniso);
  const bambooLeafMap = finalizeCutoutTexture(bamCanvas, maxAniso);
  const fernFrondMap = finalizeCutoutTexture(fernCanvas, maxAniso);
  const wisteriaSprayMap = finalizeCutoutTexture(wisCanvas, maxAniso);

  return {
    grassMap,
    grassBump,
    soilMap,
    soilBump,
    stoneMap,
    stoneBump,
    woodMap,
    woodBump,
    barkSakuraMap,
    barkPineMap,
    barkBump,
    roofTileMap,
    roofTileBump,
    sakuraClusterMap,
    mapleClusterMap,
    pineNeedleMap,
    bambooLeafMap,
    fernFrondMap,
    wisteriaSprayMap,
    dispose: () => {
      grassMap.dispose();
      grassBump.dispose();
      soilMap.dispose();
      soilBump.dispose();
      stoneMap.dispose();
      stoneBump.dispose();
      woodMap.dispose();
      woodBump.dispose();
      barkSakuraMap.dispose();
      barkPineMap.dispose();
      barkBump.dispose();
      roofTileMap.dispose();
      roofTileBump.dispose();
      sakuraClusterMap.dispose();
      mapleClusterMap.dispose();
      pineNeedleMap.dispose();
      bambooLeafMap.dispose();
      fernFrondMap.dispose();
      wisteriaSprayMap.dispose();
    },
  };
}
