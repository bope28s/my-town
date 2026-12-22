import { useEffect, useRef } from 'react';
import type { Application, Container, Texture } from 'pixi.js';
import { usePixiApp, canvasSprite, addTickerFn, Graphics, makeLayer, texFromCanvas, texFromImage, Sprite } from './kit';
import type { GameData, JobId } from '../domain/types';
import { JOB_BY_ID, JOBS, OPEN_JOBS, type JobDefinition } from '../data/jobs';
import {
  VILLAGE_W,
  VILLAGE_H,
  VILLAGE_BG_TOP,
  PLOT_LAYOUT,
  PLAZA_WALK,
  TOTO_PATH,
  PLAYER_HOME,
  FOCUS,
  buildGuideLines,
  makeGuideResidents,
} from '../data/npc';
import {
  getShopSprite,
  getShopSignOverlay,
  getPlotSprite,
  getPlotLabelSprite,
  getPlotBadgeSprite,
  getBubbleSprite,
  jobAccent,
  SHOP_SPRITE,
  PLOT_SPRITE,
  BODY_FONT,
} from '../render/village';
import { getResidentGroundShadow, getResidentSprite } from '../render/resident';
import { playerJobIdOf, isFirstOrderDone } from '../domain/firstJob';
import { makeSurface, rrPath } from '../render/canvas';
import { getImage, assetSize } from '../assets';

/** 부지/건물 표준 크기 — 달콤 베이커리(0.5)와 빈 부지(0.52)의 비율을 통일 */
export const BAKERY_SCALE = 0.5;
export const PLOT_SCALE = 0.52;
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
    plots: {
      selected: string | null;
      labelsVisible: string[];
      badgesVisible?: string[];
      badgePoints?: Array<{ plotId: string; x: number; y: number }>;
      count: number;
    };
  };
}

