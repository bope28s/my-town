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
  stargazer: '#7E78C8',
  firefighter: '#D99A8A',
  teacher: '#E0B665',
  hotelier: '#4FB3A8',
};

export function jobAccent(jobId: string): string {
  return JOB_ACCENT[jobId] ?? '#A8BCA1';
}

/** 말풍선 기본 글자 크기(월드 단위) — 화면 표시 크기는 bubbleScreenScale(S) 를 곱한다 */
export const BUBBLE_FONT_SIZE = 18;
/** 전체 보기에서도 말풍선 글씨가 화면에서 14px 이상 보이도록 최소 배율을 보장한다 */
export const BUBBLE_MIN_SCREEN_SCALE = 14 / BUBBLE_FONT_SIZE;
export function bubbleScreenScale(mapScale: number): number {
  return Math.max(BUBBLE_MIN_SCREEN_SCALE, Math.min(0.95, mapScale * 1.55));
}

// ── 가게 건물 스프라이트 (제빵사·플로리스트·수의사·패션디자이너) ──
const shopCache = new Map<string, HTMLCanvasElement>();
export const SHOP_SPRITE = { W: 554, H: 620, GROUND_Y: 520 };
export const BAKERY_SPRITE = SHOP_SPRITE;

/** 부지/건물 표준 크기 — 달콤 베이커리(0.5)와 빈 부지(0.52)의 비율을 통일.
 *  여기 캔버스들은 makeSurface(..., 2)로 그린 DPR 2 해상도(2배 픽셀)라 Pixi 텍스처도 2배 픽셀로 읽힌다 →
 *  스프라이트 배율에 `SCALE / TEX_DPR`을 넣어야 월드 크기가 설계값과 같아진다.
 *   · 가게 554×620 × 0.5 = 277×310  (지붕 꼭대기 y−252, 바닥 y+12, 좌우 ±131)
 *   · 빈 부지 360×332 × 0.52 = 187×173, 배지 190×46 × 0.86 = 163×40, 이름표 176×40 × 0.8 = 141×32 */
// 라운드4: 전체 보기·기본 보기에서 가게가 더 또렷하게 보이도록 0.5 → 0.56 (310×347 월드 px, 부지 겹침 없음)
export const BAKERY_SCALE = 0.56;
export const PLOT_SCALE = 0.52;
export const TEX_DPR = 2;
/** 가게 그림이 실제로 차지하는 월드 영역(발밑 기준점 대비): 좌우 ±HALF_W, 지붕 꼭대기 −ROOF_TOP, 바닥 +FOOT */
export const SHOP_FOOTPRINT = { HALF_W: 144, ROOF_TOP: 282, FOOT: 14 } as const;
/** 빈 부지 표시(그림 + 배지 + 이름표)의 최대 범위(발밑 기준점 대비): 좌우 ±HALF_W, 위 −TOP, 아래 +BOTTOM */
// 라운드12: 빈터 표지판 스프라이트(360×0.52 → ±94)와 이름 배지가 전체 보기 좌우 가장자리에서 잘리지 않게 여유를 둔다
export const PLOT_FOOTPRINT = { HALF_W: 100, TOP: 182, BOTTOM: 40 } as const;

/** 간판 글씨를 보드 폭에 맞게 1~2줄로 나눈다 (띄어쓰기 우선, 한 단어가 길면 글자 수로 고르게 분할) */
function layoutSignLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 2): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const fits = (s: string) => ctx.measureText(s).width <= maxWidth;
  if (fits(clean)) return [clean];
  const words = clean.split(' ');
  if (maxLines >= 2 && words.length > 1) {
    // 단어 경계에서 두 줄로 나누는 모든 경우 중 가장 균형 잡힌 분할
    let best: string[] | null = null;
    let bestScore = Infinity;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      const wa = ctx.measureText(a).width;
      const wb = ctx.measureText(b).width;
      if (wa <= maxWidth && wb <= maxWidth) {
        const score = Math.abs(wa - wb);
        if (score < bestScore) {
          bestScore = score;
          best = [a, b];
        }
      }
    }
    if (best) return best;
  }
  // 글자 단위로 고르게 나눈다
  const chars = [...clean.replace(/ /g, '')];
  const per = Math.ceil(chars.length / maxLines);
  const out: string[] = [];
  for (let i = 0; i < maxLines; i++) out.push(chars.slice(i * per, (i + 1) * per).join(''));
  return out.filter(Boolean);
}

/**
 * 처마에 매달린 나무 간판(명판)의 네 모서리 — bakery.png 554×560 좌표계 실측.
 *  TL → TR → BR → BL: 오른쪽이 살짝 높고 짧아지는 원근 사다리꼴(2:1 아이소메트릭 지붕 기울기와 평행).
 */
export const BAKERY_SIGN_QUAD: Array<[number, number]> = [
  [101.0, 200.2],
  [158.4, 188.6],
  [157.9, 225.4],
  [101.0, 240.2],
];
export const BAKERY_SIGN = { cx: 129.6, cy: 213.6, w: 57.4, h: 39.2 };

export interface ShopSpriteDef {
  img: string;
  signQuad: Array<[number, number]>;
  defaultName: string;
}

