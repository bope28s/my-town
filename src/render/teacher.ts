import type { TeacherCoverDef } from '../data/teacher';
import type { TeacherWorkPayload } from '../domain/types';
import {
  TEACHER_BUBBLE_BY_ID,
  TEACHER_COVER_BY_ID,
  TEACHER_EVENT_BY_ID,
  TEACHER_HERO_BY_ID,
  TEACHER_PLACE_BY_ID,
  TEACHER_RIBBON_BY_ID,
  TEACHER_STICKER_BY_ID,
  TEACHER_STICKER_SLOTS,
  sanitizeTeacherPayload,
  suggestTeacherTitle,
  suggestTeacherTitles,
} from '../data/teacher';
import { getImage } from '../assets';
import { rrPath, starPath, mulberry32 } from './canvas';

/**
 * 신규 직업 ② 교사(무지개 학교) 작품 렌더링.
 *  - 앨범·결과·진열장·광장 전시·미니게임 미리보기가 모두 이 렌더러를 쓴다.
 *  - 3컷 장면(장소 배경 + 주인공 인형 + 소품 스티커 + 말풍선)과
 *    그림책 표지(린넨 양장 · 파스텔 노트 · 금박 동화책 × 제목 카드 × 책등 리본 × 표지 스티커)를 그린다.
 *  - 투명 버전은 마을 광장·진열대에 놓이는 작은 '그림책' 토큰이다.
 */

export const TEACHER_FONT = '"Jua", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';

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

/** 글자 단위 줄바꿈 — maxW 안에 들어가는 줄 목록 (최대 maxLines 줄, 넘치면 말줄임) */
export function wrapTeacherText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 3): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const chars = Array.from(clean);
  const lines: string[] = [];
  let cur = '';
  for (const ch of chars) {
    const next = cur + ch;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur.trimEnd());
      cur = ch === ' ' ? '' : ch;
      if (lines.length === maxLines) break;
    } else {
      cur = next;
    }
  }
  if (lines.length < maxLines && cur.trim()) lines.push(cur.trimEnd());
  else if (lines.length === maxLines && cur.trim()) {
    // 마지막 줄이 남았다 — 말줄임
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  return lines.slice(0, maxLines);
}

/**
 * 말풍선·표지 제목용 줄 나눔 — 낱말(공백) 경계를 먼저 지키고, 낱말 하나가 줄보다 길 때만 글자 단위로 나눈다.
 * (wrapTeacherText 는 글자 단위라 '어? 이게 뭐지?' 가 '…뭐지' / '?' 처럼 끊길 수 있다)
 */
export function wrapTeacherWords(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 2): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (ctx.measureText(clean).width <= maxW) return [clean];
  const words = clean.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxW) {
      cur = next;
      continue;
    }
    if (cur) lines.push(cur);
    if (ctx.measureText(w).width <= maxW) {
      cur = w;
      continue;
    }
    cur = '';
    for (const ch of Array.from(w)) {
      const n2 = cur + ch;
      if (cur && ctx.measureText(n2).width > maxW) {
        lines.push(cur);
        cur = ch;
      } else {
        cur = n2;
      }
    }
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  return wrapTeacherText(ctx, text, maxW, maxLines);
}

/** 장소 배경 — 정사각 장면 상자에 꽉 차게 (둥근 모서리 클립은 호출부에서) */
export function drawTeacherPlace(ctx: CanvasRenderingContext2D, placeId: string, x: number, y: number, S: number): void {
  const def = TEACHER_PLACE_BY_ID[placeId];
  const img = getImage(def?.asset ?? 'teacher/place-cabin.png');
  const { w, h } = imgDims(img);
  ctx.save();
  if (w > 1 && h > 1) {
    ctx.drawImage(img, x, y, S, S);
  } else {
    // 아직 이미지가 준비되지 않았을 때의 부드러운 대체 바탕
    const g = ctx.createLinearGradient(x, y, x, y + S);
    g.addColorStop(0, hexA(def?.color ?? '#A9D3EE', 0.85));
    g.addColorStop(1, '#FFF6E4');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, S, S);
  }
  // 위쪽 은은한 햇살
  const sun = ctx.createRadialGradient(x + S * 0.78, y + S * 0.12, 0, x + S * 0.78, y + S * 0.12, S * 0.7);
  sun.addColorStop(0, 'rgba(255, 246, 214, 0.35)');
  sun.addColorStop(1, 'rgba(255, 246, 214, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(x, y, S, S);
  ctx.restore();
}

