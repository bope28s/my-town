/**
 * v3 5단계 — 마을 성장 풍경 그리기 (Canvas 2D → Pixi 스프라이트).
 * 분수 · 꽃 화단 · 거리 노점 · 가로등 · 작은 무대 · 축제 배너를 크림·세이지 팔레트의
 * 소프트 3D 미니어처 스타일로 그린다. 무거운 에셋 없이 가벼운 벡터 드로잉만 쓴다.
 */
import { ellipsePath, linGrad, makeSurface, radGrad, rrPath } from './canvas';
import type { GrowthSceneryItem } from '../domain/villageGrowth';

const SHADOW = 'rgba(58, 53, 40, 0.16)';

function drawShadow(ctx: CanvasRenderingContext2D, cx: number, gy: number, rx: number, ry: number): void {
  ctx.save();
  ellipsePath(ctx, cx, gy + ry * 0.18, rx, ry);
  ctx.fillStyle = SHADOW;
  ctx.fill();
  ctx.restore();
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number, fill: string, stroke?: string): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}

function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, fill: string): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.95);
  ctx.bezierCurveTo(cx - s * 1.55, cy - s * 0.15, cx - s * 0.75, cy - s * 1.15, cx, cy - s * 0.35);
  ctx.bezierCurveTo(cx + s * 0.75, cy - s * 1.15, cx + s * 1.55, cy - s * 0.15, cx, cy + s * 0.95);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawFountain(ctx: CanvasRenderingContext2D, cx: number, gy: number): void {
  drawShadow(ctx, cx, gy, 62, 22);
  // 돌 물그릇 (큰 타원 2겹)
  ellipsePath(ctx, cx, gy, 62, 22);
  ctx.fillStyle = linGrad(ctx, cx, gy - 22, cx, gy + 22, [[0, '#F7F0DF'], [1, '#E3D5B8']]);
  ctx.fill();
  ctx.strokeStyle = '#CDBD9C';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ellipsePath(ctx, cx, gy - 3, 54, 17);
  ctx.fillStyle = '#EADFC7';
  ctx.fill();
  // 물빛
  ellipsePath(ctx, cx, gy - 4, 46, 13.5);
  ctx.fillStyle = linGrad(ctx, cx, gy - 18, cx, gy + 10, [[0, '#CFEAF5'], [1, '#8EC8E4']]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(cx - 10, gy - 6, 24, 5.5, 0, Math.PI * 1.05, Math.PI * 1.75);
  ctx.stroke();
  // 기둥
  rrPath(ctx, cx - 9, gy - 48, 18, 46, 7);
  ctx.fillStyle = linGrad(ctx, cx - 9, 0, cx + 9, 0, [[0, '#FBF5E6'], [0.55, '#EEE3CB'], [1, '#D8C8A8']]);
  ctx.fill();
  ctx.strokeStyle = '#C6B594';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // 가운데 물그릇
  ellipsePath(ctx, cx, gy - 48, 30, 10);
  ctx.fillStyle = '#F4ECD8';
  ctx.fill();
  ctx.strokeStyle = '#CDBD9C';
  ctx.lineWidth = 2;
  ctx.stroke();
  ellipsePath(ctx, cx, gy - 49, 24, 7);
  ctx.fillStyle = '#A9D6E8';
  ctx.fill();
  // 위 기둥 + 꼭대기 그릇
  rrPath(ctx, cx - 4.5, gy - 88, 9, 40, 4);
  ctx.fillStyle = '#E9DEC6';
  ctx.fill();
  ctx.strokeStyle = '#C6B594';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ellipsePath(ctx, cx, gy - 89, 14, 5.5);
  ctx.fillStyle = '#F7F0DF';
  ctx.fill();
  ctx.strokeStyle = '#CDBD9C';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ellipsePath(ctx, cx, gy - 90, 9.5, 3.6);
  ctx.fillStyle = '#BFE3F2';
  ctx.fill();
  // 솟는 물줄기 + 물방울
  ctx.save();
  ctx.strokeStyle = 'rgba(191, 227, 242, 0.95)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx, gy - 93);
  ctx.quadraticCurveTo(cx, gy - 112, cx, gy - 116);
  ctx.stroke();
  const drops: Array<[number, number, number]> = [
    [-16, -108, 3.2],
    [16, -108, 3.2],
    [-26, -96, 2.6],
    [26, -96, 2.6],
    [-34, -78, 2.3],
    [34, -78, 2.3],
  ];
  for (const [dx, dy, r] of drops) {
    ellipsePath(ctx, cx + dx, gy + dy, r, r * 1.25);
    ctx.fillStyle = 'rgba(191, 227, 242, 0.95)';
    ctx.fill();
  }
  // 반짝이
  drawStar(ctx, cx - 22, gy - 114, 4.5, 2, 'rgba(255,255,255,0.95)');
  drawStar(ctx, cx + 24, gy - 90, 3.6, 1.6, 'rgba(255,255,255,0.9)');
  ctx.restore();
}

const FLOWER_PALETTES: string[][] = [
  ['#F6B8C8', '#FFE08A', '#C9B6EF', '#FFFDF8'],
  ['#FFE08A', '#F6B8C8', '#BFE0B8', '#FFFDF8'],
];

function drawFlowerbed(ctx: CanvasRenderingContext2D, cx: number, gy: number, rx: number, ry: number, variant: number): void {
  drawShadow(ctx, cx, gy, rx, ry);
  // 잔디 둔덕
  ellipsePath(ctx, cx, gy, rx, ry);
  ctx.fillStyle = linGrad(ctx, cx, gy - ry, cx, gy + ry, [[0, '#C2DBB2'], [1, '#9CC38D']]);
  ctx.fill();
  ctx.strokeStyle = '#88B079';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // 흙
  ellipsePath(ctx, cx, gy - 2, rx - 10, ry - 5);
  ctx.fillStyle = '#D6BE9E';
  ctx.fill();
  // 꽃 5송이
  const palette = FLOWER_PALETTES[variant % FLOWER_PALETTES.length];
  const spots: Array<[number, number, number]> = [
    [-26, -14, 6.4],
    [-8, -24, 7.4],
    [12, -30, 6.8],
    [28, -18, 6],
    [2, -10, 5.4],
  ];
  spots.forEach(([dx, dy, r], i) => {
    const fx = cx + dx;
    const fy = gy + dy;
    // 줄기
    ctx.strokeStyle = '#7FA96F';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + dx * 0.55, gy - 2 + Math.abs(dx) * 0.08);
    ctx.quadraticCurveTo(fx - dx * 0.15, gy + dy * 0.45, fx, fy + r * 0.4);
    ctx.stroke();
    // 잎
    ellipsePath(ctx, fx - dx * 0.18 + (dx >= 0 ? 5 : -5), gy + dy * 0.5 + 8, 4.6, 2.4);
    ctx.fillStyle = '#8FB97D';
    ctx.fill();
    // 꽃잎
    const color = palette[i % palette.length];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
      ellipsePath(ctx, fx + Math.cos(a) * r * 0.62, fy + Math.sin(a) * r * 0.62, r * 0.52, r * 0.52);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ellipsePath(ctx, fx, fy, r * 0.42, r * 0.42);
    ctx.fillStyle = '#FFD166';
    ctx.fill();
  });
  // 작은 잎사귀 장식
  for (const dx of [-38, 38]) {
    ellipsePath(ctx, cx + dx, gy + 1, 6, 3);
    ctx.fillStyle = '#86B076';
    ctx.fill();
  }
}

