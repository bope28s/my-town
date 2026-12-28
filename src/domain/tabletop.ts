/**
 * 탁자 위 소품 올려놓기(tabletop) — 순수 계산 모듈 (DOM·Pixi 없음).
 *
 * 평평한 상판이 있는 가구(테이블·책상·카운터 등)는 `ItemDefinition.surfaceTop` 으로
 * 상판 윗면의 위치·크기와 소품 자리(slots)를 정의하고, 상판 위에 올릴 수 있는 소품은
 * `ItemDefinition.placement` 에 'tabletop' 을 포함한다.
 *
 * 상판 위 소품은 기존 `Placement` 레코드를 그대로 쓰되(저장 스키마 확장 없음 — 옛 저장과 100% 호환):
 *   surfaceId: 'table'
 *   hostPlacementId: 상판을 받쳐 주는 가구의 placementId
 *   tabletopSlot: 받침 가구 surfaceTop.slots 의 인덱스
 *   x, y: 받침 가구의 x, y (백업 검증·정렬을 위해 같은 칸을 적어 두고, 가구를 옮기면 함께 고친다)
 */
import type { GameData, ItemDefinition, Placement, SurfaceTop } from './types';
import { MAX_PLACEMENTS_PER_BUILDING } from './types';
import { ITEM_BY_ID } from '../data/catalog';

// ── 카탈로그 판정 ───────────────────────────────────────────

/** 이 소품을 탁자(상판) 위에 올릴 수 있는지 */
export function canBeTabletop(item: ItemDefinition | null | undefined): boolean {
  return !!item && !!item.placement && item.placement.includes('tabletop');
}

/** 이 가구가 소품을 올릴 수 있는 평평한 상판을 가졌는지 */
export function isTabletopHost(item: ItemDefinition | null | undefined): boolean {
  return !!item && item.supportsTabletop === true && !!item.surfaceTop && item.surfaceTop.slots.length > 0;
}

/** 상판 위에 놓인 소품 배치인지 */
export function isTabletopPlacement(p: Placement | null | undefined): boolean {
  return !!p && p.surfaceId === 'table';
}

// ── 배치 목록 조회 ──────────────────────────────────────────

/** 상판 위 소품을 받쳐 주는 가구(같은 건물·바닥·상판 지원 가구일 때만) */
export function tabletopHostOf(placements: Placement[], p: Placement): Placement | null {
  if (!isTabletopPlacement(p) || !p.hostPlacementId) return null;
  const host = placements.find((h) => h.placementId === p.hostPlacementId);
  if (!host || host.buildingId !== p.buildingId || host.surfaceId !== 'floor' || !host.itemId) return null;
  if (!isTabletopHost(ITEM_BY_ID[host.itemId])) return null;
  return host;
}

/** 한 가구 위에 올려진 상판 소품들 (자리 순) */
export function tabletopChildrenOf(placements: Placement[], hostPlacementId: string): Placement[] {
  return placements
    .filter((p) => p.surfaceId === 'table' && p.hostPlacementId === hostPlacementId)
    .sort((a, b) => (a.tabletopSlot ?? 0) - (b.tabletopSlot ?? 0));
}

/** 그 가구의 그 자리를 이미 쓰고 있는 소품 (ignorePlacementId 는 자기 자신 — 끌어 옮길 때) */
export function tabletopSlotOccupant(
  placements: Placement[],
  hostPlacementId: string,
  slot: number,
  ignorePlacementId?: string,
): Placement | null {
  return (
    placements.find(
      (p) =>
        p.surfaceId === 'table' &&
        p.hostPlacementId === hostPlacementId &&
        (p.tabletopSlot ?? 0) === slot &&
        p.placementId !== ignorePlacementId,
    ) ?? null
  );
}

// ── 배치 검증·추가·이동 ─────────────────────────────────────

export type TabletopReason =
  | 'no_item'
  | 'not_unlocked'
  | 'wrong_surface'
  | 'no_host'
  | 'host_invalid'
  | 'occupied'
  | 'out_of_bounds'
  | 'limit';

export interface TabletopCheck {
  ok: boolean;
  reason?: TabletopReason;
  /** 받침 가구 placement */
  host?: Placement;
}

/**
 * 상판 위 자리(hostPlacementId, slot)에 itemId 소품을 놓을 수 있는지.
 * - 받침 가구가 같은 건물 바닥에 있고 상판(surfaceTop)을 가져야 한다
 * - 소품이 상판에 올릴 수 있는 아이템이어야 한다 (해금 포함)
 * - 그 자리가 비어 있어야 한다 (ignorePlacementId 는 자기 자신)
 */
