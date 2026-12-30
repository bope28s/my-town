/**
 * v3 5단계 — 마을 성장 요소 (광장 분수 · 꽃 화단 · 거리 노점 · 가로등 · 작은 무대 · 축제 배너).
 *
 * 가게를 열고(가게 1곳 = 2점) · 소식을 해결하고(이벤트 1건 = 1점) · 단골이 늘면(단골 1명 = 2점)
 * 마을 성장 포인트가 쌓이고, 단계(1~4)가 오를 때마다 광장·마을 풍경이 새로 생긴다.
 *
 * DOM·Pixi 없이 계산만 하는 순수 모듈이다.
 * 풍경 위치는 기존 건물·빈터·길·시냇물·광장 전시·안내 친구 걷기 경로와 겹치지 않는 안전한 자리만 골랐고
 * (단위 테스트 `tests/v3-step5.test.ts` 가 모든 부지에 가게가 서 있다고 가정해 겹침 0을 검증한다),
 * 캐릭터 이동을 막는 장애물을 새로 만들지 않는다(villageTerrain 은 그대로).
 */
import type { GameData } from './types';

export const MAX_GROWTH_LEVEL = 4;

export interface GrowthLevelDef {
  level: number;
  /** 이 단계가 열리는 성장 포인트 */
  points: number;
  title: string;
  /** 아이 눈높이 한 줄 */
  description: string;
  /** 이 단계에서 새로 생기는 풍경 종류 */
  unlocks: string[];
}

export const GROWTH_LEVELS: GrowthLevelDef[] = [
  {
    level: 1,
    points: 0,
    title: '초기 광장',
    description: '빈 광장에 내 주인공이 도착했어요!',
    unlocks: [],
  },
  {
    level: 2,
    points: 2,
    title: '중앙 분수 · 꽃 화단',
    description: '광장에 분수가 솟고 꽃 화단이 활짝 피었어요!',
    unlocks: ['fountain', 'flowerbed'],
  },
  {
    level: 3,
    points: 6,
    title: '거리 노점 · 가로등',
    description: '거리에 아기자기한 노점과 따뜻한 가로등이 생겼어요!',
    unlocks: ['stall', 'lamp'],
  },
  {
    level: 4,
    points: 11,
    title: '작은 무대 · 축제 배너',
    description: '광장에 작은 무대와 축제 배너가 열렸어요!',
    unlocks: ['stage', 'banner'],
  },
];

export type GrowthSceneryKind = 'fountain' | 'flowerbed' | 'stall' | 'lamp' | 'stage' | 'banner';

export interface GrowthSceneryItem {
  id: string;
  kind: GrowthSceneryKind;
  /** 이 풍경이 열리는 마을 성장 단계 */
  level: number;
  /** 월드 좌표(발밑 기준점) — 그림의 밑판 중심 */
  x: number;
  y: number;
  /** 발밑 밑판 타원 반지름(겹침 검사·접지 그림자용) */
  rx: number;
  ry: number;
  /** 그림의 위쪽 높이(px) */
  h: number;
  /** 같은 종류가 여러 개일 때의 변형 번호 */
  variant?: number;
}

/**
 * 마을 성장 풍경 배치도 — 광장 안과 광장 둘레의 빈 풀밭.
 * 좌표는 `tests/v3-step5.test.ts` 로 모든 부지·길·시냇물·전시 자리와 겹침 0을 확인했다.
 * 라운드13 2단계: 새 배경의 원형 돌 광장(중심 1077,822) 안쪽 메달리온 한가운데(1040,787)에 분수대를 세우고,
 * 작은 무대는 광장 북쪽 돌판(1040,640), 축제 배너는 그 양옆(946,654)/(1136,650)에 둔다
 * (배경에 그려진 여섯 꽃 화단과 돌길 입구를 모두 비켜선다).
 */
