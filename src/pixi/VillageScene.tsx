import { useEffect, useRef } from 'react';
import type { Application, Container, Texture } from 'pixi.js';
import { usePixiApp, canvasSprite, addTickerFn, Graphics, makeLayer, texFromCanvas, texFromImage, Sprite } from './kit';
import type { Building, GameData, JobId } from '../domain/types';
import { JOB_BY_ID, JOBS, OPEN_JOBS, VILLAGE_PLOT_IDS, type JobDefinition } from '../data/jobs';
import {
  VILLAGE_W,
  VILLAGE_H,
  VILLAGE_BG_TOP,
  PLOT_LAYOUT,
  PLAZA_WALK,
  TOTO_PATH,
  PLAYER_HOME,
  FOCUS,
  focusRectForPlots,
  buildGuideLines,
  makeGuideResidents,
  type PlotDef,
} from '../data/npc';
import {
  getShopSprite,
  getShopSignOverlay,
  getPlotSprite,
  getPlotLabelSprite,
  getPlotBadgeSprite,
  getEmptyPlotBadgeSprite,
  getEmptyPlotLabelSprite,
  getLayoutPillSprite,
  getBubbleSprite,
  jobAccent,
  SHOP_SPRITE,
  PLOT_SPRITE,
  BODY_FONT,
  BAKERY_SCALE,
  PLOT_SCALE,
  TEX_DPR,
} from '../render/village';
import { getResidentGroundShadow, getResidentSprite } from '../render/resident';
import { playerJobIdOf, isFirstOrderDone } from '../domain/firstJob';
import { makeSurface, rrPath } from '../render/canvas';
import { getImage, assetSize } from '../assets';
import { sound } from '../audio/sound';

/** 빈 부지 밑판(마름모) 중심은 스프라이트 기준점(def.y)보다 50px 위 — 선택 링·배지·이름표 오프셋 */
export const PLOT_RING_OFFSET_Y = 50;
export const PLOT_RING_RX = 82;
export const PLOT_RING_RY = 40;
export const PLOT_BADGE_OFFSET_Y = 162;
export const PLOT_LABEL_OFFSET_Y = 8;
/** 지도 배경이 월드 y=0 위로 펌쳐 놓은 윗 여유 — 가게 지붕(최대 y≈-263)이 지도 밖으로 나가지 않는다 */
export const VILLAGE_TOP_OVERHANG = VILLAGE_BG_TOP;
/** 주민 키 — 480×680 캔버스(DPR 2, 240×340 논리)를 약 142 논리 px(사람 키 약 128)로 그린다 */
export const RESIDENT_DPR = 4.8;

export interface VillageApi {
  zoomBy(factor: number): void;
  /** 전체 보기 (마을 전체가 한 화면에) */
  resetView(): void;
  /** 기본 줌인(포커스) 보기로 */
  focusView(): void;
  logicalToClient(lx: number, ly: number): { x: number; y: number } | null;
  getBakeryClientPoint(): { x: number; y: number } | null;
  getBuildingClientPoint(jobId: string): { x: number; y: number } | null;
  /** 해당 가게 건물이 화면 가운데 오도록 카메라를 옮긴다 */
  focusBuilding(jobId: string): void;
  getPlotClientPoint(plotId: string): { x: number; y: number } | null;
  selectPlot(plotId: string | null): void;
  /** 건물 옮기기 모드에서 고른 가게(없으면 null) — 하이라이트·스냅삿에 즉시 반영 */
  setLayoutSelection(jobId: JobId | null): void;
  showNpcBubble(who: 'mina' | 'toto' | 'player', text?: string): void;
  getSnapshot(): {
    view: {
      scale: number;
      fitScale: number;
      focusScale: number;
      z: number;
      ox: number;
      oy: number;
      vw: number;
      vh: number;
      cx: number;
      cy: number;
      whole: boolean;
    };
    guides: Record<'mina' | 'toto' | 'player', { x: number; y: number; bubble: string | null; tagFlip?: number; bob?: number }>;
    bakery: { x: number; y: number } | null;
    bakerySignText?: string;
    buildings?: Array<{ jobId: JobId; plotId: string; x: number; y: number; signText: string }>;
    depthOrder?: string[];
    layout?: { active: boolean; selectedJobId: JobId | null; movablePlotIds: string[] };
    plots: {
      selected: string | null;
      labelsVisible: string[];
      badgesVisible?: string[];
      badgePoints?: Array<{ plotId: string; x: number; y: number }>;
      points?: Array<{ plotId: string; x: number; y: number }>;
      count: number;
    };
  };
}

interface Props {
  data: GameData;
  reducedMotion: boolean;
  /** 건물 옮기기(마을 꾸미기) 모드 — 누르는 방식으로 가게를 빈 부지로 옮기거나 자리를 바꾼다 */
  layoutMode?: boolean;
  onEnterBuilding: (jobId: JobId) => void;
  onPlotTap: (job: JobDefinition) => void;
  onNpcTalk: (name: string, text: string) => void;
  onMoveBuilding?: (jobId: JobId, plotId: string) => void;
  onEmptyPlotTap?: (plotId: string) => void;
  bindApi?: (api: VillageApi | null) => void;
}

function makeNameTag(name: string, color: string): HTMLCanvasElement {
  const w = Math.max(54, name.length * 15.5 + 24);
  const h = 28;
  const { canvas, ctx } = makeSurface(w, h, 2);
  ctx.save();
  ctx.shadowColor = 'rgba(85,75,69,0.16)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1.5;
  rrPath(ctx, 2, 2, w - 4, h - 8, 10);
  ctx.fillStyle = 'rgba(250, 245, 234, 0.97)';
  ctx.fill();
  ctx.restore();
  rrPath(ctx, 2, 2, w - 4, h - 8, 10);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.font = `15px ${BODY_FONT}`;
  ctx.fillStyle = '#554B45';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, w / 2, h / 2 - 2);
  return canvas;
}

