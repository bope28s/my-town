/**
 * v2.4 (Phase 3 · 축 1) — 주인공의 집 (외관 좌표 · 방 크기 · 기본 배치 · 일기 상수).
 *
 *  · 집은 가게 10곳과 달리 `Building` 이 아니다(직업·성장·이벤트 계산을 오염시키지 않는다).
 *    좌표만 이 파일에 상수로 두고, 저장 상태는 `village.home`(HomeState)에 따로 담는다.
 *  · 위치는 D1 확정 A안 — 광장 남동쪽 가까이(≈1520, 1150). 광장 타원 밖 약 250px, p5(농장)·p7(음악실)과
 *    겹치지 않는 빈 잔디다. `tests/v2-4.test.ts` 가 10개 가게 + 성장 풍경 4단계 + 흔적 자리와 겹침 0을 검증한다.
 */
import type { GameData, ItemDefinition, Placement } from '../domain/types';
import { ITEM_BY_ID } from './catalog';

/** 집 배치의 buildingId — data.placements 의 건물 id 와 겹치지 않는 상수 */
export const HOME_ID = 'home';
export const HOME_NAME = '우리 집';

/** 집 외관 발밑 좌표(월드 px) — D1 A안 */
export const HOME_ANCHOR = { x: 1520, y: 1150 } as const;

/** 집 그림 논리 크기(그리기 좌표)와 월드 표시 배율 — 가게 스프라이트와 같은 방식(2배 캔버스 × scale)
 *  HOME_SCALE 은 논리 px 대비 월드 배율(가게 BAKERY_SCALE 0.56 과 같은 뜻) */
export const HOME_SPRITE = { W: 360, H: 340, GROUND_Y: 300, TEX_DPR: 2 } as const;
export const HOME_SCALE = 0.8;
/** 월드 표시 크기: 가로 360×0.8 = 288, 발밑 위 (300/340)×(340×0.8) = 240, 아래 ≈ 32 */
export const HOME_FOOTPRINT = { HALF_W: 144, ROOF_TOP: 240, FOOT: 32 } as const;

/** 걷기 장애물 상자 — 집 그림보다 살짝 여유 있게 잡아 문 앞(아래)은 걸을 수 있다 */
export const HOME_BLOCK = { halfW: 144, top: 236, foot: 28 } as const;

/** 현관 문 앞 — 주인공이 서서 집에 들어가는 자리(걸을 수 있는 잔디) */
export const HOME_DOOR = { x: HOME_ANCHOR.x, y: HOME_ANCHOR.y + 34 } as const;

/**
 * 집 창문 불빛 자리(집 발밑 기준 · 월드 px) — 3D 클레이 외관 PNG(`img/home-exterior.png`, 560×538)의
 * 실제 둥근 창문 자리에서 쟀다. PNG는 논리 캔버스 360×340 에 0.632배(아래 정렬 · 왼쪽 여백 3.05)로 그려지고,
 * 기준점은 논리 (180, 300) → 월드 배율 0.8 이다.
 *   · 현관 오른쪽 동그란 창(노랗게 빛나는 유리) — PNG (305, 332) → 세계 (12.6, −72.2)
 *   · 다락 작은 창 — PNG (217, 178) → 세계 (−31.9, −150.0)
 */
export const HOME_WINDOW_LIGHTS: Array<{ dx: number; dy: number; r: number }> = [
  { dx: 13, dy: -72, r: 38 }, // 현관 오른쪽 동그란 창(저녁에 켜지는 불빛)
  { dx: -32, dy: -150, r: 22 }, // 다락 작은 창
];

/** 집 한도 — IndexedDB 용량을 작게 유지한다 */
export const HOME_MAX_PLACEMENTS = 60;
export const HOME_WORK_SLOTS = 4;
export const HOME_PIN_SLOTS = 4;
export const HOME_DIARY_KEEP = 14;
export const HOME_MIN_LINES = 2;
export const HOME_MAX_LINES = 3;
export const HOME_LINE_MAX = 48;

/** 집 방 격자 — 가게 실내(9×5)와 같은 좌표계를 쓴다(벽 y=0 · 바닥 x 0..8, y 1..4) */
export const HOME_ROOM = { COLS: 9, ROWS: 5, WALLPAPER: 'wp_cream', FLOOR: 'fl_wood' } as const;

