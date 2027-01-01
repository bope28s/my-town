import { useEffect, useRef } from 'react';
import type { Application, Container } from 'pixi.js';
import { usePixiApp, addTickerFn, canvasSprite, Graphics, makeLayer, texFromCanvas, texFromImage, Sprite } from './kit';
import type { Building, GameData, ItemDefinition, JobId, Placement, Resident, Rotation, SurfaceId } from '../domain/types';
import { ITEM_BY_ID, JOB_DISPLAY_ITEM, DEFAULT_THEME_BY_JOB, roomShellPath, INITIAL_PLAYER_SPOT_PREF } from '../data/catalog';
import { ROOM_COLS, ROOM_ROWS } from '../data/baker';
import { canPlace, footprintOf } from '../domain/logic';
import {
  canBeTabletop,
  isTabletopHost,
  nearestTabletopSlot,
  surfaceTopPoint,
  surfaceTopUV,
  surfaceTopContains,
  tabletopPropSize,
  tabletopPropGround,
  propArtTrim,
  tabletopSlotOccupant,
  type HostSpriteBox,
} from '../domain/tabletop';
import { floorSpriteMetrics } from '../domain/interiorMetrics';
import { crewOfShop, protagonistOf } from '../domain/firstJob';
import {
  VISITOR_FIRST_DELAY,
  VISITOR_GAP_MIN,
  VISITOR_GAP_MAX,
  VISITOR_STAY,
  VISITOR_BUBBLE_FIRST,
  VISITOR_BUBBLE_EVERY,
  VISITOR_BUBBLE_DUR,
  VISITOR_SPOT_SLOTS,
  buildVisitorLines,
  pickVisitorFor,
  pickVisitorSlot,
  visitorAccentColor,
  visitorKindOf,
} from '../domain/interiorVisit';
import { getItemArtCanvas, wallpaperColors, floorColors } from '../render/items';
import { renderWorkTransparentCanvas, workPayloadOf } from '../render/works';
import type { Work } from '../domain/types';
import { getImage, assetSize } from '../assets';
import { getResidentSprite, type WornLook } from '../render/resident';
import { wornWorkOf } from '../domain/villageEvents';
import { placeCrewBubble } from '../domain/crewBubble';
import type { FashionWorkPayload } from '../domain/types';
import { sound } from '../audio/sound';

/** v3 3단계: 주민이 입고 있는 부티크 옷 작품 → 착용 렌더용 WornLook */
function wornLookOfResident(data: GameData, resident: Resident | null | undefined): WornLook | null {
  const w = wornWorkOf(data, resident);
  if (!w) return null;
  return { id: w.id, payload: w.payload as unknown as FashionWorkPayload };
}

const clampNum = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * 넓고 깨끗한 2:1 아이소메트릭 빵집 내부 (room-shell.jpg 1005×655 좌표계)
 *  - 빈 방 셸의 헤링본 바닥 마름모를 정확한 2:1 마름모로 보정해 두었다.
 *  - 9×5 바닥 격자를 정확한 2:1 아이소메트릭 좌표로 매핑 (U·V 기울기 0.5)
 *  - 벽 장식(창문·액자·시계 등)은 오른쪽 뒤 벽면에 배치
 */
export const ROOM = {
  COLS: ROOM_COLS,
  ROWS: ROOM_ROWS,
  W: 1005,
  H: 655,
  ORIGIN_X: 448,
  ORIGIN_Y: 194.5,
  U_X: 45.889,
  U_Y: 22.944,
  V_X: -82.6,
  V_Y: 41.3,
  WALL_H: 176,
  BASEBOARD: 10,
};

/** 벽면(오른쪽 뒤 벽) 기울기 — 2:1 아이소메트릭 */
export const WALL_SKEW = Math.atan(ROOM.U_Y / ROOM.U_X);

/** 실내 확대 상한 배율 (기본 맞춤 배율 대비) */
export const INTERIOR_MAX_ZOOM = 2.5;

/**
 * 라운드9: 그 가게의 전담 크루가 서서 주인공을 맞이하는 자리 (카운터·안쪽 작업 공간 근처).
 * 방문 크루(VISITOR_SPOT_SLOTS)와 겹치지 않도록 앞쪽 자리 [2,4]·[6,4] 를 피하고, 가구가 놓인 칸은 건너뛴다.
 */
export const CREW_SPOT_PREF: ReadonlyArray<readonly [number, number]> = [
  [1, 2],
  [7, 2],
  [1, 1],
  [7, 1],
  [3, 2],
  [5, 2],
  [2, 2],
  [6, 2],
  [0, 2],
  [8, 2],
];

export interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RegionRect {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  bottom: number;
}

/** 격자 좌표(연속값) → 화면 논리 좌표 */
export function isoPoint(u: number, v: number): { x: number; y: number } {
  return {
    x: ROOM.ORIGIN_X + u * ROOM.U_X + v * ROOM.V_X,
    y: ROOM.ORIGIN_Y + u * ROOM.U_Y + v * ROOM.V_Y,
  };
}

/** 화면 논리 좌표 → 격자 좌표(연속값) */
export function isoInverse(lx: number, ly: number): { u: number; v: number } {
  const dx = lx - ROOM.ORIGIN_X;
  const dy = ly - ROOM.ORIGIN_Y;
  const det = ROOM.U_X * ROOM.V_Y - ROOM.V_X * ROOM.U_Y;
  return {
    u: (dx * ROOM.V_Y - ROOM.V_X * dy) / det,
    v: (ROOM.U_X * dy - ROOM.U_Y * dx) / det,
  };
}

export function cellPoly(col: number, row: number, w = 1, h = 1): Array<{ x: number; y: number }> {
  return [isoPoint(col, row), isoPoint(col + w, row), isoPoint(col + w, row + h), isoPoint(col, row + h)];
}

export function regionRect(x: number, y: number, w: number, h: number): RegionRect {
  const pts = cellPoly(x, y, w, h);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return { x: left, y: top, w: right - left, h: bottom - top, cx: (left + right) / 2, cy: (top + bottom) / 2, bottom };
}

export function cellRect(col: number, row: number): CellRect {
  const r = regionRect(col, row, 1, 1);
  return { x: r.x, y: r.y, w: r.w, h: r.h };
}

/** 벽 장식이 붙는 오른쪽 뒤 벽면 영역 (v=0 선을 따라 위로 세운 벽면) */
export function wallRect(x: number, w: number): RegionRect {
  const bl = isoPoint(x, 0);
  const br = isoPoint(x + w, 0);
  const baseOff = ROOM.BASEBOARD;
  const yBaseL = bl.y - baseOff;
  const yBaseR = br.y - baseOff;
  const topL = yBaseL - (ROOM.WALL_H - baseOff);
  const topR = yBaseR - (ROOM.WALL_H - baseOff);
  const left = Math.min(bl.x, br.x);
  const right = Math.max(bl.x, br.x);
  const top = Math.min(topL, topR);
  const bottom = Math.max(yBaseL, yBaseR);
  return { x: left, y: top, w: right - left, h: bottom - top, cx: (left + right) / 2, cy: (top + bottom) / 2, bottom };
}

function clampCell(item: ItemDefinition, x: number, y: number, rot: Rotation, surface: SurfaceId): { x: number; y: number } {
  const fp = footprintOf(item, x, y, rot);
  const maxX = Math.max(0, ROOM.COLS - fp.w);
  if (surface === 'wall') return { x: Math.max(0, Math.min(maxX, x)), y: 0 };
  const maxY = Math.max(0, ROOM.ROWS - fp.h);
  return { x: Math.max(0, Math.min(maxX, x)), y: Math.max(0, Math.min(maxY, y)) };
}

function cellAtLogical(lx: number, ly: number): { surface: 'wall' | 'floor' | 'outside'; col: number; row: number } {
  const { u, v } = isoInverse(lx, ly);
  if (u >= 0 && u < ROOM.COLS && v >= 0 && v < ROOM.ROWS) {
    return { surface: 'floor', col: Math.floor(u), row: Math.floor(v) };
  }
  if (u >= 0 && u < ROOM.COLS && v < 0) {
    const edgeY = ROOM.ORIGIN_Y + u * ROOM.U_Y;
    const height = edgeY - ly;
    if (height >= ROOM.BASEBOARD && height <= ROOM.WALL_H + 8 && v > -5) {
      return { surface: 'wall', col: Math.min(ROOM.COLS - 1, Math.floor(u)), row: 0 };
    }
  }
  return { surface: 'outside', col: 0, row: 0 };
}

export interface PreviewState {
  itemId: string;
  x: number;
  y: number;
  rotation: Rotation;
  surface: SurfaceId;
  valid: boolean;
  reason?: string;
  /** surface==='table' 일 때 — 받침 가구 placementId */
  hostPlacementId?: string;
  /** surface==='table' 일 때 — 받침 가구의 소품 자리 번호 */
  tabletopSlot?: number;
}

export interface GuideState {
  active: boolean;
  mode: 'idle' | 'grid' | 'target' | 'player';
  placing: boolean;
  targetValid: boolean | null;
  green: number;
  red: number;
  targetGreen: number;
  targetRed: number;
}

export interface InteriorApi {
  computePreview(itemId: string, clientX: number, clientY: number, rotation?: Rotation): PreviewState;
  cellToClient(x: number, y: number, w: number, h: number, surface: SurfaceId): { x: number; y: number } | null;
  placementToClient(placementId: string): { x: number; y: number } | null;
  logicalToClient(lx: number, ly: number): { x: number; y: number } | null;
  /** 플레이어 캐릭터의 현재 화면 좌표(가슴 높이) — 누르기·드래그 검증용 */
  getPlayerClientPoint(): { x: number; y: number } | null;
  /** 가구 바닥 칸(col,row)의 화면 중심 좌표 */
  playerCellToClient(col: number, row: number): { x: number; y: number };
  /** 바닥 칸(col,row)에 가구가 없어 캐릭터가 설 수 있는지 */
  isCellFree(col: number, row: number): boolean;
  /** 실내 확대·축소 (기본 1 ~ 최대 INTERIOR_MAX_ZOOM). clientX/Y 를 주면 그 지점을 중심으로 확대한다 */
  zoomBy(factor: number, clientX?: number, clientY?: number): void;
  /** 확대·이동을 기본(맞춤 100%)으로 되돌린다 */
  resetView(): void;
  /** v1.3 — 저장해 둔 방 위치·배율로 되돌린다 (공간 꾸미기 종료 뒤 같은 시점으로 복귀) */
  setView(zoom: number, cx: number, cy: number): void;
  getView(): { scale: number; ox: number; oy: number; vw: number; vh: number; zoom: number; baseScale: number; cx: number; cy: number };
  getGuideState(): GuideState;
  getSnapshot(): {
    placements: Array<{ placementId: string; itemId: string | null; x: number; y: number; rotation: Rotation; surfaceId: SurfaceId; hostPlacementId?: string; tabletopSlot?: number }>;
    player: { col: number; row: number; x: number; y: number; moving: boolean; selected: boolean; bob: number; reaction: boolean } | null;
    visitor: VisitorSnapshot | null;
    /** 라운드9: 실내 담당 크루(주인공과 다른 전담 크루가 있을 때) */
    crew: { residentId: string; name: string; col: number; row: number; x: number; y: number; bodyClient: VisitorScreenRect; bubbleText: string | null; bubbleClient: VisitorScreenRect | null } | null;
  };
  /** 담당 크루 몸(가슴 높이)의 화면 좌표 — 누르기 검증용 */
  getCrewClientPoint(): { x: number; y: number } | null;
  /** 방문 크루를 지금 바로 불러온다(검증·테스트용) — residentId 를 주면 그 주민을 데려온다 */
  forceVisit(residentId?: string | null): boolean;
  /** 방문 크루를 지금 내보낸다 */
  endVisit(): void;
  /** 방문 크루·손님이 설 수 있는 고정 자리 목록 */
  getVisitorSlots(): ReadonlyArray<readonly [number, number]>;
  /** 탁자 위 소품 자리의 화면 좌표 — 누르기·검증용 (slot 생략 시 0번 자리) */
  hostSlotToClient(hostPlacementId: string, slot?: number): { x: number; y: number } | null;
  /** 상판이 있는 가구들과 그 위 소품 자리 목록 — 검증·자리 안내용 */
  getTabletopTargets(): Array<{
    placementId: string;
    itemId: string;
    slots: Array<{ index: number; u: number; v: number; x: number; y: number; occupiedBy: string | null }>;
  }>;
}

export interface VisitorScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface VisitorSnapshot {
  residentId: string;
  name: string;
  kind: 'crew' | 'guide';
  jobId: JobId | null;
  col: number;
  row: number;
  slot: [number, number];
  x: number;
  y: number;
  state: 'entering' | 'staying' | 'leaving';
  moving: boolean;
  /** 방문 크루 몸(화면 좌표) — 주인공·가구와 겹침 검증용 */
  bodyClient: VisitorScreenRect;
  bubble: { text: string; life: number; dur: number; client: VisitorScreenRect } | null;
}

interface Props {
  data: GameData;
  building: Building;
  placements: Placement[];
  selectedPlacementId: string | null;
  pendingItemId: string | null;
  dragGhost: { itemId: string; clientX: number; clientY: number } | null;
  reducedMotion: boolean;
  /** 플레이어 캐릭터가 지금 선택(이동 대기) 상태인지 */
  playerSelected: boolean;
  onSelect: (placementId: string | null) => void;
  onRequestMove: (placementId: string, x: number, y: number, tabletop?: { hostPlacementId: string; slot: number }) => void;
  onRequestAdd: (preview: PreviewState) => void;
  /** 플레이어 캐릭터를 바닥 칸으로 옮긴 결과를 저장소에 전달 */
  onRequestPlayerPos: (col: number, row: number) => void;
  /** 플레이어 캐릭터 선택 상태 변경 */
  onPlayerSelectChange: (selected: boolean) => void;
  /** 실내 확대 배율(1 = 맞춤)이 바뀔 때 알림 */
  onZoomChange?: (zoom: number) => void;
  /** 라운드9: 담당 크루 말풍선에 띄울 한 줄 (현재 주문/부탁 안내) */
  crewBubble?: string | null;
  /** 라운드9 마무리: 담당 크루 말풍선이 가리지 않아야 할 실내 상단 HUD 사각형(캔버스 기준) */
  crewBubbleAvoid?: ReadonlyArray<VisitorScreenRect>;
  /** 라운드9: 담당 크루를 탭했을 때 */
  onCrewTap?: () => void;
  /** v1.3 — 공간 꾸미기 모드. false(평소)면 가구를 끌어 옮길 수 없다 */
  decorMode?: boolean;
  /** v1.3 — 말풍선이 없을 때 크루 머리 위에 작게 띄우는 핀(수락·보고 대기 표시) */
  crewPin?: { label: string; color: string } | null;
  /** v1.3 — 평소 모드에서 가구를 끌려 할 때 최초 1회 안내 */
  onMoveBlocked?: () => void;
  /** v1.3 — 빈 곳을 탭했을 때 (말풍선 즉시 닫기) */
  onBackgroundTap?: () => void;
  bindApi?: (api: InteriorApi | null) => void;
}

// ── 가구 옆 반응 말풍선(하트/음표/반짝) 캔버스 — 작고 옅게 ──────────
const reactionCache: HTMLCanvasElement[] = [];
function getReactionCanvas(kind: number): HTMLCanvasElement {
  if (reactionCache[kind]) return reactionCache[kind];
  const c = document.createElement('canvas');
  c.width = 88;
  c.height = 96;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(2, 2);
  const w = 44;
  const h = 48;
  const rr = (x: number, y: number, ww: number, hh: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + ww, y, x + ww, y + hh, r);
    ctx.arcTo(x + ww, y + hh, x, y + hh, r);
    ctx.arcTo(x, y + hh, x, y, r);
    ctx.arcTo(x, y, x + ww, y, r);
    ctx.closePath();
  };
  ctx.save();
  ctx.shadowColor = 'rgba(85,75,69,0.22)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  rr(4, 3, w - 8, h - 16, 13);
  ctx.fillStyle = 'rgba(255, 253, 248, 0.96)';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 5, h - 14);
  ctx.lineTo(w / 2, h - 4);
  ctx.lineTo(w / 2 + 5, h - 14);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 253, 248, 0.96)';
  ctx.fill();
  const conf = [
    { g: '♥', col: '#e38888' },
    { g: '♪', col: '#6c9bb3' },
    { g: '✦', col: '#cfa452' },
  ][kind % 3];
  rr(4, 3, w - 8, h - 16, 13);
  ctx.strokeStyle = conf.col;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.font = '22px "Jua", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = conf.col;
  ctx.fillText(conf.g, w / 2, (h - 12) / 2 + 2);
  reactionCache[kind] = c;
  return c;
}

// ── 방문 크루 칭찬 말풍선 캔버스 (이름표 + 1~3줄 문장) — 화면 좌표 레이어에 고정 크기로 띄운다 ──
const visitorBubbleCache = new Map<string, { canvas: HTMLCanvasElement; pxW: number; pxH: number }>();
const VISITOR_BUBBLE_FONT_NAME = '700 12px "Jua", "Noto Sans KR", sans-serif';
const VISITOR_BUBBLE_FONT_MSG = '700 16px "Jua", "Noto Sans KR", sans-serif';
const VISITOR_BUBBLE_MAX_W = 172; // 논리 px (2x 캔버스에서 344px)
const VISITOR_BUBBLE_PAD = 11;
const VISITOR_BUBBLE_LINE_H = 21;

