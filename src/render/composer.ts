import type { ComposerSealId, ComposerStickerId, ComposerWorkPayload } from '../domain/types';
import {
  COMPOSER_BEATS,
  COMPOSER_PITCHES,
  COVER_BY_ID,
  INSTRUMENT_BY_ID,
  PITCH_BY_INDEX,
  SEAL_BY_ID,
  STICKER_BY_ID,
  sanitizeComposerPayload,
} from '../data/composer';
import { heartPath, mulberry32, rrPath, starPath } from './canvas';

/**
 * v3 8단계 — 작곡가(별빛 음악실) 작품 렌더링.
 *  - 앨범·결과·진열장·광장 전시·추억첩 미니 카드가 모두 이 렌더러 하나를 쓴다.
 *  - 앨범 표지 3종(레코드판 · 악보 · 별빛 무대) 위에 내가 찍은 컬러 음표·도장·스티커를 얹는다.
 *  - 투명 버전은 마을 광장·진열대에 놓이는 작은 '악보 두루마리 + 레코드' 토큰이다.
 */

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function rgba(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function lightenHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + (255 - v) * amount)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

/** v1.2 — 밝은 스티커 색(반짝·달 등)이 흰 배경에서도 또렷하도록 조금 진하게 깊어 준다 */
function deepenHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 - amount))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

/** 색의 밝기(0~1) — 밝은 색만 깊게 해 대비를 높인다 */
function lumaOf(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

// ── 작은 음악 기호(벡터) ──────────────────────────────────────

/** 음표 하나 (머리 + 기둥 + 꼬리) */
export function drawNoteGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, opts: { beam?: boolean; light?: string } = {}): void {
  ctx.save();
  // 머리
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.76, -0.32, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  if (opts.light) {
    ctx.beginPath();
    ctx.ellipse(x - r * 0.25, y - r * 0.22, r * 0.42, r * 0.26, -0.32, 0, Math.PI * 2);
    ctx.fillStyle = opts.light;
    ctx.fill();
  }
  // 기둥
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, r * 0.34);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + r * 0.82, y - r * 0.2);
  ctx.lineTo(x + r * 0.82, y - r * 3.1);
  ctx.stroke();
  if (!opts.beam) {
    // 꼬리
    ctx.beginPath();
    ctx.moveTo(x + r * 0.82, y - r * 3.1);
    ctx.quadraticCurveTo(x + r * 2.1, y - r * 2.6, x + r * 1.75, y - r * 1.6);
    ctx.stroke();
  }
  ctx.restore();
}

/** 쌍음표 (기둥 둘 + 이음줄) */
export function drawBeamedNotes(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  drawNoteGlyph(ctx, x - r * 1.1, y, r, color, { beam: true });
  drawNoteGlyph(ctx, x + r * 1.1, y - r * 0.5, r, color, { beam: true });
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.62);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 1.1 + r * 0.82, y - r * 3.1);
  ctx.lineTo(x + r * 1.1 + r * 0.82, y - r * 3.6);
  ctx.stroke();
  ctx.restore();
}