function drawStall(ctx: CanvasRenderingContext2D, cx: number, gy: number): void {
  drawShadow(ctx, cx, gy, 58, 20);
  // 기둥
  for (const dx of [-48, 43]) {
    rrPath(ctx, cx + dx, gy - 58, 6, 56, 3);
    ctx.fillStyle = '#B89A6E';
    ctx.fill();
    ctx.strokeStyle = '#9C8158';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  // 카운터 본체
  rrPath(ctx, cx - 54, gy - 44, 108, 42, 8);
  ctx.fillStyle = linGrad(ctx, cx, gy - 44, cx, gy - 2, [[0, '#FCF7EC'], [1, '#EFE1C6']]);
  ctx.fill();
  ctx.strokeStyle = '#D2BE9A';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  rrPath(ctx, cx - 48, gy - 35, 96, 26, 5);
  ctx.fillStyle = '#E9D5B2';
  ctx.fill();
  // 무늬 선
  ctx.strokeStyle = 'rgba(180, 150, 108, 0.55)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - 40 + i * 24, gy - 31);
    ctx.lineTo(cx - 40 + i * 24, gy - 13);
    ctx.stroke();
  }
  // 다리
  for (const dx of [-42, 34]) {
    rrPath(ctx, cx + dx, gy - 4, 8, 10, 3);
    ctx.fillStyle = '#C2A272';
    ctx.fill();
  }
  // 천막 (세이지·크림·로즈 줄무늬) + 물결 밑단
  const top = gy - 106;
  const bottom = gy - 56;
  const halfTop = 44;
  const halfBottom = 58;
  const stripes = ['#A8BCA1', '#FFF8E8', '#F2B8C6', '#FFF8E8', '#A8BCA1', '#FFF8E8'];
  const stripesN = 6;
  for (let i = 0; i < stripesN; i++) {
    const t0 = i / stripesN;
    const t1 = (i + 1) / stripesN;
    const x0t = cx - halfTop + t0 * halfTop * 2;
    const x1t = cx - halfTop + t1 * halfTop * 2;
    const x0b = cx - halfBottom + t0 * halfBottom * 2;
    const x1b = cx - halfBottom + t1 * halfBottom * 2;
    ctx.beginPath();
    ctx.moveTo(x0t, top);
    ctx.lineTo(x1t, top);
    ctx.lineTo(x1b, bottom);
    ctx.quadraticCurveTo((x0b + x1b) / 2, bottom + 9, x0b, bottom);
    ctx.closePath();
    ctx.fillStyle = stripes[i % stripes.length];
    ctx.fill();
  }
  // 천막 테두리
  ctx.strokeStyle = 'rgba(140, 122, 92, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - halfTop, top);
  ctx.lineTo(cx - halfBottom, bottom);
  ctx.moveTo(cx + halfTop, top);
  ctx.lineTo(cx + halfBottom, bottom);
  ctx.moveTo(cx - halfTop, top);
  ctx.lineTo(cx + halfTop, top);
  ctx.stroke();
  // 천막 꼭대기 작은 깃발
  ctx.beginPath();
  ctx.moveTo(cx, top - 2);
  ctx.lineTo(cx, top - 16);
  ctx.strokeStyle = '#B89A6E';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 1, top - 16);
  ctx.lineTo(cx + 15, top - 11);
  ctx.lineTo(cx + 1, top - 5);
  ctx.closePath();
  ctx.fillStyle = '#F2A6B8';
  ctx.fill();
  // 카운터 위 과일 바구니 · 꽃병
  rrPath(ctx, cx - 34, gy - 56, 30, 14, 5);
  ctx.fillStyle = '#D9B382';
  ctx.fill();
  ctx.strokeStyle = '#BD9562';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const fruits: Array<[number, number, string]> = [
    [-27, -58, '#F6A6A0'],
    [-19, -60, '#F7C873'],
    [-11, -58, '#B8D8A0'],
  ];
  for (const [dx, dy, c] of fruits) {
    ellipsePath(ctx, cx + dx, gy + dy, 5, 5);
    ctx.fillStyle = c;
    ctx.fill();
  }
  // 꽃병
  rrPath(ctx, cx + 16, gy - 64, 14, 20, 5);
  ctx.fillStyle = '#DCEAF2';
  ctx.fill();
  ctx.strokeStyle = '#B6CEDC';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  for (const [dx, c] of [[20, '#F6B8C8'], [24, '#FFE08A'], [28, '#C9B6EF']] as Array<[number, string]>) {
    ellipsePath(ctx, cx + dx, gy - 68, 4, 4);
    ctx.fillStyle = c;
    ctx.fill();
    ctx.strokeStyle = '#7FA96F';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + 23, gy - 46);
    ctx.lineTo(cx + dx, gy - 66);
    ctx.stroke();
  }
  // 작은 간판 (하트)
  rrPath(ctx, cx - 18, gy - 50, 36, 18, 6);
  ctx.fillStyle = '#FFF8E8';
  ctx.fill();
  ctx.strokeStyle = '#D2BE9A';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  drawHeart(ctx, cx, gy - 41, 5, '#F2A6B8');
}