export const GROWTH_SCENERY: GrowthSceneryItem[] = [
  // 라운드13 2단계 — 새 배경의 돌 광장(중심 1077,822 · 안쪽 메달리온 1040,787) 실측 배치.
  // 2단계 — 중앙 분수 + 꽃 화단 2개
  { id: 'g-fountain', kind: 'fountain', level: 2, x: 1040, y: 787, rx: 62, ry: 22, h: 132 },
  { id: 'g-flowerbed-1', kind: 'flowerbed', level: 2, x: 860, y: 700, rx: 48, ry: 17, h: 46, variant: 0 },
  { id: 'g-flowerbed-2', kind: 'flowerbed', level: 2, x: 1160, y: 940, rx: 48, ry: 17, h: 46, variant: 1 },
  // 3단계 — 거리 노점 + 가로등 3개
  { id: 'g-stall', kind: 'stall', level: 3, x: 1250, y: 995, rx: 58, ry: 20, h: 120 },
  { id: 'g-lamp-1', kind: 'lamp', level: 3, x: 925, y: 608, rx: 10, ry: 4, h: 94, variant: 0 },
  { id: 'g-lamp-2', kind: 'lamp', level: 3, x: 1255, y: 902, rx: 10, ry: 4, h: 94, variant: 1 },
  { id: 'g-lamp-3', kind: 'lamp', level: 3, x: 800, y: 840, rx: 10, ry: 4, h: 94, variant: 2 },
  // 4단계 — 작은 무대 + 축제 배너 2개 (광장 북쪽 돌판, 위쪽 꽃 화단 아래)
  { id: 'g-stage', kind: 'stage', level: 4, x: 1040, y: 640, rx: 74, ry: 25, h: 98 },
  { id: 'g-banner-1', kind: 'banner', level: 4, x: 946, y: 654, rx: 20, ry: 7, h: 116, variant: 0 },
  { id: 'g-banner-2', kind: 'banner', level: 4, x: 1136, y: 650, rx: 20, ry: 7, h: 116, variant: 1 },
];

/** 큰 풍경(분수·무대·노점)의 충돌 상자 계수 — 밑판 타원 안쪽으로 조금 좁혀 발이 걸터앉지 않게 */
const GROWTH_BLOCK_FACTORS: Partial<Record<GrowthSceneryKind, { fx: number; top: number; foot: number }>> = {
  fountain: { fx: 0.84, top: 0.9, foot: 0.6 },
  stage: { fx: 0.9, top: 0.6, foot: 0.5 },
  stall: { fx: 0.84, top: 0.75, foot: 0.6 },
};

export interface GrowthObstacleBox {
  id: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** 현재 성장 단계에서 보이는 큰 풍경의 걷기 장애물 상자 — 주인공이 분수·무대·노점을 뚫고 지나가지 않는다 */
export function growthObstaclesFor(level: number): GrowthObstacleBox[] {
  const out: GrowthObstacleBox[] = [];
  for (const item of growthSceneryFor(level)) {
    const f = GROWTH_BLOCK_FACTORS[item.kind];
    if (!f) continue;
    out.push({
      id: item.id,
      x0: item.x - item.rx * f.fx,
      x1: item.x + item.rx * f.fx,
      y0: item.y - item.ry * f.top,
      y1: item.y + item.ry * f.foot,
    });
  }
  return out;
}

/** 마을 성장 포인트 — 가게 2점 · 완료한 소식 1점 · 단골 2점 */
export function growthPointsOf(data: GameData): number {
  const shops = (data.buildings?.length ?? 0) * 2;
  const events = Math.min(20, data.village.completedEvents?.length ?? 0);
  const regulars = Object.values(data.village.guestStamps ?? {}).filter((s) => !!s?.regular).length * 2;
  return shops + events + regulars;
}

export function levelForGrowthPoints(points: number): number {
  let level = 1;
  for (const def of GROWTH_LEVELS) {
    if (points >= def.points) level = def.level;
  }
  return Math.min(MAX_GROWTH_LEVEL, level);
}

export function clampGrowthLevel(level: unknown): number {
  const n = typeof level === 'number' && Number.isFinite(level) ? Math.floor(level) : 1;
  return Math.max(1, Math.min(MAX_GROWTH_LEVEL, n));
}

export interface GrowthInfo {
  points: number;
  /** 지금 마을 성장 단계(1~4) — 저장된 단계보다 내려가지 않는다 */
  level: number;
  def: GrowthLevelDef;
  next: GrowthLevelDef | null;
  /** 다음 단계까지 남은 포인트 (최고 단계면 0) */
  toNext: number;
}

export function growthInfoOf(data: GameData): GrowthInfo {
  const points = growthPointsOf(data);
  const computed = levelForGrowthPoints(points);
  const stored = clampGrowthLevel(data.village.growthLevel ?? 1);
  const level = Math.max(computed, stored);
  const def = GROWTH_LEVELS[level - 1];
  const next = GROWTH_LEVELS[level] ?? null;
  return { points, level, def, next, toNext: next ? Math.max(0, next.points - points) : 0 };
}

export function growthLevelOf(data: GameData): number {
  return growthInfoOf(data).level;
}

/** 이 성장 단계에서 눈에 보이는 마을 풍경 목록 */
export function growthSceneryFor(level: number): GrowthSceneryItem[] {
  const lv = clampGrowthLevel(level);
  return GROWTH_SCENERY.filter((s) => s.level <= lv);
}

/** 풍경 종류별 한글 이름 (알림·카드용) */
export const GROWTH_SCENERY_NAMES: Record<GrowthSceneryKind, string> = {
  fountain: '중앙 분수',
  flowerbed: '꽃 화단',
  stall: '거리 노점',
  lamp: '가로등',
  stage: '작은 무대',
  banner: '축제 배너',
};