interface Props {
  data: GameData;
  reducedMotion: boolean;
  onEnterBuilding: (jobId: JobId) => void;
  onPlotTap: (job: JobDefinition) => void;
  onNpcTalk: (name: string, text: string) => void;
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

export default function VillageScene({ data, reducedMotion, onEnterBuilding, onPlotTap, onNpcTalk, bindApi }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ data, reducedMotion, onEnterBuilding, onPlotTap, onNpcTalk });
  latest.current = { data, reducedMotion, onEnterBuilding, onPlotTap, onNpcTalk };
  const bindApiRef = useRef(bindApi);
  bindApiRef.current = bindApi;
  const signSyncRef = useRef<(() => void) | null>(null);
  const signKey = data.buildings.map((b) => `${b.id}:${b.customName ?? ''}:${b.facade.signText}`).join('|');

  // 가게 이름이 바뀌면 마을 간판·이름표를 즉시 다시 그린다
  useEffect(() => {
    signSyncRef.current?.();
  }, [signKey]);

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

    interface PlotObj {
      job: JobDefinition;
      def: { x: number; y: number };
      sign: Sprite;
      badge: Sprite;
      label: Sprite;
      ring: Graphics;
    }
    const plotObjs: PlotObj[] = [];
    const openPlotIds = new Set(d0.buildings.map((b) => b.plotId));
    for (const job of JOBS) {
      if (OPEN_JOBS.some((j) => j.id === job.id)) continue;
      if (openPlotIds.has(job.plotId)) continue;
      const def = PLOT_LAYOUT[job.plotId];
      if (!def) continue;
      // plot.png 의 마름모 밑판은 스프라이트 기준점(앞 모서리, GROUND_Y) 위 50px 지점이 중심이다 → 링을 밑판 중심에 맞춘다
      const ring = new Graphics();
      ring.ellipse(def.x, def.y - PLOT_RING_OFFSET_Y, PLOT_RING_RX, PLOT_RING_RY).fill({ color: jobAccent(job.id), alpha: 0.16 });
      ring.ellipse(def.x, def.y - PLOT_RING_OFFSET_Y, PLOT_RING_RX, PLOT_RING_RY).stroke({ width: 3, color: jobAccent(job.id), alpha: 0.9 });
      ring.visible = false;
      groundLayer.addChild(ring);

      const sp = canvasSprite(getPlotSprite(job), 2);
      sp.anchor.set(0.5, PLOT_SPRITE.GROUND_Y / PLOT_SPRITE.H);
      sp.scale.set(PLOT_SCALE);
      sp.position.set(def.x, def.y);
      sp.zIndex = def.y;
      sp.label = `plot-${job.plotId}`;
      depthLayer.addChild(sp);

      // 항상 보이는 작은 직업 상징 + 해금 조건 배지 (v0.3)
      const badge = canvasSprite(getPlotBadgeSprite(job), 2);
      badge.anchor.set(0.5, 0.5);
      badge.scale.set(0.86);
      badge.position.set(def.x, def.y - PLOT_BADGE_OFFSET_Y);
      plotLabelLayer.addChild(badge);

      const label = canvasSprite(getPlotLabelSprite(job), 2);
      label.anchor.set(0.5, 0);
      label.scale.set(0.8);
      label.position.set(def.x, def.y + PLOT_LABEL_OFFSET_Y);
      label.visible = false;
      plotLabelLayer.addChild(label);

      plotObjs.push({ job, def, sign: sp, badge, label, ring });
    }
    let selectedPlot: string | null = null;
    const syncPlotSelection = () => {
      for (const p of plotObjs) {
        const on = p.job.plotId === selectedPlot;
        p.label.visible = on;
        p.ring.visible = on;
      }
    };

    // ── 열려 있는 가게 건물 4곳 (제빵사·플로리스트·수의사·패션디자이너) ──
    let pulseRing: Graphics | null = null;
    // 첫 안내 링은 플레이어가 처음 고른 직업의 가게에 띄운다 (제빵사 고정 X)
    const pulseRingJobId: JobId = playerJobIdOf(d0);
    let bakeryPos: { x: number; y: number } | null = null;
    const buildingSprites: Array<{ sprite: Sprite; sign: Sprite | null; baseY: number; phase: number; jobId: JobId }> = [];
    const buildingPos: Partial<Record<JobId, { x: number; y: number }>> = {};
    const buildingById = new Map<string, Sprite>();
    const signOverlayById = new Map<string, Sprite>();

    for (const b of d0.buildings) {
      const def = PLOT_LAYOUT[b.plotId];
      if (!def) continue;
      const sp = canvasSprite(getShopSprite(b.jobId, { roofColor: b.facade.roofColor, signText: b.facade.signText, awningColor: b.facade.awningColor }), 2);
      sp.anchor.set(0.5, SHOP_SPRITE.GROUND_Y / SHOP_SPRITE.H);
      sp.scale.set(BAKERY_SCALE);
      sp.position.set(def.x, def.y);
      sp.zIndex = def.y;
      sp.label = b.jobId === 'baker' ? 'bakery' : `building-${b.jobId}`;
      depthLayer.addChild(sp);
      const signSp = canvasSprite(getShopSignOverlay(b.jobId, b.facade.signText), 2);
      signSp.anchor.set(0.5, SHOP_SPRITE.GROUND_Y / SHOP_SPRITE.H);
      signSp.scale.set(BAKERY_SCALE);
      signSp.position.set(def.x, def.y);
      signSp.label = `sign-${b.jobId}`;
      signLayer.addChild(signSp);
      signOverlayById.set(b.id, signSp);
      buildingSprites.push({ sprite: sp, sign: signSp, baseY: def.y, phase: 0.4 + buildingSprites.length * 0.7, jobId: b.jobId });
      buildingPos[b.jobId] = { x: def.x, y: def.y };
      buildingById.set(b.id, sp);
      if (b.jobId === 'baker') bakeryPos = { x: def.x, y: def.y };
      if (b.jobId === pulseRingJobId) {
        pulseRing = new Graphics();
        pulseRing.ellipse(def.x, def.y + 18, 152, 46).stroke({ width: 3, color: 0xe8b6b5, alpha: 0.9 });
        groundLayer.addChild(pulseRing);
      } else {
        // 가게 발밑에 넓고 옅은 접지 그림자 타원 (2겹으로 부드럽게)
        const groundShadow = new Graphics();
        groundShadow.ellipse(def.x, def.y + 14, 172, 46).fill({ color: 0x3a3528, alpha: 0.13 });
        groundShadow.ellipse(def.x, def.y + 14, 126, 28).fill({ color: 0x3a3528, alpha: 0.13 });
        groundLayer.addChild(groundShadow);
      }
    }

    // 가게 이름이 바뀌면 그 가게 간판만 즉시 다시 그린다
    const syncBakerySign = () => {
      const d = latest.current.data;
      for (const b of d.buildings) {
        const sp = buildingById.get(b.id);
        if (!sp) continue;
        sp.texture = texFromCanvas(getShopSprite(b.jobId, { roofColor: b.facade.roofColor, signText: b.facade.signText, awningColor: b.facade.awningColor }));
        sp.scale.set(BAKERY_SCALE);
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
      view.focusScale = Math.min(1.3, Math.max(view.vw / FOCUS.w, view.vh / FOCUS.h));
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
      const actor = hitActor(lx, ly);
      if (actor) {
        if (actor.key === 'player') {
          actor.lineIdx = (actor.lineIdx + 1) % actor.lines.length;
        }
        nextLine(actor);
        return;
      }
      // 열려 있는 가게 건물 누르기 → 그 가게 내부로
      for (const b of latest.current.data.buildings) {
        const p = PLOT_LAYOUT[b.plotId];
        if (!p) continue;
        if (Math.abs(lx - p.x) < 132 && ly > p.y - 272 && ly < p.y + 54) {
          selectedPlot = null;
          syncPlotSelection();
          latest.current.onEnterBuilding(b.jobId);
          return;
        }
      }
      // 아직 잠긴 빈 부지 (2~4챕터 예정)
      for (const job of JOBS) {
        if (OPEN_JOBS.some((j) => j.id === job.id)) continue;
        const def = PLOT_LAYOUT[job.plotId];
        if (!def) continue;
        if (Math.abs(lx - def.x) < 88 && ly > def.y - 122 && ly < def.y + 30) {
          selectedPlot = job.plotId;
          syncPlotSelection();
          latest.current.onPlotTap(job);
          return;
        }
      }
      // 빈 땅을 누르면 선택 해제
      if (selectedPlot) {
        selectedPlot = null;
        syncPlotSelection();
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
        view.cx = FOCUS.cx;
        view.cy = FOCUS.cy;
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
        const p1 = PLOT_LAYOUT.p1;
        return logicalToClient(p1.x, p1.y - 90);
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
        syncPlotSelection();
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
          plots: {
            selected: selectedPlot,
            labelsVisible: plotObjs.filter((p) => p.label.visible).map((p) => p.job.plotId),
            badgesVisible: plotObjs.filter((p) => p.badge.visible).map((p) => p.job.plotId),
            badgePoints: plotObjs.map((p) => ({ plotId: p.job.plotId, x: p.badge.x, y: p.badge.y })),
            count: plotObjs.length,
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

      // 건물 숨쉬기 + 빵집 안내 링
      for (const b of buildingSprites) {
        const by = calm ? b.baseY : b.baseY + Math.sin(t * 1.4 + b.phase) * 1.4;
        b.sprite.y = by;
        if (b.sign) b.sign.y = by;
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