function drawLamp(ctx: CanvasRenderingContext2D, cx: number, gy: number): void {
  drawShadow(ctx, cx, gy, 10, 4);
  // 받침
  ellipsePath(ctx, cx, gy, 10, 4);
  ctx.fillStyle = '#B7A58C';
  ctx.fill();
  // 기둥
  rrPath(ctx, cx - 2.6, gy - 78, 5.2, 78, 2.6);
  ctx.fillStyle = linGrad(ctx, cx - 2.6, 0, cx + 2.6, 0, [[0, '#9C9086'], [0.5, '#7E736B'], [1, '#6D635C']]);
  ctx.fill();
  // 장식 고리
  rrPath(ctx, cx - 4.4, gy - 12, 8.8, 5, 2);
  ctx.fillStyle = '#8C8078';
  ctx.fill();
  // 등불 빛무리
  ctx.save();
  const glow = radGrad(ctx, cx, gy - 84, 2, 20, [[0, 'rgba(255, 233, 168, 0.75)'], [1, 'rgba(255, 233, 168, 0)']]);
  ctx.beginPath();
  ctx.arc(cx, gy - 84, 20, 0, Math.PI * 2);
  ctx.fillStyle = glow;
  ctx.fill();
  ctx.restore();
  // 등불 머리
  ellipsePath(ctx, cx, gy - 84, 8.6, 10);
  ctx.fillStyle = linGrad(ctx, cx, gy - 94, cx, gy - 74, [[0, '#FFF6D2'], [1, '#FFE29A']]);
  ctx.fill();
  ctx.strokeStyle = '#A98F5E';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // 갓
  ctx.beginPath();
  ctx.moveTo(cx - 9.5, gy - 92);
  ctx.lineTo(cx, gy - 99);
  ctx.lineTo(cx + 9.5, gy - 92);
  ctx.closePath();
  ctx.fillStyle = '#8C8078';
  ctx.fill();
  ellipsePath(ctx, cx, gy - 99, 2.6, 2.6);
  ctx.fillStyle = '#8C8078';
  ctx.fill();
  // 불꽃 하이라이트
  ellipsePath(ctx, cx - 1.5, gy - 87, 2.4, 3.6);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();
}