/** 직업별 가게 건물 그림과 처마 간판면 (554×560 논리 좌표) */
export const SHOP_SPRITES: Record<string, ShopSpriteDef> = {
  baker: { img: 'img/bakery.png', signQuad: BAKERY_SIGN_QUAD, defaultName: '달콤 베이커리' },
  // 2026-12-23: 세 건물을 서로 다른 형태(유리 온실 · 아치 클리닉 · 2층 망사르드 살롱)로 새로 그렸고,
  // 각 건물의 빈 나무 명판 위치를 실측해 간판면을 다시 잡았다. 명판이 거의 정사각형이라
  // 기존 제빵사 간판(57×39, 가로세로 1.46)처럼 글씨가 뚜렷하게 읽히도록 
  // 명판 중심에 맞춰 가로로 넓은(80×48 안팎) 간판면을 얹는다.
  florist: {
    img: 'img/shop-florist.png',
    signQuad: [[284.6, 289.3], [364.6, 289.3], [364.6, 337.3], [284.6, 337.3]],
    defaultName: '꽃송이 꽃집',
  },
  vet: {
    img: 'img/shop-vet.png',
    signQuad: [[36.7, 281.8], [116.7, 281.8], [116.7, 329.8], [36.7, 329.8]],
    defaultName: '몽글 동물병원',
  },
  fashion: {
    img: 'img/shop-fashion.png',
    signQuad: [[35.5, 201], [111.5, 201], [111.5, 247], [35.5, 247]],
    defaultName: '반짝 부티크',
  },
  // 2026-12-25 재디자인: 세 건물 외관을 완전히 새 실루엣으로 다시 생성(빵집과 다른 아틀리에·아치 연주홀·잡초 없는 농장)하고
  // 각 건물의 빈 나무 명판 위치를 554×560 논리 좌표에서 다시 실측했다(06b 확대컷에서 간판 글씨 확인).
  // 예술가 아뜰리에 — 문 위 왼쪽 벽면에 두 고리로 매달린 가로로 긴 나무 명판
  artist: {
    img: 'img/shop-artist.png',
    signQuad: [[113, 330], [182, 327], [182, 356], [113, 359]],
    defaultName: '알록 화실',
  },
  // 농부 햇살 농장 — 문 왼쪽에 비스듬히 매달린 나무 명판(오른쪽이 높은 사다리꼴)
  farmer: {
    img: 'img/shop-farmer.png',
    signQuad: [[27, 338], [66, 329], [66, 355], [27, 365]],
    defaultName: '햇살 농장',
  },
  // 작곡가 별빛 음악실 — 발코니 아치문 위 두 고리에 매달린 나무 명판
  composer: {
    img: 'img/shop-composer.png',
    signQuad: [[197, 225], [264, 223], [264, 256], [197, 258]],
    defaultName: '별빛 음악실',
  },
  // 신규 직업 ① 별지기 별빛 천문대 — 문 왼쪽 기둥에 매달린 작은 나무 명판을 실측(554×560 논리 좌표: png 401×560 을 x +76.5 로 놓는다)
  stargazer: {
    img: 'img/shop-stargazer.png',
    signQuad: [[163, 303], [204, 302], [204, 338], [163, 340]],
    defaultName: '별빛 천문대',
  },
  // 신규 직업 ② 교사 무지개 학교 — 문 왼쪽 벽에 브래킷으로 매단 빈 나무 간판을 실측(554×560 논리 좌표: png 542×560 을 x +6 으로 놓는다)
  teacher: {
    img: 'img/shop-teacher.png',
    signQuad: [[25, 389], [75, 387], [75, 431], [25, 432]],
    defaultName: '무지개 학교',
  },
  // 신규 직업 ③ 호텔리어 구름 호텔 — 문 왼쪽 벽에 황금 브래킷으로 매단 빈 나무 간판을 실측(554×560 논리 좌표: png 418×560 을 x +68 로 놓는다)
  hotelier: {
    img: 'img/shop-hotelier.png',
    signQuad: [[87, 409], [112, 407], [113, 437], [86, 436]],
    defaultName: '구름 호텔',
  },
};

/** 4점 대응(p[0..3] → q[0..3]) 호모그래피 3×3(마지막 1)의 앞 8개 계수 */
function homography(p: Array<[number, number]>, q: Array<[number, number]>): number[] {
  const A: number[][] = [];
  const B: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = p[i];
    const [u, v] = q[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    B.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    B.push(v);
  }
  // 가우스 소거
  const n = 8;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    [B[c], B[piv]] = [B[piv], B[c]];
    const d = A[c][c] || 1e-9;
    for (let j = c; j < n; j++) A[c][j] /= d;
    B[c] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c];
      if (!f) continue;
      for (let j = c; j < n; j++) A[r][j] -= f * A[c][j];
      B[r] -= f * B[c];
    }
  }
  return B;
}

/** src 를 사각형 quad 로 원근(호모그래피) 워프해 그린다 */
function drawQuadWarp(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  quad: Array<[number, number]>,
  scale = 2,
): void {
  const xs = quad.map((q) => q[0]);
  const ys = quad.map((q) => q[1]);
  const minX = Math.floor(Math.min(...xs)) - 1;
  const maxX = Math.ceil(Math.max(...xs)) + 1;
  const minY = Math.floor(Math.min(...ys)) - 1;
  const maxY = Math.ceil(Math.max(...ys)) + 1;
  const W = Math.max(1, Math.round((maxX - minX) * scale));
  const H = Math.max(1, Math.round((maxY - minY) * scale));
  const sc = src.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const sd = sc.getImageData(0, 0, src.width, src.height).data;
  const SW = src.width;
  const SH = src.height;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c2 = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const out = c2.createImageData(W, H);
  const od = out.data;
  const M = homography(quad, [
    [0, 0],
    [SW - 1, 0],
    [SW - 1, SH - 1],
    [0, SH - 1],
  ]);
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const X = minX + (px + 0.5) / scale;
      const Y = minY + (py + 0.5) / scale;
      const den = M[6] * X + M[7] * Y + 1;
      const u = (M[0] * X + M[1] * Y + M[2]) / den;
      const v = (M[3] * X + M[4] * Y + M[5]) / den;
      if (u < -0.5 || u > SW - 0.5 || v < -0.5 || v > SH - 0.5) continue;
      const uc = Math.max(0, Math.min(SW - 1.001, u));
      const vc = Math.max(0, Math.min(SH - 1.001, v));
      const x0 = Math.floor(uc);
      const y0 = Math.floor(vc);
      const fx = uc - x0;
      const fy = vc - y0;
      const i00 = (y0 * SW + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + SW * 4;
      const i11 = i01 + 4;
      const o = (py * W + px) * 4;
      for (let k = 0; k < 4; k++) {
        const a = sd[i00 + k] * (1 - fx) + sd[i10 + k] * fx;
        const b = sd[i01 + k] * (1 - fx) + sd[i11 + k] * fx;
        od[o + k] = Math.round(a * (1 - fy) + b * fy);
      }
    }
  }
  c2.putImageData(out, 0, 0);
  ctx.drawImage(cv, minX, minY, maxX - minX, maxY - minY);
}

