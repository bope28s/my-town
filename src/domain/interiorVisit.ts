/**
 * v3 2단계 — 동료 크루 실내 자율 방문 도우미(순수 함수 모음).
 *
 * 가게 실내(빵집·꽃집·동물병원·부티크)에 있을 때, 다른 개업된 가게의 동료 크루나
 * 안내 친구(미나·토토) 중 1명이 가끔 문으로 놀러 와 머물며 가게·작품·가구를 칭찬한다.
 * - 실내 스폰 슬롯을 `주인공 자리(PROTAGONIST_SPOT_SLOTS)` 와 `방문 크루·손님 자리(VISITOR_SPOT_SLOTS)` 로 분리한다.
 * - 첫 가게 1개만 열린 초기에는 안내 친구(미나·토토)가 놀러 온다.
 * - 이 모듈은 DOM·Pixi 없이 계산만 하므로 단위 테스트에서 그대로 검증한다.
 */
import type { Building, GameData, JobId, Placement, Resident } from './types';
import { JOB_BY_ID, isOpenJob } from '../data/jobs';
import { ITEM_BY_ID, INITIAL_PLAYER_SPOT_PREF } from '../data/catalog';
import { ROOM_COLS, ROOM_ROWS } from '../data/baker';
import { footprintOf } from './logic';
import { protagonistOf } from './firstJob';
import { josa } from './josa';

/** 방문 주기(초) — 실내에 들어온 뒤 첫 방문, 방문이 끝난 뒤 다음 방문까지의 간격 */
export const VISITOR_FIRST_DELAY = 2.6;
export const VISITOR_GAP_MIN = 9;
export const VISITOR_GAP_MAX = 16;
/** 한 번 놀러 온 방문 크루가 머무는 시간(초) */
export const VISITOR_STAY = 16;
/** 도착 뒤 첫 칭찬 말풍선까지의 시간, 말풍선 사이 간격, 말풍선이 떠 있는 시간(초) */
export const VISITOR_BUBBLE_FIRST = 0.55;
export const VISITOR_BUBBLE_EVERY = 4.6;
export const VISITOR_BUBBLE_DUR = 3.4;

/** 주인공이 서는 기본 자리(실내 첫 등장 칸 우선순위) — catalog 의 주인공 자리와 같은 목록 */
export const PROTAGONIST_SPOT_SLOTS: ReadonlyArray<readonly [number, number]> = INITIAL_PLAYER_SPOT_PREF;

/**
 * 방문 크루·손님이 서는 고정 자리(`col,row`) — 주인공 기본 자리(가운데 앞줄)와 겹치지 않는
 * 앞줄·가장자리 칸만 모았다. 네 가게(제빵사·플로리스트·수의사·패션디자이너) 기본 배치에서
 * 모두 가구가 놓이지 않는 칸이다(단위 테스트로 보장).
 */
export const VISITOR_SPOT_SLOTS: ReadonlyArray<readonly [number, number]> = [
  [2, 4],
  [6, 4],
  [1, 3],
  [8, 3],
  [1, 4],
  [7, 4],
  [3, 3],
  [0, 3],
  [4, 2],
];

/** 가게 안에 놓인 바닥 가구가 차지한 칸 목록 (InteriorScene 의 occupancy 와 같은 규칙: blocks 만 막는다) */
export function blockedFloorCells(placements: Placement[]): Set<string> {
  const floor = new Set<string>();
  for (const p of placements) {
    // 바닥 칸을 막는 것은 바닥 가구뿐 — 벽 장식과 탁자 위 소품(surfaceId 'table')은 바닥을 막지 않는다
    if (!p.itemId || p.surfaceId !== 'floor') continue;
    const item = ITEM_BY_ID[p.itemId];
    if (!item || !item.blocks) continue;
    const fp = footprintOf(item, p.x, p.y, p.rotation);
    for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) floor.add(`${p.x + dx},${p.y + dy}`);
  }
  return floor;
}

