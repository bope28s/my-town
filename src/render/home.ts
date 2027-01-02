/**
 * v2.4 (Phase 3 · 축 1) — 주인공의 집 그림(Canvas2D, 3D 클레이 톤).
 *
 *  · `renderHomeExteriorCanvas()` — 마을에 서는 집 외관(논리 360×340 · 발밑 y=300 · 창문·현관·굴뚝·문패 「우리 집」).
 *    가게 스프라이트와 같은 소프트 클레이 팔레트(크림 벽 · 갈색 들보 · 딥 그린 문 · 살구빛 지붕)로 그린다.
 *  · `renderHomeBedCanvas()` — 집 안 침대(논리 320×220). 가구 목록에 침대가 없어 집 그림이 직접 그린다.
 *  · `homeExteriorDataUrl()` · `homeBedDataUrl()` — DOM(집 화면)에서 쓰는 dataURL 캐시.
 *  · 에셋 파일을 새로 받지 않는다 — 오프라인·캐시 문제 없이 항상 같은 그림이 나온다.
 */
import { makeSurface, rrPath, linGrad, withShadow, dropEllipse, clayBlock, clayCircle, blockColors } from './canvas';
import { HOME_SPRITE } from '../data/home';

/** 집 외관 — 논리 360×340, 발밑(문 앞 바닥) y=300 */
export function renderHomeExteriorCanvas(): HTMLCanvasElement {
  const W = HOME_SPRITE.W;
  const H = HOME_SPRITE.H;
  const { canvas, ctx } = makeSurface(W, H, 2);
  const footY = HOME_SPRITE.GROUND_Y;
  const cx = W / 2;

  // 바닥 접지 그림자
  dropEllipse(ctx, cx, footY + 2, 132, 22, 0.3);

  // ── 굴뚝(지붕 뒤) ──
  clayBlock(ctx, 236, 46, 36, 70, 8, blockColors('#E8A98C', '#D98D70', '#B96B54', '#8E4E3E'), { shadow: 6 });
  clayBlock(ctx, 229, 38, 50, 16, 7, blockColors('#F0B79C', '#E09A7E', '#C47A60', '#8E4E3E'), { shadow: 4 });
  // 굴뚝 연기 — 아주 옅은 동그라미 두 개(정적)
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#FFFDF6';
  for (const [sx, sy, sr] of [
    [254, 26, 7],
    [264, 14, 9],
  ] as Array<[number, number, number]>) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // ── 지붕(살구빛 클레이) ──
  // 처마가 벽보다 살짝 넓게 — 둥근 삼각형 지붕
  withShadow(ctx, 12, 5, 'rgba(92,58,38,0.26)', () => {
    ctx.beginPath();
    ctx.moveTo(cx, 66);
    ctx.quadraticCurveTo(cx + 60, 92, 322, 162);
    ctx.quadraticCurveTo(326, 172, 312, 174);
    ctx.lineTo(48, 174);
    ctx.quadraticCurveTo(34, 172, 38, 162);
    ctx.quadraticCurveTo(cx - 60, 92, cx, 66);
    ctx.closePath();
    ctx.fillStyle = linGrad(ctx, 0, 66, 0, 174, [
      [0, '#F6B896'],
      [0.55, '#E7936F'],
      [1, '#D27C5C'],
    ]);
    ctx.fill();
  });
  // 지붕 능선 하이라이트
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 78, 112);
  ctx.quadraticCurveTo(cx - 40, 88, cx, 76);
  ctx.stroke();
  ctx.restore();
  // 지붕 아래 처마 그늘
  rrPath(ctx, 52, 170, 256, 10, 5);
  ctx.fillStyle = 'rgba(140,84,60,0.35)';
  ctx.fill();

  // ── 벽(크림 클레이 + 갈색 들보) ──
  clayBlock(ctx, 66, 170, 228, 130, 16, blockColors('#FFFBF0', '#FFF2DC', '#F2DDBF', '#B08A66'), { shadow: 8, strokeW: 2 });
  // 들보 — 위·아래 가로목 + 양쪽 세로목 + 가운데 세로목
  const beam = (x: number, y: number, w: number, h: number) => {
    rrPath(ctx, x, y, w, h, Math.min(w, h) / 2.2);
    ctx.fillStyle = linGrad(ctx, x, y, x, y + h, [
      [0, '#D7AE86'],
      [1, '#B98A5F'],
    ]);
    ctx.fill();
  };
  beam(66, 170, 228, 11);
  beam(66, 289, 228, 11);
  beam(66, 170, 12, 130);
  beam(282, 170, 12, 130);

  // ── 현관 문(딥 그린) ──
  clayBlock(ctx, 152, 216, 60, 84, 16, blockColors('#3F7C63', '#2C624C', '#204A39', '#173A2C'), { shadow: 7, strokeW: 2 });
  // 문 위 둥근 창
  clayCircle(ctx, 182, 238, 12, blockColors('#FFF3C4', '#FFE39A', '#F7C86A', '#B98A5F'), { shadow: 0, strokeW: 1.5 });
  // 문고리
  clayCircle(ctx, 202, 266, 5, blockColors('#FFE9A8', '#F2D28A', '#D4A85A', '#9C7A3F'), { shadow: 2 });
  // 현관 디딤돌
  clayBlock(ctx, 146, 298, 72, 12, 6, blockColors('#F2E7D2', '#E4D4B8', '#C9B293', '#A8906F'), { shadow: 4 });

  // ── 창문(동그란 창 + 다락 작은 창) — 저녁 불빛 자리(HOME_WINDOW_LIGHTS)와 같은 자리 ──
  const roundWin = (wx: number, wy: number, r: number) => {
    clayCircle(ctx, wx, wy, r, blockColors('#FFF6D6', '#FFE6A6', '#F8CD76', '#B98A5F'), { shadow: 3, strokeW: 2 });
    ctx.save();
    ctx.strokeStyle = 'rgba(185,138,95,0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(wx - r + 3, wy);
    ctx.lineTo(wx + r - 3, wy);
    ctx.moveTo(wx, wy - r + 3);
    ctx.lineTo(wx, wy + r - 3);
    ctx.stroke();
    ctx.restore();
  };
  roundWin(cx + 52, 232, 22); // 현관 오른쪽 동그란 창
  roundWin(cx - 30, 200, 13); // 다락 작은 창

  // 창 아래 꽃 상자
  clayBlock(ctx, cx + 24, 254, 56, 12, 5, blockColors('#D7AE86', '#B98A5F', '#96704A', '#7C5A3A'), { shadow: 3 });
  for (const [fx, col] of [
    [cx + 32, '#F4A6B8'],
    [cx + 44, '#FFD27A'],
    [cx + 56, '#F4A6B8'],
    [cx + 68, '#C9B3F2'],
  ] as Array<[number, string]>) {
    ctx.fillStyle = '#7FAE7A';
    ctx.beginPath();
    ctx.arc(fx, 251, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(fx, 247, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // ── 문패 「우리 집」 ──
  rrPath(ctx, cx - 42, 190, 84, 24, 10);
  ctx.fillStyle = 'rgba(255,251,240,0.96)';
  ctx.fill();
  ctx.strokeStyle = '#B98A5F';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '700 15px "Jua", "Noto Sans KR", sans-serif';
  ctx.fillStyle = '#443D33';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('우리 집', cx, 203);

  // 벽 아래 작은 화분 그림자 — 풀밭에 살짝 놓인 느낌
  dropEllipse(ctx, cx, footY, 150, 12, 0.12);

  return canvas;
}

/** 집 안 침대 — 논리 320×220 */
export function renderHomeBedCanvas(): HTMLCanvasElement {
  const W = 320;
  const H = 220;
  const { canvas, ctx } = makeSurface(W, H, 2);
  dropEllipse(ctx, 160, 200, 136, 16, 0.25);
  // 침대 다리
  clayBlock(ctx, 34, 178, 16, 26, 5, blockColors('#C99C6F', '#B08256', '#8E6540', '#725034'), { shadow: 3 });
  clayBlock(ctx, 270, 178, 16, 26, 5, blockColors('#C99C6F', '#B08256', '#8E6540', '#725034'), { shadow: 3 });
  // 머리판(왼쪽)
  clayBlock(ctx, 22, 46, 28, 150, 12, blockColors('#D7AE86', '#BE926A', '#9C744D', '#7C5A3A'), { shadow: 6 });
  // 매트리스 프레임
  clayBlock(ctx, 40, 142, 250, 48, 14, blockColors('#FFF7E6', '#F4E6CC', '#DCC7A5', '#A88A66'), { shadow: 6 });
  // 이불(딥 그린 + 크림 줄무늬)
  clayBlock(ctx, 118, 124, 168, 54, 16, blockColors('#4B8A70', '#34705A', '#255545', '#1B4034'), { shadow: 6, strokeW: 2 });
  ctx.save();
  for (let i = 0; i < 3; i++) {
    rrPath(ctx, 140 + i * 46, 130, 20, 42, 9);
    ctx.fillStyle = 'rgba(255,246,214,0.5)';
    ctx.fill();
  }
  ctx.restore();
  // 베개
  clayBlock(ctx, 54, 108, 74, 36, 16, blockColors('#FFFFFF', '#FFF6E4', '#EFE0C6', '#B99C78'), { shadow: 5, strokeW: 1.6 });
  // 별 무늬 하나
  ctx.fillStyle = 'rgba(244,196,122,0.9)';
  ctx.beginPath();
  ctx.arc(208, 150, 6, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

let exteriorUrl: string | null = null;
let bedUrl: string | null = null;
let deskUrl: string | null = null;

/** 집 책상 — 논리 300×200 (서랍 달린 나무 책상 + 공책·연필꽂이·작은 스탠드) */
export function renderHomeDeskCanvas(): HTMLCanvasElement {
  const W = 300;
  const H = 200;
  const { canvas, ctx } = makeSurface(W, H, 2);
  dropEllipse(ctx, 150, 186, 126, 13, 0.22);
  // 다리
  clayBlock(ctx, 34, 132, 16, 56, 5, blockColors('#C99C6F', '#B08256', '#8E6540', '#725034'), { shadow: 3 });
  clayBlock(ctx, 250, 132, 16, 56, 5, blockColors('#C99C6F', '#B08256', '#8E6540', '#725034'), { shadow: 3 });
  // 서랍통(오른쪽)
  clayBlock(ctx, 190, 108, 70, 44, 9, blockColors('#E7C79D', '#D7AE86', '#B98A5F', '#96704A'), { shadow: 5 });
  clayCircle(ctx, 225, 130, 5, blockColors('#FFE9A8', '#F2D28A', '#D4A85A', '#9C7A3F'), { shadow: 1 });
  // 상판
  clayBlock(ctx, 26, 86, 248, 26, 12, blockColors('#F3D6AE', '#E3BE93', '#C69C6F', '#A17B52'), { shadow: 6, strokeW: 2 });
  // 공책과 연필
  clayBlock(ctx, 58, 74, 74, 16, 6, blockColors('#FFFDF6', '#FFF6E0', '#EAD8B8', '#B99C78'), { shadow: 3 });
  ctx.save();
  ctx.strokeStyle = '#F4A6B8';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(146, 84);
  ctx.lineTo(182, 74);
  ctx.stroke();
  ctx.restore();
  // 연필꽂이
  clayBlock(ctx, 196, 58, 26, 30, 8, blockColors('#7FB59A', '#4F8C72', '#356655', '#265043'), { shadow: 3 });
  for (const [dx, col] of [[0, '#F4A6B8'], [8, '#FFD27A'], [15, '#9DBBD1']] as Array<[number, string]>) {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(208 + dx, 62);
    ctx.lineTo(206 + dx, 44);
    ctx.stroke();
    ctx.restore();
  }
  // 작은 스탠드 조명(왼쪽)
  clayBlock(ctx, 30, 62, 8, 28, 3, blockColors('#D9C39E', '#C2A77C', '#9E845C', '#7C6545'), { shadow: 2 });
  clayBlock(ctx, 14, 38, 44, 28, 12, blockColors('#FFF3C4', '#FFE39A', '#F7C86A', '#B98A5F'), { shadow: 4 });
  return canvas;
}

/** 집 외관 그림 dataURL (DOM 집 화면 · 미리보기용) */
export function homeExteriorDataUrl(): string {
  if (!exteriorUrl) exteriorUrl = renderHomeExteriorCanvas().toDataURL('image/png');
  return exteriorUrl;
}

/** 집 침대 그림 dataURL */
export function homeBedDataUrl(): string {
  if (!bedUrl) bedUrl = renderHomeBedCanvas().toDataURL('image/png');
  return bedUrl;
}

/** 집 책상 그림 dataURL */
export function homeDeskDataUrl(): string {
  if (!deskUrl) deskUrl = renderHomeDeskCanvas().toDataURL('image/png');
  return deskUrl;
}
