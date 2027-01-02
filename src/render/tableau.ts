/**
 * v3.0 (Phase 4 · 축 2) — ‘그날의 한 컷’ 장면 그리기 (Canvas 2D, Pixi 없이).
 *
 * · 16:9 장면(960×540 논리)에 템플릿 배경 + baseProps + **참여한 가게의 작품과 크루만** 그린다.
 * · 빈 슬롯·점선 실루엣·안내 문구는 그리지 않는다 — 1개 가게만 참여해도 중심에 크게 놓여 완성된다.
 * · 작품 원본을 지웠거나 에셋이 없으면 저장된 미니 토큰(workToken)으로 작은 카드를 그려 장면이 비지 않게 한다.
 */
import { makeSurface, rrPath, linGrad, withShadow, dropEllipse } from './canvas';
import { getImage, hasImage } from '../assets';
import { JOB_BY_ID } from '../data/jobs';
import type { TableauBaseProp, TableauPropKind, TableauTemplate } from '../data/tableaus';
import type { SavedTableauParticipant } from '../domain/types';
import type { ComposedTableau } from '../domain/tableaux';

const SCENE_W = 960;
const SCENE_H = 540;

export interface TableauRenderOpts {
  /** 참여 작품 그림(에셋 준비 시 renderWorkTransparentCanvas) — 없으면 토큰 카드 */
  workCanvasOf?: (p: SavedTableauParticipant) => HTMLCanvasElement | null;
  /** 참여 가게 크루 스프라이트(240×340) — 없으면 생략 */
  crewCanvasOf?: (p: SavedTableauParticipant) => HTMLCanvasElement | null;
  /** 주최 안내 친구(토토·미나) 스프라이트 — 없으면 생략 */
  hostCanvas?: HTMLCanvasElement | null;
  showCrews?: boolean;
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.38;
    const a = (Math.PI / 4) * i - Math.PI / 2;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** prop 하나를 (cx, cy) 중심·scale 배율로 그린다 — 한 컷(960×540)과 광장 무대 캔버스가 함께 쓴다 */
export function drawTableauProp(
  ctx: CanvasRenderingContext2D,
  kind: TableauPropKind,
  cx: number,
  cy: number,
  scale: number,
  hostKind: string,
  torch = false,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  // 야외 무대(별빛·축제)는 밤 조명 톤, 낮 장면은 파스텔 톤
  const night = hostKind === 'concert' || hostKind === 'festival';
  switch (kind) {
    case 'stage': {
      ctx.fillStyle = 'rgba(58,53,40,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 26, 150, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      const g = ctx.createLinearGradient(0, -6, 0, 30);
      g.addColorStop(0, '#D9A46C');
      g.addColorStop(1, '#A96D3E');
      ctx.fillStyle = g;
      rrPath(ctx, -140, -6, 280, 32, 10);
      ctx.fill();
      ctx.fillStyle = night ? '#FFE8A6' : '#FFF3D2';
      rrPath(ctx, -128, -4, 256, 8, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      rrPath(ctx, -118, 8, 236, 4, 2);
      ctx.fill();
      break;
    }
    case 'mat': {
      ctx.fillStyle = 'rgba(58,53,40,0.16)';
      ctx.beginPath();
      ctx.ellipse(0, 20, 150, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FBEFD8';
      ctx.beginPath();
      ctx.ellipse(0, 10, 140, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 10, 140, 26, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(233,166,150,0.55)';
      ctx.lineWidth = 3;
      for (let i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 28 - 30, -20);
        ctx.lineTo(i * 28 + 30, 44);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i * 28 + 30, -20);
        ctx.lineTo(i * 28 - 30, 44);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'arch': {
      ctx.strokeStyle = '#B9D3A6';
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-104, 18);
      ctx.lineTo(-104, -84);
      ctx.quadraticCurveTo(0, -158, 104, -84);
      ctx.lineTo(104, 18);
      ctx.stroke();
      const dots: Array<[number, number, string]> = [
        [-104, -84, '#F4A7B9'],
        [-92, -122, '#F7D58C'],
        [-52, -144, '#C9B6EF'],
        [0, -148, '#F4A7B9'],
        [52, -144, '#B7E0C8'],
        [92, -122, '#F7D58C'],
        [104, -84, '#F4A7B9'],
        [104, -34, '#C9B6EF'],
        [-104, -34, '#B7E0C8'],
      ];
      for (const [dx, dy, col] of dots) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(dx, dy, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath();
        ctx.arc(dx - 3, dy - 3, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'banner': {
      ctx.fillStyle = night ? 'rgba(255,233,168,0.16)' : 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 150, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = night ? '#FFE9A8' : '#F7B9A4';
      rrPath(ctx, -120, -22, 240, 42, 12);
      ctx.fill();
      ctx.fillStyle = night ? '#5B4C9A' : '#FFF8EC';
      rrPath(ctx, -108, -13, 216, 24, 8);
      ctx.fill();
      ctx.fillStyle = night ? '#FFE9A8' : '#E19A86';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.arc(i * 38, -1, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'lantern': {
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 54);
      glow.addColorStop(0, torch ? 'rgba(255,220,140,0.55)' : 'rgba(255,224,150,0.42)');
      glow.addColorStop(1, 'rgba(255,224,150,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8A6A4A';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -44);
      ctx.lineTo(0, -22);
      ctx.stroke();
      ctx.fillStyle = '#FFD97A';
      rrPath(ctx, -16, -24, 32, 44, 12);
      ctx.fill();
      ctx.fillStyle = '#FFF3C9';
      rrPath(ctx, -10, -16, 20, 28, 8);
      ctx.fill();
      ctx.fillStyle = '#8A6A4A';
      rrPath(ctx, -14, -28, 28, 7, 3);
      ctx.fill();
      rrPath(ctx, -12, 16, 24, 6, 3);
      ctx.fill();
      break;
    }
    case 'balloon': {
      const cols = ['#F6A6B0', '#F7D58C', '#A9CBE8'];
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * 26;
        const oy = i === 1 ? -26 : -8;
        ctx.strokeStyle = 'rgba(120,100,80,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ox, oy + 26);
        ctx.quadraticCurveTo(ox + (i - 1) * 6, oy + 62, 0, 74);
        ctx.stroke();
        ctx.fillStyle = cols[i];
        ctx.beginPath();
        ctx.ellipse(ox, oy, 19, 24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.ellipse(ox - 6, oy - 8, 5, 8, -0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'cakeTable': {
      ctx.fillStyle = 'rgba(58,53,40,0.18)';
      ctx.beginPath();
      ctx.ellipse(0, 38, 128, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF6E6';
      rrPath(ctx, -118, -8, 236, 16, 8);
      ctx.fill();
      ctx.fillStyle = '#F4C9B5';
      ctx.beginPath();
      ctx.moveTo(-110, 8);
      ctx.lineTo(110, 8);
      ctx.lineTo(88, 44);
      ctx.quadraticCurveTo(0, 58, -88, 44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFF1DE';
      ctx.beginPath();
      ctx.moveTo(-110, 8);
      ctx.lineTo(110, 8);
      ctx.lineTo(100, 24);
      ctx.quadraticCurveTo(0, 36, -100, 24);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'candle': {
      ctx.fillStyle = '#FFF3D0';
      rrPath(ctx, -7, -14, 14, 34, 4);
      ctx.fill();
      const g = ctx.createRadialGradient(0, -26, 1, 0, -26, 26);
      g.addColorStop(0, 'rgba(255,226,140,0.85)');
      g.addColorStop(1, 'rgba(255,226,140,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -26, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFC85A';
      ctx.beginPath();
      ctx.ellipse(0, -26, 6, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF6D8';
      ctx.beginPath();
      ctx.ellipse(0, -23, 3, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'easel': {
      ctx.strokeStyle = '#B08554';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-30, 48);
      ctx.lineTo(-12, -46);
      ctx.moveTo(30, 48);
      ctx.lineTo(12, -46);
      ctx.moveTo(0, 48);
      ctx.lineTo(0, -20);
      ctx.stroke();
      ctx.fillStyle = '#FFF8EC';
      rrPath(ctx, -34, -58, 68, 58, 6);
      ctx.fill();
      ctx.strokeStyle = '#D8B078';
      ctx.lineWidth = 4;
      rrPath(ctx, -34, -58, 68, 58, 6);
      ctx.stroke();
      ctx.fillStyle = '#F4A7B9';
      ctx.beginPath();
      ctx.arc(-8, -32, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#B7E0C8';
      ctx.beginPath();
      ctx.arc(12, -22, 8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'note': {
      ctx.strokeStyle = night ? '#FFE9A8' : '#C9A2E0';
      ctx.fillStyle = night ? '#FFE9A8' : '#C9A2E0';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(-10, 10, 9, 6.5, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-2, 8);
      ctx.lineTo(-2, -22);
      ctx.quadraticCurveTo(12, -18, 14, -6);
      ctx.stroke();
      break;
    }
    case 'starlight': {
      const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 220);
      g.addColorStop(0, 'rgba(255,233,168,0.22)');
      g.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, 220, 80, 0, 0, Math.PI * 2);
      ctx.fill();
      // 별자리처럼 이어지는 별 점 + 반짝임
      const pts: Array<[number, number, number]> = [
        [-150, 12, 5],
        [-104, -16, 6],
        [-58, 4, 4.5],
        [-12, -22, 6.5],
        [36, -4, 5],
        [86, -20, 5.5],
        [138, 6, 4.5],
        [168, -18, 4],
      ];
      ctx.strokeStyle = night ? 'rgba(255,233,168,0.45)' : 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
      for (const [x, y, r] of pts) drawStar(ctx, x, y, r * 2, night ? '#FFE9A8' : '#FFF6D8', 0.95);
      drawStar(ctx, -34, -44, 7, '#FFF6D8', 0.75);
      drawStar(ctx, 112, -48, 6, '#FFF6D8', 0.7);
      break;
    }
    case 'pennant': {
      ctx.strokeStyle = 'rgba(120,100,80,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-170, -8);
      ctx.quadraticCurveTo(0, 14, 170, -8);
      ctx.stroke();
      const cols = ['#F6A6B0', '#F7D58C', '#A9CBE8', '#B7E0C8', '#C9B6EF'];
      for (let i = -4; i <= 4; i++) {
        const x = i * 38;
        const y = -8 + (1 - (x / 170) * (x / 170)) * 10;
        ctx.fillStyle = cols[(i + 4) % cols.length];
        ctx.beginPath();
        ctx.moveTo(x - 13, y);
        ctx.lineTo(x + 13, y);
        ctx.lineTo(x, y + 26);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'basket': {
      ctx.fillStyle = 'rgba(58,53,40,0.16)';
      ctx.beginPath();
      ctx.ellipse(0, 27, 42, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E4A65C';
      ctx.beginPath();
      ctx.ellipse(0, 4, 30, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-28, 4, 56, 20);
      ctx.beginPath();
      ctx.ellipse(0, 24, 28, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#B67A3A';
      ctx.lineWidth = 3;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 10, 8);
        ctx.lineTo(i * 10, 26);
        ctx.stroke();
      }
      const fruit: Array<[number, number, string, number]> = [
        [-14, -2, '#EF6B6B', 10],
        [4, -6, '#F7A64C', 10],
        [16, 0, '#8CC26A', 9],
        [-2, -16, '#F2C14E', 8],
      ];
      for (const [fx, fy, col, r] of fruit) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(fx, fy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.arc(fx - 3, fy - 3, r * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'flowerPot': {
      ctx.fillStyle = 'rgba(58,53,40,0.14)';
      ctx.beginPath();
      ctx.ellipse(0, 28, 30, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      const stems: Array<[number, number, string]> = [
        [-16, -22, '#F4A7B9'],
        [0, -32, '#F7D58C'],
        [16, -20, '#C9B6EF'],
        [-8, -12, '#F7B9A4'],
        [10, -10, '#B7E0C8'],
      ];
      for (const [sx, sy, col] of stems) {
        ctx.strokeStyle = '#7FA96F';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 4);
        ctx.quadraticCurveTo(sx * 0.5, sy * 0.5, sx, sy);
        ctx.stroke();
        ctx.fillStyle = col;
        for (let k = 0; k < 5; k++) {
          const a = (Math.PI * 2 * k) / 5;
          ctx.beginPath();
          ctx.arc(sx + Math.cos(a) * 6, sy + Math.sin(a) * 6, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#FFF3C9';
        ctx.beginPath();
        ctx.arc(sx, sy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#D4957A';
      ctx.beginPath();
      ctx.moveTo(-22, 4);
      ctx.lineTo(22, 4);
      ctx.lineTo(17, 32);
      ctx.lineTo(-17, 32);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#E6B196';
      rrPath(ctx, -25, 0, 50, 9, 4);
      ctx.fill();
      break;
    }
    case 'giftBox': {
      ctx.fillStyle = 'rgba(58,53,40,0.14)';
      ctx.beginPath();
      ctx.ellipse(0, 24, 26, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F6A6B0';
      rrPath(ctx, -20, -6, 40, 30, 5);
      ctx.fill();
      ctx.fillStyle = '#FFF1DE';
      rrPath(ctx, -22, -12, 44, 10, 3);
      ctx.fill();
      ctx.fillStyle = '#F7D58C';
      rrPath(ctx, -4, -6, 8, 30, 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-8, -16, 8, 5, -0.4, 0, Math.PI * 2);
      ctx.ellipse(8, -16, 8, 5, 0.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

/**
 * v3.0 후속(clay cake) — 한 컷 대체 토큰을 글자 스티커 대신 3D 클레이 그림으로 그리는 직업.
 * 빵집은 ‘빵’ 글자 대신 딸기 크림 미니 케이크, 작곡가는 ‘♪’ 글자 대신 라벤더 음표 그림을 쓴다.
 * (실제 작품 그림이 있으면 그대로 실제 작품을 그리고, 이 토큰은 그림이 없을 때만 나온다.)
 */
export const TABLEAU_CLAY_TOKEN_ASSETS: Partial<Record<string, string>> = {
  baker: 'stage/token-baker.png',
  composer: 'stage/token-composer.png',
};

export function tableauClayTokenAsset(jobId: string): string | null {
  return TABLEAU_CLAY_TOKEN_ASSETS[jobId] ?? null;
}

/** 클레이 토큰 그림이 메모리에 로드돼 있으면 그 이미지를 돌려준다 — 아직 없으면 null(글자 스티커 폴백) */
function clayTokenImageOf(jobId: string): HTMLImageElement | null {
  const asset = tableauClayTokenAsset(jobId);
  if (!asset || !hasImage(asset)) return null;
  const img = getImage(asset) as HTMLImageElement;
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;
  return img;
}

/** 이 직업의 대체 토큰이 지금 3D 클레이 그림으로 그려지는지 (검증·모달 표시용) */
export function hasTableauClayToken(jobId: string): boolean {
  return clayTokenImageOf(jobId) !== null;
}

/** 3D 클레이 대체 토큰 캔버스(160×160 논리) — 글자·스티커 판 없이 그림과 이름표만 그린다 */
function makeClayTokenCanvas(p: SavedTableauParticipant, img: HTMLImageElement): HTMLCanvasElement {
  const surf = makeSurface(160, 160, 2);
  const { ctx } = surf;
  const title = (p.workTitle ?? '').trim();
  const hasTitle = title.length > 0;

  // ① 클레이 그림이 바닥에 살짝 닿은 듯 부드러운 접지 그림자
  dropEllipse(ctx, 80, hasTitle ? 117 : 138, 46, 10, 0.32, '94, 62, 42');

  // ② 그림 비율을 지키며 박스 안에 꽉 차게 — 이름표가 있으면 그 위로 줄인다
  const maxW = 124;
  const maxH = hasTitle ? 96 : 124;
  const s = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
  const dw = img.naturalWidth * s;
  const dh = img.naturalHeight * s;
  const baseY = hasTitle ? 118 : 138;
  ctx.drawImage(img, 80 - dw / 2, baseY - dh, dw, dh);

  // ③ 작품 이름 — 작은 크림 이름표(있을 때만)
  if (hasTitle) {
    const label = title.length > 8 ? `${title.slice(0, 8)}…` : title;
    ctx.font = '700 13px "Noto Sans KR", sans-serif';
    const tw = Math.min(136, ctx.measureText(label).width + 20);
    const lx = 80 - tw / 2;
    const ly = 124;
    rrPath(ctx, lx, ly, tw, 24, 12);
    ctx.fillStyle = '#FFF8EB';
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,140,96,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#5A463C';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 80, ly + 12.5);
  }
  return surf.canvas;
}

/** 저장된 미니 토큰으로 작은 작품 스티커를 그린다 — 원본을 지워도 한 컷이 비지 않는다 */
export function makeTableauTokenCard(p: SavedTableauParticipant): HTMLCanvasElement {
  // v3.0 후속(clay cake) — 빵집·작곡가는 글자 스티커 대신 3D 클레이 그림 토큰으로 그린다
  const clayImg = clayTokenImageOf(p.jobId);
  if (clayImg) return makeClayTokenCanvas(p, clayImg);
  const surf = makeSurface(160, 160, 2);
  const { ctx } = surf;
  const job = JOB_BY_ID[p.jobId as keyof typeof JOB_BY_ID];
  const base = job?.colorSoft ?? '#F3ECDD';
  const accent = job?.color ?? '#C9A876';
  const glyph: Record<string, string> = {
    florist: '꽃',
    vet: '동',
    fashion: '옷',
    artist: '그',
    farmer: '농',
    stargazer: '✦',
    teacher: '책',
    hotelier: '호',
  };
  const title = (p.workTitle ?? '').trim();
  const hasTitle = title.length > 0;

  // ① 부드러운 접지 그림자 — 스티커 아래 바닥에 닿는 자리(배지 바닥에 붙어 떠 보이지 않게)
  dropEllipse(ctx, 80, hasTitle ? 141 : 135, 52, 11, 0.34, '94, 62, 42');

  // ② 살짝 기울인 스티커 몸체 — 동화책 클레이/우드 스티커 톤
  ctx.save();
  ctx.translate(80, hasTitle ? 64 : 78);
  ctx.rotate(-0.045);
  const w = hasTitle ? 108 : 116;
  const h = hasTitle ? 94 : 104;
  const x = -w / 2;
  const y = -h / 2;

  // 따뜻한 크림 외곽(스티커 지지대) + 은은한 드롭 섀도
  withShadow(ctx, 9, 4, 'rgba(92,58,38,0.30)', () => {
    rrPath(ctx, x, y, w, h, 30);
    ctx.fillStyle = linGrad(ctx, 0, y, 0, y + h, [
      [0, '#FFFDF6'],
      [0.55, '#FFF6E6'],
      [1, '#F7E7CC'],
    ]);
    ctx.fill();
  });
  rrPath(ctx, x + 1, y + 1, w - 2, h - 2, 29);
  ctx.strokeStyle = 'rgba(205,168,114,0.78)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 안쪽 클레이 판 — 가게 색 파스텔 그라데이션 · 둥근 테두리
  const ix = x + 8;
  const iy = y + 8;
  const iw = w - 16;
  const ih = h - 17;
  rrPath(ctx, ix, iy, iw, ih, 22);
  ctx.fillStyle = linGrad(ctx, 0, iy, 0, iy + ih, [
    [0, mixHex(base, [255, 255, 255], 0.45)],
    [0.5, base],
    [1, mixHex(base, hexRgb(accent), 0.3)],
  ]);
  ctx.fill();
  // 판 아래쪽 은은한 그늘
  rrPath(ctx, ix, iy, iw, ih, 22);
  ctx.fillStyle = linGrad(ctx, 0, iy + ih * 0.55, 0, iy + ih, [
    [0, 'rgba(120,82,52,0)'],
    [1, 'rgba(120,82,52,0.12)'],
  ]);
  ctx.fill();
  // 둥근 테두리
  rrPath(ctx, ix + 1.5, iy + 1.5, iw - 3, ih - 3, 20.5);
  ctx.strokeStyle = mixHex(accent, [92, 62, 42], 0.18);
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 은은한 하이라이트 — 윗면 말랑한 광택
  rrPath(ctx, ix + iw * 0.12, iy + ih * 0.1, iw * 0.5, ih * 0.2, 9);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ix + iw * 0.78, iy + ih * 0.19, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();

  // 글자 — 도장처럼 살짝 눌러 새긴 듯 부드러운 밝은 테두리 + 진한 잉크
  const ink = mixHex(accent, [72, 46, 28], 0.58);
  const g = glyph[p.jobId] ?? '★';
  const gs = hasTitle ? 38 : g === '♪' ? 52 : 44;
  ctx.font = `800 ${gs}px "Noto Sans KR", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.shadowColor = 'rgba(255,255,255,0.78)';
  ctx.shadowBlur = 2.5;
  ctx.shadowOffsetY = 1.5;
  ctx.fillStyle = ink;
  ctx.fillText(g, 0, g === '♪' ? 0 : -0.5);
  ctx.restore();

  // 작품 이름 — 작은 크림 이름표
  if (hasTitle) {
    const label = title.length > 8 ? `${title.slice(0, 8)}…` : title;
    ctx.font = '700 13px "Noto Sans KR", sans-serif';
    const tw = Math.min(126, ctx.measureText(label).width + 20);
    const lx = -tw / 2;
    const ly = h / 2 + 3;
    rrPath(ctx, lx, ly, tw, 22, 11);
    ctx.fillStyle = '#FFF8EB';
    ctx.fill();
    ctx.strokeStyle = mixHex(accent, [120, 86, 54], 0.35);
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#5A463C';
    ctx.fillText(label, 0, ly + 11.5);
  }
  ctx.restore();
  return surf.canvas;
}

function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(hex: string, target: [number, number, number], t: number): string {
  const [r, g, b] = hexRgb(hex);
  return `rgb(${Math.round(r + (target[0] - r) * t)}, ${Math.round(g + (target[1] - g) * t)}, ${Math.round(b + (target[2] - b) * t)})`;
}

/**
 * 대체 토큰 스티커의 배치 — 실작품(168·scale)보다 작게, 크루 발밑(cy + 26·scale)에 살짝만 걸치도록 낮춘다.
 * 캔버스 없이 계산만 하는 순수 함수라 단위 테스트에서도 확인한다.
 */
export const TABLEAU_TOKEN_SCALE = 0.62;
export const TABLEAU_CREW_FEET_OFFSET = 26;
export const TABLEAU_TOKEN_FEET_OVERLAP = 8;

export interface TableauTokenBox {
  cx: number;
  cy: number;
  feetY: number;
  size: number;
  top: number;
  bottom: number;
  x: number;
}

export function tableauTokenBox(item: { x: number; y: number; scale: number }): TableauTokenBox {
  const cx = item.x * SCENE_W;
  const cy = item.y * SCENE_H;
  const feetY = cy + TABLEAU_CREW_FEET_OFFSET * item.scale;
  const size = 168 * TABLEAU_TOKEN_SCALE * item.scale;
  const top = feetY - TABLEAU_TOKEN_FEET_OVERLAP * item.scale;
  return { cx, cy, feetY, size, top, bottom: top + size, x: cx - size / 2 };
}

function drawBackdrop(ctx: CanvasRenderingContext2D, tpl: Pick<TableauTemplate, 'bg' | 'hostKind'>): void {
  const g = ctx.createLinearGradient(0, 0, 0, SCENE_H);
  g.addColorStop(0, tpl.bg.top);
  g.addColorStop(1, tpl.bg.bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SCENE_W, SCENE_H);
  // 은은한 중앙 빛
  const glow = ctx.createRadialGradient(SCENE_W * 0.5, SCENE_H * 0.42, 30, SCENE_W * 0.5, SCENE_H * 0.42, SCENE_W * 0.62);
  glow.addColorStop(0, tpl.bg.glow + 'AA');
  glow.addColorStop(1, tpl.bg.glow + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SCENE_W, SCENE_H);
  // 바닥 — 광장 돌판 느낌의 부드러운 타원
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.ellipse(SCENE_W * 0.5, SCENE_H * 0.82, SCENE_W * 0.44, SCENE_H * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  // 별밤이면 작은 별 점들
  if (tpl.hostKind === 'concert' || tpl.hostKind === 'festival') {
    const seed = tpl.hostKind === 'concert' ? 7 : 13;
    for (let i = 0; i < 46; i++) {
      const x = ((i * 131 + seed * 17) % SCENE_W) + 0.5;
      const y = ((i * 73 + seed * 29) % Math.floor(SCENE_H * 0.52)) + 0.5;
      const r = (i % 5 === 0 ? 2.2 : 1.2) + (i % 3) * 0.3;
      drawStar(ctx, x, y, r * 2, '#FFF6D8', i % 4 === 0 ? 0.85 : 0.5);
    }
  } else {
    // 낮 장면 — 구름 몇 조각
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    const clouds: Array<[number, number, number]> = [
      [160, 78, 1],
      [720, 62, 0.85],
      [840, 120, 0.6],
    ];
    for (const [cx, cy, cs] of clouds) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, 56 * cs, 22 * cs, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 34 * cs, cy + 6 * cs, 40 * cs, 18 * cs, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 36 * cs, cy + 8 * cs, 34 * cs, 15 * cs, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function sortedProps(props: TableauBaseProp[]): TableauBaseProp[] {
  // 뒤에 그릴 것(배경성: starlight·arch·stage·mat) → 앞에 그릴 것(소품) 순
  const rank: Partial<Record<TableauPropKind, number>> = {
    starlight: 0,
    pennant: 1,
    banner: 1,
    arch: 2,
    stage: 3,
    mat: 3,
    balloon: 4,
    easel: 4,
    cakeTable: 5,
    lantern: 5,
    basket: 6,
    flowerPot: 6,
    giftBox: 6,
    candle: 7,
    note: 8,
  };
  return [...props].sort((a, b) => (rank[a.kind] ?? 5) - (rank[b.kind] ?? 5) || a.y - b.y);
}

/**
 * 한 컷 장면을 960×540(논리) 캔버스에 그린다.
 * 참여자가 0명이면 baseProps 만으로 장면을 완성한다(호출자는 보통 참여자 ≥1을 보장한다).
 */
export function renderTableauSceneCanvas(composed: ComposedTableau, opts: TableauRenderOpts = {}): HTMLCanvasElement {
  const surf = makeSurface(SCENE_W, SCENE_H, 2);
  const { ctx } = surf;
  const tpl = { bg: composed.bg, hostKind: composed.hostKind };
  drawBackdrop(ctx, tpl);

  // 1) 참여 0명이어도 장면을 완성하는 고정 소품 — 뒤쪽 것부터
  for (const prop of sortedProps(composed.baseProps)) {
    drawTableauProp(ctx, prop.kind, prop.x * SCENE_W, prop.y * SCENE_H, prop.scale, composed.hostKind);
  }

  // 2) 주최 안내 친구(토토·미나) — 있으면 살짝 뒤쪽에
  if (opts.hostCanvas) {
    const h = 132;
    const w = (opts.hostCanvas.width / opts.hostCanvas.height) * h;
    const hx = SCENE_W * 0.5;
    const hy = SCENE_H * 0.36;
    ctx.save();
    ctx.globalAlpha = 0.96;
    ctx.drawImage(opts.hostCanvas, hx - w / 2, hy - h + h * 0.5, w, h);
    ctx.restore();
  }

  // 3) 참여한 가게만 — 크루 → 작품 순으로 그려 작품이 앞에 오게 한다
  for (const item of composed.items) {
    const p = item.participant;
    const cx = item.x * SCENE_W;
    const cy = item.y * SCENE_H;
    if (opts.showCrews !== false && opts.crewCanvasOf) {
      const crew = opts.crewCanvasOf(p);
      if (crew) {
        const ch = 150 * Math.min(1.15, item.scale);
        const cw = (crew.width / crew.height) * ch;
        ctx.drawImage(crew, cx + 46 * item.scale - cw / 2, cy + 26 * item.scale - ch, cw, ch);
      }
    }
    // 작품 발밑 그림자 — 실작품은 크게, 대체 토큰 스티커는 자기 접지 그림자를 품고 작게 놓는다
    const raw = opts.workCanvasOf ? opts.workCanvasOf(p) : null;
    if (raw) {
      ctx.fillStyle = 'rgba(58,53,40,0.2)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 34 * item.scale, 56 * item.scale, 15 * item.scale, 0, 0, Math.PI * 2);
      ctx.fill();
      const size = 168 * item.scale;
      // 워크 캔버스는 정사각(또는 임의 비율) — 비율을 지켜 중앙 정렬
      const ratio = raw.width / raw.height || 1;
      const dw = ratio >= 1 ? size : size * ratio;
      const dh = ratio >= 1 ? size / ratio : size;
      ctx.drawImage(raw, cx - dw / 2, cy - dh / 2 + 8 * item.scale, dw, dh);
    } else {
      // 대체 토큰 스티커 — 크루 발밑·앞쪽 테이블 위에 작게 놓아 얼굴·몸통을 가리지 않는다
      const box = tableauTokenBox(item);
      ctx.drawImage(makeTableauTokenCard(p), box.x, box.top, box.size, box.size);
    }
  }

  return surf.canvas;
}

export const TABLEAU_SCENE_W = SCENE_W;
export const TABLEAU_SCENE_H = SCENE_H;