/** 주인공 인형 — 아래 정렬(발밑 bottomY)로 그리고 발밑에 부드러운 접지 그림자 */
export function drawTeacherHero(ctx: CanvasRenderingContext2D, heroId: string, cx: number, bottomY: number, size: number): void {
  const def = TEACHER_HERO_BY_ID[heroId];
  const img = getImage(def?.asset ?? 'teacher/hero-dragon.png');
  const { w, h } = imgDims(img);
  ctx.save();
  // 접지 그림자
  const sh = ctx.createRadialGradient(cx, bottomY - size * 0.035, 0, cx, bottomY - size * 0.035, size * 0.3);
  sh.addColorStop(0, 'rgba(62, 44, 28, 0.32)');
  sh.addColorStop(0.55, 'rgba(62, 44, 28, 0.16)');
  sh.addColorStop(1, 'rgba(62, 44, 28, 0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(cx, bottomY - size * 0.035, size * 0.3, size * 0.075, 0, 0, Math.PI * 2);
  ctx.fill();
  if (w > 1 && h > 1) {
    // 정사각 에셋(아래 여백 4%) — 발밑이 bottomY 에 오도록 그린다
    ctx.drawImage(img, cx - size / 2, bottomY - size * 0.96, size, size);
  } else {
    ctx.beginPath();
    ctx.arc(cx, bottomY - size * 0.3, size * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = def?.color ?? '#F2B84B';
    ctx.fill();
  }
  ctx.restore();
}

/** 소품 스티커 — 살짝 떠 보이는 그림자와 함께 */
export function drawTeacherSticker(ctx: CanvasRenderingContext2D, id: string, cx: number, cy: number, size: number): void {
  const def = TEACHER_STICKER_BY_ID[id];
  if (!def) return;
  const img = getImage(def.asset);
  const { w, h } = imgDims(img);
  if (w <= 1 || h <= 1) return;
  ctx.save();
  ctx.shadowColor = 'rgba(58, 42, 30, 0.3)';
  ctx.shadowBlur = Math.max(1.5, size * 0.09);
  ctx.shadowOffsetY = Math.max(1, size * 0.05);
  ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size);
  ctx.restore();
}

/** 말풍선 — 문구를 1~2줄로 감싸고 아래 꼬리로 주인공을 가리킨다 */
export function drawTeacherBubble(
  ctx: CanvasRenderingContext2D,
  text: string,
  box: { x: number; y: number; s: number },
  side: 'left' | 'right',
): void {
  const S = box.s;
  const padX = S * 0.048;
  const padY = S * 0.034;
  const fontPx = Math.max(11, S * 0.061);
  ctx.save();
  ctx.font = `700 ${fontPx}px ${TEACHER_FONT}`;
  const maxTextW = S * 0.5;
  const lines = wrapTeacherWords(ctx, text, maxTextW, 2);
  const widest = Math.max(fontPx * 1.2, ...lines.map((l) => ctx.measureText(l).width));
  const lineH = fontPx * 1.22;
  const bw = Math.min(S * 0.64, widest + padX * 2);
  const bh = lines.length * lineH + padY * 2;
  const bx = side === 'left' ? box.x + S * 0.05 : box.x + S - S * 0.05 - bw;
  const by = box.y + S * 0.05;

  // 그림자
  ctx.save();
  ctx.shadowColor = 'rgba(60, 44, 30, 0.24)';
  ctx.shadowBlur = S * 0.025;
  ctx.shadowOffsetY = S * 0.012;
  rrPath(ctx, bx, by, bw, bh, Math.min(bh / 2, S * 0.075));
  ctx.fillStyle = 'rgba(255, 253, 248, 0.97)';
  ctx.fill();
  ctx.restore();
  // 꼬리 (아래쪽, 주인공 쪽)
  const tailX = side === 'left' ? bx + bw * 0.7 : bx + bw * 0.3;
  ctx.beginPath();
  ctx.moveTo(tailX - S * 0.032, by + bh - 1);
  ctx.lineTo(tailX + S * 0.004, by + bh + S * 0.052);
  ctx.lineTo(tailX + S * 0.034, by + bh - 1);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 253, 248, 0.97)';
  ctx.fill();
  // 테두리
  rrPath(ctx, bx, by, bw, bh, Math.min(bh / 2, S * 0.075));
  ctx.strokeStyle = '#F2B7A0';
  ctx.lineWidth = Math.max(1.6, S * 0.011);
  ctx.stroke();
  // 글씨
  ctx.fillStyle = '#554B45';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => {
    ctx.fillText(l, bx + bw / 2, by + padY + lineH * (i + 0.5));
  });
  ctx.restore();
}

