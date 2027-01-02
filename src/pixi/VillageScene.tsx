import { useEffect, useRef } from 'react';
import type { Application, Container, Texture } from 'pixi.js';
import { usePixiApp, canvasSprite, addTickerFn, Graphics, makeLayer, texFromCanvas, texFromImage, Sprite } from './kit';
import type { Building, GameData, JobId, Resident } from '../domain/types';
import { JOB_BY_ID, JOBS, GROWABLE_JOBS, VILLAGE_PLOT_IDS, type JobDefinition } from '../data/jobs';
import {
  VILLAGE_W,
  VILLAGE_H,
  VILLAGE_BG_TOP,
  PLOT_LAYOUT,
  PLAZA,
  PLAZA_WALK,
  TOTO_PATH,
  PLAYER_HOME,
  FOCUS,
  TRACE_PLAZA_SPOTS,
  TRACE_SHOP_OFFSETS,
  traceShopSpot,
  buildGuideLines,
  makeGuideResidents,
  type PlotDef,
} from '../data/npc';
import {
  getShopSprite,
  getShopSignOverlay,
  getShopSignLabel,
  getPlotSprite,
  getPlotLabelSprite,
  getPlotBadgeSprite,
  getEmptyPlotBadgeSprite,
  getEmptyPlotLabelSprite,
  getLayoutPillSprite,
  getBubbleSprite,
  getShopGroundShadow,
  jobAccent,
  SHOP_SPRITE,
  SHOP_FOOTPRINT,
  PLOT_SPRITE,
  PLOT_FOOTPRINT,
  BODY_FONT,
  BAKERY_SCALE,
  PLOT_SCALE,
  TEX_DPR,
  bubbleScreenScale,
  type BubbleTailEdge,
} from '../render/village';
import { getFallbackResidentSprite, getResidentGroundShadow, getResidentSprite, type WornLook } from '../render/resident';
import { playerJobIdOf, isFirstOrderDone, protagonistOf } from '../domain/firstJob';
import { isGrowingVillage, getShopName } from '../domain/logic';
import { ambientLine, shortenAmbient, streetAnchorJobId } from '../domain/v13';
import { buildObstacles, isWaterAt, isWalkablePoint, planWalk } from '../domain/villageTerrain';
import {
  eventBadgesOf,
  guestLinesFor,
  guestsVisibleInVillage,
  plazaDisplayWorksOf,
  wearSignatureOf,
  wornWorkOf,
} from '../domain/villageEvents';
import { renderWorkTransparentCanvas, workPayloadOf, workPlacedJobIds } from '../render/works';
import { growthSceneryBaseOffsetY, renderGrowthSceneryCanvas } from '../render/villageGrowth';
import { growthLevelOf, growthSceneryFor } from '../domain/villageGrowth';
import { guestDefOf } from '../data/guests';
import type { FashionWorkPayload } from '../domain/types';
import { makeSurface, rrPath } from '../render/canvas';
import { getImage, assetSize, residentComboReady, workJobAssetsReady } from '../assets';
import { sound } from '../audio/sound';
import { crewScheduleOf, type CrewPlan, type CrewSchedule } from '../domain/residentSchedule';
import { dayPhaseOf } from '../domain/dayPhase';
import { offerMarkersOf } from '../domain/lifeStories';
import { crewLines } from '../domain/crewMemory';
import {
  curedBubbleStateOf,
  curedWalkOf,
  hotelWelcomeGuestOf,
  stargazerTraceOf,
  traceFashionWearOf,
  traceSignatureOf,
  traceWorkOf,
  traceWornWorkFor,
} from '../domain/villageTraces';
import { HOME_ANCHOR, HOME_FOOTPRINT, HOME_SCALE, HOME_SPRITE } from '../data/home';
import { lightingOf, lightingSignatureOf } from '../data/lighting';
import { glowTileCanvas, renderLongShadowSprite } from '../render/lighting';
import { renderHomeExteriorCanvas } from '../render/home';
import {
  SKY_TRACE_H,
  SKY_TRACE_W,
  cachedTraceCanvas,
  drawHealthRibbon,
  renderArtistEaselTrace,
  renderBakerPicnicTrace,
  renderComposerTrace,
  renderConstellationSkyTrace,
  renderFarmerTrace,
  renderFloristTrace,
  renderHotelierSignTrace,
  renderTeacherBoardTrace,
  renderVetShelfTrace,
} from '../render/villageTraces';
import { STORY_BOARD_SPOT, HOTEL_WELCOME_SPOT, boardSpotOf, hotelWelcomeGuestPos } from '../data/storyBoard';
import type { Work, WorkKind } from '../domain/types';
import { activePlazaStageOf } from '../domain/tableaux';
import { buildPlazaStageView, type PlazaStageMeta, type PlazaStageView } from './plazaStage';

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
/** 지도 밖 단색 바탕이 덮어야 할 여유 범위(월드 px) — 카메라가 지도 안으로 제한돼도 넓은 화면의 여백까지 메운다 */
export const BG_EXT = 2400;
/** 마을 지도 배경(village-bg.jpg)의 실제 월드 경계 — 카메라 이동·최소 배율의 기준 */
export const MAP_BOUNDS = { minX: 0, maxX: VILLAGE_W, minY: -VILLAGE_BG_TOP, maxY: VILLAGE_H } as const;

export interface VillageApi {
  zoomBy(factor: number): void;
  /** v1.3 — 띄워 둔 가게 간판(선택/도착 강조)을 내린다 */
  clearShopFocus(): void;
  /** 전체 보기 (마을 전체가 한 화면에) */
  resetView(): void;
  /** 기본 줌인(포커스) 보기로 */
  focusView(): void;
  logicalToClient(lx: number, ly: number): { x: number; y: number } | null;
  getBakeryClientPoint(): { x: number; y: number } | null;
  getBuildingClientPoint(jobId: string): { x: number; y: number } | null;
  /** 해당 가게 건물이 화면 가운데 오도록 카메라를 옮긴다 */
  focusBuilding(jobId: string): void;
  /** 테스트·검증용 — 지정한 월드 좌표를 화면 가운데 두고 지정 배율(최대 확대까지)로 비춘다 */
  centerOn(lx: number, ly: number, scale: number): void;
  getPlotClientPoint(plotId: string): { x: number; y: number } | null;
  selectPlot(plotId: string | null): void;
  /** 건물 옮기기 모드에서 고른 가게(없으면 null) — 하이라이트·스냅삿에 즉시 반영 */
  setLayoutSelection(jobId: JobId | null): void;
  /** 마을의 내 캐릭터(주인공)를 선택해 발밑 선택 링을 띄운다 — 다음 빈 땅/길 탭으로 걸어간다 */
  selectPlayer(): void;
  clearPlayerSelection(): void;
  /** 논리 좌표(월드 px)로 주인공을 걸어가게 한다 — 테스트·프로그램용 */
  walkPlayerTo(lx: number, ly: number): boolean;
  /** 라운드9: 그 가게 문 앞까지 길/다리를 따라 걸어간 뒤 도착하면 onArriveBuilding 으로 알린다 */
  walkToBuilding(jobId: string): boolean;
  /** v2.4: 주인공의 집 문 앞까지 걸어간 뒤 도착하면 onEnterHome 으로 알린다 */
  walkToHome(): boolean;
  /** v2.4: 집 외관(문 앞)의 화면 좌표 — 누르기 검증용 */
  getHomeClientPoint(): { x: number; y: number } | null;
  lightDebug(which: { tint?: boolean; glow?: boolean; sky?: boolean }): void;
  /** 라운드9: 그 빈터 표지판 앞까지 걸어간 뒤 onArrivePlot 으로 알린다 */
  walkToPlot(plotId: string): boolean;
  /** 라운드9: 걷던 주인공을 그 자리에 멈춘다 */
  stopPlayer(): void;
  /** 라운드9: 가게 문 앞 자리의 화면 좌표(누르기 검증용) */
  getDoorClientPoint(jobId: string): { x: number; y: number } | null;
  getPlayerClientPoint(): { x: number; y: number } | null;
  showNpcBubble(who: 'mina' | 'toto' | 'player' | string, text?: string): void;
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
      /** 카메라 비행(포커스·전체 보기 전환) 중 여부 — 검증 스크립트가 카메라가 멈출 때까지 기다리는 데 쓴다 */
      flying?: boolean;
      insets?: { top: number; bottom: number; left: number; right: number };
    };
    guides: Record<'mina' | 'toto' | 'player', { x: number; y: number; bubble: string | null; tagFlip?: number; bob?: number; tag?: { x: number; y: number; w: number; h: number } }>;
    /** 마을 내 주인공 이동 상태 — 선택 링·걸어가는 중·목표 지점 */
    playerWalk: {
      selected: boolean;
      moving: boolean;
      target: { x: number; y: number } | null;
      ringVisible: boolean;
      /** 라운드9: 도착하면 알릴 목적지(가게 입장 확인 · 빈터 짓기) */
      pendingArrive?: { kind: 'building' | 'plot' | 'home'; jobId?: string; plotId?: string } | null;
    };
    /** 라운드9: 가게 위 부탁 표시(노란 느낌표 ! · 초록 체크 ✓) 위치 */
    questMarkers?: Array<{ eventId: string; jobId: JobId | null; marker: 'available' | 'ready_to_report'; x: number; y: number; client?: { l: number; t: number; r: number; b: number } }>;
    residents?: Array<{ id: string; name: string; jobId: JobId | null; x: number; y: number; bubble: string | null }>;
    /** v3 4단계: 마을에 놓인 외부 방문 손님(최대 3명) */
    guests?: Array<{ id: string; key: string; name: string; jobId: JobId | null; x: number; y: number; bubble: string | null; client?: { l: number; t: number; r: number; b: number } }>;
    /** v3 4단계: 가게 지붕 위 이벤트 뱃지 */
    eventBadges?: Array<{ eventId: string; jobId: JobId | null; scope: 'main' | 'surprise'; icon: string; marker?: 'available' | 'ready_to_report'; x: number; y: number; k: number; client?: { l: number; t: number; r: number; b: number } }>;
    /** v3 3단계: 광장에 전시 중인 작품 */
    plazaDisplay?: Array<{ workId: string; title: string; x: number; y: number; client?: { l: number; t: number; r: number; b: number } }>;
    /** 2차 개편(동물병원): 완치돼 광장에 놀러 온 동물 친구 */
    curedVisitors?: Array<{ animal: string; x: number; y: number; client?: { l: number; t: number; r: number; b: number } }>;
    /** v3 5단계: 마을 성장으로 열린 광장·마을 풍경(분수·꽃 화단·노점·가로등·무대·배너) */
    growth?: { level: number; items: Array<{ id: string; kind: string; level: number; x: number; y: number; rx: number; ry: number; client?: { l: number; t: number; r: number; b: number } }> };
    /** v2.3: 10개 직업 창작품의 마을 흔적 — 작품·자리·보임 여부 */
    traces?: Array<{
      kind: WorkKind;
      workId: string;
      title: string;
      x: number;
      y: number;
      rx: number;
      ry: number;
      visible: boolean;
      extra?: Record<string, unknown> | null;
      client?: { l: number; t: number; r: number; b: number };
    }>;
    /** v2.3: 별지기 별자리 하늘 띠 — 저장된 저녁(dayPhase evening)에만 visible */
    tracesSky?: { visible: boolean; constellation: string; constellationId: string; edges: number[]; x: number; y: number; w: number; h: number } | null;
    /** v2.4: 주인공의 집 외관 — 월드 좌표·화면 사각형·저녁 불빛 여부 */
    home?: { x: number; y: number; lit: boolean; client: { l: number; t: number; r: number; b: number } };
    /** v2.4: 3단 조명 상태(검증용) */
    lighting?: {
      phase: 'morning' | 'afternoon' | 'evening';
      tintColor: number;
      tintAlpha: number;
      glowCount: number;
      glowKinds: string[];
      longShadowCount: number;
      constellationBlend: 'plain' | 'soft';
      transitionMs: number;
      animating: boolean;
      tintAlphaActual?: number;
      tintParent?: string;
      tintChildren?: number;
      glowParent?: string;
      glowLayerVisible?: boolean;
      glowAlpha?: number;
    };
    /** v2.4: 완치 동물 ‘다 나았어요!’ 말풍선 — 한 번에 한 마리만 보인다(검증용) */
    curedBubbles?: Array<{ animal: string; visible: boolean; x: number; y: number; client: { l: number; t: number; r: number; b: number } }>;
    /** v3.0: 실제 광장 무대 연출(플라자 스테이지) — 참여 가게·작품·모인 크루·소품 */
    plazaStage?: {
      active: boolean;
      tableauId: string | null;
      templateId: string | null;
      hostKind: string | null;
      title: string | null;
      day: number | null;
      participantJobIds: WorkKind[];
      workCount: number;
      crowdCount: number;
      propCount: number;
      emptySlots: number;
      props: Array<{ kind: string; x: number; y: number }>;
      works: Array<{ jobId: WorkKind; title: string; x: number; y: number; hasArt: boolean; client?: { l: number; t: number; r: number; b: number } }>;
      crowd: Array<{ name: string; x: number; y: number; guide: boolean; client?: { l: number; t: number; r: number; b: number } }>;
    };
    /** v2.3: 수의사 완치 동물 산책(오후) */
    curedWalk?: { animal: string; x: number; y: number; moving: boolean; afternoon: boolean } | null;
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
    signLabels?: Array<{ jobId: JobId; x: number; y: number; w: number; h: number; variant: 'full' | 'icon'; client?: { l: number; t: number; r: number; b: number } }>;
    bubble?: { actor: string; client: { l: number; t: number; r: number; b: number } } | null;
    fitBox?: { minX: number; minY: number; maxX: number; maxY: number } | null;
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
  /** v2.2: 가게 크루를 누르면 그 크루의 대화 카드(일상 대화 또는 이야기)를 연다 */
  onCrewTalk?: (residentId: string, jobId: JobId | null) => void;
  onMoveBuilding?: (jobId: JobId, plotId: string) => void;
  onEmptyPlotTap?: (plotId: string, futureJob?: JobDefinition) => void;
  bindApi?: (api: VillageApi | null) => void;
  /** 전체 보기로 바뀌면 true / 기본 보기로 돌아오면 false — 상단 안내 배너를 숨기는 데 쓴다 */
  onViewChange?: (whole: boolean) => void;
  /** 주인공 선택 링이 켜지면 true / 꺼지면 false — 상단 안내 배너·칩 표시에 쓴다 */
  onPlayerSelectChange?: (selected: boolean) => void;
  /** 주인공이 실제로 걷고 있을 때만 true — 칩의 '걷는 중' 표시에 쓴다 */
  onPlayerWalkChange?: (walking: boolean) => void;
  /** 광장 파티 이벤트 뱃지를 누르면 '오늘의 마을 소식' 보드를 연다 */
  onOpenNews?: () => void;
  /** v3 8단계: 광장에 전시된 작품(악보·오르골)을 누르면 그 작품 소리를 살짝 울린다 */
  onPlazaWorkTap?: (workId: string) => void;
  /** v2.3: 학교 앞 이야기 게시판(교사 흔적)을 누르면 3컷 동화 미리보기 모달을 연다 */
  onOpenStoryBoard?: (workId: string) => void;
  /** v2.3: 마을 오르골이 울릴 때마다 1씩 오르는 값 — 음악실·광장 위 음표 반짝임을 띄운다 */
  composerPulse?: number;
  /** v2.4: 주인공의 집을 누르거나 문 앞에 도착했을 때 — 집 안 화면으로 들어간다 */
  onEnterHome?: () => void;
  /** 라운드9: 주인공이 가게 문 앞에 도착 — 화면이 "OO에 들어갈까요?" 가벼운 확인 바를 띄운다 */
  onArriveBuilding?: (jobId: JobId) => void;
  /** 라운드9: 주인공이 빈터 앞에 도착 — 화면이 새 가게 짓기(또는 구형 마을 안내)를 연다 */
  onArrivePlot?: (plotId: string, futureJob?: JobDefinition) => void;
  /** 라운드9: 다른 곳을 눌러 확인 바를 닫아 달라는 알림 */
  onConfirmCancel?: () => void;
  /** 라운드9: 실내에서 막 나온 가게 — 마을로 돌아오면 주인공이 그 문 앞에 선다 */
  spawnJobId?: JobId | null;
  /** 라운드12: 주인공을 선택하지 않은 채 빈 땅을 눌렀을 때 — 같은 자리에서 안내 토스트를 띄운다 */
  onGroundTap?: (lx: number, ly: number) => void;
  /** v1.2: 마을의 선택 에셋(손님·전시 작품)을 뒤에서 다 받으면 오르는 값 — 그때 다시 그린다 */
  assetTick?: number;
  /** v1.3 — 주변 대사(자동 말풍선) 표시 허용. 힌트·토스트·직접 탭 반응이 없을 때만 true */
  ambientAllowed?: boolean;
  /** v1.3 — 입장 확인 중인 가게. 그 가게 간판만 평상시에도 띄운다 */
  highlightShopJobId?: JobId | null;
  /** v1.3 — 토스트·즉시 안내가 뜨는 동안에는 말풍선을 모두 내려 한 화면에 한 문장만 남긴다 */
  suppressBubbles?: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function nameTagSize(name: string): { w: number; h: number } {
  return { w: Math.max(54, name.length * 15.5 + 24), h: 28 };
}

function makeNameTag(name: string, color: string): HTMLCanvasElement {
  const { w, h } = nameTagSize(name);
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

/** v1.2 — 광장에 전시된 작품의 직업 에셋이 없을 때(오프라인·캐시 없음) 보여 주는 임시 액자 */
export function getFallbackWorkCanvas(jobId: JobId): HTMLCanvasElement {
  const { canvas, ctx } = makeSurface(96, 96, 2);
  const color = JOB_BY_ID[jobId]?.color ?? '#A8BCA1';
  // 작은 나무 액자
  rrPath(ctx, 20, 22, 56, 66, 10);
  ctx.fillStyle = 'rgba(250, 245, 234, 0.97)';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#E3C48F';
  ctx.stroke();
  // 그림 자리 — 직업 색 둥근 사각형과 반짝이
  rrPath(ctx, 29, 32, 38, 38, 8);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.55;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(250, 245, 234, 0.95)';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i - Math.PI / 2;
    const r = i % 2 === 0 ? 11 : 4.6;
    const x = 48 + Math.cos(a) * r;
    const y = 51 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  // 액자 받침
  rrPath(ctx, 36, 76, 24, 5, 2.5);
  ctx.fillStyle = 'rgba(227, 196, 143, 0.9)';
  ctx.fill();
  return canvas;
}

interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}
const overlaps = (a: Rect, b: Rect): boolean => !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);