function drawStage(ctx: CanvasRenderingContext2D, cx: number, gy: number): void {
  drawShadow(ctx, cx, gy, 78, 26);
  // 나무 무대
  rrPath(ctx, cx - 78, gy - 28, 156, 36, 10);
  ctx.fillStyle = linGrad(ctx, cx, gy - 28, cx, gy + 8, [[0, '#F4E4C2'], [1, '#DCC296']]);
  ctx.fill();
  ctx.strokeStyle = '#C09D69';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // 무대 윗면
  rrPath(ctx, cx - 72, gy - 33, 144, 16, 8);
  ctx.fillStyle = '#FAF0D8';
  ctx.fill();
  ctx.strokeStyle = 'rgba(192, 157, 105, 0.6)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // 마루 판자 선
  ctx.strokeStyle = 'rgba(176, 140, 92, 0.45)';
  ctx.lineWidth = 1.4;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * 26, gy - 13);
    ctx.lineTo(cx + i * 26, gy + 5);
    ctx.stroke();
  }
  // 무대 가운데 별 장식
  ellipsePath(ctx, cx, gy - 8, 14, 6);
  ctx.fillStyle = '#FFE9AE';
  ctx.fill();
  drawStar(ctx, cx, gy - 8, 7, 3, '#F6C558', '#D9A63B');
  // 뒤쪽 난간 기둥
  for (const dx of [-68, 68]) {
    rrPath(ctx, cx + dx - 3, gy - 66, 6, 48, 3);
    ctx.fillStyle = '#C9A876';
    ctx.fill();
    ctx.strokeStyle = '#A9885A';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ellipsePath(ctx, cx + dx, gy - 68, 4.6, 4.6);
    ctx.fillStyle = '#F2C76B';
    ctx.fill();
  }
  // 뒤쪽 난간 줄
  ctx.strokeStyle = '#C9A876';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 68, gy - 52);
  ctx.quadraticCurveTo(cx, gy - 44, cx + 68, gy - 52);
  ctx.stroke();
  // 축하 깃발 줄 (삼각 깃발)
  const flagColors = ['#F2A6B8', '#FFE08A', '#A8BCA1', '#9DBBD1', '#C9B6EF'];
  ctx.strokeStyle = '#B89A6E';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 68, gy - 64);
  ctx.quadraticCurveTo(cx, gy - 50, cx + 68, gy - 64);
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const x = cx - 68 + t * 136;
    const y = gy - 64 + Math.sin(Math.PI * t) * 9;
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    ctx.lineTo(x, y + 13);
    ctx.closePath();
    ctx.fillStyle = flagColors[i % flagColors.length];
    ctx.fill();
  }
  // 무대 옆 꽃 장식
  for (const [dx, c] of [[-76, '#F6B8C8'], [76, '#FFE08A']] as Array<[number, string]>) {
    ellipsePath(ctx, cx + dx, gy - 14, 7, 7);
    ctx.fillStyle = c;
    ctx.fill();
    ellipsePath(ctx, cx + dx, gy - 14, 3, 3);
    ctx.fillStyle = '#FFD166';
    ctx.fill();
  }
}

