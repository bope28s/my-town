import type {
  StargazerRibbonDef,
  StargazerConstellationDef,
  StargazerVesselDef,
  StargazerToneDef,
  StargazerBeadDef,
} from '../data/stargazer';
import type { StargazerWorkPayload } from '../domain/types';
import {
  STARGAZER_BEAD_BY_ID,
  STARGAZER_CHARM_BY_ID,
  STARGAZER_CONSTELLATION_BY_ID,
  STARGAZER_RIBBON_BY_ID,
  STARGAZER_TONE_BY_ID,
  STARGAZER_VESSEL_BY_ID,
  edgePairOf,
  sanitizeStargazerPayload,
} from '../data/stargazer';
import { getImage } from '../assets';
import { mulberry32, rrPath, starPath } from './canvas';

/**
 * 신규 직업 ① 별지기(별빛 천문대) 작품 렌더링.
 *  - 앨범·결과·진열장·광장 전시·미니게임 미리보기가 모두 이 렌더러를 쓴다.
 *  - 밤하늘(색조) 위에 3D 클레이 그릇(유리병·초승달 모빌·별 등불)을 올리고,
 *    그 안(또는 아래)에 내가 이은 별자리를 별가루(구슬 색)와 함께 반짝이게 그린다.
 *  - 리본과 장식 참은 그 그릇에 맞는 자리에 그려 넣는다.
 *  - 투명 버전은 마을 광장·진열대에 놓이는 작은 '별빛 그릇' 토큰이다.
 */

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function hexA(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function imgDims(img: HTMLImageElement | HTMLCanvasElement): { w: number; h: number } {
  const w = (img as HTMLImageElement).naturalWidth || img.width || 1;
  const h = (img as HTMLImageElement).naturalHeight || img.height || 1;
  return { w, h };
}

export interface ConstellationDrawOpts {
  /** 별 색 (기본 흰빛) */
  starColor?: string;
  /** 별빛 후광·선 색 (구슬 색) */
  glowColor?: string;
  /** 선 색 (없으면 glowColor) */
  lineColor?: string;
  /** 별빛 후광 강도 0~1 */
  intensity?: number;
  /** 지금 고른 별 (반짝 링으로 강조) */
  selected?: number | null;
  /** 방금 잘못 이은 별 (흔들림 표시) */
  wrong?: number | null;
  /** 두 번 엇갈렸을 때 잠깐 테두리로 알려 주는 힌트 별 (이으면 되는 별 하나) */
  hint?: number | null;
  /** 별 위에 살짝 반짝이는 점 추가 */
  sparkle?: boolean;
}

/** 별자리 별 좌표(0~1 정사각 하늘) → 화면 좌표. boxSide = 하늘 정사각 한 변 */
export function constellationPoint(def: StargazerConstellationDef, i: number, cx: number, cy: number, boxSide: number): { x: number; y: number } {
  const s = def.stars[i] ?? { x: 0.5, y: 0.5 };
  return { x: cx - boxSide / 2 + s.x * boxSide, y: cy - boxSide / 2 + s.y * boxSide };
}

/** 별자리 별·이은 선을 그린다 — 별자리 선은 부드러운 발광(글로우)으로 클레이 무대와 어우러지게 */
export function drawStargazerConstellation(
  ctx: CanvasRenderingContext2D,
  def: StargazerConstellationDef,
  edges: number[],
  cx: number,
  cy: number,
  boxSide: number,
  opts: ConstellationDrawOpts = {},
): void {
  const glow = opts.glowColor ?? '#FFE9A8';
  const line = opts.lineColor ?? glow;
  const starCol = opts.starColor ?? '#FFFDF4';
  const intensity = opts.intensity ?? 1;
  const lw = Math.max(1.5, boxSide * 0.028);

  // 1) 이은 선 — 먼저 넓고 흐린 빛, 그다음 밝은 심
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const idx of edges) {
    const pair = edgePairOf(def, idx);
    if (!pair) continue;
    const a = constellationPoint(def, pair[0], cx, cy, boxSide);
    const b = constellationPoint(def, pair[1], cx, cy, boxSide);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = hexA(line, 0.3 * intensity);
    ctx.lineWidth = lw * 2.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = hexA('#FFFDF4', 0.92 * intensity);
    ctx.lineWidth = lw * 0.72;
    ctx.stroke();
  }
  ctx.restore();

  // 2) 별들 — 후광 + 반짝 별
  ctx.save();
  for (let i = 0; i < def.stars.length; i++) {
    const p = constellationPoint(def, i, cx, cy, boxSide);
    const r = boxSide * 0.085;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, hexA(glow, 0.75 * intensity));
    g.addColorStop(0.45, hexA(glow, 0.26 * intensity));
    g.addColorStop(1, hexA(glow, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    starPath(ctx, p.x, p.y, 4, boxSide * 0.072, boxSide * 0.022, -Math.PI / 2);
    ctx.fillStyle = hexA(starCol, 0.95 * intensity);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, boxSide * 0.024, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    if (opts.sparkle) {
      starPath(ctx, p.x + boxSide * 0.07, p.y - boxSide * 0.07, 4, boxSide * 0.022, boxSide * 0.008, -Math.PI / 2);
      ctx.fillStyle = hexA(glow, 0.85 * intensity);
      ctx.fill();
    }
  }
  ctx.restore();

  // 3) 지금 고른 별 — 반짝 링
  if (opts.selected !== null && opts.selected !== undefined) {
    const p = constellationPoint(def, opts.selected, cx, cy, boxSide);
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, boxSide * 0.085, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFF2B8';
    ctx.lineWidth = Math.max(2, boxSide * 0.018);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, boxSide * 0.11, 0, Math.PI * 2);
    ctx.strokeStyle = hexA(glow, 0.55);
    ctx.lineWidth = Math.max(1.5, boxSide * 0.012);
    ctx.stroke();
    ctx.restore();
  }
  if (opts.wrong !== null && opts.wrong !== undefined) {
    const p = constellationPoint(def, opts.wrong, cx, cy, boxSide);
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, boxSide * 0.09, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(232, 117, 127, 0.9)';
    ctx.lineWidth = Math.max(2, boxSide * 0.018);
    ctx.stroke();
    ctx.restore();
  }
  // 힌트 별 — 금빛 점선 링을 두 겹으로 둘러 '이 별을 눌러 봐' 하고 알려 준다
  if (opts.hint !== null && opts.hint !== undefined) {
    const p = constellationPoint(def, opts.hint, cx, cy, boxSide);
    ctx.save();
    const t = typeof performance !== 'undefined' ? performance.now() : 0;
    const pulse = 0.82 + 0.18 * Math.sin(t / 130);
    ctx.beginPath();
    ctx.arc(p.x, p.y, boxSide * 0.105 * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 214, 92, 0.95)';
    ctx.lineWidth = Math.max(2.4, boxSide * 0.022);
    ctx.setLineDash([boxSide * 0.05, boxSide * 0.035]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, boxSide * 0.14 * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = hexA(glow, 0.55);
    ctx.lineWidth = Math.max(1.5, boxSide * 0.012);
    ctx.stroke();
    ctx.restore();
  }
}

/** 리본 리본띠 + 나비 매듭 (그림 상자 기준 좌표) */
export function drawStargazerRibbon(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, ribbon: StargazerRibbonDef): void {
  const h = Math.max(3, w * 0.34);
  ctx.save();
  // 리본띠
  const g = ctx.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
  g.addColorStop(0, ribbon.light);
  g.addColorStop(0.5, ribbon.hex);
  g.addColorStop(1, ribbon.dark);
  rrPath(ctx, cx - w / 2, cy - h / 2, w, h, h * 0.5);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = hexA(ribbon.dark, 0.75);
  ctx.lineWidth = Math.max(1, w * 0.025);
  ctx.stroke();
  // 나비 매듭 고리 둘
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(dir * 0.5);
    ctx.beginPath();
    ctx.ellipse(dir * w * 0.17, -h * 0.25, w * 0.17, h * 0.62, 0, 0, Math.PI * 2);
    ctx.fillStyle = ribbon.hex;
    ctx.fill();
    ctx.strokeStyle = hexA(ribbon.dark, 0.7);
    ctx.lineWidth = Math.max(1, w * 0.02);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(dir * w * 0.16, -h * 0.35, w * 0.085, h * 0.3, 0, 0, Math.PI * 2);
    ctx.fillStyle = hexA(ribbon.light, 0.8);
    ctx.fill();
    ctx.restore();
  }
  // 꼬리 둘
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(cx, cy + h * 0.1);
    ctx.rotate(dir * 0.42);
    rrPath(ctx, -w * 0.035, 0, w * 0.07, w * 0.32, w * 0.03);
    ctx.fillStyle = ribbon.dark;
    ctx.fill();
    ctx.restore();
  }
  // 가운데 매듭
  ctx.beginPath();
  ctx.arc(cx, cy - h * 0.1, Math.max(2, w * 0.085), 0, Math.PI * 2);
  ctx.fillStyle = ribbon.dark;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx - w * 0.02, cy - h * 0.16, Math.max(1, w * 0.03), 0, Math.PI * 2);
  ctx.fillStyle = hexA(ribbon.light, 0.85);
  ctx.fill();
  ctx.restore();
}

