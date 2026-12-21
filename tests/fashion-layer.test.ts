import { describe, expect, it, vi } from 'vitest';
import type { FashionStroke, FashionWorkPayload } from '../src/domain/types';
import { sanitizeFashionPayload, usedFashionColors } from '../src/data/fashion';
import { drawFashionWork, renderFashionLayer } from '../src/render/fashion';

/**
 * 부티크 지우개 버그 회귀 테스트 (캔버스 목).
 *  - 사용자 드로잉(붓질·패턴·지우개)은 별도 레이어 캔버스에만 그려지고 의상 실루엣(destination-in)으로 잘린다.
 *  - 지우개(destination-out)는 그 레이어에만 적용된다.
 *  - 완성 캔버스(target)에는 의상 본(source-over) → 레이어(source-over) → 장식 순서로 얹히며
 *    target 에 destination-out 이 한 번도 쓰이지 않는다 (= 3D 의상 본 픽셀은 지워질 수 없다).
 */

type Op = { op: string; gco: string; img?: unknown };

class FakeCtx {
  ops: Op[] = [];
  globalCompositeOperation = 'source-over';
  strokeStyle: unknown = '';
  fillStyle: unknown = '';
  lineWidth = 1;
  lineCap = '';
  lineJoin = '';
  private stack: Array<{ gco: string; fill: unknown; stroke: unknown }> = [];
  canvas: FakeCanvas;
  constructor(canvas: FakeCanvas) {
    this.canvas = canvas;
  }
  save(): void {
    this.stack.push({ gco: this.globalCompositeOperation, fill: this.fillStyle, stroke: this.strokeStyle });
  }
  restore(): void {
    const s = this.stack.pop();
    if (s) {
      this.globalCompositeOperation = s.gco;
      this.fillStyle = s.fill;
      this.strokeStyle = s.stroke;
    }
    this.ops.push({ op: 'restore', gco: this.globalCompositeOperation });
  }
  drawImage(img: unknown): void {
    this.ops.push({ op: 'drawImage', gco: this.globalCompositeOperation, img });
  }
  beginPath(): void {
    this.ops.push({ op: 'beginPath', gco: this.globalCompositeOperation });
  }
  moveTo(): void {}
  lineTo(): void {}
  arc(): void {}
  translate(): void {}
  rotate(): void {}
  scale(): void {}
  clearRect(): void {}
  stroke(): void {
    this.ops.push({ op: 'stroke', gco: this.globalCompositeOperation });
  }
  fill(): void {
    this.ops.push({ op: 'fill', gco: this.globalCompositeOperation });
  }
}

class FakeCanvas {
  width = 0;
  height = 0;
  ctx = new FakeCtx(this);
  getContext(): FakeCtx {
    return this.ctx;
  }
  toDataURL(): string {
    return 'data:image/png;base64,';
  }
}

vi.mock('../src/assets', () => {
  const img = (path: string) => ({ __img: path, naturalWidth: 420, naturalHeight: 420, width: 420, height: 420 });
  return {
    getImage: (p: string) => img(p),
    assetSize: () => ({ w: 420, h: 420 }),
  };
});

const created: FakeCanvas[] = [];
(globalThis as unknown as { document: unknown }).document = {
  createElement: () => {
    const c = new FakeCanvas();
    created.push(c);
    return c;
  },
};

const BRUSH: FashionStroke = { color: 'blue', size: 0.045, pts: [[0.4, 0.6], [0.6, 0.6]] };
const ERASE: FashionStroke = { color: 'blue', size: 0.045, erase: true, pts: [[0.45, 0.6], [0.55, 0.6]] };

describe('부티크 드로잉 레이어 · 지우개는 3D 의상 본을 지우지 않는다', () => {
  it('지우개(destination-out)는 분리된 드로잉 레이어에만 쓰이고, 레이어는 의상 실루엣으로만 잘린다', () => {
    const layer = renderFashionLayer('tee', [BRUSH, ERASE], [], 512) as unknown as FakeCanvas;
    const ops = layer.ctx.ops;
    // 붓질은 source-over, 지우개는 destination-out 으로 레이어에 그려진다
    expect(ops.some((o) => o.op === 'stroke' && o.gco === 'source-over')).toBe(true);
    expect(ops.some((o) => o.op === 'stroke' && o.gco === 'destination-out')).toBe(true);
    // 레이어에 그려지는 이미지는 의상 실루엣 마스크 하나뿐, 그리고 destination-in 으로만
    const draws = ops.filter((o) => o.op === 'drawImage');
    expect(draws).toHaveLength(1);
    expect(draws.every((o) => o.gco === 'destination-in')).toBe(true);
  });

  it('완성 합성은 의상 본 → 드로잉 레이어 → 장식 순서이고 target 캔버스에 destination-out 이 쓰이지 않는다', () => {
    const payload: FashionWorkPayload = {
      kind: 'fashion',
      base: 'tee',
      strokes: [BRUSH, ERASE],
      patterns: [],
      decos: [],
    };
    const target = new FakeCanvas();
    created.length = 0;
    drawFashionWork(target.ctx as unknown as CanvasRenderingContext2D, payload, 512);
    const ops = target.ctx.ops;
    expect(ops.some((o) => o.gco === 'destination-out')).toBe(false);
    const draws = ops.filter((o) => o.op === 'drawImage');
    expect(draws.length).toBeGreaterThanOrEqual(2);
    // 1) 3D 의상 본을 그대로(source-over) 먼저 얹고
    expect((draws[0].img as { __img?: string }).__img).toBe('fashion/base-tee.png');
    expect(draws[0].gco).toBe('source-over');
    // 2) 그 위에 사용자 드로잉 레이어를 source-over 로 얹는다 (레이어는 별도 캔버스)
    expect(draws[1].gco).toBe('source-over');
    expect(draws[1].img).not.toBe(draws[0].img);
    // 레이어 캔버스 쪽에서만 지우개가 동작했다
    const layerDraws = created.some((c) => c.ctx.ops.some((o) => o.op === 'stroke' && o.gco === 'destination-out'));
    expect(layerDraws).toBe(true);
  });

  it('지우개 획은 저장·정리(sanitize) 뒤에도 erase 로 남고, 색 조건 판정에는 쓰이지 않는다', () => {
    const clean = sanitizeFashionPayload({ kind: 'fashion', base: 'tee', strokes: [BRUSH, ERASE], patterns: [], decos: [] });
    expect(clean.strokes).toHaveLength(2);
    expect(clean.strokes[0].erase).toBeUndefined();
    expect(clean.strokes[1].erase).toBe(true);
    // 지우개 획만 있는 경우 색 조건은 채워지지 않는다
    const onlyErase: FashionWorkPayload = { kind: 'fashion', base: 'tee', strokes: [ERASE], patterns: [], decos: [] };
    expect(usedFashionColors(onlyErase)).not.toContain('blue');
    expect(usedFashionColors(clean)).toContain('blue');
  });
});