const signBoardCache = new Map<string, HTMLCanvasElement>();

/** 밝은 크림 목재 명판 + 3D 나무 프레임 + 입체 글씨 (원본 간판면용 소스 캔버스) */
function makeSignBoard(text: string, fallback = '달콤 베이커리', aspect = 384 / 254): HTMLCanvasElement {
  const clean = (text || '').replace(/\s+/g, ' ').trim() || fallback;
  const ratio = Math.max(0.9, Math.min(2.2, aspect));
  const key = `${clean}|${fallback}|${ratio.toFixed(3)}`;
  const hit = signBoardCache.get(key);
  if (hit) return hit;
  const SW = 384;
  const SH = Math.max(150, Math.round(SW / ratio));
  const s = makeSurface(SW, SH, 2);
  const c = s.ctx;

  // 1) 나무 프레임(바깥 테두리) — 두꺼운 목재 베벨
  const frame = 24;
  rrPath(c, 2, 2, SW - 4, SH - 4, 30);
  c.fillStyle = linGrad(c, 0, 0, SW, SH, [
    [0, '#D8A56C'],
    [0.35, '#C08A55'],
    [0.75, '#9C6A3E'],
    [1, '#7C4F2B'],
  ]);
  c.fill();

  // 프레임 상단 하이라이트(빛 받는 윗면) / 하단 그늘
  c.save();
  rrPath(c, 2, 2, SW - 4, SH - 4, 30);
  c.clip();
  c.strokeStyle = 'rgba(255, 228, 184, 0.85)';
  c.lineWidth = 5;
  rrPath(c, 5, 5, SW - 10, SH - 10, 28);
  c.stroke();
  c.strokeStyle = 'rgba(70, 40, 18, 0.55)';
  c.lineWidth = 6;
  rrPath(c, 2, 2, SW - 4, SH - 4, 30);
  c.stroke();
  // 나무결
  c.strokeStyle = 'rgba(110, 66, 30, 0.22)';
  c.lineWidth = 1.6;
  for (let i = 0; i < 5; i++) {
    const gy = 10 + i * 52;
    c.beginPath();
    c.moveTo(0, gy);
    c.bezierCurveTo(SW * 0.3, gy - 4, SW * 0.7, gy + 4, SW, gy);
    c.stroke();
  }
  c.restore();

  // 2) 안쪽 크림 명판 (오목하게 들어간 판)
  const ix = frame;
  const iy = frame;
  const iw = SW - frame * 2;
  const ih = SH - frame * 2;
  c.save();
  rrPath(c, ix, iy, iw, ih, 16);
  c.clip();
  // 판 위쪽 안쪽 그림자 (프레임이 드리우는 그늘)
  c.fillStyle = linGrad(c, 0, iy, 0, iy + ih, [
    [0, '#D9B075'],
    [0.06, '#F3DDAF'],
    [0.16, '#FFF5DE'],
    [0.5, '#FCEFCB'],
    [0.86, '#F1D9A8'],
    [1, '#DDBE88'],
  ]);
  c.fillRect(ix, iy, iw, ih);
  // 따뜻한 목재 가로 결
  c.strokeStyle = 'rgba(178, 130, 74, 0.22)';
  c.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const gy = iy + 16 + i * (ih / 6);
    c.beginPath();
    c.moveTo(ix + 6, gy);
    c.bezierCurveTo(ix + iw * 0.3, gy - 3, ix + iw * 0.7, gy + 3, ix + iw - 6, gy);
    c.stroke();
  }
  // 은은한 모서리 비네트
  const vg = c.createRadialGradient(SW / 2, SH / 2, ih * 0.3, SW / 2, SH / 2, SW * 0.62);
  vg.addColorStop(0, 'rgba(120, 80, 40, 0)');
  vg.addColorStop(1, 'rgba(120, 80, 40, 0.16)');
  c.fillStyle = vg;
  c.fillRect(ix, iy, iw, ih);
  c.restore();
  // 안쪽 베벨 선
  rrPath(c, ix, iy, iw, ih, 16);
  c.strokeStyle = 'rgba(110, 66, 30, 0.65)';
  c.lineWidth = 2.4;
  c.stroke();
  rrPath(c, ix + 3, iy + 3, iw - 6, ih - 6, 13);
  c.strokeStyle = 'rgba(255, 236, 200, 0.55)';
  c.lineWidth = 1.6;
  c.stroke();

  // 모서리 장식 못 4개 (황동)
  for (const [nx, ny] of [
    [frame * 0.55, frame * 0.55],
    [SW - frame * 0.55, frame * 0.55],
    [frame * 0.55, SH - frame * 0.55],
    [SW - frame * 0.55, SH - frame * 0.55],
  ] as Array<[number, number]>) {
    c.beginPath();
    c.arc(nx, ny, 5.2, 0, Math.PI * 2);
    c.fillStyle = '#E7C27E';
    c.fill();
    c.strokeStyle = 'rgba(90, 55, 24, 0.7)';
    c.lineWidth = 1.6;
    c.stroke();
    c.beginPath();
    c.arc(nx - 1.3, ny - 1.3, 1.7, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255, 245, 214, 0.9)';
    c.fill();
  }

  // 3) 굵고 진한 갈색 가게 이름 — 판 안에 꽉 차게 자동 크기, 살짝 도톰한 음각+하이라이트
  const innerW = iw - 36;
  const innerH = ih - 30;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let lines: string[] = [clean];
  let fontSize = 78;
  for (; fontSize >= 30; fontSize -= 2) {
    c.font = `${fontSize}px ${UI_FONT}`;
    lines = layoutSignLines(c, clean, innerW, 2);
    const widest = Math.max(...lines.map((l) => c.measureText(l).width), 0);
    if (lines.length <= 2 && widest <= innerW && lines.length * fontSize * 1.04 <= innerH) break;
  }
  const lineH = fontSize * 1.04;
  const startY = SH / 2 - 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => {
    const y = startY + i * lineH;
    // 아래쪽 밝은 하이라이트(새겨진 듯한 입체감)
    c.fillStyle = 'rgba(255, 244, 220, 0.85)';
    c.fillText(line, SW / 2, y + 3.2);
    // 본 글씨
    c.fillStyle = '#3D2412';
    c.fillText(line, SW / 2, y);
  });
  signBoardCache.set(key, s.canvas);
  return s.canvas;
}