export function canPlaceTabletop(
  data: GameData,
  buildingId: string,
  itemId: string,
  hostPlacementId: string,
  slot: number,
  ignorePlacementId?: string,
): TabletopCheck {
  const item = ITEM_BY_ID[itemId];
  if (!item) return { ok: false, reason: 'no_item' };
  if (!data.itemUnlocks.some((u) => u.itemId === itemId)) return { ok: false, reason: 'not_unlocked' };
  if (!canBeTabletop(item)) return { ok: false, reason: 'wrong_surface' };
  const host = data.placements.find((p) => p.placementId === hostPlacementId);
  if (!host) return { ok: false, reason: 'no_host' };
  if (host.buildingId !== buildingId || host.surfaceId !== 'floor' || !host.itemId) return { ok: false, reason: 'host_invalid' };
  const hostItem = ITEM_BY_ID[host.itemId];
  if (!isTabletopHost(hostItem)) return { ok: false, reason: 'host_invalid' };
  const slots = hostItem!.surfaceTop!.slots;
  if (!Number.isInteger(slot) || slot < 0 || slot >= slots.length) return { ok: false, reason: 'out_of_bounds' };
  if (!ignorePlacementId) {
    const count = data.placements.filter((p) => p.buildingId === buildingId).length;
    if (count >= MAX_PLACEMENTS_PER_BUILDING) return { ok: false, reason: 'limit' };
  }
  if (tabletopSlotOccupant(data.placements, hostPlacementId, slot, ignorePlacementId)) return { ok: false, reason: 'occupied' };
  return { ok: true, host };
}

function touch(data: GameData, now: number): GameData {
  return {
    ...data,
    village: { ...data.village, updatedAt: now },
    slot: { ...data.slot, updatedAt: now, lastCheckpoint: { screen: data.slot.lastCheckpoint.screen, savedAt: now } },
  };
}

let tabletopCounter = 0;

