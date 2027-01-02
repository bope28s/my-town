/**
 * v3.0 (Phase 4 · 축 2) — 실제 마을 광장이 무대가 되는 연출 (PixiJS).
 *
 *  · 모달 속 그림이 아니라 마을 화면의 광장에 직접 그린다:
 *      무대/매트 · 참여 가게의 작품 · 모여든 크루(참여 가게 크루 + 주최 안내 친구) ·
 *      별빛·음표·파티 불빛(hostKind 별) · 저녁 조명과 어우러지는 따뜻한 빛.
 *  · **참여한 가게의 작품만** 놓는다 — 쓰지 않는 자리는 아무것도 그리지 않는다(빈 슬롯·점선 없음).
 *  · 하루만 유지된다(다음 날 아침 VillageScene 이 stage=null 로 다시 그린다).
 *  · reducedMotion 이면 반짝임·둥실임 같은 자동 애니메이션을 생략한 정적 연출로 그린다.
 *  · v3.0 후속 — 풍선·가랜드·파티 테이블·선물 상자·무대 배너·랜턴 6종은 마을·우리 집과 같은
 *    3D 클레이 PNG(public/assets/stage/) Sprite 로 그린다. PNG 가 아직 없을 때만 기존 2D 도형으로 폴백한다.
 *  · v3.0 후속(clay cake) — 생일 파티 테이블 위 2D 초 2개를 3D 클레이 딸기 크림 케이크(촛불 2개,
 *    public/assets/stage/birthday-cake.png) Sprite 하나로 교체했다. PNG 가 없을 때만 예전 2D 초 2개로 폴백한다.
 */
import { Container, Graphics, Sprite, canvasSprite, makeLayer, texFromCanvas, texFromImage } from './kit';
import {
  PLAZA_STAGE_CENTER,
  PLAZA_STAGE_CROWD_SPOTS,
  PLAZA_STAGE_SPOTS,
  tableauTemplateOf,
  type TableauPropKind,
} from '../data/tableaus';
import { drawTableauProp } from '../render/tableau';
import { makeSurface } from '../render/canvas';
import { getFallbackResidentSprite, getResidentGroundShadow, getResidentSprite } from '../render/resident';
import { getImage, hasImage, residentComboReady } from '../assets';
import type { GameData, PlazaStage, Resident, Work, WorkKind } from '../domain/types';
import { greeterOfShop } from '../domain/firstJob';
import { workPayloadOf, renderWorkTransparentCanvas } from '../render/works';
import { tableauById } from '../domain/tableaux';

export interface PlazaStageWorkView {
  jobId: WorkKind;
  title: string;
  x: number;
  y: number;
  hasArt: boolean;
}

export interface PlazaStageMeta {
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
  emptySlots: 0;
  props: Array<{ kind: string; x: number; y: number; source?: 'clay' | '2d'; w?: number; h?: number; anchorY?: number; z?: number }>;
  works: PlazaStageWorkView[];
  crowd: Array<{ name: string; x: number; y: number; guide: boolean }>;
}

export interface PlazaStageView {
  root: Container;
  meta: PlazaStageMeta;
  animate: (elapsed: number) => void;
  destroy: () => void;
}

const PROP_CANVAS = 300;
const PROP_CY = 215;
const PROP_ANCHOR_Y = PROP_CY / PROP_CANVAS;

function propCanvas(kind: TableauPropKind, hostKind: string, scale = 1): HTMLCanvasElement {
  const surf = makeSurface(PROP_CANVAS, PROP_CANVAS, 2);
  drawTableauProp(surf.ctx, kind, PROP_CANVAS / 2, PROP_CY, 1.55 * scale, hostKind);
  return surf.canvas;
}

