import { useEffect, useRef, useState } from 'react';
import type { BakerWorkPayload } from '../domain/types';
import { drawCake, cakeGeom, topNormOf } from '../render/cake';
import { getImage } from '../assets';

export const CAKE_STAGE_W = 720;
export const CAKE_STAGE_H = 405;
/** 케이크가 그려지는 기본 정사각 크기(논리 단위) — 무대 높이와 같다 */
const CAKE_SIZE = 405;
/** 논리 가로 폭 상한 — 너무 넓은 화면에서도 배경 해상도가 무너지지 않게 */
const MAX_LOGICAL_W = 1458;

export type CakeStageMode = 'build' | 'oven' | 'decorate' | 'cut';

interface Props {
  mode: CakeStageMode;
  payload: BakerWorkPayload;
  /** 1단계 — 편집 중인 층 (아래→위 0부터) */
  highlightLayer?: number;
  /** 2단계 — 토핑을 고른 상태라 윗면에 놓기 안내 고리를 그린다 */
  placeHint?: boolean;
  /** 오븐 — 스팀 김 효과 */
  steam?: boolean;
  /** 단면 커팅 애니메이션을 새로 시작할 때마다 바뀌는 값 */
  cutKey?: number;
  reducedMotion?: boolean;
  /** 2단계 — 케이크 윗면을 누르면 정규화 좌표(-1..1)를 돌려준다 */
  onPlaceAt?: (nx: number, ny: number, inside: boolean) => void;
  /** 1단계 — 케이크의 한 층을 누르면 그 층을 고른다 */
  onSelectLayer?: (index: number) => void;
}

