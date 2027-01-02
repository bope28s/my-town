/**
 * v2.4 (Phase 3 · 축 1) — 주인공의 집 도메인 (순수 함수).
 *
 *  · `homeStateOf(village)` — 저장된 집이 없으면 기본값(벽지 wp_cream · 바닥 fl_wood · 기본 배치 9개)을 돌려준다.
 *    (읽을 때 기본값, 저장은 집을 처음 쓰는 동작에서만 — 옛 세이브·옛 백업 100% 호환)
 *  · `homeFrameWorksOf(data)` — 벽 액자 4칸(고른 작품 → 없으면 화가 대표 그림 1장 자동).
 *  · `toggleHomeWork` · `toggleHomePin` · `applyHomeTheme` — 벽 액자·게시판·벽지/바닥 바꾸기.
 *  · `validateHome` · `remapHomeWorkIds` · `cleanHomeForDeletedWork` — 백업 검증·가져오기 재매핑·작품 삭제 정리.
 *
 *  집 배치는 `village.home.placements`(buildingId 'home')에 따로 둔다 — `data.placements`(가게 배치)와 분리해
 *  기존 배치 검증(`buildingId ∈ buildings`)·불변식·테스트에 영향을 주지 않는다.
 */
import type { GameData, HomeState, ItemDefinition, NightDiaryEntry, Placement, Village } from './types';
import {
  HOME_DIARY_KEEP,
  HOME_FLOORS,
  HOME_ID,
  HOME_MAX_PLACEMENTS,
  HOME_PIN_SLOTS,
  HOME_WALLPAPERS,
  HOME_WORK_SLOTS,
  defaultHomePlacements,
  homeFrameWorksOf,
  isHomeFloor,
  isHomeWallpaper,
} from '../data/home';
import { ITEM_BY_ID } from '../data/catalog';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** 저장된 일기 한 장으로 쓸 수 있는지(모양만 확인) */
export function isDiaryEntry(v: unknown): v is NightDiaryEntry {
  if (!isObj(v)) return false;
  if (typeof v.id !== 'string' || !v.id) return false;
  if (typeof v.day !== 'number' || !Number.isFinite(v.day)) return false;
  if (!Array.isArray(v.lines) || v.lines.length === 0 || v.lines.some((l) => typeof l !== 'string')) return false;
  return typeof v.createdAt === 'number' && Number.isFinite(v.createdAt);
}

/** 집 일기 목록 — 저장 순서(오래된 → 새날), 최신 HOME_DIARY_KEEP 장만 */
export function homeDiariesOf(village: Pick<Village, 'home'> | null | undefined): NightDiaryEntry[] {
  const raw = village?.home?.diaries;
  if (!Array.isArray(raw)) return [];
  return raw.filter(isDiaryEntry).sort((a, b) => a.day - b.day || a.createdAt - b.createdAt).slice(-HOME_DIARY_KEEP);
}

function cleanPlacements(list: unknown, villageId: string): Placement[] {
  if (!Array.isArray(list)) return [];
  const out: Placement[] = [];
  for (const p of list) {
    if (!isObj(p)) continue;
    if (typeof p.placementId !== 'string' || !p.placementId) continue;
    const px = typeof p.x === 'number' && Number.isInteger(p.x) ? p.x : null;
    const py = typeof p.y === 'number' && Number.isInteger(p.y) ? p.y : null;
    if (px === null || py === null) continue;
    const surfaceId = p.surfaceId === 'wall' ? 'wall' : 'floor';
    const itemId = typeof p.itemId === 'string' && ITEM_BY_ID[p.itemId] ? p.itemId : null;
    const workId = typeof p.workId === 'string' ? p.workId : null;
    if (!itemId && !workId) continue;
    const rot = p.rotation === 90 || p.rotation === 180 || p.rotation === 270 ? p.rotation : 0;
    out.push({
      placementId: p.placementId,
      villageId,
      buildingId: HOME_ID,
      itemId,
      workId,
      x: px,
      y: py,
      rotation: rot,
      variant: typeof p.variant === 'string' ? p.variant : 'default',
      surfaceId,
    });
    if (out.length >= HOME_MAX_PLACEMENTS) break;
  }
  return out;
}