function drawShopSign(ctx: CanvasRenderingContext2D, text: string, quad: Array<[number, number]> = BAKERY_SIGN_QUAD, fallback = '달콤 베이커리'): void {
  // 1) 처마·벽에 드리우는 부드러운 그림자
  ctx.save();
  ctx.shadowColor = 'rgba(52, 32, 16, 0.45)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetX = 1.5;
  ctx.shadowOffsetY = 3.5;
  ctx.beginPath();
  ctx.moveTo(quad[0][0], quad[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(quad[i][0], quad[i][1]);
  ctx.closePath();
  ctx.fillStyle = '#5A3A1E';
  ctx.fill();
  ctx.restore();

  // 2) 원근 사다리꼴에 맞춰 명판을 입체 워프해 얹는다 (보드 캔버스 비율을 대상 사다리꼴에 맞춰 글씨가 찌그러지지 않게)
  const quadW = (Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]) + Math.hypot(quad[2][0] - quad[3][0], quad[2][1] - quad[3][1])) / 2;
  const quadH = (Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]) + Math.hypot(quad[2][0] - quad[1][0], quad[2][1] - quad[1][1])) / 2;
  const board = makeSignBoard(text, fallback, quadW / Math.max(1, quadH));
  // 미리 출력 해상도에 가깝게 다운샘플(고품질 필터)한 뒤 워프 — 점 샘플링 에일리어싱 방지
  const qw = Math.max(...quad.map((q) => q[0])) - Math.min(...quad.map((q) => q[0]));
  const preW = Math.round(qw * 4.2);
  const preH = Math.max(1, Math.round(preW * (board.height / board.width)));
  const pre = document.createElement('canvas');
  pre.width = preW;
  pre.height = preH;
  const pctx = pre.getContext('2d') as CanvasRenderingContext2D;
  pctx.imageSmoothingEnabled = true;
  pctx.imageSmoothingQuality = 'high';
  pctx.drawImage(board, 0, 0, preW, preH);
  drawQuadWarp(ctx, pre, quad, 4);
}

// ── 마을 지도용 간판 라벨 (직업 아이콘 + 가게 이름) ───────────────────
// 지도 배율과 별개로 화면 크기를 최소/최대 범위로 유지해, 멀리서도 가게 종류와 이름을 읽을 수 있다.
export interface SignLabelSprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}
const signLabelCache = new Map<string, SignLabelSprite>();

