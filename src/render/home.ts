/**
 * v2.4 (Phase 3 · 축 1) — 주인공의 집 그림(3D 클레이 PNG 에셋).
 *
 *  · 마을의 집 외관은 `assets/img/home-exterior.png`, 실내 침대·책상은 `assets/furniture/home-bed.png` ·
 *    `assets/furniture/home-desk.png` — 가게 건물·가구와 같은 소프트 3D 클레이 미니어처 PNG 다.
 *  · `renderHomeExteriorCanvas()` — 마을 PIXI 스프라이트용 캔버스(논리 360×340 · DPR 2): PNG를 비율 지켜
 *    아래 정렬한다(가게 getShopSprite 와 같은 방식). 발밑 기준점·창문 불빛 좌표(HOME_WINDOW_LIGHTS)도
 *    이 PNG의 실제 창문 자리에서 쟀다.
 *  · `renderHomeBedCanvas()` · `renderHomeDeskCanvas()` — 실내 가구 PNG를 같은 방식으로 얹은 논리 캔버스.
 *  · `homeExteriorDataUrl()` · `homeBedDataUrl()` · `homeDeskDataUrl()` — 에셋 URL(이름은 절차 그림 시절
 *    그대로 — `<img src>` 에 바로 넣는다).
 */
import { assetSize, assetUrl, getImage } from '../assets';
import { HOME_SPRITE } from '../data/home';

export const HOME_EXTERIOR_ASSET = 'img/home-exterior.png';
export const HOME_BED_ASSET = 'furniture/home-bed.png';
export const HOME_DESK_ASSET = 'furniture/home-desk.png';

/** PNG 에셋을 논리 W×H 캔버스(DPR 배율)에 비율을 지켜 가운데 정렬·아래 맞춤으로 그린다 */
function drawAssetFitted(asset: string, W: number, H: number, dpr: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(W * dpr));
  canvas.height = Math.max(1, Math.ceil(H * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(dpr, dpr);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const size = assetSize(asset);
  if (size.w > 1) {
    const s = Math.min(W / size.w, H / size.h);
    const w = size.w * s;
    const h = size.h * s;
    ctx.drawImage(getImage(asset), (W - w) / 2, H - h, w, h);
  }
  return canvas;
}

/** 집 외관 — 논리 360×340, 발밑(문 앞 바닥) y=300. PNG가 캔버스 아래(=발밑 +32)까지 꽉 차게 그려진다 */
export function renderHomeExteriorCanvas(): HTMLCanvasElement {
  return drawAssetFitted(HOME_EXTERIOR_ASSET, HOME_SPRITE.W, HOME_SPRITE.H, HOME_SPRITE.TEX_DPR);
}

/** 집 안 침대 — 논리 300×264 (PNG 원본 비율) */
export function renderHomeBedCanvas(): HTMLCanvasElement {
  const size = assetSize(HOME_BED_ASSET);
  return drawAssetFitted(HOME_BED_ASSET, Math.max(1, size.w), Math.max(1, size.h), 2);
}

/** 집 책상 — 논리 300×260 (PNG 원본 비율) */
export function renderHomeDeskCanvas(): HTMLCanvasElement {
  const size = assetSize(HOME_DESK_ASSET);
  return drawAssetFitted(HOME_DESK_ASSET, Math.max(1, size.w), Math.max(1, size.h), 2);
}

/** 집 외관 에셋 URL (DOM 집 화면 · 미리보기용) */
export function homeExteriorDataUrl(): string {
  return assetUrl(HOME_EXTERIOR_ASSET);
}

/** 집 침대 에셋 URL — `<img src>` 에 그대로 넣는다 */
export function homeBedDataUrl(): string {
  return assetUrl(HOME_BED_ASSET);
}

/** 집 책상 에셋 URL — `<img src>` 에 그대로 넣는다 */
export function homeDeskDataUrl(): string {
  return assetUrl(HOME_DESK_ASSET);
}