/**
 * 방문 크루가 설 자리를 고른다 — 방문 자리 목록(VISITOR_SPOT_SLOTS) 중
 *  · 가구가 없는 칸 (blockedFloorCells)
 *  · 주인공이 지금 서 있는 칸이 아닌 곳 (playerCell)
 * 을 찾아, 주인공 자리와 가장 멀리 떨어진 칸을 고른다(두 캐릭터가 겹치지 않게). 같으면 목록 순서.
 */
export function pickVisitorSlot(
  blocked: Set<string>,
  playerCell: [number, number] | null,
  /** v1.1 — 그 칸에 서면 가구 그림에 몸이 가려지는 칸(가구 상자와 겹침)을 알려 주는 선택 판정 */
  avoid?: (col: number, row: number) => boolean,
): [number, number] | null {
  let candidates = VISITOR_SPOT_SLOTS.filter(([c, r]) => {
    if (c < 0 || c >= ROOM_COLS || r < 0 || r >= ROOM_ROWS) return false;
    if (blocked.has(`${c},${r}`)) return false;
    if (playerCell && playerCell[0] === c && playerCell[1] === r) return false;
    return true;
  });
  if (avoid) {
    // 가구 그림에 가리지 않는 자리를 먼저 쓰고, 없으면 원래 후보 그대로
    const visible = candidates.filter(([c, r]) => !avoid(c, r));
    if (visible.length > 0) candidates = visible;
  }
  if (candidates.length === 0) return null;
  if (!playerCell) return [candidates[0][0], candidates[0][1]];
  let best = candidates[0];
  let bestDist = -1;
  for (const [c, r] of candidates) {
    const dc = c - playerCell[0];
    const dr = (r - playerCell[1]) * 1.6; // 아이소메트릭 방에서는 앞뒤(행) 차이가 더 멀게 느껴진다
    const d = Math.hypot(dc, dr);
    if (d > bestDist + 1e-9) {
      bestDist = d;
      best = [c, r];
    }
  }
  return [best[0], best[1]];
}

export interface VisitorCandidates {
  /** 다른 개업 가게의 동료 크루(주인공·안내 친구 제외) */
  crew: Resident[];
  /** 안내 친구 미나·토토 */
  guides: Resident[];
}

/** 지금 이 가게에 놀러 올 수 있는 친구 목록 */
export function visitorCandidates(data: GameData, building: Building): VisitorCandidates {
  const protagonist = protagonistOf(data);
  const openJobIds = new Set<JobId>(data.buildings.map((b) => b.jobId));
  const crew = data.residents.filter(
    (r) => !r.isGuide && r.id !== protagonist?.id && !!r.jobId && r.jobId !== building.jobId && openJobIds.has(r.jobId) && isOpenJob(r.jobId),
  );
  const guides = data.residents.filter((r) => r.isGuide);
  return { crew, guides };
}

/**
 * 이번에 놀러 올 친구 1명을 고른다.
 * - 다른 가게 동료 크루가 있으면 그중에서 먼저 고른다(가게 간 교류).
 * - 첫 가게만 열린 초기처럼 동료 크루가 없으면 안내 친구(미나·토토)가 놀러 온다.
 */
export function pickVisitorFor(data: GameData, building: Building, rng: () => number = Math.random): Resident | null {
  const { crew, guides } = visitorCandidates(data, building);
  const pool = crew.length > 0 ? crew : guides;
  if (pool.length === 0) return null;
  const idx = Math.max(0, Math.min(pool.length - 1, Math.floor(rng() * pool.length)));
  return pool[idx];
}

/** 방문 크루가 누구인지: 다른 가게의 동료 크루인지, 안내 친구인지 */
export function visitorKindOf(resident: Resident): 'crew' | 'guide' {
  return resident.isGuide ? 'guide' : 'crew';
}

function shopNameOf(building: Building): string {
  return building.customName || building.facade.signText || JOB_BY_ID[building.jobId]?.buildingName || '우리 가게';
}

