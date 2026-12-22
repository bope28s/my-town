import { useEffect, useRef } from 'react';
import type { Application, Container } from 'pixi.js';
import { usePixiApp, addTickerFn, Graphics, makeLayer, texFromCanvas, texFromImage, Sprite } from './kit';
import type { Building, GameData, ItemDefinition, Placement, Rotation, SurfaceId } from '../domain/types';
import { ITEM_BY_ID, JOB_DISPLAY_ITEM } from '../data/catalog';
import { ROOM_COLS, ROOM_ROWS } from '../data/baker';
import { canPlace, footprintOf } from '../domain/logic';
import { getItemArtCanvas, wallpaperColors, floorColors } from '../render/items';
import { renderWorkTransparentCanvas, workPayloadOf } from '../render/works';
import type { Work } from '../domain/types';
import { getImage, assetSize } from '../assets';
import { getResidentSprite } from '../render/resident';
import { sound } from '../audio/sound';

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
}

export interface GuideState {
  active: boolean;
  mode: 'idle' | 'grid' | 'target';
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
  getView(): { scale: number; ox: number; oy: number; vw: number; vh: number };
  getGuideState(): GuideState;
  getSnapshot(): { placements: Array<{ placementId: string; itemId: string | null; x: number; y: number; rotation: Rotation; surfaceId: SurfaceId }> };
}

interface Props {
  data: GameData;
  building: Building;
  placements: Placement[];
  selectedPlacementId: string | null;
  pendingItemId: string | null;
  dragGhost: { itemId: string; clientX: number; clientY: number } | null;
  reducedMotion: boolean;
  onSelect: (placementId: string | null) => void;
  onRequestMove: (placementId: string, x: number, y: number) => void;
  onRequestAdd: (preview: PreviewState) => void;
  bindApi?: (api: InteriorApi | null) => void;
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

// ── 아이템 표시 크기 계산 ─────────────────────────────────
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
  const rr = regionRect(p.x, p.y, fp.w, fp.h);
  if (item.layer === 'ground') {
    return { cx: rr.cx, bottom: rr.bottom, w: rr.w * 1.04, h: rr.h * 1.04, rr };
  }
  const aspect = canvas.width / Math.max(1, canvas.height);
  const targetH = 118 + (fp.w - 1) * 15 + (fp.h - 1) * 20;
  const maxW = rr.w * 1.02;
  let h = targetH;
  let w = h * aspect;
  if (w > maxW) {
    w = maxW;
    h = w / aspect;
  }
  return { cx: rr.cx, bottom: rr.bottom + 4, w, h, rr };
}