/**
 * 집 상태(읽을 때 기본값 채움).
 *  · 저장된 home 이 없으면 기본 벽지·바닥·기본 배치로 새 HomeState 를 만들어 돌려준다(저장은 하지 않는다).
 *  · 값이 이상하면 그 항목만 기본값으로 되돌린다.
 */
export function homeStateOf(village: Pick<Village, 'home' | 'id'> | null | undefined): HomeState {
  const raw = village?.home;
  const villageId = village?.id ?? '';
  if (!raw || typeof raw !== 'object') {
    return {
      wallpaper: HOME_WALLPAPERS[0],
      floor: HOME_FLOORS[0],
      placements: defaultHomePlacements(villageId),
      displayWorkIds: [],
      pinMemoryIds: [],
      diaries: [],
    };
  }
  const placements = cleanPlacements(raw.placements, villageId);
  const home: HomeState = {
    wallpaper: isHomeWallpaper(raw.wallpaper) ? raw.wallpaper : HOME_WALLPAPERS[0],
    floor: isHomeFloor(raw.floor) ? raw.floor : HOME_FLOORS[0],
    // placements 가 undefined(옛/최소 백업)면 기본 배치를 채운다 — 빈 배열은 사용자가 비운 것으로 존중한다
    placements: Array.isArray(raw.placements) ? placements : defaultHomePlacements(villageId),
    displayWorkIds: Array.isArray(raw.displayWorkIds) ? raw.displayWorkIds.filter((x): x is string => typeof x === 'string').slice(0, HOME_WORK_SLOTS) : [],
    pinMemoryIds: Array.isArray(raw.pinMemoryIds) ? raw.pinMemoryIds.filter((x): x is string => typeof x === 'string').slice(0, HOME_PIN_SLOTS) : [],
    diaries: homeDiariesOf(village),
  };
  if (typeof raw.lastNightDay === 'number' && Number.isFinite(raw.lastNightDay)) home.lastNightDay = raw.lastNightDay;
  if (typeof raw.lastNightAt === 'number' && Number.isFinite(raw.lastNightAt)) home.lastNightAt = raw.lastNightAt;
  if (typeof raw.dayStartedAt === 'number' && Number.isFinite(raw.dayStartedAt)) home.dayStartedAt = raw.dayStartedAt;
  return home;
}

/** home 을 바꿔 새 데이터를 돌려준다 (village.updatedAt 도 갱신) */
export function withHome(data: GameData, home: HomeState, now = Date.now()): GameData {
  return { ...data, village: { ...data.village, home, updatedAt: now } };
}

/** 집 화면 동기화 서명 — 벽지·바닥·배치·액자·일기가 바뀌면 달라진다 */
export function homeSignatureOf(data: GameData): string {
  const h = homeStateOf(data.village);
  const frames = homeFrameWorksOf(data)
    .map((f) => `${f.workId}:${f.auto ? 'a' : 'p'}`)
    .join(',');
  return `${h.wallpaper}|${h.floor}|${h.placements.map((p) => `${p.placementId}:${p.itemId ?? p.workId}:${p.x},${p.y},${p.rotation},${p.surfaceId}`).join(';')}|${frames}|${(h.diaries ?? []).length}|${h.lastNightDay ?? '-'}`;
}

/**
 * 벽 액자에 걸 작품 고르기/내리기 (최대 HOME_WORK_SLOTS = 4).
 * 이미 고른 작품을 다시 누르면 내린다. 살아 있는 작품만 고를 수 있다.
 */
