/**
 * v2.3 (Phase 2 · 축 3) — 10개 직업 ‘마을 흔적’ 캔버스 그림.
 *
 * 마을 씬(depthLayer)에 놓이는 작은 3D 클레이풍 소품을 캔버스로 그린다(테두리·접지 그림자·크림/갈색/딥그린 톤 유지).
 * 작품 그림은 `renderWorkTransparentCanvas(payload, size)` 결과(`workImg`)를 그대로 얹는다 — 호출부(VillageScene)가
 * 직업 에셋이 메모리에 없으면 작은 대체 액자를 넘긴다.
 * 반환한 캔버스는 logical 크기(px)로, VillageScene 이 `canvasSprite(canvas, 2)` 로 그려 bottom-center(0.5, 1)를 발밑에 맞춘다.
 */
import { makeSurface, rrPath } from './canvas';
import { drawNoteGlyph } from './composer';
import { STARGAZER_CONSTELLATION_BY_ID, STARGAZER_TONE_BY_ID } from '../data/stargazer';
import { HOTELIER_CARD_BY_ID, HOTELIER_SEAL_BY_ID } from '../data/hotelier';
import type { StargazerWorkPayload, Work } from '../domain/types';

const FONT = '"Jua", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';
const BODY_FONT = '"Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", sans-serif';

function hexA(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function groundShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, alpha = 0.22): void {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
  g.addColorStop(0, `rgba(58, 53, 40, ${alpha})`);
  g.addColorStop(0.65, `rgba(58, 53, 40, ${alpha * 0.55})`);
  g.addColorStop(1, 'rgba(58, 53, 40, 0)');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / Math.max(1, rx));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.42;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = Array.from(text.trim()).reduce<string[]>((acc, ch) => {
    if (acc.length === 0) acc.push(ch);
    else if (ctx.measureText(acc[acc.length - 1] + ch).width <= maxW) acc[acc.length - 1] += ch;
    else acc.push(ch);
    return acc;
  }, []);
  if (words.length <= maxLines) return words;
  const out = words.slice(0, maxLines);
  let last = out[maxLines - 1];
  while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
  out[maxLines - 1] = last + '…';
  return out;
}

function ellipseMat(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(250, 245, 234, 0.86)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(227, 196, 143, 0.95)';
  ctx.stroke();
  // 안쪽 잔잔한 줄무늬 (피크닉 매트)
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - 4, ry - 2.5, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(232, 182, 181, 0.55)';
  ctx.lineWidth = 2.4;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - rx + i * 16 - 8, cy - ry - 4);
    ctx.lineTo(cx - rx + i * 16 + 8, cy + ry + 4);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

// ──────────────────────────────────────────────────────────
// 제빵사 — 광장 피크닉 매트 + 최신 빵·케이크 + 작은 김
// ──────────────────────────────────────────────────────────
export function renderBakerPicnicTrace(workImg: HTMLCanvasElement, title = ''): HTMLCanvasElement {
  const W = 150;
  const H = 126;
  const { canvas, ctx } = makeSurface(W, H, 2);
  const footX = W / 2;
  const footY = H - 12;
  groundShadow(ctx, footX, footY - 2, 54, 17, 0.2);
  ellipseMat(ctx, footX, footY - 6, 48, 16);
  // 작은 접시
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(footX, footY - 10, 33, 10, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFDF8';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#E3C48F';
  ctx.stroke();
  ctx.restore();
  // 작품 그림 (72px, 발밑 기준)
  const s = 78;
  ctx.drawImage(workImg, footX - s / 2, footY - 14 - s, s, s);
  // 작은 김이 나는 원 — 따뜻한 김 2줄기
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 253, 248, 0.9)';
  ctx.lineWidth = 4.2;
  for (const dx of [-16, 14]) {
    ctx.beginPath();
    ctx.moveTo(footX + dx, footY - s - 4);
    ctx.bezierCurveTo(footX + dx - 9, footY - s - 16, footX + dx + 9, footY - s - 22, footX + dx - 2, footY - s - 34);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255, 214, 168, 0.55)';
  ctx.lineWidth = 2;
  for (const dx of [-16, 14]) {
    ctx.beginPath();
    ctx.moveTo(footX + dx, footY - s - 4);
    ctx.bezierCurveTo(footX + dx - 9, footY - s - 16, footX + dx + 9, footY - s - 22, footX + dx - 2, footY - s - 34);
    ctx.stroke();
  }
  ctx.restore();
  star(ctx, footX + 46, footY - 44, 7, '#F2C75C', 0.95);
  star(ctx, footX - 44, footY - 34, 5, '#E8B6B5', 0.9);
  void title;
  return canvas;
}

