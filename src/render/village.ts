import type { JobDefinition } from '../data/jobs';
import { getImage, assetSize } from '../assets';
import { makeSurface, rrPath, withShadow, linGrad } from './canvas';

export const UI_FONT = '"Jua", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';
export const BODY_FONT = '"Gowun Dodum", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';

/** 직업별 차분한 강조색 (배지·표지판 테두리) */
export const JOB_ACCENT: Record<string, string> = {
  baker: '#D9A07F',
  florist: '#E8B6B5',
  vet: '#7598B2',
  fashion: '#C2B1DA',
  farmer: '#A8BCA1',
  artist: '#E3CB97',
  composer: '#B5A8D6',
  firefighter: '#D99A8A',
  teacher: '#D6B99B',
  hotelier: '#8FB0A8',
};

export function jobAccent(jobId: string): string {
  return JOB_ACCENT[jobId] ?? '#A8BCA1';
}

// ── 달콤 베이커리 건물 스프라이트 ──────────────────────────
const bakeryCache = new Map<string, HTMLCanvasElement>();
export const BAKERY_SPRITE = { W: 554, H: 620, GROUND_Y: 520 };

export function getBakerySprite(facade: { roofColor: string; signText: string; awningColor: string }): HTMLCanvasElement {
  const key = facade.signText;
  const hit = bakeryCache.get(key);
  if (hit) return hit;
  const { canvas, ctx } = makeSurface(BAKERY_SPRITE.W, BAKERY_SPRITE.H, 2);
  const img = getImage('img/bakery.png');
  if (assetSize('img/bakery.png').w > 1) ctx.drawImage(img, 0, 0, 554, 560);

  // 발밑 이름판 (부지 크기에 맞춘 표준화 비율에서도 읽기 좋게 큼직하게)
  const font = `26px ${UI_FONT}`;
  ctx.font = font;
  const tw = ctx.measureText(facade.signText).width;
  const pw = Math.max(150, tw + 48);
  const ph = 42;
  const px = (BAKERY_SPRITE.W - pw) / 2;
  const py = 570;
  withShadow(ctx, 10, 3, 'rgba(85,75,69,0.18)', () => {
    rrPath(ctx, px, py, pw, ph, ph / 2);
    ctx.fillStyle = 'rgba(250, 245, 234, 0.97)';
    ctx.fill();
  });
  rrPath(ctx, px, py, pw, ph, ph / 2);
  ctx.strokeStyle = '#D9A07F';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#554B45';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(facade.signText, BAKERY_SPRITE.W / 2, py + ph / 2 + 1);

  bakeryCache.set(key, canvas);
  return canvas;
}

// ── 빈 부지 표지판 스프라이트 (직업 이름표는 기본 숨김) ────
const plotCache = new Map<string, HTMLCanvasElement>();
export const PLOT_SPRITE = { W: 360, H: 332, GROUND_Y: 276 };

/** 빈 부지 그림만 (이름표 없음) */
export function getPlotSprite(_job?: JobDefinition): HTMLCanvasElement {
  const hit = plotCache.get('sign');
  if (hit) return hit;
  const { canvas, ctx } = makeSurface(PLOT_SPRITE.W, PLOT_SPRITE.H, 2);
  const img = getImage('img/plot.png');
  const size = assetSize('img/plot.png');
  const iw = 300;
  const ih = size.w > 1 ? siteRatio(size) * iw : 246;
  if (size.w > 1) ctx.drawImage(img, (PLOT_SPRITE.W - iw) / 2, 4, iw, ih);
  plotCache.set('sign', canvas);
  return canvas;
}

const plotLabelCache = new Map<string, HTMLCanvasElement>();
export const PLOT_LABEL = { W: 176, H: 40 };