export function toggleHomeWork(data: GameData, workId: string, now = Date.now()): { data: GameData; ok: boolean; on: boolean; reason?: 'no_work' | 'full' } {
  const work = data.works.find((w) => w.id === workId);
  if (!work) return { data, ok: false, on: false, reason: 'no_work' };
  const home = homeStateOf(data.village);
  const cur = (home.displayWorkIds ?? []).filter((id) => data.works.some((w) => w.id === id));
  const has = cur.includes(workId);
  if (has) {
    const next = cur.filter((id) => id !== workId);
    // 고른 작품이 하나도 없게 되면 자동(화가 대표 그림)으로 돌아가도록 빈 목록을 그대로 저장한다
    return { data: withHome(data, { ...home, displayWorkIds: next }, now), ok: true, on: false };
  }
  if (cur.length >= HOME_WORK_SLOTS) return { data, ok: false, on: false, reason: 'full' };
  return { data: withHome(data, { ...home, displayWorkIds: [...cur, workId] }, now), ok: true, on: true };
}

/** 추억 게시판에 추억 카드 핀하기/빼기 (최대 HOME_PIN_SLOTS = 4) */
export function toggleHomePin(data: GameData, entryId: string, now = Date.now()): { data: GameData; ok: boolean; on: boolean; reason?: 'no_entry' | 'full' } {
  const entry = (data.village.memoryBook ?? []).find((e) => e.id === entryId);
  if (!entry) return { data, ok: false, on: false, reason: 'no_entry' };
  const home = homeStateOf(data.village);
  const cur = (home.pinMemoryIds ?? []).filter((id) => (data.village.memoryBook ?? []).some((e) => e.id === id));
  const has = cur.includes(entryId);
  if (has) return { data: withHome(data, { ...home, pinMemoryIds: cur.filter((id) => id !== entryId) }, now), ok: true, on: false };
  if (cur.length >= HOME_PIN_SLOTS) return { data, ok: false, on: false, reason: 'full' };
  return { data: withHome(data, { ...home, pinMemoryIds: [...cur, entryId] }, now), ok: true, on: true };
}

/** 집 벽지·바닥 바꾸기 — 기존 wp_* / fl_* 이고 해금된(itemUnlocks) 것만 */
export function applyHomeThemeItem(data: GameData, itemId: string, now = Date.now()): { data: GameData; ok: boolean; reason?: 'unknown_item' | 'locked' } {
  const def: ItemDefinition | undefined = ITEM_BY_ID[itemId];
  if (!def || (def.category !== 'wallpaper' && def.category !== 'floor')) return { data, ok: false, reason: 'unknown_item' };
  if (!data.itemUnlocks.some((u) => u.itemId === itemId)) return { data, ok: false, reason: 'locked' };
  const home = homeStateOf(data.village);
  if (def.category === 'wallpaper' && !isHomeWallpaper(itemId)) return { data, ok: false, reason: 'unknown_item' };
  if (def.category === 'floor' && !isHomeFloor(itemId)) return { data, ok: false, reason: 'unknown_item' };
  const next: HomeState = {
    ...home,
    ...(def.category === 'wallpaper' ? { wallpaper: itemId } : { floor: itemId }),
  };
  return { data: withHome(data, next, now), ok: true };
}

// ──────────────────────────────────────────────────────────
// 백업 검증 · 가져오기 재매핑 · 작품 삭제 정리
// ──────────────────────────────────────────────────────────