export const HOME_WALLPAPERS = ['wp_cream', 'wp_mint', 'wp_peach', 'wp_sky'] as const;
export const HOME_FLOORS = ['fl_wood', 'fl_checker', 'fl_pink', 'fl_mint'] as const;

export interface HomeSeedPlacement {
  itemId: string;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  surfaceId: 'floor' | 'wall';
}

/**
 * 기본 집 배치 — 아늑한 작은 집(처음부터 열려 있는 기본 가구 에셋만 재사용):
 *  · 벽: 동그란 창문(햇살) · 벽시계
 *  · 바닥: 꽃무늬 러그 · 분홍 의자(책상 왼쪽 앞) · 몬스테라 화분(침대 오른쪽 옆 여백) · 나무 선반
 * 침대와 책상은 가구 목록에 없어 집 그림(render/home.ts)이 3D 클레이 PNG로 직접 그린다 — 배치 목록에는 넣지 않는다.
 *  · v2.4 보정: 화분(x=0)이 침대 왼쪽을 가리고 의자(x=5,y=3)가 책상 앞을 덮던 자리를 정리 —
 *    화분은 침대 오른쪽 옆(x=2), 의자는 책상 왼쪽 앞(x=4,y=4)으로 비켜 세운다.
 */
export const HOME_DEFAULT_LAYOUT: HomeSeedPlacement[] = [
  { itemId: 'window_round', x: 0, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'clock', x: 8, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'rug_flower', x: 3, y: 3, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 4, y: 4, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_monstera', x: 2, y: 4, rotation: 0, surfaceId: 'floor' },
  { itemId: 'shelf', x: 8, y: 3, rotation: 0, surfaceId: 'floor' },
];

/** 기본 배치 → 실제 Placement[] (buildingId 'home') */
export function defaultHomePlacements(villageId: string): Placement[] {
  return HOME_DEFAULT_LAYOUT.map((s, i) => ({
    placementId: `home-def-${i}-${s.itemId}`,
    villageId,
    buildingId: HOME_ID,
    itemId: s.itemId,
    workId: null,
    x: s.x,
    y: s.y,
    rotation: s.rotation,
    variant: 'default',
    surfaceId: s.surfaceId,
  }));
}

/** 집에서 쓸 수 있는 벽지·바닥 id 인지 (기존 wp_* / fl_* 만) */
export function isHomeWallpaper(itemId: unknown): itemId is string {
  return typeof itemId === 'string' && (HOME_WALLPAPERS as readonly string[]).includes(itemId);
}
export function isHomeFloor(itemId: unknown): itemId is string {
  return typeof itemId === 'string' && (HOME_FLOORS as readonly string[]).includes(itemId);
}

export function homeItemDef(itemId: string | null | undefined): ItemDefinition | null {
  if (!itemId) return null;
  return ITEM_BY_ID[itemId] ?? null;
}

/**
 * 집 벽 액자에 걸리는 작품 — ① 사용자가 고른 displayWorkIds(살아 있는 작품, 최대 4) ② 그것이 비어 있으면
 * 예술가의 대표 그림( 최신 그림·도자기 작품 = 화가 대표 그림)을 자동으로 한 칸 걸어 준다.
 */
export function homeFrameWorksOf(data: GameData): Array<{ workId: string; title: string; jobId: string; auto: boolean }> {
  const alive = new Set(data.works.map((w) => w.id));
  const picked = (data.village.home?.displayWorkIds ?? []).filter((id) => alive.has(id)).slice(0, HOME_WORK_SLOTS);
  const out = picked.map((id) => {
    const w = data.works.find((x) => x.id === id)!;
    return { workId: w.id, title: w.title, jobId: w.jobId, auto: false };
  });
  if (out.length === 0) {
    const artist = [...data.works]
      .filter((w) => w.jobId === 'artist')
      .sort((a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0))[0];
    if (artist) out.push({ workId: artist.id, title: artist.title, jobId: artist.jobId, auto: true });
  }
  return out.slice(0, HOME_WORK_SLOTS);
}