/** 작품이 아직 없거나 지워진 참여 가게 — 작은 별빛 메달 카드(빈 자리 표시가 아니라 완성된 소품) */
function makeStageTokenCanvas(jobId: WorkKind, hostKind: string): HTMLCanvasElement {
  const surf = makeSurface(140, 140, 2);
  const { ctx } = surf;
  const night = hostKind === 'concert' || hostKind === 'festival';
  ctx.fillStyle = 'rgba(58,53,40,0.2)';
  ctx.beginPath();
  ctx.ellipse(70, 122, 34, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = night ? '#F6E7C4' : '#FFF6E6';
  ctx.beginPath();
  ctx.arc(70, 72, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = night ? '#FFE08A' : '#E3C48F';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(70, 72, 40, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = night ? '#FFE08A' : '#E9A6A0';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 17 : 7;
    const a = (Math.PI / 4) * i - Math.PI / 2;
    const px = 70 + Math.cos(a) * r;
    const py = 72 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  void jobId;
  return surf.canvas;
}

function clampSpot(i: number): { x: number; y: number } {
  return PLAZA_STAGE_SPOTS[i % PLAZA_STAGE_SPOTS.length];
}

function crowdSpot(i: number): { x: number; y: number } {
  return PLAZA_STAGE_CROWD_SPOTS[i % PLAZA_STAGE_CROWD_SPOTS.length];
}

function makeCrewSprite(r: Resident, opts: { guide?: boolean; scale?: number } = {}): Container {
  const cont = makeLayer(`stage-crew-${r.id}`);
  const ready = residentComboReady(r.appearance);
  const spriteData = ready ? getResidentSprite(r.appearance, false, null) : getFallbackResidentSprite(r.guideColor ?? '#A8BCA1');
  const sp = canvasSprite(spriteData.canvas, 4.8);
  sp.anchor.set(0.5, 1);
  sp.scale.set((opts.scale ?? 1) * (1 / 4.8));
  const shadow = new Sprite(texFromCanvas(getResidentGroundShadow()));
  shadow.anchor.set(0.5, 0.5);
  shadow.position.set(0, 2);
  shadow.scale.set(0.36, 0.29);
  shadow.alpha = 0.5;
  cont.addChild(shadow, sp);
  return cont;
}

export interface StageClayPropSpec {
  /** assets/ 아래 경로 (public/assets/stage/*.png) */
  asset: string;
  /** scale=1 일 때 스프라이트 가로 크기(월드 px) — 예전 2D 도형이 차지하던 자리와 비슷하게 맞춘다 */
  width: number;
  /** 세로 기준점(0=맨 위, 1=맨 아래) — 예전 2D 도형의 기준 y(cy) 자리에 오도록 정한다 */
  anchorY: number;
  /** 지면에 닿는 큰 소품(파티 테이블)은 발밑 y 로 깊이 정렬해 크루·선물보다 앞에 그린다 */
  sortAtFoot?: boolean;
}

/** 광장 무대 전용 3D 클레이 소품 kind — 템플릿 공용 2D kind 에 생일 케이크(birthdayCake)를 더한다 */
export type StageClayKind = TableauPropKind | 'birthdayCake';

/** 광장 무대에서 2D 도형 대신 3D 클레이 PNG 스프라이트로 그리는 소품 — 풍선·가랜드·파티 테이블·선물 상자·무대 배너·랜턴 6종 + 생일 케이크 */
export const STAGE_CLAY_PROPS: Partial<Record<StageClayKind, StageClayPropSpec>> = {
  balloon: { asset: 'stage/balloons.png', width: 132, anchorY: 0.5 },
  pennant: { asset: 'stage/garland.png', width: 336, anchorY: 0.36 },
  cakeTable: { asset: 'stage/party-table.png', width: 218, anchorY: 0.36, sortAtFoot: true },
  giftBox: { asset: 'stage/gift-box.png', width: 82, anchorY: 0.97 },
  banner: { asset: 'stage/stage-banner.png', width: 292, anchorY: 0.97 },
  lantern: { asset: 'stage/lantern.png', width: 60, anchorY: 0.98 },
  // v3.0 후속(clay cake) — 생일 파티 테이블 위 딸기 크림 미니 케이크 + 촛불 2개(예전 2D 초 2개 대체)
  birthdayCake: { asset: 'stage/birthday-cake.png', width: 104, anchorY: 0.97 },
};

/** 생일 케이크 촛불의 따뜻한 후광 캔버스(96×96 논리) — 부드러운 원형 그라데이션 */
function cakeGlowCanvas(): HTMLCanvasElement {
  const surf = makeSurface(96, 96, 2);
  const { ctx } = surf;
  const g = ctx.createRadialGradient(48, 48, 2, 48, 48, 46);
  g.addColorStop(0, 'rgba(255,226,150,0.9)');
  g.addColorStop(0.45, 'rgba(255,214,128,0.36)');
  g.addColorStop(1, 'rgba(255,214,128,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 96);
  return surf.canvas;
}

/** 소품 PNG 가 로드돼 있으면 3D 클레이 Sprite 로 그린다 — 로드 전·실패 때만 기존 2D 도형 폴백 */
function clayTextureOf(kind: StageClayKind): { img: HTMLImageElement; spec: StageClayPropSpec } | null {
  const spec = STAGE_CLAY_PROPS[kind];
  if (!spec || !hasImage(spec.asset)) return null;
  const img = getImage(spec.asset) as HTMLImageElement;
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;
  return { img, spec };
}

interface PlacedProp {
  source: 'clay' | '2d';
  /** 클레이 Sprite 의 월드 크기·세로 기준점·깊이(검증·스냅샷용) */
  w?: number;
  h?: number;
  anchorY?: number;
  z?: number;
}

function addProp(
  root: Container,
  kind: StageClayKind,
  x: number,
  y: number,
  scale: number,
  hostKind: string,
  spin: Array<{ sp: Sprite; base: number; phase: number; y: number }> | null,
  twinkle = false,
  zLift = 0,
): PlacedProp {
  const clay = clayTextureOf(kind);
  if (clay) {
    const sp = new Sprite(texFromImage(clay.img));
    const w = clay.spec.width * scale;
    const h = w * (clay.img.naturalHeight / clay.img.naturalWidth);
    sp.anchor.set(0.5, clay.spec.anchorY);
    sp.width = w;
    sp.height = h;
    sp.position.set(x, y);
    sp.zIndex = (clay.spec.sortAtFoot ? y + (1 - clay.spec.anchorY) * h : y) + zLift;
    root.addChild(sp);
    if (spin && (kind === 'note' || kind === 'lantern' || (kind === 'starlight' && twinkle))) {
      spin.push({ sp, base: kind === 'starlight' ? 1 : 0.95, phase: x * 0.013 + y * 0.007, y });
    }
    return { source: 'clay', w, h, anchorY: clay.spec.anchorY, z: sp.zIndex };
  }
  // 폴백: 생일 케이크 PNG 가 없을 때만 예전처럼 2D 흰 초 2개를 좌우로 꽂는다
  if (kind === 'birthdayCake') {
    for (const dx of [-31, 31]) {
      const canvas = propCanvas('candle', hostKind, scale * 0.85);
      const sp = canvasSprite(canvas, 2);
      sp.anchor.set(0.5, PROP_ANCHOR_Y);
      sp.position.set(x + dx, y - 7);
      sp.zIndex = y + zLift;
      root.addChild(sp);
      if (spin) spin.push({ sp, base: 0.95, phase: (x + dx) * 0.013 + y * 0.007, y: y - 7 });
    }
    return { source: '2d' };
  }
  // 폴백: 소품 PNG 가 없을 때만 기존 2D 도형으로 그린다
  const canvas = propCanvas(kind, hostKind, scale);
  const sp = canvasSprite(canvas, 2);
  sp.anchor.set(0.5, PROP_ANCHOR_Y);
  sp.position.set(x, y);
  sp.zIndex = y + zLift;
  root.addChild(sp);
  if (spin && (kind === 'note' || kind === 'lantern' || (kind === 'starlight' && twinkle))) {
    spin.push({ sp, base: kind === 'starlight' ? 1 : 0.95, phase: x * 0.013 + y * 0.007, y });
  }
  return { source: '2d' };
}

/**
 * 지금 광장에 세울 실제 무대 연출을 만든다.
 * stage 가 없으면 null. 반환된 root 를 depthLayer 에 넣고, 정리할 때 view.destroy() 를 부른다.
 */
export function buildPlazaStageView(opts: {
  data: GameData;
  stage: PlazaStage;
  reducedMotion: boolean;
  fallbackWorkOf: (jobId: WorkKind) => HTMLCanvasElement;
  workAssetsReady: (w: Work) => boolean;
}): PlazaStageView | null {
  const { data, stage, reducedMotion } = opts;
  const tpl = tableauTemplateOf(stage.templateId);
  const tableau = tableauById(data, stage.tableauId);
  const hostKind = stage.hostKind ?? tpl.hostKind;

  const root = makeLayer('plaza-stage');
  root.sortableChildren = true;
  const spin: Array<{ sp: Sprite; base: number; phase: number; y: number }> = [];
  const meta: PlazaStageMeta = {
    active: true,
    tableauId: stage.tableauId,
    templateId: stage.templateId,
    hostKind,
    title: tableau?.title ?? tpl.title,
    day: stage.day,
    participantJobIds: [...stage.participantJobIds],
    workCount: 0,
    crowdCount: 0,
    propCount: 0,
    emptySlots: 0,
    props: [],
    works: [],
    crowd: [],
  };

  const cx = PLAZA_STAGE_CENTER.x;
  const cy = PLAZA_STAGE_CENTER.y;

  // 광장 무대 소품 배치 — addProp + meta.props 기록을 한 곳으로
  const place = (kind: StageClayKind, x: number, y: number, scale: number, spinList: typeof spin | null = null, twinkle = false, zLift = 0) => {
    const placed = addProp(root, kind, x, y, scale, hostKind, spinList, twinkle, zLift);
    meta.props.push({ kind, x, y, ...placed });
  };

  // ── ① 무대/매트 + 은은한 바닥 빛 ──────────────────────────
  // 저녁·별빛 장면이면 광장 바닥에 따뜻한 타원 빛무리를 깐다(공연·축제·생일)
  if (hostKind !== 'picnic' && hostKind !== 'exhibit') {
    const glow = new Graphics();
    glow.ellipse(cx, cy + 44, 250, 96).fill({ color: hostKind === 'birthday' ? 0xffe2b0 : 0xffe9a8, alpha: 0.16 });
    glow.ellipse(cx, cy + 44, 160, 62).fill({ color: 0xfff3c9, alpha: 0.16 });
    glow.zIndex = 500;
    root.addChild(glow);
  }
  if (hostKind === 'concert' || hostKind === 'festival') {
    // 성장 4단계의 작은 무대(g-stage 1040,640)가 이미 있으면 그 무대를 그대로 쓰고,
    // 없으면 최소 무대 소품을 세운다 — 어느 쪽이든 무대 위에 서는 장면이 된다.
    const hasGrowthStage = (data.village.growthLevel ?? 0) >= 4;
    if (!hasGrowthStage) place('stage', 1040, 668, 1.35);
    // 무대 위 배너(나무 기둥이 무대에 서도록 발 위치 646)·전구줄
    place('banner', 1040, 646, 0.9);
    place('pennant', cx, 604, 1.15);
    // 무대 양옆 풍선 묶음 — 기둥·랜턴·작품 자리와 겹치지 않게 광장 가장자리에 띄운다
    place('balloon', 736, 730, 0.9);
    place('balloon', 1418, 734, 0.9);
  } else if (hostKind === 'birthday') {
    place('pennant', cx, 654, 1.25);
    place('balloon', 862, 720, 0.95);
    place('balloon', 1262, 730, 0.95);
    place('cakeTable', cx, 807, 1.05);
    // 생일 케이크(딸기 크림 + 촛불 2개)는 식탁보 위에 놓이도록 파티 테이블의 발밑 정렬(z)보다 위에 그린다
    const tableSpec = STAGE_CLAY_PROPS.cakeTable!;
    const tableClay = clayTextureOf('cakeTable');
    const tableH = (tableSpec.width * 1.05) / ((tableClay ? tableClay.img.naturalHeight / tableClay.img.naturalWidth : 0) || 1.111);
    const tableFootZ = 807 + (1 - tableSpec.anchorY) * tableH;
    // v3.0 후속(clay cake) — 2D 초 2개 대신 3D 클레이 케이크 Sprite 하나를 식탁보 한가운데 올린다
    const cakeY = 796;
    const cakeLift = Math.max(0, tableFootZ - cakeY + 6);
    place('birthdayCake', cx, cakeY, 1, null, false, cakeLift);
    // 촛불의 따뜻한 후광 — 케이크 뒤(z 한 칸 아래)에서 아주 천천히 반짝인다
    const glowY = cakeY - 91;
    const glowSp = canvasSprite(cakeGlowCanvas(), 2);
    glowSp.anchor.set(0.5, 0.5);
    glowSp.position.set(cx, glowY);
    glowSp.width = 118;
    glowSp.height = 118;
    glowSp.zIndex = cakeY + cakeLift - 1;
    root.addChild(glowSp);
    if (!reducedMotion) spin.push({ sp: glowSp, base: 0.62, phase: 1.7, y: glowY });
    // 선물 상자는 테이블 양옆 바닥에 (테이블 뒤로 숨지 않게 바깥으로)
    place('giftBox', 898, 882, 0.8);
    place('giftBox', 1258, 884, 0.8);
  } else if (hostKind === 'picnic') {
    place('mat', cx, 872, 1.55);
    place('basket', 872, 884, 0.95);
    place('flowerPot', 1284, 886, 0.95);
  } else {
    // exhibit
    place('arch', cx, 742, 1.25);
    place('mat', cx, 874, 1.45);
    place('easel', 1274, 802, 0.9);
    place('flowerPot', 868, 864, 0.95);
    place('flowerPot', 1286, 884, 0.95);
  }

  // ── ② 참여한 가게의 작품만 ─────────────────────────────
  const jobs = stage.participantJobIds.filter((j) => !!j);
  jobs.forEach((jobId, i) => {
    const spot = clampSpot(i);
    const latest = [...data.works].filter((w) => w.jobId === jobId).sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt) || b.createdAt - a.createdAt)[0] ?? null;
    const payload = latest ? workPayloadOf(latest) : null;
    const ready = !!latest && !!payload && opts.workAssetsReady(latest);
    const canvas = ready && payload ? renderWorkTransparentCanvas(payload, 136) : latest ? opts.fallbackWorkOf(jobId) : makeStageTokenCanvas(jobId, hostKind);
    const cont = makeLayer(`stage-work-${jobId}`);
    cont.position.set(spot.x, spot.y);
    // 작품 발밑 작은 매트(접지)
    const mat = new Graphics();
    mat.ellipse(0, 0, 40, 13).fill({ color: 0xfaf5ea, alpha: 0.78 });
    mat.ellipse(0, 0, 40, 13).stroke({ width: 2, color: 0xe3c48f, alpha: 0.9 });
    const shadow = new Graphics();
    shadow.ellipse(0, 2, 20, 6).fill({ color: 0x3a3528, alpha: 0.2 });
    const sp = canvasSprite(canvas, 2);
    sp.anchor.set(0.5, 1);
    const size = i === 0 && jobs.length === 1 ? 108 : 92;
    sp.width = size;
    sp.height = size;
    sp.position.set(0, 6);
    cont.addChild(mat, shadow, sp);
    cont.zIndex = spot.y;
    root.addChild(cont);
    meta.works.push({ jobId, title: latest?.title ?? '작품', x: spot.x, y: spot.y, hasArt: ready });
    meta.workCount += 1;
  });

  // ── ③ 모여든 크루(참여 가게 크루) + 주최 안내 친구 ────────────
  const crewResidents: Resident[] = [];
  for (const j of jobs) {
    const r = greeterOfShop(data, j);
    if (r && !crewResidents.some((x) => x.id === r.id)) crewResidents.push(r);
  }
  let ci = 0;
  // 주최 안내 친구(토토·미나) — 생일 파티엔 토토, 그 밖엔 미나가 함께 서서 잔치를 즐긴다
  const guideName = hostKind === 'birthday' ? '토토' : hostKind === 'concert' ? '미나' : null;
  if (guideName) {
    const guideRes = data.residents.find((r) => r.isGuide && r.name === guideName) ?? data.residents.find((r) => r.isGuide);
    if (guideRes && !crewResidents.some((x) => x.id === guideRes.id)) {
      crewResidents.push(guideRes);
    }
  }
  crewResidents.slice(0, PLAZA_STAGE_CROWD_SPOTS.length).forEach((r) => {
    const spot = crowdSpot(ci++);
    const cont = makeCrewSprite(r, { guide: !!r.isGuide, scale: 0.94 });
    cont.position.set(spot.x, spot.y);
    cont.zIndex = spot.y;
    root.addChild(cont);
    meta.crowd.push({ name: r.name, x: spot.x, y: spot.y, guide: !!r.isGuide });
    meta.crowdCount += 1;
  });

  // ── ④ hostKind 별 반짝임 — 음표·별빛·조명 ────────────────
  if (hostKind === 'concert' || hostKind === 'festival') {
    for (const [nx, ny, ns] of [
      [944, 566, 0.7],
      [1108, 552, 0.8],
      [1186, 640, 0.66],
      [888, 648, 0.6],
    ] as Array<[number, number, number]>) {
      place('note', nx, ny, ns, spin);
    }
    place('starlight', cx, 560, 1.2, spin, true);
    place('lantern', 826, 704, 0.85, spin);
    place('lantern', 1318, 704, 0.85, spin);
  } else if (hostKind === 'birthday') {
    // 생일 파티는 초를 위(① 무대 소품)에서 이미 식탁보 위에 올렸다
  } else if (hostKind === 'picnic') {
    place('starlight', cx, 610, 0.9, spin, true);
  } else {
    place('starlight', cx, 610, 0.9, spin, true);
  }
  meta.propCount = meta.props.length;

  // 광장 제일 앞쪽(남쪽)에 서는 연출이라 Y 정렬에서 840 근처에 둔다
  root.zIndex = 840;

  const animate = (elapsed: number) => {
    if (reducedMotion) return;
    for (const s of spin) {
      s.sp.alpha = s.base * (0.82 + 0.18 * Math.sin(elapsed * 2.1 + s.phase));
      s.sp.y = s.y + Math.sin(elapsed * 1.6 + s.phase) * 3;
    }
  };

  const destroy = () => {
    try {
      root.parent?.removeChild(root);
      root.destroy({ children: true });
    } catch {
      /* noop */
    }
  };

  void spin;
  return { root, meta, animate, destroy };
}