function getVisitorBubbleCanvas(name: string, text: string, accent: string): { canvas: HTMLCanvasElement; pxW: number; pxH: number } {
  const key = `${name}|${accent}|${text}`;
  const hit = visitorBubbleCache.get(key);
  if (hit) return hit;
  const measure = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
  measure.font = VISITOR_BUBBLE_FONT_MSG;
  const lines: string[] = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const trial = cur ? `${cur} ${word}` : word;
    if (!cur || measure.measureText(trial).width <= VISITOR_BUBBLE_MAX_W) cur = trial;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  measure.font = VISITOR_BUBBLE_FONT_NAME;
  const nameW = measure.measureText(name).width;
  measure.font = VISITOR_BUBBLE_FONT_MSG;
  const msgW = Math.max(...lines.map((l) => measure.measureText(l).width), 40);
  const w = Math.ceil(Math.min(VISITOR_BUBBLE_MAX_W + VISITOR_BUBBLE_PAD * 2, Math.max(nameW, msgW) + VISITOR_BUBBLE_PAD * 2 + 6));
  const h = Math.ceil(VISITOR_BUBBLE_PAD + 15 + lines.length * VISITOR_BUBBLE_LINE_H + VISITOR_BUBBLE_PAD + 8);
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(2, 2);
  const rr = (x: number, y: number, ww: number, hh: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + ww, y, x + ww, y + hh, r);
    ctx.arcTo(x + ww, y + hh, x, y + hh, r);
    ctx.arcTo(x, y + hh, x, y, r);
    ctx.arcTo(x, y, x + ww, y, r);
    ctx.closePath();
  };
  ctx.save();
  ctx.shadowColor = 'rgba(85,75,69,0.22)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  rr(2, 2, w - 4, h - 10, 13);
  ctx.fillStyle = 'rgba(255, 253, 248, 0.97)';
  ctx.fill();
  ctx.restore();
  // 말풍선 꼬리
  ctx.beginPath();
  ctx.moveTo(w / 2 - 6, h - 10);
  ctx.lineTo(w / 2, h - 1);
  ctx.lineTo(w / 2 + 6, h - 10);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 253, 248, 0.97)';
  ctx.fill();
  rr(2, 2, w - 4, h - 10, 13);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  // 이름표
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = VISITOR_BUBBLE_FONT_NAME;
  ctx.fillStyle = accent;
  ctx.fillText(name, VISITOR_BUBBLE_PAD, VISITOR_BUBBLE_PAD - 2);
  // 칭찬 문장
  ctx.textAlign = 'center';
  ctx.font = VISITOR_BUBBLE_FONT_MSG;
  ctx.fillStyle = '#554B45';
  const startY = VISITOR_BUBBLE_PAD + 15;
  lines.forEach((l, i) => ctx.fillText(l, w / 2, startY + i * VISITOR_BUBBLE_LINE_H));
  const result = { canvas, pxW: canvas.width, pxH: canvas.height };
  visitorBubbleCache.set(key, result);
  if (visitorBubbleCache.size > 60) {
    const first = visitorBubbleCache.keys().next().value;
    if (first !== undefined) visitorBubbleCache.delete(first);
  }
  return result;
}

// ── 테마 덧칠 오버레이 캔버스 ──────────────────────────────
const overlayCache = new Map<string, HTMLCanvasElement>();