/** 백업 검증용 — 있으면 모양만 확인한다(옛 백업에는 없다). 오류 문구 또는 null */
export function validateHome(raw: unknown): string | null {
  if (raw === undefined) return null;
  if (!isObj(raw)) return '주인공의 집 정보가 잘못됐어요.';
  if (raw.wallpaper !== undefined && !isHomeWallpaper(raw.wallpaper)) return '집 벽지 정보가 잘못됐어요.';
  if (raw.floor !== undefined && !isHomeFloor(raw.floor)) return '집 바닥 정보가 잘못됐어요.';
  if (raw.placements !== undefined) {
    if (!Array.isArray(raw.placements)) return '집 가구 배치 정보가 잘못됐어요.';
    if (raw.placements.length > HOME_MAX_PLACEMENTS + 10) return '집 가구 배치가 너무 많아요.';
    for (const p of raw.placements) {
      if (!isObj(p)) return '집 가구 배치 정보가 잘못됐어요.';
      if (typeof p.placementId !== 'string' || !p.placementId) return '집 가구 배치 정보가 잘못됐어요.';
      if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) return '집 가구 배치 정보가 잘못됐어요.';
      if (p.itemId !== null && p.itemId !== undefined && (typeof p.itemId !== 'string' || !ITEM_BY_ID[p.itemId])) return '집 가구 배치 정보가 잘못됐어요.';
    }
  }
  if (raw.displayWorkIds !== undefined) {
    if (!Array.isArray(raw.displayWorkIds) || raw.displayWorkIds.length > HOME_WORK_SLOTS + 4 || raw.displayWorkIds.some((x) => typeof x !== 'string')) {
      return '집 벽 액자 정보가 잘못됐어요.';
    }
  }
  if (raw.pinMemoryIds !== undefined) {
    if (!Array.isArray(raw.pinMemoryIds) || raw.pinMemoryIds.length > HOME_PIN_SLOTS + 4 || raw.pinMemoryIds.some((x) => typeof x !== 'string')) {
      return '집 추억 게시판 정보가 잘못됐어요.';
    }
  }
  if (raw.diaries !== undefined) {
    if (!Array.isArray(raw.diaries) || raw.diaries.length > HOME_DIARY_KEEP + 20) return '밤 일기 정보가 잘못됐어요.';
    for (const d of raw.diaries) if (!isDiaryEntry(d)) return '밤 일기 정보가 잘못됐어요.';
  }
  for (const k of ['lastNightDay', 'lastNightAt', 'dayStartedAt'] as const) {
    if (raw[k] !== undefined && (typeof raw[k] !== 'number' || !Number.isFinite(raw[k]))) return '집 기록 정보가 잘못됐어요.';
  }
  return null;
}

/** 백업 가져오기 — 벽 액자에 걸린 작품 ID를 새 작품 ID로 옮긴다(없는 작품은 조용히 버린다) */
export function remapHomeWorkIds(home: HomeState | undefined, workMap: Map<string, string>, newVillageId: string): HomeState | undefined {
  if (!home) return home;
  const mapped: HomeState = {
    ...home,
    placements: (home.placements ?? []).map((p, i) => ({
      ...p,
      placementId: `home-${i}-${p.itemId ?? 'item'}`,
      villageId: newVillageId,
      buildingId: HOME_ID,
      workId: p.workId ? workMap.get(p.workId) ?? null : null,
    })),
  };
  if (Array.isArray(home.displayWorkIds)) {
    mapped.displayWorkIds = home.displayWorkIds.map((id) => workMap.get(id)).filter((id): id is string => !!id).slice(0, HOME_WORK_SLOTS);
  }
  return mapped;
}

/** 작품이 지워졌을 때 집에서 그 작품을 가리키는 참조를 비운다 (벽 액자·배치 workId) */
export function cleanHomeForDeletedWork(home: HomeState | undefined, workId: string): HomeState | undefined {
  if (!home) return home;
  let changed = false;
  const next: HomeState = { ...home };
  if (Array.isArray(home.displayWorkIds) && home.displayWorkIds.includes(workId)) {
    next.displayWorkIds = home.displayWorkIds.filter((id) => id !== workId);
    changed = true;
  }
  if (Array.isArray(home.placements) && home.placements.some((p) => p.workId === workId)) {
    next.placements = home.placements.filter((p) => p.workId !== workId);
    changed = true;
  }
  if (!changed) return home;
  return next;
}