/** 장식 참 — 줄 + 3D 클레이 참 그림 */
export function drawStargazerCharm(
  ctx: CanvasRenderingContext2D,
  charmId: string,
  x: number,
  y: number,
  S: number,
  anchor: { x: number; y: number },
  scale: number,
): void {
  const def = STARGAZER_CHARM_BY_ID[charmId];
  ctx.save();
  // 줄
  if (def && def.asset) {
    ctx.strokeStyle = 'rgba(250, 240, 214, 0.95)';
    ctx.lineWidth = Math.max(1.5, S * 0.008);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(anchor.x, anchor.y);
    ctx.quadraticCurveTo((anchor.x + x) / 2, anchor.y + (y - anchor.y) * 0.35, x, y);
    ctx.stroke();
    const img = getImage(def.asset);
    const { w: iw, h: ih } = imgDims(img);
    const h = S * scale;
    const w = h * (iw / ih);
    // 그림자 살짝
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.beginPath();
    ctx.ellipse(x, y + h * 0.58, w * 0.32, h * 0.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1A1733';
    ctx.fill();
    ctx.restore();
    ctx.drawImage(img, x - w / 2, y, w, h);
  }
  ctx.restore();
}

interface VesselLayout {
  /** 그림 상자 안에서 그릇 이미지를 그릴 자리 */
  img: { x: number; y: number; w: number; h: number };
  /** 별자리가 담기는 곳 (정사각 하늘 상자 중심·한 변 길이) */
  sky: { cx: number; cy: number; side: number };
}

function vesselLayout(v: StargazerVesselDef, imgW: number, imgH: number, x: number, y: number, S: number): VesselLayout {
  if (v.mode === 'hanging') {
    // 초승달은 위쪽에 작게 매달고, 그 아래 빈 곳에 별자리를 매단다
    const w = S * 0.58;
    const h = w * (imgH / imgW);
    const ix = x + (S - w) / 2;
    const iy = y + S * 0.02;
    const cx = x + S * v.window.cx;
    const cy = y + S * v.window.cy;
    return { img: { x: ix, y: iy, w, h }, sky: { cx, cy, side: S * v.window.r * 2.1 } };
  }
  const k = Math.min(S / imgW, S / imgH);
  const w = imgW * k;
  const h = imgH * k;
  const ix = x + (S - w) / 2;
  const iy = y + (S - h) / 2;
  return { img: { x: ix, y: iy, w, h }, sky: { cx: x + S * v.window.cx, cy: y + S * v.window.cy, side: S * v.window.r * 2.05 } };
}

/**
 * 'inside' 그릇(유리병·별 등불) 유리 안쪽에 담기는 별하늘 한 겹.
 *  - 유리 창 모양(타원 rx·ry) 크기의 오프스크린 캔버스에 밤하늘 · 작은 별 · 가장자리 그늘 ·
 *    별가루 안개 · 별자리 · 유리 표면 광택을 차례로 그린 뒤,
 *    가장자리를 방사형 그라디언트(destination-in)로 부드럽게 녹여(페더) 본 캔버스에 얹는다.
 *  - 딱딱한 원 클립이 스티커처럼 도드라지지 않고, 별빛이 유리 안쪽 굴곡을 따라 은은히 스며들며
 *    들며, 가운데는 살짝 투명(0.9)해 유리 결이 비쳐 보인다.
 */
function drawStargazerInsideSky(
  ctx: CanvasRenderingContext2D,
  cdef: StargazerConstellationDef | undefined,
  edges: number[],
  tone: StargazerToneDef,
  bead: StargazerBeadDef,
  sky: { cx: number; cy: number; side: number },
  rx: number,
  ry: number,
  S: number,
  background: boolean,
  seed: number,
  silhouette?: { img: CanvasImageSource; x: number; y: number; w: number; h: number },
): void {
  const oc = document.createElement('canvas');
  const res = 2; // 오프스크린 해상도 배율
  const cw = Math.max(2, Math.ceil(rx * 2 * res));
  const ch = Math.max(2, Math.ceil(ry * 2 * res));
  oc.width = cw;
  oc.height = ch;
  const octx = oc.getContext('2d') as CanvasRenderingContext2D | null;
  if (!octx) return;
  octx.scale(cw / (rx * 2), ch / (ry * 2));
  octx.translate(-(sky.cx - rx), -(sky.cy - ry));
  octx.lineJoin = 'round';
  octx.lineCap = 'round';

  // 1) 유리 안쪽 밤하늘 — 아주 살짝 비치는 깊은 색(유리 결·밝기가 10%쯤 비쳐 보이게)
  const skyG = octx.createLinearGradient(sky.cx, sky.cy - ry, sky.cx, sky.cy + ry);
  skyG.addColorStop(0, hexA(tone.deep, 0.9));
  skyG.addColorStop(1, hexA(tone.light, 0.88));
  octx.fillStyle = skyG;
  octx.beginPath();
  octx.ellipse(sky.cx, sky.cy, rx, ry, 0, 0, Math.PI * 2);
  octx.fill();

  // 2) 창 안 작은 배경 별
  const sRnd = mulberry32(seed);
  for (let i = 0; i < 18; i++) {
    const a = sRnd() * Math.PI * 2;
    const d = Math.sqrt(sRnd()) * 0.94;
    octx.beginPath();
    octx.arc(sky.cx + Math.cos(a) * rx * d, sky.cy + Math.sin(a) * ry * d, S * (0.003 + sRnd() * 0.005), 0, Math.PI * 2);
    octx.fillStyle = hexA('#FFFDF4', 0.4 + sRnd() * 0.45);
    octx.fill();
  }

  // 3) 창 가장자리 비네트 — 유리 안쪽의 둥근 그늘
  octx.save();
  octx.translate(sky.cx, sky.cy);
  octx.scale(rx, ry);
  const wVg = octx.createRadialGradient(0, 0, 0.62, 0, 0, 1.02);
  wVg.addColorStop(0, 'rgba(10, 8, 28, 0)');
  wVg.addColorStop(1, 'rgba(10, 8, 28, 0.42)');
  octx.fillStyle = wVg;
  octx.beginPath();
  octx.arc(0, 0, 1.02, 0, Math.PI * 2);
  octx.fill();
  octx.restore();

  // 4) 별가루(구슬 색) 안개 — 밤하늘 안을 구슬 색으로 물들인다
  if (background) {
    octx.save();
    octx.translate(sky.cx, sky.cy);
    octx.scale(rx, ry);
    const mist = octx.createRadialGradient(0, 0, 0, 0, 0, 0.95);
    mist.addColorStop(0, hexA(bead.hex, 0.5));
    mist.addColorStop(0.6, hexA(bead.light, 0.2));
    mist.addColorStop(1, hexA(bead.hex, 0));
    octx.fillStyle = mist;
    octx.beginPath();
    octx.arc(0, 0, 0.95, 0, Math.PI * 2);
    octx.fill();
    octx.restore();
  }

  // 5) 별자리
  if (cdef) {
    drawStargazerConstellation(octx, cdef, edges, sky.cx, sky.cy, sky.side, {
      glowColor: bead.hex,
      lineColor: bead.light,
      starColor: '#FFFDF4',
      intensity: background ? 1 : 0.95,
      sparkle: true,
    });
  }

  // 6) 유리 표면 반짝 하이라이트 — 윗쪽 왼편 곡면을 따라 흐르는 은은한 광택
  octx.save();
  octx.translate(sky.cx - rx * 0.46, sky.cy - ry * 0.52);
  octx.rotate(-0.6);
  const sheen = octx.createRadialGradient(0, 0, 0, 0, 0, rx * 0.34);
  sheen.addColorStop(0, 'rgba(255,255,255,0.34)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  octx.fillStyle = sheen;
  octx.beginPath();
  octx.ellipse(0, 0, rx * 0.34, ry * 0.16, 0, 0, Math.PI * 2);
  octx.fill();
  octx.restore();

  // 7) 가장자리 페더 — 중앙은 꽉 차고 테두리로 갈수록 투명해져 유리 벽으로 스며든다
  octx.setTransform(1, 0, 0, 1, 0, 0);
  octx.globalCompositeOperation = 'destination-in';
  octx.save();
  octx.translate(cw / 2, ch / 2);
  octx.scale(cw / 2, ch / 2);
  const fade = octx.createRadialGradient(0, 0, 0, 0, 0, 1);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(0.72, 'rgba(0,0,0,1)');
  fade.addColorStop(0.86, 'rgba(0,0,0,0.62)');
  fade.addColorStop(0.95, 'rgba(0,0,0,0.22)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  octx.fillStyle = fade;
  octx.beginPath();
  octx.arc(0, 0, 1, 0, Math.PI * 2);
  octx.fill();
  octx.restore();
  octx.globalCompositeOperation = 'source-over';

  // 8) v1.1 — 그릇 그림(유리병)의 실루엣 알파로 잘라, 별하늘이 유리병 밖으로 비져나오지 않게 한다
  if (silhouette) {
    const pxUx = cw / (rx * 2);
    const pxUy = ch / (ry * 2);
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(
      silhouette.img,
      (silhouette.x - (sky.cx - rx)) * pxUx,
      (silhouette.y - (sky.cy - ry)) * pxUy,
      silhouette.w * pxUx,
      silhouette.h * pxUy,
    );
    octx.globalCompositeOperation = 'source-over';
  }

  ctx.drawImage(oc, sky.cx - rx, sky.cy - ry, rx * 2, ry * 2);
}

/**
 * 별지기 작품 하나를 정사각 상자 (x, y, S) 안에 그린다.
 *  - background true 면 밤하늘 둥근 카드 배경 위에, false 면 투명 배경 위에 그린다.
 */
export function drawStargazerArt(
  ctx: CanvasRenderingContext2D,
  raw: StargazerWorkPayload,
  x: number,
  y: number,
  S: number,
  opts: { background?: boolean; starSeed?: number } = {},
): void {
  const payload = sanitizeStargazerPayload(raw);
  const tone = STARGAZER_TONE_BY_ID[payload.tone] ?? STARGAZER_TONE_BY_ID.indigo;
  const cdef = STARGAZER_CONSTELLATION_BY_ID[payload.constellation];
  const v = STARGAZER_VESSEL_BY_ID[payload.vessel] ?? STARGAZER_VESSEL_BY_ID.jar;
  const bead = STARGAZER_BEAD_BY_ID[payload.bead] ?? STARGAZER_BEAD_BY_ID.gold;
  const ribbon = STARGAZER_RIBBON_BY_ID[payload.ribbon] ?? STARGAZER_RIBBON_BY_ID.pink;
  const background = opts.background !== false;

  if (background) {
    // 밤하늘 카드
    const r = S * 0.09;
    ctx.save();
    rrPath(ctx, x, y, S, S, r);
    ctx.clip();
    const g = ctx.createLinearGradient(x, y, x, y + S);
    g.addColorStop(0, tone.deep);
    g.addColorStop(1, tone.light);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, S, S);
    // 은은한 별가루 구름
    const neb = ctx.createRadialGradient(x + S * 0.7, y + S * 0.25, 0, x + S * 0.7, y + S * 0.25, S * 0.55);
    neb.addColorStop(0, hexA(bead.hex, 0.22));
    neb.addColorStop(1, hexA(bead.hex, 0));
    ctx.fillStyle = neb;
    ctx.fillRect(x, y, S, S);
    // 작은 배경 별들
    const rnd = mulberry32(opts.starSeed ?? (tone.id.length * 7919 + payload.constellation.charCodeAt(0) * 131 + payload.bead.charCodeAt(0) * 17));
    const n = 44;
    for (let i = 0; i < n; i++) {
      const sx = x + rnd() * S;
      const sy = y + rnd() * S;
      const sr = S * (0.004 + rnd() * 0.008);
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fillStyle = hexA('#FFFDF4', 0.35 + rnd() * 0.45);
      ctx.fill();
    }
    for (let i = 0; i < 4; i++) {
      starPath(ctx, x + rnd() * S, y + rnd() * S, 4, S * 0.024, S * 0.008, -Math.PI / 2);
      ctx.fillStyle = hexA(tone.glow, 0.8);
      ctx.fill();
    }
    ctx.restore();
  }

  const img = getImage(v.asset);
  const { w: iw, h: ih } = imgDims(img);
  const lay = vesselLayout(v, iw, ih, x, y, S);
  const { img: box, sky } = lay;

  // 그릇 그림 (별자리 뒤에 깔리는 부분 — 'inside' 는 먼저 그리고 그 위에 창을 덮어 그린다)
  ctx.save();
  ctx.drawImage(img, box.x, box.y, box.w, box.h);
  ctx.restore();

  if (v.mode === 'hanging') {
    // 초승달 아래 매다는 줄 두 개 — 별자리의 맨 위 별 두 개에 연결
    const top = cdef.stars
      .map((s, i) => ({ i, y: s.y }))
      .sort((a, b) => a.y - b.y)
      .slice(0, 2)
      .sort((a, b) => cdef.stars[a.i].x - cdef.stars[b.i].x);
    const anchorL = { x: box.x + box.w * 0.3, y: box.y + box.h * 0.9 };
    const anchorR = { x: box.x + box.w * 0.7, y: box.y + box.h * 0.9 };
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 240, 214, 0.95)';
    ctx.lineWidth = Math.max(1.5, S * 0.008);
    ctx.lineCap = 'round';
    top.forEach((t, k) => {
      const p = constellationPoint(cdef, t.i, sky.cx, sky.cy, sky.side);
      const a = k === 0 ? anchorL : anchorR;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });
    ctx.restore();
  }

  // 별자리 그리기 — 'inside' 는 그릇 유리 안쪽에 담는다 (가장자리를 부드럽게 녹인 별하늘 + 유리 앞면 레이어)
  if (v.mode === 'inside') {
    const rx = S * (v.window.rx ?? v.window.r);
    const ry = S * (v.window.ry ?? v.window.r);
    const seed = tone.id.length * 53 + payload.constellation.charCodeAt(0) * 11 + payload.vessel.charCodeAt(0) * 7 + 3;
    drawStargazerInsideSky(ctx, cdef, payload.edges, tone, bead, sky, rx, ry, S, background, seed, { img, x: box.x, y: box.y, w: box.w, h: box.h });
    // 유리 앞면 레이어 — 별하늘 위에 유리 광택·명줄·금빛 별 장식(asset에 있는 것)을 덮어 그려
    // '병 속에 담긴 별빛'처럼 보이게 한다
    if (v.front) {
      const fimg = getImage(v.front);
      ctx.drawImage(fimg, box.x, box.y, box.w, box.h);
    }
  } else {
    // 'hanging' — 초승달 아래에 매다는 별자리: 클립 없이 안개·별자리를 그대로 그린다
    if (background) {
      const mist = ctx.createRadialGradient(sky.cx, sky.cy, 0, sky.cx, sky.cy, sky.side * 0.62);
      mist.addColorStop(0, hexA(bead.hex, 0.55));
      mist.addColorStop(0.6, hexA(bead.light, 0.22));
      mist.addColorStop(1, hexA(bead.hex, 0));
      ctx.fillStyle = mist;
      ctx.beginPath();
      ctx.arc(sky.cx, sky.cy, sky.side * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    drawStargazerConstellation(ctx, cdef, payload.edges, sky.cx, sky.cy, sky.side, {
      glowColor: bead.hex,
      lineColor: bead.light,
      starColor: '#FFFDF4',
      intensity: background ? 1 : 0.95,
      sparkle: true,
    });
  }

  // 리본
  drawStargazerRibbon(ctx, x + S * v.ribbon.cx, y + S * v.ribbon.cy, S * v.ribbon.w, ribbon);

  // 장식 참
  if (payload.charm !== 'none') {
    drawStargazerCharm(
      ctx,
      payload.charm,
      x + S * v.charm.cx,
      y + S * v.charm.cy,
      S,
      { x: x + S * v.charm.fx, y: y + S * v.charm.fy },
      v.charm.scale,
    );
  }
}

/** 앨범·결과·선물 미리보기용 정사각 작품 그림 */
export function renderStargazerCanvas(payload: StargazerWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const pad = size * 0.02;
  drawStargazerArt(ctx, payload, pad, pad, size - pad * 2, { background: true });
  return canvas;
}

/** 투명 버전 — 광장·진열대·선물 미리보기용 '별빛 그릇' 토큰 (밤하늘 동그라미 없이 그릇만) */
export function renderStargazerTransparentCanvas(raw: StargazerWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const payload = sanitizeStargazerPayload(raw);
  const tone = STARGAZER_TONE_BY_ID[payload.tone] ?? STARGAZER_TONE_BY_ID.indigo;
  const bead = STARGAZER_BEAD_BY_ID[payload.bead] ?? STARGAZER_BEAD_BY_ID.gold;
  const S = size;
  // 뒤에 은은한 밤하늘 빛무리 (구슬 색)
  const g = ctx.createRadialGradient(S * 0.5, S * 0.52, 0, S * 0.5, S * 0.52, S * 0.5);
  g.addColorStop(0, hexA(tone.light, 0.75));
  g.addColorStop(0.55, hexA(tone.deep, 0.55));
  g.addColorStop(1, hexA(tone.deep, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // 별가루 점 몇 개
  starPath(ctx, S * 0.16, S * 0.24, 4, S * 0.05, S * 0.016, -Math.PI / 2);
  ctx.fillStyle = hexA(bead.hex, 0.9);
  ctx.fill();
  starPath(ctx, S * 0.84, S * 0.3, 4, S * 0.04, S * 0.013, -Math.PI / 2);
  ctx.fillStyle = hexA(tone.glow, 0.9);
  ctx.fill();
  drawStargazerArt(ctx, payload, S * 0.04, S * 0.04, S * 0.92, { background: false });
  return canvas;
}

export function renderStargazerDataUrl(payload: StargazerWorkPayload, size: number): string {
  return renderStargazerCanvas(payload, size).toDataURL('image/png');
}

/** 작품 한 줄 요약 (미리보기 캡션·테스트용) */
export function stargazerArtLabel(payload: StargazerWorkPayload): string {
  const c = STARGAZER_CONSTELLATION_BY_ID[payload.constellation];
  const v = STARGAZER_VESSEL_BY_ID[payload.vessel];
  return `${c?.noun ?? '별자리'} · ${v?.name ?? '유리병'}`;
}
