/** Canvas 2D 소프트 3D 미니어처 그리기 공용 도구 */

export interface Surface {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  dpr: number;
}

export function makeSurface(w: number, h: number, dpr = 2): Surface {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w * dpr));
  canvas.height = Math.max(1, Math.ceil(h * dpr));
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return { canvas, ctx, w, h, dpr };
}

export function rrPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function ellipsePath(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, rot = 0): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2);
  ctx.closePath();
}

export function linGrad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: Array<[number, string]>,
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [p, c] of stops) g.addColorStop(p, c);
  return g;
}

export function radGrad(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  stops: Array<[number, string]>,
): CanvasGradient {
  const g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
  for (const [p, c] of stops) g.addColorStop(p, c);
  return g;
}

/** 부드러운 그림자를 켜고 fn을 실행 */
export function withShadow(
  ctx: CanvasRenderingContext2D,
  blur: number,
  offsetY: number,
  color: string,
  fn: () => void,
): void {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = offsetY;
  fn();
  ctx.restore();
}

export function dropEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  alpha = 0.24,
  color = '94, 62, 42',
): void {
  ctx.save();
  ctx.fillStyle = radGrad(ctx, cx, cy, 0, Math.max(rx, ry), [
    [0, `rgba(${color}, ${alpha})`],
    [0.65, `rgba(${color}, ${alpha * 0.6})`],
    [1, `rgba(${color}, 0)`],
  ]);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface BlockColors {
  light: string;
  base: string;
  dark: string;
  stroke: string;
}

export function blockColors(light: string, base: string, dark: string, stroke?: string): BlockColors {
  return { light, base, dark, stroke: stroke ?? dark };
}

/** 말랑말랑한 3D 블록(둥근 사각형 + 세로 그라데이션 + 윗면 하이라이트 + 외곽선) */
export function clayBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  col: BlockColors,
  opts?: { gloss?: boolean; shadow?: number; strokeW?: number },
): void {
  const shadow = opts?.shadow ?? 10;
  const draw = () => {
    rrPath(ctx, x, y, w, h, r);
    ctx.fillStyle = linGrad(ctx, x, y, x, y + h, [
      [0, col.light],
      [0.45, col.base],
      [1, col.dark],
    ]);
    ctx.fill();
  };
  if (shadow > 0) withShadow(ctx, shadow, Math.max(2, shadow * 0.45), 'rgba(92,58,38,0.28)', draw);
  else draw();
  rrPath(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, Math.max(1, r - 0.75));
  ctx.strokeStyle = col.stroke;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = opts?.strokeW ?? 1.6;
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (opts?.gloss !== false && w > 16 && h > 12) {
    ctx.save();
    rrPath(ctx, x + w * 0.1, y + h * 0.1, w * 0.42, Math.max(3, h * 0.16), Math.min(8, h * 0.1));
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.fill();
    ctx.restore();
  }
}

export function clayCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  col: BlockColors,
  opts?: { shadow?: number; gloss?: boolean; strokeW?: number },
): void {
  const shadow = opts?.shadow ?? 10;
  const draw = () => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = linGrad(ctx, cx, cy - r, cx, cy + r, [
      [0, col.light],
      [0.5, col.base],
      [1, col.dark],
    ]);
    ctx.fill();
  };
  if (shadow > 0) withShadow(ctx, shadow, Math.max(2, shadow * 0.45), 'rgba(92,58,38,0.28)', draw);
  else draw();
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(0.5, r - 0.8), 0, Math.PI * 2);
  ctx.strokeStyle = col.stroke;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = opts?.strokeW ?? 1.5;
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (opts?.gloss !== false) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.32, cy - r * 0.42, r * 0.3, r * 0.17, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fill();
    ctx.restore();
  }
}

/** 단순 문자열 해시 (결정적 난수용) */
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, spikes: number, outer: number, inner: number, rot = -Math.PI / 2): void {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + (i * Math.PI) / spikes;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function heartPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
  const s = size;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.86);
  ctx.bezierCurveTo(cx - s * 1.28, cy + s * 0.02, cx - s * 0.86, cy - s * 0.96, cx, cy - s * 0.3);
  ctx.bezierCurveTo(cx + s * 0.86, cy - s * 0.96, cx + s * 1.28, cy + s * 0.02, cx, cy + s * 0.86);
  ctx.closePath();
}

/** 캔버스를 이미지 dataURL로 */
export function canvasToUrl(c: HTMLCanvasElement): string {
  return c.toDataURL('image/png');
}