export default function CakeStage({
  mode,
  payload,
  highlightLayer = -1,
  placeHint = false,
  steam = false,
  cutKey = 0,
  reducedMotion = false,
  onPlaceAt,
  onSelectLayer,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const cutRef = useRef(1);
  const logicalWRef = useRef(CAKE_STAGE_W);
  const [logicalW, setLogicalW] = useState(CAKE_STAGE_W);

  // 무대 상자 비율에 맞춰 논리 가로 폭을 바꾼다 — 캔버스가 무대를 꽉 채우고(좌우 여백 없음)
  // 케이크는 늘 무대 높이 기준 크기(405)로 가운데에 그려진다.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const update = () => {
      const r = canvas.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const w = Math.round(Math.max(CAKE_SIZE, Math.min(MAX_LOGICAL_W, CAKE_SIZE * (r.width / r.height))));
      if (Math.abs(w - logicalWRef.current) >= 4) {
        logicalWRef.current = w;
        setLogicalW(w);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(canvas);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  // 그리기 함수 — props·커팅 진행률에 맞춰 캔버스를 다시 그린다
  const paint = (cutProgress: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = logicalWRef.current;
    const dpr = 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, CAKE_STAGE_H);
    const midX = W / 2;

    // 3D 클레이 작업대 배경 — 무대 전체를 덮게(cover) 그린다
    const bg = getImage('baker/bench-bg.jpg');
    if (bg && bg.width > 1) {
      const scale = Math.max(W / bg.width, CAKE_STAGE_H / bg.height);
      const w = bg.width * scale;
      const h = bg.height * scale;
      ctx.drawImage(bg, (W - w) / 2, (CAKE_STAGE_H - h) / 2, w, h);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, CAKE_STAGE_H);
      g.addColorStop(0, '#F7EBD8');
      g.addColorStop(1, '#EAD7BE');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, CAKE_STAGE_H);
    }
    // 은은한 밝은 안개 (부드러운 조명)
    const soft = ctx.createRadialGradient(midX, 180, 30, midX, 200, 420);
    soft.addColorStop(0, 'rgba(255, 250, 238, 0.26)');
    soft.addColorStop(1, 'rgba(255, 250, 238, 0)');
    ctx.fillStyle = soft;
    ctx.fillRect(0, 0, W, CAKE_STAGE_H);
    // 무대 가장자리 부드러운 비네트 — 배경 사진과 그려 넣은 오브젝트의 톤을 묶어 준다
    if (mode === 'oven') {
      const vg = ctx.createRadialGradient(midX, 250, 90, midX, 210, Math.max(W, CAKE_STAGE_H) * 0.72);
      vg.addColorStop(0, 'rgba(38,16,4,0)');
      vg.addColorStop(0.62, 'rgba(38,16,4,0.18)');
      vg.addColorStop(1, 'rgba(30,12,2,0.56)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, CAKE_STAGE_H);
    } else {
      const vg = ctx.createRadialGradient(midX, 200, 140, midX, 205, Math.max(W, CAKE_STAGE_H) * 0.7);
      vg.addColorStop(0, 'rgba(60,36,16,0)');
      vg.addColorStop(1, 'rgba(60,36,16,0.2)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, CAKE_STAGE_H);
    }

    const ox = (W - CAKE_SIZE) / 2;
    const oy = 190 - CAKE_SIZE * 0.5;

    if (mode === 'oven') {
      // 오븐 속 — 따뜻한 불빛 + 작은 숯불 반짝임
      ctx.save();
      const glow = ctx.createRadialGradient(midX, 330, 20, midX, 280, 330);
      glow.addColorStop(0, 'rgba(255, 150, 60, 0.46)');
      glow.addColorStop(0.55, 'rgba(255, 120, 40, 0.18)');
      glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, CAKE_STAGE_H);
      const rnd = (n: number) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;
      const span = Math.min(W - 200, 560);
      for (let i = 0; i < 16; i++) {
        const bx = midX - span / 2 + rnd(i + 1) * span;
        const by = 352 + rnd(i + 21) * 30;
        const rad = 4 + rnd(i + 41) * 6;
        const eg = ctx.createRadialGradient(bx, by, 0.5, bx, by, rad * 1.8);
        eg.addColorStop(0, i % 2 === 0 ? 'rgba(255,214,120,0.95)' : 'rgba(255,140,70,0.85)');
        eg.addColorStop(0.45, i % 2 === 0 ? 'rgba(255,170,70,0.42)' : 'rgba(255,110,50,0.36)');
        eg.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(bx, by, rad * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (mode === 'cut') {
      // 커팅 — 앞쪽에 따뜻한 스포트라이트
      const spot = ctx.createRadialGradient(midX + 60, 220, 20, midX + 60, 220, 300);
      spot.addColorStop(0, 'rgba(255, 246, 214, 0.4)');
      spot.addColorStop(1, 'rgba(255, 246, 214, 0)');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, W, CAKE_STAGE_H);
    }

    ctx.save();
    ctx.translate(ox, oy);
    if (mode === 'oven') {
      drawCake(ctx, payload, CAKE_SIZE, { naked: true, plate: true, steam });
    } else if (mode === 'build') {
      drawCake(ctx, payload, CAKE_SIZE, { naked: true, plate: true, highlightLayer });
    } else if (mode === 'decorate') {
      drawCake(ctx, payload, CAKE_SIZE, { plate: true, placeHint });
    } else {
      drawCake(ctx, payload, CAKE_SIZE, {
        cut: true,
        plate: true,
        sparkle: cutProgress >= 0.98,
        cutProgress,
      });
    }
    ctx.restore();
  };

  // props 가 바뀌면 다시 그린다 (cut 모드가 아니면 진행률 1)
  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mode === 'cut') {
      if (reducedMotion) {
        cutRef.current = 1;
        paint(1);
        return;
      }
      cutRef.current = 0;
      const t0 = performance.now();
      const dur = 720;
      const loop = () => {
        const t = Math.min(1, (performance.now() - t0) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        cutRef.current = eased;
        paint(eased);
        if (t < 1) rafRef.current = requestAnimationFrame(loop);
        else rafRef.current = null;
      };
      paint(0);
      rafRef.current = requestAnimationFrame(loop);
    } else {
      cutRef.current = 1;
      paint(1);
    }
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, JSON.stringify(payload), highlightLayer, placeHint, steam, cutKey, reducedMotion, logicalW]);

  const toLogical = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const W = logicalWRef.current;
    const scale = Math.min(rect.width / W, rect.height / CAKE_STAGE_H);
    const dispW = W * scale;
    const dispH = CAKE_STAGE_H * scale;
    const left = rect.left + (rect.width - dispW) / 2;
    const top = rect.top + (rect.height - dispH) / 2;
    return { x: (clientX - left) / scale, y: (clientY - top) / scale };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pt = toLogical(e.clientX, e.clientY);
    if (!pt) return;
    const ox = (logicalWRef.current - CAKE_SIZE) / 2;
    const oy = 190 - CAKE_SIZE * 0.5;
    const localX = pt.x - ox;
    const localY = pt.y - oy;
    if (mode === 'decorate' && onPlaceAt) {
      const g = cakeGeom(CAKE_SIZE, payload.layers.length, { noPlate: false });
      const n = topNormOf(g, localX, localY);
      onPlaceAt(Math.max(-1, Math.min(1, n.x)), Math.max(-1, Math.min(1, n.y)), n.inside);
      return;
    }
    if (mode === 'build' && onSelectLayer) {
      const g = cakeGeom(CAKE_SIZE, payload.layers.length, { noPlate: false });
      const n = payload.layers.length;
      const layerH = g.bodyH / n;
      // 옆면 밴드나 윗면을 누르면 그 층을 고른다 (위층이 가장 높은 y)
      if (localY >= g.topCy - g.ry && localY <= g.bottomCy + g.ry) {
        const rel = localY - (g.bottomCy - g.bodyH);
        let idx = Math.floor(rel / layerH);
        if (localY <= g.topCy + g.ry * 0.2) idx = n - 1;
        idx = Math.max(0, Math.min(n - 1, idx));
        onSelectLayer(idx);
      }
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className="cake-stage-canvas"
      data-testid="cake-stage-canvas"
      data-mode={mode}
      data-logical-w={logicalW}
      data-logical-h={CAKE_STAGE_H}
      width={logicalW * 2}
      height={CAKE_STAGE_H * 2}
      onPointerDown={handlePointerDown}
      aria-label={
        mode === 'cut'
          ? '잘라 낸 케이크 단면'
          : mode === 'decorate'
            ? '케이크 윗면에 토핑을 올릴 수 있어요'
            : '층을 쌓는 케이크 작업대'
      }
    />
  );
}