/** 이 가게에서 가장 최근에 만든(또는 진열 중인) 작품 제목 — 없으면 null */
export function visitFeaturedWorkTitle(data: GameData, building: Building): string | null {
  const works = data.works.filter((w) => w.jobId === building.jobId);
  if (works.length === 0) return null;
  const displayed = (building.displayedWorkIds ?? [])
    .map((id) => works.find((w) => w.id === id))
    .filter((w): w is (typeof works)[number] => !!w);
  const pool = displayed.length > 0 ? displayed : works;
  const latest = [...pool].sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt))[0];
  return latest?.title?.trim() || null;
}

/** 이 가게에 놓인 대표 가구 이름 — 진열장·작업대 같은 핵심 가구(blocks) 우선, 없으면 아무 가구 */
export function visitFeaturedFurnitureName(_data: GameData, building: Building, placements: Placement[]): string | null {
  const buildingPlacements = placements.filter((p) => p.buildingId === building.id && p.itemId && p.surfaceId === 'floor');
  if (buildingPlacements.length === 0) return null;
  const blocking = buildingPlacements.filter((p) => p.itemId && ITEM_BY_ID[p.itemId]?.blocks);
  const pool = blocking.length > 0 ? blocking : buildingPlacements;
  // 마지막에 놓인(또는 앞쪽) 가구부터 — 방금 꾸민 가구를 칭찬한다
  const sorted = [...pool].sort((a, b) => b.y - a.y || b.x - a.x);
  const item = sorted[0]?.itemId ? ITEM_BY_ID[sorted[0].itemId] : null;
  return item?.name ?? null;
}

/**
 * 방문 크루가 띄우는 칭찬 말풍선 문구 목록 — 가게(인사·가게 칭찬) → 작품 칭찬 → 가구 칭찬 → 마무리.
 * 작품·가구가 없으면 그 문장은 빼서, 아이가 꾸민 만큼만 자연스럽게 칭찬한다.
 */
export function buildVisitorLines(data: GameData, building: Building, visitor: Resident, placements: Placement[] = data.placements): string[] {
  const shopName = shopNameOf(building);
  const jobName = JOB_BY_ID[building.jobId]?.name ?? '가게';
  const workTitle = visitFeaturedWorkTitle(data, building);
  const furnitureName = visitFeaturedFurnitureName(data, building, placements);
  const lines: string[] = [];

  if (visitor.isGuide) {
    lines.push(`${shopName}에 놀러 왔어! 구경해도 될까?`);
    lines.push(`와~ ${shopName}, 정말 ${jobName} 가게 같아!`);
  } else {
    const ownJob = visitor.jobId ? JOB_BY_ID[visitor.jobId]?.name : null;
    lines.push(`${ownJob ?? '이웃'} 친구 ${visitor.name}${josa(visitor.name, '이/가')} 놀러 왔어!`);
    lines.push(`${shopName} 정말 근사하다!`);
    lines.push(`${shopName} 분위기가 우리 가게랑 또 달라! 멋지다!`);
  }
  if (workTitle) {
    lines.push(`${workTitle}${josa(workTitle, '을/를')} 직접 만들었다며? 정말 멋져!`);
  }
  if (furnitureName) {
    lines.push(`${furnitureName}${josa(furnitureName, '이/가')} 놓여 있어서 더 아늑해!`);
  }
  lines.push('구경 잘하고 갈게! 우리 가게에도 놀러 와!');
  return lines;
}

/** 방문 크루의 말풍선 이름표/색 — 안내 친구는 안내 색(guideColor), 동료 크루는 자기 가게 직업 색 */
export function visitorAccentColor(visitor: Resident): string {
  if (visitor.isGuide) return visitor.guideColor ?? '#A8BCA1';
  return (visitor.jobId && JOB_BY_ID[visitor.jobId]?.color) || '#cfa452';
}