function drawStarShape(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  starPath(ctx, cx, cy, 5, r, r * 0.45);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawHeartShape(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  heartPath(ctx, cx - r * 0.5, cy - r * 0.5, r);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawMoonShape(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(cx + r * 0.42, cy - r * 0.28, r * 0.86, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSparkleShape(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  starPath(ctx, cx, cy, 4, r, r * 0.3, -Math.PI / 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawSealGlyph(ctx: CanvasRenderingContext2D, seal: ComposerSealId, cx: number, cy: number, r: number, color: string): void {
  if (seal === 'star') drawStarShape(ctx, cx, cy, r, color);
  else if (seal === 'heart') drawHeartShape(ctx, cx, cy, r, color);
  else if (seal === 'moon') drawMoonShape(ctx, cx, cy, r * 1.15, color);
  else drawNoteGlyph(ctx, cx - r * 0.25, cy + r * 0.45, r * 0.5, color);
}

function drawCloudShape(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.save();
  ctx.fillStyle = color;
  const puffs: Array<[number, number, number]> = [
    [-0.55, 0.12, 0.52],
    [0.5, 0.14, 0.5],
    [0, -0.18, 0.68],
    [-0.22, 0.22, 0.5],
    [0.26, 0.24, 0.5],
  ];
  for (const [dx, dy, pr] of puffs) {
    ctx.beginPath();
    ctx.arc(cx + dx * r, cy + dy * r, pr * r, 0, Math.PI * 2);
    ctx.fill();
  }
  rrPath(ctx, cx - 0.86 * r, cy + 0.12 * r, 1.72 * r, 0.62 * r, 0.28 * r);
  ctx.fill();
  ctx.restore();
}

function drawFlowerShape(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.save();
  ctx.fillStyle = color;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = '#FFF2B8';
  ctx.fill();
  ctx.restore();
}

function drawStickerGlyph(ctx: CanvasRenderingContext2D, sticker: ComposerStickerId, cx: number, cy: number, r: number, color: string): void {
  if (sticker === 'note') drawNoteGlyph(ctx, cx - r * 0.2, cy + r * 0.4, r * 0.52, color);
  else if (sticker === 'notes') drawBeamedNotes(ctx, cx, cy + r * 0.42, r * 0.4, color);
  else if (sticker === 'star') drawStarShape(ctx, cx, cy, r * 0.95, color);
  else if (sticker === 'heart') drawHeartShape(ctx, cx, cy, r * 1.05, color);
  else if (sticker === 'sparkle') drawSparkleShape(ctx, cx, cy, r * 1.05, color);
  else if (sticker === 'moon') drawMoonShape(ctx, cx, cy, r * 1.05, color);
  else if (sticker === 'cloud') drawCloudShape(ctx, cx, cy, r * 0.95, color);
  else if (sticker === 'flower') drawFlowerShape(ctx, cx, cy, r * 0.95, color);
}

/** 악기 그림 — 표지·빈 템플릿·UI 견본 공용 */
export function drawInstrumentGlyph(ctx: CanvasRenderingContext2D, instrument: string, cx: number, cy: number, s: number, tint = '#FAF5EA'): void {
  ctx.save();
  if (instrument === 'xylophone') {
    const cols = ['#E86A5E', '#F29B4B', '#F0C84B', '#7FBF7A', '#5BB6D6'];
    for (let i = 0; i < 5; i++) {
      const h = s * (0.72 - i * 0.07);
      const w = s * 0.22;
      const x = cx - s * 0.62 + i * s * 0.26;
      rrPath(ctx, x, cy - h * 0.1 - (i % 2) * s * 0.06, w, h, w * 0.35);
      ctx.fillStyle = cols[i];
      ctx.fill();
      ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.strokeStyle = 'rgba(85,75,69,0.45)';
      ctx.stroke();
    }
    // 말렛 두 개
    ctx.strokeStyle = '#8A6E58';
    ctx.lineWidth = Math.max(1.4, s * 0.055);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.5, cy + s * 0.5);
    ctx.lineTo(cx - s * 0.1, cy + s * 0.05);
    ctx.moveTo(cx + s * 0.5, cy + s * 0.5);
    ctx.lineTo(cx + s * 0.15, cy + s * 0.02);
    ctx.stroke();
    ctx.fillStyle = '#F0C84B';
    ctx.beginPath();
    ctx.arc(cx - s * 0.1, cy + s * 0.05, s * 0.09, 0, Math.PI * 2);
    ctx.arc(cx + s * 0.15, cy + s * 0.02, s * 0.09, 0, Math.PI * 2);
    ctx.fill();
  } else if (instrument === 'musicbox') {
    // 오르골 상자 + 손잡이 + 음표
    rrPath(ctx, cx - s * 0.55, cy - s * 0.1, s * 1.1, s * 0.72, s * 0.14);
    ctx.fillStyle = '#C2B1DA';
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, s * 0.035);
    ctx.strokeStyle = 'rgba(85,75,69,0.4)';
    ctx.stroke();
    rrPath(ctx, cx - s * 0.6, cy - s * 0.3, s * 1.2, s * 0.28, s * 0.12);
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + s * 0.62, cy + s * 0.22, s * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = '#E8B84C';
    ctx.fill();
    ctx.strokeStyle = '#E8B84C';
    ctx.lineWidth = Math.max(1.4, s * 0.05);
    ctx.beginPath();
    ctx.moveTo(cx + s * 0.72, cy + s * 0.24);
    ctx.lineTo(cx + s * 0.95, cy + s * 0.18);
    ctx.stroke();
    drawNoteGlyph(ctx, cx - s * 0.12, cy - s * 0.05, s * 0.16, '#8E7BD6');
  } else if (instrument === 'guitar') {
    // 기타 몸통 + 목
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.5);
    ctx.beginPath();
    ctx.arc(0, s * 0.22, s * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = '#D6A56C';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -s * 0.12, s * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, s * 0.1, s * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = '#7C4F2B';
    ctx.fill();
    rrPath(ctx, -s * 0.08, -s * 0.95, s * 0.16, s * 0.9, s * 0.04);
    ctx.fillStyle = '#8A5E45';
    ctx.fill();
    rrPath(ctx, -s * 0.13, -s * 1.02, s * 0.26, s * 0.2, s * 0.05);
    ctx.fillStyle = '#554B45';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,253,248,0.75)';
    ctx.lineWidth = Math.max(0.8, s * 0.02);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * s * 0.04, -s * 0.86);
      ctx.lineTo(i * s * 0.04, s * 0.14);
      ctx.stroke();
    }
    ctx.restore();
  } else if (instrument === 'violin') {
    // 라운드10-2차 — 바이올린: 두 동그란 몸판 + 허리 + 목 + 꼬리 + f 구멍 + 줄
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.38);
    // 몸통 (아래 큰 판 + 위 작은 판 + 허리)
    ctx.beginPath();
    ctx.arc(0, s * 0.3, s * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = '#C98B52';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -s * 0.02, s * 0.25, 0, Math.PI * 2);
    ctx.fill();
    rrPath(ctx, -s * 0.14, -s * 0.16, s * 0.28, s * 0.36, s * 0.1);
    ctx.fill();
    // 윤곽 테두리
    ctx.strokeStyle = 'rgba(85,60,40,0.55)';
    ctx.lineWidth = Math.max(1, s * 0.028);
    ctx.beginPath();
    ctx.arc(0, s * 0.3, s * 0.32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -s * 0.02, s * 0.25, 0, Math.PI * 2);
    ctx.stroke();
    // 목 + 꼬리
    rrPath(ctx, -s * 0.055, -s * 0.98, s * 0.11, s * 0.86, s * 0.035);
    ctx.fillStyle = '#7C4F2B';
    ctx.fill();
    rrPath(ctx, -s * 0.1, -s * 1.1, s * 0.2, s * 0.2, s * 0.08);
    ctx.fillStyle = '#8A5E45';
    ctx.fill();
    // f 구멍 두 개
    ctx.strokeStyle = 'rgba(85,55,35,0.8)';
    ctx.lineWidth = Math.max(1.2, s * 0.04);
    ctx.lineCap = 'round';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * s * 0.13, s * 0.08);
      ctx.quadraticCurveTo(sx * s * 0.2, s * 0.24, sx * s * 0.13, s * 0.4);
      ctx.stroke();
    }
    // 줄 4개
    ctx.strokeStyle = 'rgba(255,253,248,0.8)';
    ctx.lineWidth = Math.max(0.7, s * 0.016);
    for (let i = -1.5; i <= 1.5; i++) {
      ctx.beginPath();
      ctx.moveTo(i * s * 0.035, -s * 0.98);
      ctx.lineTo(i * s * 0.035, s * 0.34);
      ctx.stroke();
    }
    // 턱판 + 브릿지
    ctx.fillStyle = '#554B45';
    rrPath(ctx, -s * 0.07, s * 0.28, s * 0.14, s * 0.05, s * 0.02);
    ctx.fill();
    ctx.restore();
  } else {
    // 피아노 건반
    rrPath(ctx, cx - s * 0.62, cy - s * 0.36, s * 1.24, s * 0.76, s * 0.1);
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, s * 0.035);
    ctx.strokeStyle = 'rgba(85,75,69,0.45)';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(85,75,69,0.3)';
    ctx.lineWidth = Math.max(0.8, s * 0.022);
    for (let i = 1; i < 7; i++) {
      const x = cx - s * 0.62 + (s * 1.24 * i) / 7;
      ctx.beginPath();
      ctx.moveTo(x, cy - s * 0.3);
      ctx.lineTo(x, cy + s * 0.36);
      ctx.stroke();
    }
    ctx.fillStyle = '#3D3550';
    for (let i = 0; i < 5; i++) {
      const x = cx - s * 0.62 + (s * 1.24 * (i + 1)) / 7;
      if (i === 2) continue;
      rrPath(ctx, x - s * 0.045, cy - s * 0.36, s * 0.09, s * 0.4, s * 0.02);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ── 앨범 표지 그리기 ─────────────────────────────────────────

function drawNightSky(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, seed: number): void {
  const g = ctx.createLinearGradient(x, y, x + size * 0.3, y + size);
  g.addColorStop(0, '#27275F');
  g.addColorStop(0.55, '#3B3A86');
  g.addColorStop(1, '#7C6FC4');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, size, size);
  const rnd = mulberry32(seed);
  for (let i = 0; i < 34; i++) {
    const sx = x + rnd() * size;
    const sy = y + rnd() * size * 0.75;
    const r = size * (0.006 + rnd() * 0.012);
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 246, 214, ${0.45 + rnd() * 0.5})`;
    ctx.fill();
  }
}

/** 레코드판 표지 */
function drawRecordCover(ctx: CanvasRenderingContext2D, payload: ComposerWorkPayload, x: number, y: number, size: number): void {
  drawNightSky(ctx, x, y, size, 811);
  // 아래쪽 무대 언덕 + 커튼
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x + size * 0.5, y + size * 1.02, size * 0.62, size * 0.26, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#5A4C9E';
  ctx.fill();
  ctx.restore();
  // 레코드판
  const cx = x + size * 0.5;
  const cy = y + size * 0.47;
  const R = size * 0.3;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx + size * 0.012, cy + size * 0.02, R, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 16, 48, 0.35)';
  ctx.fill();
  // 판
  const disc = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
  disc.addColorStop(0, '#4A4878');
  disc.addColorStop(0.55, '#2C2A4E');
  disc.addColorStop(1, '#1F1D3A');
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = disc;
  ctx.fill();
  // 홈(동심원)
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * (0.42 + i * 0.095), 0, Math.PI * 2);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.28)';
    ctx.lineWidth = Math.max(1, size * 0.006);
    ctx.stroke();
  }
  // 반짝 하이라이트
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.86, Math.PI * 1.08, Math.PI * 1.42);
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineWidth = Math.max(1.5, size * 0.016);
  ctx.lineCap = 'round';
  ctx.stroke();
  // 가운데 라벨 — 내 음표 색 링 + 악기 그림
  const labelR = R * 0.44;
  ctx.beginPath();
  ctx.arc(cx, cy, labelR, 0, Math.PI * 2);
  ctx.fillStyle = '#FAF3E2';
  ctx.fill();
  const pitches = Array.from(new Set(payload.notes.map((n) => n.pitch))).slice(0, 6);
  const ringCols = pitches.length > 0 ? pitches.map((p) => PITCH_BY_INDEX[p]?.hex ?? '#C2B1DA') : ['#C2B1DA', '#F0C84B', '#E8B6B5'];
  ringCols.forEach((c, i) => {
    const a0 = (i / ringCols.length) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / ringCols.length) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, labelR * 0.94, a0, a1);
    ctx.closePath();
    ctx.fillStyle = rgba(c, 0.38);
    ctx.fill();
  });
  ctx.beginPath();
  ctx.arc(cx, cy, labelR * 0.7, 0, Math.PI * 2);
  ctx.fillStyle = '#FFF9EC';
  ctx.fill();
  drawInstrumentGlyph(ctx, payload.instrument, cx, cy + size * 0.005, size * 0.17, '#FFF9EC');
  // 가운데 구멍
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.018, 0, Math.PI * 2);
  ctx.fillStyle = '#2C2A4E';
  ctx.fill();
  ctx.restore();
  // 음표들 — 레코드 주위를 날아다니는 컬러 음표
  payload.notes.slice(0, 5).forEach((n, i) => {
    const def = PITCH_BY_INDEX[n.pitch];
    if (!def) return;
    const a = -Math.PI * 0.86 + i * Math.PI * 0.33;
    const rr = R * 1.24 + (i % 2) * size * 0.03;
    drawNoteGlyph(ctx, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.72, size * 0.034, def.hex, { light: rgba('#FFFFFF', 0.45) });
  });
}

/** 악보 표지 */
function drawSheetCover(ctx: CanvasRenderingContext2D, payload: ComposerWorkPayload, x: number, y: number, size: number): void {
  // 목재 액자 + 크림 종이
  rrPath(ctx, x, y, size, size, size * 0.07);
  ctx.fillStyle = '#C08A55';
  ctx.fill();
  rrPath(ctx, x + size * 0.045, y + size * 0.045, size * 0.91, size * 0.91, size * 0.045);
  const paper = ctx.createLinearGradient(x, y, x + size, y + size);
  paper.addColorStop(0, '#FFFBF0');
  paper.addColorStop(1, '#F6E8C8');
  ctx.fillStyle = paper;
  ctx.fill();
  // 모서리 꽃 장식
  const corners: Array<[number, number]> = [
    [x + size * 0.12, y + size * 0.12],
    [x + size * 0.88, y + size * 0.12],
    [x + size * 0.12, y + size * 0.88],
    [x + size * 0.88, y + size * 0.88],
  ];
  corners.forEach(([px, py], i) => {
    const col = ['#E8B6B5', '#C2B1DA', '#F0D58C', '#A8BCA1'][i];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(px + Math.cos(a) * size * 0.022, py + Math.sin(a) * size * 0.022, size * 0.016, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(px, py, size * 0.012, 0, Math.PI * 2);
    ctx.fillStyle = '#E8B84C';
    ctx.fill();
  });
  // 오선 5줄
  const staffX0 = x + size * 0.16;
  const staffX1 = x + size * 0.86;
  const staffTop = y + size * 0.33;
  const lineGap = size * 0.048;
  ctx.strokeStyle = 'rgba(112, 84, 56, 0.55)';
  ctx.lineWidth = Math.max(1, size * 0.006);
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(staffX0, staffTop + i * lineGap);
    ctx.lineTo(staffX1, staffTop + i * lineGap);
    ctx.stroke();
  }
  // 높은음자리표(간단한 소용돌이)
  ctx.save();
  ctx.strokeStyle = '#6B533D';
  ctx.lineWidth = Math.max(1.6, size * 0.016);
  ctx.lineCap = 'round';
  const gx = staffX0 + size * 0.03;
  const gy = staffTop + lineGap * 2;
  ctx.beginPath();
  ctx.moveTo(gx, gy + lineGap * 2.4);
  ctx.bezierCurveTo(gx + size * 0.07, gy + lineGap * 1.4, gx - size * 0.035, gy - lineGap * 1.6, gx + size * 0.02, gy - lineGap * 2.2);
  ctx.bezierCurveTo(gx + size * 0.075, gy - lineGap * 2.4, gx + size * 0.075, gy - lineGap * 0.2, gx + size * 0.005, gy + lineGap * 0.4);
  ctx.bezierCurveTo(gx - size * 0.055, gy + lineGap * 0.9, gx - size * 0.03, gy + lineGap * 1.9, gx + size * 0.02, gy + lineGap * 1.5);
  ctx.stroke();
  ctx.restore();
  // 내 음표들 — pitch 0(맨 아래) ~ 7(맨 위)
  const notes = payload.notes.slice(0, COMPOSER_BEATS);
  const byPitchY = (p: number) => staffTop + lineGap * 4 - (p / 7) * (lineGap * 5.4) + lineGap * 0.5;
  if (notes.length === 0) {
    // 음표가 없으면 옅은 쉼표 점선
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(staffX0 + size * (0.22 + i * 0.14), staffTop + lineGap * 2.5, size * 0.014, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(150, 125, 100, 0.35)';
      ctx.fill();
    }
  }
  notes.forEach((n) => {
    const def = PITCH_BY_INDEX[n.pitch];
    if (!def) return;
    const nx = x + size * 0.26 + (n.beat / (COMPOSER_BEATS - 1)) * size * 0.57;
    const ny = byPitchY(n.pitch);
    // 음표 사이를 잇는 옅은 점선
    drawNoteGlyph(ctx, nx, ny, size * 0.032, def.hex, { light: rgba('#FFFFFF', 0.5) });
  });
  // 맨 아래 컬러 띠 — 악기 이름 대신 색 줄
  const barY = y + size * 0.83;
  const cols = payload.notes.length > 0 ? Array.from(new Set(payload.notes.map((n) => PITCH_BY_INDEX[n.pitch]?.hex ?? '#C2B1DA'))).slice(0, 4) : ['#C2B1DA'];
  cols.forEach((c, i) => {
    const w = (staffX1 - staffX0) / cols.length;
    rrPath(ctx, staffX0 + i * w + size * 0.008, barY, w - size * 0.016, size * 0.032, size * 0.016);
    ctx.fillStyle = rgba(c, 0.85);
    ctx.fill();
  });
}

/** 별빛 무대 표지 */
function drawStarlightCover(ctx: CanvasRenderingContext2D, payload: ComposerWorkPayload, x: number, y: number, size: number): void {
  drawNightSky(ctx, x, y, size, 922);
  // 달
  drawMoonShape(ctx, x + size * 0.79, y + size * 0.2, size * 0.085, '#FFF2BE');
  // 무대 바닥
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x + size * 0.5, y + size * 1.0, size * 0.7, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#4A3F8C';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x + size * 0.5, y + size * 0.94, size * 0.46, size * 0.12, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(232, 184, 76, 0.45)';
  ctx.fill();
  ctx.restore();
  // 양쪽 커튼
  const curtain = (side: -1 | 1) => {
    ctx.save();
    const cx0 = side === -1 ? x : x + size;
    ctx.beginPath();
    ctx.moveTo(cx0, y);
    ctx.lineTo(cx0 + side * size * 0.2, y);
    ctx.bezierCurveTo(cx0 + side * size * 0.14, y + size * 0.3, cx0 + side * size * 0.2, y + size * 0.52, cx0 + side * size * 0.06, y + size * 0.66);
    ctx.lineTo(cx0, y + size * 0.66);
    ctx.closePath();
    const g = ctx.createLinearGradient(cx0, y, cx0 + side * size * 0.2, y);
    g.addColorStop(0, '#8F6CC9');
    g.addColorStop(1, '#C2B1DA');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,224,0.4)';
    ctx.lineWidth = Math.max(1, size * 0.008);
    for (let i = 1; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(cx0 + side * size * 0.07 * i, y + size * 0.02);
      ctx.quadraticCurveTo(cx0 + side * size * 0.1 * i, y + size * 0.32, cx0 + side * size * 0.035 * i, y + size * 0.6);
      ctx.stroke();
    }
    ctx.restore();
  };
  curtain(-1);
  curtain(1);
  // 멜로디 별가루 — 내 음표들이 밤하늘에 떠오른다
  const notes = payload.notes.slice(0, 12);
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 246, 214, 0.5)';
  ctx.lineWidth = Math.max(1, size * 0.008);
  ctx.setLineDash([size * 0.014, size * 0.02]);
  ctx.beginPath();
  notes.forEach((n, i) => {
    const nx = x + size * 0.2 + (n.beat / (COMPOSER_BEATS - 1)) * size * 0.6;
    const ny = y + size * 0.66 - (n.pitch / 7) * size * 0.36 - (i % 2) * size * 0.03;
    if (i === 0) ctx.moveTo(nx, ny);
    else ctx.lineTo(nx, ny);
  });
  ctx.stroke();
  ctx.restore();
  notes.forEach((n) => {
    const def = PITCH_BY_INDEX[n.pitch];
    if (!def) return;
    const nx = x + size * 0.2 + (n.beat / (COMPOSER_BEATS - 1)) * size * 0.6;
    const ny = y + size * 0.66 - (n.pitch / 7) * size * 0.36 - (payload.notes.indexOf(n) % 2) * size * 0.03;
    ctx.beginPath();
    ctx.arc(nx, ny, size * 0.05, 0, Math.PI * 2);
    ctx.fillStyle = rgba(def.hex, 0.22);
    ctx.fill();
    drawNoteGlyph(ctx, nx, ny + size * 0.008, size * 0.03, def.hex, { light: rgba('#FFFFFF', 0.5) });
  });
  // 무대 가운데 악기 실루엣
  drawInstrumentGlyph(ctx, payload.instrument, x + size * 0.5, y + size * 0.78, size * 0.24, '#FFF6DE');
  if (notes.length === 0) {
    drawNoteGlyph(ctx, x + size * 0.45, y + size * 0.42, size * 0.04, '#F0C84B');
    drawNoteGlyph(ctx, x + size * 0.56, y + size * 0.38, size * 0.035, '#E88BB5');
  }
}

/** 표지 위 스티커(기본 오른쪽 위 — stickerPos 로 옮길 수 있다)와 도장(오른쪽 아래) */
function drawStickerAndSeal(ctx: CanvasRenderingContext2D, payload: ComposerWorkPayload, x: number, y: number, size: number): void {
  if (payload.sticker !== 'none') {
    const def = STICKER_BY_ID[payload.sticker];
    if (def) {
      const pos = payload.stickerPos;
      // 표지 안에 들어오도록 가장자리를 조금 안쪽으로 제한
      const nx = pos ? Math.max(0.12, Math.min(0.88, pos.x)) : 0.845;
      const ny = pos ? Math.max(0.12, Math.min(0.88, pos.y)) : 0.155;
      const cx = x + size * nx;
      const cy = y + size * ny;
      const r = size * 0.095;
      // v1.2 — 흰 표지 위에서도 반짝·달 스티커가 또렷하게: 그림자 + 흰 테두리 링 + 진한 테두리 + 옅은 색 바탕
      const line = Math.max(1.2, size * 0.012);
      const ring = Math.max(1.2, size * 0.009);
      ctx.beginPath();
      ctx.arc(cx + size * 0.008, cy + size * 0.014, r + ring, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(34, 24, 58, 0.26)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r + ring, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = 'rgba(85, 75, 69, 0.34)';
      ctx.lineWidth = Math.max(1, size * 0.006);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFF8E8';
      ctx.fill();
      ctx.fillStyle = rgba(def.hex, 0.18);
      ctx.fill();
      ctx.strokeStyle = deepenHex(def.hex, 0.32);
      ctx.lineWidth = Math.max(1.6, line);
      ctx.stroke();
      const glyphColor = lumaOf(def.hex) > 0.62 ? deepenHex(def.hex, 0.28) : def.hex;
      drawStickerGlyph(ctx, payload.sticker, cx, cy, r * 0.64, glyphColor);
    }
  }
  if (payload.seal) {
    const def = SEAL_BY_ID[payload.seal];
    if (def) {
      const col = payload.sealColor ?? def.hex;
      const cx = x + size * 0.83;
      const cy = y + size * 0.83;
      const r = size * 0.095;
      ctx.beginPath();
      ctx.arc(cx + size * 0.01, cy + size * 0.014, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(34, 24, 40, 0.28)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = lightenHex(col, 0.45);
      ctx.lineWidth = Math.max(1.2, size * 0.012);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 250, 236, 0.75)';
      ctx.lineWidth = Math.max(1, size * 0.008);
      ctx.stroke();
      drawSealGlyph(ctx, payload.seal, cx, cy, r * 0.44, '#FFF9E8');
    }
  }
}

/** 해님 정원 표지 (라운드10-2차) — 크림 하늘·해님·초록 언덕 위에 내 음표가 꽃처럼 피어난다 */
function drawGardenCover(ctx: CanvasRenderingContext2D, payload: ComposerWorkPayload, x: number, y: number, size: number): void {
  // 하늘 — 부드러운 크림→하늘 그라데이션
  const sky = ctx.createLinearGradient(x, y, x, y + size);
  sky.addColorStop(0, '#DDF0F6');
  sky.addColorStop(0.55, '#F7F4DC');
  sky.addColorStop(1, '#FBF1DA');
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, size, size);
  // 해님
  const sx = x + size * 0.24;
  const sy = y + size * 0.23;
  ctx.save();
  ctx.fillStyle = 'rgba(250, 214, 110, 0.35)';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(sx + Math.cos(a) * size * 0.13, sy + Math.sin(a) * size * 0.13, size * 0.03, size * 0.016, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(sx, sy, size * 0.095, 0, Math.PI * 2);
  ctx.fillStyle = '#F6CE63';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sx - size * 0.025, sy - size * 0.025, size * 0.035, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 247, 214, 0.7)';
  ctx.fill();
  ctx.restore();
  // 구름 두 조각
  drawCloudShape(ctx, x + size * 0.72, y + size * 0.2, size * 0.075, 'rgba(255,255,255,0.9)');
  drawCloudShape(ctx, x + size * 0.46, y + size * 0.34, size * 0.05, 'rgba(255,255,255,0.8)');
  // 초록 언덕 두 겹
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x + size * 0.25, y + size * 1.05, size * 0.62, size * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#A8C79B';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x + size * 0.82, y + size * 1.03, size * 0.6, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#8FB57F';
  ctx.fill();
  ctx.restore();
  // 음표 꽃밭 — 내 음표들이 꽃줄기 위에 피어난다
  const notes = payload.notes.slice(0, 8);
  notes.forEach((n, i) => {
    const def = PITCH_BY_INDEX[n.pitch];
    if (!def) return;
    const bx = x + size * (0.18 + i * 0.095);
    const by = y + size * (0.78 - (n.pitch / 7) * 0.26) - (i % 2) * size * 0.045;
    // 꽃줄기
    ctx.strokeStyle = '#6F9A63';
    ctx.lineWidth = Math.max(1.4, size * 0.012);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, y + size * 0.88);
    ctx.quadraticCurveTo(bx - size * 0.02, (by + y + size * 0.88) / 2, bx, by + size * 0.04);
    ctx.stroke();
    // 꽃잎
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 - Math.PI / 2 + i;
      ctx.beginPath();
      ctx.arc(bx + Math.cos(a) * size * 0.032, by + Math.sin(a) * size * 0.032, size * 0.024, 0, Math.PI * 2);
      ctx.fillStyle = rgba(def.hex, 0.85);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(bx, by, size * 0.02, 0, Math.PI * 2);
    ctx.fillStyle = '#FFF4C4';
    ctx.fill();
  });
  if (notes.length === 0) {
    // 음표가 없으면 작은 새싹 셋
    for (let i = 0; i < 3; i++) {
      const bx = x + size * (0.3 + i * 0.2);
      const by = y + size * 0.8;
      ctx.strokeStyle = '#6F9A63';
      ctx.lineWidth = Math.max(1.4, size * 0.012);
      ctx.beginPath();
      ctx.moveTo(bx, y + size * 0.88);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(bx - size * 0.024, by, size * 0.03, size * 0.018, -0.7, 0, Math.PI * 2);
      ctx.ellipse(bx + size * 0.024, by, size * 0.03, size * 0.018, 0.7, 0, Math.PI * 2);
      ctx.fillStyle = '#9CC38C';
      ctx.fill();
    }
  }
  // 아래쪽 악기 그림 — 정원 한가운데
  drawInstrumentGlyph(ctx, payload.instrument, x + size * 0.82, y + size * 0.44, size * 0.15, '#FFF6DE');
}

/** 무지개 표지 (라운드10-2차) — 파스텔 무지개가 표지를 둥글게 감싼다 */
function drawRainbowCover(ctx: CanvasRenderingContext2D, payload: ComposerWorkPayload, x: number, y: number, size: number): void {
  const bg = ctx.createLinearGradient(x, y, x + size, y + size);
  bg.addColorStop(0, '#FFF7E8');
  bg.addColorStop(1, '#EAF2FA');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, size, size);
  const cx = x + size * 0.5;
  const cy = y + size * 0.78;
  const bands = ['#F29B9B', '#F6C77A', '#F3E07E', '#A8D49B', '#94C6E4', '#B7A4DE'];
  bands.forEach((col, i) => {
    ctx.beginPath();
    ctx.arc(cx, cy, size * (0.46 - i * 0.042), Math.PI, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.lineWidth = size * 0.045;
    ctx.lineCap = 'butt';
    ctx.stroke();
  });
  // 무지개 끝 구름
  drawCloudShape(ctx, cx - size * 0.46, cy, size * 0.085, '#FFFFFF');
  drawCloudShape(ctx, cx + size * 0.46, cy, size * 0.085, '#FFFFFF');
  // 가운데 — 내 음표들이 무지개 아래를 날아간다
  const notes = payload.notes.slice(0, 10);
  if (notes.length > 0) {
    notes.forEach((n, i) => {
      const def = PITCH_BY_INDEX[n.pitch];
      if (!def) return;
      const nx = x + size * (0.2 + (i % 5) * 0.15);
      const ny = y + size * (0.5 + Math.floor(i / 5) * 0.13) - (n.pitch / 7) * size * 0.14;
      drawNoteGlyph(ctx, nx, ny, size * 0.036, def.hex, { light: rgba('#FFFFFF', 0.5) });
    });
  } else {
    drawNoteGlyph(ctx, cx - size * 0.08, y + size * 0.58, size * 0.045, '#F0C84B');
    drawNoteGlyph(ctx, cx + size * 0.1, y + size * 0.52, size * 0.04, '#E88BB5');
  }
  // 가운데 악기 그림
  drawInstrumentGlyph(ctx, payload.instrument, cx, y + size * 0.66, size * 0.17, '#FFF9EC');
  // 반짝이
  drawSparkleShape(ctx, x + size * 0.16, y + size * 0.16, size * 0.05, '#F0C84B');
  drawSparkleShape(ctx, x + size * 0.86, y + size * 0.2, size * 0.04, '#B7A4DE');
}

/** 정사각 앨범 표지 한 장을 (x,y)에서 size×size로 그린다 */
export function drawComposerCover(ctx: CanvasRenderingContext2D, raw: ComposerWorkPayload, x: number, y: number, size: number): void {
  const payload = sanitizeComposerPayload(raw);
  ctx.save();
  rrPath(ctx, x, y, size, size, size * 0.07);
  ctx.clip();
  if (payload.cover === 'sheet') drawSheetCover(ctx, payload, x, y, size);
  else if (payload.cover === 'starlight') drawStarlightCover(ctx, payload, x, y, size);
  else if (payload.cover === 'garden') drawGardenCover(ctx, payload, x, y, size);
  else if (payload.cover === 'rainbow') drawRainbowCover(ctx, payload, x, y, size);
  else drawRecordCover(ctx, payload, x, y, size);
  drawStickerAndSeal(ctx, payload, x, y, size);
  // 표지 테두리
  rrPath(ctx, x, y, size, size, size * 0.07);
  ctx.strokeStyle = 'rgba(255, 250, 236, 0.7)';
  ctx.lineWidth = Math.max(1.2, size * 0.012);
  ctx.stroke();
  ctx.restore();
}

/** 앨범·결과·진열장 미리보기 — 부드러운 크림 원형 배경 위에 완성한 앨범 표지 */
export function renderComposerCanvas(payload: ComposerWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const cx = size / 2;
  const cy = size / 2;
  const bg = ctx.createRadialGradient(cx, cy * 0.82, size * 0.05, cx, cy, size * 0.5);
  bg.addColorStop(0, '#FFFDF8');
  bg.addColorStop(1, '#EFE8DA');
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.47, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.012);
  ctx.strokeStyle = '#DCCFBB';
  ctx.stroke();
  // 반짝 별가루 배경
  const rnd = mulberry32(8181);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * size * 0.42;
    const col = ['rgba(181,168,214,0.35)', 'rgba(240,213,140,0.4)', 'rgba(232,182,181,0.32)'][i % 3];
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, size * (0.01 + rnd() * 0.016), 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  ctx.restore();
  const box = size * 0.8;
  drawComposerCover(ctx, payload, cx - box / 2, cy - box / 2, box);
  return canvas;
}

/** 투명 버전 — 광장·진열대·선물 미리보기용 '악보 두루마리 + 레코드' 토큰 */
export function renderComposerTransparentCanvas(raw: ComposerWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const payload = sanitizeComposerPayload(raw);
  const S = size;
  // 뒤에 살짝 비치는 작은 레코드판
  ctx.save();
  ctx.beginPath();
  ctx.arc(S * 0.68, S * 0.34, S * 0.25, 0, Math.PI * 2);
  ctx.fillStyle = '#2E2C52';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = Math.max(1, S * 0.014);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(S * 0.68, S * 0.34, S * (0.1 + i * 0.05), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(S * 0.68, S * 0.34, S * 0.075, 0, Math.PI * 2);
  ctx.fillStyle = '#C2B1DA';
  ctx.fill();
  ctx.restore();
  // 비스듬히 놓인 악보 두루마리
  ctx.save();
  ctx.translate(S * 0.47, S * 0.56);
  ctx.rotate(-0.12);
  rrPath(ctx, -S * 0.35, -S * 0.3, S * 0.7, S * 0.6, S * 0.06);
  ctx.fillStyle = '#FFF9EA';
  ctx.fill();
  ctx.lineWidth = Math.max(1.4, S * 0.018);
  ctx.strokeStyle = '#C9A26A';
  ctx.stroke();
  // 오선 4줄
  ctx.strokeStyle = 'rgba(120, 92, 62, 0.45)';
  ctx.lineWidth = Math.max(1, S * 0.011);
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-S * 0.27, -S * 0.14 + i * S * 0.09);
    ctx.lineTo(S * 0.27, -S * 0.14 + i * S * 0.09);
    ctx.stroke();
  }
  // 내 음표들 (없으면 기본 컬러 음표 3개)
  const seeded = payload.notes.length > 0 ? payload.notes.slice(0, 5) : [{ beat: 1, pitch: 2 }, { beat: 4, pitch: 5 }, { beat: 7, pitch: 7 }];
  seeded.forEach((n, i) => {
    const def = PITCH_BY_INDEX[n.pitch];
    if (!def) return;
    const nx = -S * 0.2 + (i / Math.max(1, seeded.length - 1 || 1)) * S * 0.4;
    const ny = S * 0.13 - (n.pitch / 7) * S * 0.24;
    drawNoteGlyph(ctx, nx, ny, S * 0.037, def.hex, { light: rgba('#FFFFFF', 0.45) });
  });
  // 아래쪽 리본 띠
  rrPath(ctx, -S * 0.35, -S * 0.02, S * 0.7, S * 0.05, S * 0.025);
  ctx.fillStyle = 'rgba(181,168,214,0.6)';
  ctx.fill();
  ctx.restore();
  // 반짝 별
  drawSparkleShape(ctx, S * 0.15, S * 0.22, S * 0.055, '#F0C84B');
  drawSparkleShape(ctx, S * 0.88, S * 0.68, S * 0.045, '#E88BB5');
  return canvas;
}

export function renderComposerDataUrl(payload: ComposerWorkPayload, size: number): string {
  return renderComposerCanvas(payload, size).toDataURL('image/png');
}

/** 작곡가 표지 이름·악기 이름 (미리보기 캡션·테스트용) */
export function composerCoverLabel(payload: ComposerWorkPayload): string {
  return COVER_BY_ID[payload.cover]?.name ?? '레코드판';
}

export function composerInstrumentLabel(payload: ComposerWorkPayload): string {
  return INSTRUMENT_BY_ID[payload.instrument]?.name ?? '피아노';
}

/** 음계 색 견본 — UI 공용 */
export const COMPOSER_PITCH_SWATCHES = COMPOSER_PITCHES.map((p) => p.hex);