/** 선택했을 때만 보여 주는 부지 직업 이름표 (160 논리 px 안팎으로 크게 읽히도록) */
export function getPlotLabelSprite(job: JobDefinition): HTMLCanvasElement {
  const hit = plotLabelCache.get(job.id);
  if (hit) return hit;
  const { canvas, ctx } = makeSurface(PLOT_LABEL.W, PLOT_LABEL.H, 2);
  const accent = jobAccent(job.id);
  ctx.font = `20px ${UI_FONT}`;
  const tw = ctx.measureText(job.name).width;
  const pw = Math.min(PLOT_LABEL.W - 4, tw + 30);
  const ph = 29;
  const px = (PLOT_LABEL.W - pw) / 2;
  const py = 4;
  withShadow(ctx, 6, 2, 'rgba(85,75,69,0.18)', () => {
    rrPath(ctx, px, py, pw, ph, ph / 2);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.98)';
    ctx.fill();
  });
  rrPath(ctx, px, py, pw, ph, ph / 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#554B45';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(job.name, PLOT_LABEL.W / 2, py + ph / 2 + 1);
  plotLabelCache.set(job.id, canvas);
  return canvas;
}

function siteRatio(size: { w: number; h: number }): number {
  return size.h / size.w;
}

// ── 말풍선 ──────────────────────────────────────────────────
export interface BubbleSprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}
const bubbleCache = new Map<string, BubbleSprite>();

export function getBubbleSprite(text: string, accent = '#A8BCA1'): BubbleSprite {
  const key = `${accent}|${text}`;
  const hit = bubbleCache.get(key);
  if (hit) return hit;
  const fontSize = 18;
  const lineH = 25;
  const padX = 16;
  const padY = 11;
  const maxTextW = 236;
  const measure = makeSurface(10, 10, 1).ctx;
  measure.font = `${fontSize}px ${BODY_FONT}`;
  const tokens = text.split(/(\s+)/);
  const lines: string[] = [];
  let cur = '';
  for (const t of tokens) {
    const next = cur + t;
    if (measure.measureText(next).width > maxTextW && cur.trim().length > 0) {
      lines.push(cur.trim());
      cur = t.trimStart();
    } else {
      cur = next;
    }
  }
  if (cur.trim().length > 0) lines.push(cur.trim());
  let textW = 0;
  for (const l of lines) textW = Math.max(textW, measure.measureText(l).width);
  const w = Math.ceil(Math.max(90, textW + padX * 2));
  const h = Math.ceil(lines.length * lineH + padY * 2 + 12);
  const { canvas: c, ctx } = makeSurface(w, h, 2);

  withShadow(ctx, 10, 4, 'rgba(85, 75, 69, 0.16)', () => {
    rrPath(ctx, 2, 2, w - 4, h - 14, 16);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.98)';
    ctx.fill();
  });
  rrPath(ctx, 2, 2, w - 4, h - 14, 16);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();

  // 꼬리
  ctx.beginPath();
  ctx.moveTo(w / 2 - 9, h - 13);
  ctx.quadraticCurveTo(w / 2 - 3, h - 6, w / 2, h - 1);
  ctx.quadraticCurveTo(w / 2 + 2, h - 8, w / 2 + 9, h - 13);
  ctx.closePath();
  ctx.fillStyle = '#FFFDF8';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 9, h - 13);
  ctx.quadraticCurveTo(w / 2 - 3, h - 6, w / 2, h - 1);
  ctx.quadraticCurveTo(w / 2 + 2, h - 8, w / 2 + 9, h - 13);
  ctx.stroke();
  ctx.fillStyle = '#FFFDF8';
  ctx.fillRect(w / 2 - 9, h - 15, 18, 4);

  ctx.font = `${fontSize}px ${BODY_FONT}`;
  ctx.fillStyle = '#554B45';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => {
    ctx.fillText(l, w / 2, 2 + padY + lineH * i + lineH / 2 - 1);
  });
  const sprite = { canvas: c, w, h };
  bubbleCache.set(key, sprite);
  return sprite;
}

export { linGrad, rrPath, withShadow };