export interface TeacherCutDrawOpts {
  /** 컷 번호 라벨(1컷 · 시작 등)을 그릴지 */
  label?: boolean;
  /** 바깥 테두리 강조 색 (없으면 기본 흰 테두리) */
  frame?: string | null;
}

/** 3컷 장면 하나를 정사각 상자(x, y, S) 안에 그린다 */
export function drawTeacherCut(
  ctx: CanvasRenderingContext2D,
  raw: TeacherWorkPayload,
  cutIdx: 0 | 1 | 2,
  x: number,
  y: number,
  S: number,
  opts: TeacherCutDrawOpts = {},
): void {
  const payload = sanitizeTeacherPayload(raw);
  const radius = S * 0.085;
  ctx.save();
  rrPath(ctx, x, y, S, S, radius);
  ctx.clip();
  drawTeacherPlace(ctx, payload.place, x, y, S);
  // 주인공 — 장면 가운데 아래
  drawTeacherHero(ctx, payload.hero, x + S * 0.5, y + S * 0.95, S * 0.58);
  // 소품 스티커
  for (const st of payload.stickers) {
    if (st.cut !== cutIdx) continue;
    const slot = TEACHER_STICKER_SLOTS[st.slot] ?? TEACHER_STICKER_SLOTS[0];
    drawTeacherSticker(ctx, st.id, x + slot.x * S, y + slot.y * S, S * 0.2);
  }
  // 말풍선
  const bubbleId = payload.bubbles[cutIdx];
  if (bubbleId) {
    const bdef = TEACHER_BUBBLE_BY_ID[bubbleId];
    if (bdef) drawTeacherBubble(ctx, bdef.text, { x, y, s: S }, payload.bubbleSide[cutIdx]);
  }
  // 컷 라벨 알약
  if (opts.label !== false) {
    const label = cutIdx === 0 ? '1컷 · 시작' : cutIdx === 1 ? '2컷 · 사건' : '3컷 · 결말';
    const fs = Math.max(10, S * 0.052);
    ctx.font = `700 ${fs}px ${TEACHER_FONT}`;
    const tw = ctx.measureText(label).width;
    const px = x + S * 0.045;
    const py = y + S * 0.88;
    rrPath(ctx, px, py, tw + fs * 1.4, fs * 1.75, fs * 0.9);
    ctx.fillStyle = 'rgba(255, 251, 240, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(214, 170, 90, 0.75)';
    ctx.lineWidth = Math.max(1.2, S * 0.008);
    ctx.stroke();
    ctx.fillStyle = '#6B5233';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + fs * 0.7, py + fs * 0.95);
  }
  ctx.restore();

  // 바깥 테두리
  ctx.save();
  rrPath(ctx, x, y, S, S, radius);
  ctx.strokeStyle = opts.frame ?? 'rgba(255, 253, 248, 0.92)';
  ctx.lineWidth = opts.frame ? Math.max(3, S * 0.018) : Math.max(2, S * 0.013);
  ctx.stroke();
  ctx.restore();
}

