/**
 * v3 5단계 + 라운드10 — 마을 성장 풍경 그리기 (3D 클레이 PNG 에셋 → Pixi 스프라이트).
 *
 * 분수 · 꽃 화단(2종) · 거리 노점 · 가로등 · 작은 무대 · 축제 배너(2종)를
 * 따뜻한 파스텔 3D 클레이 디오라마 스타일 에셋(public/assets/growth/growth-*.png)으로 그린다.
 * 라운드10에서 벡터 드로잉을 모두 3D 클레이 에셋으로 교체했다.
 *
 * 스티커처럼 떠 보이지 않도록:
 *  · 에셋은 밑단 바닥 판 없이 깨끗하게 누끼(scripts/round10_growth_assets.py)
 *  · 기존 7개 가게 접지 그림자(getShopGroundShadow)와 같은 방향성 그림자(빛은 왼쪽 위 → 오른쪽 아래)를
 *    에셋의 실제 밑단 실루엣(알파)에서 만들어 함께 얹는다 — 밑단 앰비언트 오클루전 3겹 + 방향성 그림자 3겹
 */
import { assetSize, getImage, hasImage } from '../assets';
import { makeSurface, rrPath } from './canvas';
import type { GrowthSceneryItem, GrowthSceneryKind } from '../domain/villageGrowth';

/** 풍경 종류·변형 → 누끼 딴 3D 클레이 에셋 경로 */
export function growthSceneryAssetPath(kind: GrowthSceneryKind, variant = 0): string {
  if (kind === 'flowerbed') return `growth/growth-flowerbed-${(variant % 2) + 1}.png`;
  if (kind === 'banner') return `growth/growth-banner-${(variant % 2) + 1}.png`;
  return `growth/growth-${kind}.png`;
}

/** 에셋을 그리는 높이 배율 — 세로로 긴 것과 납작한 화단은 조금 다르게 맞춘다 */
function heightFactorOf(kind: GrowthSceneryKind): number {
  if (kind === 'flowerbed') return 1.55;
  if (kind === 'lamp' || kind === 'banner') return 1.22;
  return 1.22;
}

const canvasCache = new Map<string, HTMLCanvasElement>();

interface PaintSoftParams {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
}

/**
 * 기존 가게 접지 그림자와 같은 방식 — 저해상도 캔버스에 도형을 그린 뒤 늘여 그려 부드러운 블러를 만든다.
 * (ctx 는 makeSurface 로 dpr 배율이 걸려 있고, 좌표는 논리 px)
 */
function paintSoft({ ctx, W, H }: PaintSoftParams, ds: number, draw: (c: CanvasRenderingContext2D) => void): void {
  const sc = document.createElement('canvas');
  sc.width = Math.ceil(W / ds);
  sc.height = Math.ceil(H / ds);
  const sctx = sc.getContext('2d') as CanvasRenderingContext2D;
  sctx.scale(1 / ds, 1 / ds);
  draw(sctx);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sc, 0, 0, W, H);
  ctx.restore();
}

