import { useEffect, useRef } from 'react';
import type { BakerWorkPayload } from '../domain/types';
import { drawCake, cakeGeom, topNormOf } from '../render/cake';
import { getImage } from '../assets';

export const CAKE_STAGE_W = 720;
export const CAKE_STAGE_H = 405;
const CAKE_SIZE = 405;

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

  // 그리기 함수 — props·커팅 진행률에 맞춰 캔버스를 다시 그린다
  const paint = (cutProgress: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CAKE_STAGE_W, CAKE_STAGE_H);

    // 3D 클레이 작업대 배경
    const bg = getImage('baker/bench-bg.jpg');
    if (bg && bg.width > 1) {
      const scale = Math.max(CAKE_STAGE_W / bg.width, CAKE_STAGE_H / bg.height);
      const w = bg.width * scale;
      const h = bg.height * scale;
      ctx.drawImage(bg, (CAKE_STAGE_W - w) / 2, (CAKE_STAGE_H - h) / 2, w, h);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, CAKE_STAGE_H);
      g.addColorStop(0, '#F7EBD8');
      g.addColorStop(1, '#EAD7BE');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, CAKE_STAGE_W, CAKE_STAGE_H);
    }
    // 은은한 밝은 안개 (부드러운 조명)
    const soft = ctx.createRadialGradient(360, 180, 30, 360, 200, 420);
    soft.addColorStop(0, 'rgba(255, 250, 238, 0.30)');
    soft.addColorStop(1, 'rgba(255, 250, 238, 0)');
    ctx.fillStyle = soft;
    ctx.fillRect(0, 0, CAKE_STAGE_W, CAKE_STAGE_H);

    const ox = (CAKE_STAGE_W - CAKE_SIZE) / 2;
    const oy = 190 - CAKE_SIZE * 0.5;

    if (mode === 'oven') {
      // 오븐 속 — 따뜻한 불빛 + 작은 숯불 반짝임
      ctx.save();
      const glow = ctx.createRadialGradient(360, 330, 20, 360, 280, 330);
      glow.addColorStop(0, 'rgba(255, 150, 60, 0.42)');
      glow.addColorStop(0.55, 'rgba(255, 120, 40, 0.16)');
      glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, CAKE_STAGE_W, CAKE_STAGE_H);
      const rnd = (n: number) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;
      for (let i = 0; i < 14; i++) {
        const bx = 120 + rnd(i + 1) * 480;
        const by = 352 + rnd(i + 21) * 28;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 190, 80, 0.7)' : 'rgba(255, 120, 50, 0.55)';
        ctx.beginPath();
        ctx.arc(bx, by, 3 + rnd(i + 41) * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (mode === 'cut') {
      // 커팅 — 앞쪽에 따뜻한 스포트라이트
      const spot = ctx.createRadialGradient(420, 220, 20, 420, 220, 300);
      spot.addColorStop(0, 'rgba(255, 246, 214, 0.42)');
      spot.addColorStop(1, 'rgba(255, 246, 214, 0)');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, CAKE_STAGE_W, CAKE_STAGE_H);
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
  }, [mode, JSON.stringify(payload), highlightLayer, placeHint, steam, cutKey, reducedMotion]);

  const toLogical = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const scale = Math.min(rect.width / CAKE_STAGE_W, rect.height / CAKE_STAGE_H);
    const dispW = CAKE_STAGE_W * scale;
    const dispH = CAKE_STAGE_H * scale;
    const left = rect.left + (rect.width - dispW) / 2;
    const top = rect.top + (rect.height - dispH) / 2;
    return { x: (clientX - left) / scale, y: (clientY - top) / scale };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pt = toLogical(e.clientX, e.clientY);
    if (!pt) return;
    const ox = (CAKE_STAGE_W - CAKE_SIZE) / 2;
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
      width={CAKE_STAGE_W * 2}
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