export default function VillageScene({ data, reducedMotion, layoutMode = false, onEnterBuilding, onPlotTap, onNpcTalk, onCrewTalk, onMoveBuilding, onEmptyPlotTap, bindApi, onViewChange, onPlayerSelectChange, onPlayerWalkChange, onOpenNews, onPlazaWorkTap, onOpenStoryBoard, composerPulse = 0, onArriveBuilding, onArrivePlot, onConfirmCancel, spawnJobId, onGroundTap, assetTick = 0, ambientAllowed = true, highlightShopJobId = null, suppressBubbles = false, onEnterHome }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ data, reducedMotion, layoutMode, onEnterBuilding, onPlotTap, onNpcTalk, onCrewTalk, onMoveBuilding, onEmptyPlotTap, onViewChange, onPlayerSelectChange, onPlayerWalkChange, onOpenNews, onPlazaWorkTap, onOpenStoryBoard, composerPulse, onArriveBuilding, onArrivePlot, onConfirmCancel, spawnJobId, onGroundTap, assetTick, ambientAllowed, highlightShopJobId, suppressBubbles, onEnterHome });
  latest.current = { data, reducedMotion, layoutMode, onEnterBuilding, onPlotTap, onNpcTalk, onCrewTalk, onMoveBuilding, onEmptyPlotTap, onViewChange, onPlayerSelectChange, onPlayerWalkChange, onOpenNews, onPlazaWorkTap, onOpenStoryBoard, composerPulse, onArriveBuilding, onArrivePlot, onConfirmCancel, spawnJobId, onGroundTap, assetTick, ambientAllowed, highlightShopJobId, suppressBubbles, onEnterHome };
  const bindApiRef = useRef(bindApi);
  bindApiRef.current = bindApi;
  const signSyncRef = useRef<(() => void) | null>(null);
  const rebuildRef = useRef<(() => void) | null>(null);
  const selectionSyncRef = useRef<(() => void) | null>(null);
  const eventSyncRef = useRef<(() => void) | null>(null);
  const guestSyncRef = useRef<(() => void) | null>(null);
  const plazaSyncRef = useRef<(() => void) | null>(null);
  const curedSyncRef = useRef<(() => void) | null>(null);
  const growthSyncRef = useRef<(() => void) | null>(null);
  const wornSyncRef = useRef<(() => void) | null>(null);
  const crewSyncRef = useRef<(() => void) | null>(null);
  const scheduleSyncRef = useRef<(() => void) | null>(null);
  const offerDotSyncRef = useRef<(() => void) | null>(null);
  const traceSyncRef = useRef<(() => void) | null>(null);
  const tracePulseRef = useRef<(() => void) | null>(null);
  const lightingSyncRef = useRef<(() => void) | null>(null);
  const plazaStageSyncRef = useRef<(() => void) | null>(null);
  const signKey = data.buildings.map((b) => `${b.id}:${b.customName ?? ''}:${b.facade.signText}`).join('|');
  // 라운드13 — 가게 크루(주민)가 늘거나 이름·모습이 바뀌면 장면을 리마운트하지 않고 배우만 다시 만든다
  const crewKey = data.residents
    .map((r) => `${r.id}:${r.jobId ?? ''}:${r.name}:${r.appearance.hairStyle}-${r.appearance.outfitStyle}`)
    .join('|');
  // 가게가 다른 부지로 옮겨지면(동적 plotAssignments) 월드 그림을 부지 배치대로 다시 만든다
  const plotsKey = data.buildings.map((b) => `${b.id}:${b.plotId}`).join('|');
  // v3 4단계: 이벤트 뱃지 · 방문 손님 · 광장 전시 · 옷 착용이 바뀌면 장면을 부분 동기화한다
  const eventBadgeKey = (data.village.villageEvents?.events ?? [])
    .filter((e) => e.status === 'available' || e.status === 'active' || e.status === 'ready_to_report')
    .map((e) => `${e.eventId}:${e.status}:${e.step}:${e.steps?.[e.step]?.jobId ?? 'plaza'}:${e.giverJobId ?? ''}`)
    .join('|');
  const guestKey = guestsVisibleInVillage(data)
    .map((g) => `${g.guestId}:${g.eventId}`)
    .join('|');
  const plazaKey = plazaDisplayWorksOf(data)
    .map((w) => `${w.id}:${w.updatedAt}:${w.title}`)
    .join('|');
  // 2차 개편(동물병원): 완치돼 마을에 놀러 오는 동물 친구들
  const curedKey = (data.village.curedVisitors ?? []).map((v) => `${v.animal}:${v.curedAt}`).join('|');
  const wornKey = wearSignatureOf(data);
  // v3 5단계: 마을 성장 단계가 오르면 광장·마을 풍경을 다시 그린다
  const growthKey = String(growthLevelOf(data));
  // v2.2: 하루 동선(아침→오후→저녁)·가게·옷차림·이야기 여운이 바뀌면 주민 계획을 다시 계산한다
  const scheduleKey = `${data.village.day}|${dayPhaseOf(data)}|${data.buildings
    .map((b) => `${b.jobId}:${b.plotId}`)
    .join(',')}|${wornKey}|${(data.village.lifeStories?.stories ?? []).filter((s) => s.stage === 'done').length}`;
  // v2.2: 이야기 동기(offer)가 열린 가게 크루 위에 띄우는 ‘…’ 표시
  const offerKey = offerMarkersOf(data)
    .map((m) => `${m.jobId}:${m.storyId}`)
    .join('|');
  // v2.3: 마을 흔적(10개 직업의 최신 작품·대표 착용자) 또는 시간대·성장 단계가 바뀌면 흔적을 다시 그린다
  const traceKey = `${traceSignatureOf(data)}|${dayPhaseOf(data)}|${growthKey}`;
  // v2.4: 3단 조명 — 시간대·불빛 자리·긴 그림자가 바뀔 때만 조명 레이어를 다시 그린다
  const lightingKey = lightingSignatureOf(data);
  // v3.0: 실제 광장 무대 연출 — 마지막 한 컷·시간대·참여 가게 작품·성장 단계가 바뀔 때만 다시 그린다
  const plazaStageNow = activePlazaStageOf(data);
  const plazaStageKey = `${plazaStageNow?.tableauId ?? '-'}|${dayPhaseOf(data)}|${growthKey}|${traceSignatureOf(data)}`;

  // 가게 이름이 바뀌면 마을 간판·이름표를 즉시 다시 그린다
  useEffect(() => {
    signSyncRef.current?.();
  }, [signKey]);

  useEffect(() => {
    crewSyncRef.current?.();
  }, [crewKey]);

  useEffect(() => {
    rebuildRef.current?.();
  }, [plotsKey]);

  useEffect(() => {
    selectionSyncRef.current?.();
  }, [layoutMode]);

  useEffect(() => {
    eventSyncRef.current?.();
  }, [eventBadgeKey, plotsKey]);

  useEffect(() => {
    guestSyncRef.current?.();
  }, [guestKey, assetTick]);

  useEffect(() => {
    plazaSyncRef.current?.();
  }, [plazaKey, assetTick]);

  useEffect(() => {
    curedSyncRef.current?.();
  }, [curedKey, plotsKey, dayPhaseOf(data)]);

  useEffect(() => {
    growthSyncRef.current?.();
  }, [growthKey]);

  useEffect(() => {
    wornSyncRef.current?.();
  }, [wornKey, traceKey]);

  useEffect(() => {
    traceSyncRef.current?.();
  }, [traceKey, plotsKey, assetTick]);

  useEffect(() => {
    tracePulseRef.current?.();
  }, [composerPulse]);

  useEffect(() => {
    lightingSyncRef.current?.();
  }, [lightingKey]);

  useEffect(() => {
    plazaStageSyncRef.current?.();
  }, [plazaStageKey, assetTick]);

  useEffect(() => {
    scheduleSyncRef.current?.();
  }, [scheduleKey]);

  useEffect(() => {
    offerDotSyncRef.current?.();
  }, [offerKey, plotsKey, crewKey]);

  useEffect(() => {
    return () => bindApiRef.current?.(null);
  }, []);

  usePixiApp(hostRef, (app: Application, host: HTMLDivElement) => {
    const d0 = latest.current.data;
    /** 지금 마을의 걷기 장애물(가게·빈터·성장 풍경) — 성장 단계에 열린 분수·무대·노점까지 막는다 */
    const obstaclesNow = () => buildObstacles(latest.current.data.buildings, growthLevelOf(latest.current.data));
    /** 가게 문 앞 좌표 — 건물 장애물 바로 아래(건너뛰지 않고 발을 딛는 길) */
    const doorFrontOf = (x: number, y: number, obstacles_?: ReturnType<typeof buildObstacles>): { x: number; y: number } => {
      const obs = obstacles_ ?? obstaclesNow();
      const cands: Array<[number, number]> = [
        [x, y + 42],
        [x - 26, y + 46],
        [x + 26, y + 46],
        [x, y + 60],
        [x - 56, y + 46],
        [x + 56, y + 46],
      ];
      for (const [cx, cy] of cands) if (isWalkablePoint(cx, cy, obs)) return { x: cx, y: cy };
      return { x, y: y + 42 };
    };
    /** 라운드9: 건물 누르기 히트박스 — 실제 그림 영역에 맞춘다(부티크는 특히 조여 다리 옆 돌길과 겹치지 않게) */
    const shopHitRectOf = (jobId: JobId): { halfW: number; top: number; foot: number } => {
      if (jobId === 'fashion') return { halfW: 108, top: 256, foot: 6 };
      return { halfW: 128, top: 270, foot: 10 };
    };
    const plotFrontOf = (x: number, y: number, obstacles_?: ReturnType<typeof buildObstacles>): { x: number; y: number } => {
      const obs = obstacles_ ?? obstaclesNow();
      const cands: Array<[number, number]> = [
        [x, y + 30],
        [x, y + 48],
        [x - 40, y + 30],
        [x + 40, y + 30],
        [x, y + 70],
      ];
      for (const [cx, cy] of cands) if (isWalkablePoint(cx, cy, obs)) return { x: cx, y: cy };
      return { x, y: y + 30 };
    };
    const world = makeLayer('world');
    app.stage.addChild(world);

    // ── 마을 월드 배경 (3040×1900 넓은 초원 디오라마 — 16:10 확장 지도) ──
    // 라운드4: 가장자리 픽셀을 늘이던 모자이크·줄무늬 띠(edge smear)를 완전히 없애고,
    // 지도 바깥은 지도 가장자리 풀색과 맞춘 단색 + 은은한 비네트 + 부드러운 그림자만 둔다.
    // 카메라도 지도 경계 안으로 제한하므로(아래 clampCenter) 넓은 화면의 좌우 여백에만 보인다.
    const groundLayer = makeLayer('ground');
    world.addChild(groundLayer);

    const addBackdrop = () => {
      if (assetSize('img/village-bg.jpg').w <= 1) return;
      const img = getImage('img/village-bg.jpg') as HTMLImageElement;
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (!iw || !ih) return;
      const yTop = -VILLAGE_BG_TOP;
      const H = VILLAGE_H + VILLAGE_BG_TOP;
      // 배경 가장자리 픽셀의 평균 잎색 — 지도 밖 바탕색의 기준
      const sampleC = document.createElement('canvas');
      sampleC.width = 32;
      sampleC.height = 32;
      const sctx = sampleC.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
      sctx.drawImage(img, 0, 0, iw, ih, 0, 0, 32, 32);
      const sd = sctx.getImageData(0, 0, 32, 32).data;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sn = 0;
      for (let i = 0; i < sd.length; i += 4) {
        const px = (i / 4) % 32;
        const py = Math.floor(i / 4 / 32);
        if (px < 3 || px > 28 || py < 3 || py > 28) {
          sr += sd[i];
          sg += sd[i + 1];
          sb += sd[i + 2];
          sn += 1;
        }
      }
      const mr = Math.round(sr / Math.max(1, sn));
      const mg = Math.round(sg / Math.max(1, sn));
      const mb = Math.round(sb / Math.max(1, sn));
      const baseHex = (mr << 16) | (mg << 8) | mb;
      const BIG = BG_EXT * 4;
      // 1) 단색 잎 배경 — 픽셀을 늘이지 않아 줄무늬·모자이크가 전혀 없다
      const base = new Graphics();
      base.rect(-BIG, yTop - BIG, VILLAGE_W + BIG * 2, H + BIG * 2).fill({ color: baseHex });
      groundLayer.addChild(base);
      // 1-b) 지도 바깥 여백 — 라운드10: 가장자리 픽셀을 늘이던 '늘어난 띠'(가로 줄무늬)와 거울 반전 이음새를 없앴다.
      //      대신 지도 전체를 아주 작게 뭉갠 색 구름을 넓게 펴서(포토샵 블러 백드롭 느낌)
      //      지도가 흐릿한 초원 위에 놓인 디오라마처럼 보이게 한다. 경계에 이음새가 없다.
      try {
        const sw = 16;
        const sh = 12;
        const cloud = document.createElement('canvas');
        cloud.width = sw;
        cloud.height = sh;
        const cctx = cloud.getContext('2d') as CanvasRenderingContext2D;
        cctx.imageSmoothingEnabled = true;
        cctx.imageSmoothingQuality = 'high';
        cctx.drawImage(img, 0, 0, iw, ih, 0, 0, sw, sh);
        // 두 번에 나눠 늘리며 보간해 아주 부드러운 색 구름으로 만든다
        const soft = document.createElement('canvas');
        soft.width = 64;
        soft.height = 48;
        const softCtx = soft.getContext('2d') as CanvasRenderingContext2D;
        softCtx.imageSmoothingEnabled = true;
        softCtx.imageSmoothingQuality = 'high';
        softCtx.drawImage(cloud, 0, 0, sw, sh, 0, 0, 64, 48);
        const extTex = texFromCanvas(soft);
        const extSp = new Sprite(extTex);
        const worldW = VILLAGE_W * 1.9;
        const worldH = H * 1.9;
        extSp.position.set(VILLAGE_W / 2 - worldW / 2, yTop + H / 2 - worldH / 2);
        extSp.width = worldW;
        extSp.height = worldH;
        extSp.alpha = 0.9;
        extTex.source.scaleMode = 'linear';
        groundLayer.addChild(extSp);
      } catch {
        /* 캔버스를 못 쓰면 단색 바탕만 남는다 */
      }
      // 2) 은은한 비네트 — 화면 가장자리로 갈수록 살짝 깊어지는 부드러운 그라디언트
      const vc = document.createElement('canvas');
      vc.width = 512;
      vc.height = 512;
      const vctx = vc.getContext('2d') as CanvasRenderingContext2D;
      const dark = (k: number) => `rgb(${Math.round(mr * k)},${Math.round(mg * k)},${Math.round(mb * k)})`;
      const vg = vctx.createRadialGradient(256, 256, 70, 256, 256, 256);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(0.5, dark(0.86));
      vg.addColorStop(1, dark(0.66));
      vctx.globalAlpha = 0.55;
      vctx.fillStyle = vg;
      vctx.fillRect(0, 0, 512, 512);
      // 비네트 텍스처는 가장 작은 전체 보기(740×360)에서도 화면 밖까지 덮도록 충분히 크게
      const VIG_W = 12000;
      const VIG_H = 10000;
      const vig = new Sprite(texFromCanvas(vc));
      vig.position.set(VILLAGE_W / 2 - VIG_W / 2, yTop + H / 2 - VIG_H / 2);
      vig.width = VIG_W;
      vig.height = VIG_H;
      groundLayer.addChild(vig);
      // 3) 지도 바로 뒤 옅은 그림자 — 디오라마 판이 바탕 위에 놓인 느낌
      const sh = new Graphics();
      sh.roundRect(-12, yTop + 8, VILLAGE_W + 24, H + 16, 40).fill({ color: 0x2f3320, alpha: 0.2 });
      groundLayer.addChild(sh);
    };
    addBackdrop();
    if (assetSize('img/village-bg.jpg').w > 1) {
      const bgTex = texFromImage(getImage('img/village-bg.jpg') as HTMLImageElement);
      const bg = new Sprite(bgTex);
      bg.width = VILLAGE_W;
      bg.height = VILLAGE_H + VILLAGE_BG_TOP;
      bg.position.set(0, -VILLAGE_BG_TOP);
      groundLayer.addChild(bg);
    }

    // ── 빈 부지 표지판 · 건물 · 주민을 한 깊이 레이어에 넣어 앞뒤(Y-sort)를 맞춘다 ──
    // v2.4: 오후 긴 그림자 레이어 — 지면 위, 깊이 레이어 아래
    const shadowLayer = makeLayer('light-shadows');
    world.addChild(shadowLayer);
    const depthLayer = makeLayer('depth-sorted');
    depthLayer.sortableChildren = true;
    world.addChild(depthLayer);
    // v2.3: 별지기 저녁 별자리 하늘 띠 — 깊이 레이어 바로 위, 간판·이름표보다 아래
    const skyLayer = makeLayer('sky-traces');
    world.addChild(skyLayer);
    // v2.4: 3단 조명 — 틴트(깊이·하늘 위) → 불빛 glow(add) → 그 위에 간판·이름표·말풍선을 올려 글자는 밝게 유지
    const tintLayer = makeLayer('light-tint');
    const glowLayer = makeLayer('light-glow');
    world.addChild(tintLayer, glowLayer);
    const plotLabelLayer = makeLayer('plot-labels');
    // 주민 이름표는 부지 배지(2~4챕터 배지)보다 위 레이어에 그린다 — 토토가 4챕터 배지 앞을 지날 때 이름표가 배지 뒤로 숨지 않는다
    const actorTagLayer = makeLayer('actor-tags');
    const bubbleLayer = makeLayer('bubbles');
    // 간판 오버레이 레이어: 이웃 가게(꽃집↔동물병원)가 겹쳐도 간판 글씨가 가리지 않도록 건물들 위에 한 번 더 그린다
    const signLayer = makeLayer('shop-signs');
    const signLabelLayer = makeLayer('shop-sign-labels');
    // v3 4단계: 가게 지붕 위 이벤트 뱃지 레이어 (간판 라벨 위, 이름표·말풍선 아래)
    const eventBadgeLayer = makeLayer('event-badges');
    world.addChild(plotLabelLayer, signLayer, signLabelLayer, eventBadgeLayer, actorTagLayer, bubbleLayer);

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
      label: Sprite;
      icon: Sprite;
      labelPos: { x: number; y: number };
      labelW: number;
      labelH: number;
      iconW: number;
      iconH: number;
    }
    // 2~4챕터 미오픈 직업의 기본 부지(고정) — 그 부지가 비어 있을 때만 "곧 열릴 자리" 표식을 띄운다
    const FUTURE_JOB_BY_PLOT: Record<string, JobDefinition> = {};
    for (const job of JOBS) {
      if (GROWABLE_JOBS.some((j) => j.id === job.id)) continue;
      FUTURE_JOB_BY_PLOT[job.plotId] = job;
    }

    let plotViews: PlotView[] = [];
    let buildingViews: BuildingView[] = [];
    let dynSprites: Container[] = [];
    // 첫 안내 링은 플레이어의 집 가게에 띄운다 (제빵사 고정 X · 무직 주인공은 첫 가게)
    let pulseRingJobId: JobId = playerJobIdOf(d0);
    let pulseRing: Graphics | null = null;
    let bakeryPos: { x: number; y: number } | null = null;
    /** v2.4 — 주인공의 집 외관 스프라이트(깊이 레이어 · 발밑 zIndex) */
    let homeView: { sprite: Sprite; x: number; y: number } | null = null;
    const buildingById = new Map<string, Sprite>();
    const signOverlayById = new Map<string, Sprite>();
    let selectedPlot: string | null = null;
    let selectedShopJobId: JobId | null = null;
    /** v1.3 — 눌러서 목적지로 삼은 가게(걷는 중·도착 확인) — 이 가게만 간판을 띄운다 */
    let focusedShopJobId: JobId | null = null;
    let worldsReady = false;
    let pendingRefocus = false;
    let insets = { top: 0, bottom: 0, left: 0, right: 0 };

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
      homeView = null;

      const data = latest.current.data;
      pulseRingJobId = playerJobIdOf(data);
      const growing = isGrowingVillage(data);
      const buildingByPlot = new Map<string, Building>();
      for (const b of data.buildings) buildingByPlot.set(b.plotId, b);

      // 1) 빈 부지(건물이 없는 부지) — 표지판 + 배지/이름표 + 옮기기 대상 하이라이트
      for (const pid of VILLAGE_PLOT_IDS) {
        const def = PLOT_LAYOUT[pid];
        if (!def) continue;
        if (buildingByPlot.has(pid)) continue;
        // 빈 마을(성장 해금)에서는 10개 빈터 어디든 열린 직업의 새 가게를 지을 수 있으므로 「빈터」 표식으로 통일한다
        const futureJob = growing ? null : FUTURE_JOB_BY_PLOT[pid] ?? null;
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

      // 2) 열려 있는 가게 건물 (buildings[].plotId 를 그대로 따른다)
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

        // 간판 라벨 — 직업 아이콘 + 가게 이름 (지도 배율과 별개로 화면 크기 최소/최대 유지)
        const shopText = b.facade.signText || b.customName || '';
        const full = getShopSignLabel(b.jobId, shopText, 'full');
        const icon = getShopSignLabel(b.jobId, shopText, 'icon');
        const labelSp = canvasSprite(full.canvas, 2);
        labelSp.anchor.set(0.5, 1);
        labelSp.label = `sign-label-${b.jobId}`;
        signLabelLayer.addChild(labelSp);
        const iconSp = canvasSprite(icon.canvas, 2);
        iconSp.anchor.set(0.5, 0.5);
        iconSp.label = `sign-icon-${b.jobId}`;
        signLabelLayer.addChild(iconSp);

        // 모든 가게(7종) 발밑 접지 그림자 — 건물 밑단 실루엣(알파)에 맞춘 밑단 앰비언트 오클루전 +
        // 오른쪽 아래 방향성 그림자(getShopGroundShadow). 건물 스프라이트와 같은 554×620 논리 좌표를
        // 같은 anchor·scale 로 깔아 밑단 곡선 그대로 그림자가 지면에 깔린다(기존 둥근 타원 2겹 대체).
        const shadowSp = canvasSprite(getShopGroundShadow(b.jobId), 1);
        shadowSp.anchor.set(0.5, SHOP_SPRITE.GROUND_Y / SHOP_SPRITE.H);
        shadowSp.scale.set(BAKERY_SCALE);
        shadowSp.position.set(def.x, def.y);
        shadowSp.label = `shop-ground-shadow-${b.jobId}`;
        groundLayer.addChild(shadowSp);
        dynSprites.push(shadowSp);

        if (b.jobId === pulseRingJobId) {
          pulseRing = new Graphics();
          pulseRing.position.set(def.x, def.y + 18);
          pulseRing.ellipse(0, 0, 152, 46).stroke({ width: 3, color: 0xe8b6b5, alpha: 0.9 });
          groundLayer.addChild(pulseRing);
          dynSprites.push(pulseRing);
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
          label: labelSp,
          icon: iconSp,
          labelPos: { x: def.x, y: def.y - SHOP_FOOTPRINT.ROOF_TOP + 6 },
          labelW: full.w,
          labelH: full.h,
          iconW: icon.w,
          iconH: icon.h,
        });
        dynSprites.push(sp, signSp, layoutRing, layoutPill, labelSp, iconSp);
      }
      // 3) v2.4 — 주인공의 집 외관(광장 남동쪽 · D1 A안). 가게가 아니므로 간판·이름표 없이 그림만·발밑 그림자와 함께.
      {
        const hSp = canvasSprite(renderHomeExteriorCanvas(), 2);
        hSp.anchor.set(0.5, HOME_SPRITE.GROUND_Y / HOME_SPRITE.H);
        hSp.scale.set(HOME_SCALE / HOME_SPRITE.TEX_DPR);
        hSp.position.set(HOME_ANCHOR.x, HOME_ANCHOR.y);
        hSp.zIndex = HOME_ANCHOR.y;
        hSp.label = 'home';
        depthLayer.addChild(hSp);
        homeView = { sprite: hSp, x: HOME_ANCHOR.x, y: HOME_ANCHOR.y };
        dynSprites.push(hSp);
        // 현관 앞 부드러운 접지 그림자(가게 접지 그림자와 같이 지면 레이어에 둔다 — 조명 긴 그림자 레이어와 분리)
        // 3D 클레이 외관 PNG의 밑단(발밑 기준 +32)에 맞춰 살짝 아래로 내렸다
        const hsh = new Graphics();
        hsh.ellipse(HOME_ANCHOR.x + 4, HOME_ANCHOR.y + 20, 136, 16).fill({ color: 0x3a3528, alpha: 0.18 });
        hsh.label = 'home-ground-shadow';
        groundLayer.addChild(hsh);
        dynSprites.push(hsh);
      }
      syncSelectionVisuals();
      // 건물이 옮겨진 뒤에는 카메라를 새 배치에 맞춰 다시 잡는다
      if (worldsReady) pendingRefocus = true;
      worldsReady = true;
    };
    rebuildWorldObjects();
    rebuildRef.current = rebuildWorldObjects;
    selectionSyncRef.current = syncSelectionVisuals;

    // 가게 이름이 바뀌면 그 가게 간판·라벨만 즉시 다시 그린다
    const syncBakerySign = () => {
      const d = latest.current.data;
      for (const b of d.buildings) {
        const sp = buildingById.get(b.id);
        if (!sp) continue;
        sp.texture = texFromCanvas(getShopSprite(b.jobId, { roofColor: b.facade.roofColor, signText: b.facade.signText, awningColor: b.facade.awningColor }));
        sp.scale.set(BAKERY_SCALE / TEX_DPR);
        const so = signOverlayById.get(b.id);
        if (so) so.texture = texFromCanvas(getShopSignOverlay(b.jobId, b.facade.signText));
        const bv = buildingViews.find((v) => v.building.id === b.id);
        if (bv) {
          const shopText = b.facade.signText || b.customName || '';
          const full = getShopSignLabel(b.jobId, shopText, 'full');
          const icon = getShopSignLabel(b.jobId, shopText, 'icon');
          bv.label.texture = texFromCanvas(full.canvas);
          bv.icon.texture = texFromCanvas(icon.canvas);
          bv.labelW = full.w;
          bv.labelH = full.h;
          bv.iconW = icon.w;
          bv.iconH = icon.h;
        }
      }
    };
    signSyncRef.current = syncBakerySign;

    // ── 주민(안내 NPC + 내 주민 + 새 가게 주민들) ──
    interface Actor {
      key: string;
      residentId?: string;
      jobId?: JobId | null;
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
      /** 이름표 가로 오프셋(px) — 다른 주민 얼굴을 피해 옆으로 비켜설 때 쓴다 */
      tagDx: number;
      /** 라운드9: 지난 프레임에 고른 이름표 자리 후보 번호 — 미세한 움직임으로 자리가 깜빡이지 않게 유지한다 */
      tagChoice?: number;
      /** 이름표 캔버스 크기(월드 단위 × tagScreenScale) — 겹침 판정에 쓴다 */
      tagW: number;
      tagH: number;
      moving: boolean;
      /** 가게 앞을 오가는 주민의 산책 타원 (없으면 제자리) */
      wander?: { cx: number; cy: number; rx: number; ry: number; speed: number; startAngle: number };
      autoTalk: boolean;
      /** v2.2 살아있는 주민 — 하루 동선 계획(crewScheduleOf) */
      plan?: CrewPlan | null;
      /** 따라 걷고 있는 웨이포인트 경로와 다음 지점 */
      route?: Array<{ x: number; y: number }> | null;
      routeIdx?: number;
      /** 'wander' 가게 앞 산책 · 'walking' 이동 중 · 'stay' 도착해 머묾 · 'home' 저녁 귀가 완료 */
      state?: 'wander' | 'walking' | 'stay' | 'home';
      /** 마지막으로 머문 자리 — 동선이 바뀔 때 출발점 */
      place?: { x: number; y: number } | null;
      /** 저녁 귀가 문 앞 페이드 타이머 */
      fadeTimer?: number;
    }

    const guideResidents = makeGuideResidents(d0.village.id);
    const playerResident = protagonistOf(d0) ?? d0.residents[0];
    const otherResidents = d0.residents.filter((r) => !r.isGuide && r.id !== playerResident?.id);
    const lines = buildGuideLines(latest.current.data);

    /** v3 3단계: 주민이 입고 있는 부티크 옷 작품 → 착용 렌더용 WornLook (v2.3: 패션 흔적의 대표 옷도 입고 다닌다) */
    const wornLookFor = (d: GameData, resident: Resident | null | undefined): WornLook | null => {
      const w = wornWorkOf(d, resident) ?? traceWornWorkFor(d, resident);
      if (!w) return null;
      return { id: w.id, payload: w.payload as unknown as FashionWorkPayload };
    };

    const makeActor = (
      key: string,
      name: string,
      appearance: typeof playerResident.appearance,
      color: string,
      linesArr: string[],
      extra: Partial<Actor> = {},
      worn: WornLook | null = null,
    ): Actor => {
      const container = makeLayer(`actor-${key}`);
      const body = makeLayer(`actor-body-${key}`);
      // v1.2 — 오프라인·캐릭터 캐시 없음으로 이 조합 이미지가 없으면(예: 손님) 빈 몸통 대신 임시 실루엣을 쓴다
      const comboReady = residentComboReady(appearance);
      const norm = comboReady ? getResidentSprite(appearance, false, worn) : getFallbackResidentSprite(color);
      const happy = comboReady ? getResidentSprite(appearance, true, worn) : getFallbackResidentSprite(color);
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
      const tsz = nameTagSize(name);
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
        tagDx: 0,
        tagW: tsz.w,
        tagH: tsz.h,
        moving: key !== 'player',
        autoTalk: key === 'mina' || key === 'toto',
        ...extra,
      };
    };

    const minaApp = guideResidents[0].appearance;
    const totoApp = guideResidents[1].appearance;
    const mina = makeActor('mina', guideResidents[0].name, minaApp, '#A8BCA1', lines.mina);
    const toto = makeActor('toto', guideResidents[1].name, totoApp, '#7598B2', lines.toto);
    const player = makeActor('player', playerResident?.name ?? '나', playerResident.appearance, '#D9A07F', [
      `안녕! 나는 ${playerResident?.name ?? '나'}야. ${playerResident?.jobId ? `${JOB_BY_ID[playerResident.jobId].name}야!` : '마을 주인공이야!'}`,
      '우리 가게를 구경해 볼까?',
      '나는 마음대로 꾸미는 게 제일 좋아!',
    ], {}, wornLookFor(d0, playerResident));

    // 빈 마을: 새로 지은 가게마다 그 가게를 지키는 주민이 가게 앞마당을 오가며 산다
    // 라운드13 — 가게를 새로 지을 때 장면 전체를 다시 만들지 않고(lumpy 크림 화면 깜빡임 제거) 크루 배우만 갈아 끼운다
    const makeShopResidentActor = (r: Resident, i: number, d: GameData): Actor => {
      const b = d.buildings.find((x) => x.jobId === r.jobId);
      const def = b ? PLOT_LAYOUT[b.plotId] : undefined;
      const jobDef = r.jobId ? JOB_BY_ID[r.jobId] : undefined;
      const shopName = b ? getShopName(b) : jobDef?.buildingName ?? '가게';
      // v2.1 — 가게 입구(문 앞 = def.y+42)에 서는 주인공과 겹치지 않게, 크루는 입구 오른쪽 앞마당을 오간다
      const cx = def ? def.x + 74 : PLAYER_HOME.x + 80 * (i + 1);
      const cy = def ? def.y + 62 : PLAYER_HOME.y;
      // v2.2: 기본 인사·기억 대사는 crewProfiles·crewMemory 에서 (선물·이야기 여운·단짝 관계가 그대로 대사가 된다)
      const crewLinesArr = crewLines(d, r.jobId);
      const a = makeActor(
        `res-${r.id}`,
        r.name,
        r.appearance,
        r.jobId ? jobAccent(r.jobId) : '#D9A07F',
        crewLinesArr.length > 0
          ? crewLinesArr
          : [`안녕! 나는 ${r.name}야. 「${shopName}」 가게를 지켜!`, `${jobDef?.name ?? '가게'} 가게에 놀러 와!`],
        {
          residentId: r.id,
          jobId: r.jobId,
          wander: { cx, cy, rx: 24, ry: 11, speed: 0.22 + (i % 3) * 0.05, startAngle: 0.7 + i * 1.9 },
          autoTalk: false,
          plan: null,
          route: null,
          routeIdx: 0,
          state: 'wander',
          place: { x: cx, y: cy },
          fadeTimer: 0,
        },
        wornLookFor(d, r),
      );
      a.x = cx + Math.cos(0.7 + i * 1.9) * 24;
      a.y = cy + Math.sin(0.7 + i * 1.9) * 11;
      return a;
    };
    let shopResidentActors: Actor[] = otherResidents.map((r: Resident, i: number) => makeShopResidentActor(r, i, d0));

    mina.x = PLAZA_WALK.cx + Math.cos(PLAZA_WALK.startAngle) * PLAZA_WALK.rx;
    mina.y = PLAZA_WALK.cy + Math.sin(PLAZA_WALK.startAngle) * PLAZA_WALK.ry;
    let totoSeg = 0;
    let totoT = 0;
    let totoDir = 1;
    toto.x = TOTO_PATH[0][0];
    toto.y = TOTO_PATH[0][1];
    // 라운드9: 실내에서 나온 가게가 있으면 그 문 앞에서 시작한다 (광장 한가운데로 순간이동하지 않게)
    const spawnBuilding = latest.current.spawnJobId
      ? latest.current.data.buildings.find((b) => b.jobId === latest.current.spawnJobId)
      : undefined;
    const spawnDef = spawnBuilding ? PLOT_LAYOUT[spawnBuilding.plotId] : undefined;
    if (spawnDef) {
      const sp = doorFrontOf(spawnDef.x, spawnDef.y, obstaclesNow());
      player.x = sp.x;
      player.y = sp.y;
      player.facing = 1;
    } else {
      player.x = PLAYER_HOME.x;
      player.y = PLAYER_HOME.y;
      player.facing = -1; // 왼쪽을 바라볼 때도 이름표는 그대로여야 한다
    }

    const actors: Actor[] = [mina, toto, player, ...shopResidentActors];
    /** 크루가 늘거나 바뀌면(새 가게 개업·이름/모습 변경) 가게 크루 배우만 다시 만든다 */
    const syncShopResidents = () => {
      const d = latest.current.data;
      for (const a of shopResidentActors) {
        if (activeBubble && activeBubble.actor === a) clearBubble();
        const idx = actors.indexOf(a);
        if (idx >= 0) actors.splice(idx, 1);
        try {
          a.tag.parent?.removeChild(a.tag);
          a.tag.destroy();
          a.container.parent?.removeChild(a.container);
          a.container.destroy({ children: true });
        } catch {
          /* noop */
        }
      }
      shopResidentActors = [];
      const mainRes = protagonistOf(d) ?? d.residents[0];
      const others = d.residents.filter((r) => !r.isGuide && r.id !== mainRes?.id);
      shopResidentActors = others.map((r, i) => makeShopResidentActor(r, i, d));
      actors.push(...shopResidentActors);
      // v2.2: 새로 만든 배우에도 지금 시간대의 하루 동선 계획을 바로 적용한다
      scheduleSyncRef.current?.();
    };
    crewSyncRef.current = syncShopResidents;

    // ── v3 4단계: 외부 방문 손님(최대 3명) · 이벤트 뱃지 · 광장 전시 · 옷 착용 동기화 ──

    /** 광장 안쪽 — 미나 산책 타원·토토 길·분수대·주인공 자리를 피한 손님 자리 (월드 좌표) */
    const GUEST_SPOTS: Array<[number, number]> = [
      [808, 873],
      [868, 851],
      [920, 861],
    ];
    const guestActors: Actor[] = [];
    let guestActorKey = '';

    const removeGuestActor = (a: Actor) => {
      if (activeBubble && activeBubble.actor === a) clearBubble();
      const idx = actors.indexOf(a);
      if (idx >= 0) actors.splice(idx, 1);
      try {
        a.tag.parent?.removeChild(a.tag);
        a.tag.destroy();
        a.container.parent?.removeChild(a.container);
        a.container.destroy({ children: true });
      } catch {
        /* noop */
      }
    };

    const syncGuestActors = () => {
      const d = latest.current.data;
      const views = guestsVisibleInVillage(d);
      const key = views.map((v) => `${v.guestId}:${v.eventId}`).join('|') + `|t${latest.current.assetTick ?? 0}`;
      if (key === guestActorKey) return;
      guestActorKey = key;
      for (const a of guestActors.splice(0)) removeGuestActor(a);
      views.forEach((v, i) => {
        const guest = guestDefOf(v.guestId);
        if (!guest) return;
        const [gx, gy] = GUEST_SPOTS[i % GUEST_SPOTS.length];
        const color = JOB_BY_ID[guest.likesKind]?.color ?? '#E0A35A';
        const linesArr = guestLinesFor(d, guest.id);
        const a = makeActor(
          `guest-${guest.id}`,
          guest.name,
          guest.appearance,
          color,
          linesArr.length > 0 ? linesArr : [guest.greeting],
          {
            jobId: guest.likesKind,
            wander: { cx: gx, cy: gy, rx: 14, ry: 6, speed: 0.2 + (i % 3) * 0.04, startAngle: 0.9 + i * 1.7 },
            autoTalk: false,
            moving: true,
          },
          null,
        );
        a.x = gx + Math.cos(0.9 + i * 1.7) * 14;
        a.y = gy + Math.sin(0.9 + i * 1.7) * 6;
        guestActors.push(a);
        actors.push(a);
      });
    };
    guestSyncRef.current = syncGuestActors;

    // 이벤트 뱃지 — 가게 지붕 위에서 반짝인다 (광장 파티 단계는 광장 위)
    interface EventBadgeView {
      eventId: string;
      jobId: JobId | null;
      icon: string;
      scope: 'main' | 'surprise';
      marker: 'available' | 'ready_to_report';
      sprite: Sprite;
      x: number;
      y: number;
      phase: number;
      k: number;
    }
    let eventBadgeViews: EventBadgeView[] = [];
    /** 라운드9: 부탁 표시 — 새 부탁은 동글동글한 노란 말풍선 안 느낌표(!), 보고 대기는 초록 체크(✓) */
    const makeQuestMarkerCanvas = (marker: 'available' | 'ready_to_report'): HTMLCanvasElement => {
      const { canvas, ctx } = makeSurface(52, 62, 2);
      const yellow = marker === 'available';
      const c1 = yellow ? '#FFF4B8' : '#D8F3C9';
      const c2 = yellow ? '#FFD24A' : '#7BC77A';
      const edge = yellow ? '#E5A21E' : '#4C9F5B';
      // 말풍선 꼬리
      ctx.beginPath();
      ctx.moveTo(16, 42);
      ctx.lineTo(26, 59);
      ctx.lineTo(36, 42);
      ctx.closePath();
      ctx.fillStyle = c2;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#FFFDF8';
      ctx.stroke();
      // 동글동글 몸통
      const g = ctx.createRadialGradient(19, 16, 4, 26, 26, 24);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.45, c1);
      g.addColorStop(1, c2);
      ctx.beginPath();
      rrPath(ctx, 4, 4, 44, 40, 20);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#FFFDF8';
      ctx.stroke();
      rrPath(ctx, 4, 4, 44, 40, 20);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = edge;
      ctx.stroke();
      if (yellow) {
        // 느낌표 (!)
        ctx.fillStyle = '#B0641A';
        ctx.beginPath();
        rrPath(ctx, 23.2, 12, 5.6, 15, 2.8);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(26, 34.5, 3.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 초록 체크 (✓)
        ctx.beginPath();
        ctx.moveTo(15, 25);
        ctx.lineTo(23, 33);
        ctx.lineTo(38, 16);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 6.4;
        ctx.strokeStyle = '#FFFDF8';
        ctx.stroke();
        ctx.lineWidth = 4.2;
        ctx.strokeStyle = '#2F7D43';
        ctx.stroke();
      }
      return canvas;
    };

    const rebuildEventBadges = () => {
      for (const v of eventBadgeViews) {
        try {
          v.sprite.parent?.removeChild(v.sprite);
          v.sprite.destroy();
        } catch {
          /* noop */
        }
      }
      eventBadgeViews = [];
      const d = latest.current.data;
      const badges = eventBadgesOf(d);
      badges.forEach((b, i) => {
        let x = PLAZA.cx;
        let y = PLAZA.cy - 96;
        if (b.jobId) {
          const bd = d.buildings.find((bb) => bb.jobId === b.jobId);
          const def = bd ? PLOT_LAYOUT[bd.plotId] : undefined;
          if (!def) return;
          x = def.x + 112;
          y = def.y - SHOP_FOOTPRINT.ROOF_TOP + 100;
        }
        const sp = canvasSprite(makeQuestMarkerCanvas(b.marker), 2);
        sp.anchor.set(0.5, 1);
        sp.position.set(x, y);
        sp.zIndex = 50 + i;
        sp.label = `event-badge-${b.eventId}`;
        eventBadgeLayer.addChild(sp);
        eventBadgeViews.push({ eventId: b.eventId, jobId: b.jobId, icon: b.icon, scope: b.scope, marker: b.marker, sprite: sp, x, y, phase: i * 1.3, k: 1 });
      });
    };
    eventSyncRef.current = rebuildEventBadges;

    // 광장 전시 — 내가 만든 작품이 광장에 놓여 실제 마을 풍경이 된다 (라운드11: 지도 확장으로 x +320)
    const PLAZA_DISPLAY_SPOTS: Array<[number, number]> = [
      [1022, 910],
      [1078, 900],
      [966, 912],
    ];
    let plazaSprites: Container[] = [];
    const rebuildPlazaDisplay = () => {
      for (const c of plazaSprites) {
        try {
          c.parent?.removeChild(c);
          c.destroy({ children: true });
        } catch {
          /* noop */
        }
      }
      plazaSprites = [];
      const d = latest.current.data;
      const works = plazaDisplayWorksOf(d).slice(0, 3);
      works.forEach((w, i) => {
        const payload = workPayloadOf(w);
        const [px, py] = PLAZA_DISPLAY_SPOTS[i % PLAZA_DISPLAY_SPOTS.length];
        const cont = makeLayer('plaza-work-' + w.id);
        cont.position.set(px, py);
        const mat = new Graphics();
        mat.ellipse(0, 0, 30, 11).fill({ color: 0xfaf5ea, alpha: 0.82 });
        mat.ellipse(0, 0, 30, 11).stroke({ width: 2, color: 0xe3c48f, alpha: 0.9 });
        const shadow = new Graphics();
        shadow.ellipse(0, 1, 15, 5).fill({ color: 0x3a3528, alpha: 0.18 });
        cont.addChild(mat, shadow);
        if (payload) {
          // v1.2 — 그 작품을 그릴 직업 에셋이 메모리에 없으면(오프라인·캐시 없음) 빈 자리 대신 작은 액자 안내를 둔다
          const needJobs = [w.jobId, ...workPlacedJobIds(payload)];
          const ready = needJobs.every((j) => workJobAssetsReady(j));
          const c = ready ? renderWorkTransparentCanvas(payload, 96) : getFallbackWorkCanvas(w.jobId);
          const sp = canvasSprite(c, 2);
          sp.anchor.set(0.5, 1);
          sp.width = 72;
          sp.height = 72;
          sp.position.set(0, 5);
          cont.addChild(sp);
        }
        cont.zIndex = py;
        cont.label = `plaza-work-${w.id}`;
        depthLayer.addChild(cont);
        plazaSprites.push(cont);
      });
    };
    plazaSyncRef.current = rebuildPlazaDisplay;

    // 2차 개편(동물병원): 완치된 동물 친구가 약국 앞마당에 놀러 와 앉아 있다 — 약국 보상이 마을 풍경으로 보인다
    let curedSprites: Container[] = [];
    let curedBubbles: Array<{ sp: Sprite; animal: string }> = [];
    // v2.3: 오후에는 완치 동물 1마리가 광장까지 산책했다 돌아온다 (건강 리본을 달고)
    let curedWalker: { animal: string; route: Array<{ x: number; y: number }>; seg: number; t: number; pos: { x: number; y: number }; pause: number; cont: Container; bubble: Sprite | null } | null = null;
    const rebuildCuredVisitors = () => {
      curedWalker = null;
      for (const c of curedSprites) {
        try {
          c.parent?.removeChild(c);
          c.destroy({ children: true });
        } catch {
          /* noop */
        }
      }
      for (const b of curedBubbles) {
        try {
          b.sp.parent?.removeChild(b.sp);
          b.sp.destroy();
        } catch {
          /* noop */
        }
      }
      curedSprites = [];
      curedBubbles = [];
      const dNow = latest.current.data;
      const visitors = (dNow.village.curedVisitors ?? []).slice(0, 4);
      if (visitors.length === 0) return;
      // 약국(수의사 건물) 부지를 기준으로 앞마당 자리를 잡는다 — 가게를 옮겨 지어도 따라간다
      const vetB = dNow.buildings.find((b) => b.jobId === 'vet');
      const base = (vetB && PLOT_LAYOUT[vetB.plotId]) || PLOT_LAYOUT.p3;
      // 가게 앞뜰과 울타리 옆 잔디 — 바로 아래 텃밭(채소밭)은 피해 앉는다
      const spots: Array<[number, number]> = [
        [base.x - 96, base.y + 44],
        [base.x + 92, base.y + 42],
        [base.x + 214, base.y - 6],
        [base.x - 218, base.y + 30],
      ];
      visitors.forEach((v, i) => {
        const [px, py] = spots[i % spots.length];
        const cont = makeLayer('cured-visitor-' + v.animal);
        cont.position.set(px, py);
        const shadow = new Graphics();
        shadow.ellipse(0, 0, 22, 7.5).fill({ color: 0x3a3528, alpha: 0.26 });
        cont.addChild(shadow);
        // 스티커 배지 없이 3D 클레이 동물을 마을 크기에 맞게 직접 그린다
        const surf = makeSurface(90, 92, 2);
        const c = surf.canvas;
        const ctx = surf.ctx;
        const img = getImage(`vet/animal-${v.animal}.png`) as HTMLImageElement | undefined;
        if (img && img.width > 1) {
          const h = 82;
          const w = h * (img.width / img.height);
          ctx.drawImage(img, 45 - w / 2, 5, w, h);
        }
        // v2.3: 완치된 동물의 건강 리본 배지 (초록 리본)
        drawHealthRibbon(ctx, 72, 24, 11);
        const sp = canvasSprite(c, 2);
        sp.anchor.set(0.5, 1);
        sp.position.set(0, 3);
        cont.addChild(sp);
        const bub = getBubbleSprite('다 나았어요!', '#A8BCA1');
        const bs = canvasSprite(bub.canvas, 2);
        bs.anchor.set(0.5, 1);
        bs.scale.set(0.5);
        // 말풍선은 간판·이름표 위 레이어에 따로 둔다 — 가게 간판에 가리지 않게
        bs.position.set(px, py - 88);
        bubbleLayer.addChild(bs);
        curedBubbles.push({ sp: bs, animal: v.animal });
        cont.zIndex = py;
        cont.label = `cured-visitor-${v.animal}`;
        depthLayer.addChild(cont);
        curedSprites.push(cont);
      });
      // v2.3: 오후 산책 — 완치 동물 1마리가 동물병원 앞마당을 나와 광장 남서쪽까지 걸어갔다 돌아온다
      const walkPlan = curedWalkOf(dNow, dayPhaseOf(dNow));
      if (walkPlan) {
        const idx = visitors.findIndex((v) => v.animal === walkPlan.animal);
        const cont = idx >= 0 ? curedSprites[idx] : null;
        const first = walkPlan.route[0];
        if (cont && first) {
          curedWalker = {
            animal: walkPlan.animal,
            route: walkPlan.route,
            seg: 0,
            t: 0,
            pos: { x: first.x, y: first.y },
            pause: 0,
            cont,
            bubble: idx >= 0 ? curedBubbles[idx]?.sp ?? null : null,
          };
          cont.position.set(first.x, first.y);
          cont.zIndex = first.y;
          curedWalker.bubble?.position.set(first.x, first.y - 88);
        }
      }
    };
    curedSyncRef.current = rebuildCuredVisitors;

    // v3 5단계 — 마을 성장 풍경(분수·꽃 화단·노점·가로등·무대·배너): 성장 단계에 맞춰 depthLayer 에 그려 넣는다
    let growthSprites: Container[] = [];
    const rebuildGrowthScenery = () => {
      for (const c of growthSprites) {
        try {
          c.parent?.removeChild(c);
          c.destroy({ children: true });
        } catch {
          /* noop */
        }
      }
      growthSprites = [];
      const d = latest.current.data;
      const items = growthSceneryFor(growthLevelOf(d));
      for (const item of items) {
        const cont = makeLayer('growth-' + item.id);
        cont.position.set(item.x, item.y + growthSceneryBaseOffsetY(item));
        const sp = canvasSprite(renderGrowthSceneryCanvas(item), 2);
        sp.anchor.set(0.5, 1);
        sp.position.set(0, 0);
        cont.addChild(sp);
        cont.zIndex = item.y;
        cont.label = 'growth-' + item.id;
        depthLayer.addChild(cont);
        growthSprites.push(cont);
      }
    };
    growthSyncRef.current = rebuildGrowthScenery;

    /** 옷 착용이 바뀌면 주인공·가게 주민 스프라이트를 다시 그린다 (배우를 새로 만들지 않는다) */
    const syncWornLooks = () => {
      const d = latest.current.data;
      const apply = (actor: Actor, resident: Resident | null | undefined) => {
        if (!resident) return;
        const worn = wornLookFor(d, resident);
        const norm = getResidentSprite(resident.appearance, false, worn);
        const happy = getResidentSprite(resident.appearance, true, worn);
        actor.normTex = texFromCanvas(norm.canvas);
        actor.happyTex = texFromCanvas(happy.canvas);
        actor.sprite.texture = actor.waveTimer > 0 ? actor.happyTex : actor.normTex;
      };
      apply(player, protagonistOf(d) ?? d.residents[0]);
      for (const a of shopResidentActors) apply(a, d.residents.find((x) => x.id === a.residentId));
    };
    wornSyncRef.current = syncWornLooks;

    // ──────────────────────────────────────────────────────────
    // v2.3 (Phase 2 · 축 3) — 10개 직업 창작품의 ‘마을 흔적’
    //  · title/제목이 있는 작품 그림은 renderWorkTransparentCanvas — 에셋이 메모리에 없으면 작은 대체 액자
    //  · 작품을 지우거나 바꾸면 traceWorkOf 가 다음 최신으로 넘어가고 이 함수가 흔적을 다시 그린다
    // ──────────────────────────────────────────────────────────
    interface TraceView {
      kind: WorkKind;
      workId: string;
      title: string;
      x: number;
      y: number;
      rx: number;
      ry: number;
      visible: boolean;
      sprite: Container | null;
      bob?: { base: number; amp: number; speed: number; phase: number };
      extra?: Record<string, unknown>;
    }
    let traceLayers: Container[] = [];
    let traceViews: TraceView[] = [];
    let skyTrace: { visible: boolean; constellation: string; constellationId: string; edges: number[]; x: number; y: number; w: number; h: number; sprite: Container | null } | null = null;

    const traceBaseOf = (d: GameData, kind: WorkKind): { x: number; y: number } | null => {
      const b = d.buildings.find((x) => x.jobId === kind);
      const def = (b && PLOT_LAYOUT[b.plotId]) || PLOT_LAYOUT[JOB_BY_ID[kind]?.plotId ?? ''];
      return def ? { x: def.x, y: def.y } : null;
    };
    const traceWorkImage = (w: Work, size: number): { img: HTMLCanvasElement; ready: boolean } => {
      const payload = workPayloadOf(w);
      const needJobs = [w.jobId, ...(payload ? workPlacedJobIds(payload) : [])];
      const ready = !!payload && needJobs.every((j) => workJobAssetsReady(j));
      return { img: payload && ready ? renderWorkTransparentCanvas(payload, size) : getFallbackWorkCanvas(w.jobId), ready };
    };
    const addTraceCont = (label: string, cv: HTMLCanvasElement, x: number, yBottom: number, zY: number): Container => {
      const cont = makeLayer(label);
      cont.position.set(x, yBottom);
      const sp = canvasSprite(cv, 2);
      sp.anchor.set(0.5, 1);
      sp.position.set(0, 0);
      cont.addChild(sp);
      cont.zIndex = zY;
      cont.label = label;
      depthLayer.addChild(cont);
      traceLayers.push(cont);
      return cont;
    };

    const rebuildTraces = () => {
      for (const c of traceLayers) {
        try {
          c.parent?.removeChild(c);
          c.destroy({ children: true });
        } catch {
          /* noop */
        }
      }
      traceLayers = [];
      traceViews = [];
      skyTrace = null;
      const d = latest.current.data;
      const gLevel = growthLevelOf(d);
      const readyTag = (ready: boolean) => (ready ? 'r' : 'f');

      // 1) 제빵사 — 광장 피크닉 매트 (최신 빵·케이크 + 작은 김)
      {
        const w = traceWorkOf(d, 'baker');
        if (w) {
          const spot = TRACE_PLAZA_SPOTS.bakerPicnic;
          const { img, ready } = traceWorkImage(w, 78);
          const cv = cachedTraceCanvas(`baker:${w.id}:${w.updatedAt}:${readyTag(ready)}:${w.title}`, () => renderBakerPicnicTrace(img, w.title));
          addTraceCont(`trace-baker-${w.id}`, cv, spot.x, spot.y + 12, spot.y);
          traceViews.push({ kind: 'baker', workId: w.id, title: w.title, x: spot.x, y: spot.y, rx: spot.rx, ry: spot.ry, visible: true, sprite: null, extra: { artReady: ready } });
        }
      }
      // 2) 플로리스트 — 꽃 화단 두 곳 곁
      {
        const w = traceWorkOf(d, 'florist');
        if (w) {
          const spots = [TRACE_PLAZA_SPOTS.floristBed1, TRACE_PLAZA_SPOTS.floristBed2];
          let ready0 = false;
          spots.forEach((spot, i) => {
            const small = i === 1;
            const { img, ready } = traceWorkImage(w, small ? 50 : 60);
            if (i === 0) ready0 = ready;
            const cv = cachedTraceCanvas(`florist:${w.id}:${w.updatedAt}:${readyTag(ready)}:${small ? 1 : 0}`, () => renderFloristTrace(img, small));
            addTraceCont(`trace-florist-${i}`, cv, spot.x, spot.y + 8, spot.y);
          });
          traceViews.push({ kind: 'florist', workId: w.id, title: w.title, x: spots[0].x, y: spots[0].y, rx: spots[0].rx, ry: spots[0].ry, visible: true, sprite: null, extra: { spots: spots.map((s) => ({ x: s.x, y: s.y })), artReady: ready0 } });
        }
      }
      // 3) 수의사 — 동물병원 앞 돌봄 선반 (완치 동물·건강 리본은 rebuildCuredVisitors)
      {
        const w = traceWorkOf(d, 'vet');
        const base = traceBaseOf(d, 'vet');
        if (w && base && TRACE_SHOP_OFFSETS.vet) {
          const spot = traceShopSpot(base, TRACE_SHOP_OFFSETS.vet);
          const { img, ready } = traceWorkImage(w, 48);
          const cv = cachedTraceCanvas(`vet:${w.id}:${w.updatedAt}:${readyTag(ready)}`, () => renderVetShelfTrace(img));
          addTraceCont(`trace-vet-${w.id}`, cv, spot.x, spot.y + 8, spot.y);
          const curedCount = (d.village.curedVisitors ?? []).length;
          traceViews.push({ kind: 'vet', workId: w.id, title: w.title, x: spot.x, y: spot.y, rx: spot.rx, ry: spot.ry, visible: true, sprite: null, extra: { curedCount, ribbon: true, artReady: ready } });
        }
      }
      // 4) 패션디자이너 — 대표 옷·선물한 옷을 크루가 입고 다님 (D-4 산책 연동)
      {
        const wear = traceFashionWearOf(d);
        if (wear) {
          traceViews.push({ kind: 'fashion', workId: wear.work.id, title: wear.work.title, x: 0, y: 0, rx: 24, ry: 10, visible: true, sprite: null, extra: { wearerId: wear.resident.id, wearerName: wear.resident.name, derived: wear.derived } });
        }
      }
      // 5) 농부 — 장터 노점 위(성장 3 미만이면 같은 자리 나무 상자)
      {
        const w = traceWorkOf(d, 'farmer');
        if (w) {
          const onStall = gLevel >= 3;
          const spot = onStall ? TRACE_PLAZA_SPOTS.farmerStall : TRACE_PLAZA_SPOTS.farmerGround;
          const { img, ready } = traceWorkImage(w, 72);
          const cv = cachedTraceCanvas(`farmer:${w.id}:${w.updatedAt}:${readyTag(ready)}:${onStall ? 's' : 'g'}`, () => renderFarmerTrace(img, onStall));
          // 노점 위(onStall)에 얹을 때는 노점 스프라이트(g-stall zIndex 995)보다 앞에 그린다
          addTraceCont(`trace-farmer-${w.id}`, cv, spot.x, spot.y + (onStall ? 14 : 8), onStall ? 996 : spot.y);
          traceViews.push({ kind: 'farmer', workId: w.id, title: w.title, x: spot.x, y: spot.y, rx: spot.rx, ry: spot.ry, visible: true, sprite: null, extra: { onStall, artReady: ready } });
        }
      }
      // 6) 예술가 — 화실 앞 이젤
      {
        const w = traceWorkOf(d, 'artist');
        const base = traceBaseOf(d, 'artist');
        if (w && base && TRACE_SHOP_OFFSETS.artist) {
          const spot = traceShopSpot(base, TRACE_SHOP_OFFSETS.artist);
          const { img, ready } = traceWorkImage(w, 74);
          const cv = cachedTraceCanvas(`artist:${w.id}:${w.updatedAt}:${readyTag(ready)}`, () => renderArtistEaselTrace(img));
          addTraceCont(`trace-artist-${w.id}`, cv, spot.x, spot.y + 8, spot.y);
          traceViews.push({ kind: 'artist', workId: w.id, title: w.title, x: spot.x, y: spot.y, rx: spot.rx, ry: spot.ry, visible: true, sprite: null, extra: { plazaAlso: plazaDisplayWorksOf(d).some((x) => x.jobId === 'artist'), artReady: ready } });
        }
      }
      // 7) 작곡가 — 음악실 앞 음표 반짝임 (오르골 연주는 VillageScreen)
      {
        const w = traceWorkOf(d, 'composer');
        const base = traceBaseOf(d, 'composer');
        if (w && base && TRACE_SHOP_OFFSETS.composer) {
          const spot = traceShopSpot(base, TRACE_SHOP_OFFSETS.composer);
          const cv = cachedTraceCanvas(`composer:${w.id}:${w.updatedAt}`, () => renderComposerTrace());
          const cont = makeLayer(`trace-composer-${w.id}`);
          cont.position.set(spot.x, spot.y);
          const sp = canvasSprite(cv, 2);
          sp.anchor.set(0.5, 0.5);
          sp.position.set(0, -30);
          cont.addChild(sp);
          cont.zIndex = spot.y;
          cont.label = `trace-composer-${w.id}`;
          depthLayer.addChild(cont);
          traceLayers.push(cont);
          traceViews.push({ kind: 'composer', workId: w.id, title: w.title, x: spot.x, y: spot.y, rx: spot.rx, ry: spot.ry, visible: true, sprite: sp, bob: { base: -30, amp: 3.2, speed: 1.7, phase: 0.6 } });
        }
      }
      // 8) 별지기 — 저녁(dayPhase evening) 하늘의 별자리 띠
      {
        const sg = stargazerTraceOf(d);
        if (sg) {
          const spot = TRACE_PLAZA_SPOTS.stargazerSky;
          let sprite: Container | null = null;
          if (sg.visible) {
            // v2.4 — 저녁 하늘 배경에 스티커처럼 띄지 않도록 테두리·유리판 없는 부드러운 별자리 띠(soft)로 그린다
            const softSky = dayPhaseOf(d) === 'evening';
            const cv = cachedTraceCanvas(`sky:${sg.work.id}:${sg.work.updatedAt}:${sg.edges.join(',')}:${softSky ? 'soft' : 'plain'}`, () => renderConstellationSkyTrace(sg.payload, sg.edges, { soft: softSky }));
            const sp = canvasSprite(cv, 2);
            sp.anchor.set(0.5, 0.5);
            sp.position.set(spot.x, spot.y);
            sp.label = `trace-sky-${sg.work.id}`;
            skyLayer.addChild(sp);
            traceLayers.push(sp);
            sprite = sp;
          }
          skyTrace = { visible: sg.visible, constellation: sg.constellationName, constellationId: sg.constellationId, edges: sg.edges, x: spot.x, y: spot.y, w: SKY_TRACE_W, h: SKY_TRACE_H, sprite };
          traceViews.push({ kind: 'stargazer', workId: sg.work.id, title: sg.work.title, x: spot.x, y: spot.y, rx: spot.rx, ry: spot.ry, visible: sg.visible, sprite: null, extra: { constellation: sg.constellationName, constellationId: sg.constellationId, edges: sg.edges, eveningOnly: true } });
        }
      }
      // 9) 교사 — 학교 앞 이야기 게시판 (탭하면 3컷 동화 미리보기)
      {
        const w = traceWorkOf(d, 'teacher');
        const base = traceBaseOf(d, 'teacher');
        if (w && base) {
          const spot = boardSpotOf(base, STORY_BOARD_SPOT);
          const { img, ready } = traceWorkImage(w, 62);
          const cv = cachedTraceCanvas(`teacher:${w.id}:${w.updatedAt}:${readyTag(ready)}:${w.title}`, () => renderTeacherBoardTrace(img, w.title));
          addTraceCont(`trace-teacher-${w.id}`, cv, spot.x, spot.y + 8, spot.y);
          traceViews.push({ kind: 'teacher', workId: w.id, title: w.title, x: spot.x, y: spot.y, rx: spot.rx, ry: spot.ry, visible: true, sprite: null, extra: { boardTitle: w.title, artReady: ready } });
        }
      }
      // 10) 호텔리어 — 호텔 문 앞 웰컴 입간판 + 손님 1명
      {
        const w = traceWorkOf(d, 'hotelier');
        const base = traceBaseOf(d, 'hotelier');
        if (w && base) {
          const spot = boardSpotOf(base, HOTEL_WELCOME_SPOT);
          const cv = cachedTraceCanvas(`hotelier:${w.id}:${w.updatedAt}`, () => renderHotelierSignTrace(w));
          addTraceCont(`trace-hotelier-${w.id}`, cv, spot.x, spot.y + 8, spot.y);
          const guest = hotelWelcomeGuestOf(w);
          let guestDrawn = false;
          if (guest && residentComboReady(guest.appearance)) {
            const pos = hotelWelcomeGuestPos(base);
            const cont = makeLayer(`trace-hotel-guest-${guest.id}`);
            cont.position.set(pos.x, pos.y);
            const norm = getResidentSprite(guest.appearance, false, null);
            const sp = canvasSprite(norm.canvas, RESIDENT_DPR);
            sp.anchor.set(0.5, 1);
            cont.addChild(sp);
            cont.zIndex = pos.y;
            cont.label = `trace-hotel-guest-${guest.id}`;
            depthLayer.addChild(cont);
            traceLayers.push(cont);
            guestDrawn = true;
          }
          const hp = (w.payload ?? {}) as { card?: string; seal?: string };
          traceViews.push({ kind: 'hotelier', workId: w.id, title: w.title, x: spot.x, y: spot.y, rx: spot.rx, ry: spot.ry, visible: true, sprite: null, extra: { guest: guest?.name ?? null, guestDrawn, card: hp.card ?? null, seal: hp.seal ?? null } });
        }
      }
      syncWornLooks();
    };
    traceSyncRef.current = rebuildTraces;

    // ──────────────────────────────────────────────────────────
    // v2.4 (Phase 3 · 축 5) — 3단 조명: 틴트·오후 긴 그림자·저녁 불빛(glow)
    //  · 조명 키(phase·불빛 자리·성장 단계)가 바뀔 때만 다시 그리고, 알파는 transitionMs 동안 부드럽게 옮긴다.
    //  · reducedMotion 이면 트윈·깜빡임 없이 정적으로 바로 바꿔 준다.
    // ──────────────────────────────────────────────────────────
    let lightTint: Graphics | null = null;
    let lightGlowSprites: Sprite[] = [];
    let lightShadowSprites: Sprite[] = [];
    let lightCur = { tintAlpha: 0, tintColor: 0xfff3d6, glow: 0, shadow: 0 };
    let lightTarget = { tintAlpha: 0, tintColor: 0xfff3d6, glow: 0, shadow: 0 };
    let lightAnim: { t: number; dur: number; from: typeof lightCur } | null = null;
    let lightConstellationBlend: 'plain' | 'soft' = 'plain';
    let lightPhase: 'morning' | 'afternoon' | 'evening' = 'morning';
    const rebuildLighting = (instant = false) => {
      const spec = lightingOf(latest.current.data);
      lightPhase = spec.phase;
      lightConstellationBlend = spec.constellationBlend;
      // 1) 틴트 — 화면 전체를 덮는 반투명 사각형(깊이·하늘 위, 라벨 아래)
      if (lightTint) {
        if (lightTint.parent) lightTint.parent.removeChild(lightTint);
        lightTint.destroy();
        lightTint = null;
      }
      if (spec.tint) {
        const g = new Graphics();
        const BIGX = BG_EXT * 3;
        g.rect(-BIGX, -VILLAGE_BG_TOP - BG_EXT * 2, VILLAGE_W + BIGX * 2, VILLAGE_H + VILLAGE_BG_TOP + BG_EXT * 4).fill({ color: spec.tint.color, alpha: 1 });
        g.alpha = 0;
        tintLayer.addChild(g);
        lightTint = g;
      }
      // 2) 불빛(glow) — 발광(add) 레이어
      for (const sp of lightGlowSprites) {
        try {
          sp.parent?.removeChild(sp);
          sp.destroy();
        } catch {
          /* noop */
        }
      }
      lightGlowSprites = [];
      for (const gl of spec.glows) {
        // v2.4: 불빛은 공용 방사형 텍스처 한 장 + tint/alpha/크기 — 빛 번짐(원) 하나와 바닥 빛무리(납작한 타원) 하나
        const tile = texFromCanvas(glowTileCanvas());
        const halo = new Sprite(tile);
        halo.anchor.set(0.5, 0.5);
        halo.position.set(gl.x, gl.y);
        halo.width = gl.r * 2.6;
        halo.height = gl.r * 2.6;
        halo.tint = gl.color;
        halo.alpha = gl.alpha;
        // v2.4: 소프트웨어 GL(SwiftShader)에서 blendMode 'add' 스프라이트가 검은 사각형으로 나오는 경우가 있어
        //      일반 알파 블렌딩으로 그린다 — 흰 그라디언트 텍스처 × 색 tint × alpha 로 충분히 따뜻한 불빛 번짐이 된다.
        halo.label = `glow-${gl.kind}`;
        glowLayer.addChild(halo);
        lightGlowSprites.push(halo);
        const grx = gl.groundRx ?? gl.r * 1.1;
        if (gl.groundY !== undefined && grx > 0) {
          const gry = Math.min(56, grx * 0.42);
          const pool = new Sprite(tile);
          pool.anchor.set(0.5, 0.5);
          pool.position.set(gl.x, gl.groundY);
          pool.width = grx * 2.24;
          pool.height = gry * 2.24;
          pool.tint = gl.color;
          pool.alpha = gl.alpha * 0.46;
          pool.label = 'glow-ground';
          glowLayer.addChild(pool);
          lightGlowSprites.push(pool);
        }
      }
      // 3) 오후 긴 그림자 — 지면 바로 위 레이어
      for (const sp of lightShadowSprites) {
        try {
          sp.parent?.removeChild(sp);
          sp.destroy();
        } catch {
          /* noop */
        }
      }
      lightShadowSprites = [];
      for (const sh of spec.longShadows) {
        const ss = renderLongShadowSprite(sh);
        const sp = canvasSprite(ss.canvas, 2);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(ss.left + ss.w / 2, ss.top + ss.h / 2);
        sp.label = 'long-shadow';
        shadowLayer.addChild(sp);
        lightShadowSprites.push(sp);
      }
      const nextTarget = {
        tintAlpha: spec.tint?.alpha ?? 0,
        tintColor: spec.tint?.color ?? 0xfff3d6,
        glow: spec.glows.length > 0 ? 1 : 0,
        shadow: spec.longShadows.length > 0 ? 1 : 0,
      };
      lightTarget = nextTarget;
      if (instant || spec.transitionMs <= 0 || latest.current.reducedMotion) {
        lightCur = { ...nextTarget };
        lightAnim = null;
      } else {
        lightAnim = { t: 0, dur: spec.transitionMs, from: { ...lightCur } };
      }
      applyLightingVisuals();
    };
    const applyLightingVisuals = () => {
      if (lightTint) lightTint.alpha = lightCur.tintAlpha;
      glowLayer.alpha = lightCur.glow;
      glowLayer.visible = lightCur.glow > 0.001;
      shadowLayer.alpha = lightCur.shadow;
      shadowLayer.visible = lightCur.shadow > 0.001;
    };
    const lightingSync = () => rebuildLighting(false);
    lightingSyncRef.current = lightingSync;

    // ── v3.0 (Phase 4 · 축 2) — 실제 광장이 무대가 되는 연출 ──
    let plazaStageView: PlazaStageView | null = null;
    let plazaStageMeta: PlazaStageMeta = {
      active: false,
      tableauId: null,
      templateId: null,
      hostKind: null,
      title: null,
      day: null,
      participantJobIds: [],
      workCount: 0,
      crowdCount: 0,
      propCount: 0,
      emptySlots: 0,
      props: [],
      works: [],
      crowd: [],
    };
    const rebuildPlazaStage = () => {
      plazaStageView?.destroy();
      plazaStageView = null;
      plazaStageMeta = { ...plazaStageMeta, active: false, tableauId: null, templateId: null, hostKind: null, title: null, day: null, participantJobIds: [], workCount: 0, crowdCount: 0, propCount: 0, emptySlots: 0, props: [], works: [], crowd: [] };
      const d = latest.current.data;
      const stage = activePlazaStageOf(d);
      if (!stage) return;
      const view = buildPlazaStageView({
        data: d,
        stage,
        reducedMotion: latest.current.reducedMotion,
        fallbackWorkOf: (jobId) => getFallbackWorkCanvas(jobId),
        workAssetsReady: (w) => {
          const payload = workPayloadOf(w);
          if (!payload) return false;
          return [w.jobId, ...workPlacedJobIds(payload)].every((j) => workJobAssetsReady(j));
        },
      });
      if (!view) return;
      plazaStageView = view;
      plazaStageMeta = view.meta;
      depthLayer.addChild(view.root);
    };
    plazaStageSyncRef.current = rebuildPlazaStage;

    syncGuestActors();
    rebuildEventBadges();
    rebuildPlazaDisplay();
    rebuildCuredVisitors();
    rebuildGrowthScenery();
    rebuildTraces();
    rebuildLighting(true);
    rebuildPlazaStage();

    // ── 마을 내 주인공 이동: 선택 링 + 목표로 걸어가기 ──
    let playerSelected = false;
    let playerTarget: { x: number; y: number } | null = null;
    /** 다리 경유 등 여러 구간을 차례로 걷기 위한 남은 경로 */
    let playerPath: Array<{ x: number; y: number }> = [];
    /** 실제로 목표를 향해 걷고 있는 동안에만 true ('걷는 중' 표시용) */
    let playerWalking = false;
    /** 스냅샷의 이름표 크기 계산용 — 마지막 프레임의 이름표 화면 배율 */
    let lastTagScreenScale = 1;
    const playerRing = new Graphics();
    playerRing.ellipse(0, 0, 45, 17).fill({ color: 0xe8b6b5, alpha: 0.24 });
    playerRing.ellipse(0, 0, 45, 17).stroke({ width: 3, color: 0xd98f8f, alpha: 0.95 });
    playerRing.visible = false;
    player.container.addChildAt(playerRing, 0);
    const setPlayerSelected = (v: boolean) => {
      if (playerSelected === v) return;
      playerSelected = v;
      playerRing.visible = v;
      try {
        latest.current.onPlayerSelectChange?.(v);
      } catch {
        /* ignore */
      }
    };
    const setPlayerWalking = (v: boolean) => {
      if (playerWalking === v) return;
      playerWalking = v;
      try {
        latest.current.onPlayerWalkChange?.(v);
      } catch {
        /* ignore */
      }
    };
    // 라운드9: 다리 건너 장거리 이동도 답답하지 않게 경쾌한 속도로
    const PLAYER_WALK_SPEED = 430; // 월드 px / 초
    /** 도착하면 알릴 목적지 — 가게 문 앞(입장 확인) 또는 빈터 앞(짓기) */
    let pendingArrive: { kind: 'building'; jobId: JobId } | { kind: 'plot'; plotId: string; futureJob?: JobDefinition } | { kind: 'home' } | null = null;
    /**
     * 탭한 월드 좌표로 걷는 경로를 만든다.
     * 시냇물·건물 안은 걸을 수 없고, 강 건너편은 나무다리를 경유하며, 막힌 길이면 갈 수 있는 데까지만 걷는다.
     */
    const startPlayerWalk = (lx: number, ly: number): boolean => {
      const obstacles = obstaclesNow();
      // 지금 서 있는 곳이 혹시 막힌 곳이면 가까운 걸을 수 있는 땅을 기준으로 경로를 잡는다
      const from = isWalkablePoint(player.x, player.y, obstacles) ? { x: player.x, y: player.y } : { x: PLAYER_HOME.x, y: PLAYER_HOME.y };
      const plan = planWalk(from, { x: lx, y: ly }, obstacles);
      if (plan.path.length === 0) {
        sound.play('softError');
        return false;
      }
      // 다른 길·빈터를 누르면 기존 목적(입장 확인·빈터 짓기)은 취소하고 새 방향으로 바로 걷는다
      pendingArrive = null;
      playerPath = plan.path.map((p) => ({ ...p }));
      playerTarget = playerPath[0];
      player.moving = true;
      setPlayerWalking(true);
      selectedPlot = null;
      syncSelectionVisuals();
      // 선택(이동 모드)은 유지한다 — 한 번 걷고 나서도 이어서 다른 곳을 누르면 바로 걸어간다
      sound.play('tap');
      return true;
    };

    /** 라운드9: 그 건물 문 앞까지 길/다리를 따라 걸어가게 한다 — 도착하면 onArriveBuilding */
    const startWalkToBuilding = (jobId: JobId): boolean => {
      focusedShopJobId = jobId;
      const d = latest.current.data;
      const b = d.buildings.find((x) => x.jobId === jobId);
      const def = b ? PLOT_LAYOUT[b.plotId] : undefined;
      if (!def) return false;
      const obstacles = buildObstacles(d.buildings, growthLevelOf(d));
      const door = doorFrontOf(def.x, def.y, obstacles);
      // 이미 문 앞에 서 있으면 바로 확인으로 (라운드9: 건물로 걸어가는 것은 '이동 모드 선택'이 아니다 —
      // 주인공 선택 링·'걸어갈 길을 눌러 주세요' 배너가 끼어들지 않게 setPlayerSelected 는 건드리지 않는다)
      if (Math.hypot(player.x - door.x, player.y - door.y) < 34 && !playerTarget) {
        sound.play('select');
        latest.current.onArriveBuilding?.(jobId);
        return true;
      }
      const from = isWalkablePoint(player.x, player.y, obstacles) ? { x: player.x, y: player.y } : { x: PLAYER_HOME.x, y: PLAYER_HOME.y };
      const plan = planWalk(from, door, obstacles);
      if (plan.path.length === 0) {
        sound.play('softError');
        return false;
      }
      pendingArrive = { kind: 'building', jobId };
      playerPath = plan.path.map((p) => ({ ...p }));
      playerTarget = playerPath[0];
      player.moving = true;
      setPlayerSelected(false);
      setPlayerWalking(true);
      selectedPlot = null;
      syncSelectionVisuals();
      sound.play('tap');
      return true;
    };

    /** v2.4: 주인공의 집 문 앞까지 걸어간 뒤 도착하면 onEnterHome — 메뉴「내 집」·오늘 모달에서 집으로 갈 때 쓴다 */
    const startWalkToHome = (): boolean => {
      const d = latest.current.data;
      const obstacles = buildObstacles(d.buildings, growthLevelOf(d));
      const door = doorFrontOf(HOME_ANCHOR.x, HOME_ANCHOR.y, obstacles);
      if (Math.hypot(player.x - door.x, player.y - door.y) < 34 && !playerTarget) {
        sound.play('whoosh');
        latest.current.onEnterHome?.();
        return true;
      }
      const from = isWalkablePoint(player.x, player.y, obstacles) ? { x: player.x, y: player.y } : { x: PLAYER_HOME.x, y: PLAYER_HOME.y };
      const plan = planWalk(from, door, obstacles);
      if (plan.path.length === 0) {
        sound.play('softError');
        return false;
      }
      pendingArrive = { kind: 'home' };
      playerPath = plan.path.map((p) => ({ ...p }));
      playerTarget = playerPath[0];
      player.moving = true;
      setPlayerSelected(false);
      setPlayerWalking(true);
      selectedPlot = null;
      syncSelectionVisuals();
      sound.play('tap');
      return true;
    };

    /** 라운드9: 빈터 표지판 앞까지 걸어가게 한다 — 도착하면 onArrivePlot */
    const startWalkToPlot = (plotId: string, futureJob?: JobDefinition): boolean => {
      const def = PLOT_LAYOUT[plotId];
      if (!def) return false;
      const obstacles = obstaclesNow();
      const front = plotFrontOf(def.x, def.y, obstacles);
      if (Math.hypot(player.x - front.x, player.y - front.y) < 30 && !playerTarget) {
        sound.play('select');
        latest.current.onArrivePlot?.(plotId, futureJob);
        return true;
      }
      const from = isWalkablePoint(player.x, player.y, obstacles) ? { x: player.x, y: player.y } : { x: PLAYER_HOME.x, y: PLAYER_HOME.y };
      const plan = planWalk(from, front, obstacles);
      if (plan.path.length === 0) {
        sound.play('softError');
        return false;
      }
      pendingArrive = { kind: 'plot', plotId, futureJob };
      playerPath = plan.path.map((p) => ({ ...p }));
      playerTarget = playerPath[0];
      player.moving = true;
      setPlayerSelected(false);
      setPlayerWalking(true);
      selectedPlot = null;
      syncSelectionVisuals();
      sound.play('tap');
      return true;
    };

    /** 라운드9: 걷던 주인공을 그 자리에 멈춘다 (주인공을 한 번 탭했을 때) */
    const stopPlayerWalk = () => {
      if (!playerTarget && !player.moving) return;
      playerTarget = null;
      playerPath = [];
      player.moving = false;
      pendingArrive = null;
      setPlayerWalking(false);
    };

    // ── 말풍선: 한 번에 딱 1개만 (겹침 없음) ──
    let activeBubble: { actor: Actor; sprite: Sprite; timer: number; dur: number; w: number; h: number; text: string; accent: string; tailQ: number; tailEdge: BubbleTailEdge; choice: number; direct: boolean; world: boolean } | null = null;
    const clearBubble = () => {
      if (!activeBubble) return;
      const a = activeBubble.actor;
      if (activeBubble.sprite.parent) bubbleLayer.removeChild(activeBubble.sprite);
      activeBubble.sprite.destroy();
      a.bubble = null;
      a.sprite.texture = a.normTex;
      activeBubble = null;
    };
    const showBubble = (a: Actor, text: string, dur = 3.5, direct = false, world = false) => {
      clearBubble();
      const accent = a.key === 'mina' ? '#A8BCA1' : a.key === 'toto' ? '#7598B2' : a.key === 'player' ? '#D9A07F' : a.jobId ? jobAccent(a.jobId) : '#A8BCA1';
      const bub = getBubbleSprite(text, accent);
      const sp = canvasSprite(bub.canvas, 2);
      sp.anchor.set(0.5, 1);
      sp.zIndex = 100000;
      bubbleLayer.addChild(sp);
      activeBubble = { actor: a, sprite: sp, timer: dur, dur, w: bub.w, h: bub.h, text, accent, tailQ: 12, tailEdge: 'bottom', choice: 0, direct, world };
      a.bubble = text;
      a.waveTimer = 1.6;
      a.sprite.texture = a.happyTex;
    };

    // v1.3 — 주변 대사는 12~15자 안팎의 짧은 한마디로 다듬는다 (지시·안내는 힌트·수첩이 맡는다)
    const nextLine = (a: Actor, direct = true) => {
      let text: string;
      if (a.key === 'mina') text = ambientLine('mina', a.lineIdx);
      else if (a.key === 'toto') text = ambientLine('toto', a.lineIdx);
      else if (a.key === 'player') text = a.lines[a.lineIdx % Math.max(1, a.lines.length)] ?? '안녕! 같이 걸어 볼까?';
      else text = shortenAmbient(a.lines[a.lineIdx % Math.max(1, a.lines.length)] ?? '안녕! 좋은 하루야.');
      a.lineIdx += 1;
      showBubble(a, text, 3.5, direct);
      if (direct && a.key !== 'player') latest.current.onNpcTalk(a.name, text);
    };

    // ──────────────────────────────────────────────────────────
    // v2.2 (Phase 1) 살아있는 주민 — 하루 동선(crewScheduleOf)을 가게 크루 배우에 적용
    //  · 아침: 가게 앞 산책 · 오후: 단짝 방문 + 일반 교류/D-2 벤치/D-3 감상/D-4 옷 산책 · 저녁: 귀가(D-5)
    //  · 도착하면 계획된 대화 묶음(talkKey)을 말풍선으로 차례로 나누고, 저녁에는 문 안으로 사라진다
    // ──────────────────────────────────────────────────────────
    let schedule: CrewSchedule = crewScheduleOf(latest.current.data, dayPhaseOf(latest.current.data));
    let schedClock = 0;
    let schedPhaseKey = '';
    interface QueuedTalk { actor: Actor; text: string; at: number; }
    const queuedTalks: QueuedTalk[] = [];
    const startedTalkKeys = new Set<string>();
    const CREW_WALK_SPEED = 96; // 월드 px/초 — 산책하듯 천천히

    const crewActorByResident = (residentId: string) => shopResidentActors.find((a) => a.residentId === residentId) ?? null;

    const enqueueTalkKey = (key: string | null | undefined) => {
      if (!key || startedTalkKeys.has(key)) return;
      startedTalkKeys.add(key);
      const talks = schedule.talks.filter((t) => t.talkKey === key).sort((a, b) => a.order - b.order);
      let delay = 0.25;
      for (const t of talks) {
        const a = crewActorByResident(t.residentId);
        if (!a) continue;
        queuedTalks.push({ actor: a, text: t.text, at: schedClock + delay });
        delay += 3.0;
      }
    };

    const applyPlanToActor = (a: Actor, plan: CrewPlan | null | undefined, keepProgress: boolean) => {
      const prev = a.plan ?? null;
      a.plan = plan ?? null;
      if (!plan) {
        a.route = null;
        a.state = 'wander';
        return;
      }
      if (keepProgress && prev && prev.zone === plan.zone && prev.talkKey === plan.talkKey && prev.anchor.x === plan.anchor.x && prev.anchor.y === plan.anchor.y) {
        return; // 같은 계획이면 걷던 길·머물던 자리를 그대로 이어 간다
      }
      a.container.alpha = 1;
      a.fadeTimer = 0;
      if (plan.zone === 'shop') {
        a.route = null;
        a.state = 'wander';
        a.place = { ...plan.shopAnchor };
        a.x = plan.shopAnchor.x;
        a.y = plan.shopAnchor.y;
        a.wander = { cx: plan.shopAnchor.x, cy: plan.shopAnchor.y, rx: 24, ry: 11, speed: a.wander?.speed ?? 0.24, startAngle: a.wander?.startAngle ?? 0.7 };
        return;
      }
      if (plan.zone === 'home') {
        if (plan.route && plan.route.length > 0) {
          const from = a.place ?? plan.shopAnchor;
          a.x = from.x;
          a.y = from.y;
          a.route = plan.route;
          a.routeIdx = 0;
          a.state = 'walking';
        } else {
          a.route = null;
          a.state = 'home';
          a.x = plan.shopAnchor.x;
          a.y = plan.shopAnchor.y;
          a.place = { ...plan.shopAnchor };
          a.fadeTimer = 2.2 + (a.phase % 1) * 1.4;
        }
        return;
      }
      if (plan.route && plan.route.length > 0) {
        const from = a.place ?? plan.shopAnchor;
        a.x = from.x;
        a.y = from.y;
        a.route = plan.route;
        a.routeIdx = 0;
        a.state = 'walking';
      } else {
        a.route = null;
        a.state = 'stay';
        a.x = plan.anchor.x;
        a.y = plan.anchor.y;
        a.place = { ...plan.anchor };
        enqueueTalkKey(plan.talkKey);
      }
    };

    const onCrewArrived = (a: Actor) => {
      const plan = a.plan;
      a.route = null;
      a.routeIdx = 0;
      a.moving = false;
      if (!plan) {
        a.state = 'wander';
        return;
      }
      a.place = plan.zone === 'walk' ? { ...plan.shopAnchor } : { ...plan.anchor };
      a.state = plan.zone === 'home' ? 'home' : 'stay';
      if (plan.zone === 'home') {
        a.fadeTimer = 0.9;
      }
      enqueueTalkKey(plan.talkKey);
    };

    const applySchedule = () => {
      const d = latest.current.data;
      const phase = dayPhaseOf(d);
      const key = `${d.village.day}|${phase}`;
      const fresh = key !== schedPhaseKey;
      schedPhaseKey = key;
      schedule = crewScheduleOf(d, phase);
      if (fresh) {
        // 새 시간대/새 날 — 대화 기록을 새로 시작하고 배우를 새 계획의 출발점에 놓는다
        queuedTalks.length = 0;
        startedTalkKeys.clear();
      }
      for (const a of shopResidentActors) {
        const plan = schedule.plans.find((p) => p.residentId === a.residentId) ?? null;
        applyPlanToActor(a, plan, !fresh);
      }
    };
    scheduleSyncRef.current = applySchedule;

    // ‘…’ 표시 — 이야기의 동기(offer)가 열린 가게 크루 위에 은은하게 (느낌표 ! 대신)
    interface OfferDotView { jobId: JobId; sprite: Sprite; phase: number; }
    let offerDotViews: OfferDotView[] = [];
    const makeOfferDotsCanvas = (accent: string): HTMLCanvasElement => {
      const { canvas, ctx } = makeSurface(46, 36, 2);
      ctx.beginPath();
      rrPath(ctx, 3, 3, 40, 28, 14);
      ctx.fillStyle = '#FFFDF8';
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = accent;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(14, 29);
      ctx.lineTo(23, 35);
      ctx.lineTo(26, 29);
      ctx.closePath();
      ctx.fillStyle = '#FFFDF8';
      ctx.fill();
      for (const dx of [14, 23, 32]) {
        ctx.beginPath();
        ctx.arc(dx, 17, 2.7, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
      }
      return canvas;
    };
    const rebuildOfferDots = () => {
      for (const v of offerDotViews) {
        try {
          v.sprite.parent?.removeChild(v.sprite);
          v.sprite.destroy();
        } catch {
          /* noop */
        }
      }
      offerDotViews = [];
      const d = latest.current.data;
      offerMarkersOf(d).forEach((m, i) => {
        const accent = jobAccent(m.jobId);
        const sp = canvasSprite(makeOfferDotsCanvas(accent), 2);
        sp.anchor.set(0.5, 1);
        sp.zIndex = 80 + i;
        sp.label = `offer-dots-${m.jobId}`;
        eventBadgeLayer.addChild(sp);
        offerDotViews.push({ jobId: m.jobId, sprite: sp, phase: i * 1.7 });
      });
    };
    offerDotSyncRef.current = rebuildOfferDots;

    // 첫 말풍선은 화면의 다른 문장(힌트·토스트)이 없을 때만 조용히 띄운다
    mina.bubbleCooldown = 0.9;
    toto.lineIdx = 1;
    toto.bubbleCooldown = 3.2;
    applySchedule();
    rebuildOfferDots();

    // ── 카메라: 전체 보기(fit) / 기본 보기(포커스) — HUD 점유 영역을 뺀 자리에 맞춘다 ──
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
    /** 상단 HUD(상단 바·주인공 칩·성장 배지·힌트)의 호스트 기준 사각형 — 가게 이름표가 HUD 뒤로 숨지 않게 가로 범위가 겹칠 때만 내린다 */
    let topHudRects: Rect[] = [];

    const measureInsets = () => {
      const hr = host.getBoundingClientRect();
      let top = 0;
      let bottom = 0;
      let left = 0;
      let right = 0;
      const rects: Rect[] = [];
      const add = (r: DOMRect) => {
        if (r.width < 2 || r.height < 2) return;
        const cyC = r.top + r.height / 2;
        if (cyC < hr.top + hr.height * 0.5) {
          top = Math.max(top, r.bottom - hr.top);
          rects.push({ l: r.left - hr.left, t: r.top - hr.top, r: r.right - hr.left, b: r.bottom - hr.top });
        } else bottom = Math.max(bottom, hr.bottom - r.top);
      };
      // v1.3 보정 — 잠깐 떴다 사라지는 하단 안내 배너(.village-hint-wrap)는 카메라 여백에서 뺀다.
      //   배너가 떠 있는 순간에 마을에 들어오느냐에 따라 시작 배율·전체 보기 크기가 달라지던 것을 막는다.
      for (const q of ['.village-screen .hud', '.village-player-bar', '.village-player-chip', '.village-growth', '.village-growth-badge', '.map-controls', '.layout-banner', '.village-finale-banner', '.village-player-banner']) {
        const el = document.querySelector(q) as HTMLElement | null;
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
        const rr = el.getBoundingClientRect();
        add(rr);
      }
      topHudRects = rects;
      // 어떤 경우에도 가용 영역이 남도록 상·하 여백을 절반 이하로 제한한다
      const cap = Math.max(20, hr.height * 0.5 - 12);
      insets = { top: Math.min(top, cap), bottom: Math.min(bottom, cap), left, right };
    };

    const contentBounds = () => {
      const data = latest.current.data;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      const ext = (x0: number, y0: number, x1: number, y1: number) => {
        minX = Math.min(minX, x0);
        minY = Math.min(minY, y0);
        maxX = Math.max(maxX, x1);
        maxY = Math.max(maxY, y1);
      };
      const builtPlots = new Set(data.buildings.map((b) => b.plotId));
      for (const pid of VILLAGE_PLOT_IDS) {
        const d = PLOT_LAYOUT[pid];
        if (!d) continue;
        if (builtPlots.has(pid)) continue;
        ext(d.x - PLOT_FOOTPRINT.HALF_W, d.y - PLOT_FOOTPRINT.TOP, d.x + PLOT_FOOTPRINT.HALF_W, d.y + PLOT_FOOTPRINT.BOTTOM);
      }
      for (const b of data.buildings) {
        const d = PLOT_LAYOUT[b.plotId];
        if (!d) continue;
        // 라운드13 2단계: 전체 보기 한 번에 가게 간판 라벨(위 ±340)과 앞마당 크루 이름표(+104)까지 다 들어오게 담는다
        ext(d.x - SHOP_FOOTPRINT.HALF_W, d.y - 348, d.x + SHOP_FOOTPRINT.HALF_W, Math.max(d.y + SHOP_FOOTPRINT.FOOT, d.y + 108));
      }
      return { minX, minY, maxX, maxY };
    };

    /** 카메라 중심을 지도 배경(3040×1900) 경계 안으로 제한한다 — 지도 밖 빈 곳으로 끌려나가지 않는다 */
    const clampMapX = (cx: number, S: number) => {
      const half = view.vw / (2 * S);
      const span = MAP_BOUNDS.maxX - MAP_BOUNDS.minX;
      if (half * 2 >= span) return (MAP_BOUNDS.minX + MAP_BOUNDS.maxX) / 2;
      return clamp(cx, MAP_BOUNDS.minX + half, MAP_BOUNDS.maxX - half);
    };
    const clampMapY = (cy: number, S: number) => {
      const half = view.vh / (2 * S);
      const span = MAP_BOUNDS.maxY - MAP_BOUNDS.minY;
      if (half * 2 >= span) return (MAP_BOUNDS.minY + MAP_BOUNDS.maxY) / 2;
      return clamp(cy, MAP_BOUNDS.minY + half, MAP_BOUNDS.maxY - half);
    };
    /**
     * 포커스·드래그 카메라용 제한 — 지도 경계(MAP_BOUNDS) 밖으로 빈 배경이 한쪽으로 과도하게 비지 않게 막는다.
     *  - 좌우: clampMapX 와 같은 엄격한 제한(기울어 비지 않음)
     *  - 상하: 상·하단 HUD 가 덮는 띠만큼만 여유(overTop/overBottom) — p7·p2 같은 위쪽 끝 부지 가게를
     *    비출 때 가게·간판이 상단 HUD 밑으로 밀려 들어가지 않게 하기 위함이다
     */
    const clampFocusCam = (cx: number, cy: number, S: number) => {
      const halfW = view.vw / (2 * S);
      const halfH = view.vh / (2 * S);
      const spanX = MAP_BOUNDS.maxX - MAP_BOUNDS.minX;
      const overTop = Math.min(Math.max(0, insets.top), view.vh * 0.4) / S;
      const overBottom = Math.min(Math.max(0, insets.bottom), view.vh * 0.4) / S;
      const xF = halfW * 2 >= spanX ? (MAP_BOUNDS.minX + MAP_BOUNDS.maxX) / 2 : clamp(cx, MAP_BOUNDS.minX + halfW, MAP_BOUNDS.maxX - halfW);
      const lo = MAP_BOUNDS.minY + halfH - overTop;
      const hi = MAP_BOUNDS.maxY - halfH + overBottom;
      const yF = lo >= hi ? (MAP_BOUNDS.minY + MAP_BOUNDS.maxY) / 2 : clamp(cy, lo, hi);
      return { cx: xF, cy: yF };
    };

    /**
     * 전체 보기: 10개 부지와 모든 가게 지붕·간판이 한눈에 들어오는 배율·중심.
     * v3 8+9단계 시안 피드백 — 좌우 HUD(insets.left/right)를 피해 지도를 한쪽으로 밀던 보정을 없애고,
     * 지도(부지·가게)가 화면 가로 정중앙(targetX = view.vw / 2)에 놓이도록 좌우 대칭 여백만 둔다.
     * 상하로는 상단 HUD(상단 바·주인공 칩·성장 배지) 아래로만 내려오게 insets.top·insets.bottom 만 고려한다.
     */
    const computeFit = () => {
      const b = contentBounds();
      // 라운드10: 전체 보기에서 하단 챕터(아래쪽 부지·건물)가 화면 밖이나 하단 버튼 뒤로 잘리지 않도록
      // 상·하 HUD(안내 배지·지도 버튼)가 실제로 덮는 만큼(최대 72px·화면 높이의 28%)을 안전 여백으로 뺀다.
      const insetCap = Math.min(72, view.vh * 0.28);
      const fitTop = Math.min(Math.max(0, insets.top), insetCap);
      const fitBottom = Math.min(Math.max(10, insets.bottom), insetCap);
      const fitSide = 6; // 좌우 같은 여백 — 좌우 HUD insets 는 쓰지 않는다
      const availW = Math.max(60, view.vw - fitSide * 2);
      const availH = Math.max(60, view.vh - fitTop - fitBottom);
      const cw = Math.max(1, b.maxX - b.minX);
      const ch = Math.max(1, b.maxY - b.minY);
      const scale = Math.max(0.05, Math.min(availW / cw, availH / ch));
      const cX = (b.minX + b.maxX) / 2;
      const cY = (b.minY + b.maxY) / 2;
      // 화면 가로 정중앙(targetX = view.vw / 2) 기준 — 콘텐츠 중심을 그대로 정중앙에 둔다
      const targetY = fitTop + availH / 2; // 상단 HUD 아래 ~ 하단 여백의 가운데
      // 가로: 콘텐츠 중심을 화면 정중앙에 둔다 — 좌우 여백이 정확히 같아진다.
      //  지도 배경(3040)이 화면보다 넓어질 만큼 확대된 경우에만 지도 경계 안으로 제한한다.
      const cx = (MAP_BOUNDS.maxX - MAP_BOUNDS.minX) * scale <= view.vw ? cX : clampMapX(cX, scale);
      // 세로: 콘텐츠 중심을 상단 HUD 아래 가운데에 둔다 — 지도 중심으로 강제하지 않는다
      const cy = cY + (view.vh / 2 - targetY) / scale;
      return { scale, cx, cy, box: b };
    };

    /** 기본 보기: 현재 열린 가게들(지붕·간판·앞마당)을 중심으로 담는다 — 가게가 가장 또렷하게 보이도록 */
    const focusBounds = () => {
      const data = latest.current.data;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      const ext = (x0: number, y0: number, x1: number, y1: number) => {
        minX = Math.min(minX, x0);
        minY = Math.min(minY, y0);
        maxX = Math.max(maxX, x1);
        maxY = Math.max(maxY, y1);
      };
      for (const b of data.buildings) {
        const d = PLOT_LAYOUT[b.plotId];
        if (!d) continue;
        // 지붕 위 간판 라벨(가게 이름 알약)까지 포함하고, 위쪽 여유를 넉넉히 둬 상단 안내 배너와 겹치지 않게 한다
        ext(d.x - 205, d.y - 340, d.x + 205, d.y + 86);
      }
      if (!Number.isFinite(minX)) {
        // 건물이 없을 때만 광장·앞마당을 기준으로
        ext(PLAZA.cx - 250, PLAZA.cy - 130, PLAZA.cx + 250, PLAZA.cy + 200);
        ext(PLAYER_HOME.x - 70, PLAYER_HOME.y - 170, PLAYER_HOME.x + 70, PLAYER_HOME.y + 40);
      }
      // 너무 좁지 않게 최소 영역을 둔다
      const w = Math.max(560, maxX - minX);
      const h = Math.max(360, maxY - minY);
      const cx = minX + (maxX - minX) / 2;
      const cy = minY + (maxY - minY) / 2;
      return { cx, cy, w, h };
    };
    const computeFocus = (fit: { scale: number; cx: number; cy: number }) => {
      const fr = focusBounds();
      const availW = Math.max(60, view.vw - insets.left - insets.right);
      const availH = Math.max(60, view.vh - insets.top - insets.bottom - 22);
      const raw = Math.min(1.05, Math.max(0.05, Math.min(availW / fr.w, availH / fr.h)));
      // 좁은 화면에서 포커스 배율이 전체 보기와 비슷하면 처음부터 마을 전체가 보이게 한다
      if (raw < fit.scale * 1.12) return { scale: fit.scale, cx: fit.cx, cy: fit.cy, rect: fr };
      const targetX = view.vw / 2; // 좌우 HUD insets 없이 화면 가로 정중앙 기준
      const targetY = insets.top + (view.vh - insets.top - insets.bottom) / 2;
      const rawCx = fr.cx + (view.vw / 2 - targetX) / raw;
      const rawCy = fr.cy + (view.vh / 2 - targetY) / raw;
      // 지도 실제 경계(MAP_BOUNDS) 밖으로 한쪽이 과도하게 비지 않도록 제한한다 (상·하 HUD 띠만큼만 여유)
      const camF = clampFocusCam(rawCx, rawCy, raw);
      const cxF = camF.cx;
      const cyF = camF.cy;
      return {
        scale: raw,
        cx: cxF,
        cy: cyF,
        rect: fr,
      };
    };
    /**
     * v1.3 — 가까운 거리 진입. 전체 보기(올리브 여백 + 작은 지도) 대신, 마지막으로 나온 가게(또는 첫 가게·주인공)를
     * 중심으로 주변 가게 2~3곳과 주민이 보이는 배율에서 시작한다. 전체 보기·확대·축소는 그대로 쓸 수 있다.
     */
    const computeStreet = (fit: { scale: number; cx: number; cy: number }) => {
      const d = latest.current.data;
      const availW = Math.max(60, view.vw - insets.left - insets.right);
      const availH = Math.max(60, view.vh - insets.top - insets.bottom);
      const targetY = insets.top + availH / 2;
      const anchorJob = streetAnchorJobId(d.buildings, latest.current.spawnJobId ?? null, playerJobIdOf(d));
      const b = anchorJob ? d.buildings.find((x) => x.jobId === anchorJob) : undefined;
      const def = b ? PLOT_LAYOUT[b.plotId] : undefined;
      if (!def) {
        // v2.1 — 빈 마을 첫 화면: 주인공과 첫 빈터(p1)의 표지판·‘빈터’ 이름표가 상단 HUD(이름표 칩·안내 알약) 아래로
        //   온전히 들어오도록 두 대상을 함께 담는 배율로 맞춘다(예전엔 fit×2.1 이 세로를 넘어 p1 이름표가 HUD 뒤에 가리고
        //   주인공이 화면 아래로 잘렸다).
        const p1 = PLOT_LAYOUT.p1;
        const topPad = 10; // 상단 HUD 아래 숨 쉴 여유
        const minX = Math.min(PLAYER_HOME.x - 90, p1.x - 190);
        const maxX = Math.max(PLAYER_HOME.x + 90, p1.x + 190);
        const minY = Math.min(PLAYER_HOME.y - 200, p1.y - 190);
        const maxY = Math.max(PLAYER_HOME.y + 50, p1.y + 90);
        const boxW = Math.max(420, maxX - minX);
        const boxH = Math.max(420, maxY - minY);
        const roomH = Math.max(60, view.vh - insets.top - insets.bottom - topPad);
        const scaleBoth = Math.min(Math.max(60, view.vw - 12) / boxW, roomH / boxH);
        // 지도가 화면 양옆에 빈 띠를 남기지 않도록 가로의 92% 이상을 채우는 배율을 하한으로 둔다
        const gridFill = (view.vw * 0.92) / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX);
        const scale = Math.min(1.0, Math.max(fit.scale, scaleBoth, gridFill));
        const cx0 = (minX + maxX) / 2;
        const targetYc = insets.top + topPad + roomH / 2;
        let cy0 = (minY + maxY) / 2 + (view.vh / 2 - targetYc) / scale;
        // p1 ‘빈터’ 이름표 윗변이 상단 HUD(플레이어 칩·안내 알약) 아래로 내려오도록 세로 중심을 제한한다
        const p1BadgeWorldY = p1.y - PLOT_BADGE_OFFSET_Y;
        const badgeHalf = 20 * scale; // 이름표 알약 반높이(논리 40px × 배율)
        const targetBadgeStageY = insets.top + badgeHalf + 3;
        const minCyForBadge = p1BadgeWorldY - (targetBadgeStageY - view.vh / 2) / scale;
        cy0 = Math.min(cy0, minCyForBadge);
        const cam = clampFocusCam(cx0, cy0, scale);
        return { scale, cx: cam.cx, cy: cam.cy };
      }
      // 가게가 있는 마을: 그 가게 + 주변 2~3곳이 한눈에 들어오는 거리 배율
      // v1.3 — 4:3·태블릿처럼 세로가 긴 화면에서도 가게 좌우로 이웃 가게 2~3곳이 보이도록 가로 최소 시야(≈1300)를 보장한다
      const scale = Math.min(1.05, availW / 1200, Math.max(fit.scale * 1.3, Math.min(availW / 1320, availH / 520)));
      // v1.3 보정 — 좌상단 주인공 칩 줄 아래로 이웃 가게 지붕이 걸치지 않도록 위쪽 여유를 조금 둔다
      const air = Math.min(56, availH * 0.22);
      const wantCx = def.x;
      const wantCy = def.y - 110 + (view.vh / 2 - (targetY + air)) / scale;
      const cam = clampFocusCam(wantCx, wantCy, scale);
      return { scale, cx: cam.cx, cy: cam.cy };
    };
    let lastFit: { scale: number; cx: number; cy: number; box?: { minX: number; minY: number; maxX: number; maxY: number } } = { scale: 0.4, cx: FOCUS.cx, cy: FOCUS.cy };
    let camInit = false;
    let reportedWhole: boolean | null = null;

    const scaleOf = () => view.focusScale * view.z;

    // 부드러운 카메라 전환 (reducedMotion 이면 즉시)
    let fly: { t: number; dur: number; fromCx: number; fromCy: number; fromZ: number; toCx: number; toCy: number; toZ: number; whole: boolean } | null = null;
    const setCam = (whole: boolean, toZ: number, toCx: number, toCy: number, animate: boolean) => {
      view.whole = whole;
      if (!animate || latest.current.reducedMotion) {
        fly = null;
        view.z = toZ;
        view.cx = toCx;
        view.cy = toCy;
        return;
      }
      fly = { t: 0, dur: 0.42, fromCx: view.cx, fromCy: view.cy, fromZ: view.z, toCx, toCy, toZ, whole };
    };

    const clampCenter = () => {
      if (view.whole) return;
      const S = scaleOf();
      // 라운드4: 지도 배경(village-bg.jpg) 실제 경계 밖으로는 과도하게 이동하지 않는다
      const c = clampFocusCam(view.cx, view.cy, S);
      view.cx = c.cx;
      view.cy = c.cy;
    };

    const syncView = (dt = 1 / 60) => {
      view.vw = app.screen.width;
      view.vh = app.screen.height;
      const fit = computeFit();
      view.fitScale = fit.scale;
      lastFit = fit;
      const fo = computeFocus(fit);
      view.focusScale = fo.scale;
      const zMin = view.fitScale / view.focusScale;
      if (!camInit) {
        // v1.3 — 첫 화면은 가까운 거리(주변 가게 2~3곳·주민)에서 시작한다 (전체 보기는 버튼으로)
        camInit = true;
        const st = computeStreet(fit);
        view.z = Math.max(zMin, Math.min(3.2, st.scale / Math.max(0.05, view.focusScale)));
        view.whole = false;
        view.cx = st.cx;
        view.cy = st.cy;
      }
      if (fly) {
        fly.t += dt / fly.dur;
        const p = Math.min(1, fly.t);
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        view.z = fly.fromZ + (fly.toZ - fly.fromZ) * e;
        view.cx = fly.fromCx + (fly.toCx - fly.fromCx) * e;
        view.cy = fly.fromCy + (fly.toCy - fly.fromCy) * e;
        if (p >= 1) {
          const done = fly;
          fly = null;
          view.z = done.toZ;
          view.cx = done.toCx;
          view.cy = done.toCy;
        }
      } else if (view.whole) {
        view.z = zMin;
        view.cx = fit.cx;
        view.cy = fit.cy;
      } else {
        view.z = Math.max(zMin, Math.min(3.2, view.z));
        if (view.z <= zMin + 1e-4) {
          // 최소 배율(전체 보기와 같음)에서는 전체 보기와 같은 자리에 둔다
          view.cx = fit.cx;
          view.cy = fit.cy;
        } else {
          clampCenter();
        }
      }
      if (reportedWhole !== view.whole) {
        reportedWhole = view.whole;
        try {
          latest.current.onViewChange?.(view.whole);
        } catch {
          /* ignore */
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

    // v3 8단계: 광장 전시 작품을 눌렀을 때 — 음표 · 반짝 스프라이트가 살짝 떠오르고 작품이 톡 튄다
    const spawnPlazaNote = (c: Container, glyph: string, color: string) => {
      try {
        const cv = document.createElement('canvas');
        cv.width = 96;
        cv.height = 96;
        const g2 = cv.getContext('2d');
        if (g2) {
          g2.font = '64px "Jua", "Noto Sans KR", sans-serif';
          g2.textAlign = 'center';
          g2.textBaseline = 'middle';
          g2.lineWidth = 10;
          g2.strokeStyle = '#FFFDF8';
          g2.strokeText(glyph, 48, 52);
          g2.fillStyle = color;
          g2.fillText(glyph, 48, 52);
        }
        const sp = canvasSprite(cv, 2);
        sp.anchor.set(0.5, 1);
        sp.width = 46;
        sp.height = 46;
        sp.position.set(c.x + (Math.random() - 0.5) * 18, c.y - 44);
        sp.zIndex = c.zIndex + 1;
        depthLayer.addChild(sp);
        const t0 = performance.now();
        const tickNote = (now: number) => {
          const t = Math.min(1, (now - t0) / 1150);
          sp.y = c.y - 44 - t * 46;
          sp.x = c.x + Math.sin(t * Math.PI * 2) * 10;
          sp.alpha = 1 - t * t;
          sp.scale.set(sp.scale.x * 1.0);
          if (t < 1) requestAnimationFrame(tickNote);
          else {
            try {
              sp.parent?.removeChild(sp);
              sp.destroy();
            } catch {
              /* noop */
            }
          }
        };
        requestAnimationFrame(tickNote);
        const s0 = c.scale.x;
        c.scale.set(s0 * 1.16);
        window.setTimeout(() => {
          try {
            c.scale.set(s0);
          } catch {
            /* noop */
          }
        }, 190);
      } catch {
        /* 시각 효과는 실패해도 소리·토스트는 그대로 */
      }
    };

    // v2.3: 음악실 앞 · 광장 위로 음표가 살짝 떠오른다 (오르골이 울릴 때 — reducedMotion 이면 생략)
    const spawnFloatNote = (x: number, y: number, z: number, glyph: string, color: string) => {
      try {
        const cv = document.createElement('canvas');
        cv.width = 96;
        cv.height = 96;
        const g2 = cv.getContext('2d');
        if (g2) {
          g2.font = '64px "Jua", "Noto Sans KR", sans-serif';
          g2.textAlign = 'center';
          g2.textBaseline = 'middle';
          g2.lineWidth = 10;
          g2.strokeStyle = '#FFFDF8';
          g2.strokeText(glyph, 48, 52);
          g2.fillStyle = color;
          g2.fillText(glyph, 48, 52);
        }
        const sp = canvasSprite(cv, 2);
        sp.anchor.set(0.5, 1);
        sp.width = 44;
        sp.height = 44;
        sp.position.set(x, y);
        sp.zIndex = z;
        depthLayer.addChild(sp);
        const t0 = performance.now();
        const tickNote = (now: number) => {
          const t = Math.min(1, (now - t0) / 1400);
          sp.y = y - t * 52;
          sp.x = x + Math.sin(t * Math.PI * 2) * 12;
          sp.alpha = 1 - t * t;
          if (t < 1) requestAnimationFrame(tickNote);
          else {
            try {
              sp.parent?.removeChild(sp);
              sp.destroy();
            } catch {
              /* noop */
            }
          }
        };
        requestAnimationFrame(tickNote);
      } catch {
        /* 시각 효과는 실패해도 소리는 그대로 */
      }
    };
    tracePulseRef.current = () => {
      if (latest.current.reducedMotion) return;
      const view = traceViews.find((v) => v.kind === 'composer');
      if (!view) return;
      spawnFloatNote(view.x, view.y - 10, view.y + 1, '♪', '#E8B84C');
      window.setTimeout(() => spawnFloatNote(view.x + 16, view.y - 16, view.y + 1, '♫', '#8E7BD6'), 150);
      spawnFloatNote(PLAZA.cx - 10, PLAZA.cy - 110, PLAZA.cy + 1, '♪', '#E8B84C');
      window.setTimeout(() => spawnFloatNote(PLAZA.cx + 14, PLAZA.cy - 116, PLAZA.cy + 1, '♫', '#8E7BD6'), 220);
    };

    // NPC(미나·토토·플레이어·가게 주민)는 건물보다 항상 먼저 판정한다 — 빵집 문 앞에 서 있을 때도 NPC 대화가 열리도록
    const hitActor = (lx: number, ly: number): Actor | null => {
      let best: Actor | null = null;
      let bestD = Infinity;
      for (const a of actors) {
        if (a.container.alpha <= 0.05) continue; // v2.2: 저녁에 문 안으로 사라진 크루는 눌리지 않는다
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
      const { lx, ly, S } = viewToLogical(clientX, clientY);
      const data = latest.current.data;

      // ── 건물 옮기기 모드: 가게 선택 → 빈터로 이동 / 다른 가게를 누르면 자리 바꾸기 ──
      if (latest.current.layoutMode) {
        setPlayerSelected(false);
        for (const b of data.buildings) {
          const p = PLOT_LAYOUT[b.plotId];
          if (!p) continue;
          if (Math.abs(lx - p.x) < SHOP_FOOTPRINT.HALF_W + 2 && ly > p.y - SHOP_FOOTPRINT.ROOF_TOP - 8 && ly < p.y + SHOP_FOOTPRINT.FOOT + 40) {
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

      // 다른 곳을 누르면 열려 있던 확인 바("OO에 들어갈까요?")를 닫는다
      latest.current.onConfirmCancel?.();
      focusedShopJobId = null;

      const actor = hitActor(lx, ly);
      // 라운드9: 가게 위 부탁 표시(노란 느낌표 ! · 초록 체크 ✓) — 누르면 그 가게 문 앞으로 걸어가 입장 확인(광장 표시는 소식 수첩)
      for (const v of eventBadgeViews) {
        const halfW = 26 * v.k;
        if (Math.abs(lx - v.x) < halfW && ly > v.sprite.y - 60 * v.k && ly < v.sprite.y + 8) {
          if (v.jobId) startWalkToBuilding(v.jobId);
          else latest.current.onOpenNews?.();
          return;
        }
      }
      // v3 8단계: 광장에 전시된 작품(악보·오르골·그림·꽃·바구니 등) 누르기 → 그 자리에서 소리·반짝 피드백
      // (광장 자리는 p5 건물 판정과 겹칠 수 있어 건물보다 먼저 — 광장 전시를 누르면 소리가 나야 한다)
      for (const c of plazaSprites) {
        if (Math.abs(lx - c.x) < 38 && ly > c.y - 72 && ly < c.y + 16) {
          const workId = String(c.label ?? '').replace('plaza-work-', '');
          const w = data.works.find((x) => x.id === workId);
          if (!w) continue;
          setPlayerSelected(false);
          const pk = (w.payload as { kind?: string }) ?? {};
          if (pk.kind === 'composer') {
            spawnPlazaNote(c, '♪', '#E8B84C');
            window.setTimeout(() => spawnPlazaNote(c, '♫', '#8E7BD6'), 140);
          } else {
            spawnPlazaNote(c, '✦', '#F0C84B');
          }
          latest.current.onPlazaWorkTap?.(w.id);
          return;
        }
      }
      // v2.3: 학교 앞 이야기 게시판(교사 흔적) 누르기 → 3컷 동화 미리보기 모달
      for (const v of traceViews) {
        if (v.kind !== 'teacher') continue;
        if (Math.abs(lx - v.x) < v.rx + 10 && ly > v.y - 124 && ly < v.y + 16) {
          setPlayerSelected(false);
          sound.play('tap');
          latest.current.onOpenStoryBoard?.(v.workId);
          return;
        }
      }
      // 안내 친구(미나·토토)는 건물보다 먼저 — 문 앞에 서 있어도 대화가 열린다
      if (actor && (actor.key === 'mina' || actor.key === 'toto')) {
        setPlayerSelected(false);
        nextLine(actor);
        return;
      }
      // 라운드9: 걷는 도중 주인공을 한 번 탭하면 그 자리에 멈춘다 (별도 '이동 멈춤' 버튼 없음)
      if (actor && actor.key === 'player' && (playerTarget || player.moving) && ly > actor.y - 84) {
        // (가게 앞에 선 주인공 위쪽=건물 그림을 누르면 멈춤이 아니라 그 가게로 가도록 아래 건물 판정에 맡긴다)
        stopPlayerWalk();
        sound.play('tap');
        setPlayerSelected(true);
        showBubble(actor, '여기서 잠깐 멈췄어요!', 2.0);
        return;
      }
      // v1.1 — 간판 아이콘(전체 보기)·가게 이름표(기본 보기)도 그 가게의 터치 영역이다.
      // 전체 보기에서는 건물 그림이 아이콘보다 아래에 작게 보여 아이콘 중앙을 눌러도 건물 히트박스를 벗어났다.
      for (const bv of buildingViews) {
        const showingFull = bv.label.visible;
        const showingIcon = !showingFull && bv.icon.visible;
        if (!showingFull && !showingIcon) continue;
        const cx = showingFull ? bv.label.x : bv.icon.x;
        const cy = showingFull ? bv.label.y : bv.icon.y;
        const wWorld = showingFull ? bv.labelW * (bv.label.scale.x * 2) : bv.iconW * (bv.icon.scale.x * 2);
        const hWorld = showingFull ? bv.labelH * (bv.label.scale.y * 2) : bv.iconH * (bv.icon.scale.y * 2);
        const top = showingFull ? cy - hWorld : cy - hWorld / 2;
        const left = cx - wWorld / 2;
        // 화면에서 최소 4px은 눌리도록 여유분을 둔다 (전체 보기처럼 작을 때 누르기 쉽게)
        const pad = 4 / Math.max(0.02, S);
        if (lx >= left - pad && lx <= left + wWorld + pad && ly >= top - pad && ly <= top + hWorld + pad) {
          startWalkToBuilding(bv.jobId);
          return;
        }
      }
      // 라운드9: 열려 있는 가게 건물 누르기 → 항상 문 앞까지 걸어간 뒤 [들어가기]/[조금 더 볼래요] 확인을 거쳐 입장
      // (건물 옮기기 레이아웃 편집 모드는 위에서 이미 처리 — 그때는 기존처럼 바로 이동)
      // 히트박스는 건물 실제 그림 영역에 맞춘다 — 반짝 부티크는 다리 근처 돌길 클릭으로 잘못 들어가지 않게 조인다.
      // 문 앞에 서 있는 주인공(또는 가게 크루)보다 건물을 먼저 본다 — 가게가 주인공 뒤에 가려 눌리지 않게.
      for (const b of data.buildings) {
        const p = PLOT_LAYOUT[b.plotId];
        if (!p) continue;
        const hit = shopHitRectOf(b.jobId);
        if (Math.abs(lx - p.x) < hit.halfW && ly > p.y - hit.top && ly < p.y + hit.foot) {
          startWalkToBuilding(b.jobId);
          return;
        }
      }
      // v2.4 — 주인공의 집 외관을 누르면 바로 집 안으로 (문 앞 걷기 생략 · 클릭 즉시 입장)
      if (
        Math.abs(lx - HOME_ANCHOR.x) < HOME_FOOTPRINT.HALF_W + 6 &&
        ly > HOME_ANCHOR.y - HOME_FOOTPRINT.ROOF_TOP - 8 &&
        ly < HOME_ANCHOR.y + HOME_FOOTPRINT.FOOT + 18
      ) {
        setPlayerSelected(false);
        stopPlayerWalk();
        sound.play('whoosh');
        latest.current.onEnterHome?.();
        return;
      }
      // 내 캐릭터 탭 → 선택(발밑 링) + 인사 말풍선 · 이어서 길/빈 땅을 탭하면 걸어간다
      if (actor && actor.key === 'player') {
        setPlayerSelected(true);
        sound.play('select');
        actor.lineIdx = (actor.lineIdx + 1) % actor.lines.length;
        nextLine(actor);
        return;
      }
      // 가게 주민(새 친구들) 누르기 → v2.2: 말풍선 대신 대화 카드(일상 대화 또는 이야기 한 줄)를 연다
      if (actor) {
        setPlayerSelected(false);
        if (actor.residentId && latest.current.onCrewTalk) {
          sound.play('tap');
          latest.current.onCrewTalk(actor.residentId, actor.jobId ?? null);
          return;
        }
        nextLine(actor);
        return;
      }
      // 빈 부지 누르기 — 라운드9: 표지판 앞까지 걸어간 뒤 새 가게 짓기(직업 선택 모달) 또는 안내
      // 주인공을 선택한(걸어가기) 동안에는 표지판·배지 부분만 부지로 보고, 그 주변 풀밭은 걸어갈 빈 땅으로 본다
      for (const v of plotViews) {
        const hit = playerSelected
          ? Math.abs(lx - v.def.x) < 58 && ly > v.def.y - 170 && ly < v.def.y - 10
          : Math.abs(lx - v.def.x) < 88 && ly > v.def.y - 122 && ly < v.def.y + 30;
        if (hit) {
          startWalkToPlot(v.plotId, v.futureJob ?? undefined);
          return;
        }
      }
      // 길·빈 땅을 누르면 그 자리로 걸어간다(물·건물은 피하고, 강 건너편은 다리를 경유) — 걷는 중 다른 길을 눌러도 즉시 방향 전환
      if (playerSelected || playerTarget || playerWalking) {
        startPlayerWalk(lx, ly);
        return;
      }
      // 빈 땅을 누르면 선택 해제
      if (selectedPlot) {
        selectedPlot = null;
        syncSelectionVisuals();
      }
      // 주인공을 아직 선택하지 않았으면 빈 땅 탭은 안내만 한다(어떻게 걸어가는지 알려 주는 토스트)
      latest.current.onGroundTap?.(lx, ly);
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
        fly = null;
        dragStart = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false, pinchDist: 0, pinchZ: view.z };
      } else if (pointers.size === 2 && dragStart) {
        const pts = [...pointers.values()];
        dragStart.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        dragStart.pinchZ = view.z;
        dragStart.moved = true;
        fly = null;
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
        view.z = Math.max(zMin, Math.min(3.2, dragStart.pinchZ * (dist / dragStart.pinchDist)));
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
      const nextZ = Math.max(zMin, Math.min(3.2, view.z * factor));
      if (nextZ === view.z) return;
      fly = null;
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

    /** 주인공이 현재 화면(상단 HUD 안쪽) 밖에 있으면 카메라를 주인공 쪽으로 부드럽게 옮겨 화면 안에 보이게 한다 */
    const ensurePlayerVisible = () => {
      matchMediaInsets();
      const S = scaleOf();
      const ox = view.vw / 2 - view.cx * S;
      const oy = view.vh / 2 - view.cy * S;
      const sx = ox + player.x * S;
      const sy = oy + (player.y - 64) * S;
      const mL = insets.left + 56;
      const mR = view.vw - insets.right - 56;
      const mT = insets.top + 56;
      const mB = view.vh - insets.bottom - 56;
      if (sx >= mL && sx <= mR && sy >= mT && sy <= mB) return;
      const fit = computeFit();
      const fo = computeFocus(fit);
      const zMin = fit.scale / fo.scale;
      const z = view.whole ? Math.max(zMin, 1) : Math.max(zMin, Math.min(3.2, view.z));
      const S2 = view.focusScale * z;
      const targetX = insets.left + (view.vw - insets.left - insets.right) / 2;
      const targetY = insets.top + (view.vh - insets.top - insets.bottom) / 2;
      const cx = player.x + (view.vw / 2 - targetX) / S2;
      const cy = player.y - 70 + (view.vh / 2 - targetY) / S2;
      fly = null;
      setCam(false, z, clampMapX(cx, S2), clampMapY(cy, S2), true);
    };

    const api: VillageApi = {
      zoomBy(factor: number) {
        const zMin = view.fitScale / view.focusScale;
        fly = null;
        if (view.whole) {
          view.whole = false;
          view.z = Math.max(zMin, Math.min(3.2, view.z * factor));
          return;
        }
        view.z = Math.max(zMin, Math.min(3.2, view.z * factor));
      },
      resetView() {
        // 전체 보기 — HUD 바깥 가용 영역에 10개 부지·모든 건물이 들어오도록 fit, 부드럽게 전환
        matchMediaInsets();
        const fit = computeFit();
        const fo = computeFocus(fit);
        setCam(true, fit.scale / fo.scale, fit.cx, fit.cy, true);
      },
      focusView() {
        // v1.3 — 전체 보기에서 돌아올 때는 가까운 거리(기본 보기)로
        matchMediaInsets();
        const fit = computeFit();
        const fo = computeFocus(fit);
        const zMin = fit.scale / fo.scale;
        const st = computeStreet(fit);
        setCam(false, Math.max(zMin, Math.min(3.2, st.scale / Math.max(0.05, fo.scale))), st.cx, st.cy, true);
      },
      clearShopFocus() {
        focusedShopJobId = null;
      },
      focusBuilding(jobId: string) {
        const b = latest.current.data.buildings.find((x) => x.jobId === jobId);
        const def = b ? PLOT_LAYOUT[b.plotId] : undefined;
        if (!def) return;
        matchMediaInsets();
        const fit = computeFit();
        const fo = computeFocus(fit);
        if (!(fo.scale > fit.scale * 1.0001)) {
          setCam(true, fit.scale / fo.scale, fit.cx, fit.cy, true);
          return;
        }
        const S = fo.scale;
        const targetX = view.vw / 2;
        const targetY = insets.top + (view.vh - insets.top - insets.bottom) / 2;
        const cx = def.x + (view.vw / 2 - targetX) / S;
        const cy = def.y - 60 + (view.vh / 2 - targetY) / S;
        // p7·p3·p1 처럼 지도 가장자리 가게라도 지도 경계 밖 빈 곳이 크게 보이지 않도록 제한한다
        const camF = clampFocusCam(cx, cy, S);
        setCam(false, 1, camF.cx, camF.cy, true);
      },
      centerOn(lx: number, ly: number, scale: number) {
        matchMediaInsets();
        const fo = computeFocus(computeFit());
        const z = Math.max(0.5, Math.min(2.4, scale / Math.max(0.05, fo.scale)));
        setCam(false, z, lx, ly, true);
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
      selectPlayer() {
        setPlayerSelected(true);
        ensurePlayerVisible();
        showBubble(player, '어디로 걸어갈까? 길이나 빈 땅을 눌러 봐!', 3.4);
      },
      clearPlayerSelection() {
        setPlayerSelected(false);
        playerPath = [];
        playerTarget = null;
        player.moving = false;
        setPlayerWalking(false);
      },
      walkPlayerTo(lx: number, ly: number) {
        return startPlayerWalk(lx, ly);
      },
      walkToBuilding(jobId: string) {
        return startWalkToBuilding(jobId as JobId);
      },
      walkToHome() {
        return startWalkToHome();
      },
      getHomeClientPoint() {
        return logicalToClient(HOME_ANCHOR.x, HOME_ANCHOR.y - 96);
      },
      lightDebug(which: { tint?: boolean; glow?: boolean; sky?: boolean }) {
        if (which.tint !== undefined) tintLayer.visible = which.tint;
        if (which.glow !== undefined) glowLayer.visible = which.glow;
        if (which.sky !== undefined) skyLayer.visible = which.sky;
      },
      walkToPlot(plotId: string) {
        const v = plotViews.find((pv) => pv.plotId === plotId);
        return startWalkToPlot(plotId, v?.futureJob ?? undefined);
      },
      stopPlayer() {
        stopPlayerWalk();
      },
      getDoorClientPoint(jobId: string) {
        const b = latest.current.data.buildings.find((x) => x.jobId === jobId);
        const def = b ? PLOT_LAYOUT[b.plotId] : undefined;
        if (!def) return null;
        const door = doorFrontOf(def.x, def.y);
        return logicalToClient(door.x, door.y - 50);
      },
      getPlayerClientPoint() {
        return logicalToClient(player.x, player.y - 60);
      },
      showNpcBubble(who, text) {
        const a = actors.find((x) => x.key === who || x.residentId === who);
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
        const toClientRect = (wx0: number, wy0: number, wx1: number, wy1: number): Rect => ({
          l: hostRect.left + ox + wx0 * S,
          t: hostRect.top + oy + wy0 * S,
          r: hostRect.left + ox + wx1 * S,
          b: hostRect.top + oy + wy1 * S,
        });
        const signLabels = buildingViews.map((bv) => {
          const showingFull = bv.label.visible;
          const showingIcon = !showingFull && bv.icon.visible;
          if (!showingFull && !showingIcon) {
            // v1.3 — 평상시에는 간판·아이콘을 숨긴다: 보이지 않는 간판은 빈 사각형으로 알린다
            return { jobId: bv.jobId, x: 0, y: 0, w: 0, h: 0, variant: 'icon' as const, client: { l: 0, t: 0, r: 0, b: 0 } };
          }
          const cx = showingFull ? bv.label.x : bv.icon.x;
          const cy = showingFull ? bv.label.y : bv.icon.y;
          const wWorld = showingFull ? bv.labelW * (bv.label.scale.x * 2) : bv.iconW * (bv.icon.scale.x * 2);
          const hWorld = showingFull ? bv.labelH * (bv.label.scale.y * 2) : bv.iconH * (bv.icon.scale.y * 2);
          const top = showingFull ? cy - hWorld : cy - hWorld / 2;
          const left = cx - wWorld / 2;
          return {
            jobId: bv.jobId,
            x: cx,
            y: cy,
            w: wWorld,
            h: hWorld,
            variant: showingFull ? ('full' as const) : ('icon' as const),
            client: { l: hostRect.left + ox + left * S, t: hostRect.top + oy + top * S, r: hostRect.left + ox + (left + wWorld) * S, b: hostRect.top + oy + (top + hWorld) * S },
          };
        });
        let bubble: { actor: string; client: Rect } | null = null;
        if (activeBubble) {
          const sp = activeBubble.sprite;
          const wWorld = activeBubble.w * (sp.scale.x * 2);
          const hWorld = activeBubble.h * (sp.scale.y * 2);
          bubble = {
            actor: activeBubble.actor.key,
            client: toClientRect(sp.x - wWorld / 2, sp.y - hWorld, sp.x + wWorld / 2, sp.y),
          };
        }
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
            flying: fly !== null,
            insets: { ...insets },
          },
          guides: {
            mina: { x: mina.x, y: mina.y, bubble: mina.bubble, tagFlip: mina.tag.scale.x, bob: mina.bob, tag: { x: mina.tag.x, y: mina.tag.y, w: mina.tagW * lastTagScreenScale, h: mina.tagH * lastTagScreenScale } },
            toto: { x: toto.x, y: toto.y, bubble: toto.bubble, tagFlip: toto.tag.scale.x, bob: toto.bob, tag: { x: toto.tag.x, y: toto.tag.y, w: toto.tagW * lastTagScreenScale, h: toto.tagH * lastTagScreenScale } },
            player: { x: player.x, y: player.y, bubble: player.bubble, tagFlip: player.tag.scale.x, bob: player.bob, tag: { x: player.tag.x, y: player.tag.y, w: player.tagW * lastTagScreenScale, h: player.tagH * lastTagScreenScale } },
          },
          playerWalk: {
            selected: playerSelected,
            moving: playerWalking && !!playerTarget,
            target: playerTarget ? { x: playerTarget.x, y: playerTarget.y } : null,
            ringVisible: playerRing.visible,
            pendingArrive: pendingArrive ? { ...pendingArrive } : null,
          },
          residents: shopResidentActors.map((a) => ({
            id: a.residentId ?? a.key,
            name: a.name,
            jobId: a.jobId ?? null,
            x: a.x,
            y: a.y,
            bubble: a.bubble,
            // v2.2: 살아있는 주민 검증용 — 지금 상태·장면·계획한 목적지
            state: a.state ?? 'wander',
            zone: a.plan?.zone ?? 'shop',
            scene: a.plan?.scene ?? null,
            anchor: a.plan ? { x: a.plan.anchor.x, y: a.plan.anchor.y } : null,
            alpha: Math.round(a.container.alpha * 100) / 100,
            // v2.3: 지금 입고 있는 옷(저장된 착용 또는 패션 흔적의 대표 옷) — 검증용
            wornTitle: (() => {
              const res = latest.current.data.residents.find((r) => r.id === a.residentId);
              const w = wornWorkOf(latest.current.data, res) ?? traceWornWorkFor(latest.current.data, res);
              return w ? w.title : null;
            })(),
          })),
          schedulePhase: dayPhaseOf(latest.current.data),
          talkDebug: { queued: queuedTalks.length, started: Array.from(startedTalkKeys), active: activeBubble?.text ?? null, activeWorld: activeBubble?.world ?? false, suppress: !!latest.current.suppressBubbles, ambient: !!latest.current.ambientAllowed, clock: Math.round(schedClock * 10) / 10 },
          offerDots: offerDotViews.map((v) => ({ jobId: v.jobId, visible: v.sprite.visible, x: v.sprite.x, y: v.sprite.y })),
          guests: guestActors.map((a) => ({
            id: a.residentId ?? a.key,
            key: a.key,
            name: a.name,
            jobId: a.jobId ?? null,
            x: a.x,
            y: a.y,
            bubble: a.bubble,
            client: { l: hostRect.left + ox + (a.x - 30) * S, t: hostRect.top + oy + (a.y - 150) * S, r: hostRect.left + ox + (a.x + 30) * S, b: hostRect.top + oy + (a.y + 12) * S },
          })),
          eventBadges: eventBadgeViews.map((v) => {
            const top = v.sprite.y - 62 * v.k;
            const left = v.x - 26 * v.k;
            const right = v.x + 26 * v.k;
            return {
              eventId: v.eventId,
              jobId: v.jobId,
              scope: v.scope,
              icon: v.icon,
              marker: v.marker,
              x: v.x,
              y: v.sprite.y,
              k: v.k,
              client: { l: hostRect.left + ox + left * S, t: hostRect.top + oy + top * S, r: hostRect.left + ox + right * S, b: hostRect.top + oy + v.sprite.y * S },
            };
          }),
          questMarkers: eventBadgeViews
            .filter((v) => !!v.jobId)
            .map((v) => {
              const top = v.sprite.y - 62 * v.k;
              const left = v.x - 26 * v.k;
              const right = v.x + 26 * v.k;
              return {
                eventId: v.eventId,
                jobId: v.jobId,
                marker: v.marker,
                x: v.x,
                y: v.sprite.y,
                client: { l: hostRect.left + ox + left * S, t: hostRect.top + oy + top * S, r: hostRect.left + ox + right * S, b: hostRect.top + oy + v.sprite.y * S },
              };
            }),
          plazaDisplay: plazaSprites.map((c) => {
            const workId = String(c.label ?? '').replace('plaza-work-', '');
            const w = latest.current.data.works.find((x) => x.id === workId);
            return {
              workId,
              title: w?.title ?? '',
              x: c.x,
              y: c.y,
              client: { l: hostRect.left + ox + (c.x - 36) * S, t: hostRect.top + oy + (c.y - 70) * S, r: hostRect.left + ox + (c.x + 36) * S, b: hostRect.top + oy + (c.y + 12) * S },
            };
          }),
          curedVisitors: curedSprites.map((c) => ({
            animal: String(c.label ?? '').replace('cured-visitor-', ''),
            x: c.x,
            y: c.y,
            client: { l: hostRect.left + ox + (c.x - 34) * S, t: hostRect.top + oy + (c.y - 118) * S, r: hostRect.left + ox + (c.x + 34) * S, b: hostRect.top + oy + (c.y + 10) * S },
          })),
          growth: {
            level: growthLevelOf(latest.current.data),
            items: growthSprites.map((c) => {
              const id = String(c.label ?? '').replace('growth-', '');
              const def = growthSceneryFor(growthLevelOf(latest.current.data)).find((it) => it.id === id);
              const x = c.x;
              const y = c.y;
              const rx = def?.rx ?? 20;
              const h = def?.h ?? 60;
              return {
                id,
                kind: def?.kind ?? '',
                level: def?.level ?? 1,
                x,
                y,
                rx,
                ry: def?.ry ?? 10,
                client: { l: hostRect.left + ox + (x - rx) * S, t: hostRect.top + oy + (y - h - 8) * S, r: hostRect.left + ox + (x + rx) * S, b: hostRect.top + oy + (y + 6) * S },
              };
            }),
          },
          bakery: bakeryPos,
          // v2.3: 10개 직업 마을 흔적 스냅삿 (화면 좌표 client 포함 — Playwright 검증용)
          traces: traceViews.map((v) => {
            let tx = v.x;
            let ty = v.y;
            if (v.kind === 'fashion') {
              const wid = v.extra?.wearerId as string | undefined;
              const act = actors.find((a) => a.residentId === wid && a.container.alpha > 0.05) ?? actors.find((a) => a.residentId === wid);
              if (act) {
                tx = act.x;
                ty = act.y;
              }
            }
            const rx = Math.max(18, v.rx);
            const top = v.kind === 'stargazer' ? v.ry : 96;
            return {
              kind: v.kind,
              workId: v.workId,
              title: v.title,
              x: tx,
              y: ty,
              rx: v.rx,
              ry: v.ry,
              visible: v.visible,
              extra: v.extra ?? null,
              client: { l: hostRect.left + ox + (tx - rx) * S, t: hostRect.top + oy + (ty - top) * S, r: hostRect.left + ox + (tx + rx) * S, b: hostRect.top + oy + (ty + 12) * S },
            };
          }),
          tracesSky: skyTrace
            ? {
                visible: skyTrace.visible,
                constellation: skyTrace.constellation,
                constellationId: skyTrace.constellationId,
                edges: skyTrace.edges,
                x: skyTrace.x,
                y: skyTrace.y,
                w: skyTrace.w,
                h: skyTrace.h,
              }
            : null,
          curedWalk: curedWalker
            ? { animal: curedWalker.animal, x: curedWalker.pos.x, y: curedWalker.pos.y, moving: curedWalker.pause <= 0, afternoon: dayPhaseOf(latest.current.data) === 'afternoon' }
            : null,
          // 2026-12-25: 7개 가게 발밑 접지 그림자 스프라이트 목록(검수용) — 건물 밑단 실루엣에 맞춘 알파 그림자
          groundShadows: groundLayer.children
            .filter((c) => String(c.label ?? '').startsWith('shop-ground-shadow-'))
            .map((c) => ({ jobId: String(c.label ?? '').replace('shop-ground-shadow-', ''), x: c.x, y: c.y })),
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
          signLabels,
          bubble,
          fitBox: lastFit.box ?? null,
          // v2.4: 주인공의 집 · 3단 조명 · 완치 동물 말풍선 차례 (검증용)
          home: {
            x: homeView?.x ?? HOME_ANCHOR.x,
            y: homeView?.y ?? HOME_ANCHOR.y,
            lit: lightCur.glow > 0.5,
            client: toClientRect(
              HOME_ANCHOR.x - HOME_FOOTPRINT.HALF_W,
              HOME_ANCHOR.y - HOME_FOOTPRINT.ROOF_TOP,
              HOME_ANCHOR.x + HOME_FOOTPRINT.HALF_W,
              HOME_ANCHOR.y + HOME_FOOTPRINT.FOOT,
            ),
          },
          lighting: {
            phase: lightPhase,
            tintColor: lightCur.tintColor,
            tintAlpha: Math.round(lightCur.tintAlpha * 1000) / 1000,
            glowCount: lightGlowSprites.filter((sp) => sp.label !== 'glow-ground').length,
            glowKinds: Array.from(new Set(lightGlowSprites.filter((sp) => sp.label !== 'glow-ground').map((sp) => String(sp.label ?? '').replace('glow-', '')))),
            longShadowCount: lightShadowSprites.length,
            constellationBlend: lightConstellationBlend,
            transitionMs: lightingOf(latest.current.data).transitionMs,
            animating: !!lightAnim,
            tintAlphaActual: lightTint ? Math.round(lightTint.alpha * 1000) / 1000 : -1,
            tintParent: lightTint?.parent?.label ?? '',
            tintChildren: lightTint?.parent?.children.length ?? 0,
            glowParent: glowLayer.parent?.label ?? '',
            glowLayerVisible: glowLayer.visible,
            glowAlpha: Math.round(glowLayer.alpha * 1000) / 1000,
          },
          curedBubbles: curedBubbles.map((b) => ({
            animal: b.animal,
            visible: b.sp.visible,
            x: b.sp.x,
            y: b.sp.y,
            client: toClientRect(b.sp.x - 70, b.sp.y - 56, b.sp.x + 70, b.sp.y + 6),
          })),
          // v3.0: 실제 광장 무대 연출(참여 가게 작품·모인 크루·소품) — 검증·스크린샷용
          plazaStage: {
            ...plazaStageMeta,
            props: plazaStageMeta.props.map((p) => ({
              ...p,
              client: p.w && p.h && p.anchorY !== undefined ? toClientRect(p.x - p.w / 2, p.y - p.anchorY * p.h, p.x + p.w / 2, p.y + (1 - p.anchorY) * p.h) : null,
            })),
            works: plazaStageMeta.works.map((w) => ({
              ...w,
              client: toClientRect(w.x - 46, w.y - 100, w.x + 46, w.y + 14),
            })),
            crowd: plazaStageMeta.crowd.map((c) => ({
              ...c,
              client: toClientRect(c.x - 34, c.y - 128, c.x + 34, c.y + 6),
            })),
          },
        };
      },
    };
    bindApiRef.current?.(api);
    (window as unknown as { __MT_VILLAGE__?: VillageApi }).__MT_VILLAGE__ = api;
    // 검증용 지형 도우미 — 지금 마을 건물 기준으로 물·걸을 수 있는 땅·경로를 확인한다
    (window as unknown as { __MT_TERRAIN__?: unknown }).__MT_TERRAIN__ = {
      isWaterAt,
      isWalkablePoint: (x: number, y: number) => isWalkablePoint(x, y, obstaclesNow()),
      planWalk: (fx: number, fy: number, tx: number, ty: number) => planWalk({ x: fx, y: fy }, { x: tx, y: ty }, obstaclesNow()),
    };

    function matchMediaInsets() {
      hostRect = host.getBoundingClientRect();
      measureInsets();
    }

    // ── 매 프레임 애니메이션 ──
    let elapsed = 0;
    const stopTick = addTickerFn(app, (dt) => {
      elapsed += dt;
      if (pendingRefocus) {
        pendingRefocus = false;
        matchMediaInsets();
        const fit = computeFit();
        const fo = computeFocus(fit);
        const zMin = fit.scale / fo.scale;
        if (view.whole) setCam(true, zMin, fit.cx, fit.cy, !latest.current.reducedMotion);
        else setCam(false, Math.max(zMin, Math.min(1, view.z)), fo.cx, fo.cy, !latest.current.reducedMotion);
      }
      syncView(dt);
      const S = scaleOf();
      const calm = latest.current.reducedMotion;
      const t = elapsed;

      // v2.3: 마을 흔적 — 작곡가 음표 둥실거림 · 별지기 저녁 별자리 반짝임 (reducedMotion 이면 정지)
      for (const v of traceViews) {
        if (v.bob && v.sprite) v.sprite.y = v.bob.base + (calm ? 0 : Math.sin(t * v.bob.speed + v.bob.phase) * v.bob.amp);
      }
      if (skyTrace?.sprite) skyTrace.sprite.alpha = calm ? 1 : 0.84 + Math.sin(t * 1.6) * 0.14;
      // v3.0: 광장 무대 위 음표·별빛·등불의 은은한 반짝임 (reducedMotion 이면 정지)
      plazaStageView?.animate(t);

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
        // 간판 라벨(v1.3): 평소에는 숨기고, 선택/도착한 가게만 이름 알약을 띄운다.
        //  - 전체 보기: 먼 가게도 찾을 수 있게 작은 원형 직업 아이콘만 보여 주고(누르면 목적지로 걷는다)
        //  - 가까운 거리(기본): 간판·이름표 없이 건물 그림만. 누른 가게만 이름 알약 + [들어가기] 버튼
        const focusJob = latest.current.highlightShopJobId ?? focusedShopJobId;
        const isFocusedShop = b.jobId === focusJob;
        // v1.3 — 전체 보기에선 간판(이름표) 대신 가게 아이콘만 쓴다(선택된 가게 아이콘은 살짝 커지고 반짝인다).
        //        가까운 거리(기본 보기)에서만 선택·도착한 가게의 Floating 간판을 띄운다.
        const showFull = !view.whole && isFocusedShop;
        const showIcon = view.whole;
        b.label.visible = showFull;
        b.icon.visible = showIcon;
        if (showFull) {
          const sw = clamp(b.labelW * S, 120, 250);
          const k = sw / (b.labelW * S);
          b.label.scale.set(0.5 * k, 0.5 * k);
          // 간판 라벨 윗부분이 상단 HUD(칩·성장 배지·힌트) 뒤로 숨지 않도록, 라벨 가로 범위와 겹치는 HUD 아래로만 내린다
          const worldH = b.labelH * k;
          const worldW = b.labelW * k;
          const cxCanvas = view.vw / 2 + (b.labelPos.x - view.cx) * S;
          const labelL = cxCanvas - (worldW * S) / 2;
          const labelR = cxCanvas + (worldW * S) / 2;
          let topLimit = 0;
          for (const r of topHudRects) {
            if (r.r > labelL - 4 && r.l < labelR + 4) topLimit = Math.max(topLimit, r.b);
          }
          const minTop = Math.min(view.vh * 0.5, topLimit + 2);
          let ly = b.labelPos.y;
          const topCanvas = view.vh / 2 + (b.labelPos.y - worldH - view.cy) * S;
          if (topCanvas < minTop) ly += (minTop - topCanvas) / S;
          b.label.position.set(b.labelPos.x, ly);
        } else if (showIcon) {
          // 라운드13 2단계: 아주 작은 전체 보기(667×320)에서도 이웃 아이콘끼리 겹치지 않게 최소 폭을 22px 로 낮춘다
          const sw = clamp(b.iconW * S, 22, 44);
          const focusK = isFocusedShop ? 1.22 + (calm ? 0 : Math.sin(t * 4) * 0.04) : 1;
          const k = (sw / (b.iconW * S)) * focusK;
          b.icon.scale.set(0.5 * k, 0.5 * k);
          b.icon.position.set(b.def.x, b.def.y - SHOP_FOOTPRINT.ROOF_TOP - 6);
          b.icon.alpha = isFocusedShop ? 1 : 0.96;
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
      const firstDone = isFirstOrderDone(latest.current.data, playerJobIdOf(latest.current.data));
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

      // v3 4단계: 이벤트 뱃지 반짝임 — 화면 크기가 너무 작아지지 않도록 월드 배율을 보정한다
      if (eventBadgeViews.length > 0) {
        const bk = clamp(0.85 / Math.max(0.05, S), 1.0, 3.2);
        for (const v of eventBadgeViews) {
          v.k = bk;
          const pulse = calm ? 1 : 1 + Math.sin(t * 2.9 + v.phase) * 0.07;
          const sc = 0.5 * bk * pulse;
          v.sprite.scale.set(sc, sc);
          // 라운드13 2단계: 부탁 표시(!·✓)가 간판 이름표를 가리지 않도록 — 가게 이름표(또는 전체 보기 아이콘) 오른쪽 옆에 바짝 붙여 띄운다
          const bv = v.jobId ? buildingViews.find((b) => b.jobId === v.jobId) : null;
          if (bv && bv.def) {
            const bW = 52 * bk;
            const bH = 62 * bk;
            if (bv.label.visible) {
              const wW = bv.labelW * (bv.label.scale.x * 2);
              const hW = bv.labelH * (bv.label.scale.y * 2);
              // 이름표 알약 오른쪽 끝 바로 바깥(2px 여유)에 나란히 — 글자를 가리지 않는다
              v.x = bv.label.x + wW / 2 + bW * 0.5 + 2;
              v.y = bv.label.y + hW * 0.55;
            } else {
              const iW = bv.iconW * (bv.icon.scale.x * 2);
              const iH = bv.iconH * (bv.icon.scale.y * 2);
              v.x = bv.icon.x + iW / 2 + bW * 0.2;
              v.y = bv.icon.y + iH / 2 + bH * 0.22;
            }
          }
          v.sprite.x = v.x;
          v.sprite.y = v.y + (calm ? 0 : Math.sin(t * 2.2 + v.phase) * 3);
          v.sprite.alpha = calm ? 1 : 0.92 + Math.sin(t * 3.4 + v.phase) * 0.08;
        }
      }

      // 완치 동물 친구 말풍선 — 지도 배율과 무관하게 화면 글씨가 읽히도록
      // v2.4: 두 마리가 동시에 “다 나았어요!”를 띄우지 않는다 — 한 번에 딱 한 마리만 차례로(또는 reducedMotion 이면 첫 동물만)
      if (curedBubbles.length > 0) {
        const fs = bubbleScreenScale(S);
        const k = fs / S;
        const cb = curedBubbleStateOf(curedBubbles.length, t, calm);
        for (let i = 0; i < curedBubbles.length; i++) {
          const b = curedBubbles[i];
          b.sp.visible = i === cb.active && cb.visible;
          b.sp.scale.set(0.5 * k, 0.5 * k);
        }
      }
      // v2.4: 3단 조명 — 틴트 알파를 transitionMs 동안 부드럽게 옮긴다(끝나면 정지 · reducedMotion 은 즉시)
      if (lightAnim) {
        lightAnim.t += dt * 1000;
        const p = lightAnim.dur <= 0 ? 1 : Math.min(1, lightAnim.t / lightAnim.dur);
        const e = p * p * (3 - 2 * p);
        lightCur.tintAlpha = lightAnim.from.tintAlpha + (lightTarget.tintAlpha - lightAnim.from.tintAlpha) * e;
        lightCur.glow = lightAnim.from.glow + (lightTarget.glow - lightAnim.from.glow) * e;
        lightCur.shadow = lightAnim.from.shadow + (lightTarget.shadow - lightAnim.from.shadow) * e;
        lightCur.tintColor = lightTarget.tintColor;
        if (p >= 1) lightAnim = null;
        applyLightingVisuals();
      }
      // 저녁 불빛의 아주 느린 숨쉼 — reducedMotion 이면 없음
      if (lightCur.glow > 0.01 && !calm) {
        glowLayer.alpha = lightCur.glow * (0.95 + Math.sin(t * 1.25) * 0.05);
      } else if (lightCur.glow > 0.01) {
        glowLayer.alpha = lightCur.glow;
      }
      // v2.3: 오후 완치 동물 한 마리가 동물병원 앞마당을 나와 광장까지 산책했다 돌아온다
      if (curedWalker) {
        const speed = 58;
        if (curedWalker.pause > 0) {
          curedWalker.pause = Math.max(0, curedWalker.pause - dt);
        } else {
          let remain = speed * dt;
          let guard = 0;
          while (remain > 0 && guard < 8) {
            guard += 1;
            const last = curedWalker.route.length - 1;
            if (last <= 0) break;
            const a = curedWalker.route[Math.min(curedWalker.seg, last)];
            const b = curedWalker.route[Math.min(last, curedWalker.seg + 1)];
            const segLen = Math.hypot(b.x - a.x, b.y - a.y);
            if (segLen < 0.01) {
              curedWalker.seg += 1;
              if (curedWalker.seg >= last) {
                curedWalker.seg = 0;
                curedWalker.t = 0;
                curedWalker.pause = 8;
                break;
              }
              continue;
            }
            const left = (1 - curedWalker.t) * segLen;
            if (remain < left) {
              curedWalker.t += remain / segLen;
              remain = 0;
            } else {
              remain -= left;
              curedWalker.t = 0;
              curedWalker.seg += 1;
              if (curedWalker.seg >= last) {
                curedWalker.seg = 0;
                curedWalker.t = 0;
                curedWalker.pause = 8;
                break;
              }
            }
          }
          const lastIdx = curedWalker.route.length - 1;
          if (lastIdx > 0 && curedWalker.pause <= 0) {
            const a = curedWalker.route[Math.min(curedWalker.seg, lastIdx)];
            const b = curedWalker.route[Math.min(lastIdx, curedWalker.seg + 1)];
            curedWalker.pos.x = a.x + (b.x - a.x) * curedWalker.t;
            curedWalker.pos.y = a.y + (b.y - a.y) * curedWalker.t;
          }
          curedWalker.cont.position.set(curedWalker.pos.x, curedWalker.pos.y - (calm ? 0 : Math.abs(Math.sin(t * 7)) * 4));
          curedWalker.cont.zIndex = curedWalker.pos.y;
          curedWalker.bubble?.position.set(curedWalker.pos.x, curedWalker.pos.y - 88);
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
      player.phase += dt * (player.moving ? 1.7 : 0.8);

      // 주인공 걷기 — 경로(다리 경유 포함)의 웨이포인트를 차례로 향해 일정한 속도로 걷고, 다 도착하면 정지(숨쉬기)
      if (playerTarget) {
        const dx = playerTarget.x - player.x;
        const dy = playerTarget.y - player.y;
        const dist = Math.hypot(dx, dy);
        const stepLen = PLAYER_WALK_SPEED * dt;
        if (dist <= stepLen + 0.5) {
          player.x = playerTarget.x;
          player.y = playerTarget.y;
          playerPath.shift();
          if (playerPath.length > 0) {
            playerTarget = playerPath[0];
            player.moving = true;
          } else {
            playerTarget = null;
            player.moving = false;
            setPlayerWalking(false);
            // 라운드9: 문·빈터 앞에 도착 — 화면에 입장 확인 바 또는 짓기 창을 열어 달라고 알린다
            const arrived = pendingArrive;
            pendingArrive = null;
            if (arrived?.kind === 'building') latest.current.onArriveBuilding?.(arrived.jobId);
            else if (arrived?.kind === 'plot') latest.current.onArrivePlot?.(arrived.plotId, arrived.futureJob);
            else if (arrived?.kind === 'home') latest.current.onEnterHome?.();
          }
        } else {
          player.x += (dx / dist) * stepLen;
          player.y += (dy / dist) * stepLen;
          if (Math.abs(dx) > 0.5) player.facing = dx >= 0 ? 1 : -1;
          player.moving = true;
        }
      }
      if (playerRing.visible !== playerSelected) playerRing.visible = playerSelected;
      // 선택 링은 발밑(그림자와 같은 바닥 높이)에 붙어 살짝 맥박친다
      if (playerRing.visible) {
        playerRing.position.set(0, 2 + player.bob);
        const rk = calm ? 1 : 1 + Math.sin(t * 3.4) * 0.06;
        playerRing.scale.set(rk, rk);
        playerRing.alpha = calm ? 0.9 : 0.8 + Math.sin(t * 3.4) * 0.2;
      }

      // v2.2 살아있는 주민: 하루 동선 계획에 따라 — 가게 앞 산책(wander) · 이동(walking) · 머묾(stay) · 저녁 귀가(home)
      schedClock += dt;
      for (const a of shopResidentActors) {
        a.phase += dt * 0.9;
        const st = a.state ?? 'wander';
        if (st === 'walking' && a.route && a.routeIdx !== undefined) {
          if (!calm) {
            let remain = CREW_WALK_SPEED * dt;
            let guard = 0;
            while (remain > 0 && a.routeIdx < a.route.length && guard < 6) {
              guard += 1;
              const wp = a.route[a.routeIdx];
              const dx = wp.x - a.x;
              const dy = wp.y - a.y;
              const dist = Math.hypot(dx, dy);
              if (dist <= remain + 0.5) {
                a.x = wp.x;
                a.y = wp.y;
                remain -= dist;
                a.routeIdx += 1;
              } else {
                a.x += (dx / dist) * remain;
                a.y += (dy / dist) * remain;
                if (Math.abs(dx) > 0.3) a.facing = dx >= 0 ? 1 : -1;
                remain = 0;
              }
            }
          } else if (a.route.length > 0) {
            // 움직임 줄이기: 걷지 않고 바로 도착
            const last = a.route[a.route.length - 1];
            a.x = last.x;
            a.y = last.y;
            a.routeIdx = a.route.length;
          }
          a.moving = true;
          if (a.routeIdx >= a.route.length) onCrewArrived(a);
        } else if (st === 'wander' && a.wander) {
          a.moving = true;
          const wd = a.wander;
          if (!calm) {
            const ang = wd.startAngle + t * wd.speed;
            const nx = wd.cx + Math.cos(ang) * wd.rx;
            const ny = wd.cy + Math.sin(ang) * wd.ry;
            if (Math.abs(nx - a.x) > 0.02) a.facing = nx >= a.x ? 1 : -1;
            a.x = nx;
            a.y = ny;
          } else {
            a.x = wd.cx + Math.cos(wd.startAngle) * wd.rx;
            a.y = wd.cy + Math.sin(wd.startAngle) * wd.ry;
          }
        } else {
          a.moving = false; // stay · home — 머물러 서서 상대를 바라본다
          const plan = a.plan;
          if (plan && plan.zone !== 'shop' && plan.zone !== 'home') {
            a.x = plan.anchor.x;
            a.y = plan.anchor.y;
            if (plan.partnerId) {
              const p = crewActorByResident(plan.partnerId);
              if (p && Math.abs(p.x - a.x) > 4) a.facing = p.x >= a.x ? 1 : -1;
            }
          }
        }
        // 저녁 귀가(D-5): 문 앞에 도착해 인사한 뒤 문 안으로 사라진다
        if (a.state === 'home') {
          if (a.fadeTimer !== undefined && a.fadeTimer > 0) a.fadeTimer -= dt;
          else if (!calm) a.container.alpha = Math.max(0, a.container.alpha - dt * 1.5);
          else a.container.alpha = 0;
        }
      }
      // ‘…’ 이야기 표시 — 크루 머리 위에 떠서 따라다닌다
      if (offerDotViews.length > 0) {
        const ok = clamp(0.9 / Math.max(0.05, S), 1.0, 3.0);
        for (const v of offerDotViews) {
          const a = shopResidentActors.find((x) => x.jobId === v.jobId);
          if (!a) {
            v.sprite.visible = false;
            continue;
          }
          v.sprite.visible = a.container.alpha > 0.05;
          v.sprite.scale.set(0.5 * ok, 0.5 * ok);
          v.sprite.position.set(a.x + (a.facing >= 0 ? 30 : -30), a.y - 112 + (calm ? 0 : Math.sin(t * 2.4 + v.phase) * 2.4));
        }
      }

      // 이름표 배치 (라운드8 P2-9): 화면 크기 보정(tagScreenScale)과 같은 월드 단위로 크기를 계산해
      // 발밑 가운데 → 좌/우 옆 → 한 칸 아래 → 머리 위 순으로 다른 이름표·다른 주민 얼굴을 가장 덜 가리는 자리를 고른다.
      // (예전엔 31·12 같은 고정 월드 px로 밀어, 이름표가 실제 크기보다 작게 계산돼 발밑에서 멀리 떨어져 겹쳤다)
      const sortedByY = [...actors].sort((p, q) => p.y - q.y);
      const placedTags: Array<{ l: number; r: number; t: number; b: number }> = [];
      const faceRects = actors.map((o) => ({ l: o.x - 34, t: o.y - 134, r: o.x + 34, b: o.y - 58 }));
      const tagScreenScale = clamp(S, 0.85, 1.15) / S; // 이름표도 최소 크기 유지
      lastTagScreenScale = tagScreenScale;
      const overlapArea = (a: { l: number; r: number; t: number; b: number }, b: { l: number; r: number; t: number; b: number }) => {
        const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        return w > 0 && h > 0 ? w * h : 0;
      };
      for (const a of sortedByY) {
        const tw = a.tagW * tagScreenScale;
        const th = a.tagH * tagScreenScale;
        // 라운드13 2단계: 이름표는 언제나 주인 발밑 가운데에 붙이고, 붐빌 때만 조금씩만 비켜 세운다
        // (예전엔 반 폭+22px 바깥으로 크게 밀려 이름표가 남의 캐릭터 밑에 붙어 '치우침'으로 보였다)
        const cands = [
          { dx: 0, dy: 4, cost: 0 }, // 발밑 가운데
          { dx: -(tw * 0.32 + 4), dy: 4, cost: 16 }, // 살짝 왼쪽
          { dx: tw * 0.32 + 4, dy: 4, cost: 16 }, // 살짝 오른쪽
          { dx: 0, dy: 4 + th + 2, cost: 18 }, // 한 칸 아래
          { dx: -(tw * 0.68 + 8), dy: 4, cost: 38 },
          { dx: tw * 0.68 + 8, dy: 4, cost: 38 },
          { dx: 0, dy: 4 + (th + 2) * 2, cost: 44 }, // 두 칸 아래
          { dx: 0, dy: -(136 + th), cost: 70 }, // 머리 위
        ];
        let best = cands[0];
        let bestIdx = 0;
        let bestScore = Infinity;
        for (let ci = 0; ci < cands.length; ci++) {
          const c = cands[ci];
          const cx = a.x + c.dx;
          const top = a.y + c.dy;
          const rect = { l: cx - tw / 2, r: cx + tw / 2, t: top, b: top + th };
          let score = c.cost;
          for (const r of placedTags) score += overlapArea(rect, r) * 0.24;
          for (let i = 0; i < actors.length; i++) {
            if (actors[i] === a) continue;
            score += overlapArea(rect, faceRects[i]) * 0.16;
          }
          // 라운드9: 지난 프레임에 고른 자리에는 이점을 줘 — 이름표가 좌우로 깜빡이지 않는다(라운드12: 흔들림 줄이려 조금 키움)
          if (a.tagChoice === ci) score -= 2.4;
          if (score < bestScore) {
            bestScore = score;
            best = c;
            bestIdx = ci;
          }
        }
        a.tagChoice = bestIdx;
        a.tagDx = best.dx;
        a.tagOffset = best.dy - 2;
        placedTags.push({ l: a.x + best.dx - tw / 2, r: a.x + best.dx + tw / 2, t: a.y + best.dy, b: a.y + best.dy + th });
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
        // 이름표는 걸을 때 위아래로 튀지 않게 발밑 높이에 고정한다 (이동 중 미세한 흔들림 방지)
        a.tag.position.set(a.x + a.tagDx, a.y + 2 + a.tagOffset);
        // v1.3 — 주민 이름표는 평소에 숨긴다. 주인공·말하는 주민·주인공을 고른(걷기) 동안에만 보인다
        const talkingNow = !!activeBubble && activeBubble.actor === a;
        a.tag.visible = S >= 0.28 && (a.key === 'player' || talkingNow || playerSelected);
        a.tag.scale.set(0.5 * tagScreenScale, 0.5 * tagScreenScale);
      }

      // v1.3 — 주변 대사는 다른 문장(힌트·토스트·직접 탭 반응)이 없을 때만. 막히면 주변 말풍선은 바로 내린다
      if (activeBubble && (latest.current.suppressBubbles || (!activeBubble.direct && !activeBubble.world && !latest.current.ambientAllowed))) {
        const who = activeBubble.actor;
        clearBubble();
        who.waveTimer = 0;
        who.bubbleCooldown = 2.5 + Math.random() * 2;
      }
      // 말풍선: 한 번에 1개만 유지 + 화면 크기 보정 + 간판·주민·HUD 회피 배치
      if (activeBubble) {
        const a = activeBubble.actor;
        activeBubble.timer -= dt;
        const sp = activeBubble.sprite;
        // 말풍선 글씨(18px 기준)는 지도 배율과 무관하게 화면에서 최소 약 14px 이상으로 유지한다
        const fs = bubbleScreenScale(S);
        const k = fs / S; // 월드 배율 보정
        sp.scale.set(0.5 * k, 0.5 * k);
        const bw = activeBubble.w * fs; // 화면 폭
        const bh = activeBubble.h * fs; // 화면 높이
        const aC = logicalToClient(a.x, a.y - a.bob);
        const vx = hostRect.left;
        const vy = hostRect.top;
        const curOx = view.vw / 2 - view.cx * S;
        const curOy = view.vh / 2 - view.cy * S;
        const avail: Rect = { l: vx + insets.left + 4, t: vy + insets.top + 4, r: vx + view.vw - insets.right - 4, b: vy + view.vh - insets.bottom - 4 };
        // 피해야 할 영역 ① 간판 라벨/아이콘 ② 다른 주민 얼굴
        const labelRects: Rect[] = [];
        for (const b of buildingViews) {
          const showingFull = b.label.visible;
          const cxWorld = showingFull ? b.label.x : b.icon.x;
          const cyWorld = showingFull ? b.label.y : b.icon.y;
          const wWorld = showingFull ? b.labelW * (b.label.scale.x * 2) : b.iconW * (b.icon.scale.x * 2);
          const hWorld = showingFull ? b.labelH * (b.label.scale.y * 2) : b.iconH * (b.icon.scale.y * 2);
          const top = showingFull ? cyWorld - hWorld : cyWorld - hWorld / 2;
          const left = cxWorld - wWorld / 2;
          const PAD = 8; // 간판·아이콘에 말풍선이 닿지 않게 여유
          labelRects.push({ l: vx + curOx + left * S - PAD, t: vy + curOy + top * S - PAD, r: vx + curOx + (left + wWorld) * S + PAD, b: vy + curOy + (top + hWorld) * S + PAD });
        }
        // 라운드13 2단계 후속(전체 보기 말풍선): 전체 보기 아이콘 모드(S<0.3)에서는 주민이 점처럼 작아
        //  얼굴을 피할 이유가 없다 — 사람 블로커는 빼고 간판 아이콘만 피한다(인물 때문에 말풍선이 여백으로 튀지 않게)
        const iconMode = S < 0.3;
        const faceRects: Rect[] = [];
        if (!iconMode) {
          for (const o of actors) {
            if (o === a) continue;
            const oc = logicalToClient(o.x, o.y - o.bob);
            faceRects.push({ l: oc.x - 30 * fs, t: oc.y - 130 * fs, r: oc.x + 30 * fs, b: oc.y + 8 * fs });
          }
        }
        const clampAvail = (r: Rect): Rect => {
          let { l, t, r: rr, b } = r;
          if (rr - l > avail.r - avail.l) {
            l = avail.l;
            rr = avail.r;
          } else {
            if (l < avail.l) {
              rr += avail.l - l;
              l = avail.l;
            }
            if (rr > avail.r) {
              l -= rr - avail.r;
              rr = avail.r;
            }
          }
          if (b - t > avail.b - avail.t) {
            t = avail.t;
            b = avail.b;
          } else {
            if (t < avail.t) {
              b += avail.t - t;
              t = avail.t;
            }
            if (b > avail.b) {
              t -= b - avail.b;
              b = avail.b;
            }
          }
          return { l, t, r: rr, b };
        };
        const headTop = aC.y - 128 * fs;
        // 라운드13 2단계 후속(전체 보기 말풍선): 후보는 모두 말한 주민 머리 위·옆·발밑의 가까운 자리만 둔다.
        //  (예전의 '더 왼쪽/더 오른쪽'(±bw×2) 후보는 crowd 에 막히면 말풍선을 화면 여백까지 날려 보냈다)
        const cands: Rect[] = [
          { l: aC.x - bw / 2, r: aC.x + bw / 2, b: headTop - 2, t: headTop - 2 - bh }, // 머리 위
          { l: aC.x + bw * 0.25 - bw / 2, r: aC.x + bw * 0.25 + bw / 2, b: headTop - 2, t: headTop - 2 - bh }, // 머리 위 살짝 오른쪽
          { l: aC.x - bw * 0.25 - bw / 2, r: aC.x - bw * 0.25 + bw / 2, b: headTop - 2, t: headTop - 2 - bh }, // 머리 위 살짝 왼쪽
          { l: aC.x - bw / 2, r: aC.x + bw / 2, b: headTop - 2 - bh * 0.9, t: headTop - 2 - bh * 1.9 }, // 더 높이
          { l: aC.x - 40 * fs - bw, r: aC.x - 40 * fs, b: headTop + bh * 0.4, t: headTop + bh * 0.4 - bh }, // 왼쪽
          { l: aC.x + 40 * fs, r: aC.x + 40 * fs + bw, b: headTop + bh * 0.4, t: headTop + bh * 0.4 - bh }, // 오른쪽
          { l: aC.x - 40 * fs - bw, r: aC.x - 40 * fs, t: headTop + bh * 0.4 + 4, b: headTop + bh * 0.4 + 4 + bh }, // 왼쪽 아래
          { l: aC.x + 40 * fs, r: aC.x + 40 * fs + bw, t: headTop + bh * 0.4 + 4, b: headTop + bh * 0.4 + 4 + bh }, // 오른쪽 아래
          { l: aC.x - bw / 2, r: aC.x + bw / 2, t: aC.y + 30 * fs, b: aC.y + 30 * fs + bh }, // 발밑
        ];
        if (iconMode) {
          // v1.1 — 아주 작은 전체 보기(667×320): 간판 아이콘 무리 바깥의 빈 들판(양옆·위·아래)도 후보로 둔다.
          // 아이콘을 덮지 않는 자리로 말풍선이 빠져나간다.
          let bx0 = Infinity;
          let by0 = Infinity;
          let bx1 = -Infinity;
          let by1 = -Infinity;
          for (const r of labelRects) {
            bx0 = Math.min(bx0, r.l);
            by0 = Math.min(by0, r.t);
            bx1 = Math.max(bx1, r.r);
            by1 = Math.max(by1, r.b);
          }
          if (Number.isFinite(bx0)) {
            const bcx = (bx0 + bx1) / 2;
            const bcy = (by0 + by1) / 2;
            cands.push(
              { l: bcx - bw / 2, r: bcx + bw / 2, t: by0 - 4 - bh, b: by0 - 4 }, // 아이콘 무리 위
              { l: bcx - bw / 2, r: bcx + bw / 2, t: by1 + 4, b: by1 + 4 + bh }, // 아래
              { l: bx0 - 6 - bw, r: bx0 - 6, t: bcy - bh / 2, b: bcy + bh / 2 }, // 왼쪽 들판
              { l: bx1 + 6, r: bx1 + 6 + bw, t: bcy - bh / 2, b: bcy + bh / 2 }, // 오른쪽 들판
              { l: bx0 - 6 - bw, r: bx0 - 6, t: by0, b: by0 + bh }, // 왼쪽 위
              { l: bx1 + 6, r: bx1 + 6 + bw, t: by0, b: by0 + bh }, // 오른쪽 위
              { l: bx0 - 6 - bw, r: bx0 - 6, t: by1 - bh, b: by1 }, // 왼쪽 아래
              { l: bx1 + 6, r: bx1 + 6 + bw, t: by1 - bh, b: by1 }, // 오른쪽 아래
            );
          }
        }
        const candsClamped = cands.map(clampAvail);
        // 후보 비용 = 간판 겹침 + 인물 겹침×0.35 + 머리 위 중심에서의 거리×0.9(px)
        //  → 겹침이 비슷하면 말한 주민 머리 바로 위에 붙는다(옛 규칙은 '겹침 0'인 먼 자리를 찾아 튀었다)
        const overlapArea = (r: Rect, list: Rect[]) => list.reduce((sum, bl) => {
          if (!overlaps(r, bl)) return sum;
          return sum + (Math.min(r.b, bl.b) - Math.max(r.t, bl.t)) * (Math.min(r.r, bl.r) - Math.max(r.l, bl.l));
        }, 0);
        let chosen = candsClamped[0];
        let bestCost = Infinity;
        let bestIdx = 0;
        // 지도 그림(배경)이 실제로 그려지는 화면 사각형 — 전체 보기에서 말풍선이 지도 밖 여백으로 나가면 벌점
        const mapRect: Rect = { l: vx + curOx, t: vy + curOy - 300 * S, r: vx + curOx + 3040 * S, b: vy + curOy + 1600 * S };
        const outsideMap = (r: Rect) => {
          const w = Math.max(0, mapRect.l - r.l) + Math.max(0, r.r - mapRect.r);
          const h = Math.max(0, mapRect.t - r.t) + Math.max(0, r.b - mapRect.b);
          return w * (r.b - r.t) + h * (r.r - r.l);
        };
        for (let ci = 0; ci < candsClamped.length; ci++) {
          const c = candsClamped[ci];
          const dx = (c.l + c.r) / 2 - aC.x;
          const dy = (c.t + c.b) / 2 - headTop;
          // 아이콘 모드(전체 보기)에서는 간판 아이콘을 덮는 것을 크게 벌하고, 지도 밖 빈 들판은 벌하지 않는다
          let cost =
            overlapArea(c, labelRects) * (iconMode ? 5 : 1) +
            overlapArea(c, faceRects) * 0.35 +
            Math.hypot(dx, dy) * 0.9 +
            outsideMap(c) * (iconMode ? 0 : 0.35);
          // 지난 프레임에 고른 자리에 작은 이점 — 주민이 움직여도 말풍선이 좌우로 깜빡이지 않는다
          if (activeBubble.choice === ci) cost -= 30;
          if (cost < bestCost - 0.5) {
            bestCost = cost;
            chosen = c;
            bestIdx = ci;
          }
        }
        activeBubble.choice = bestIdx;
        // 라운드13 2단계 후속: 말풍선 꼬리가 말한 주민 쪽을 향하도록 방향·위치를 맞춘다
        //  · 말풍선이 주민 위·아래면 가로 위치(tailFrac)를 주민 쪽으로, 양옆이면 좌우 꼬리를 주민 세로 위치로
        let tailEdge: BubbleTailEdge;
        let tailFrac: number;
        if (aC.x < chosen.l - 6) {
          tailEdge = 'left';
          const wantY = Math.max(22, Math.min(activeBubble.h - 22, ((aC.y - 66 * fs - chosen.t) / Math.max(1, bh)) * activeBubble.h));
          tailFrac = (wantY - 16) / Math.max(1, activeBubble.h - 32);
        } else if (aC.x > chosen.r + 6) {
          tailEdge = 'right';
          const wantY = Math.max(22, Math.min(activeBubble.h - 22, ((aC.y - 66 * fs - chosen.t) / Math.max(1, bh)) * activeBubble.h));
          tailFrac = (wantY - 16) / Math.max(1, activeBubble.h - 32);
        } else {
          const tailTargetX = Math.max(chosen.l + 26, Math.min(chosen.r - 26, aC.x));
          tailFrac = (tailTargetX - chosen.l) / Math.max(1, chosen.r - chosen.l);
          tailEdge = chosen.t >= aC.y - 24 * fs ? 'top' : 'bottom';
        }
        const tailQ = Math.round(Math.max(0, Math.min(1, tailFrac)) * 24);
        if (activeBubble.tailEdge !== tailEdge || activeBubble.tailQ !== tailQ) {
          const bub = getBubbleSprite(activeBubble.text, activeBubble.accent, tailQ / 24, tailEdge);
          sp.texture = texFromCanvas(bub.canvas);
          activeBubble.tailEdge = tailEdge;
          activeBubble.tailQ = tailQ;
        }
        const leftWorld = (chosen.l - vx - curOx) / S;
        const bottomWorld = (chosen.b - vy - curOy) / S;
        sp.position.set(leftWorld + bw / (2 * S), bottomWorld);
        // 말한 주민이 화면 밖으로 걸어 나가면 말풍선도 함께 숨긴다(화면 가장자리에 붙어 남지 않게)
        const halfWVis = view.vw / (2 * S);
        const halfHVis = view.vh / (2 * S);
        const actorOnScreen =
          a.x >= view.cx - halfWVis + 6 && a.x <= view.cx + halfWVis - 6 &&
          a.y >= view.cy - halfHVis + 24 && a.y <= view.cy + halfHVis - 4;
        sp.visible = actorOnScreen;
        sp.alpha = Math.min(1, activeBubble.timer * 3);
        if (activeBubble.timer <= 0) {
          const who = a;
          clearBubble();
          who.waveTimer = 0;
          who.bubbleCooldown = who.key === 'player' ? 7 : 4.2 + Math.random() * 2.8;
          // 안내 친구끼리 말풍선을 번갈아 이어서 말하게 한다 (한 번에 1개 유지)
          if (who.autoTalk) {
            for (const other of actors) {
              if (other.autoTalk && other !== who) other.bubbleCooldown = Math.min(other.bubbleCooldown, 0.45);
            }
          }
        }
      } else {
        for (const a of actors) {
          a.waveTimer = Math.max(0, a.waveTimer - dt);
          a.sprite.texture = a.waveTimer > 0 ? a.happyTex : a.normTex;
        }
        // 전체 보기처럼 아주 멀리 줄였을 때, 그리고 힌트·토스트가 떠 있을 때는 자동 말풍선을 멈춘다
        // v2.2: 주민끼리 나누는 일상 장면 대화는 작은 가로 화면(667×320, 기본 거리 S≈0.23)에서도 보여 준다 —
        // 말풍선 글씨는 화면 크기 기준으로 보정되므로 세계 속 주민 대화만 최소 배율을 0.18 로 낮춘다
        if (S >= 0.18 && !latest.current.suppressBubbles) {
          // (안내 힌트 바가 떠 있어도 세계 속 주민 대화는 보여 준다 — 직접 누른 반응·토스트와는 겹치지 않는다)
          if (queuedTalks.length > 0) {
            const q = queuedTalks[0];
            if (schedClock >= q.at) {
              queuedTalks.shift();
              const late = schedClock - q.at;
              if (late > 0.3) for (const r of queuedTalks) r.at += late;
              if (q.actor.container.alpha > 0.05) showBubble(q.actor, q.text, 2.8, false, true);
            }
          } else if (S >= 0.25 && latest.current.ambientAllowed) {
            for (const a of actors) {
              if (!a.autoTalk) continue;
              a.bubbleCooldown -= dt;
              if (a.bubbleCooldown <= 0 && !activeBubble) {
                nextLine(a, false);
                break;
              }
            }
          }
        }
      }
    });

    const onResize = () => {
      hostRect = host.getBoundingClientRect();
      measureInsets();
      syncView();
    };
    window.addEventListener('resize', onResize);
    measureInsets();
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
      delete (window as unknown as { __MT_TERRAIN__?: unknown }).__MT_TERRAIN__;
    };
  });

  return <div ref={hostRef} className="pixi-host village-canvas" data-testid="village-canvas" />;
}