export default function VillageScene({ data, reducedMotion, layoutMode = false, onEnterBuilding, onPlotTap, onNpcTalk, onMoveBuilding, onEmptyPlotTap, bindApi }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ data, reducedMotion, layoutMode, onEnterBuilding, onPlotTap, onNpcTalk, onMoveBuilding, onEmptyPlotTap });
  latest.current = { data, reducedMotion, layoutMode, onEnterBuilding, onPlotTap, onNpcTalk, onMoveBuilding, onEmptyPlotTap };
  const bindApiRef = useRef(bindApi);
  bindApiRef.current = bindApi;
  const signSyncRef = useRef<(() => void) | null>(null);
  const rebuildRef = useRef<(() => void) | null>(null);
  const selectionSyncRef = useRef<(() => void) | null>(null);
  const signKey = data.buildings.map((b) => `${b.id}:${b.customName ?? ''}:${b.facade.signText}`).join('|');
  // 가게가 다른 부지로 옮겨지면(동적 plotAssignments) 월드 그림을 부지 배치대로 다시 만든다
  const plotsKey = data.buildings.map((b) => `${b.id}:${b.plotId}`).join('|');

  // 가게 이름이 바뀌면 마을 간판·이름표를 즉시 다시 그린다
  useEffect(() => {
    signSyncRef.current?.();
  }, [signKey]);

  useEffect(() => {
    rebuildRef.current?.();
  }, [plotsKey]);

  useEffect(() => {
    selectionSyncRef.current?.();
  }, [layoutMode]);

  useEffect(() => {
    return () => bindApiRef.current?.(null);
  }, []);

  usePixiApp(hostRef, (app: Application, host: HTMLDivElement) => {
    const d0 = latest.current.data;
    const world = makeLayer('world');
    app.stage.addChild(world);

    // ── 마을 월드 배경 (2400×1600 넓은 초원 디오라마 + 위쪽 300px 연장부 = 2400×1900) ──
    const groundLayer = makeLayer('ground');
    world.addChild(groundLayer);
    if (assetSize('img/village-bg.jpg').w > 1) {
      const bgTex = texFromImage(getImage('img/village-bg.jpg') as HTMLImageElement);
      const bg = new Sprite(bgTex);
      bg.width = VILLAGE_W;
      bg.height = VILLAGE_H + VILLAGE_BG_TOP;
      bg.position.set(0, -VILLAGE_BG_TOP);
      groundLayer.addChild(bg);
    }

    // ── 빈 부지 표지판 · 건물 · 주민을 한 깊이 레이어에 넣어 앞뒤(Y-sort)를 맞춘다 ──
    const depthLayer = makeLayer('depth-sorted');
    depthLayer.sortableChildren = true;
    world.addChild(depthLayer);
    const plotLabelLayer = makeLayer('plot-labels');
    // 주민 이름표는 부지 배지(2~4챕터 배지)보다 위 레이어에 그린다 — 토토가 4챕터 배지 앞을 지날 때 이름표가 배지 뒤로 숨지 않는다
    const actorTagLayer = makeLayer('actor-tags');
    const bubbleLayer = makeLayer('bubbles');
    world.addChild(plotLabelLayer, actorTagLayer, bubbleLayer);
    // 간판 오버레이 레이어: 이웃 가게(꽃집↔동물병원)가 겹쳐도 간판 글씨가 가리지 않도록 건물들 위에 한 번 더 그린다
    const signLayer = makeLayer('shop-signs');
    world.addChild(signLayer);

    // ── 동적 부지·건물 뷰 (plotAssignments 를 그대로 따라그린다) ──────────
    interface PlotView {
      plotId: string;
      def: PlotDef;
      futureJob: JobDefinition | null;
      sprite: Sprite;
      badge: Sprite;
      label: Sprite;
      ring: Graphics;
      targetRing: Graphics;
      targetPill: Sprite;
    }
    interface BuildingView {
      building: Building;
      def: PlotDef;
      jobId: JobId;
      sprite: Sprite;
      sign: Sprite;
      baseY: number;
      phase: number;
      layoutRing: Graphics;
      layoutPill: Sprite;
    }
    // 2~4챕터 미오픈 직업의 기본 부지(고정) — 그 부지가 비어 있을 때만 "곧 열릴 자리" 표식을 띄운다
    const FUTURE_JOB_BY_PLOT: Record<string, JobDefinition> = {};
    for (const job of JOBS) {
      if (OPEN_JOBS.some((j) => j.id === job.id)) continue;
      FUTURE_JOB_BY_PLOT[job.plotId] = job;
    }

    let plotViews: PlotView[] = [];
    let buildingViews: BuildingView[] = [];
    let dynSprites: Container[] = [];
    // 첫 안내 링은 플레이어가 처음 고른 직업의 가게에 띄운다 (제빵사 고정 X)
    const pulseRingJobId: JobId = playerJobIdOf(d0);
    let pulseRing: Graphics | null = null;
    let bakeryPos: { x: number; y: number } | null = null;
    const buildingById = new Map<string, Sprite>();
    const signOverlayById = new Map<string, Sprite>();
    let selectedPlot: string | null = null;
    let selectedShopJobId: JobId | null = null;

    /** 건물 옮기기 모드·부지 선택 상태를 화면에 반영한다 */
    const syncSelectionVisuals = () => {
      const active = !!latest.current.layoutMode;
      if (!active) selectedShopJobId = null;
      for (const v of plotViews) {
        const sel = !active && v.plotId === selectedPlot;
        v.label.visible = sel;
        v.ring.visible = sel;
        const canTarget = active && !!selectedShopJobId;
        v.targetRing.visible = canTarget;
        v.targetPill.visible = canTarget;
        v.badge.visible = !active;
      }
      for (const b of buildingViews) {
        b.layoutRing.visible = active;
        b.layoutRing.alpha = active ? (b.jobId === selectedShopJobId ? 1 : 0.42) : 0;
        b.layoutPill.visible = active && b.jobId === selectedShopJobId;
      }
    };

    /** 현재 buildings 의 plotId 대로 빈 부지 표지판·배지·건물·간판·그림자·하이라이트를 모두 다시 만든다 */
    const rebuildWorldObjects = () => {
      for (const c of dynSprites) {
        if (c.parent) c.parent.removeChild(c);
        c.destroy({ children: true });
      }
      dynSprites = [];
      plotViews = [];
      buildingViews = [];
      buildingById.clear();
      signOverlayById.clear();
      pulseRing = null;
      bakeryPos = null;

      const data = latest.current.data;
      const buildingByPlot = new Map<string, Building>();
      for (const b of data.buildings) buildingByPlot.set(b.plotId, b);

      // 1) 빈 부지(건물이 없는 부지) — 표지판 + 배지/이름표 + 옮기기 대상 하이라이트
      for (const pid of VILLAGE_PLOT_IDS) {
        const def = PLOT_LAYOUT[pid];
        if (!def) continue;
        if (buildingByPlot.has(pid)) continue;
        const futureJob = FUTURE_JOB_BY_PLOT[pid] ?? null;
        const accent = futureJob ? jobAccent(futureJob.id) : '#A8BCA1';
        // plot.png 의 마름모 밑판은 스프라이트 기준점(앞 모서리, GROUND_Y) 위 50px 지점이 중심이다 → 링을 밑판 중심에 맞춘다
        const ring = new Graphics();
        ring.ellipse(def.x, def.y - PLOT_RING_OFFSET_Y, PLOT_RING_RX, PLOT_RING_RY).fill({ color: accent, alpha: 0.16 });
        ring.ellipse(def.x, def.y - PLOT_RING_OFFSET_Y, PLOT_RING_RX, PLOT_RING_RY).stroke({ width: 3, color: accent, alpha: 0.9 });
        ring.visible = false;
        groundLayer.addChild(ring);

        const sp = canvasSprite(getPlotSprite(futureJob ?? undefined), 2);
        sp.anchor.set(0.5, PLOT_SPRITE.GROUND_Y / PLOT_SPRITE.H);
        sp.scale.set(PLOT_SCALE / TEX_DPR);
        sp.position.set(def.x, def.y);
        sp.zIndex = def.y;
        sp.label = `plot-${pid}`;
        depthLayer.addChild(sp);

        // 항상 보이는 작은 직업 상징 + 해금 조건 배지 (2~4챕터 예정 부지) / 일반 빈터는 「빈터」 표식
        const badge = canvasSprite(futureJob ? getPlotBadgeSprite(futureJob) : getEmptyPlotBadgeSprite(), 2);
        badge.anchor.set(0.5, 0.5);
        badge.scale.set(0.86 / TEX_DPR);
        badge.position.set(def.x, def.y - PLOT_BADGE_OFFSET_Y);
        plotLabelLayer.addChild(badge);

        const label = canvasSprite(futureJob ? getPlotLabelSprite(futureJob) : getEmptyPlotLabelSprite(), 2);
        label.anchor.set(0.5, 0);
        label.scale.set(0.8 / TEX_DPR);
        label.position.set(def.x, def.y + PLOT_LABEL_OFFSET_Y);
        label.visible = false;
        plotLabelLayer.addChild(label);

        // 건물 옮기기 대상 하이라이트(초록 링) + 「여기로 옮기기」 라벨 — 링은 중심 기준 상대 그리기(맥박 스케일용)
        const targetRing = new Graphics();
        targetRing.position.set(def.x, def.y - PLOT_RING_OFFSET_Y);
        targetRing.ellipse(0, 0, PLOT_RING_RX + 26, PLOT_RING_RY + 13).fill({ color: 0x6f9d67, alpha: 0.18 });
        targetRing.ellipse(0, 0, PLOT_RING_RX + 26, PLOT_RING_RY + 13).stroke({ width: 5, color: 0x6f9d67, alpha: 0.95 });
        targetRing.visible = false;
        groundLayer.addChild(targetRing);
        const targetPill = canvasSprite(getLayoutPillSprite('target'), 2);
        targetPill.anchor.set(0.5, 0);
        targetPill.scale.set(0.78 / TEX_DPR);
        targetPill.position.set(def.x, def.y + PLOT_LABEL_OFFSET_Y);
        targetPill.visible = false;
        plotLabelLayer.addChild(targetPill);

        plotViews.push({ plotId: pid, def, futureJob, sprite: sp, badge, label, ring, targetRing, targetPill });
        dynSprites.push(ring, sp, badge, label, targetRing, targetPill);
      }

      // 2) 열려 있는 가게 건물 4곳 (buildings[].plotId 를 그대로 따른다)
      for (const b of data.buildings) {
        const def = PLOT_LAYOUT[b.plotId];
        if (!def) continue;
        const sp = canvasSprite(getShopSprite(b.jobId, { roofColor: b.facade.roofColor, signText: b.facade.signText, awningColor: b.facade.awningColor }), 2);
        sp.anchor.set(0.5, SHOP_SPRITE.GROUND_Y / SHOP_SPRITE.H);
        sp.scale.set(BAKERY_SCALE / TEX_DPR);
        sp.position.set(def.x, def.y);
        sp.zIndex = def.y;
        sp.label = b.jobId === 'baker' ? 'bakery' : `building-${b.jobId}`;
        depthLayer.addChild(sp);
        const signSp = canvasSprite(getShopSignOverlay(b.jobId, b.facade.signText), 2);
        signSp.anchor.set(0.5, SHOP_SPRITE.GROUND_Y / SHOP_SPRITE.H);
        signSp.scale.set(BAKERY_SCALE / TEX_DPR);
        signSp.position.set(def.x, def.y);
        signSp.label = `sign-${b.jobId}`;
        signLayer.addChild(signSp);
        signOverlayById.set(b.id, signSp);
        buildingById.set(b.id, sp);
        if (b.jobId === 'baker') bakeryPos = { x: def.x, y: def.y };

        let shadow: Graphics | null = null;
        if (b.jobId === pulseRingJobId) {
          pulseRing = new Graphics();
          pulseRing.position.set(def.x, def.y + 18);
          pulseRing.ellipse(0, 0, 152, 46).stroke({ width: 3, color: 0xe8b6b5, alpha: 0.9 });
          groundLayer.addChild(pulseRing);
          dynSprites.push(pulseRing);
        } else {
          // 가게 발밑에 넓고 옅은 접지 그림자 타원 (2겹으로 부드럽게)
          shadow = new Graphics();
          shadow.ellipse(def.x, def.y + 14, 172, 46).fill({ color: 0x3a3528, alpha: 0.13 });
          shadow.ellipse(def.x, def.y + 14, 126, 28).fill({ color: 0x3a3528, alpha: 0.13 });
          groundLayer.addChild(shadow);
        }

        // 건물 옮기기 모드 하이라이트 링(중심 기준 상대 그리기) + 선택된 가게 표식
        const layoutRing = new Graphics();
        layoutRing.position.set(def.x, def.y + 8);
        layoutRing.ellipse(0, 0, 162, 46).stroke({ width: 5, color: 0x6f9d67, alpha: 0.95 });
        layoutRing.visible = false;
        groundLayer.addChild(layoutRing);
        const layoutPill = canvasSprite(getLayoutPillSprite('selected'), 2);
        layoutPill.anchor.set(0.5, 0);
        layoutPill.scale.set(0.78 / TEX_DPR);
        layoutPill.position.set(def.x, def.y + 22);
        layoutPill.visible = false;
        plotLabelLayer.addChild(layoutPill);

        buildingViews.push({
          building: b,
          def,
          jobId: b.jobId,
          sprite: sp,
          sign: signSp,
          baseY: def.y,
          phase: 0.4 + buildingViews.length * 0.7,
          layoutRing,
          layoutPill,
        });
        dynSprites.push(sp, signSp, layoutRing, layoutPill);
        if (shadow) dynSprites.push(shadow);
      }
      syncSelectionVisuals();
    };
    rebuildWorldObjects();
    rebuildRef.current = rebuildWorldObjects;
    selectionSyncRef.current = syncSelectionVisuals;

    // 가게 이름이 바뀌면 그 가게 간판만 즉시 다시 그린다
    const syncBakerySign = () => {
      const d = latest.current.data;
      for (const b of d.buildings) {
        const sp = buildingById.get(b.id);
        if (!sp) continue;
        sp.texture = texFromCanvas(getShopSprite(b.jobId, { roofColor: b.facade.roofColor, signText: b.facade.signText, awningColor: b.facade.awningColor }));
        sp.scale.set(BAKERY_SCALE / TEX_DPR);
        const so = signOverlayById.get(b.id);
        if (so) so.texture = texFromCanvas(getShopSignOverlay(b.jobId, b.facade.signText));
      }
    };
    signSyncRef.current = syncBakerySign;

    // ── 주민(안내 NPC + 내 주민) ──
    interface Actor {
      key: 'mina' | 'toto' | 'player';
      name: string;
      container: Container;
      body: Container;
      sprite: Sprite;
      normTex: Texture;
      happyTex: Texture;
      tag: Sprite;
      x: number;
      y: number;
      facing: 1 | -1;
      phase: number;
      bob: number;
      bubble: string | null;
      bubbleCooldown: number;
      lines: string[];
      lineIdx: number;
      waveTimer: number;
      shadow: Sprite;
      tagOffset: number;
      moving: boolean;
    }

    const guideResidents = makeGuideResidents(d0.village.id);
    const playerResident = d0.residents.find((r) => !r.isGuide) ?? d0.residents[0];
    const lines = buildGuideLines(latest.current.data);

    const makeActor = (key: Actor['key'], name: string, appearance: typeof playerResident.appearance, color: string, linesArr: string[]): Actor => {
      const container = makeLayer(`actor-${key}`);
      const body = makeLayer(`actor-body-${key}`);
      const norm = getResidentSprite(appearance, false);
      const happy = getResidentSprite(appearance, true);
      const sprite = canvasSprite(norm.canvas, RESIDENT_DPR);
      sprite.anchor.set(0.5, 1);
      body.addChild(sprite);
      // 발밑 부드러운 접지 그림자
      const shadow = new Sprite(texFromCanvas(getResidentGroundShadow()));
      shadow.anchor.set(0.5, 0.5);
      shadow.position.set(0, 2);
      shadow.scale.set(0.385, 0.3125);
      shadow.alpha = 0.55;
      container.addChild(shadow, body);
      // 이름표는 몸통과 분리해서 좌우 반전의 영향을 받지 않는다 (배지 위 레이어에 둔다)
      const tagSp = canvasSprite(makeNameTag(name, color), 2);
      tagSp.anchor.set(0.5, 0);
      tagSp.position.set(0, 2);
      actorTagLayer.addChild(tagSp);
      depthLayer.addChild(container);
      return {
        key,
        name,
        container,
        body,
        sprite,
        normTex: texFromCanvas(norm.canvas),
        happyTex: texFromCanvas(happy.canvas),
        tag: tagSp,
        x: 0,
        y: 0,
        facing: 1,
        phase: Math.random() * 6,
        bob: 0,
        bubble: null,
        bubbleCooldown: 0.8 + Math.random() * 1.2,
        lines: linesArr,
        lineIdx: 0,
        waveTimer: 0,
        shadow,
        tagOffset: 0,
        moving: key !== 'player',
      };
    };

    const minaApp = guideResidents[0].appearance;
    const totoApp = guideResidents[1].appearance;
    const mina = makeActor('mina', guideResidents[0].name, minaApp, '#A8BCA1', lines.mina);
    const toto = makeActor('toto', guideResidents[1].name, totoApp, '#7598B2', lines.toto);
    const player = makeActor('player', playerResident?.name ?? '나', playerResident.appearance, '#D9A07F', [
      `안녕! 나는 ${playerResident?.name ?? '나'}야. ${playerResident?.jobId ? JOB_BY_ID[playerResident.jobId].name : ''}야!`,
      '빵집 안을 구경해 볼까?',
      '나는 마음대로 꾸미는 게 제일 좋아!',
    ]);

    mina.x = PLAZA_WALK.cx + Math.cos(PLAZA_WALK.startAngle) * PLAZA_WALK.rx;
    mina.y = PLAZA_WALK.cy + Math.sin(PLAZA_WALK.startAngle) * PLAZA_WALK.ry;
    let totoSeg = 0;
    let totoT = 0;
    let totoDir = 1;
    toto.x = TOTO_PATH[0][0];
    toto.y = TOTO_PATH[0][1];
    player.x = PLAYER_HOME.x;
    player.y = PLAYER_HOME.y;
    player.facing = -1; // 왼쪽을 바라볼 때도 이름표는 그대로여야 한다

    const actors: Actor[] = [mina, toto, player];

    // ── 말풍선: 한 번에 딱 1개만 (겹침 없음) ──
    let activeBubble: { actor: Actor; sprite: Sprite; timer: number; dur: number } | null = null;
    const clearBubble = () => {
      if (!activeBubble) return;
      const a = activeBubble.actor;
      if (activeBubble.sprite.parent) bubbleLayer.removeChild(activeBubble.sprite);
      activeBubble.sprite.destroy();
      a.bubble = null;
      a.sprite.texture = a.normTex;
      activeBubble = null;
    };
    const showBubble = (a: Actor, text: string, dur = 4.4) => {
      clearBubble();
      const accent = a.key === 'mina' ? '#A8BCA1' : a.key === 'toto' ? '#7598B2' : '#D9A07F';
      const bub = getBubbleSprite(text, accent);
      const sp = canvasSprite(bub.canvas, 2);
      sp.anchor.set(0.5, 1);
      sp.position.set(a.x, a.y - 146 - a.bob);
      sp.zIndex = 100000;
      bubbleLayer.addChild(sp);
      activeBubble = { actor: a, sprite: sp, timer: dur, dur };
      a.bubble = text;
      a.waveTimer = 1.6;
      a.sprite.texture = a.happyTex;
    };

    const nextLine = (a: Actor) => {
      if (a.lines.length === 0) return;
      const text = a.lines[a.lineIdx % a.lines.length];
      a.lineIdx += 1;
      showBubble(a, text);
      if (a.key !== 'player') latest.current.onNpcTalk(a.name, text);
    };

    showBubble(mina, lines.mina[0], 4.8);
    mina.lineIdx = 1;
    toto.lineIdx = 1;
    toto.bubbleCooldown = 3.2;

    // ── 카메라: 기본은 줌인 포커스 뷰, `전체 보기`는 월드 전체 fit ──
    const view = {
      vw: app.screen.width,
      vh: app.screen.height,
      fitScale: 0.4,
      focusScale: 0.7,
      z: 1,
      cx: FOCUS.cx,
      cy: FOCUS.cy,
      whole: false,
    };
    let hostRect = host.getBoundingClientRect();

    const scaleOf = () => view.focusScale * view.z;

    /** 현재 가게들이 놓인 부지(동적 plotAssignments)를 모두 담는 포커스 영역 */
    const currentFocusRect = () => focusRectForPlots(latest.current.data.buildings.map((b) => b.plotId));

    const clampCenter = () => {
      const S = scaleOf();
      const hw = view.vw / (2 * S);
      const hh = view.vh / (2 * S);
      if (VILLAGE_W * S <= view.vw + 0.5) view.cx = VILLAGE_W / 2;
      else view.cx = Math.max(hw, Math.min(VILLAGE_W - hw, view.cx));
      // 위쪽 가게(p2~p4)의 지붕 꼭대기(월드 y ≈ -320)까지 보여 줄 수 있도록 위쪽 여유를 둔다
      const topPad = VILLAGE_TOP_OVERHANG;
      if (VILLAGE_H * S <= view.vh + 0.5) view.cy = (VILLAGE_H - topPad) / 2;
      else view.cy = Math.max(hh - topPad, Math.min(VILLAGE_H - hh, view.cy));
    };

    const syncView = () => {
      view.vw = app.screen.width;
      view.vh = app.screen.height;
      // 전체 보기: 위쪽 가게 지붕이 HUD·화면 위쪽에 잘리지 않도록 월드 위 여유(OVERHANG)까지 포함해 맞추되,
      // 최소 배율(minScale)은 2400px 맵 가로 폭이 뷰포트 폭을 항상 덮도록 제한한다 — 좌우 끝 빈·반전 띠가 생기지 않는다.
      const contentTop = -VILLAGE_TOP_OVERHANG;
      const contentH = VILLAGE_H - contentTop;
      const widthCover = view.vw / VILLAGE_W;
      view.fitScale = Math.max(Math.min(widthCover, view.vh / contentH), widthCover);
      // 기본 줌인 화면도 현재 가게 위치를 따라간다 — 가게들을 모두 담을 수 있게(contain) 영역을 맞추되,
      // 줄인 배율이 전체보기(fit)와 12% 이상 차이나지 않으면 좁은 화면에서는 처음부터 마을 전체를 보여 준다
      const fr = currentFocusRect();
      const rawFocus = Math.min(1.3, Math.max(0.05, Math.min(view.vw / fr.w, view.vh / fr.h)));
      view.focusScale = rawFocus < view.fitScale * 1.12 ? view.fitScale : rawFocus;
      const zMin = view.fitScale / view.focusScale;
      if (view.whole) {
        view.z = zMin;
        const S = scaleOf();
        const halfH = view.vh / (2 * S);
        view.cx = VILLAGE_W / 2;
        if (VILLAGE_H * S <= view.vh + 0.5) view.cy = (VILLAGE_H + contentTop) / 2;
        else view.cy = Math.min(VILLAGE_H - halfH, contentTop + halfH);
      } else {
        view.z = Math.max(zMin, Math.min(2.4, view.z));
        clampCenter();
        // 좁은 화면에서 전체 배율로 맞춘 경우(포커스 배율 == fit): 지붕·광장·주민(발밑~900)이 함께 보이도록
        // 세로 중심을 광장 아래쪽(~925)까지 내리 맞춘다 (z=1일 때만, 더 내리는 팬은 그대로 허용)
        if (view.focusScale <= view.fitScale + 1e-9 && view.z <= 1.0001) {
          const halfH = view.vh / (2 * scaleOf());
          const wantCy = Math.min(VILLAGE_H - halfH, Math.max(view.cy, 925 - halfH));
          if (wantCy !== view.cy) {
            view.cy = wantCy;
            clampCenter();
          }
        }
      }
      const S = scaleOf();
      const ox = view.vw / 2 - view.cx * S;
      const oy = view.vh / 2 - view.cy * S;
      world.scale.set(S);
      world.position.set(ox, oy);
    };

    const viewToLogical = (clientX: number, clientY: number): { lx: number; ly: number; ox: number; oy: number; S: number } => {
      const S = scaleOf();
      const ox = view.vw / 2 - view.cx * S;
      const oy = view.vh / 2 - view.cy * S;
      return { lx: (clientX - hostRect.left - ox) / S, ly: (clientY - hostRect.top - oy) / S, ox, oy, S };
    };
    const logicalToClient = (lx: number, ly: number) => {
      hostRect = host.getBoundingClientRect();
      const S = scaleOf();
      const ox = view.vw / 2 - view.cx * S;
      const oy = view.vh / 2 - view.cy * S;
      return { x: hostRect.left + ox + lx * S, y: hostRect.top + oy + ly * S };
    };

    // ── 포인터 상호작용 ──
    const pointers = new Map<number, { x: number; y: number }>();
    let dragStart: { x: number; y: number; cx: number; cy: number; moved: boolean; pinchDist: number; pinchZ: number } | null = null;

    // NPC(미나·토토·플레이어)는 건물보다 항상 먼저 판정한다 — 빵집 문 앞에 서 있을 때도 NPC 대화가 열리도록
    const hitActor = (lx: number, ly: number): Actor | null => {
      let best: Actor | null = null;
      let bestD = Infinity;
      for (const a of actors) {
        const halfW = 46;
        if (Math.abs(lx - a.x) < halfW && ly > a.y - 152 && ly < a.y + 20) {
          const d = Math.hypot(lx - a.x, ly - (a.y - 64));
          if (d < bestD) {
            bestD = d;
            best = a;
          }
        }
      }
      return best;
    };

    const handleTap = (clientX: number, clientY: number) => {
      const { lx, ly } = viewToLogical(clientX, clientY);
      const data = latest.current.data;

      // ── 건물 옮기기 모드: 가게 선택 → 빈터로 이동 / 다른 가게를 누르면 자리 바꾸기 ──
      if (latest.current.layoutMode) {
        for (const b of data.buildings) {
          const p = PLOT_LAYOUT[b.plotId];
          if (!p) continue;
          if (Math.abs(lx - p.x) < 132 && ly > p.y - 272 && ly < p.y + 54) {
            if (!selectedShopJobId) {
              selectedShopJobId = b.jobId;
              sound.play('tap');
            } else if (selectedShopJobId === b.jobId) {
              selectedShopJobId = null;
              sound.play('softError');
            } else {
              const from = selectedShopJobId;
              selectedShopJobId = null;
              sound.play('place');
              latest.current.onMoveBuilding?.(from, b.plotId);
            }
            syncSelectionVisuals();
            return;
          }
        }
        for (const v of plotViews) {
          if (Math.abs(lx - v.def.x) < 98 && ly > v.def.y - 132 && ly < v.def.y + 36) {
            if (selectedShopJobId) {
              const from = selectedShopJobId;
              selectedShopJobId = null;
              sound.play('place');
              latest.current.onMoveBuilding?.(from, v.plotId);
            } else {
              sound.play('tap');
              latest.current.onEmptyPlotTap?.(v.plotId);
            }
            syncSelectionVisuals();
            return;
          }
        }
        if (selectedShopJobId) {
          selectedShopJobId = null;
          syncSelectionVisuals();
        }
        return;
      }

      const actor = hitActor(lx, ly);
      if (actor) {
        if (actor.key === 'player') {
          actor.lineIdx = (actor.lineIdx + 1) % actor.lines.length;
        }
        nextLine(actor);
        return;
      }
      // 열려 있는 가게 건물 누르기 → 그 가게 내부로
      for (const b of data.buildings) {
        const p = PLOT_LAYOUT[b.plotId];
        if (!p) continue;
        if (Math.abs(lx - p.x) < 132 && ly > p.y - 272 && ly < p.y + 54) {
          selectedPlot = null;
          syncSelectionVisuals();
          latest.current.onEnterBuilding(b.jobId);
          return;
        }
      }
      // 빈 부지 누르기 — 2~4챕터 예정 부지는 직업 안내, 일반 빈터는 빈터 안내
      for (const v of plotViews) {
        if (Math.abs(lx - v.def.x) < 88 && ly > v.def.y - 122 && ly < v.def.y + 30) {
          selectedPlot = v.plotId;
          syncSelectionVisuals();
          if (v.futureJob) latest.current.onPlotTap(v.futureJob);
          else latest.current.onEmptyPlotTap?.(v.plotId);
          return;
        }
      }
      // 빈 땅을 누르면 선택 해제
      if (selectedPlot) {
        selectedPlot = null;
        syncSelectionVisuals();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      hostRect = host.getBoundingClientRect();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        host.setPointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
      if (pointers.size === 1) {
        dragStart = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false, pinchDist: 0, pinchZ: view.z };
      } else if (pointers.size === 2 && dragStart) {
        const pts = [...pointers.values()];
        dragStart.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        dragStart.pinchZ = view.z;
        dragStart.moved = true;
        view.whole = false;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!dragStart) return;
      if (pointers.size === 2 && dragStart.pinchDist > 0) {
        const pts = [...pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const zMin = view.fitScale / view.focusScale;
        view.whole = false;
        view.z = Math.max(zMin, Math.min(2.4, dragStart.pinchZ * (dist / dragStart.pinchDist)));
        return;
      }
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      if (!dragStart.moved && Math.hypot(dx, dy) > 8) dragStart.moved = true;
      if (dragStart.moved) {
        const S = scaleOf();
        view.whole = false;
        view.cx = dragStart.cx - dx / S;
        view.cy = dragStart.cy - dy / S;
        clampCenter();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      try {
        host.releasePointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
      if (dragStart && !dragStart.moved && pointers.size === 0) {
        handleTap(e.clientX, e.clientY);
      }
      if (pointers.size === 0) dragStart = null;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      hostRect = host.getBoundingClientRect();
      const before = viewToLogical(e.clientX, e.clientY);
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      const zMin = view.fitScale / view.focusScale;
      const nextZ = Math.max(zMin, Math.min(2.4, view.z * factor));
      if (nextZ === view.z) return;
      view.whole = false;
      view.z = nextZ;
      const S2 = scaleOf();
      view.cx = before.lx + (view.vw / 2 - (e.clientX - hostRect.left)) / S2;
      view.cy = before.ly + (view.vh / 2 - (e.clientY - hostRect.top)) / S2;
      clampCenter();
    };

    host.addEventListener('pointerdown', onPointerDown);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', onPointerUp);
    host.addEventListener('pointercancel', onPointerUp);
    host.addEventListener('wheel', onWheel, { passive: false });

    const api: VillageApi = {
      zoomBy(factor: number) {
        const zMin = view.fitScale / view.focusScale;
        if (view.whole) {
          view.whole = false;
          view.z = Math.max(zMin, Math.min(2.4, view.z * factor));
          return;
        }
        view.z = Math.max(zMin, Math.min(2.4, view.z * factor));
      },
      resetView() {
        view.whole = true;
      },
      focusView() {
        view.whole = false;
        view.z = 1;
        const fr = currentFocusRect();
        view.cx = fr.cx;
        view.cy = fr.cy;
        clampCenter();
      },
      focusBuilding(jobId: string) {
        const b = latest.current.data.buildings.find((x) => x.jobId === jobId);
        const def = b ? PLOT_LAYOUT[b.plotId] : undefined;
        if (!def) return;
        view.whole = false;
        view.z = 1;
        view.cx = def.x;
        view.cy = def.y - 60;
        clampCenter();
      },
      logicalToClient(lx: number, ly: number) {
        return logicalToClient(lx, ly);
      },
      getBakeryClientPoint() {
        const b = latest.current.data.buildings.find((x) => x.jobId === 'baker');
        const def = b ? PLOT_LAYOUT[b.plotId] : PLOT_LAYOUT.p1;
        return logicalToClient(def.x, def.y - 90);
      },
      getBuildingClientPoint(jobId: string) {
        const b = latest.current.data.buildings.find((x) => x.jobId === jobId);
        const def = b ? PLOT_LAYOUT[b.plotId] : undefined;
        if (!def) return null;
        return logicalToClient(def.x, def.y - 90);
      },
      getPlotClientPoint(plotId: string) {
        const def = PLOT_LAYOUT[plotId];
        if (!def) return null;
        return logicalToClient(def.x, def.y - 40);
      },
      selectPlot(plotId: string | null) {
        selectedPlot = plotId;
        syncSelectionVisuals();
      },
      setLayoutSelection(jobId: JobId | null) {
        selectedShopJobId = jobId;
        syncSelectionVisuals();
      },
      showNpcBubble(who, text) {
        const a = actors.find((x) => x.key === who);
        if (!a) return;
        if (text) {
          showBubble(a, text);
          return;
        }
        nextLine(a);
      },
      getSnapshot() {
        const S = scaleOf();
        const ox = view.vw / 2 - view.cx * S;
        const oy = view.vh / 2 - view.cy * S;
        return {
          view: {
            scale: S,
            fitScale: view.fitScale,
            focusScale: view.focusScale,
            z: view.z,
            ox,
            oy,
            vw: view.vw,
            vh: view.vh,
            cx: view.cx,
            cy: view.cy,
            whole: view.whole,
          },
          guides: {
            mina: { x: mina.x, y: mina.y, bubble: mina.bubble, tagFlip: mina.tag.scale.x, bob: mina.bob },
            toto: { x: toto.x, y: toto.y, bubble: toto.bubble, tagFlip: toto.tag.scale.x, bob: toto.bob },
            player: { x: player.x, y: player.y, bubble: player.bubble, tagFlip: player.tag.scale.x, bob: player.bob },
          },
          bakery: bakeryPos,
          pulse: { jobId: pulseRingJobId, visible: pulseRing?.visible ?? false },
          bakerySignText: latest.current.data.buildings.find((b) => b.jobId === 'baker')?.facade.signText ?? '',
          buildings: latest.current.data.buildings.map((b) => {
            const p = PLOT_LAYOUT[b.plotId];
            return { jobId: b.jobId, plotId: b.plotId, x: p?.x ?? 0, y: p?.y ?? 0, signText: b.facade.signText || b.customName || '' };
          }),
          depthOrder: depthLayer.children
            .slice()
            .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
            .map((c) => String(c.label ?? '')),
          layout: {
            active: !!latest.current.layoutMode,
            selectedJobId: selectedShopJobId,
            movablePlotIds: plotViews.map((p) => p.plotId),
          },
          plots: {
            selected: selectedPlot,
            labelsVisible: plotViews.filter((p) => p.label.visible).map((p) => p.plotId),
            badgesVisible: plotViews.filter((p) => p.badge.visible).map((p) => p.plotId),
            badgePoints: plotViews.map((p) => ({ plotId: p.plotId, x: p.badge.x, y: p.badge.y })),
            points: plotViews.map((p) => ({ plotId: p.plotId, x: p.def.x, y: p.def.y })),
            count: plotViews.length,
          },
        };
      },
    };
    bindApiRef.current?.(api);
    (window as unknown as { __MT_VILLAGE__?: VillageApi }).__MT_VILLAGE__ = api;

    // ── 매 프레임 애니메이션 ──
    let elapsed = 0;
    const stopTick = addTickerFn(app, (dt) => {
      elapsed += dt;
      syncView();
      const calm = latest.current.reducedMotion;
      const t = elapsed;

      // 건물 숨쉬기 + 첫 직업 안내 링 + 건물 옮기기 하이라이트
      for (const b of buildingViews) {
        const by = calm ? b.baseY : b.baseY + Math.sin(t * 1.4 + b.phase) * 1.4;
        b.sprite.y = by;
        if (b.sign) b.sign.y = by;
        if (b.layoutRing.visible) {
          const sel = b.jobId === selectedShopJobId;
          const k = calm ? 1 : 1 + Math.sin(t * (sel ? 3.6 : 2.2) + b.phase) * (sel ? 0.045 : 0.018);
          b.layoutRing.scale.set(k);
          b.layoutRing.alpha = sel ? (calm ? 1 : 0.8 + Math.sin(t * 3.6) * 0.2) : 0.42;
          b.layoutPill.y = b.def.y + 22 + (sel && !calm ? Math.sin(t * 3.4) * 2.4 : 0);
        }
      }
      for (const v of plotViews) {
        if (v.targetRing.visible) {
          const k = calm ? 1 : 1 + Math.sin(t * 4 + (v.def.x + v.def.y) * 0.008) * 0.04;
          v.targetRing.scale.set(k);
          v.targetRing.alpha = calm ? 0.9 : 0.72 + Math.sin(t * 4) * 0.2;
          v.targetPill.y = v.def.y + PLOT_LABEL_OFFSET_Y + (calm ? 0 : Math.sin(t * 3) * 2.2);
        }
      }
      const firstDone = isFirstOrderDone(latest.current.data, pulseRingJobId);
      if (pulseRing) {
        pulseRing.visible = !firstDone;
        if (!calm && !firstDone) {
          const k = 1 + Math.sin(t * 2.6) * 0.045;
          pulseRing.scale.set(k);
          pulseRing.alpha = 0.45 + Math.sin(t * 2.6) * 0.25;
        } else {
          pulseRing.alpha = 0.5;
        }
      }

      // 미나: 광장 타원 산책
      if (!calm) {
        mina.phase += dt * 1.1;
        const a = PLAZA_WALK.startAngle + t * PLAZA_WALK.speed;
        const nx = PLAZA_WALK.cx + Math.cos(a) * PLAZA_WALK.rx;
        const ny = PLAZA_WALK.cy + Math.sin(a) * PLAZA_WALK.ry;
        mina.facing = nx >= mina.x ? 1 : -1;
        mina.x = nx;
        mina.y = ny;
      } else {
        mina.x = PLAZA_WALK.cx + Math.cos(PLAZA_WALK.startAngle) * PLAZA_WALK.rx;
        mina.y = PLAZA_WALK.cy + Math.sin(PLAZA_WALK.startAngle) * PLAZA_WALK.ry;
        mina.facing = 1;
      }

      // 토토: 돌길과 나무 다리 왕복
      if (!calm) {
        toto.phase += dt * 1.1;
        const speed = 52;
        let remain = speed * dt;
        let guard = 0;
        while (remain > 0 && guard < 5) {
          guard += 1;
          const from = TOTO_PATH[totoSeg];
          const to = TOTO_PATH[Math.min(TOTO_PATH.length - 1, totoSeg + totoDir)];
          const segLen = Math.max(0.01, Math.hypot(to[0] - from[0], to[1] - from[1]));
          const distLeft = (1 - totoT) * segLen;
          if (remain < distLeft) {
            totoT += remain / segLen;
            remain = 0;
          } else {
            remain -= distLeft;
            totoT = 0;
            if (totoSeg + totoDir >= TOTO_PATH.length - 1) {
              totoSeg = TOTO_PATH.length - 1;
              totoDir = -1;
            } else if (totoSeg + totoDir <= 0) {
              totoSeg = 0;
              totoDir = 1;
            } else {
              totoSeg += totoDir;
            }
          }
        }
        const from = TOTO_PATH[totoSeg];
        const to = TOTO_PATH[Math.min(TOTO_PATH.length - 1, Math.max(0, totoSeg + totoDir))];
        const px = from[0] + (to[0] - from[0]) * totoT;
        const py = from[1] + (to[1] - from[1]) * totoT;
        if (Math.abs(px - toto.x) > 0.05) toto.facing = px >= toto.x ? 1 : -1;
        toto.x = px;
        toto.y = py;
      } else {
        toto.x = TOTO_PATH[0][0];
        toto.y = TOTO_PATH[0][1];
        toto.facing = 1;
      }
      player.phase += dt * 0.8;

      // 이름표 겹침 방지: 위쪽 친구부터 자리를 잡고, 겹치면 아래 친구 이름표를 한 칸 내린다
      const sortedByY = [...actors].sort((p, q) => p.y - q.y);
      const placedTags: Array<{ x: number; y: number }> = [];
      for (const a of sortedByY) {
        a.tagOffset = 0;
        let ty = a.y + 2;
        for (const r of placedTags) {
          if (Math.abs(a.x - r.x) < 82 && Math.abs(ty - r.y) < 30) ty = r.y + 31;
        }
        a.tagOffset = ty - (a.y + 2);
        placedTags.push({ x: a.x, y: ty });
      }

      for (const a of actors) {
        const cycle = Math.sin(a.phase * Math.PI * 2);
        let bob = 0;
        let squash = 1;
        let tilt = 0;
        if (!calm) {
          if (a.moving) {
            // 걷기: 통통 튀는 발걸음 + 몸이 좌우로 살짝 기우뚱
            bob = Math.abs(cycle) * 7.5;
            squash = 1 - Math.abs(cycle) * 0.05;
            tilt = Math.sin(a.phase * Math.PI * 4) * 0.05 * a.facing;
          } else {
            // 서 있기: 잔잔한 숨쉬기
            bob = (cycle * 0.5 + 0.5) * 1.2;
            squash = 1 - (cycle * 0.5 + 0.5) * 0.012;
          }
        }
        a.bob = bob;
        a.container.position.set(a.x, a.y - bob);
        a.container.zIndex = a.y;
        // 몸통(스프라이트)만 좌우 반전, 이름표·말풍선은 그대로
        a.body.scale.set(a.facing, squash);
        a.body.rotation = tilt;
        // 그림자는 바닥에 붙어 있고, 몸이 뜨면 살짝 작아진다
        const s = 1 - bob * 0.012;
        a.shadow.scale.set(0.385 * s, 0.3125 * s);
        a.shadow.position.set(0, 2 + bob);
        a.shadow.alpha = 0.55 - bob * 0.02;
        a.tag.position.set(a.x, a.y - bob + 2 + a.tagOffset);
        a.tag.scale.set(1, 1);
      }

      // 말풍선은 한 번에 1개만 유지
      if (activeBubble) {
        const a = activeBubble.actor;
        activeBubble.timer -= dt;
        activeBubble.sprite.position.set(a.x, a.y - 148 - a.bob);
        activeBubble.sprite.alpha = Math.min(1, activeBubble.timer * 3);
        if (activeBubble.timer <= 0) {
          const who = a;
          clearBubble();
          who.waveTimer = 0;
          who.bubbleCooldown = who.key === 'player' ? 7 : 4.2 + Math.random() * 2.8;
          // 안내 친구끼리 말풍선을 번갈아 이어서 말하게 한다 (한 번에 1개 유지)
          if (who.key !== 'player') {
            for (const other of actors) {
              if (other.key !== 'player' && other !== who) other.bubbleCooldown = Math.min(other.bubbleCooldown, 0.45);
            }
          }
        }
      } else {
        for (const a of actors) {
          a.waveTimer = Math.max(0, a.waveTimer - dt);
          a.sprite.texture = a.waveTimer > 0 ? a.happyTex : a.normTex;
        }
        for (const a of actors) {
          if (a.key === 'player') continue;
          a.bubbleCooldown -= dt;
          if (a.bubbleCooldown <= 0 && !activeBubble) {
            nextLine(a);
            break;
          }
        }
      }
    });

    const onResize = () => {
      hostRect = host.getBoundingClientRect();
      syncView();
    };
    window.addEventListener('resize', onResize);
    syncView();

    return () => {
      stopTick();
      window.removeEventListener('resize', onResize);
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', onPointerUp);
      host.removeEventListener('wheel', onWheel);
      bindApiRef.current?.(null);
      if ((window as unknown as { __MT_VILLAGE__?: VillageApi }).__MT_VILLAGE__ === api) {
        delete (window as unknown as { __MT_VILLAGE__?: VillageApi }).__MT_VILLAGE__;
      }
    };
  });

  return <div ref={hostRef} className="pixi-host village-canvas" data-testid="village-canvas" />;
}