// ──────────────────────────────────────────────────────────
// 플로리스트 — 꽃 화단 곁 작은 꽃대 + 최신 꽃다발·화분
// ──────────────────────────────────────────────────────────
export function renderFloristTrace(workImg: HTMLCanvasElement, small = false): HTMLCanvasElement {
  const W = small ? 76 : 88;
  const H = small ? 88 : 100;
  const { canvas, ctx } = makeSurface(W, H, 2);
  const cx = W / 2;
  const footY = H - 8;
  groundShadow(ctx, cx, footY, small ? 22 : 26, 8, 0.22);
  // 나무 꽃대(둥근 받침 + 기둥)
  ctx.save();
  rrPath(ctx, cx - 4.5, footY - 26, 9, 24, 3);
  ctx.fillStyle = '#C99A63';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#9C7446';
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, footY - 4, small ? 16 : 19, 5.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#E7C48F';
  ctx.fill();
  ctx.strokeStyle = '#B78E58';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, footY - 26, small ? 12 : 14, 4.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#F1D6A6';
  ctx.fill();
  ctx.strokeStyle = '#B78E58';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  // 작품 (꽃다발·화분) — 꽃대 위에 놓인다
  const s = small ? 50 : 60;
  ctx.drawImage(workImg, cx - s / 2, footY - 24 - s, s, s);
  // 작은 꽃잎 반짝임
  ctx.save();
  const petals: Array<[number, number, number, string]> = [
    [cx - s * 0.46, footY - s * 0.86, 4.2, '#F4A7B9'],
    [cx + s * 0.48, footY - s * 0.62, 3.6, '#F6D26B'],
    [cx + s * 0.34, footY - s * 1.06, 3.2, '#FFFFFF'],
  ];
  for (const [px, py, pr, col] of petals) {
    ctx.beginPath();
    ctx.ellipse(px, py, pr, pr * 0.68, 0.5, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  ctx.restore();
  return canvas;
}

// ──────────────────────────────────────────────────────────
// 농부 — 장터 노점 위(또는 같은 자리 나무 상자)에 최신 수확 바구니
// ──────────────────────────────────────────────────────────
export function renderFarmerTrace(workImg: HTMLCanvasElement, onStall: boolean): HTMLCanvasElement {
  const W = 110;
  const H = onStall ? 84 : 96;
  const { canvas, ctx } = makeSurface(W, H, 2);
  const cx = W / 2;
  const footY = H - 8;
  if (!onStall) {
    // 노점이 아직 없을 때: 작은 나무 상자 위에 바구니를 올린다
    groundShadow(ctx, cx, footY, 36, 12, 0.22);
    ctx.save();
    rrPath(ctx, cx - 36, footY - 30, 72, 28, 6);
    ctx.fillStyle = '#D8AE78';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#A67D4F';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(166, 125, 79, 0.55)';
    ctx.lineWidth = 1.6;
    for (const yy of [footY - 22, footY - 14]) {
      ctx.beginPath();
      ctx.moveTo(cx - 32, yy);
      ctx.lineTo(cx + 32, yy);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // 노점 카운터 위 — 작은 그림자만 옅게
    groundShadow(ctx, cx, footY - 2, 32, 9, 0.16);
  }
  const base = onStall ? footY + 2 : footY - 30;
  const s = 72;
  ctx.drawImage(workImg, cx - s / 2, base - s + 4, s, s);
  // 작은 잎사귀 포인트
  ctx.save();
  ctx.fillStyle = '#8FBE7A';
  ctx.beginPath();
  ctx.ellipse(cx - s * 0.42, base - 12, 7, 3.4, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6FA463';
  ctx.beginPath();
  ctx.ellipse(cx + s * 0.44, base - 10, 6, 3, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return canvas;
}

// ──────────────────────────────────────────────────────────
// 예술가 — 화실 앞 이젤에 걸린 최신 그림/도자기
// ──────────────────────────────────────────────────────────
export function renderArtistEaselTrace(workImg: HTMLCanvasElement): HTMLCanvasElement {
  const W = 104;
  const H = 118;
  const { canvas, ctx } = makeSurface(W, H, 2);
  const cx = W / 2;
  const footY = H - 8;
  groundShadow(ctx, cx, footY, 34, 10, 0.24);
  // 이젤 다리 3개
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#B98858';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - 24, footY);
  ctx.lineTo(cx - 4, footY - 78);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 24, footY);
  ctx.lineTo(cx + 4, footY - 78);
  ctx.stroke();
  ctx.strokeStyle = '#9C7045';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, footY - 4);
  ctx.lineTo(cx, footY - 70);
  ctx.stroke();
  // 받침 선반
  rrPath(ctx, cx - 32, footY - 30, 64, 7, 3);
  ctx.fillStyle = '#D6A56E';
  ctx.fill();
  ctx.strokeStyle = '#9C7045';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
  // 액자 (나무 테두리 + 작품 그림)
  const fs = 74;
  const fx = cx - fs / 2;
  const fy = footY - 34 - fs;
  ctx.save();
  rrPath(ctx, fx - 5, fy - 5, fs + 10, fs + 10, 8);
  ctx.fillStyle = '#F6E7CB';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#B98858';
  ctx.stroke();
  rrPath(ctx, fx, fy, fs, fs, 5);
  ctx.fillStyle = '#FFF8EA';
  ctx.fill();
  ctx.save();
  rrPath(ctx, fx, fy, fs, fs, 5);
  ctx.clip();
  ctx.drawImage(workImg, fx, fy, fs, fs);
  ctx.restore();
  ctx.restore();
  // 반짝이
  star(ctx, cx + 38, fy + 4, 7, '#F2C75C', 0.95);
  star(ctx, cx - 40, fy + fs - 8, 5, '#E8B6B5', 0.9);
  return canvas;
}

// ──────────────────────────────────────────────────────────
// 작곡가 — 음악실 앞 음표 반짝임 (오르골이 울릴 때 함께 빛난다)
// ──────────────────────────────────────────────────────────
export function renderComposerTrace(): HTMLCanvasElement {
  const W = 96;
  const H = 92;
  const { canvas, ctx } = makeSurface(W, H, 2);
  const cx = W / 2;
  const cy = H / 2;
  // 은은한 노란 빛무리
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 44);
  g.addColorStop(0, 'rgba(255, 236, 170, 0.85)');
  g.addColorStop(0.55, 'rgba(255, 226, 140, 0.35)');
  g.addColorStop(1, 'rgba(255, 226, 140, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 44, 0, Math.PI * 2);
  ctx.fill();
  drawNoteGlyph(ctx, cx - 14, cy + 6, 9, '#E2A23A', { light: '#FFFDF8' });
  drawNoteGlyph(ctx, cx + 15, cy - 6, 10, '#7E6ECB', { light: '#FFFDF8' });
  star(ctx, cx - 26, cy - 22, 5.5, '#F2C75C', 0.95);
  star(ctx, cx + 28, cy + 20, 4.6, '#E8B6B5', 0.9);
  return canvas;
}

// ──────────────────────────────────────────────────────────
// 수의사 — 동물병원 앞 돌봄 선반(최신 영양제·케어 카드) + 초록 건강 리본
// ──────────────────────────────────────────────────────────
export function drawHealthRibbon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.save();
  // 작은 초록 리본 배지
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#6DBE7C';
  ctx.fill();
  ctx.lineWidth = Math.max(1.4, r * 0.22);
  ctx.strokeStyle = '#FFFDF8';
  ctx.stroke();
  // 리본 고리 두 개
  ctx.fillStyle = '#FFFDF8';
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.05);
  ctx.lineTo(cx - r * 0.55, cy - r * 0.32);
  ctx.lineTo(cx - r * 0.5, cy + r * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.05);
  ctx.lineTo(cx + r * 0.55, cy - r * 0.32);
  ctx.lineTo(cx + r * 0.5, cy + r * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderVetShelfTrace(workImg: HTMLCanvasElement): HTMLCanvasElement {
  const W = 96;
  const H = 92;
  const { canvas, ctx } = makeSurface(W, H, 2);
  const cx = W / 2;
  const footY = H - 8;
  groundShadow(ctx, cx, footY, 30, 9, 0.22);
  // 작은 나무 선반(약장)
  ctx.save();
  rrPath(ctx, cx - 30, footY - 40, 60, 38, 7);
  ctx.fillStyle = '#F3E3C6';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#C29A69';
  ctx.stroke();
  rrPath(ctx, cx - 24, footY - 34, 48, 12, 4);
  ctx.fillStyle = 'rgba(168, 188, 161, 0.35)';
  ctx.fill();
  // 선반 받침
  rrPath(ctx, cx - 32, footY - 5, 64, 6, 3);
  ctx.fillStyle = '#D6A56E';
  ctx.fill();
  ctx.strokeStyle = '#9C7045';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  // 작품(영양제·케어 카드) — 선반 위에 놓인다
  const s = 48;
  ctx.drawImage(workImg, cx - s / 2, footY - 42 - s + 6, s, s);
  // 초록 건강 리본 배지
  drawHealthRibbon(ctx, cx + 24, footY - 52, 10);
  return canvas;
}

// ──────────────────────────────────────────────────────────
// 교사 — 학교 앞 이야기 게시판 (최신 동화책 표지 + 제목 카드)
// ──────────────────────────────────────────────────────────
export function renderTeacherBoardTrace(workImg: HTMLCanvasElement, title: string): HTMLCanvasElement {
  const W = 140;
  const H = 156;
  const { canvas, ctx } = makeSurface(W, H, 2);
  const cx = W / 2;
  const footY = H - 8;
  groundShadow(ctx, cx, footY, 42, 11, 0.24);
  // 기둥 두 개
  ctx.save();
  ctx.fillStyle = '#B98858';
  rrPath(ctx, cx - 34, footY - 30, 10, 27, 3);
  ctx.fill();
  rrPath(ctx, cx + 24, footY - 30, 10, 27, 3);
  ctx.fill();
  ctx.strokeStyle = '#8E6840';
  ctx.lineWidth = 1.6;
  rrPath(ctx, cx - 34, footY - 30, 10, 27, 3);
  ctx.stroke();
  rrPath(ctx, cx + 24, footY - 30, 10, 27, 3);
  ctx.stroke();
  ctx.restore();
  // 게시판 몸통
  const bw = 108;
  const bh = 110;
  const bx = cx - bw / 2;
  const by = footY - 30 - bh;
  ctx.save();
  rrPath(ctx, bx, by, bw, bh, 12);
  ctx.fillStyle = '#F8ECD4';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#C99A63';
  ctx.stroke();
  rrPath(ctx, bx + 5, by + 5, bw - 10, bh - 10, 8);
  ctx.strokeStyle = 'rgba(227, 196, 143, 0.8)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // 윗 리본 머리글
  rrPath(ctx, cx - 42, by - 11, 84, 20, 10);
  ctx.fillStyle = '#2C624C';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#FFFDF8';
  ctx.stroke();
  ctx.font = `700 12px ${FONT}`;
  ctx.fillStyle = '#FFFDF8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('이야기 게시판', cx, by - 1);
  // 동화책 표지 (작품 그림)
  const s = 62;
  ctx.drawImage(workImg, cx - s / 2, by + 14, s, s);
  // 압정 두 개
  for (const dx of [-20, 20]) {
    ctx.beginPath();
    ctx.arc(cx + dx, by + 16, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = '#E07A8E';
    ctx.fill();
  }
  // 제목 카드
  ctx.font = `700 11px ${BODY_FONT}`;
  ctx.fillStyle = '#5B4326';
  const t = (title ?? '').trim() || '새 동화';
  const lines = wrapLines(ctx, t, bw - 18, 2);
  const ty = by + 82;
  lines.forEach((ln, i) => ctx.fillText(ln, cx, ty + i * 13 - (lines.length === 2 ? 5 : 0)));
  ctx.restore();
  return canvas;
}

// ──────────────────────────────────────────────────────────
// 호텔리어 — 호텔 문 앞 웰컴 입간판 (웰컴 카드 문구 + 실링 색)
// ──────────────────────────────────────────────────────────
export function renderHotelierSignTrace(work: Work): HTMLCanvasElement {
  const W = 116;
  const H = 112;
  const { canvas, ctx } = makeSurface(W, H, 2);
  const cx = W / 2;
  const footY = H - 8;
  groundShadow(ctx, cx, footY, 34, 10, 0.24);
  const payload = (work.payload ?? {}) as { card?: string; seal?: string };
  const card = HOTELIER_CARD_BY_ID[payload.card ?? 'welcome'] ?? HOTELIER_CARD_BY_ID.welcome;
  const seal = HOTELIER_SEAL_BY_ID[payload.seal ?? 'rose'] ?? HOTELIER_SEAL_BY_ID.rose;
  // A형 입간판 다리
  ctx.save();
  ctx.strokeStyle = '#A67D4F';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 22, footY - 4);
  ctx.lineTo(cx - 14, footY - 24);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 22, footY - 4);
  ctx.lineTo(cx + 14, footY - 24);
  ctx.stroke();
  ctx.restore();
  // 보드
  const bw = 86;
  const bh = 78;
  const bx = cx - bw / 2;
  const by = footY - 24 - bh;
  ctx.save();
  rrPath(ctx, bx, by, bw, bh, 12);
  ctx.fillStyle = '#FFF8EA';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = seal.hex;
  ctx.stroke();
  // 실링 리본 (윗동)
  rrPath(ctx, cx - 20, by - 9, 40, 20, 9);
  ctx.fillStyle = seal.hex;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#FFFDF8';
  ctx.stroke();
  ctx.font = `700 11px ${FONT}`;
  ctx.fillStyle = '#FFFDF8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WELCOME', cx, by + 1);
  // 카드 문구 (둘째 줄 sub)
  ctx.font = `700 12px ${FONT}`;
  ctx.fillStyle = '#5B4326';
  const lines = wrapLines(ctx, card.text, bw - 14, 2);
  lines.forEach((ln, i) => ctx.fillText(ln, cx, by + 32 + i * 15 - (lines.length === 2 ? 6 : 0)));
  ctx.font = `500 10px ${BODY_FONT}`;
  ctx.fillStyle = '#8A6A44';
  const sub = wrapLines(ctx, card.sub, bw - 16, 1);
  if (sub[0]) ctx.fillText(sub[0], cx, by + 60);
  // 작은 하트
  ctx.fillStyle = seal.light;
  ctx.beginPath();
  ctx.arc(cx - 5, by + 69, 3.4, 0, Math.PI * 2);
  ctx.arc(cx + 5, by + 69, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - 8.4, by + 70.4);
  ctx.lineTo(cx, by + 78);
  ctx.lineTo(cx + 8.4, by + 70.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  return canvas;
}

// ──────────────────────────────────────────────────────────
// 별지기 — 저녁 하늘 별자리 띠 (edges 선 + 별점 + 이름)
// ──────────────────────────────────────────────────────────
export const SKY_TRACE_W = 560;
export const SKY_TRACE_H = 240;

export function renderConstellationSkyTrace(payload: StargazerWorkPayload, edges: number[], opts?: { soft?: boolean }): HTMLCanvasElement {
  const W = SKY_TRACE_W;
  const H = SKY_TRACE_H;
  const soft = !!opts?.soft; // v2.4 — 저녁 하늘에 녹아들도록 테두리·유리판 없이 부드럽게(true 는 항상 저녁 연출)
  const { canvas, ctx } = makeSurface(W, H, 2);
  const def = STARGAZER_CONSTELLATION_BY_ID[payload.constellation] ?? STARGAZER_CONSTELLATION_BY_ID.rabbit;
  const tone = STARGAZER_TONE_BY_ID[payload.tone] ?? STARGAZER_TONE_BY_ID.indigo;
  const bx = 22;
  const by = 14;
  const bw = W - 44;
  const bh = H - 28;
  if (soft) {
    // v2.4 — 저녁 블렌딩: 낮 배경 위에 스티커처럼 띄지 않게, 둥근 유리판·테두리 없이
    // 아주 부드러운 타원형 밤하늘 그라디언트로 천천히 사라진다(가장자리 알파 0).
    ctx.save();
    const cx = W / 2;
    const cy = H / 2;
    ctx.translate(cx, cy);
    ctx.scale(1, (bh + 6) / (bw + 4));
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, bw * 0.56);
    halo.addColorStop(0, hexA(tone.deep, 0.62));
    halo.addColorStop(0.48, hexA(tone.deep, 0.4));
    halo.addColorStop(0.8, hexA(tone.light, 0.16));
    halo.addColorStop(1, hexA(tone.light, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, bw * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // 밤하늘 띠 — 둥근 밤하늘 배너(짙은 하늘빛 유리판) + 위아래로 은은히 사라지는 테두리
    ctx.save();
    rrPath(ctx, bx, by, bw, bh, 46);
    const band = ctx.createLinearGradient(0, by, 0, by + bh);
    band.addColorStop(0, hexA(tone.deep, 0.88));
    band.addColorStop(0.55, hexA(tone.deep, 0.78));
    band.addColorStop(1, hexA(tone.light, 0.72));
    ctx.fillStyle = band;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 233, 168, 0.72)';
    ctx.stroke();
    ctx.restore();
  }
  // 띠 안쪽 — 작은 밤하늘 배경 별 (결정적 위치)
  ctx.save();
  rrPath(ctx, bx + 3, by + 3, bw - 6, bh - 6, 42);
  ctx.clip();
  let seed = 17;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 34; i++) {
    const px = bx + 18 + rnd() * (bw - 36);
    const py = by + 16 + rnd() * (bh - 32);
    const pr = 1.1 + rnd() * 1.6;
    // soft 에서는 가장자리로 갈수록 별이 옅어진다
    const ex = Math.abs(px - W / 2) / (bw / 2);
    const ey = Math.abs(py - H / 2) / (bh / 2);
    const fringe = soft ? Math.max(0, 1 - Math.max(ex, ey) ** 2) : 1;
    ctx.globalAlpha = (0.35 + rnd() * 0.4) * (0.35 + 0.65 * fringe);
    ctx.fillStyle = i % 4 === 0 ? tone.glow : '#FFFDF8';
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 별자리 — 배너 왼쪽 절반에 크게
  const boxSide = 184;
  const boxX = bx + (bw * 0.42 - boxSide) / 2 + 10;
  const boxY = (H - boxSide) / 2;
  const pt = (i: number) => {
    const st = def.stars[i] ?? { x: 0.5, y: 0.5 };
    return { x: boxX + st.x * boxSide, y: boxY + st.y * boxSide };
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // 이은 선 — 밝고 따뜻한 금빛(옅은 후광 + 진한 선)
  const edgeSet = new Set(edges);
  def.edges.forEach(([a, b], idx) => {
    if (!edgeSet.has(idx)) return;
    const p = pt(a);
    const q = pt(b);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.strokeStyle = 'rgba(255, 233, 168, 0.35)';
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.strokeStyle = '#FFE9A8';
    ctx.lineWidth = 3;
    ctx.stroke();
  });
  // 별점 — 이어진 별은 크게, 아직 안 이은 별은 작게
  const linked = new Set<number>();
  def.edges.forEach(([a, b], idx) => {
    if (edgeSet.has(idx)) {
      linked.add(a);
      linked.add(b);
    }
  });
  def.stars.forEach((_, i) => {
    const p = pt(i);
    const big = linked.has(i);
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, big ? 20 : 11);
    g.addColorStop(0, hexA(tone.glow, big ? 0.95 : 0.6));
    g.addColorStop(1, hexA(tone.glow, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, big ? 20 : 11, 0, Math.PI * 2);
    ctx.fill();
    star(ctx, p.x, p.y, big ? 10 : 6, big ? '#FFF6D0' : hexA(tone.glow, 0.82), big ? 1 : 0.8);
  });
  ctx.restore();
  // 이름 카드 (오른쪽) — soft 에서는 테두리 없이 은은한 밤빛만
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tx = bx + bw * 0.7 + 12;
  const ty = H * 0.5;
  rrPath(ctx, tx - 100, ty - 38, 200, 76, 26);
  ctx.fillStyle = soft ? 'rgba(23, 28, 58, 0.34)' : 'rgba(23, 28, 58, 0.55)';
  ctx.fill();
  if (!soft) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 233, 168, 0.82)';
    ctx.stroke();
  }
  ctx.font = `700 19px ${FONT}`;
  ctx.fillStyle = '#FFE9A8';
  ctx.fillText('별빛 천문대의', tx, ty - 14);
  ctx.font = `700 28px ${FONT}`;
  ctx.fillStyle = '#FFF6D0';
  ctx.fillText(def.noun, tx, ty + 16);
  ctx.restore();
  star(ctx, tx - 78, ty - 24, 6, '#FFE9A8', 0.9);
  star(ctx, tx + 80, ty + 22, 5, '#FFFDF8', 0.85);
  return canvas;
}

// ──────────────────────────────────────────────────────────
// 캔버스 캐시 — 같은 작품·그림이면 다시 그리지 않는다
// ──────────────────────────────────────────────────────────
const traceCache = new Map<string, HTMLCanvasElement>();

export function cachedTraceCanvas(key: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
  const hit = traceCache.get(key);
  if (hit) return hit;
  const canvas = make();
  if (traceCache.size > 96) traceCache.clear();
  traceCache.set(key, canvas);
  return canvas;
}

export function clearTraceCache(): void {
  traceCache.clear();
}