// ── 그림책 표지 ────────────────────────────────────────────
function drawCoverPattern(ctx: CanvasRenderingContext2D, cover: TeacherCoverDef, x: number, y: number, w: number, h: number): void {
  ctx.save();
  rrPath(ctx, x, y, w, h, w * 0.04);
  ctx.clip();
  // 바탕 — 위는 밝고 아래로 갈수록 짙게
  const g = ctx.createLinearGradient(x, y, x + w * 0.3, y + h);
  g.addColorStop(0, cover.light);
  g.addColorStop(0.45, cover.base);
  g.addColorStop(1, cover.dark);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  if (cover.id === 'linen') {
    // 아마 린넨 결
    ctx.strokeStyle = 'rgba(255, 250, 236, 0.22)';
    ctx.lineWidth = Math.max(0.8, w * 0.004);
    for (let i = 1; i < 26; i++) {
      const yy = y + (h * i) / 26;
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.lineTo(x + w, yy);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(120, 92, 58, 0.12)';
    for (let i = 1; i < 14; i++) {
      const xx = x + (w * i) / 14;
      ctx.beginPath();
      ctx.moveTo(xx, y);
      ctx.lineTo(xx, y + h);
      ctx.stroke();
    }
    // 박음질 선
    ctx.setLineDash([w * 0.035, w * 0.03]);
    ctx.strokeStyle = cover.trim;
    ctx.lineWidth = Math.max(1.4, w * 0.011);
    rrPath(ctx, x + w * 0.06, y + h * 0.025, w * 0.88, h * 0.95, w * 0.035);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (cover.id === 'pastel') {
    // 파스텔 물방울 점
    const rnd = mulberry32(11);
    for (let i = 0; i < 70; i++) {
      const px = x + rnd() * w;
      const py = y + rnd() * h;
      ctx.beginPath();
      ctx.arc(px, py, w * (0.008 + rnd() * 0.009), 0, Math.PI * 2);
      ctx.fillStyle = hexA(rnd() > 0.5 ? '#FFFFFF' : cover.dark, 0.55);
      ctx.fill();
    }
    rrPath(ctx, x + w * 0.055, y + h * 0.022, w * 0.89, h * 0.955, w * 0.035);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = Math.max(2, w * 0.016);
    ctx.stroke();
    rrPath(ctx, x + w * 0.088, y + h * 0.042, w * 0.824, h * 0.915, w * 0.03);
    ctx.strokeStyle = hexA(cover.trim, 0.55);
    ctx.lineWidth = Math.max(1, w * 0.007);
    ctx.stroke();
  } else {
    // 금박 동화책 — 은은한 광채 + 금박 이중 테두리 + 별가루
    const glow = ctx.createRadialGradient(x + w * 0.72, y + h * 0.16, 0, x + w * 0.72, y + h * 0.16, w * 0.9);
    glow.addColorStop(0, 'rgba(231, 196, 106, 0.28)');
    glow.addColorStop(1, 'rgba(231, 196, 106, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);
    const rnd = mulberry32(23);
    for (let i = 0; i < 26; i++) {
      const px = x + w * (0.06 + rnd() * 0.88);
      const py = y + h * (0.03 + rnd() * 0.94);
      starPath(ctx, px, py, 4, w * (0.012 + rnd() * 0.012), w * 0.004, -Math.PI / 2);
      ctx.fillStyle = 'rgba(231, 196, 106, 0.75)';
      ctx.fill();
    }
    ctx.strokeStyle = cover.trim;
    ctx.lineWidth = Math.max(1.8, w * 0.016);
    rrPath(ctx, x + w * 0.055, y + h * 0.022, w * 0.89, h * 0.955, w * 0.03);
    ctx.stroke();
    ctx.lineWidth = Math.max(0.9, w * 0.006);
    rrPath(ctx, x + w * 0.095, y + h * 0.045, w * 0.81, h * 0.91, w * 0.022);
    ctx.stroke();
    // 네 모서리 금박 별
    for (const [ux, uy] of [[0.135, 0.085], [0.865, 0.085], [0.135, 0.925], [0.865, 0.925]] as Array<[number, number]>) {
      starPath(ctx, x + w * ux, y + h * uy, 4, w * 0.032, w * 0.011, -Math.PI / 4);
      ctx.fillStyle = cover.trim;
      ctx.fill();
    }
  }
  // 표지 광택 (왼쪽 위 → 오른쪽 아래 은은한 대각선)
  const gloss = ctx.createLinearGradient(x, y, x + w, y + h * 0.6);
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  gloss.addColorStop(0.35, 'rgba(255, 255, 255, 0.02)');
  gloss.addColorStop(0.6, 'rgba(255, 255, 255, 0.1)');
  gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/**
 * 그림책 표지 하나(앞표지 + 페이지 + 책등 리본 + 제목 판 + 작은 표지 그림 + 표지 스티커)를
 * 사각형 (x, y, W, H) 안에 그린다.
 */
export function drawTeacherCover(
  ctx: CanvasRenderingContext2D,
  raw: TeacherWorkPayload,
  x: number,
  y: number,
  W: number,
  H: number,
  opts: { shadow?: boolean } = {},
): void {
  const payload = sanitizeTeacherPayload(raw);
  const cover = TEACHER_COVER_BY_ID[payload.cover] ?? TEACHER_COVER_BY_ID.linen;
  const ribbon = TEACHER_RIBBON_BY_ID[payload.ribbon] ?? TEACHER_RIBBON_BY_ID.red;
  const cw = W * 0.92; // 앞표지 폭
  const ch = H * 0.955; // 앞표지 높이
  const spineW = cw * 0.1;

  ctx.save();
  // 그림자
  if (opts.shadow !== false) {
    const sh = ctx.createRadialGradient(x + cw * 0.55, y + H * 0.985, 0, x + cw * 0.55, y + H * 0.985, W * 0.7);
    sh.addColorStop(0, 'rgba(70, 50, 30, 0.34)');
    sh.addColorStop(0.6, 'rgba(70, 50, 30, 0.14)');
    sh.addColorStop(1, 'rgba(70, 50, 30, 0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(x + cw * 0.55, y + H * 0.965, W * 0.62, H * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 페이지 블록 (오른쪽·아래로 살짝 삐져나온 종이 두께)
  const pgX = x + W * 0.05;
  const pgY = y + H * 0.035;
  const pgW = cw;
  const pgH = ch;
  rrPath(ctx, pgX, pgY, pgW, pgH, W * 0.035);
  ctx.fillStyle = '#FBF4E2';
  ctx.fill();
  ctx.strokeStyle = 'rgba(150, 125, 90, 0.4)';
  ctx.lineWidth = Math.max(0.8, W * 0.004);
  ctx.stroke();
  // 페이지 결
  ctx.save();
  rrPath(ctx, pgX, pgY, pgW, pgH, W * 0.035);
  ctx.clip();
  for (let i = 0; i < 4; i++) {
    const off = pgW - W * (0.012 + i * 0.011);
    ctx.beginPath();
    ctx.moveTo(pgX + off, pgY + 2);
    ctx.lineTo(pgX + off, pgY + pgH - 2);
    ctx.strokeStyle = 'rgba(170, 146, 108, 0.38)';
    ctx.lineWidth = Math.max(0.7, W * 0.003);
    ctx.stroke();
  }
  for (let i = 0; i < 3; i++) {
    const off = pgH - H * (0.012 + i * 0.011);
    ctx.beginPath();
    ctx.moveTo(pgX + 2, pgY + off);
    ctx.lineTo(pgX + pgW - 2, pgY + off);
    ctx.strokeStyle = 'rgba(170, 146, 108, 0.32)';
    ctx.lineWidth = Math.max(0.7, W * 0.003);
    ctx.stroke();
  }
  ctx.restore();

  // 앞표지
  drawCoverPattern(ctx, cover, x, y, cw, ch);

  // 책등 — 왼쪽 띠 (조금 짙은 세로 그라데이션 + 둥근 홈)
  ctx.save();
  rrPath(ctx, x, y, cw, ch, W * 0.035);
  ctx.clip();
  const sp = ctx.createLinearGradient(x, 0, x + spineW, 0);
  sp.addColorStop(0, hexA(cover.dark, 0.95));
  sp.addColorStop(0.45, hexA(cover.dark, 0.55));
  sp.addColorStop(0.62, hexA(cover.light, 0.35));
  sp.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sp;
  ctx.fillRect(x, y, spineW, ch);
  ctx.beginPath();
  ctx.moveTo(x + spineW, y + ch * 0.02);
  ctx.lineTo(x + spineW, y + ch * 0.98);
  ctx.strokeStyle = hexA(cover.trim, 0.35);
  ctx.lineWidth = Math.max(1, W * 0.006);
  ctx.stroke();
  // 스프링 노트 고리
  if (cover.id === 'pastel') {
    const rings = 9;
    for (let i = 0; i < rings; i++) {
      const ry = y + ch * (0.09 + (i / (rings - 1)) * 0.82);
      ctx.save();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.6, W * 0.013);
      ctx.beginPath();
      ctx.ellipse(x + spineW * 0.62, ry, spineW * 0.42, ch * 0.017, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = hexA(cover.trim, 0.75);
      ctx.lineWidth = Math.max(0.8, W * 0.005);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();

  // 책등 리본 — 표지 왼쪽에 세로로 두르고 아래로 살짝 삐져나온 책갈피 꼬리
  ctx.save();
  const rbW = cw * 0.075;
  const rbX = x + cw * 0.055;
  rrPath(ctx, rbX, y, rbW, ch, rbW * 0.25);
  const rg = ctx.createLinearGradient(rbX, 0, rbX + rbW, 0);
  rg.addColorStop(0, ribbon.light);
  rg.addColorStop(0.5, ribbon.hex);
  rg.addColorStop(1, ribbon.dark);
  ctx.fillStyle = rg;
  ctx.fill();
  ctx.strokeStyle = hexA(ribbon.dark, 0.7);
  ctx.lineWidth = Math.max(0.8, W * 0.004);
  ctx.stroke();
  // 아래로 삐져나온 책갈피 꼬리 (V 홈)
  const tailY = y + ch - 2;
  const tailH = H * 0.055;
  ctx.beginPath();
  ctx.moveTo(rbX, tailY);
  ctx.lineTo(rbX + rbW, tailY);
  ctx.lineTo(rbX + rbW, tailY + tailH);
  ctx.lineTo(rbX + rbW / 2, tailY + tailH * 0.68);
  ctx.lineTo(rbX, tailY + tailH);
  ctx.closePath();
  ctx.fillStyle = ribbon.hex;
  ctx.fill();
  ctx.strokeStyle = hexA(ribbon.dark, 0.7);
  ctx.lineWidth = Math.max(0.8, W * 0.004);
  ctx.stroke();
  ctx.restore();

  // 제목 판
  const plateX = x + cw * 0.16;
  const plateW = cw * 0.76;
  const plateY = y + ch * 0.075;
  const plateH = ch * 0.245;
  ctx.save();
  rrPath(ctx, plateX, plateY, plateW, plateH, W * 0.035);
  ctx.fillStyle = cover.plate;
  ctx.fill();
  ctx.strokeStyle = cover.plateEdge;
  ctx.lineWidth = Math.max(1.4, W * 0.01);
  ctx.stroke();
  // 제목 글씨 — 낱말 경계에서 고르게 두 줄로 나누거나 한 줄에 맞춘다. 폭·높이에 맞게 크기 자동 조절
  const title = suggestTeacherTitle(payload);
  const maxTxtW = plateW * 0.88;
  const splitTwo = (t: string): string[] | null => {
    const words = t.split(' ').filter(Boolean);
    if (words.length < 2) return null;
    let best: string[] | null = null;
    let bestScore = Infinity;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      const score = Math.max(a.length, b.length) + Math.abs(a.length - b.length) * 0.25;
      if (score < bestScore) {
        bestScore = score;
        best = [a, b];
      }
    }
    return best;
  };
  const two = splitTwo(title);
  let fs = Math.min(plateH * 0.42, cw * 0.15);
  let lines: string[] = [title];
  let fitted = false;
  for (let k = 0; k < 18; k++) {
    ctx.font = `700 ${fs}px ${TEACHER_FONT}`;
    const lh = fs * 1.18;
    const fitsH = (n: number) => n * lh <= plateH * 0.84;
    if (ctx.measureText(title).width <= maxTxtW && fitsH(1)) {
      lines = [title];
      fitted = true;
      break;
    }
    if (two && two.every((l) => ctx.measureText(l).width <= maxTxtW) && fitsH(2)) {
      lines = two;
      fitted = true;
      break;
    }
    fs *= 0.93;
  }
  if (!fitted) {
    ctx.font = `700 ${fs}px ${TEACHER_FONT}`;
    const wr = wrapTeacherText(ctx, title, maxTxtW, 2);
    lines = wr.length ? wr : [title];
  }
  ctx.font = `700 ${fs}px ${TEACHER_FONT}`;
  ctx.fillStyle = cover.titleInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lineH = fs * 1.18;
  const startY = plateY + plateH / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((l, i) => ctx.fillText(l, plateX + plateW / 2, startY + i * lineH));
  ctx.restore();

  // 표지 그림 창 (장소 + 주인공)
  const winX = x + cw * 0.19;
  const winY = y + ch * 0.365;
  const winW = cw * 0.72;
  const winH = ch * 0.455;
  ctx.save();
  rrPath(ctx, winX, winY, winW, winH, W * 0.035);
  ctx.clip();
  const placeImg = getImage(TEACHER_PLACE_BY_ID[payload.place]?.asset ?? 'teacher/place-cabin.png');
  const pd = imgDims(placeImg);
  if (pd.w > 1 && pd.h > 1) {
    // 정사각 장소 그림을 창에 꽉 차게(가운데 크롭)
    const k = Math.max(winW / pd.w, winH / pd.h);
    const dw = pd.w * k;
    const dh = pd.h * k;
    ctx.drawImage(placeImg, winX + (winW - dw) / 2, winY + (winH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = hexA(cover.base, 0.9);
    ctx.fillRect(winX, winY, winW, winH);
  }
  // 창 안 주인공
  drawTeacherHero(ctx, payload.hero, winX + winW * 0.5, winY + winH * 0.99, winH * 0.82);
  // 창 위 유리 광택
  const gloss2 = ctx.createLinearGradient(winX, winY, winX + winW * 0.8, winY + winH);
  gloss2.addColorStop(0, 'rgba(255,255,255,0.22)');
  gloss2.addColorStop(0.4, 'rgba(255,255,255,0)');
  ctx.fillStyle = gloss2;
  ctx.fillRect(winX, winY, winW, winH);
  ctx.restore();
  ctx.save();
  rrPath(ctx, winX, winY, winW, winH, W * 0.035);
  ctx.strokeStyle = cover.plate;
  ctx.lineWidth = Math.max(2, W * 0.02);
  ctx.stroke();
  ctx.strokeStyle = cover.plateEdge;
  ctx.lineWidth = Math.max(1, W * 0.007);
  ctx.stroke();
  ctx.restore();

  // 표지 장식 스티커
  if (payload.coverSticker !== 'none') {
    drawTeacherSticker(ctx, payload.coverSticker, x + cw * 0.84, y + ch * 0.875, cw * 0.26);
  }
  ctx.restore();
}

/** 앨범·결과·선물 미리보기용 정사각 작품 그림 — 완성한 그림책 표지 */
export function renderTeacherCanvas(payload: TeacherWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const p = sanitizeTeacherPayload(payload);
  // 따뜻한 종이 카드 바탕
  const r = size * 0.09;
  rrPath(ctx, 0, 0, size, size, r);
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#FFF8EA');
  bg.addColorStop(0.6, '#FBEED8');
  bg.addColorStop(1, '#F3E0C2');
  ctx.fillStyle = bg;
  ctx.fill();
  // 은은한 물방울 점
  const rnd = mulberry32(97);
  for (let i = 0; i < 22; i++) {
    ctx.beginPath();
    ctx.arc(rnd() * size, rnd() * size, size * (0.006 + rnd() * 0.01), 0, Math.PI * 2);
    ctx.fillStyle = hexA(i % 2 ? '#F2B84B' : '#E8B6B5', 0.22);
    ctx.fill();
  }
  // 책 한 권 — 세로로 길게
  const bookH = size * 0.84;
  const bookW = bookH / 1.3;
  const bx = (size - bookW * 1.04) / 2;
  const by = (size - bookH) / 2;
  drawTeacherCover(ctx, p, bx, by, bookW, bookH, { shadow: true });
  // 모서리 반짝이 두 개
  starPath(ctx, size * 0.88, size * 0.12, 4, size * 0.05, size * 0.016, -Math.PI / 2);
  ctx.fillStyle = '#F2C75C';
  ctx.fill();
  starPath(ctx, size * 0.1, size * 0.88, 4, size * 0.035, size * 0.011, -Math.PI / 2);
  ctx.fillStyle = '#E8B6B5';
  ctx.fill();
  return canvas;
}

/** 투명 버전 — 광장·진열대·선물 미리보기용 '그림책' 토큰 */
export function renderTeacherTransparentCanvas(raw: TeacherWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const payload = sanitizeTeacherPayload(raw);
  const S = size;
  // 뒤에 은은한 따뜻한 빛무리
  const g = ctx.createRadialGradient(S * 0.5, S * 0.52, 0, S * 0.5, S * 0.52, S * 0.5);
  g.addColorStop(0, 'rgba(255, 241, 210, 0.9)');
  g.addColorStop(0.6, 'rgba(255, 236, 196, 0.45)');
  g.addColorStop(1, 'rgba(255, 236, 196, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const bookH = S * 0.88;
  const bookW = bookH / 1.3;
  drawTeacherCover(ctx, payload, (S - bookW * 1.04) / 2, (S - bookH * 1.02) / 2 + S * 0.01, bookW, bookH, { shadow: true });
  return canvas;
}

export function renderTeacherDataUrl(payload: TeacherWorkPayload, size: number): string {
  return renderTeacherCanvas(payload, size).toDataURL('image/png');
}

/** 작품 한 줄 요약 (미리보기 캡션·테스트용) */
export function teacherArtLabel(payload: TeacherWorkPayload): string {
  const h = TEACHER_HERO_BY_ID[payload.hero];
  const e = TEACHER_EVENT_BY_ID[payload.event];
  const c = TEACHER_COVER_BY_ID[payload.cover];
  return `${h?.name ?? '주인공'} · ${e?.name ?? '사건'} · ${c?.name ?? '표지'}`;
}

/** 제목 카드 4안 (화면·테스트 공용) */
export function teacherTitleOptions(payload: Pick<TeacherWorkPayload, 'hero' | 'place' | 'event'>): string[] {
  return suggestTeacherTitles(payload);
}