/** 오브젝트 밑단 실루엣(알파)에서 방향성 접지 그림자를 그린다 — 가게 7종(getShopGroundShadow)과 같은 방향·비율 */
function drawGroundingShadow(ctx: CanvasRenderingContext2D, img: HTMLImageElement | HTMLCanvasElement, W: number, H: number, ix: number, iy: number, iw: number, ih: number): void {
  const dpr = 2;
  const pw = Math.ceil(W * dpr);
  const ph = Math.ceil(H * dpr);
  const tmp = document.createElement('canvas');
  tmp.width = pw;
  tmp.height = ph;
  const tctx = tmp.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null;
  if (!tctx) return;
  tctx.scale(dpr, dpr);
  tctx.drawImage(img, ix, iy, iw, ih);
  let data: Uint8ClampedArray;
  try {
    data = tctx.getImageData(0, 0, pw, ph).data;
  } catch {
    return;
  }
  // 열마다 오브젝트의 맨 아래 픽셀(장치 px)
  const yBot = new Int16Array(pw).fill(-1);
  for (let x = 0; x < pw; x++) {
    for (let y = ph - 1; y >= 0; y--) {
      if (data[(y * pw + x) * 4 + 3] >= 128) {
        yBot[x] = y;
        break;
      }
    }
  }
  let xa = -1;
  let xb = -1;
  for (let x = 0; x < pw; x++) {
    if (yBot[x] >= 0) {
      if (xa < 0) xa = x;
      xb = x;
    }
  }
  if (xa < 0 || xb - xa < 6) return;

  // 빈 열(다리·기둥 사이)은 이웃 값으로 채우고, 이동평균으로 밑단 곡선을 다듬는다 → 논리 px
  const curve = new Float32Array(pw);
  let prev = -1;
  for (let x = xa; x <= xb; x++) {
    if (yBot[x] >= 0) prev = yBot[x];
    curve[x] = prev >= 0 ? prev : 0;
  }
  let nxt = -1;
  for (let x = xb; x >= xa; x--) {
    if (yBot[x] >= 0) nxt = yBot[x];
    if (curve[x] === 0) curve[x] = nxt;
  }
  const rad = Math.max(1, Math.round((xb - xa) * 0.012));
  const ys = new Float32Array(pw);
  for (let x = xa; x <= xb; x++) {
    let s = 0;
    let c = 0;
    for (let k = -rad; k <= rad; k++) {
      const xx = Math.min(xb, Math.max(xa, x + k));
      s += curve[xx];
      c += 1;
    }
    ys[x] = s / c / dpr; // 논리 px
  }
  const lx0 = xa / dpr;
  const lx1 = xb / dpr;
  const lw = Math.max(1, lx1 - lx0);
  const yAt = (lx: number) => ys[Math.min(xb, Math.max(xa, Math.round(lx * dpr)))];

  // 가게 접지 그림자와 같은 비율: 방향성 (dx,dy) = (0.074·bw, 0.033·bw) … , 앰비언트 두께 = 0.037·bw …
  const bw = lw;
  const SH = (a: number) => `rgba(44, 36, 26, ${a})`;
  const paintAmbient = (thick: number, alpha: number, blur: number) => {
    paintSoft({ ctx, W, H }, blur, (c) => {
      const g = c.createLinearGradient(lx0, 0, lx1, 0);
      g.addColorStop(0, 'rgba(44, 36, 26, 0)');
      g.addColorStop(0.045, SH(alpha));
      g.addColorStop(0.955, SH(alpha));
      g.addColorStop(1, 'rgba(44, 36, 26, 0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(lx0, yAt(lx0) - 1.5);
      for (let x = lx0 + 1; x <= lx1; x++) c.lineTo(x, yAt(x) - 1.5);
      for (let x = lx1; x >= lx0; x--) c.lineTo(x, yAt(x) + thick);
      c.closePath();
      c.fill();
    });
  };
  const paintDirectional = (dx: number, dy: number, alpha: number, blur: number) => {
    paintSoft({ ctx, W, H }, blur, (c) => {
      const xr = Math.min(W - 1, lx1 + dx);
      const g = c.createLinearGradient(lx0, 0, xr, 0);
      g.addColorStop(0, 'rgba(44, 36, 26, 0)');
      g.addColorStop(0.05, SH(alpha));
      g.addColorStop(0.7, SH(alpha));
      g.addColorStop(1, 'rgba(44, 36, 26, 0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(lx0, yAt(lx0) - 1);
      for (let x = lx0 + 1; x <= lx1; x++) c.lineTo(x, yAt(x) - 1);
      c.lineTo(xr, yAt(lx1) - 1);
      for (let x = xr; x >= lx0; x--) {
        const sx = Math.min(lx1, Math.max(lx0, x - dx));
        c.lineTo(x, yAt(sx) + dy);
      }
      c.closePath();
      c.fill();
    });
  };
  const blurUnit = Math.max(0.55, Math.min(1.6, bw / 90));
  // 먼 그림자 → 가까운 그림자 → 접지 AO 순서로 겹쳐 쌓는다 (가게 7종과 동일한 순서·농도)
  paintDirectional(0.074 * bw, 0.033 * bw, 0.1, 8 * blurUnit);
  paintDirectional(0.043 * bw, 0.02 * bw, 0.16, 5 * blurUnit);
  paintDirectional(0.02 * bw, 0.009 * bw, 0.22, 3 * blurUnit);
  paintAmbient(0.037 * bw, 0.2, 4 * blurUnit);
  paintAmbient(0.02 * bw, 0.34, 2 * blurUnit);
  paintAmbient(0.0087 * bw, 0.3, 1 * blurUnit);
}

/** 에셋을 못 불러온 경우의 아주 단순한 대체 클레이 모양(화면이 비지 않게) */
function drawFallback(ctx: CanvasRenderingContext2D, item: GrowthSceneryItem, cx: number, gy: number, h: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, gy, item.rx * 0.85, item.ry * 0.9, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#efe3cb';
  ctx.fill();
  rrPath(ctx, cx - item.rx * 0.45, gy - h, item.rx * 0.9, h, item.rx * 0.3);
  ctx.fillStyle = '#f7f0df';
  ctx.fill();
  ctx.restore();
}

/** 풍경 하나를 그린 캔버스 — anchor (0.5, 1) 로 (x, y + ry + 6) 에 놓는다 */
export function renderGrowthSceneryCanvas(item: GrowthSceneryItem): HTMLCanvasElement {
  const key = `${item.id}|${item.kind}|${item.variant ?? 0}`;
  const cached = canvasCache.get(key);
  if (cached) return cached;

  const padX = 16;
  const W = Math.ceil(item.rx * 2 + padX * 2);
  const maxImgH = item.h * heightFactorOf(item.kind);
  const H = Math.ceil(maxImgH + item.ry * 2 + 12);
  const { canvas, ctx } = makeSurface(W, H, 2);
  const cx = W / 2;
  const gy = H - item.ry - 6;

  const assetPath = growthSceneryAssetPath(item.kind, item.variant ?? 0);
  if (hasImage(assetPath)) {
    const img = getImage(assetPath);
    const size = assetSize(assetPath);
    if (size.w > 1 && size.h > 1) {
      const maxW = W - 8;
      const scale = Math.min(maxW / size.w, maxImgH / size.h);
      const iw = size.w * scale;
      const ih = size.h * scale;
      const ix = (W - iw) / 2;
      const iy = gy - ih;
      // 1) 방향성 접지 그림자 → 2) 3D 클레이 에셋
      drawGroundingShadow(ctx, img, W, H, ix, iy, iw, ih);
      ctx.drawImage(img, ix, iy, iw, ih);
      canvasCache.set(key, canvas);
      return canvas;
    }
  }
  // 에셋 미로드 시 대체
  drawFallback(ctx, item, cx, gy, maxImgH * 0.8);
  canvasCache.set(key, canvas);
  return canvas;
}

/** 풍경 그림의 밑변 기준 오프셋 — 스프라이트를 놓을 월드 y (base y + ry + 6) */
export function growthSceneryBaseOffsetY(item: GrowthSceneryItem): number {
  return item.ry + 6;
}