/** 상판 위 자리에 소품을 새로 올린다 */
export function addTabletopPlacement(
  data: GameData,
  buildingId: string,
  itemId: string,
  hostPlacementId: string,
  slot: number,
  now = Date.now(),
): { data: GameData; ok: boolean; placement?: Placement; reason?: TabletopReason } {
  const check = canPlaceTabletop(data, buildingId, itemId, hostPlacementId, slot);
  if (!check.ok || !check.host) return { data, ok: false, reason: check.reason };
  tabletopCounter += 1;
  const placement: Placement = {
    placementId: `pl-${data.village.slotId}-tt${now.toString(36)}-${tabletopCounter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
    villageId: data.village.id,
    buildingId,
    itemId,
    workId: null,
    x: check.host.x,
    y: check.host.y,
    rotation: 0,
    variant: 'default',
    surfaceId: 'table',
    hostPlacementId,
    tabletopSlot: slot,
  };
  return { data: touch({ ...data, placements: [...data.placements, placement] }, now), ok: true, placement };
}

/** 상판 위 소품을 다른 자리(또는 다른 가구 위)로 옮긴다 */
export function moveTabletopPlacement(
  data: GameData,
  placementId: string,
  hostPlacementId: string,
  slot: number,
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: TabletopReason } {
  const pl = data.placements.find((p) => p.placementId === placementId);
  if (!pl || !pl.itemId) return { data, ok: false, reason: 'no_item' };
  // 바닥에 놓인 겸용 소품도 탁자 위로 옮길 수 있다 (기존 소품 자격·빈자리 검사는 canPlaceTabletop 이 그대로 한다)
  if (pl.surfaceId !== 'table' && pl.surfaceId !== 'floor') return { data, ok: false, reason: 'wrong_surface' };
  const check = canPlaceTabletop(data, pl.buildingId, pl.itemId, hostPlacementId, slot, placementId);
  if (!check.ok || !check.host) return { data, ok: false, reason: check.reason };
  return {
    data: touch(
      {
        ...data,
        placements: data.placements.map((p) =>
          p.placementId === placementId
            ? { ...p, x: check.host!.x, y: check.host!.y, rotation: 0 as const, surfaceId: 'table' as const, hostPlacementId, tabletopSlot: slot }
            : p,
        ),
      },
      now,
    ),
    ok: true,
  };
}

/**
 * 상판 위 (u,v) 지점에서 가장 가까운 자리를 고른다.
 * 비어 있는 자리 중 가장 가까운 곳을 먼저 고르고, 모두 찼으면 가장 가까운 자리를 'occupied' 로 돌려준다.
 */
export function nearestTabletopSlot(
  data: GameData,
  buildingId: string,
  itemId: string,
  hostPlacementId: string,
  u: number,
  v: number,
  ignorePlacementId?: string,
): { slot: number; ok: boolean; reason?: TabletopReason } {
  const host = data.placements.find((p) => p.placementId === hostPlacementId);
  const hostItem = host?.itemId ? ITEM_BY_ID[host.itemId] : null;
  if (!host || !isTabletopHost(hostItem)) return { slot: 0, ok: false, reason: 'host_invalid' };
  const slots = hostItem!.surfaceTop!.slots;
  const ranked = slots
    .map((s, index) => ({ index, d: (s.u - u) * (s.u - u) + (s.v - v) * (s.v - v) }))
    .sort((a, b) => a.d - b.d || a.index - b.index);
  for (const c of ranked) {
    const chk = canPlaceTabletop(data, buildingId, itemId, hostPlacementId, c.index, ignorePlacementId);
    if (chk.ok) return { slot: c.index, ok: true };
  }
  const firstReason = canPlaceTabletop(data, buildingId, itemId, hostPlacementId, ranked[0].index, ignorePlacementId).reason;
  return { slot: ranked[0].index, ok: false, reason: firstReason ?? 'occupied' };
}

// ── 상판 기하 ───────────────────────────────────────────────

/** 받침 가구 스프라이트의 화면 상자 (InteriorScene.itemMetrics 결과 중 위치·크기) */
export interface HostSpriteBox {
  /** 스프라이트 가로 중심 (논리 좌표) */
  cx: number;
  /** 스프라이트 아래 끝 (anchor 0.5,1 이 놓이는 y) */
  bottom: number;
  w: number;
  h: number;
  /** 90/270도 회전으로 좌우 반전해서 그려지는지 */
  flipped: boolean;
}

/** 상판 위 정규화 자리 (u,v) → 논리 좌표 (상판 윗면 위의 점) */
export function surfaceTopPoint(st: SurfaceTop, box: HostSpriteBox, u: number, v: number): { x: number; y: number } {
  const nx = st.cx + u * st.halfW;
  const ny = st.cy + v * st.halfH;
  const dir = box.flipped ? -1 : 1;
  return {
    x: box.cx + (nx - 0.5) * box.w * dir,
    y: box.bottom - box.h + ny * box.h,
  };
}

/** 논리 좌표 → 상판 위 정규화 자리 (u,v) — surfaceTopPoint 의 역변환 */
export function surfaceTopUV(st: SurfaceTop, box: HostSpriteBox, lx: number, ly: number): { u: number; v: number } {
  const dir = box.flipped ? -1 : 1;
  const nx = 0.5 + (lx - box.cx) / (box.w * dir);
  const ny = (ly - (box.bottom - box.h)) / box.h;
  return { u: (nx - st.cx) / st.halfW, v: (ny - st.cy) / st.halfH };
}

/** (u,v) 가 상판 윗면 안인지 — margin 1 = 상판 경계 그대로, 1.08 = 손가락으로 잡기 좋게 살짝 여유 */
export function surfaceTopContains(st: SurfaceTop, u: number, v: number, margin = 1): boolean {
  if (st.shape === 'round') return u * u + v * v <= margin * margin;
  return Math.abs(u) + Math.abs(v) <= margin;
}

/** 상판 위 소품의 그려지는 크기 — 받침 가구 그림 높이 × itemScale × 소품 배율 */
export function tabletopPropSize(st: SurfaceTop, box: HostSpriteBox, prop: ItemDefinition, aspect: number): { w: number; h: number } {
  const h = box.h * st.itemScale * (prop.tabletopScale ?? 1);
  return { w: h * aspect, h };
}

// ── 소품 그림 여백 보정 (밑바닥이 그림자 타원 정중앙에 딱 붙도록) ───────────

/** 소품 PNG 의 보이는 부분(불투명 픽셀) 위치 — 캔버스 기준 비율(0~1) */
export interface PropArtTrim {
  /** 보이는 그림의 가로 중심 */
  cx: number;
  /** 보이는 그림 아래 끝 ~ 캔버스 바닥까지의 투명 여백 비율 */
  padBottom: number;
}

const propTrimCache = new WeakMap<HTMLCanvasElement, PropArtTrim>();

/** 소품 캔버스의 불투명 영역을 재어 아래 여백·가로 중심을 구한다 (캔버스마다 한 번만 계산) */
export function propArtTrim(canvas: HTMLCanvasElement): PropArtTrim {
  const hit = propTrimCache.get(canvas);
  if (hit) return hit;
  let trim: PropArtTrim = { cx: 0.5, padBottom: 0 };
  try {
    const W = canvas.width;
    const H = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const data = W > 0 && H > 0 ? ctx?.getImageData(0, 0, W, H).data : undefined;
    if (data) {
      let xMin = W;
      let xMax = -1;
      let yMax = -1;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (data[(y * W + x) * 4 + 3] > 16) {
            if (x < xMin) xMin = x;
            if (x > xMax) xMax = x;
            if (y > yMax) yMax = y;
          }
        }
      }
      if (yMax >= 0) trim = { cx: (xMin + xMax + 1) / 2 / W, padBottom: (H - 1 - yMax) / H };
    }
  } catch {
    /* 캔버스를 읽을 수 없으면 보정 없이 그린다 */
  }
  propTrimCache.set(canvas, trim);
  return trim;
}

/**
 * 상판 자리 점(pos)에 소품을 놓을 때 — 스프라이트(anchor 0.5, 1)의 위치 보정값.
 * 그림 아래 투명 여백만큼 내리고 가로 중심을 맞춰, 보이는 밑바닥 가운데가 정확히 pos 에 닿게 한다.
 * (그림자 타원 중심도 같은 pos 에 두면 소품이 그림자 위에 붙어 선다)
 */
export function tabletopPropGround(trim: PropArtTrim, size: { w: number; h: number }): { dx: number; dy: number } {
  return { dx: -(trim.cx - 0.5) * size.w, dy: trim.padBottom * size.h };
}

// ── 저장 데이터 정리(하위 호환) ─────────────────────────────

/**
 * 저장된 배치 목록에서 상판 위 소품 연결을 점검·정리한다 (마이그레이션·불러오기용).
 *  · 받침 가구가 없거나 상판이 없는 가구면 그 소품을 뺀다 (그려 줄 수 없는 유령 배치 방지)
 *  · 자리 번호가 범위 밖이면 비어 있는 자리로 옮기고, 빈 자리가 없으면 뺀다
 *  · 받침 가구의 x, y 와 어긋난 x, y 는 받침 가구에 맞춘다
 *  · 옛 저장(surfaceId 'floor'/'wall' 뿐)은 그대로 둔다 — 바뀐 게 없으면 changed=false
 */
export function normalizeTabletopPlacements(placements: Placement[]): { placements: Placement[]; changed: boolean } {
  const hasTabletop = placements.some((p) => p.surfaceId === 'table' || p.hostPlacementId !== undefined || p.tabletopSlot !== undefined);
  if (!hasTabletop) return { placements, changed: false };
  const byId = new Map(placements.map((p) => [p.placementId, p]));
  const taken = new Map<string, Set<number>>();
  let changed = false;
  const out: Placement[] = [];
  for (const p of placements) {
    if (p.surfaceId !== 'table') {
      out.push(p);
      continue;
    }
    const item = p.itemId ? ITEM_BY_ID[p.itemId] : null;
    const host = p.hostPlacementId ? byId.get(p.hostPlacementId) : undefined;
    const hostItem = host?.itemId ? ITEM_BY_ID[host.itemId] : null;
    const validHost =
      !!host && host.placementId !== p.placementId && host.buildingId === p.buildingId && host.surfaceId === 'floor' && isTabletopHost(hostItem);
    if (!item || !canBeTabletop(item) || !validHost) {
      changed = true; // 유령 상판 배치 — 뺀다
      continue;
    }
    const st = hostItem!.surfaceTop!;
    const used = taken.get(host!.placementId) ?? new Set<number>();
    let slot = typeof p.tabletopSlot === 'number' && Number.isInteger(p.tabletopSlot) ? p.tabletopSlot : -1;
    if (slot < 0 || slot >= st.slots.length || used.has(slot)) {
      slot = st.slots.findIndex((_, i) => !used.has(i));
      changed = true;
      if (slot < 0) continue; // 빈 자리가 없으면 뺀다
    }
    used.add(slot);
    taken.set(host!.placementId, used);
    if (p.x !== host!.x || p.y !== host!.y || p.tabletopSlot !== slot || p.rotation !== 0) {
      changed = true;
      out.push({ ...p, x: host!.x, y: host!.y, rotation: 0, tabletopSlot: slot });
    } else {
      out.push(p);
    }
  }
  return changed ? { placements: out, changed: true } : { placements, changed: false };
}