function drawBanner(ctx: CanvasRenderingContext2D, cx: number, gy: number, variant: number): void {
  drawShadow(ctx, cx, gy, 20, 7);
  // 받침
  ellipsePath(ctx, cx, gy, 15, 5);
  ctx.fillStyle = '#D8C8A8';
  ctx.fill();
  ctx.strokeStyle = '#BEA983';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // 기둥
  rrPath(ctx, cx - 2.6, gy - 112, 5.2, 112, 2.6);
  ctx.fillStyle = linGrad(ctx, cx - 2.6, 0, cx + 2.6, 0, [[0, '#D2B589'], [0.5, '#B89A6E'], [1, '#9C8158']]);
  ctx.fill();
  ellipsePath(ctx, cx, gy - 114, 4.6, 4.6);
  ctx.fillStyle = '#F2C76B';
  ctx.fill();
  // 물결 깃발
  const main = variant % 2 === 0 ? '#F2A6B8' : '#A8BCA1';
  const light = variant % 2 === 0 ? '#FBD3DC' : '#CFE2C8';
  const flagTop = gy - 106;
  const fw = 22;
  const fh = 46;
  ctx.beginPath();
  ctx.moveTo(cx + 2, flagTop);
  ctx.quadraticCurveTo(cx + 2 + fw * 0.55, flagTop + 4, cx + 2 + fw, flagTop + fh * 0.18);
  ctx.lineTo(cx + 2 + fw - 1, flagTop + fh * 0.8);
  ctx.quadraticCurveTo(cx + 2 + fw * 0.5, flagTop + fh * 0.72, cx + 2, flagTop + fh);
  ctx.closePath();
  ctx.fillStyle = main;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // 가운데 띠 + 하트
  ctx.beginPath();
  ctx.moveTo(cx + 5, flagTop + fh * 0.42);
  ctx.quadraticCurveTo(cx + 2 + fw * 0.55, flagTop + fh * 0.46, cx + 2 + fw - 3, flagTop + fh * 0.42);
  ctx.lineTo(cx + 2 + fw - 3, flagTop + fh * 0.58);
  ctx.quadraticCurveTo(cx + 2 + fw * 0.55, flagTop + fh * 0.62, cx + 5, flagTop + fh * 0.58);
  ctx.closePath();
  ctx.fillStyle = light;
  ctx.fill();
  drawHeart(ctx, cx + 13, flagTop + 16, 4.6, light);
  drawStar(ctx, cx + 13, flagTop + 32, 4.6, 2, '#FFF1C2');
}

/** 풍경 하나를 그린 캔버스 — anchor (0.5, 1) 로 (x, y + ry + 6) 에 놓는다 */
export function renderGrowthSceneryCanvas(item: GrowthSceneryItem): HTMLCanvasElement {
  const padX = 16;
  const W = Math.ceil(item.rx * 2 + padX * 2);
  const H = Math.ceil(item.h + item.ry * 2 + 12);
  const { canvas, ctx } = makeSurface(W, H, 2);
  const cx = W / 2;
  const gy = H - item.ry - 6;
  if (item.kind === 'fountain') drawFountain(ctx, cx, gy);
  else if (item.kind === 'flowerbed') drawFlowerbed(ctx, cx, gy, item.rx, item.ry, item.variant ?? 0);
  else if (item.kind === 'stall') drawStall(ctx, cx, gy);
  else if (item.kind === 'lamp') drawLamp(ctx, cx, gy);
  else if (item.kind === 'stage') drawStage(ctx, cx, gy);
  else if (item.kind === 'banner') drawBanner(ctx, cx, gy, item.variant ?? 0);
  return canvas;
}

/** 풍경 그림의 밑변 기준 오프셋 — 스프라이트를 놓을 월드 y (base y + ry + 6) */
export function growthSceneryBaseOffsetY(item: GrowthSceneryItem): number {
  return item.ry + 6;
}