function tracePoly(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

function floorPolyPts(): Array<[number, number]> {
  return [isoPoint(0, 0), isoPoint(ROOM.COLS, 0), isoPoint(ROOM.COLS, ROOM.ROWS), isoPoint(0, ROOM.ROWS)].map((p) => [p.x, p.y] as [number, number]);
}

function wallPolyPts(side: 'left' | 'right'): Array<[number, number]> {
  const base = side === 'left'
    ? [isoPoint(0, ROOM.ROWS), isoPoint(0, 0)]
    : [isoPoint(0, 0), isoPoint(ROOM.COLS, 0)];
  const up = ROOM.WALL_H - 4;
  const down = ROOM.BASEBOARD - 2;
  return [
    [base[0].x, base[0].y - down],
    [base[1].x, base[1].y - down],
    [base[1].x, base[1].y - up],
    [base[0].x, base[0].y - up],
  ];
}

function getThemeOverlay(wallpaperId: string, floorId: string): HTMLCanvasElement | null {
  const key = `${wallpaperId}|${floorId}`;
  if (overlayCache.has(key)) return overlayCache.get(key)!;
  const isDefaultWall = wallpaperId === 'wp_cream';
  const isDefaultFloor = floorId === 'fl_wood';
  if (isDefaultWall && isDefaultFloor) {
    overlayCache.set(key, null as unknown as HTMLCanvasElement);
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = ROOM.W;
  canvas.height = ROOM.H;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;

  // 벽지
  if (!isDefaultWall) {
    const wc = wallpaperColors(wallpaperId);
    for (const poly of [wallPolyPts('left'), wallPolyPts('right')]) {
      ctx.save();
      tracePoly(ctx, poly);
      ctx.clip();
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = wc.base;
      ctx.fill();
      ctx.globalAlpha = 0.4;
      if (wallpaperId === 'wp_mint') {
        ctx.fillStyle = wc.accent;
        for (let y = 14; y < 460; y += 34) {
          for (let x = 20; x < ROOM.W; x += 34) {
            ctx.beginPath();
            ctx.arc(x + ((y / 34) % 2) * 17, y, 3.6, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (wallpaperId === 'wp_peach') {
        ctx.fillStyle = wc.accent;
        for (let x = 10; x < ROOM.W; x += 46) ctx.fillRect(x, 0, 20, ROOM.H);
      } else if (wallpaperId === 'wp_sky') {
        ctx.fillStyle = '#FFFFFF';
        for (let i = 0; i < 16; i++) {
          const cx = 60 + ((i * 97) % (ROOM.W - 120));
          const cy = 40 + ((i * 53) % 320);
          ctx.beginPath();
          ctx.ellipse(cx, cy, 26, 10, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 16, cy - 6, 18, 10, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  // 바닥
  if (!isDefaultFloor) {
    const fc = floorColors(floorId);
    ctx.save();
    tracePoly(ctx, floorPolyPts());
    ctx.clip();
    ctx.fillStyle = fc.base;
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 0.74;
    for (let r = 0; r < ROOM.ROWS; r++) {
      for (let c = 0; c < ROOM.COLS; c++) {
        const alt = (c + r) % 2 === 0;
        ctx.fillStyle = alt ? fc.base : fc.alt;
        tracePoly(
          ctx,
          cellPoly(c, r).map((p) => [p.x, p.y] as [number, number]),
        );
        ctx.fill();
        if (floorId === 'fl_pink' && (c + r) % 2 === 0) {
          const cc = isoPoint(c + 0.5, r + 0.5);
          ctx.fillStyle = fc.accent;
          ctx.beginPath();
          ctx.ellipse(cc.x, cc.y, 8, 3.8, 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
        if (floorId === 'fl_mint') {
          const cc = isoPoint(c + 0.5, r + 0.5);
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          ctx.beginPath();
          ctx.arc(cc.x, cc.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
  overlayCache.set(key, canvas);
  return canvas;
}

// ── 접지 그림자 캔버스 (2:1 타원형 부드러운 그림자) ─────────
let shadowCanvasCache: HTMLCanvasElement | null = null;
function getContactShadowCanvas(): HTMLCanvasElement {
  if (shadowCanvasCache) return shadowCanvasCache;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.save();
  ctx.translate(128, 64);
  ctx.scale(1, 0.5);
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 126);
  g.addColorStop(0, 'rgba(70, 58, 50, 0.42)');
  g.addColorStop(0.55, 'rgba(70, 58, 50, 0.24)');
  g.addColorStop(1, 'rgba(70, 58, 50, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 126, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  shadowCanvasCache = c;
  return c;
}

// ── 아이템 표시 크기 계산 ───────────────────────────────
function itemMetrics(p: Placement, item: ItemDefinition, canvas: HTMLCanvasElement): { cx: number; bottom: number; w: number; h: number; rr: RegionRect } {
  if (p.surfaceId === 'wall') {
    const wr = wallRect(p.x, item.size.w);
    const aspect = canvas.width / Math.max(1, canvas.height);
    let w = wr.w * 0.66;
    let h = w / aspect;
    const maxH = wr.h * 0.66;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    return { cx: wr.cx, bottom: wr.cy + h / 2, w, h, rr: wr };
  }
  const fp = footprintOf(item, p.x, p.y, p.rotation);
  if (item.layer === 'ground') {
    const rr = regionRect(p.x, p.y, fp.w, fp.h);
    return { cx: rr.cx, bottom: rr.bottom, w: rr.w * 1.04, h: rr.h * 1.04, rr };
  }
  const aspect = canvas.width / Math.max(1, canvas.height);
  // 회전해도 같은 기준 스케일(원래 칸 item.size 로 높이를 정한다) · 발밑 접지 중심은 칸 정중앙 아래
  const m = floorSpriteMetrics(ROOM, item, p.x, p.y, fp, aspect);
  // v2.1 — 화분·식물 소품은 같은 1×1 기준 높이(118)를 그대로 받아 의자·스탠드만큼 커 보였다.
  //   저장 좌표·칸 히트박스는 그대로 두고 그리는 크기만 살짝(86%) 줄여 가구와 비율을 맞춘다.
  const visual = item.category === 'plant' ? 0.86 : 1;
  return { cx: m.cx, bottom: m.bottom, w: m.w * visual, h: m.h * visual, rr: m.rr };
}

/** 탁자(상판) 받침 가구의 화면 상자 — renderItems 와 같은 itemMetrics 값에 선택 시 떠오름(lift 3px)을 맞춘다 */
function hostSpriteBoxOf(host: Placement, hostItem: ItemDefinition, hostCanvas: HTMLCanvasElement, lift = 0): HostSpriteBox {
  const hm = itemMetrics(host, hostItem, hostCanvas);
  return {
    cx: hm.cx,
    bottom: hm.bottom - lift,
    w: hm.w,
    h: hm.h,
    // 90/270° 회전한 받침 가구는 좌우 반전해 그리므로 상판 좌표(u)도 좌우를 뒤집는다
    flipped: host.rotation === 90 || host.rotation === 270,
  };
}

export default function InteriorScene({
  data,
  building,
  placements,
  selectedPlacementId,
  pendingItemId,
  dragGhost,
  reducedMotion,
  playerSelected,
  onSelect,
  onRequestMove,
  onRequestAdd,
  onRequestPlayerPos,
  onPlayerSelectChange,
  onZoomChange,
  crewBubble,
  crewBubbleAvoid,
  onCrewTap,
  decorMode = true,
  crewPin = null,
  onMoveBlocked,
  onBackgroundTap,
  bindApi,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ data, building, placements, selectedPlacementId, pendingItemId, dragGhost, reducedMotion, playerSelected, onSelect, onRequestMove, onRequestAdd, onRequestPlayerPos, onPlayerSelectChange, onZoomChange, crewBubble, crewBubbleAvoid, onCrewTap, decorMode, crewPin, onMoveBlocked, onBackgroundTap });
  latest.current = { data, building, placements, selectedPlacementId, pendingItemId, dragGhost, reducedMotion, playerSelected, onSelect, onRequestMove, onRequestAdd, onRequestPlayerPos, onPlayerSelectChange, onZoomChange, crewBubble, crewBubbleAvoid, onCrewTap, decorMode, crewPin, onMoveBlocked, onBackgroundTap };
  const rerenderRef = useRef<(() => void) | null>(null);
  const roomSyncRef = useRef<(() => void) | null>(null);
  const resetViewRef = useRef<(() => void) | null>(null);
  const ghostDockRef = useRef<((g: Props['dragGhost']) => void) | null>(null);
  const guideSyncRef = useRef<(() => void) | null>(null);
  const playerSyncRef = useRef<(() => void) | null>(null);
  const bindApiRef = useRef(bindApi);
  bindApiRef.current = bindApi;

  const key = placements.map((p) => `${p.placementId}:${p.itemId}:${p.x},${p.y},${p.rotation},${p.surfaceId}:${p.hostPlacementId ?? ''}:${p.tabletopSlot ?? ''}`).join('|');
  const displayKey = (building.displayedWorkIds ?? [])
    .map((id) => {
      const w = data.works.find((x) => x.id === id);
      return `${id}:${w ? `${w.jobId}:${w.updatedAt ?? 0}` : 'missing'}`;
    })
    .join('|');
  const playerPosKey = `${building.playerPos?.col ?? ''},${building.playerPos?.row ?? ''}`;
  const wornKey = data.residents
    .map((r) => {
      if (!r.wornWorkId) return `${r.id}:-`;
      const w = data.works.find((x) => x.id === r.wornWorkId);
      return `${r.id}:${r.wornWorkId}:${w?.updatedAt ?? 0}`;
    })
    .join('|');
  const roomKey = `${building.jobId}:${building.interiorLayout.wallpaper}:${building.interiorLayout.floor}`;
  useEffect(() => {
    rerenderRef.current?.();
  }, [key, displayKey, selectedPlacementId, building.interiorLayout.wallpaper, building.interiorLayout.floor, pendingItemId, playerPosKey, wornKey]);
  // 가게(직업)·벽지·바닥이 바뀌면 방 셸·테마 덮개를 다시 고른다
  useEffect(() => {
    roomSyncRef.current?.();
  }, [roomKey]);
  // 다른 가게로 옮기면 확대·이동을 기본으로 되돌린다
  useEffect(() => {
    resetViewRef.current?.();
  }, [building.id]);
  useEffect(() => {
    guideSyncRef.current?.();
  }, [pendingItemId]);
  useEffect(() => {
    playerSyncRef.current?.();
  }, [playerSelected]);
  useEffect(() => {
    ghostDockRef.current?.(dragGhost);
  }, [dragGhost]);

  useEffect(() => {
    return () => bindApiRef.current?.(null);
  }, []);

  usePixiApp(hostRef, (app: Application, host: HTMLDivElement) => {
    let hostRect = host.getBoundingClientRect();
    let zoomNotifyLast = -1;
    const view = { vw: app.screen.width, vh: app.screen.height, scale: 1, baseScale: 1, zoom: 1, cx: ROOM.W / 2, cy: ROOM.H / 2, ox: 0, oy: 0 };

    const stageRoot = makeLayer('room-root');
    app.stage.addChild(stageRoot);
    // 방문 크루 말풍선 — 방 배율과 무관하게 화면 좌표에 고정 크기로 띄우는 맨 위 레이어
    const bubbleLayer = makeLayer('visitor-bubble-layer');
    app.stage.addChild(bubbleLayer);

    // ── 방 배경(직업별 2:1 아이소메트릭 빈 방 셸) — 네 가게 모두 같은 1005×655 좌표계/원근 ──
    const roomLayer = makeLayer('room-shell');
    stageRoot.addChild(roomLayer);
    let roomSprite: Sprite | null = null;
    let currentRoomPath = '';

    const themeLayer = makeLayer('theme-overlay');
    stageRoot.addChild(themeLayer);
    let themeSprite: Sprite | null = null;
    let currentWall = '';
    let currentFloor = '';
    let currentRoomJob = '';
    const refreshTheme = () => {
      const b = latest.current.building;
      const shellPath = roomShellPath(b.jobId);
      if (shellPath !== currentRoomPath) {
        currentRoomPath = shellPath;
        if (roomSprite) {
          roomLayer.removeChild(roomSprite);
          roomSprite.destroy();
          roomSprite = null;
        }
        if (assetSize(shellPath).w > 1) {
          roomSprite = new Sprite(texFromImage(getImage(shellPath) as HTMLImageElement));
          roomSprite.width = ROOM.W;
          roomSprite.height = ROOM.H;
          roomLayer.addChild(roomSprite);
        }
      }
      if (b.interiorLayout.wallpaper === currentWall && b.interiorLayout.floor === currentFloor && b.jobId === currentRoomJob) return;
      currentWall = b.interiorLayout.wallpaper;
      currentFloor = b.interiorLayout.floor;
      currentRoomJob = b.jobId;
      if (themeSprite) {
        themeLayer.removeChild(themeSprite);
        themeSprite.destroy();
        themeSprite = null;
      }
      // 각 가게의 기본 벽지·바닥은 새 방 셸 자체가 그 분위기를 담당하므로 덮개를 덧칠하지 않는다.
      // 다른 벽지·바닥을 고른 경우에만 테마 덮개를 그린다.
      const defTheme = DEFAULT_THEME_BY_JOB[b.jobId];
      const usesRoomDefault = !!defTheme && defTheme.wallpaper === currentWall && defTheme.floor === currentFloor;
      const overlay = usesRoomDefault ? null : getThemeOverlay(currentWall, currentFloor);
      if (overlay) {
        themeSprite = new Sprite(texFromCanvas(overlay));
        themeSprite.width = ROOM.W;
        themeSprite.height = ROOM.H;
        themeLayer.addChild(themeSprite);
      }
    };
    refreshTheme();
    roomSyncRef.current = refreshTheme;

    const itemsLayer = makeLayer('items');
    const guideLayer = makeLayer('placement-guide');
    const ghostLayer = makeLayer('ghost');
    stageRoot.addChild(itemsLayer, guideLayer, ghostLayer);

    // ── 플레이어 캐릭터 상태 (직접 옮기기·호흡·걸어가기·가구 옆 반응) ──
    interface PlayerAnim {
      x: number;
      y: number;
      col: number;
      row: number;
      moving: boolean;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      t: number;
      dur: number;
      facing: 1 | -1;
      /** BFS 경로 탐색으로 남은 발걸음 칸들 — 가구를 관통하지 않는다 */
      path: Array<{ col: number; row: number }>;
    }
    let playerAnim: PlayerAnim | null = null;
    let playerView: { cont: Container; body: Container; sprite: Sprite; shadow: Sprite; col: number; row: number } | null = null;
    let playerDragTarget: { col: number; row: number; valid: boolean; surface: 'floor' | 'wall' | 'outside' } | null = null;
    let playerBubble: { sprite: Sprite; life: number; dur: number; x: number; y: number } | null = null;
    let playerReactTimer = 5 + Math.random() * 4;

    // 격자 하이라이트 그래픽
    const guideGfx = new Graphics();
    guideLayer.addChild(guideGfx);

    // 확대·이동 상태: zoom 1 = 방 전체 맞춤, cx·cy = 화면 가운데에 온 방 논리 좌표
    const clampViewCenter = () => {
      const S = view.scale;
      const halfW = view.vw / (2 * S);
      const halfH = view.vh / (2 * S);
      view.cx = halfW * 2 >= ROOM.W ? ROOM.W / 2 : clampNum(view.cx, halfW, ROOM.W - halfW);
      view.cy = halfH * 2 >= ROOM.H ? ROOM.H / 2 : clampNum(view.cy, halfH, ROOM.H - halfH);
    };
    const notifyZoom = () => {
      const z = Math.round(view.zoom * 100) / 100;
      if (z === zoomNotifyLast) return;
      zoomNotifyLast = z;
      latest.current.onZoomChange?.(z);
    };
    const syncView = () => {
      view.vw = app.screen.width;
      view.vh = app.screen.height;
      view.baseScale = Math.min(view.vw / (ROOM.W + 16), view.vh / (ROOM.H + 6));
      view.zoom = clampNum(view.zoom, 1, INTERIOR_MAX_ZOOM);
      view.scale = view.baseScale * view.zoom;
      clampViewCenter();
      view.ox = view.vw / 2 - view.cx * view.scale;
      view.oy = view.vh / 2 - view.cy * view.scale;
      stageRoot.scale.set(view.scale);
      stageRoot.position.set(view.ox, view.oy);
      notifyZoom();
    };
    syncView();

    /** 화면 좌표를 기준으로(기본은 화면 가운데) 배율을 바꾼다 — 기준점 아래의 방 위치는 그대로 */
    const applyZoom = (factor: number, clientX?: number, clientY?: number) => {
      const next = clampNum(view.zoom * factor, 1, INTERIOR_MAX_ZOOM);
      if (Math.abs(next - view.zoom) < 0.001) return;
      hostRect = host.getBoundingClientRect();
      const px = clientX !== undefined ? clientX - hostRect.left : view.vw / 2;
      const py = clientY !== undefined ? clientY - hostRect.top : view.vh / 2;
      // 기준점 아래의 방 좌표(배율 바꾸기 전)
      const wx = view.cx + (px - view.vw / 2) / view.scale;
      const wy = view.cy + (py - view.vh / 2) / view.scale;
      view.zoom = next;
      view.scale = view.baseScale * view.zoom;
      view.cx = wx - (px - view.vw / 2) / view.scale;
      view.cy = wy - (py - view.vh / 2) / view.scale;
      syncView();
    };

    const logicalFromClient = (clientX: number, clientY: number) => {
      hostRect = host.getBoundingClientRect();
      return {
        lx: (clientX - hostRect.left - view.ox) / view.scale,
        ly: (clientY - hostRect.top - view.oy) / view.scale,
      };
    };

    // ── 탁자 위 소품(상판) 도우미 ──
    /** 받침 가구의 상판 상자 — 화면에서는 선택된 가구가 3px 떠오르므로 그만큼 함께 올린다 */
    const hostBoxFor = (host: Placement): { box: HostSpriteBox; item: ItemDefinition } | null => {
      const item = host.itemId ? ITEM_BY_ID[host.itemId] : null;
      if (!item || !isTabletopHost(item) || !host.itemId) return null;
      const canvas = getItemArtCanvas(host.itemId, host.rotation);
      if (!canvas) return null;
      const lift = host.placementId === latest.current.selectedPlacementId ? 3 : 0;
      return { box: hostSpriteBoxOf(host, item, canvas, lift), item };
    };
    /** 논리 좌표 아래에 있는 상판(가장 가까운 상판 중심)을 찾아 정규화 자리 (u,v) 를 돌려준다 */
    const findTabletopHostAt = (lx: number, ly: number, ignorePlacementId?: string): { placement: Placement; u: number; v: number } | null => {
      let best: { placement: Placement; u: number; v: number; score: number } | null = null;
      for (const p of latest.current.placements) {
        if (p.surfaceId !== 'floor' || !p.itemId || p.placementId === ignorePlacementId) continue;
        const item = ITEM_BY_ID[p.itemId];
        if (!isTabletopHost(item)) continue;
        const hb = hostBoxFor(p);
        if (!hb) continue;
        const st = hb.item.surfaceTop!;
        const { u, v } = surfaceTopUV(st, hb.box, lx, ly);
        if (!surfaceTopContains(st, u, v, 1.1)) continue;
        const score = u * u + v * v;
        if (!best || score < best.score) best = { placement: p, u, v, score };
      }
      return best ? { placement: best.placement, u: best.u, v: best.v } : null;
    };

    const computePreviewAt = (itemId: string, lx: number, ly: number, rotation: Rotation = 0, existing?: Placement): PreviewState => {
      const item = ITEM_BY_ID[itemId];
      const d = latest.current.data;
      const buildingId = latest.current.building.id;
      if (!item) {
        return { itemId, x: 0, y: 0, rotation, surface: 'floor', valid: false, reason: 'no_item' };
      }
      // 탁자 위에 올릴 수 있는 소품이면: 포인터가 받침 가구의 상판 위에 있을 때 가장 가까운 빈 자리로 스냅한다
      if (canBeTabletop(item)) {
        const selfTabletop = existing?.surfaceId === 'table' ? existing.placementId : undefined;
        const hostHit = findTabletopHostAt(lx, ly, selfTabletop);
        if (hostHit) {
          const pick = nearestTabletopSlot(d, buildingId, itemId, hostHit.placement.placementId, hostHit.u, hostHit.v, existing?.placementId);
          return {
            itemId,
            x: hostHit.placement.x,
            y: hostHit.placement.y,
            rotation: 0,
            surface: 'table',
            valid: pick.ok,
            reason: pick.reason,
            hostPlacementId: hostHit.placement.placementId,
            tabletopSlot: pick.slot,
          };
        }
        if (!item.allowedSurfaces.includes('floor')) {
          // 상판 전용 소품은 바닥에 놓을 수 없다
          return { itemId, x: existing?.x ?? 0, y: existing?.y ?? 0, rotation, surface: 'table', valid: false, reason: 'needs_tabletop' };
        }
      }
      const cell = cellAtLogical(lx, ly);
      const surface: SurfaceId = cell.surface === 'wall' ? 'wall' : 'floor';
      if (cell.surface === 'outside') {
        return { itemId, x: existing?.x ?? 0, y: existing?.y ?? 0, rotation, surface, valid: false, reason: 'out_of_bounds' };
      }
      if (!item.allowedSurfaces.includes(surface)) {
        return { itemId, x: existing?.x ?? 0, y: existing?.y ?? 0, rotation, surface, valid: false, reason: 'wrong_surface' };
      }
      const fp = footprintOf(item, 0, 0, rotation);
      let rawX: number;
      let rawY: number;
      if (cell.surface === 'wall') {
        rawX = cell.col - Math.floor((fp.w - 1) / 2);
        rawY = 0;
      } else {
        rawX = cell.col - Math.floor((fp.w - 1) / 2);
        rawY = cell.row - Math.floor((fp.h - 1) / 2);
      }
      const clamped = clampCell(item, rawX, rawY, rotation, surface);
      const check = canPlace(d, buildingId, itemId, clamped.x, clamped.y, rotation, surface, existing?.placementId);
      return { itemId, x: clamped.x, y: clamped.y, rotation, surface, valid: check.ok, reason: check.reason };
    };

    // ── 점유 칸 계산 (가구가 있는 바닥 칸 / 벽 칸) ──
    const occupancy = () => {
      const floor = new Set<string>();
      const wall = new Set<number>();
      for (const p of latest.current.placements) {
        if (!p.itemId) continue;
        const item = ITEM_BY_ID[p.itemId];
        if (!item) continue;
        if (p.surfaceId === 'wall') {
          for (let i = 0; i < Math.max(1, item.size.w); i++) wall.add(p.x + i);
        } else if (p.surfaceId === 'floor' && item.blocks) {
          const fp = footprintOf(item, p.x, p.y, p.rotation);
          for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) floor.add(`${p.x + dx},${p.y + dy}`);
        }
      }
      return { floor, wall };
    };

    /** 주인공이 설 수 있는 칸 계산용 — 가구가 차지한 칸 + 방문 크루·담당 크루가 서 있는 칸(겹침 방지) */
    const occupiedFloorForPlayer = (): Set<string> => {
      const occ = new Set(occupancy().floor);
      if (visitor && visitor.phase === 'staying') occ.add(`${visitor.col},${visitor.row}`);
      if (crew) occ.add(`${crew.col},${crew.row}`);
      return occ;
    };

    // ── 격자 하이라이트 미리보기 (초록=배치 가능 / 빨강=이미 가구가 있어 불가) ──
    const GREEN = 0x6f9d67;
    const RED = 0xcf7c78;
    let guideState: GuideState = { active: false, mode: 'idle', placing: false, targetValid: null, green: 0, red: 0, targetGreen: 0, targetRed: 0 };

    const drawGuide = (preview: PreviewState | null, placingItemId: string | null) => {
      guideGfx.clear();
      const placing = !!placingItemId;
      if (!placing && !preview) {
        guideState = { active: false, mode: 'idle', placing: false, targetValid: null, green: 0, red: 0, targetGreen: 0, targetRed: 0 };
        return;
      }
      const occ = occupancy();
      const itemId = preview?.itemId ?? placingItemId ?? '';
      const item = ITEM_BY_ID[itemId];
      const isWallItem = !!item && item.allowedSurfaces.length === 1 && item.allowedSurfaces[0] === 'wall';
      let green = 0;
      let red = 0;
      let targetGreen = 0;
      let targetRed = 0;
      let mode: GuideState['mode'] = preview ? 'target' : 'grid';

      if (isWallItem) {
        // 벽면 칸 하이라이트
        for (let c = 0; c < ROOM.COLS; c++) {
          const blocked = occ.wall.has(c);
          const col = blocked ? RED : GREEN;
          const inTarget = !!preview && preview.surface === 'wall' && c >= preview.x && c < preview.x + Math.max(1, item.size.w);
          const isRed = inTarget ? !preview.valid || blocked : blocked;
          if (inTarget) {
            tracePolyGfx(guideGfx, wallCellPoly(c), isRed ? RED : GREEN, 0.5);
            guideGfx.stroke({ width: 3, color: isRed ? RED : GREEN });
            if (isRed) targetRed += 1;
            else targetGreen += 1;
          } else if (placing) {
            tracePolyGfx(guideGfx, wallCellPoly(c), col, 0.14);
            guideGfx.stroke({ width: 1.4, color: col, alpha: 0.5 });
            if (blocked) red += 1;
            else green += 1;
          }
        }
      } else {
        // 바닥 마름모 칸 하이라이트
        for (let r = 0; r < ROOM.ROWS; r++) {
          for (let c = 0; c < ROOM.COLS; c++) {
            const blocked = occ.floor.has(`${c},${r}`);
            const inTarget = !!preview && preview.surface === 'floor' && c >= preview.x && c < preview.x + footprintOf(item, preview.x, preview.y, preview.rotation).w && r >= preview.y && r < preview.y + footprintOf(item, preview.x, preview.y, preview.rotation).h;
            if (inTarget) {
              const isRed = !preview.valid || blocked;
              tracePolyGfx(guideGfx, cellPoly(c, r), isRed ? RED : GREEN, 0.46);
              guideGfx.stroke({ width: 3, color: isRed ? RED : GREEN });
              if (isRed) targetRed += 1;
              else targetGreen += 1;
            } else if (placing) {
              const col = blocked ? RED : GREEN;
              tracePolyGfx(guideGfx, cellPoly(c, r), col, blocked ? 0.2 : 0.15);
              guideGfx.stroke({ width: 1.4, color: col, alpha: 0.55 });
              if (blocked) red += 1;
              else green += 1;
            }
          }
        }
      }
      // 탁자 위 올리기 안내 — 상판이 있는 가구마다 소품 자리(초록=빈 자리 / 빨강=찬 자리)를 보여 준다
      if (item && canBeTabletop(item)) {
        const canvas = getItemArtCanvas(itemId, 0);
        const aspect = canvas ? canvas.width / Math.max(1, canvas.height) : 1;
        const dragIgnoreId = dragState?.placementId;
        for (const host of latest.current.placements) {
          if (host.surfaceId !== 'floor' || !host.itemId) continue;
          const hostItem = ITEM_BY_ID[host.itemId];
          if (!isTabletopHost(hostItem)) continue;
          const hb = hostBoxFor(host);
          if (!hb) continue;
          const st = hb.item.surfaceTop!;
          const size = tabletopPropSize(st, hb.box, item, aspect);
          st.slots.forEach((s, si) => {
            const taken = tabletopSlotOccupant(latest.current.placements, host.placementId, si, dragIgnoreId) !== null;
            const isTarget = !!preview && preview.surface === 'table' && preview.hostPlacementId === host.placementId && preview.tabletopSlot === si;
            if (!placing && !isTarget) return;
            const pt = surfaceTopPoint(st, hb.box, s.u, s.v);
            const rx = Math.max(10, size.w * (isTarget ? 0.66 : 0.54));
            const ry = Math.max(5, rx * 0.48);
            const color = isTarget ? (preview!.valid ? GREEN : RED) : taken ? RED : GREEN;
            guideGfx.ellipse(pt.x, pt.y + 0.5, rx, ry).fill({ color, alpha: isTarget ? 0.5 : taken ? 0.16 : 0.24 });
            guideGfx.ellipse(pt.x, pt.y + 0.5, rx, ry).stroke({ width: isTarget ? 3 : 1.5, color, alpha: isTarget ? 1 : 0.75 });
            if (isTarget) {
              if (preview!.valid) targetGreen += 1;
              else targetRed += 1;
            }
          });
        }
      }
      guideState = { active: true, mode, placing, targetValid: preview ? preview.valid : null, green, red, targetGreen, targetRed };
    };

    // ── 플레이어 캐릭터 직접 옮기기 안내(초록/빨강 바닥 칸) ──
    const drawPlayerGuide = (target: { col: number; row: number; valid: boolean; surface: 'floor' | 'wall' | 'outside' } | null) => {
      guideGfx.clear();
      const occ = occupiedFloorForPlayer();
      let green = 0;
      let red = 0;
      let targetGreen = 0;
      let targetRed = 0;
      for (let r = 0; r < ROOM.ROWS; r++) {
        for (let c = 0; c < ROOM.COLS; c++) {
          const blocked = occ.has(`${c},${r}`);
          const isTarget = !!target && target.surface === 'floor' && target.col === c && target.row === r;
          if (isTarget) {
            const isRed = !target!.valid || blocked;
            tracePolyGfx(guideGfx, cellPoly(c, r), isRed ? RED : GREEN, 0.5);
            guideGfx.stroke({ width: 3, color: isRed ? RED : GREEN });
            if (isRed) targetRed += 1;
            else targetGreen += 1;
          } else {
            const col = blocked ? RED : GREEN;
            tracePolyGfx(guideGfx, cellPoly(c, r), col, blocked ? 0.22 : 0.16);
            guideGfx.stroke({ width: 1.5, color: col, alpha: 0.55 });
            if (blocked) red += 1;
            else green += 1;
          }
        }
      }
      guideState = { active: true, mode: 'player', placing: false, targetValid: target ? target.valid : null, green, red, targetGreen, targetRed };
    };

    const isNextToFurniture = (col: number, row: number): boolean => {
      const occ = occupancy().floor;
      return [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => occ.has(`${col + dx},${row + dy}`));
    };

    /** 가구 옆에 섰을 때 엄지 손톱만한 하트/음표/반짝 말풍선을 살짝 띄운다 */
    const triggerPlayerReaction = () => {
      if (!playerAnim) return;
      if (playerBubble) {
        if (playerBubble.sprite.parent) playerBubble.sprite.parent.removeChild(playerBubble.sprite);
        playerBubble.sprite.destroy();
        playerBubble = null;
      }
      const kind = Math.floor(Math.random() * 3);
      const sp = canvasSprite(getReactionCanvas(kind), 2);
      sp.label = 'player-reaction';
      sp.anchor.set(0.5, 1);
      sp.position.set(playerAnim.x, playerAnim.y - 128);
      sp.alpha = 0;
      itemsLayer.addChild(sp);
      playerBubble = { sprite: sp, life: 1.5, dur: 1.5, x: playerAnim.x, y: playerAnim.y };
    };

    /** 격자 BFS — 가구가 차지한 칸을 피해 (from)→(to) 최단 경로(시작 칸 제외)를 찾는다 */
    const findPath = (fromCol: number, fromRow: number, toCol: number, toRow: number, blocked: Set<string>): Array<{ col: number; row: number }> | null => {
      const key = (c: number, r: number) => `${c},${r}`;
      if (toCol < 0 || toCol >= ROOM.COLS || toRow < 0 || toRow >= ROOM.ROWS || blocked.has(key(toCol, toRow))) return null;
      const prev = new Map<string, string | null>();
      const queue: Array<[number, number]> = [[fromCol, fromRow]];
      prev.set(key(fromCol, fromRow), null);
      let head = 0;
      while (head < queue.length) {
        const [c, r] = queue[head++];
        if (c === toCol && r === toRow) break;
        for (const [dc, dr] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as Array<[number, number]>) {
          const nc = c + dc;
          const nr = r + dr;
          const k = key(nc, nr);
          if (nc < 0 || nc >= ROOM.COLS || nr < 0 || nr >= ROOM.ROWS) continue;
          if (blocked.has(k) || prev.has(k)) continue;
          prev.set(k, key(c, r));
          queue.push([nc, nr]);
        }
      }
      if (!prev.has(key(toCol, toRow))) return null;
      const path: Array<{ col: number; row: number }> = [];
      let cur: string | null = key(toCol, toRow);
      while (cur) {
        const [c, r] = cur.split(',').map(Number);
        path.push({ col: c, row: r });
        cur = prev.get(cur) ?? null;
      }
      path.reverse();
      path.shift();
      return path;
    };

    /** 다음 발걸음 칸으로 짧은 포물선을 시작한다 */
    const stepPlayerTo = (cell: { col: number; row: number }) => {
      if (!playerAnim) return;
      const target = isoPoint(cell.col + 0.5, cell.row + 0.5);
      playerAnim.fromX = playerAnim.x;
      playerAnim.fromY = playerAnim.y;
      playerAnim.toX = target.x;
      playerAnim.toY = target.y;
      playerAnim.t = 0;
      // 대각선 칸은 조금 더 길게 걷는다
      const dist = Math.max(Math.abs(target.x - playerAnim.fromX), Math.abs(target.y - playerAnim.fromY));
      playerAnim.dur = dist > 96 ? 0.2 : 0.155;
      playerAnim.col = cell.col;
      playerAnim.row = cell.row;
      playerAnim.facing = target.x >= playerAnim.fromX ? 1 : -1;
    };

    /** 바닥 칸(col,row)까지 가구를 피해 통통 튀며 걸어가고, 도착하면 저장소에 위치를 기록한다 */
    const startPlayerMove = (col: number, row: number) => {
      if (!playerAnim) return;
      latest.current.onPlayerSelectChange(false);
      if (col < 0 || col >= ROOM.COLS || row < 0 || row >= ROOM.ROWS) return;
      // 방문 크루가 머무는 칸에는 주인공이 겹쳐 설 수 없다(초록 칸 안내에서는 막힌 칸으로 보인다)
      const occ = occupiedFloorForPlayer();
      if (occ.has(`${col},${row}`)) {
        sound.play('softError');
        return;
      }
      if (playerAnim.col === col && playerAnim.row === row) return;
      const path = findPath(playerAnim.col, playerAnim.row, col, row, occ);
      if (!path || path.length === 0) {
        sound.play('softError');
        return;
      }
      playerAnim.path = path;
      playerAnim.moving = true;
      stepPlayerTo(path[0]);
      sound.play('tap');
    };

    // ── 방문 크루(동료 크루·안내 친구) 실내 자율 방문 ───────────────────
    interface VisitorBubble {
      sprite: Sprite;
      text: string;
      pxW: number;
      pxH: number;
      life: number;
      dur: number;
      screen: VisitorScreenRect | null;
    }
    interface VisitorAnim {
      resident: Resident;
      kind: 'crew' | 'guide';
      accent: string;
      slot: [number, number];
      col: number;
      row: number;
      x: number;
      y: number;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      t: number;
      dur: number;
      moving: boolean;
      facing: 1 | -1;
      phase: 'entering' | 'staying' | 'leaving';
      path: Array<{ col: number; row: number }>;
      stayLeft: number;
      bubbleTimer: number;
      lineIdx: number;
      lines: string[];
      bubble: VisitorBubble | null;
    }
    let visitor: VisitorAnim | null = null;
    let visitorView: { cont: Container; body: Container; sprite: Sprite; shadow: Sprite } | null = null;
    let visitorCooldown = VISITOR_FIRST_DELAY;
    let visitBuildingId = latest.current.building.id;

    // ── 라운드9: 실내 담당 크루 — 카운터/안쪽 자리에 서서 주인공을 맞이하고 말풍선으로 부탁을 설명한다 ──
    interface CrewState {
      resident: Resident;
      accent: string;
      col: number;
      row: number;
      x: number;
      y: number;
      facing: 1 | -1;
    }
    let crew: CrewState | null = null;
    let crewView: { cont: Container; body: Container; sprite: Sprite; shadow: Sprite } | null = null;
    let crewBubbleSprite: Sprite | null = null;
    let crewBubbleShown = '';
    let crewBubbleRect: VisitorScreenRect | null = null;
    let crewPinSprite: Sprite | null = null;
    let crewPinShown = '';
    /** v1.3 — 크루 머리 위 작은 핀(!·✓) 캔버스 — 말풍선 대신 짧게 상태만 알린다 */
    const getCrewPinCanvas = (label: string, color: string): { canvas: HTMLCanvasElement; pxW: number; pxH: number } => {
      const c = document.createElement('canvas');
      c.width = 120;
      c.height = 120;
      const ctx = c.getContext('2d') as CanvasRenderingContext2D;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.save();
      ctx.shadowColor = 'rgba(40,32,22,0.28)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      ctx.beginPath();
      ctx.arc(60, 52, 40, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#FFFDF6';
      ctx.beginPath();
      ctx.arc(60, 52, 40, 0, Math.PI * 2);
      ctx.stroke();
      // 꼬리
      ctx.beginPath();
      ctx.moveTo(48, 86);
      ctx.lineTo(60, 110);
      ctx.lineTo(72, 86);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = label === '✓' ? '#2C624C' : '#4A3A1E';
      ctx.font = '900 54px "Jua", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 60, 55);
      return { canvas: c, pxW: c.width, pxH: c.height };
    };
    const destroyCrewPin = () => {
      if (crewPinSprite) {
        try {
          if (crewPinSprite.parent) crewPinSprite.parent.removeChild(crewPinSprite);
          crewPinSprite.destroy();
        } catch {
          /* noop */
        }
      }
      crewPinSprite = null;
      crewPinShown = '';
    };
    const updateCrewPin = (pin: { label: string; color: string }) => {
      if (!crew) return;
      const key = `${pin.label}|${pin.color}`;
      if (!crewPinSprite || crewPinShown !== key) {
        destroyCrewPin();
        const built = getCrewPinCanvas(pin.label, pin.color);
        const sp = new Sprite(texFromCanvas(built.canvas));
        sp.anchor.set(0.5, 1);
        sp.scale.set(0.3); // 120px 캔버스 → 화면 약 36px
        sp.label = 'crew-pin';
        bubbleLayer.addChild(sp);
        crewPinSprite = sp;
        crewPinShown = key;
      }
      const sp = crewPinSprite;
      if (!sp) return;
      const sx = view.ox + crew.x * view.scale;
      const headY = view.oy + (crew.y - 136) * view.scale;
      const bob = latest.current.reducedMotion ? 0 : Math.sin(performance.now() / 420) * 2.4;
      sp.position.set(sx, headY + bob);
      sp.visible = !hidingTalkBubbles();
    };
    /** 이 가게의 전담 크루(주인공과 다른 주민일 때만) — 예전 세이브처럼 주인공이 그 가게를 겸하면 null */
    const crewResidentForNow = (): Resident | null => {
      const d = latest.current.data;
      const b = latest.current.building;
      const player = protagonistOf(d);
      const found = crewOfShop(d, b.jobId);
      if (!found || (player && found.id === player.id)) return null;
      return found;
    };
    const crewHitAt = (lx: number, ly: number): boolean => !!crew && Math.abs(lx - crew.x) < 32 && ly > crew.y - 120 && ly < crew.y + 8;
    const destroyCrewBubble = () => {
      if (crewBubbleSprite) {
        try {
          if (crewBubbleSprite.parent) crewBubbleSprite.parent.removeChild(crewBubbleSprite);
          crewBubbleSprite.destroy();
        } catch {
          /* noop */
        }
      }
      crewBubbleSprite = null;
      crewBubbleShown = '';
      crewBubbleRect = null;
    };
    /** 매 프레임 담당 크루 말풍선 갱신 — 글자가 바뀌면 새로 그려 머리 위·카메라 배율과 무관한 고정 크기로 띄운다 */
    const updateCrew = () => {
      if (!crew) return;
      const text = latest.current.crewBubble ?? '';
      const pin = latest.current.crewPin ?? null;
      if (!text) {
        if (crewBubbleSprite) destroyCrewBubble();
        if (pin && latest.current.decorMode) updateCrewPin(pin);
        else destroyCrewPin();
        return;
      }
      destroyCrewPin();
      if (text !== crewBubbleShown) {
        destroyCrewBubble();
        const built = getVisitorBubbleCanvas(crew.resident.name, text, crew.accent);
        const sp = new Sprite(texFromCanvas(built.canvas));
        sp.anchor.set(0.5, 1);
        sp.scale.set(VISITOR_BUBBLE_SCALE);
        sp.label = 'crew-bubble';
        bubbleLayer.addChild(sp);
        crewBubbleSprite = sp;
        crewBubbleShown = text;
        (crewBubbleSprite as unknown as { __pxW?: number; __pxH?: number }).__pxW = built.pxW;
        (crewBubbleSprite as unknown as { __pxW?: number; __pxH?: number }).__pxH = built.pxH;
      }
      const sp = crewBubbleSprite;
      if (!sp) return;
      const pxW = (sp as unknown as { __pxW?: number }).__pxW ?? 180;
      const pxH = (sp as unknown as { __pxH?: number }).__pxH ?? 80;
      const screenW = pxW * VISITOR_BUBBLE_SCALE;
      const screenH = pxH * VISITOR_BUBBLE_SCALE;
      const sx = view.ox + crew.x * view.scale;
      const tailY = view.oy + (crew.y - 132) * view.scale - 3;
      const bodyW = 90 * view.scale;
      const body = { left: sx - bodyW / 2, top: view.oy + (crew.y - 128) * view.scale, width: bodyW, height: 128 * view.scale };
      // v1.1 — 놀러 온 방문 크루의 말풍선과 겹치지 않게 그 사각형도 피한다 (무지개 학교 등 말풍선·이름표 겹침)
      const avoidRects = [...(latest.current.crewBubbleAvoid ?? []), ...(visitor?.bubble?.screen ? [visitor.bubble.screen] : [])];
      const pos = placeCrewBubble(sx, tailY, body, view.vw, view.vh, screenW, screenH, avoidRects);
      if (!pos) {
        // 라운드10: 작은 무대에서 겹치지 않는 자리가 없으면 말풍선을 생략한다 — 상단 부탁 카드가 같은 내용을 보여 준다
        sp.visible = false;
        crewBubbleRect = null;
        return;
      }
      sp.visible = !hidingTalkBubbles();
      sp.position.set(pos.left + screenW / 2, pos.top + screenH);
      sp.alpha = 1;
      crewBubbleRect = { left: pos.left, top: pos.top, width: screenW, height: screenH };
    };
    const VISITOR_BUBBLE_SCALE = 0.4; // 말풍선 캔버스(2x)를 화면에서 약 0.8배 논리 크기로 — 글자 13px 안팍
    /** 가구·소품을 끌어 놓는 동안에는 직원·손님의 일반 대화 말풍선을 잠시 숨긴다 (배치 가능·실패 안내는 그대로) */
    const hidingTalkBubbles = (): boolean => !!dragState || !!pendingDrag || !!latest.current.dragGhost;

    const destroyVisitorBubble = () => {
      if (!visitor?.bubble) return;
      const sp = visitor.bubble.sprite;
      try {
        if (sp.parent) sp.parent.removeChild(sp);
        sp.destroy();
      } catch {
        /* noop */
      }
      visitor.bubble = null;
    };

    const removeVisitorView = () => {
      if (!visitorView) return;
      try {
        if (visitorView.cont.parent) visitorView.cont.parent.removeChild(visitorView.cont);
        if (!visitorView.cont.destroyed) visitorView.cont.destroy({ children: true });
      } catch {
        /* noop */
      }
      visitorView = null;
    };

    /** 방문을 끝낸다 — 말풍선·캐릭터를 치우고 다음 방문까지 잠시 쉬다 */
    const finishVisit = () => {
      destroyVisitorBubble();
      removeVisitorView();
      visitor = null;
      visitorCooldown = VISITOR_GAP_MIN + Math.random() * (VISITOR_GAP_MAX - VISITOR_GAP_MIN);
    };

    const stepVisitorTo = (cell: { col: number; row: number }, dur = 0.17) => {
      if (!visitor) return;
      const target = isoPoint(cell.col + 0.5, cell.row + 0.5);
      visitor.fromX = visitor.x;
      visitor.fromY = visitor.y;
      visitor.toX = target.x;
      visitor.toY = target.y;
      visitor.t = 0;
      visitor.dur = dur;
      visitor.col = cell.col;
      visitor.row = cell.row;
      visitor.facing = target.x >= visitor.fromX ? 1 : -1;
    };

    const showVisitorBubble = () => {
      if (!visitor || visitor.bubble) return;
      const text = visitor.lines[visitor.lineIdx % Math.max(1, visitor.lines.length)] ?? '구경하고 갈게!';
      visitor.lineIdx += 1;
      const built = getVisitorBubbleCanvas(visitor.resident.name, text, visitor.accent);
      const sp = new Sprite(texFromCanvas(built.canvas));
      sp.anchor.set(0.5, 1);
      sp.scale.set(VISITOR_BUBBLE_SCALE);
      sp.alpha = 0;
      sp.label = 'visitor-bubble';
      bubbleLayer.addChild(sp);
      visitor.bubble = {
        sprite: sp,
        text,
        pxW: built.pxW,
        pxH: built.pxH,
        life: VISITOR_BUBBLE_DUR,
        dur: VISITOR_BUBBLE_DUR,
        screen: null,
      };
    };

    /** 방문 크루를 문(앞줄 가운데) 밖에서 방문 자리까지 걸어오게 한다 */
    const startVisit = (forceResidentId?: string | null): boolean => {
      if (visitor) return false;
      const d = latest.current.data;
      const bld = latest.current.building;
      const resident = forceResidentId
        ? d.residents.find((r) => r.id === forceResidentId) ?? null
        : pickVisitorFor(d, bld);
      if (!resident) return false;
      const occ = occupancy().floor;
      const playerCell: [number, number] | null = playerAnim ? [playerAnim.col, playerAnim.row] : null;
      // v1.1 — 방문 자리가 가구 그림(테이별·의자·조명 등)에 몸이 가리지 않는 곳인지 검사한다
      // (알록 화실에서 도레미가 흰 테이별·분홍 의자 뒤에 끼었던 문제)
      const visitFurnBoxes: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
      for (const pl of latest.current.placements) {
        if (!pl.itemId || pl.surfaceId === 'wall' || pl.surfaceId === 'table') continue;
        const it = ITEM_BY_ID[pl.itemId];
        const cv = it ? getItemArtCanvas(pl.itemId, pl.rotation) : null;
        if (!it || !cv) continue;
        const m = itemMetrics(pl, it, cv);
        visitFurnBoxes.push({ x0: m.cx - m.w / 2, x1: m.cx + m.w / 2, y0: m.bottom - m.h, y1: m.bottom });
      }
      const visitorBoxHits = (c: number, r: number) => {
        const pt = isoPoint(c + 0.5, r + 0.5);
        const bx0 = pt.x - 32;
        const bx1 = pt.x + 32;
        const by0 = pt.y - 122;
        const by1 = pt.y + 8;
        return visitFurnBoxes.some((f) => !(bx1 <= f.x0 || bx0 >= f.x1 || by1 <= f.y0 || by0 >= f.y1));
      };
      const slot = pickVisitorSlot(occ, playerCell, visitorBoxHits);
      if (!slot) return false;
      const lines = buildVisitorLines(d, bld, resident, latest.current.placements);
      // 문(앞줄 가운데 칸)에서 방문 자리까지 — 가구와 주인공을 피해 걷는다
      const doorCell = { col: 4, row: 4 };
      const blockedForPath = new Set(occ);
      if (playerCell) blockedForPath.add(`${playerCell[0]},${playerCell[1]}`);
      let cells = findPath(doorCell.col, doorCell.row, slot[0], slot[1], blockedForPath);
      if (!cells) cells = findPath(doorCell.col, doorCell.row, slot[0], slot[1], new Set(occ));
      if (!cells) cells = [{ col: slot[0], row: slot[1] }];
      const door = isoPoint(4.5, 5.55);
      const first = cells[0] ?? { col: slot[0], row: slot[1] };
      visitor = {
        resident,
        kind: visitorKindOf(resident),
        accent: visitorAccentColor(resident),
        slot,
        col: doorCell.col,
        row: doorCell.row,
        x: door.x,
        y: door.y,
        fromX: door.x,
        fromY: door.y,
        toX: door.x,
        toY: door.y,
        t: 0,
        dur: 0.26,
        moving: true,
        facing: 1,
        phase: 'entering',
        path: cells.slice(1),
        stayLeft: VISITOR_STAY,
        bubbleTimer: VISITOR_BUBBLE_FIRST,
        lineIdx: 0,
        lines,
        bubble: null,
      };
      stepVisitorTo(first, 0.26);
      renderItems();
      return true;
    };

    const startLeaving = () => {
      if (!visitor) return;
      visitor.phase = 'leaving';
      visitor.moving = true;
      destroyVisitorBubble();
      const occ = occupancy().floor;
      let cells = findPath(visitor.col, visitor.row, 4, 4, occ);
      if (!cells) {
        // 길이 막혔으면 문 밖으로 곧장 나간다
        cells = [{ col: 4, row: 5 }];
      } else {
        cells = [...cells, { col: 4, row: 5 }];
      }
      visitor.path = cells.slice(1);
      stepVisitorTo(cells[0], 0.15);
    };

    /** 매 프레임 방문 크루 애니메이션·말풍선·다음 방문 예약 */
    const updateVisitor = (dt: number, t: number, calm: boolean) => {
      const bld = latest.current.building;
      if (bld.id !== visitBuildingId) {
        // 다른 가게로 옮기면 방문 상태를 정리하고 새 가게에서 다시 기다린다
        visitBuildingId = bld.id;
        if (visitor) finishVisit();
        visitorCooldown = VISITOR_FIRST_DELAY;
      }
      if (!visitor) {
        visitorCooldown -= dt;
        if (visitorCooldown <= 0) startVisit();
        return;
      }
      const v = visitor;
      // 말풍선 — 화면 좌표에 고정 크기로, 주인공 머리 위쯤에 띄운다
      if (v.bubble) {
        const b = v.bubble;
        b.life -= dt;
        const k = 1 - Math.max(0, b.life) / b.dur;
        const fade = k < 0.8 ? 1 : Math.max(0, 1 - (k - 0.8) / 0.2);
        const screenW = b.pxW * VISITOR_BUBBLE_SCALE;
        const screenH = b.pxH * VISITOR_BUBBLE_SCALE;
        const sx = view.ox + v.x * view.scale;
        let sy = view.oy + (v.y - 118) * view.scale - 3;
        // v1.1 — 담당 크루 말풍선과 겹치면 그 위(공간이 없으면 아래)로 비켜 띄운다
        if (crewBubbleRect) {
          const probeTop = sy - screenH;
          const hitCrew =
            !(sx - screenW / 2 + screenW <= crewBubbleRect.left || sx - screenW / 2 >= crewBubbleRect.left + crewBubbleRect.width || probeTop + screenH <= crewBubbleRect.top || probeTop >= crewBubbleRect.top + crewBubbleRect.height);
          if (hitCrew) {
            const aboveBottom = crewBubbleRect.top - 4;
            const belowTop = crewBubbleRect.top + crewBubbleRect.height + 4;
            if (aboveBottom - screenH >= 6) sy = aboveBottom;
            else if (belowTop + screenH <= view.vh - 4) sy = belowTop + screenH;
          }
        }
        sy = Math.max(6 + screenH, Math.min(view.vh - 4, sy));
        const left = Math.max(4, Math.min(Math.max(4, view.vw - screenW - 4), sx - screenW / 2));
        b.sprite.position.set(left + screenW / 2, sy);
        b.sprite.alpha = Math.min(1, k * 6) * fade;
        // 드래그 중에는 대화 말풍선을 잠시 숨겨 놓을 자리가 가리지 않게 한다
        b.sprite.visible = !hidingTalkBubbles();
        b.screen = { left, top: sy - screenH, width: screenW, height: screenH };
        if (b.life <= 0) destroyVisitorBubble();
      }
      if (v.moving) {
        v.t += dt;
        const k = Math.min(1, v.t / v.dur);
        v.x = v.fromX + (v.toX - v.fromX) * k;
        v.y = v.fromY + (v.toY - v.fromY) * k;
        const hop = calm ? 0 : Math.sin(Math.PI * k) * 13;
        if (visitorView) {
          visitorView.cont.position.set(v.x, v.y - hop);
          visitorView.body.scale.set(v.facing, 1 + (calm ? 0 : Math.sin(Math.PI * k) * 0.05));
          visitorView.body.rotation = calm ? 0 : Math.sin(v.t * 26) * 0.045 * v.facing;
          visitorView.shadow.position.set(0, 3 + hop);
          visitorView.shadow.scale.set(1 - hop * 0.012);
        }
        if (k >= 1) {
          if (visitorView) {
            visitorView.cont.position.set(v.x, v.y);
            visitorView.body.scale.set(v.facing, 1);
            visitorView.body.rotation = 0;
            visitorView.shadow.position.set(0, 3);
            visitorView.shadow.scale.set(1);
          }
          const next = v.path.shift();
          if (next) {
            stepVisitorTo(next);
          } else if (v.phase === 'entering') {
            v.moving = false;
            v.col = v.slot[0];
            v.row = v.slot[1];
            const c = isoPoint(v.col + 0.5, v.row + 0.5);
            v.x = c.x;
            v.y = c.y;
            v.phase = 'staying';
            v.stayLeft = VISITOR_STAY;
            v.bubbleTimer = VISITOR_BUBBLE_FIRST;
            // 도착한 자리에서 깊이 정렬이 맞도록 다시 그린다
            renderItems();
          } else {
            finishVisit();
          }
        }
      } else if (v.phase === 'staying') {
        v.stayLeft -= dt;
        if (visitorView && !calm) {
          const breathe = Math.sin(t * 2.2 + 1.3);
          visitorView.cont.position.set(v.x, v.y - 1 - breathe * 1.0);
          visitorView.body.scale.set(v.facing, 1 + breathe * 0.014);
          visitorView.shadow.position.set(0, 4 + breathe);
        }
        v.bubbleTimer -= dt;
        if (v.bubbleTimer <= 0 && !v.bubble) {
          if (hidingTalkBubbles()) {
            // 가구를 끄는 동안에는 새 대화를 잠시 미룬다 — 손을 놓으면 이어서 띄운다
            v.bubbleTimer = 0.12;
          } else {
            showVisitorBubble();
            v.bubbleTimer = VISITOR_BUBBLE_EVERY;
          }
        }
        if (v.stayLeft <= 0) startLeaving();
      }
    };

    // ── 배치된 아이템 그리기 ──
    const bottomOf = (p: Placement): number => {
      const item = p.itemId ? ITEM_BY_ID[p.itemId] : null;
      if (!item) return 0;
      if (p.surfaceId === 'wall') return -1000;
      if (p.surfaceId === 'table') {
        // 상판 위 소품은 받침 가구보다 바로 앞(위)에 그린다
        const host = p.hostPlacementId ? latest.current.placements.find((x) => x.placementId === p.hostPlacementId) : undefined;
        const hostItem = host?.itemId ? ITEM_BY_ID[host.itemId] : null;
        if (!host || !hostItem) return 0;
        const hfp = footprintOf(hostItem, host.x, host.y, host.rotation);
        return regionRect(host.x, host.y, hfp.w, hfp.h).bottom + 0.2;
      }
      const fp = footprintOf(item, p.x, p.y, p.rotation);
      return regionRect(p.x, p.y, fp.w, fp.h).bottom;
    };

    const shadowTex = texFromCanvas(getContactShadowCanvas());

    const renderItems = () => {
      refreshTheme();
      itemsLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      playerBubble = null;
      visitorView = null;
      crewView = null;
      const list = latest.current.placements;
      const selectedId = latest.current.selectedPlacementId;
      const draggingId = dragState?.placementId ?? null;

      // 진열 가구에 올릴 작품 목록 (가게마다 최대 6개, 진열 가구마다 3개씩 나눠 올린다)
      const bld = latest.current.building;
      const displayItemId = JOB_DISPLAY_ITEM[bld.jobId] ?? 'display_case';
      const dispWorks: Work[] = (bld.displayedWorkIds ?? [])
        .map((id) => latest.current.data.works.find((w) => w.id === id))
        .filter((w): w is Work => !!w && w.jobId === bld.jobId);
      const casePlacements = list
        .filter((p) => p.itemId === displayItemId)
        .sort((a, b) => a.y - b.y || a.x - b.x);
      const worksForCase = new Map<string, Work[]>();
      casePlacements.forEach((cp, ci) => {
        worksForCase.set(cp.placementId, dispWorks.slice(ci * 3, ci * 3 + 3));
      });

      const built: Array<{ cont: Container; z: number; px: number }> = [];
      // 라운드13 2단계: 바닥 가구 그림 상자 — 크루가 의자·책상 그림 뒤에 숨어 발 그림자만 보이는 자리를 피하는 데 쓴다
      const furnBoxes: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
      const placementById = new Map(list.map((pl) => [pl.placementId, pl]));
      for (const p of list) {
        if (!p.itemId) continue;
        const item = ITEM_BY_ID[p.itemId];
        const canvas = getItemArtCanvas(p.itemId, p.rotation);
        if (!item || !canvas) continue;
        const isSelected = p.placementId === selectedId;
        const cont = makeLayer('pl-' + p.placementId);
        const m = itemMetrics(p, item, canvas);

        // 탁자 위 소품 — 받침 가구의 상판 자리(slot) 위에 얹어 그린다 (z는 받침 가구보다 앞, 앞쪽 자리일수록 더 앞)
        if (p.surfaceId === 'table') {
          const host = p.hostPlacementId ? placementById.get(p.hostPlacementId) : undefined;
          const hb = host ? hostBoxFor(host) : null;
          if (!host || !hb) continue;
          const st = hb.item.surfaceTop!;
          const slot = st.slots[p.tabletopSlot ?? 0] ?? st.slots[0];
          const pos = surfaceTopPoint(st, hb.box, slot.u, slot.v);
          const size = tabletopPropSize(st, hb.box, item, canvas.width / Math.max(1, canvas.height));
          // 소품 PNG 아래 투명 여백만큼 내려 — 보이는 밑바닥 가운데가 자리 점(pos)에 딱 닿는다
          const ground = tabletopPropGround(propArtTrim(canvas), size);
          const gx = pos.x + ground.dx;
          const gy = pos.y + ground.dy;
          const shadow = new Sprite(shadowTex);
          shadow.anchor.set(0.5, 0.5);
          shadow.width = size.w * 0.8;
          shadow.height = size.w * 0.3;
          // 그림자 타원 정중앙 = 소품 보이는 밑바닥 가운데 — 소품이 그림자 위에 떠 보이지 않는다
          shadow.position.set(pos.x, pos.y + 0.5);
          shadow.alpha = 0.62;
          cont.addChild(shadow);
          if (isSelected) {
            const rx = Math.max(11, size.w * 0.6);
            const glow = new Graphics();
            glow.ellipse(pos.x, pos.y + 0.5, rx, rx * 0.48).fill({ color: 0xa8bca1, alpha: 0.32 });
            glow.ellipse(pos.x, pos.y + 0.5, rx, rx * 0.48).stroke({ width: 2.6, color: 0x7e9578 });
            cont.addChild(glow);
          }
          const sp = new Sprite(texFromCanvas(canvas));
          sp.anchor.set(0.5, 1);
          sp.width = size.w;
          sp.height = size.h;
          sp.position.set(gx, gy - (isSelected ? 2 : 0));
          cont.addChild(sp);
          if (draggingId === p.placementId) cont.alpha = 0.25;
          else if (draggingId === host.placementId) cont.alpha = 0.4;
          built.push({ cont, z: bottomOf(host) + 0.2 + (slot.v + 1) * 0.05, px: slot.u });
          continue;
        }

        if (p.surfaceId === 'wall') {
          if (isSelected) {
            const glow = new Graphics();
            tracePolyGfx(glow, wallItemQuad(p.x, item.size.w), 0xa8bca1, 0.24);
            glow.stroke({ width: 3, color: 0x7e9578 });
            cont.addChild(glow);
          }
          const sp = new Sprite(texFromCanvas(canvas));
          sp.anchor.set(0.5, 0.5);
          // 벽면 기울기(2:1 아이소메트릭)에 맞춰 살짝 기울여 붙인다
          const skew = WALL_SKEW;
          sp.skew.set(0, skew);
          sp.width = (m.w * (isSelected ? 1.04 : 1)) / Math.cos(skew);
          sp.height = m.h * (isSelected ? 1.04 : 1);
          sp.position.set(m.cx, m.bottom - m.h / 2 - (isSelected ? 2 : 0));
          cont.addChild(sp);
          if (draggingId === p.placementId) cont.alpha = 0.25;
          built.push({ cont, z: -1000 + m.rr.cy, px: p.x });
          continue;
        }

        if (item.layer === 'ground') {
          // 러그: 2:1 마름모 바닥에 정확히 밀착 (두께·뜸 없음)
          if (isSelected) {
            const fp = footprintOf(item, p.x, p.y, p.rotation);
            const glow = new Graphics();
            tracePolyGfx(glow, cellPoly(p.x, p.y, fp.w, fp.h), 0x7e9578, 0.2);
            glow.stroke({ width: 3, color: 0x7e9578 });
            cont.addChild(glow);
          }
          const sp = new Sprite(texFromCanvas(canvas));
          sp.anchor.set(0.5, 0.5);
          sp.width = m.rr.w;
          sp.height = m.rr.h;
          sp.position.set(m.rr.cx, m.rr.cy);
          cont.addChild(sp);
          if (draggingId === p.placementId) cont.alpha = 0.25;
          built.push({ cont, z: -500 + m.rr.cy, px: p.x });
          continue;
        }

        // 바닥에 서는 가구: 2:1 접지 그림자 → 선택 표시 → 스프라이트
        const shadow = new Sprite(shadowTex);
        shadow.anchor.set(0.5, 0.5);
        const sw = m.rr.w * 0.98;
        shadow.width = sw;
        shadow.height = sw * 0.5;
        shadow.position.set(m.rr.cx, m.rr.cy + m.rr.h * 0.1);
        shadow.alpha = isSelected ? 0.7 : 0.9;
        cont.addChild(shadow);

        if (isSelected) {
          const fp = footprintOf(item, p.x, p.y, p.rotation);
          const glow = new Graphics();
          tracePolyGfx(glow, cellPoly(p.x, p.y, fp.w, fp.h), 0xa8bca1, 0.34);
          glow.stroke({ width: 3, color: 0x7e9578 });
          cont.addChild(glow);
        }
        const sp = new Sprite(texFromCanvas(canvas));
        sp.anchor.set(0.5, 1);
        sp.width = m.w;
        sp.height = m.h;
        sp.position.set(m.cx, m.bottom - (isSelected ? 3 : 0));
        // 돌리기(90/270도) → 좌우 반전으로 반대쪽 대각선에 맞물린다
        if (p.rotation === 90 || p.rotation === 270) sp.scale.x = -sp.scale.x;
        cont.addChild(sp);

        // 진열 가구 위에 내가 만든 작품을 실제로 올려 보여 준다 (직업별 3D 작품 렌더)
        if (p.itemId === displayItemId) {
          const works = worksForCase.get(p.placementId) ?? [];
          const slots: Array<{ dx: number; dy: number; sc: number }> = [
            { dx: -0.25, dy: 0.52, sc: 0.27 },
            { dx: 0.02, dy: 0.5, sc: 0.29 },
            { dx: 0.27, dy: 0.54, sc: 0.26 },
          ];
          works.forEach((w, wi) => {
            const payload = workPayloadOf(w);
            if (!payload) return;
            const wc = renderWorkTransparentCanvas(payload, 96);
            const wsp = new Sprite(texFromCanvas(wc));
            wsp.anchor.set(0.5, 0.5);
            const sz = m.w * slots[wi].sc;
            wsp.width = sz;
            wsp.height = sz;
            wsp.position.set(m.cx + m.w * slots[wi].dx, m.bottom - m.h * slots[wi].dy - (isSelected ? 3 : 0));
            cont.addChild(wsp);
          });
        }

        if (draggingId === p.placementId) cont.alpha = 0.25;
        furnBoxes.push({ x0: m.cx - m.w / 2, x1: m.cx + m.w / 2, y0: m.bottom - m.h, y1: m.bottom });
        built.push({ cont, z: m.rr.bottom, px: p.x });
      }
      // 라운드9: 담당 크루 자리 — 가구가 없고 주인공 자리와 겹치지 않는 곳을 고른다
      const crewResident = crewResidentForNow();
      const savedPlayerPos = latest.current.building.playerPos;
      let crewCell: [number, number] | null = null;
      if (crewResident) {
        const occ0 = occupancy().floor;
        // 라운드13 2단계: 이웃 칸 가구의 그림(의자 등)에 몸·발 그림자가 가리지 않는 자리를 먼저 고른다
        const crewBoxAt = (c: number, r: number) => {
          const pt = isoPoint(c + 0.5, r + 0.5);
          return { x0: pt.x - 32, x1: pt.x + 32, y0: pt.y - 122, y1: pt.y + 8 };
        };
        const crewBoxHits = (c: number, r: number) => {
          const b = crewBoxAt(c, r);
          return furnBoxes.some((f) => !(b.x1 <= f.x0 || b.x0 >= f.x1 || b.y1 <= f.y0 || b.y0 >= f.y1));
        };
        const available = ([c, r]: readonly [number, number]) =>
          !occ0.has(`${c},${r}`) && !(savedPlayerPos && savedPlayerPos.col === c && savedPlayerPos.row === r);
        const free =
          CREW_SPOT_PREF.find(([c, r]) => available([c, r]) && !crewBoxHits(c, r)) ??
          CREW_SPOT_PREF.find(([c, r]) => available([c, r]));
        if (free) crewCell = [free[0], free[1]];
      }
      if (crewCell) {
        const c = isoPoint(crewCell[0] + 0.5, crewCell[1] + 0.5);
        crew = {
          resident: crewResident!,
          accent: visitorAccentColor(crewResident!),
          col: crewCell[0],
          row: crewCell[1],
          x: c.x,
          y: c.y,
          facing: 1,
        };
      } else {
        crew = null;
        destroyCrewBubble();
      }
      // 내 캐릭터 — 저장된 바닥 칸(building.playerPos)이 비어 있으면 그곳에, 없으면 기본 빈 칸에 선다 (기존 캐릭터 합성 렌더러 재사용)
      const playerResident = protagonistOf(latest.current.data) ?? latest.current.data.residents[0];
      playerView = null;
      if (playerResident) {
        const occ = occupancy().floor;
        // 앞쪽(화면 아래)·가운데의 트인 바닥을 먼저 고른다 — 의자·화분 뒤에 서서 얼굴이 가려지지 않게
        const SPOT_PREF = INITIAL_PLAYER_SPOT_PREF;
        let spot: [number, number] | undefined;
        const savedPos = latest.current.building.playerPos;
        const crewTaken = (c: number, r: number) => !!crewCell && crewCell[0] === c && crewCell[1] === r;
        if (
          savedPos &&
          savedPos.col >= 0 && savedPos.col < ROOM.COLS && savedPos.row >= 0 && savedPos.row < ROOM.ROWS &&
          !occ.has(`${savedPos.col},${savedPos.row}`) && !crewTaken(savedPos.col, savedPos.row)
        ) {
          spot = [savedPos.col, savedPos.row];
        }
        if (!spot) spot = SPOT_PREF.find(([c, r]) => c >= 0 && c < ROOM.COLS && r >= 0 && r < ROOM.ROWS && !occ.has(`${c},${r}`) && !crewTaken(c, r));
        if (!spot) {
          for (let r = 0; r < ROOM.ROWS && !spot; r++) {
            for (let c = 0; c < ROOM.COLS && !spot; c++) if (!occ.has(`${c},${r}`) && !crewTaken(c, r)) spot = [c, r];
          }
        }
        if (spot) {
          const feet = isoPoint(spot[0] + 0.5, spot[1] + 0.5);
          const sameCell = !!playerAnim && playerAnim.col === spot[0] && playerAnim.row === spot[1];
          // 걷는 중에 다시 그려질 때는(저장 위치가 아직 옛 칸이어도) 애니메이션·경로를 끊지 않는다
          if (!playerAnim || (!sameCell && !playerAnim.moving)) {
            playerAnim = {
              x: feet.x,
              y: feet.y,
              col: spot[0],
              row: spot[1],
              moving: false,
              fromX: feet.x,
              fromY: feet.y,
              toX: feet.x,
              toY: feet.y,
              t: 0,
              dur: 0.35,
              facing: playerAnim?.facing ?? 1,
              path: [],
            };
            // 가구를 놓아 발밑 칸이 막혔거나 저장된 위치가 없으면 가까운 빈 칸으로 빠져나와 저장한다
            if (savedPos && occ.has(`${savedPos.col},${savedPos.row}`)) latest.current.onRequestPlayerPos(spot[0], spot[1]);
          } else if (!playerAnim.moving) {
            // 같은 칸이면 정확한 발밑 좌표로 다시 맞춘다
            playerAnim.x = feet.x;
            playerAnim.y = feet.y;
          }
          const cont = makeLayer('resident-player');
          cont.position.set(playerAnim.x, playerAnim.y);
          const pShadow = new Sprite(shadowTex);
          pShadow.anchor.set(0.5, 0.5);
          pShadow.width = 58;
          pShadow.height = 29;
          pShadow.position.set(0, 3);
          pShadow.alpha = 0.8;
          cont.addChild(pShadow);
          const body = makeLayer('resident-body');
          body.scale.x = playerAnim.facing;
          const rs = getResidentSprite(playerResident.appearance, false, wornLookOfResident(latest.current.data, playerResident));
          const pSp = new Sprite(texFromCanvas(rs.canvas));
          pSp.anchor.set(0.5, 1);
          const ph = 128;
          pSp.height = ph;
          pSp.width = ph * (rs.canvas.width / Math.max(1, rs.canvas.height));
          pSp.position.set(0, 5);
          body.addChild(pSp);
          cont.addChild(body);
          built.push({ cont, z: feet.y + 4, px: spot[0] + 0.5 });
          playerView = { cont, body, sprite: pSp, shadow: pShadow, col: spot[0], row: spot[1] };
        }
      }
      // 방문 크루 — 주인공과 다른 자리(방문 자리)에 서고, 가구와 앞뒤 깊이대로 함께 정렬된다
      if (visitor) {
        const v = visitor;
        const vc = makeLayer('resident-visitor');
        vc.position.set(v.x, v.y);
        const vShadow = new Sprite(shadowTex);
        vShadow.anchor.set(0.5, 0.5);
        vShadow.width = 58;
        vShadow.height = 29;
        vShadow.position.set(0, 3);
        vShadow.alpha = 0.7;
        vc.addChild(vShadow);
        const vBody = makeLayer('visitor-body');
        vBody.scale.x = v.facing;
        const vrs = getResidentSprite(v.resident.appearance, false, wornLookOfResident(latest.current.data, v.resident));
        const vSp = new Sprite(texFromCanvas(vrs.canvas));
        vSp.anchor.set(0.5, 1);
        const vh = 128;
        vSp.height = vh;
        vSp.width = vh * (vrs.canvas.width / Math.max(1, vrs.canvas.height));
        vSp.position.set(0, 5);
        vBody.addChild(vSp);
        vc.addChild(vBody);
        built.push({ cont: vc, z: v.y + 3, px: v.col + 0.5 + 0.01 });
        visitorView = { cont: vc, body: vBody, sprite: vSp, shadow: vShadow };
      }
      // 라운드9: 담당 크루 — 자기 자리에 서서 주인공을 맞이한다
      if (crew) {
        const cc = makeLayer('resident-crew');
        cc.position.set(crew.x, crew.y);
        const cShadow = new Sprite(shadowTex);
        cShadow.anchor.set(0.5, 0.5);
        cShadow.width = 58;
        cShadow.height = 29;
        cShadow.position.set(0, 3);
        cShadow.alpha = 0.75;
        cc.addChild(cShadow);
        const cBody = makeLayer('crew-body');
        cBody.scale.x = crew.facing;
        const crs = getResidentSprite(crew.resident.appearance, false, wornLookOfResident(latest.current.data, crew.resident));
        const cSp = new Sprite(texFromCanvas(crs.canvas));
        cSp.anchor.set(0.5, 1);
        const ch = 128;
        cSp.height = ch;
        cSp.width = ch * (crs.canvas.width / Math.max(1, crs.canvas.height));
        cSp.position.set(0, 5);
        cBody.addChild(cSp);
        cc.addChild(cBody);
        built.push({ cont: cc, z: crew.y + 3, px: crew.col + 0.5 + 0.02 });
        crewView = { cont: cc, body: cBody, sprite: cSp, shadow: cShadow };
      }
      built.sort((a, b) => a.z - b.z || a.px - b.px);
      for (const b of built) itemsLayer.addChild(b.cont);
    };
    rerenderRef.current = renderItems;

    // ── 고스트(끌어 놓기 미리보기) ──
    const ghostContainer = makeLayer('ghost-item');
    const ghostGfx = new Graphics();
    const ghostSpriteHolder = makeLayer('ghost-sprite');
    ghostContainer.addChild(ghostGfx, ghostSpriteHolder);
    ghostLayer.addChild(ghostContainer);
    ghostContainer.visible = false;
    let currentGhostKey = '';
    let currentPreview: PreviewState | null = null;

    const drawValidMark = (g: Graphics, x: number, y: number, valid: boolean) => {
      g.circle(x, y, 12).fill({ color: valid ? 0x6f9d67 : 0xcf7c78 });
      g.circle(x, y, 12).stroke({ width: 2, color: 0xfffdf8 });
      if (valid) {
        g.moveTo(x - 5, y).lineTo(x - 1, y + 4).lineTo(x + 6, y - 4).stroke({ width: 2.6, color: 0xffffff, cap: 'round', join: 'round' });
      } else {
        g.moveTo(x - 4, y - 4).lineTo(x + 4, y + 4).moveTo(x + 4, y - 4).lineTo(x - 4, y + 4).stroke({ width: 2.6, color: 0xffffff, cap: 'round' });
      }
    };

    const renderGhost = (preview: PreviewState | null) => {
      currentPreview = preview;
      if (!preview) {
        ghostContainer.visible = false;
        currentGhostKey = '';
        return;
      }
      const item = ITEM_BY_ID[preview.itemId];
      const canvas = preview.itemId ? getItemArtCanvas(preview.itemId, preview.rotation) : null;
      if (!item || !canvas) {
        ghostContainer.visible = false;
        return;
      }
      ghostContainer.visible = true;
      const gKey = `${preview.itemId}|${preview.x}|${preview.y}|${preview.rotation}|${preview.surface}|${preview.valid}|${preview.hostPlacementId ?? ''}|${preview.tabletopSlot ?? ''}`;
      if (gKey === currentGhostKey) return;
      currentGhostKey = gKey;
      ghostGfx.clear();
      ghostSpriteHolder.removeChildren().forEach((c) => c.destroy({ children: true }));

      const color = preview.valid ? 0x6f9d67 : 0xcf7c78;
      if (preview.surface === 'table' && preview.hostPlacementId) {
        // 탁자 위 고스트 — 받침 가구 상판 자리 위에 소품을 얹은 모습으로 미리 보여 준다
        const host = latest.current.placements.find((x) => x.placementId === preview.hostPlacementId);
        const hb = host ? hostBoxFor(host) : null;
        if (host && hb) {
          const st = hb.item.surfaceTop!;
          const slot = st.slots[preview.tabletopSlot ?? 0] ?? st.slots[0];
          const pos = surfaceTopPoint(st, hb.box, slot.u, slot.v);
          const size = tabletopPropSize(st, hb.box, item, canvas.width / Math.max(1, canvas.height));
          const ground = tabletopPropGround(propArtTrim(canvas), size);
          const sp = new Sprite(texFromCanvas(canvas));
          sp.anchor.set(0.5, 1);
          sp.width = size.w;
          sp.height = size.h;
          sp.position.set(pos.x + ground.dx, pos.y + ground.dy);
          sp.alpha = preview.valid ? 0.95 : 0.55;
          ghostSpriteHolder.addChild(sp);
          drawValidMark(ghostGfx, pos.x + ground.dx + size.w * 0.42, pos.y + ground.dy - size.h * 0.62, preview.valid);
          void color;
          return;
        }
      }
      if (preview.surface === 'wall' && item.allowedSurfaces.includes('wall')) {
        const wr = wallRect(preview.x, item.size.w);
        const aspect = canvas.width / Math.max(1, canvas.height);
        let w = wr.w * 0.66;
        let h = w / aspect;
        const maxH = wr.h * 0.66;
        if (h > maxH) {
          h = maxH;
          w = h * aspect;
        }
        const sp = new Sprite(texFromCanvas(canvas));
        sp.anchor.set(0.5, 0.5);
        sp.skew.set(0, WALL_SKEW);
        sp.width = w / Math.cos(WALL_SKEW);
        sp.height = h;
        sp.position.set(wr.cx, wr.cy);
        sp.alpha = preview.valid ? 0.92 : 0.5;
        ghostSpriteHolder.addChild(sp);
        drawValidMark(ghostGfx, wr.x + wr.w, wr.y, preview.valid);
        void color;
      } else {
        const fp = footprintOf(item, preview.x, preview.y, preview.rotation);
        const rr = regionRect(preview.x, preview.y, fp.w, fp.h);
        const fake: Placement = {
          placementId: 'ghost',
          villageId: '',
          buildingId: '',
          itemId: preview.itemId,
          workId: null,
          x: preview.x,
          y: preview.y,
          rotation: preview.rotation,
          variant: 'default',
          surfaceId: preview.surface,
        };
        const m = itemMetrics(fake, item, canvas);
        const sp = new Sprite(texFromCanvas(canvas));
        sp.anchor.set(0.5, item.layer === 'ground' ? 0.5 : 1);
        sp.width = m.w;
        sp.height = m.h;
        sp.position.set(m.cx, item.layer === 'ground' ? m.rr.cy + 2 : m.bottom);
        if (item.layer !== 'ground' && (preview.rotation === 90 || preview.rotation === 270)) sp.scale.x = -sp.scale.x;
        sp.alpha = preview.valid ? 0.94 : 0.55;
        ghostSpriteHolder.addChild(sp);
        drawValidMark(ghostGfx, rr.x + rr.w + 2, rr.cy, preview.valid);
      }
    };

    const syncGuideForState = () => {
      const pending = latest.current.pendingItemId;
      if (dragState) {
        drawGuide(currentPreview ?? dragState.preview, dragState.itemId);
      } else if (latest.current.dragGhost) {
        drawGuide(currentPreview, pending);
      } else if (pending) {
        drawGuide(null, pending);
      } else if (latest.current.playerSelected) {
        drawPlayerGuide(playerDragTarget);
      } else {
        drawGuide(null, null);
      }
    };
    guideSyncRef.current = syncGuideForState;
    // 플레이어 선택 상태가 바뀌면 초록 칸 안내를 켜고 끈다
    playerSyncRef.current = () => {
      const pending = latest.current.pendingItemId;
      if (latest.current.playerSelected && !pending) drawPlayerGuide(playerDragTarget);
      else if (!latest.current.playerSelected && guideState.mode === 'player') drawGuide(null, pending);
    };

    // ── 끌어 옮기기 ──
    interface DragState {
      placementId: string;
      itemId: string;
      rotation: Rotation;
      surface: SurfaceId;
      grabOffsetX: number;
      grabOffsetY: number;
      startClientX: number;
      startClientY: number;
      preview: PreviewState | null;
      lastSnapKey: string;
    }
    let dragState: DragState | null = null;
    let pendingDrag: Omit<DragState, 'preview' | 'lastSnapKey'> | null = null;
    let tapStart: { x: number; y: number; moved: boolean; pointerId: number } | null = null;
    let playerPending: { x: number; y: number; pointerId: number } | null = null;
    let crewPending: { x: number; y: number; pointerId: number } | null = null;
    let playerDrag: { pointerId: number; lastKey: string } | null = null;
    let playerCellTap: { col: number; row: number; surface: 'floor' | 'wall' | 'outside'; pointerId: number } | null = null;
    // 확대 상태에서 빈 배경을 끌면 화면 이동(팬)
    let panPending: { pointerId: number; startX: number; startY: number; cx: number; cy: number; moved: boolean } | null = null;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinchState: { dist: number; zoom: number; cx: number; cy: number; midX: number; midY: number; scale: number } | null = null;
    /** v1.3 — 평소 모드에서 가구를 끌려 한 손가락 — 움직이면 최초 1회 안내를 알린다 */
    let blockedFurniture: { pointerId: number; startX: number; startY: number } | null = null;

    const playerHitAt = (lx: number, ly: number): boolean => {
      if (!playerAnim || !playerView) return false;
      return Math.abs(lx - playerAnim.x) < 26 && ly > playerAnim.y - 112 && ly < playerAnim.y + 6;
    };

    const findPlacementAt = (lx: number, ly: number): Placement | null => {
      const list = latest.current.placements;
      const withZ = list
        .filter((p) => p.itemId && ITEM_BY_ID[p.itemId])
        .map((p) => ({ p, z: bottomOf(p) }))
        .sort((a, b) => b.z - a.z);
      const cell = cellAtLogical(lx, ly);
      // 바닥 가구: (a) 발밑 칸이 정확히 맞거나 (b) 입체 그림 영역 안이면 후보
      // — 작은 가구(의자 등)도 손가락으로 잘 잡히게 여유를 두고, 후보 중 앞쪽(가까운) 가구를 고른다.
      const nonGround: Array<{ p: Placement; z: number }> = [];
      for (const { p, z } of withZ) {
        const item = ITEM_BY_ID[p.itemId!];
        const isGround = p.surfaceId === 'floor' && item.layer === 'ground';
        if (isGround) continue;
        let hitIt = false;
        if (p.surfaceId === 'table') {
          // 탁자 위 소품 — 상판 자리 위에 그려진 그림 상자로 판정한다
          const host = p.hostPlacementId ? latest.current.placements.find((x) => x.placementId === p.hostPlacementId) : undefined;
          const hb = host ? hostBoxFor(host) : null;
          const canvas = getItemArtCanvas(p.itemId!, 0);
          if (host && hb && canvas) {
            const st = hb.item.surfaceTop!;
            const slot = st.slots[p.tabletopSlot ?? 0] ?? st.slots[0];
            const pos = surfaceTopPoint(st, hb.box, slot.u, slot.v);
            const size = tabletopPropSize(st, hb.box, item, canvas.width / Math.max(1, canvas.height));
            const ground = tabletopPropGround(propArtTrim(canvas), size);
            const gx = pos.x + ground.dx;
            const gy = pos.y + ground.dy;
            hitIt = lx >= gx - size.w / 2 - 8 && lx <= gx + size.w / 2 + 8 && ly >= gy - size.h - 2 && ly <= gy + 9;
          }
        } else if (p.surfaceId === 'wall') {
          const wr = wallRect(p.x, item.size.w);
          hitIt = lx >= wr.x - 6 && lx <= wr.x + wr.w + 6 && ly >= wr.y - 6 && ly <= wr.y + wr.h + 6;
        } else {
          const fp = footprintOf(item, p.x, p.y, p.rotation);
          if (cell.surface === 'floor' && cell.col >= p.x && cell.col < p.x + fp.w && cell.row >= p.y && cell.row < p.y + fp.h) hitIt = true;
          if (!hitIt) {
            const canvas = getItemArtCanvas(p.itemId!, p.rotation);
            if (canvas) {
              const m = itemMetrics(p, item, canvas);
              // 작고 낮은 가구(의자·스툴·스탠드 등)만 넉넉하게 잡히도록 판정을 넓힌다
              // — 2칸짜리 작업대·진열장은 그림 윗부분을 키운 탓에 윗줄 빈 칸을 덮지 않는다.
              const small = m.w < 100 || m.h < 110;
              const padX = small ? 10 : 5;
              const top = m.bottom - m.h + (small ? 4 : 10);
              const bottom = m.bottom + 10;
              hitIt = lx >= m.cx - m.w / 2 - padX && lx <= m.cx + m.w / 2 + padX && ly >= top && ly <= bottom;
            }
          }
        }
        if (hitIt) nonGround.push({ p, z });
      }
      if (nonGround.length > 0) {
        nonGround.sort((a, b) => b.z - a.z);
        return nonGround[0].p;
      }
      // 바닥 러그(ground 레이어)는 다른 가구가 없을 때만 고른다
      for (const { p } of withZ) {
        if (p.surfaceId !== 'floor') continue;
        const item = ITEM_BY_ID[p.itemId!];
        if (item.layer !== 'ground') continue;
        const canvas = getItemArtCanvas(p.itemId!, p.rotation);
        if (canvas) {
          const m = itemMetrics(p, item, canvas);
          if (lx >= m.rr.x && lx <= m.rr.x + m.rr.w && ly >= m.rr.y && ly <= m.rr.y + m.rr.h) return p;
        }
        const fp = footprintOf(item, p.x, p.y, p.rotation);
        if (cell.surface === 'floor' && cell.col >= p.x && cell.col < p.x + fp.w && cell.row >= p.y && cell.row < p.y + fp.h) return p;
      }
      return null;
    };

    const cancelGestureForPinch = () => {
      if (dragState || pendingDrag) {
        renderGhost(null);
        const pending = latest.current.pendingItemId;
        drawGuide(null, pending);
      }
      if (playerDrag || playerPending) {
        playerDragTarget = null;
        drawPlayerGuide(null);
      }
      dragState = null;
      pendingDrag = null;
      playerDrag = null;
      playerPending = null;
      playerCellTap = null;
      panPending = null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== undefined && e.button !== 0) return;
      hostRect = host.getBoundingClientRect();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        host.setPointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
      if (pointers.size === 2) {
        // 두 번째 손가락 → 핀치 확대·축소. 진행 중이던 끌기·탭은 취소한다
        cancelGestureForPinch();
        const pts = [...pointers.values()];
        pinchState = {
          dist: Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)),
          zoom: view.zoom,
          cx: view.cx,
          cy: view.cy,
          midX: (pts[0].x + pts[1].x) / 2,
          midY: (pts[0].y + pts[1].y) / 2,
          scale: view.scale,
        };
        tapStart = null;
        return;
      }
      if (pointers.size > 2) return;
      const { lx, ly } = logicalFromClient(e.clientX, e.clientY);
      tapStart = { x: e.clientX, y: e.clientY, moved: false, pointerId: e.pointerId };
      const pendingItem = !!latest.current.pendingItemId;
      // 라운드9: 담당 크루를 탭하면 주문/부탁 진행을 바로 시작한다
      if (!pendingItem && crewHitAt(lx, ly)) {
        crewPending = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
        if (latest.current.selectedPlacementId !== null) latest.current.onSelect(null);
        sound.play('tap');
        return;
      }
      const hit = findPlacementAt(lx, ly);
      // 플레이어 캐릭터 누르기 — 캐릭터보다 앞에 가구가 없으면 가구보다 캐릭터를 먼저 고른다
      const playerZ = playerAnim ? playerAnim.y + 4 : -Infinity;
      // 바로 옆 가구(화분 잎 등)의 그림 상자가 캐릭터를 살짝 덮는 경우까지 가구로 빼앗지 않는다 —
      // 캐릭터를 확실히 선택할 수 있도록 "한참 앞"(깊이 차 20 초과)에 있는 가구만 캐릭터보다 우선한다
      const hitInFront = hit ? bottomOf(hit) > playerZ + 20 : false;
      if (!pendingItem && playerHitAt(lx, ly) && !hitInFront) {
        playerPending = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
        if (latest.current.selectedPlacementId !== null) latest.current.onSelect(null);
        if (!latest.current.playerSelected) latest.current.onPlayerSelectChange(true);
        sound.play('tap');
        drawPlayerGuide(null);
        return;
      }
      if (pendingItem) {
        // 가구 놓기 모드에서는 빈 칸 섭이기(기존 동작)
        if (latest.current.selectedPlacementId !== null) latest.current.onSelect(null);
        return;
      }
      // 플레이어가 선택된 상태 — 빈 바닥 칸(러그 위 포함)을 누르면 그때만 걸어간다 (벽·방 밖은 선택 해제).
      // 가구가 있는 칸은 아래 가구 선택으로 넘긴다.
      if (latest.current.playerSelected) {
        const cell = cellAtLogical(lx, ly);
        if (cell.surface !== 'floor') {
          playerCellTap = { col: cell.col, row: cell.row, surface: cell.surface, pointerId: e.pointerId };
          return;
        }
        const occ = occupiedFloorForPlayer();
        if (!occ.has(`${cell.col},${cell.row}`)) {
          playerCellTap = { col: cell.col, row: cell.row, surface: 'floor', pointerId: e.pointerId };
          return;
        }
      }
      // 가구 누르기 — 가구의 칸 또는 입체 그림 위를 정확히 고른다
      if (hit && hit.itemId) {
        const cell = cellAtLogical(lx, ly);
        let grabOffsetX = 0;
        let grabOffsetY = 0;
        if (hit.surfaceId === 'wall') {
          grabOffsetX = cell.col - hit.x;
        } else if (hit.surfaceId === 'table') {
          grabOffsetX = 0;
          grabOffsetY = 0;
        } else if (cell.surface === 'floor') {
          grabOffsetX = cell.col - hit.x;
          grabOffsetY = cell.row - hit.y;
        }
        if (latest.current.decorMode) {
          pendingDrag = {
            placementId: hit.placementId,
            itemId: hit.itemId,
            rotation: hit.rotation,
            surface: hit.surfaceId,
            grabOffsetX,
            grabOffsetY,
            startClientX: e.clientX,
            startClientY: e.clientY,
          };
        } else {
          // v1.3 평소 모드 — 가구는 제자리에. 끌려고 하면 '공간 꾸미기'를 안내한다
          blockedFurniture = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY };
        }
        if (latest.current.selectedPlacementId !== hit.placementId) {
          latest.current.onSelect(hit.placementId);
          sound.play('tap');
        }
        return;
      }
      if (latest.current.playerSelected) {
        // 가구가 있는 칸인데 그림 판정을 빗나간 경우 — 잘못된 이동을 막는다
        sound.play('softError');
        return;
      }
      // 빈 배경 — 확대 상태면 끌어서 화면 이동(팬), 그냥 누르면(pointerup) 선택 해제
      if (view.zoom > 1.001) {
        panPending = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, cx: view.cx, cy: view.cy, moved: false };
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchState && pointers.size >= 2) {
        const pts = [...pointers.values()];
        const dist = Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        hostRect = host.getBoundingClientRect();
        const nextZoom = clampNum(pinchState.zoom * (dist / pinchState.dist), 1, INTERIOR_MAX_ZOOM);
        // 핀치 시작 때 중앙 아래에 있던 방 좌표가 지금의 두 손가락 중앙 아래에 오도록
        const wx = pinchState.cx + (pinchState.midX - hostRect.left - view.vw / 2) / pinchState.scale;
        const wy = pinchState.cy + (pinchState.midY - hostRect.top - view.vh / 2) / pinchState.scale;
        view.zoom = nextZoom;
        view.scale = view.baseScale * view.zoom;
        view.cx = wx - (midX - hostRect.left - view.vw / 2) / view.scale;
        view.cy = wy - (midY - hostRect.top - view.vh / 2) / view.scale;
        syncView();
        return;
      }
      if (!tapStart || tapStart.pointerId !== e.pointerId) return;
      const dx = e.clientX - tapStart.x;
      const dy = e.clientY - tapStart.y;
      if (panPending && panPending.pointerId === e.pointerId) {
        if (!panPending.moved && Math.hypot(dx, dy) > 4) {
          panPending.moved = true;
          tapStart.moved = true;
        }
        if (panPending.moved) {
          view.cx = panPending.cx - dx / view.scale;
          view.cy = panPending.cy - dy / view.scale;
          syncView();
          return;
        }
      }
      if (blockedFurniture && blockedFurniture.pointerId === e.pointerId && Math.hypot(dx, dy) > 8) {
        blockedFurniture = null;
        latest.current.onMoveBlocked?.();
        return;
      }
      if (!tapStart.moved && Math.hypot(dx, dy) > 6) tapStart.moved = true;
      if (!tapStart.moved) return;

      // 플레이어 캐릭터 끌어서 옮기기 — 바닥 칸 하이라이트를 따라다닌다
      if (playerPending && !playerDrag && playerPending.pointerId === e.pointerId) {
        playerDrag = { pointerId: e.pointerId, lastKey: '' };
        playerPending = null;
      }
      if (playerDrag) {
        hostRect = host.getBoundingClientRect();
        const { lx, ly } = logicalFromClient(e.clientX, e.clientY);
        const cell = cellAtLogical(lx, ly);
        const occ = occupiedFloorForPlayer();
        const valid = cell.surface === 'floor' && !occ.has(`${cell.col},${cell.row}`);
        playerDragTarget = { col: cell.col, row: cell.row, valid, surface: cell.surface };
        drawPlayerGuide(playerDragTarget);
        const key = `${cell.col},${cell.row},${valid}`;
        if (key !== playerDrag.lastKey) {
          playerDrag.lastKey = key;
          sound.play(valid ? 'snap' : 'softError');
        }
        return;
      }

      if (pendingDrag && !dragState) {
        dragState = { ...pendingDrag, preview: null, lastSnapKey: '' };
        pendingDrag = null;
      }
      if (!dragState) return;
      hostRect = host.getBoundingClientRect();
      const { lx, ly } = logicalFromClient(e.clientX, e.clientY);
      const item = ITEM_BY_ID[dragState.itemId];
      // 탁자 위에 올릴 수 있는 소품을 받침 가구의 상판 위로 끌면 가장 가까운 빈 자리로 스냅한다
      if (canBeTabletop(item)) {
        const selfTabletop = dragState.surface === 'table' ? dragState.placementId : undefined;
        const hostHit = findTabletopHostAt(lx, ly, selfTabletop);
        if (hostHit) {
          const pick = nearestTabletopSlot(
            latest.current.data,
            latest.current.building.id,
            dragState.itemId,
            hostHit.placement.placementId,
            hostHit.u,
            hostHit.v,
            dragState.placementId,
          );
          const preview: PreviewState = {
            itemId: dragState.itemId,
            x: hostHit.placement.x,
            y: hostHit.placement.y,
            rotation: 0,
            surface: 'table',
            valid: pick.ok,
            reason: pick.reason,
            hostPlacementId: hostHit.placement.placementId,
            tabletopSlot: pick.slot,
          };
          dragState.preview = preview;
          renderGhost(preview);
          drawGuide(preview, dragState.itemId);
          const snapKey = `t:${hostHit.placement.placementId}:${pick.slot}:${pick.ok}`;
          if (snapKey !== dragState.lastSnapKey) {
            dragState.lastSnapKey = snapKey;
            sound.play(preview.valid ? 'snap' : 'softError');
          }
          return;
        }
      }
      const cell = cellAtLogical(lx, ly);
      const surface: SurfaceId = cell.surface === 'wall' ? 'wall' : 'floor';
      const targetX = cell.col - dragState.grabOffsetX;
      const targetY = cell.surface === 'wall' ? 0 : cell.row - dragState.grabOffsetY;
      const clamped = clampCell(item, targetX, targetY, dragState.rotation, surface);
      let valid = true;
      let reason: string | undefined;
      if (cell.surface === 'outside') {
        valid = false;
        reason = 'out_of_bounds';
      } else if (!item.allowedSurfaces.includes(surface)) {
        valid = false;
        reason = 'wrong_surface';
      } else {
        const chk = canPlace(latest.current.data, latest.current.building.id, dragState.itemId, clamped.x, clamped.y, dragState.rotation, surface, dragState.placementId);
        valid = chk.ok;
        reason = chk.reason;
      }
      const preview: PreviewState = { itemId: dragState.itemId, x: clamped.x, y: clamped.y, rotation: dragState.rotation, surface, valid, reason };
      dragState.preview = preview;
      renderGhost(preview);
      drawGuide(preview, dragState.itemId);
      const snapKey = `${preview.x},${preview.y},${preview.valid}`;
      if (snapKey !== dragState.lastSnapKey) {
        dragState.lastSnapKey = snapKey;
        sound.play(preview.valid ? 'snap' : 'softError');
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      try {
        host.releasePointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
      pointers.delete(e.pointerId);
      if (pinchState) {
        if (pointers.size < 2) {
          pinchState = null;
          // 남은 손가락으로는 탭하지 않도록 진행 중이던 제스처를 모두 비운다
          tapStart = null;
          panPending = null;
          dragState = null;
          pendingDrag = null;
          playerDrag = null;
          playerPending = null;
          playerCellTap = null;
          crewPending = null;
        }
        return;
      }
      blockedFurniture = null;
      if (!tapStart || tapStart.pointerId !== e.pointerId) return;
      const wasMoved = tapStart.moved;
      const ds = dragState;
      const pdr = pendingDrag;
      const pd = playerDrag;
      const pp = playerPending;
      const cp = crewPending;
      const pct = playerCellTap;
      const pan = panPending;
      dragState = null;
      pendingDrag = null;
      playerDrag = null;
      playerPending = null;
      crewPending = null;
      playerCellTap = null;
      panPending = null;
      tapStart = null;

      // 담당 크루 탭 → 주문/부탁 진행 (v1.3: 말풍선 다시 3.5초 보여 주기)
      if (cp && !wasMoved) {
        latest.current.onCrewTap?.();
        return;
      }
      // v1.3 — 다른 곳(빈 곳·가구)을 탭하면 크루 말풍선을 즉시 닫는다
      if (!wasMoved && !cp) latest.current.onBackgroundTap?.();
      // ── 플레이어 캐릭터 끌어다 놓기 ──
      if (pd) {
        if (playerDragTarget && playerDragTarget.surface === 'floor' && playerDragTarget.valid) {
          startPlayerMove(playerDragTarget.col, playerDragTarget.row);
        } else {
          sound.play('softError');
          if (latest.current.playerSelected) drawPlayerGuide(null);
        }
        playerDragTarget = null;
        renderGhost(null);
        return;
      }
      // 플레이어를 탭해서 선택한 경우 — 초록 칸 안내가 이미 떠 있다
      if (pp) {
        return;
      }
      // 플레이어가 선택된 상태에서 바닥 칸을 탭한 경우
      if (pct) {
        if (pct.surface === 'floor') {
          const occ = occupiedFloorForPlayer();
          if (!occ.has(`${pct.col},${pct.row}`)) {
            startPlayerMove(pct.col, pct.row);
            return;
          }
          sound.play('softError');
          drawPlayerGuide(null);
          return;
        }
        // 벽·방 바깥을 누르면 플레이어 선택 해제
        drawPlayerGuide(null);
        latest.current.onPlayerSelectChange(false);
        return;
      }
      // 화면 이동(팬)으로 끝났으면 선택 해제 같은 탭 동작을 하지 않는다
      if (pan && pan.moved) {
        return;
      }

      renderGhost(null);
      const pending = latest.current.pendingItemId;
      drawGuide(null, pending);

      if (ds && wasMoved) {
        if (ds.preview && ds.preview.valid) {
          // 성공 효과음과 거부 안내는 스토어 이동 결과를 받은 InteriorScreen 이 처리한다
          if (ds.preview.surface === 'table' && ds.preview.hostPlacementId !== undefined && ds.preview.tabletopSlot !== undefined) {
            latest.current.onRequestMove(ds.placementId, ds.preview.x, ds.preview.y, {
              hostPlacementId: ds.preview.hostPlacementId,
              slot: ds.preview.tabletopSlot,
            });
          } else {
            latest.current.onRequestMove(ds.placementId, ds.preview.x, ds.preview.y);
          }
        } else {
          sound.play('softError');
          // 놓을 수 없는 자리에 내려놓았으면 그 이유를 안내한다 (추가하지는 않는다)
          if (ds.preview) latest.current.onRequestAdd(ds.preview);
          latest.current.onSelect(ds.placementId);
        }
        return;
      }

      if (!wasMoved && !ds && !pdr) {
        if (pending) {
          hostRect = host.getBoundingClientRect();
          const { lx, ly } = logicalFromClient(e.clientX, e.clientY);
          const cell = cellAtLogical(lx, ly);
          const preview = computePreviewAt(pending, lx, ly, 0);
          // 탁자 위 소품은 바닥 칸 밖이어도(뒤줄 탁자의 상판은 방 뒤 경계를 넘어 보인다) 상판 자리를 누른 것이면 놓는다
          if (cell.surface !== 'outside' || preview.surface === 'table') latest.current.onRequestAdd(preview);
        } else if (latest.current.selectedPlacementId !== null) {
          // 빈 배경을 그냥 누르면 선택 해제 (캐릭터는 움직이지 않는다)
          latest.current.onSelect(null);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      applyZoom(e.deltaY > 0 ? 0.88 : 1.14, e.clientX, e.clientY);
    };

    host.addEventListener('pointerdown', onPointerDown);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', onPointerUp);
    host.addEventListener('pointercancel', onPointerUp);
    host.addEventListener('wheel', onWheel, { passive: false });

    // 도크에서 끌어오는 고스트
    ghostDockRef.current = (g) => {
      const pending = latest.current.pendingItemId;
      if (!g) {
        renderGhost(null);
        drawGuide(null, pending);
        return;
      }
      const { lx, ly } = logicalFromClient(g.clientX, g.clientY);
      const preview = computePreviewAt(g.itemId, lx, ly, 0);
      renderGhost(preview);
      drawGuide(preview, g.itemId);
    };

    // ── API (검증·테스트용) ──
    const api: InteriorApi = {
      computePreview(itemId, clientX, clientY, rotation = 0) {
        const { lx, ly } = logicalFromClient(clientX, clientY);
        return computePreviewAt(itemId, lx, ly, rotation);
      },
      cellToClient(x, y, w, h, surface) {
        hostRect = host.getBoundingClientRect();
        let cx: number;
        let cy: number;
        if (surface === 'wall') {
          const wr = wallRect(x, w);
          cx = wr.cx;
          cy = wr.cy;
        } else {
          const rr = regionRect(x, y, w, h);
          cx = rr.cx;
          cy = rr.cy + rr.h * 0.22;
        }
        return { x: hostRect.left + view.ox + cx * view.scale, y: hostRect.top + view.oy + cy * view.scale };
      },
      placementToClient(placementId) {
        const p = latest.current.placements.find((pl) => pl.placementId === placementId);
        if (!p || !p.itemId) return null;
        const item = ITEM_BY_ID[p.itemId];
        hostRect = host.getBoundingClientRect();
        let lx: number;
        let ly: number;
        if (p.surfaceId === 'wall') {
          const wr = wallRect(p.x, item.size.w);
          lx = wr.cx;
          ly = wr.cy;
        } else if (p.surfaceId === 'table') {
          const host = p.hostPlacementId ? latest.current.placements.find((x) => x.placementId === p.hostPlacementId) : undefined;
          const hb = host ? hostBoxFor(host) : null;
          const canvas = getItemArtCanvas(p.itemId, 0);
          if (!hb || !canvas) return null;
          const st = hb.item.surfaceTop!;
          const slot = st.slots[p.tabletopSlot ?? 0] ?? st.slots[0];
          const pos = surfaceTopPoint(st, hb.box, slot.u, slot.v);
          const size = tabletopPropSize(st, hb.box, item, canvas.width / Math.max(1, canvas.height));
          lx = pos.x;
          ly = pos.y - size.h * 0.5;
        } else {
          const fp = footprintOf(item, p.x, p.y, p.rotation);
          const rr = regionRect(p.x, p.y, fp.w, fp.h);
          lx = rr.cx;
          ly = rr.cy + rr.h * 0.15;
        }
        return { x: hostRect.left + view.ox + lx * view.scale, y: hostRect.top + view.oy + ly * view.scale };
      },
      logicalToClient(lx, ly) {
        hostRect = host.getBoundingClientRect();
        return { x: hostRect.left + view.ox + lx * view.scale, y: hostRect.top + view.oy + ly * view.scale };
      },
      getPlayerClientPoint() {
        if (!playerAnim) return null;
        hostRect = host.getBoundingClientRect();
        return { x: hostRect.left + view.ox + playerAnim.x * view.scale, y: hostRect.top + view.oy + (playerAnim.y - 58) * view.scale };
      },
      playerCellToClient(col: number, row: number) {
        hostRect = host.getBoundingClientRect();
        const c = isoPoint(col + 0.5, row + 0.5);
        return { x: hostRect.left + view.ox + c.x * view.scale, y: hostRect.top + view.oy + c.y * view.scale };
      },
      isCellFree(col: number, row: number) {
        if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0 || col >= ROOM.COLS || row >= ROOM.ROWS) return false;
        return !occupancy().floor.has(`${col},${row}`);
      },
      zoomBy(factor: number, clientX?: number, clientY?: number) {
        applyZoom(factor, clientX, clientY);
      },
      resetView() {
        view.zoom = 1;
        view.cx = ROOM.W / 2;
        view.cy = ROOM.H / 2;
        syncView();
      },
      setView(zoom: number, cx: number, cy: number) {
        view.zoom = clampNum(zoom, 1, INTERIOR_MAX_ZOOM);
        view.cx = cx;
        view.cy = cy;
        view.scale = view.baseScale * view.zoom;
        syncView();
      },
      getView() {
        return { ...view };
      },
      getGuideState() {
        return { ...guideState };
      },
      getSnapshot() {
        return {
          placements: latest.current.placements.map((p) => ({
            placementId: p.placementId,
            itemId: p.itemId,
            x: p.x,
            y: p.y,
            rotation: p.rotation,
            surfaceId: p.surfaceId,
            ...(p.hostPlacementId !== undefined ? { hostPlacementId: p.hostPlacementId } : {}),
            ...(p.tabletopSlot !== undefined ? { tabletopSlot: p.tabletopSlot } : {}),
          })),
          player: playerAnim
            ? {
                col: playerAnim.col,
                row: playerAnim.row,
                x: playerAnim.x,
                y: playerAnim.y,
                moving: playerAnim.moving,
                selected: !!latest.current.playerSelected,
                bob: playerView ? Math.round((playerView.cont.y - playerAnim.y) * 100) / 100 : 0,
                reaction: !!playerBubble,
              }
            : null,
          visitor: (() => {
            if (!visitor) return null;
            hostRect = host.getBoundingClientRect();
            const v = visitor;
            const bw = 90 * view.scale;
            const bh = 128 * view.scale;
            const bodyClient: VisitorScreenRect = {
              left: hostRect.left + view.ox + v.x * view.scale - bw / 2,
              top: hostRect.top + view.oy + (v.y - 128) * view.scale,
              width: bw,
              height: bh,
            };
            const bub = v.bubble?.screen;
            return {
              residentId: v.resident.id,
              name: v.resident.name,
              kind: v.kind,
              jobId: v.resident.jobId,
              col: v.col,
              row: v.row,
              slot: [v.slot[0], v.slot[1]] as [number, number],
              x: Math.round(v.x * 10) / 10,
              y: Math.round(v.y * 10) / 10,
              state: v.phase,
              moving: v.moving,
              bodyClient,
              bubble:
                v.bubble && bub
                  ? {
                      text: v.bubble.text,
                      life: v.bubble.life,
                      dur: v.bubble.dur,
                      client: {
                        left: hostRect.left + bub.left,
                        top: hostRect.top + bub.top,
                        width: bub.width,
                        height: bub.height,
                      },
                    }
                  : null,
            };
          })(),
          crew: (() => {
            if (!crew) return null;
            hostRect = host.getBoundingClientRect();
            const cw = 90 * view.scale;
            const chh = 128 * view.scale;
            const bodyClient: VisitorScreenRect = {
              left: hostRect.left + view.ox + crew.x * view.scale - cw / 2,
              top: hostRect.top + view.oy + (crew.y - 128) * view.scale,
              width: cw,
              height: chh,
            };
            const bub = crewBubbleRect;
            return {
              residentId: crew.resident.id,
              name: crew.resident.name,
              col: crew.col,
              row: crew.row,
              x: Math.round(crew.x * 10) / 10,
              y: Math.round(crew.y * 10) / 10,
              bodyClient,
              bubbleText: crewBubbleShown || null,
              bubbleClient: bub
                ? { left: hostRect.left + bub.left, top: hostRect.top + bub.top, width: bub.width, height: bub.height }
                : null,
            };
          })(),
        };
      },
      getCrewClientPoint() {
        if (!crew) return null;
        hostRect = host.getBoundingClientRect();
        return { x: hostRect.left + view.ox + crew.x * view.scale, y: hostRect.top + view.oy + (crew.y - 58) * view.scale };
      },
      forceVisit(residentId) {
        if (visitor) finishVisit();
        visitorCooldown = VISITOR_FIRST_DELAY;
        return startVisit(residentId ?? null);
      },
      endVisit() {
        if (visitor) finishVisit();
      },
      getVisitorSlots() {
        return VISITOR_SPOT_SLOTS;
      },
      hostSlotToClient(hostPlacementId, slot = 0) {
        const hostPl = latest.current.placements.find((p) => p.placementId === hostPlacementId);
        const hb = hostPl ? hostBoxFor(hostPl) : null;
        if (!hostPl || !hb) return null;
        const st = hb.item.surfaceTop!;
        const s = st.slots[slot] ?? st.slots[0];
        if (!s) return null;
        hostRect = host.getBoundingClientRect();
        const pos = surfaceTopPoint(st, hb.box, s.u, s.v);
        return { x: hostRect.left + view.ox + pos.x * view.scale, y: hostRect.top + view.oy + pos.y * view.scale };
      },
      getTabletopTargets() {
        hostRect = host.getBoundingClientRect();
        const out: ReturnType<InteriorApi['getTabletopTargets']> = [];
        for (const hostPl of latest.current.placements) {
          if (hostPl.surfaceId !== 'floor' || !hostPl.itemId) continue;
          const hb = hostBoxFor(hostPl);
          if (!hb) continue;
          const st = hb.item.surfaceTop!;
          out.push({
            placementId: hostPl.placementId,
            itemId: hostPl.itemId,
            slots: st.slots.map((s, index) => {
              const pos = surfaceTopPoint(st, hb.box, s.u, s.v);
              return {
                index,
                u: s.u,
                v: s.v,
                x: hostRect.left + view.ox + pos.x * view.scale,
                y: hostRect.top + view.oy + pos.y * view.scale,
                occupiedBy: tabletopSlotOccupant(latest.current.placements, hostPl.placementId, index)?.placementId ?? null,
              };
            }),
          });
        }
        return out;
      },
    };
    resetViewRef.current = () => {
      view.zoom = 1;
      view.cx = ROOM.W / 2;
      view.cy = ROOM.H / 2;
      syncView();
    };
    bindApiRef.current?.(api);
    (window as unknown as { __MT_INTERIOR__?: InteriorApi }).__MT_INTERIOR__ = api;

    renderItems();
    syncGuideForState();

    let elapsed = 0;
    const stopTick = addTickerFn(app, (dt) => {
      syncView();
      elapsed += dt;
      const t = elapsed;
      const calm = latest.current.reducedMotion;
      // 방문 크루는 주인공 표시와 별개로 언제나 시간이 흐른다
      updateVisitor(dt, t, calm);
      updateCrew();
      // 담당 크루는 자기 자리에서 잔잔히 숨쉬며 손님을 맞이한다
      if (crewView && crew && !calm) {
        const cb = Math.sin(t * 2.2 + 0.7);
        crewView.cont.position.set(crew.x, crew.y - 1 - cb * 1.0);
        crewView.body.scale.set(crew.facing, 1 + cb * 0.014);
        crewView.shadow.position.set(0, 4 + cb);
      }
      if (!playerView || !playerAnim) return;
      const pv = playerView;
      if (playerAnim.moving) {
        // 바닥 칸으로 짧은 포물선을 그리며 통통 튀어 걸어간다 (약 0.35초)
        playerAnim.t += dt;
        const k = Math.min(1, playerAnim.t / playerAnim.dur);
        const nx = playerAnim.fromX + (playerAnim.toX - playerAnim.fromX) * k;
        const ny = playerAnim.fromY + (playerAnim.toY - playerAnim.fromY) * k;
        const hop = Math.sin(Math.PI * k) * 15;
        playerAnim.x = nx;
        playerAnim.y = ny;
        pv.cont.position.set(nx, ny - hop);
        pv.body.scale.set(playerAnim.facing, 1 + Math.sin(Math.PI * k) * 0.05);
        pv.body.rotation = Math.sin(playerAnim.t * 26) * 0.045 * playerAnim.facing;
        pv.shadow.position.set(0, 3 + hop);
        pv.shadow.scale.set(1 - hop * 0.012);
        pv.shadow.alpha = 0.8 - hop * 0.015;
        if (k >= 1) {
          pv.cont.position.set(nx, ny);
          pv.body.scale.set(playerAnim.facing, 1);
          pv.body.rotation = 0;
          pv.shadow.position.set(0, 3);
          pv.shadow.scale.set(1);
          pv.shadow.alpha = 0.8;
          // 경로의 다음 칸으로 계속 걷는다 (그 사이 가구·방문 크루가 놓인 칸은 건너뛴다)
          const blocked = occupiedFloorForPlayer();
          let nextCell = playerAnim.path.shift();
          while (nextCell && blocked.has(`${nextCell.col},${nextCell.row}`)) nextCell = playerAnim.path.shift();
          if (nextCell) {
            stepPlayerTo(nextCell);
          } else {
            playerAnim.moving = false;
            latest.current.onRequestPlayerPos(playerAnim.col, playerAnim.row);
            // 위치 저장 → 화면 다시 그리기가 끝난 뒤에 가구 옆 반응 말풍선을 띄운다(다시 그리기에 지워지지 않게)
            const arrivedCol = playerAnim.col;
            const arrivedRow = playerAnim.row;
            window.setTimeout(() => {
              if (!calm && playerAnim && !playerAnim.moving && playerAnim.col === arrivedCol && playerAnim.row === arrivedRow && isNextToFurniture(arrivedCol, arrivedRow)) triggerPlayerReaction();
            }, 70);
            playerReactTimer = 7 + Math.random() * 4;
          }
        }
      } else if (!calm) {
        // 잔잔한 대기 호흡 — 1~2px 둥실 + 그림자 미세 연동
        const breathe = Math.sin(t * 2.2 + 0.6);
        pv.body.scale.set(playerAnim.facing, 1 + breathe * 0.014);
        pv.cont.position.set(playerAnim.x, playerAnim.y - 1.1 - breathe * 1.1);
        pv.body.rotation = 0;
        pv.shadow.position.set(0, 3 + 1.1 + breathe * 1.1);
        pv.shadow.scale.set(1 - breathe * 0.006);
        pv.shadow.alpha = 0.8 - breathe * 0.02;
        playerReactTimer -= dt;
        if (playerReactTimer <= 0) {
          if (isNextToFurniture(playerAnim.col, playerAnim.row)) triggerPlayerReaction();
          playerReactTimer = 8 + Math.random() * 5;
        }
      } else {
        pv.cont.position.set(playerAnim.x, playerAnim.y);
        pv.body.scale.set(playerAnim.facing, 1);
        pv.body.rotation = 0;
        pv.shadow.position.set(0, 3);
        pv.shadow.scale.set(1);
        pv.shadow.alpha = 0.8;
      }
      // 가구 옆 반응 말풍선 — 잊시 떠올랐다가 끝부분에 사라짐
      if (playerBubble) {
        playerBubble.life -= dt;
        const k = 1 - playerBubble.life / playerBubble.dur;
        playerBubble.sprite.position.set(playerBubble.x, playerBubble.y - 128 - k * 16);
        const fade = k < 0.72 ? 1 : Math.max(0, 1 - (k - 0.72) / 0.28);
        playerBubble.sprite.alpha = Math.min(1, k * 7) * fade * 0.95;
        const sc = 0.86 + Math.sin(Math.min(1, k * 3) * Math.PI * 0.5) * 0.14;
        playerBubble.sprite.scale.set(sc * 0.5, sc * 0.5);
        if (playerBubble.life <= 0) {
          if (playerBubble.sprite.parent) playerBubble.sprite.parent.removeChild(playerBubble.sprite);
          playerBubble.sprite.destroy();
          playerBubble = null;
        }
      }
    });

    const onResize = () => {
      hostRect = host.getBoundingClientRect();
      syncView();
    };
    window.addEventListener('resize', onResize);

    return () => {
      stopTick();
      window.removeEventListener('resize', onResize);
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', onPointerUp);
      host.removeEventListener('wheel', onWheel);
      bindApiRef.current?.(null);
      if ((window as unknown as { __MT_INTERIOR__?: InteriorApi }).__MT_INTERIOR__ === api) {
        delete (window as unknown as { __MT_INTERIOR__?: InteriorApi }).__MT_INTERIOR__;
      }
    };
  });

  return <div ref={hostRef} className="pixi-host interior-canvas" data-testid="interior-canvas" />;
}

function tracePolyGfx(g: Graphics, pts: Array<{ x: number; y: number }>, color: number, fillAlpha: number): void {
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.closePath();
  g.fill({ color, alpha: fillAlpha });
}

function wallCellPoly(c: number): Array<{ x: number; y: number }> {
  const a = isoPoint(c, 0);
  const b = isoPoint(c + 1, 0);
  const up = ROOM.WALL_H - ROOM.BASEBOARD;
  const down = ROOM.BASEBOARD;
  return [
    { x: a.x, y: a.y - down },
    { x: b.x, y: b.y - down },
    { x: b.x, y: b.y - up },
    { x: a.x, y: a.y - up },
  ];
}

function wallItemQuad(x: number, w: number): Array<{ x: number; y: number }> {
  const a = isoPoint(x, 0);
  const b = isoPoint(x + w, 0);
  return [
    { x: a.x, y: a.y - ROOM.BASEBOARD },
    { x: b.x, y: b.y - ROOM.BASEBOARD },
    { x: b.x, y: b.y - ROOM.WALL_H + 4 },
    { x: a.x, y: a.y - ROOM.WALL_H + 4 },
  ];
}