/** 간판 라벨 — variant 'full' 은 직업 아이콘 + 가게 이름 알약, 'icon' 은 전체 보기용 작은 원형 직업 아이콘 */
export function getShopSignLabel(jobId: string, signText: string, variant: 'full' | 'icon' = 'full'): SignLabelSprite {
  const spec = SHOP_SPRITES[jobId] ?? SHOP_SPRITES.baker;
  const clean = (signText || '').replace(/\s+/g, ' ').trim() || spec.defaultName;
  const key = `${variant}|${jobId}|${clean}`;
  const hit = signLabelCache.get(key);
  if (hit) return hit;
  const accent = jobAccent(jobId);
  const glyph = JOB_GLYPH[jobId] ?? JOB_GLYPH.florist;

  if (variant === 'icon') {
    const D = 52;
    const { canvas, ctx } = makeSurface(D, D, 2);
    withShadow(ctx, 6, 2.5, 'rgba(40,35,25,0.28)', () => {
      ctx.beginPath();
      ctx.arc(D / 2, D / 2, D / 2 - 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,253,248,0.98)';
      ctx.fill();
    });
    ctx.beginPath();
    ctx.arc(D / 2, D / 2, D / 2 - 6, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(D / 2, D / 2, 14, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.26;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(D / 2 - 8.6, D / 2 - 8.6);
    ctx.scale(0.72, 0.72);
    ctx.strokeStyle = '#4A3B31';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(glyph));
    ctx.restore();
    const sprite = { canvas, w: D, h: D };
    signLabelCache.set(key, sprite);
    return sprite;
  }

  const measure = makeSurface(10, 10, 1).ctx;
  const maxTextW = 176;
  let fontSize = 23;
  let lines: string[] = [clean];
  for (; fontSize >= 16; fontSize -= 1) {
    measure.font = `${fontSize}px ${UI_FONT}`;
    lines = layoutSignLines(measure, clean, maxTextW, 2);
    const widest = Math.max(...lines.map((l) => measure.measureText(l).width), 0);
    if (lines.length <= 2 && widest <= maxTextW && lines.length * fontSize * 1.14 <= 50) break;
  }
  // 아직도 폭을 넘으면(아주 긴 이름) 글자를 줄여 말줄임표로 마무리한다 — 뭉개지지 않게
  measure.font = `${fontSize}px ${UI_FONT}`;
  lines = lines.slice(0, 2).map((l) => {
    if (measure.measureText(l).width <= maxTextW) return l;
    let s = l;
    while (s.length > 1 && measure.measureText(s + '…').width > maxTextW) s = s.slice(0, -1);
    return s + '…';
  });
  const lineH = Math.round(fontSize * 1.14);
  const iconD = 28;
  const gap = 7;
  const padX = 10;
  const padY = 7;
  const textW = Math.max(...lines.map((l) => measure.measureText(l).width), 0);
  const W = Math.ceil(padX * 2 + iconD + gap + textW);
  const H = Math.max(40, lines.length * lineH + padY * 2);
  const { canvas, ctx } = makeSurface(W, H, 2);
  const r = Math.min(16, H / 2 - 2);
  withShadow(ctx, 6, 2.5, 'rgba(40,35,25,0.26)', () => {
    rrPath(ctx, 2, 2, W - 4, H - 4, r);
    ctx.fillStyle = 'rgba(255,253,248,0.97)';
    ctx.fill();
  });
  rrPath(ctx, 2, 2, W - 4, H - 4, r);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  const ix = padX + iconD / 2;
  const iy = H / 2;
  ctx.beginPath();
  ctx.arc(ix, iy, iconD / 2, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.26;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(ix - 8.4, iy - 8.4);
  ctx.scale(0.7, 0.7);
  ctx.strokeStyle = '#4A3B31';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(glyph));
  ctx.restore();
  ctx.font = `${fontSize}px ${UI_FONT}`;
  ctx.fillStyle = '#3D2B1E';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const tx = padX + iconD + gap;
  const startY = H / 2 - ((lines.length - 1) * lineH) / 2 + 1;
  lines.forEach((line, i) => ctx.fillText(line, tx, startY + i * lineH));
  const sprite = { canvas, w: W, h: H };
  signLabelCache.set(key, sprite);
  return sprite;
}

/** 간판만 따로 그린 투명 오버레이 캔버스(554×620) — 이웃 가게에 가리지 않도록 건물 위 레이어에 얹는다 */
const signOverlayCache = new Map<string, HTMLCanvasElement>();
export function getShopSignOverlay(jobId: string, signText: string): HTMLCanvasElement {
  const spec = SHOP_SPRITES[jobId] ?? SHOP_SPRITES.baker;
  const key = `${jobId}|${signText}`;
  const hit = signOverlayCache.get(key);
  if (hit) return hit;
  const { canvas, ctx } = makeSurface(SHOP_SPRITE.W, SHOP_SPRITE.H, 2);
  drawShopSign(ctx, signText, spec.signQuad, spec.defaultName);
  signOverlayCache.set(key, canvas);
  return canvas;
}

export function getShopSprite(jobId: string, facade: { roofColor: string; signText: string; awningColor: string }): HTMLCanvasElement {
  const spec = SHOP_SPRITES[jobId] ?? SHOP_SPRITES.baker;
  const key = `${jobId}|${facade.signText}`;
  const hit = shopCache.get(key);
  if (hit) return hit;
  const { canvas, ctx } = makeSurface(SHOP_SPRITE.W, SHOP_SPRITE.H, 2);
  const size = assetSize(spec.img);
  if (size.w > 1) {
    // 554×560 논리 박스 안에 비율을 지켜 아래쪽 정렬 (제빵사 건물과 같은 기준점)
    const scale = Math.min(554 / size.w, 560 / size.h);
    const w = size.w * scale;
    const h = size.h * scale;
    ctx.drawImage(getImage(spec.img), (554 - w) / 2, 560 - h, w, h);
  }
  drawShopSign(ctx, facade.signText, spec.signQuad, spec.defaultName);
  shopCache.set(key, canvas);
  return canvas;
}

export function getBakerySprite(facade: { roofColor: string; signText: string; awningColor: string }): HTMLCanvasElement {
  return getShopSprite('baker', facade);
}

// ── 가게 지면 접지 그림자 (7개 건물 공통) ────────────────────────────────────
const groundShadowCache = new Map<string, HTMLCanvasElement>();

/**
 * 건물 스프라이트의 실제 밑단 실루엣(알파)에서 지면 접지 그림자를 만든다.
 *  · 밑단 앰비언트 오클루전: 각 열의 맨 아래 픽셀(yBot) 밑으로 짧고 짙은 띠(끝은 부드럽게 사라짐)
 *  · 방향성 그림자: 빛이 왼쪽 위 → 오른쪽 아래로, 밑단 곡선을 (dx, dy)만큼 민 부드러운 그림자 3겹
 * 캔버스는 건물 스프라이트와 같은 554×620 논리 좌표(GROUND_Y=520)라 같은 anchor·scale 로 얹으면
 * 건물 밑단 모양 그대로 지면에 그림자가 깔린다.
 */
export function getShopGroundShadow(jobId: string): HTMLCanvasElement {
  const hit = groundShadowCache.get(jobId);
  if (hit) return hit;
  const W = SHOP_SPRITE.W;
  const H = SHOP_SPRITE.H;
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const octx = out.getContext('2d') as CanvasRenderingContext2D | null;
  const spec = SHOP_SPRITES[jobId] ?? SHOP_SPRITES.baker;
  const size = assetSize(spec.img);
  if (!octx || size.w <= 1) return out;

  // 1) getShopSprite 와 똑같은 배치(554×560 박스, 아래 맞춤)로 알파 실루엣을 읽는다
  const tmp = document.createElement('canvas');
  tmp.width = W;
  tmp.height = H;
  const tctx = tmp.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const fit = Math.min(554 / size.w, 560 / size.h);
  const dw = size.w * fit;
  const dh = size.h * fit;
  tctx.drawImage(getImage(spec.img), (554 - dw) / 2, 560 - dh, dw, dh);
  let data: Uint8ClampedArray;
  try {
    data = tctx.getImageData(0, 0, W, H).data;
  } catch {
    return out;
  }

  // 2) 열마다 건물의 맨 아래 픽셀(yBot)
  const yBot = new Int16Array(W).fill(-1);
  for (let x = 0; x < W; x++) {
    for (let y = H - 1; y >= 0; y--) {
      if (data[(y * W + x) * 4 + 3] >= 128) {
        yBot[x] = y;
        break;
      }
    }
  }
  let xa = -1;
  let xb = -1;
  for (let x = 0; x < W; x++) {
    if (yBot[x] >= 0) {
      if (xa < 0) xa = x;
      xb = x;
    }
  }
  if (xa < 0 || xb - xa < 40) return out;

  // 빈 열(문틈·장식 사이)은 이웃 값으로 채우고, 7px 이동평균으로 밑단 곡선을 다듬는다
  const curve = new Float32Array(W);
  let prev = -1;
  for (let x = xa; x <= xb; x++) {
    if (yBot[x] >= 0) prev = yBot[x];
    curve[x] = prev >= 0 ? prev : 0;
  }
  let nxt = -1;
  for (let x = xb; x >= xa; x--) {
    if (yBot[x] >= 0) nxt = yBot[x];
    if (curve[x] === 0) curve[x] = nxt;
  }
  const ys = new Float32Array(W);
  for (let x = xa; x <= xb; x++) {
    let s = 0;
    for (let k = -3; k <= 3; k++) s += curve[Math.min(xb, Math.max(xa, x + k))];
    ys[x] = s / 7;
  }

  // 3) 그림자 색 — 따뜻한 짙은 흙색. 층을 겹칠수록 밑단이 짙어진다.
  const SH = (a: number) => `rgba(44, 36, 26, ${a})`;

  /** 저해상도 캔버스에 도형을 그린 뒤 늘여 그려 부드러운 블러(≈ blur px)를 만든다 — 모든 브라우저 공통 */
  const paintSoft = (ds: number, draw: (c: CanvasRenderingContext2D) => void) => {
    const sc = document.createElement('canvas');
    sc.width = Math.ceil(W / ds);
    sc.height = Math.ceil(H / ds);
    const sctx = sc.getContext('2d') as CanvasRenderingContext2D;
    sctx.scale(1 / ds, 1 / ds);
    draw(sctx);
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(sc, 0, 0, W, H);
  };

  /** 밑단 앰비언트 오클루전: yBot 아래 thick px 띠 */
  const paintAmbient = (thick: number, alpha: number, blur: number) => {
    paintSoft(blur, (c) => {
      const g = c.createLinearGradient(xa, 0, xb, 0);
      g.addColorStop(0, 'rgba(44, 36, 26, 0)');
      g.addColorStop(0.045, SH(alpha));
      g.addColorStop(0.955, SH(alpha));
      g.addColorStop(1, 'rgba(44, 36, 26, 0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(xa, ys[xa] - 2);
      for (let x = xa + 1; x <= xb; x++) c.lineTo(x, ys[x] - 2);
      for (let x = xb; x >= xa; x--) c.lineTo(x, ys[x] + thick);
      c.closePath();
      c.fill();
    });
  };

  /** 방향성 그림자: 밑단 곡선을 오른쪽 아래로 (dx, dy)만큼 민 띠 */
  const paintDirectional = (dx: number, dy: number, alpha: number, blur: number) => {
    paintSoft(blur, (c) => {
      const xr = Math.min(W - 1, xb + dx);
      const g = c.createLinearGradient(xa, 0, xr, 0);
      g.addColorStop(0, 'rgba(44, 36, 26, 0)');
      g.addColorStop(0.05, SH(alpha));
      g.addColorStop(0.7, SH(alpha));
      g.addColorStop(1, 'rgba(44, 36, 26, 0)');
      c.fillStyle = g;
      c.beginPath();
      // 윗변: 건물 밑단 곡선 → 오른쪽 모서리 밖으로 수평 연장
      c.moveTo(xa, ys[xa] - 1);
      for (let x = xa + 1; x <= xb; x++) c.lineTo(x, ys[x] - 1);
      c.lineTo(xr, ys[xb] - 1);
      // 아랫변: (x - dx) 열의 밑단 + dy — 오른쪽으로 갈수록 밑단을 따라 내려간다
      for (let x = xr; x >= xa; x--) {
        const sx = Math.min(xb, Math.max(xa, x - dx));
        c.lineTo(x, ys[sx] + dy);
      }
      c.closePath();
      c.fill();
    });
  };

  // 먼 그림자 → 가까운 그림자 → 접지 AO 순서로 겹쳐 쌓는다
  paintDirectional(34, 15, 0.1, 8); // 아주 부드러운 먼 그림자(오른쪽 아래로 길게)
  paintDirectional(20, 9, 0.16, 5); // 중간 방향성 그림자
  paintDirectional(9, 4, 0.22, 3); // 밑단에 붙은 짧은 방향성 그림자
  paintAmbient(17, 0.2, 4); // 넓게 퍼지는 접지 AO
  paintAmbient(9, 0.34, 2); // 밑단에 짙게 붙는 핵심 접지 그림자
  paintAmbient(4, 0.3, 1); // 맨 밑단 짙은 접점

  groundShadowCache.set(jobId, out);
  return out;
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

// ── 빈 부지 작은 직업 상징 + 해금 조건 배지 (v0.3, 항상 표시) ──
const JOB_GLYPH: Record<string, string> = {
  florist:
    'M12 10a2.2 2.2 0 1 0 0.01 0z M12 4.2c1.7 0 2.8 1.4 2.4 3 1.5-.8 3.2.2 3.4 1.9.2 1.6-1.1 2.8-2.6 2.8 1.3.9 1.5 2.7.4 3.8-1.1 1.1-2.8.7-3.6 1.5-.8-.8-2.5-.4-3.6-1.5-1.1-1.1-.9-2.9.4-3.8-1.5 0-2.8-1.2-2.6-2.8.2-1.7 1.9-2.7 3.4-1.9-.4-1.6.7-3 2.4-3z M12 16.5V20.5',
  vet: 'M7 10a2 2 0 1 0 0.01 0z M12 7.5a2 2 0 1 0 0.01 0z M17 10a2 2 0 1 0 0.01 0z M7.5 15.5c0-2 2-3.5 4.5-3.5s4.5 1.5 4.5 3.5c0 1.8-1.6 3-3.5 3-.6 0-.9.3-1 .8-.1-.5-.4-.8-1-.8-1.9 0-3.5-1.2-3.5-3z',
  fashion: 'M12 5.5a1.8 1.8 0 1 1 1.8 1.8L12 9 M12 9l-7.5 6.5h15z',
  farmer: 'M12 20v-8 M12 12C12 8 9 6 5 6c0 4 3 6 7 6z M12 13c0-3 2.5-4.8 6-4.8 0 3.2-2.5 4.8-6 4.8z',
  artist:
    'M12 4a8 8 0 1 0 0 16c1.4 0 2-.9 2-1.9 0-1.5-1.2-1.8-1.2-2.8 0-.8.7-1.3 1.6-1.3H16a4.5 4.5 0 0 0 4-4.5C20 6.5 16.4 4 12 4z M8.5 10h.2 M11.5 7.5h.2 M15.5 8.5h.2',
  composer: 'M9 17.5V6.5l9-2v11 M7 17.5a2 2 0 1 0 0.01 0z M16 15.5a2 2 0 1 0 0.01 0z',
  stargazer: 'M4.5 13.5l9.5-7.5 2.4 3.2-9.5 7.5z M14.5 9.2l3.5-2.6 1.6 2.2-3.4 2.7 M9.3 14.3l1.6 5.2 M12.5 11.8l3.2 3.6 M6.6 14.8a1.5 1.5 0 1 0 0.01 0z',
  firefighter:
    'M12 20c3.3 0 5.5-2.2 5.5-5.2 0-2.6-1.8-4-2.6-6.1-.4 1.2-1 2-2 2.6.2-2.4-.8-5.3-2.6-7.1-.4 3-2 4.4-3.1 6.3-.8 1.4-1.2 2.6-1.2 4.3C6.5 17.8 8.7 20 12 20z',
  teacher: 'M5 5.5c2.4-.8 4.7-.7 7 .6 2.3-1.3 4.6-1.4 7-.6v13c-2.4-.8-4.7-.7-7 .6-2.3-1.3-4.6-1.4-7-.6z M12 6.1v13',
  hotelier: 'M4.5 19.5V6l7-2v15.5 M11.5 10H18c1 0 1.5.6 1.5 1.5v8 M7 8h1.5 M7 11.5h1.5 M7 15h1.5 M14.5 13.5h3',
};

const plotBadgeCache = new Map<string, HTMLCanvasElement>();
export const PLOT_BADGE = { W: 190, H: 46 };

/** 빈 부지 9곳에 늘 보이는 작은 직업 상징 아이콘 + 해금 조건 배지 */
export function getPlotBadgeSprite(job: JobDefinition): HTMLCanvasElement {
  const hit = plotBadgeCache.get(job.id);
  if (hit) return hit;
  const { canvas, ctx } = makeSurface(PLOT_BADGE.W, PLOT_BADGE.H, 2);
  const accent = jobAccent(job.id);
  ctx.font = `18px ${UI_FONT}`;
  const label = job.unlockLabel || job.futureNote || '곧';
  const tw = ctx.measureText(label).width;
  const pw = Math.min(PLOT_BADGE.W - 4, 44 + tw + 22);
  const ph = 34;
  const px = (PLOT_BADGE.W - pw) / 2;
  const py = 5;
  withShadow(ctx, 6, 2.5, 'rgba(85,75,69,0.22)', () => {
    rrPath(ctx, px, py, pw, ph, ph / 2);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.97)';
    ctx.fill();
  });
  rrPath(ctx, px, py, pw, ph, ph / 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // 직업 상징 아이콘 (원형 배지 안에)
  const ix = px + 20;
  const iy = py + ph / 2;
  ctx.beginPath();
  ctx.arc(ix, iy, 12, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.22;
  ctx.fill();
  ctx.globalAlpha = 1;
  const glyph = JOB_GLYPH[job.id];
  if (glyph) {
    ctx.save();
    ctx.translate(ix - 8.4, iy - 8.4);
    ctx.scale(0.7, 0.7);
    const path = new Path2D(glyph);
    ctx.strokeStyle = '#554B45';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(path);
    ctx.restore();
  }
  ctx.fillStyle = '#554B45';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, px + 37, py + ph / 2 + 1);
  plotBadgeCache.set(job.id, canvas);
  return canvas;
}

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

// ── 빈터(주인 없는 부지) 표식 · 건물 옮기기 라벨 ──────────────────
const emptyBadgeCache = new Map<string, HTMLCanvasElement>();

/** 채워지지 않은 빈 부지의 작은 표식 — 「빈터」 (초록색 점선 집 아이콘) */
export function getEmptyPlotBadgeSprite(): HTMLCanvasElement {
  const hit = emptyBadgeCache.get('badge');
  if (hit) return hit;
  const { canvas, ctx } = makeSurface(PLOT_BADGE.W, PLOT_BADGE.H, 2);
  const accent = '#A8BCA1';
  ctx.font = `18px ${UI_FONT}`;
  const label = '빈터';
  const tw = ctx.measureText(label).width;
  const pw = Math.min(PLOT_BADGE.W - 4, 44 + tw + 24);
  const ph = 34;
  const px = (PLOT_BADGE.W - pw) / 2;
  const py = 5;
  withShadow(ctx, 6, 2.5, 'rgba(85,75,69,0.22)', () => {
    rrPath(ctx, px, py, pw, ph, ph / 2);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.96)';
    ctx.fill();
  });
  rrPath(ctx, px, py, pw, ph, ph / 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  const ix = px + 20;
  const iy = py + ph / 2;
  ctx.beginPath();
  ctx.arc(ix, iy, 12, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.24;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(ix - 8.4, iy - 8.4);
  ctx.scale(0.7, 0.7);
  ctx.strokeStyle = '#554B45';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D('M4 11.5L12 4.5l8 7 M6 10v9.5h12V10 M10 19.5v-5h4v5'));
  ctx.restore();
  ctx.fillStyle = '#554B45';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, px + 37, py + ph / 2 + 1);
  emptyBadgeCache.set('badge', canvas);
  return canvas;
}

/** 빈 부지를 눌렀을 때 보여 주는 이름표 */
export function getEmptyPlotLabelSprite(): HTMLCanvasElement {
  const hit = emptyBadgeCache.get('label');
  if (hit) return hit;
  const { canvas, ctx } = makeSurface(PLOT_LABEL.W, PLOT_LABEL.H, 2);
  const accent = '#A8BCA1';
  ctx.font = `20px ${UI_FONT}`;
  const tw = ctx.measureText('빈터').width;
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
  ctx.fillText('빈터', PLOT_LABEL.W / 2, py + ph / 2 + 1);
  emptyBadgeCache.set('label', canvas);
  return canvas;
}

/** 건물 옮기기 모드에서 빈 부지 위에 띄우는 「여기로 옮기기」 초록 라벨 */
export const LAYOUT_PILL = { W: 208, H: 46 };
const layoutPillCache = new Map<string, HTMLCanvasElement>();
export function getLayoutPillSprite(kind: 'target' | 'selected'): HTMLCanvasElement {
  const hit = layoutPillCache.get(kind);
  if (hit) return hit;
  const { canvas, ctx } = makeSurface(LAYOUT_PILL.W, LAYOUT_PILL.H, 2);
  const text = kind === 'target' ? '여기로 옮기기' : '옮길 가게';
  const accent = kind === 'target' ? '#6f9d67' : '#D9A07F';
  const fill = kind === 'target' ? 'rgba(243, 250, 238, 0.98)' : 'rgba(255, 249, 240, 0.98)';
  ctx.font = `21px ${UI_FONT}`;
  const tw = ctx.measureText(text).width;
  const pw = Math.min(LAYOUT_PILL.W - 4, tw + 40);
  const ph = 36;
  const px = (LAYOUT_PILL.W - pw) / 2;
  const py = 4;
  withShadow(ctx, 7, 2.5, 'rgba(40,50,35,0.24)', () => {
    rrPath(ctx, px, py, pw, ph, ph / 2);
    ctx.fillStyle = fill;
    ctx.fill();
  });
  rrPath(ctx, px, py, pw, ph, ph / 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.fillStyle = kind === 'target' ? '#33502f' : '#5e3f22';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, LAYOUT_PILL.W / 2, py + ph / 2 + 1);
  layoutPillCache.set(kind, canvas);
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

/**
 * 말풍선 스프라이트 — 라운드13 2단계 + 후속(전체 보기 말풍선): 꼬리 위치(tailFrac 0~1)와
 * 방향(tailEdge bottom/top/right/left)을 받는다.
 *  · tailFrac: 아래·위 꼬리는 말풍선 가로 위치,  좌·우 꼬리는 세로 위치(발화한 주민 쪽을 향한다)
 *  · tailEdge: 'bottom' = 아래로 꼬리(머리 위에 뜬 말풍선), 'top' = 위로 꼬리(발밑에 뜬 말풍선),
 *    'right' = 오른쪽으로 꼬리(말풍선이 주민 왼쪽에 있을 때), 'left' = 왼쪽으로 꼬리(주민 오른쪽에 있을 때)
 *  · 꼬리 방향과 관계없이 캔버스 크기는 같다 — 좌우에 8px 씩 꼬리 여유를 두고 몸통 폭은 W 로 동일
 */
export type BubbleTailEdge = 'bottom' | 'top' | 'right' | 'left';
export function getBubbleSprite(text: string, accent = '#A8BCA1', tailFrac = 0.5, tailEdge: BubbleTailEdge = 'bottom'): BubbleSprite {
  const q = Math.round(Math.max(0, Math.min(1, tailFrac)) * 24) / 24;
  const key = `${accent}|${tailEdge}|${q.toFixed(3)}|${text}`;
  const hit = bubbleCache.get(key);
  if (hit) return hit;
  const fontSize = BUBBLE_FONT_SIZE;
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
  const bodyW = Math.ceil(Math.max(90, textW + padX * 2));
  const w = bodyW + 16; // 좌우 꼬리 여유 8px 씩
  const h = Math.ceil(lines.length * lineH + padY * 2 + 12);
  const { canvas: c, ctx } = makeSurface(w, h, 2);
  const sideTail = tailEdge === 'right' || tailEdge === 'left';
  const bodyX = 8;
  const bodyTop = tailEdge === 'top' ? 12 : 2;
  const bodyH = sideTail ? h - 4 : h - 14;

  withShadow(ctx, 10, 4, 'rgba(85, 75, 69, 0.16)', () => {
    rrPath(ctx, bodyX, bodyTop, bodyW, bodyH, 16);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.98)';
    ctx.fill();
  });
  rrPath(ctx, bodyX, bodyTop, bodyW, bodyH, 16);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();

  // 꼬리 — 몸통 밖으로 열린 방향으로 내민다. 아래·위는 가로 위치 q, 좌·우는 세로 위치 q
  const tx = Math.max(bodyX + 26, Math.min(bodyX + bodyW - 26, Math.round(bodyX + bodyW * q)));
  const ty = Math.max(bodyTop + 16, Math.min(bodyTop + bodyH - 16, Math.round(bodyTop + 14 + (bodyH - 28) * q)));
  const drawTail = () => {
    ctx.beginPath();
    if (tailEdge === 'top') {
      ctx.moveTo(tx - 9, 14);
      ctx.quadraticCurveTo(tx - 3, 7, tx, 1);
      ctx.quadraticCurveTo(tx + 2, 8, tx + 9, 14);
    } else if (tailEdge === 'right') {
      ctx.moveTo(w - 9, ty - 9);
      ctx.quadraticCurveTo(w - 3, ty - 3, w - 1, ty);
      ctx.quadraticCurveTo(w - 7, ty + 2, w - 9, ty + 9);
    } else if (tailEdge === 'left') {
      ctx.moveTo(9, ty - 9);
      ctx.quadraticCurveTo(3, ty - 3, 1, ty);
      ctx.quadraticCurveTo(6, ty + 2, 9, ty + 9);
    } else {
      ctx.moveTo(tx - 9, h - 13);
      ctx.quadraticCurveTo(tx - 3, h - 6, tx, h - 1);
      ctx.quadraticCurveTo(tx + 2, h - 8, tx + 9, h - 13);
    }
    ctx.closePath();
  };
  drawTail();
  ctx.fillStyle = '#FFFDF8';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  drawTail();
  ctx.stroke();
  // 꼬리 밑변의 테두리 선을 몸통색으로 덮어 꼬리가 몸통에 스스럼없이 붙게 한다
  ctx.fillStyle = '#FFFDF8';
  if (tailEdge === 'top') ctx.fillRect(tx - 9, 12, 18, 5);
  else if (tailEdge === 'right') ctx.fillRect(w - 15, ty - 9, 7, 18);
  else if (tailEdge === 'left') ctx.fillRect(8, ty - 9, 7, 18);
  else ctx.fillRect(tx - 9, h - 15, 18, 4);

  ctx.font = `${fontSize}px ${BODY_FONT}`;
  ctx.fillStyle = '#554B45';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const bodyCenterY = bodyTop + bodyH / 2;
  lines.forEach((l, i) => {
    ctx.fillText(l, bodyX + bodyW / 2, bodyCenterY + (i - (lines.length - 1) / 2) * lineH - 1);
  });
  const sprite = { canvas: c, w, h };
  bubbleCache.set(key, sprite);
  return sprite;
}

export { linGrad, rrPath, withShadow };