export default function InteriorScene({
  data,
  building,
  placements,
  selectedPlacementId,
  pendingItemId,
  dragGhost,
  reducedMotion,
  onSelect,
  onRequestMove,
  onRequestAdd,
  bindApi,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ data, building, placements, selectedPlacementId, pendingItemId, dragGhost, reducedMotion, onSelect, onRequestMove, onRequestAdd });
  latest.current = { data, building, placements, selectedPlacementId, pendingItemId, dragGhost, reducedMotion, onSelect, onRequestMove, onRequestAdd };
  const rerenderRef = useRef<(() => void) | null>(null);
  const ghostDockRef = useRef<((g: Props['dragGhost']) => void) | null>(null);
  const guideSyncRef = useRef<(() => void) | null>(null);
  const bindApiRef = useRef(bindApi);
  bindApiRef.current = bindApi;

  const key = placements.map((p) => `${p.placementId}:${p.itemId}:${p.x},${p.y},${p.rotation},${p.surfaceId}`).join('|');
  const displayKey = (building.displayedWorkIds ?? [])
    .map((id) => {
      const w = data.works.find((x) => x.id === id);
      return `${id}:${w ? `${w.jobId}:${w.updatedAt ?? 0}` : 'missing'}`;
    })
    .join('|');
  useEffect(() => {
    rerenderRef.current?.();
  }, [key, displayKey, selectedPlacementId, building.interiorLayout.wallpaper, building.interiorLayout.floor, pendingItemId]);
  useEffect(() => {
    guideSyncRef.current?.();
  }, [pendingItemId]);
  useEffect(() => {
    ghostDockRef.current?.(dragGhost);
  }, [dragGhost]);

  useEffect(() => {
    return () => bindApiRef.current?.(null);
  }, []);

  usePixiApp(hostRef, (app: Application, host: HTMLDivElement) => {
    let hostRect = host.getBoundingClientRect();
    const view = { vw: app.screen.width, vh: app.screen.height, scale: 1, ox: 0, oy: 0 };

    const stageRoot = makeLayer('room-root');
    app.stage.addChild(stageRoot);

    // ── 방 배경(깨끗한 2:1 아이소메트릭 빈 방 셸) ──
    if (assetSize('room/room-shell.jpg').w > 1) {
      const roomSprite = new Sprite(texFromImage(getImage('room/room-shell.jpg') as HTMLImageElement));
      roomSprite.width = ROOM.W;
      roomSprite.height = ROOM.H;
      stageRoot.addChild(roomSprite);
    }

    const themeLayer = makeLayer('theme-overlay');
    stageRoot.addChild(themeLayer);
    let themeSprite: Sprite | null = null;
    let currentWall = '';
    let currentFloor = '';
    const refreshTheme = () => {
      const b = latest.current.building;
      if (b.interiorLayout.wallpaper === currentWall && b.interiorLayout.floor === currentFloor) return;
      currentWall = b.interiorLayout.wallpaper;
      currentFloor = b.interiorLayout.floor;
      if (themeSprite) {
        themeLayer.removeChild(themeSprite);
        themeSprite.destroy();
        themeSprite = null;
      }
      const overlay = getThemeOverlay(currentWall, currentFloor);
      if (overlay) {
        themeSprite = new Sprite(texFromCanvas(overlay));
        themeSprite.width = ROOM.W;
        themeSprite.height = ROOM.H;
        themeLayer.addChild(themeSprite);
      }
    };
    refreshTheme();

    const itemsLayer = makeLayer('items');
    const guideLayer = makeLayer('placement-guide');
    const ghostLayer = makeLayer('ghost');
    stageRoot.addChild(itemsLayer, guideLayer, ghostLayer);

    // 격자 하이라이트 그래픽
    const guideGfx = new Graphics();
    guideLayer.addChild(guideGfx);

    const syncView = () => {
      view.vw = app.screen.width;
      view.vh = app.screen.height;
      view.scale = Math.min(view.vw / (ROOM.W + 16), view.vh / (ROOM.H + 6));
      view.ox = (view.vw - ROOM.W * view.scale) / 2;
      view.oy = (view.vh - ROOM.H * view.scale) / 2;
      stageRoot.scale.set(view.scale);
      stageRoot.position.set(view.ox, view.oy);
    };
    syncView();

    const logicalFromClient = (clientX: number, clientY: number) => {
      hostRect = host.getBoundingClientRect();
      return {
        lx: (clientX - hostRect.left - view.ox) / view.scale,
        ly: (clientY - hostRect.top - view.oy) / view.scale,
      };
    };

    const computePreviewAt = (itemId: string, lx: number, ly: number, rotation: Rotation = 0, existing?: Placement): PreviewState => {
      const item = ITEM_BY_ID[itemId];
      const d = latest.current.data;
      const buildingId = latest.current.building.id;
      if (!item) {
        return { itemId, x: 0, y: 0, rotation, surface: 'floor', valid: false, reason: 'no_item' };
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
        } else if (item.blocks) {
          const fp = footprintOf(item, p.x, p.y, p.rotation);
          for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) floor.add(`${p.x + dx},${p.y + dy}`);
        }
      }
      return { floor, wall };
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
      guideState = { active: true, mode, placing, targetValid: preview ? preview.valid : null, green, red, targetGreen, targetRed };
    };

    // ── 배치된 아이템 그리기 ──
    const bottomOf = (p: Placement): number => {
      const item = p.itemId ? ITEM_BY_ID[p.itemId] : null;
      if (!item) return 0;
      if (p.surfaceId === 'wall') return -1000;
      const fp = footprintOf(item, p.x, p.y, p.rotation);
      return regionRect(p.x, p.y, fp.w, fp.h).bottom;
    };

    const shadowTex = texFromCanvas(getContactShadowCanvas());

    const renderItems = () => {
      refreshTheme();
      itemsLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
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
      for (const p of list) {
        if (!p.itemId) continue;
        const item = ITEM_BY_ID[p.itemId];
        const canvas = getItemArtCanvas(p.itemId, p.rotation);
        if (!item || !canvas) continue;
        const isSelected = p.placementId === selectedId;
        const cont = makeLayer('pl-' + p.placementId);
        const m = itemMetrics(p, item, canvas);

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
        built.push({ cont, z: m.rr.bottom, px: p.x });
      }
      // 내 캐릭터 — 가게 바닥의 가구와 겹치지 않는 자연스러운 자리에 서 있게 한다 (기존 캐릭터 합성 렌더러 재사용)
      const playerResident = latest.current.data.residents.find((r) => !r.isGuide) ?? latest.current.data.residents[0];
      if (playerResident) {
        const occ = occupancy().floor;
        // 방 가운데~뒤쪽의 트인 바닥 칸부터 골라 첫 자유 칸에 선다
        const SPOT_PREF: Array<[number, number]> = [
          [4, 1], [3, 1], [5, 1], [4, 2], [3, 2], [5, 2], [2, 1], [6, 1],
          [4, 4], [3, 4], [5, 4], [2, 4], [6, 4], [1, 1], [7, 1], [2, 2], [6, 2],
          [8, 1], [8, 2], [8, 4], [1, 4], [7, 4], [0, 3], [8, 3],
        ];
        let spot = SPOT_PREF.find(([c, r]) => c >= 0 && c < ROOM.COLS && r >= 0 && r < ROOM.ROWS && !occ.has(`${c},${r}`));
        if (!spot) {
          for (let r = 0; r < ROOM.ROWS && !spot; r++) {
            for (let c = 0; c < ROOM.COLS && !spot; c++) if (!occ.has(`${c},${r}`)) spot = [c, r];
          }
        }
        if (spot) {
          const feet = isoPoint(spot[0] + 0.5, spot[1] + 0.5);
          const cont = makeLayer('resident-player');
          const pShadow = new Sprite(shadowTex);
          pShadow.anchor.set(0.5, 0.5);
          pShadow.width = 58;
          pShadow.height = 29;
          pShadow.position.set(feet.x, feet.y + 3);
          pShadow.alpha = 0.8;
          cont.addChild(pShadow);
          const rs = getResidentSprite(playerResident.appearance, false);
          const pSp = new Sprite(texFromCanvas(rs.canvas));
          pSp.anchor.set(0.5, 1);
          const ph = 128;
          pSp.height = ph;
          pSp.width = ph * (rs.canvas.width / Math.max(1, rs.canvas.height));
          pSp.position.set(feet.x, feet.y + 5);
          cont.addChild(pSp);
          built.push({ cont, z: feet.y + 4, px: spot[0] + 0.5 });
        }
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
      const gKey = `${preview.itemId}|${preview.x}|${preview.y}|${preview.rotation}|${preview.surface}|${preview.valid}`;
      if (gKey === currentGhostKey) return;
      currentGhostKey = gKey;
      ghostGfx.clear();
      ghostSpriteHolder.removeChildren().forEach((c) => c.destroy({ children: true }));

      const color = preview.valid ? 0x6f9d67 : 0xcf7c78;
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
      } else {
        drawGuide(null, null);
      }
    };
    guideSyncRef.current = syncGuideForState;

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

    const findPlacementAt = (lx: number, ly: number): Placement | null => {
      const list = latest.current.placements;
      const withZ = list
        .filter((p) => p.itemId && ITEM_BY_ID[p.itemId])
        .map((p) => ({ p, z: bottomOf(p) }))
        .sort((a, b) => b.z - a.z);
      // 1차: 바닥 칸(발밑 영역)을 정확히 눌렀으면 그 가구를 먼저 고른다 (러그는 맨 뒤)
      for (const pass of [0, 1]) {
        for (const { p } of withZ) {
          const item = ITEM_BY_ID[p.itemId!];
          const isGround = p.surfaceId !== 'wall' && item.layer === 'ground';
          if ((pass === 0 && isGround) || (pass === 1 && !isGround)) continue;
          if (p.surfaceId === 'wall') {
            const wr = wallRect(p.x, item.size.w);
            if (lx >= wr.x - 4 && lx <= wr.x + wr.w + 4 && ly >= wr.y - 4 && ly <= wr.y + wr.h + 4) return p;
          } else {
            const fp = footprintOf(item, p.x, p.y, p.rotation);
            const cell = cellAtLogical(lx, ly);
            if (cell.surface === 'floor' && cell.col >= p.x && cell.col < p.x + fp.w && cell.row >= p.y && cell.row < p.y + fp.h) return p;
          }
        }
      }
      // 2차: 입체 스프라이트 영역
      for (const { p } of withZ) {
        const item = ITEM_BY_ID[p.itemId!];
        if (p.surfaceId === 'wall') continue;
        const canvas = getItemArtCanvas(p.itemId!, p.rotation);
        if (!canvas) continue;
        const m = itemMetrics(p, item, canvas);
        if (item.layer === 'ground') {
          if (lx >= m.rr.x && lx <= m.rr.x + m.rr.w && ly >= m.rr.y && ly <= m.rr.y + m.rr.h) return p;
        } else {
          const top = m.bottom - m.h + 10;
          const bottom = m.bottom + 8;
          if (lx >= m.cx - m.w / 2 - 4 && lx <= m.cx + m.w / 2 + 4 && ly >= top && ly <= bottom) return p;
        }
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== undefined && e.button !== 0) return;
      hostRect = host.getBoundingClientRect();
      const { lx, ly } = logicalFromClient(e.clientX, e.clientY);
      tapStart = { x: e.clientX, y: e.clientY, moved: false, pointerId: e.pointerId };
      try {
        host.setPointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
      const hit = findPlacementAt(lx, ly);
      if (hit && hit.itemId) {
        const cell = cellAtLogical(lx, ly);
        let grabOffsetX = 0;
        let grabOffsetY = 0;
        if (hit.surfaceId === 'wall') {
          grabOffsetX = cell.col - hit.x;
        } else if (cell.surface === 'floor') {
          grabOffsetX = cell.col - hit.x;
          grabOffsetY = cell.row - hit.y;
        }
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
        if (latest.current.selectedPlacementId !== hit.placementId) {
          latest.current.onSelect(hit.placementId);
          sound.play('tap');
        }
      } else if (latest.current.selectedPlacementId !== null) {
        latest.current.onSelect(null);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!tapStart || tapStart.pointerId !== e.pointerId) return;
      const dx = e.clientX - tapStart.x;
      const dy = e.clientY - tapStart.y;
      if (!tapStart.moved && Math.hypot(dx, dy) > 6) tapStart.moved = true;
      if (!tapStart.moved) return;

      if (pendingDrag && !dragState) {
        dragState = { ...pendingDrag, preview: null, lastSnapKey: '' };
        pendingDrag = null;
      }
      if (!dragState) return;
      hostRect = host.getBoundingClientRect();
      const { lx, ly } = logicalFromClient(e.clientX, e.clientY);
      const item = ITEM_BY_ID[dragState.itemId];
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
      if (!tapStart || tapStart.pointerId !== e.pointerId) return;
      const wasMoved = tapStart.moved;
      const ds = dragState;
      dragState = null;
      pendingDrag = null;
      tapStart = null;
      renderGhost(null);
      const pending = latest.current.pendingItemId;
      drawGuide(null, pending);

      if (ds && wasMoved) {
        if (ds.preview && ds.preview.valid) {
          sound.play('place');
          latest.current.onRequestMove(ds.placementId, ds.preview.x, ds.preview.y);
        } else {
          sound.play('softError');
          latest.current.onSelect(ds.placementId);
        }
        return;
      }

      if (!wasMoved && !ds) {
        if (pending) {
          hostRect = host.getBoundingClientRect();
          const { lx, ly } = logicalFromClient(e.clientX, e.clientY);
          const cell = cellAtLogical(lx, ly);
          if (cell.surface !== 'outside') {
            const preview = computePreviewAt(pending, lx, ly, 0);
            latest.current.onRequestAdd(preview);
          }
        }
      }
    };

    host.addEventListener('pointerdown', onPointerDown);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', onPointerUp);
    host.addEventListener('pointercancel', onPointerUp);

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
      getView() {
        return { ...view };
      },
      getGuideState() {
        return { ...guideState };
      },
      getSnapshot() {
        return {
          placements: latest.current.placements.map((p) => ({ placementId: p.placementId, itemId: p.itemId, x: p.x, y: p.y, rotation: p.rotation, surfaceId: p.surfaceId })),
        };
      },
    };
    bindApiRef.current?.(api);
    (window as unknown as { __MT_INTERIOR__?: InteriorApi }).__MT_INTERIOR__ = api;

    renderItems();
    syncGuideForState();

    const stopTick = addTickerFn(app, () => {
      syncView();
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
