/**
 * v3.0 (Phase 4 · 축 2) — 실제 마을 광장이 무대가 되는 연출 (PixiJS).
 *
 *  · 모달 속 그림이 아니라 마을 화면의 광장에 직접 그린다:
 *      무대/매트 · 참여 가게의 작품 · 모여든 크루(참여 가게 크루 + 주최 안내 친구) ·
 *      별빛·음표·파티 불빛(hostKind 별) · 저녁 조명과 어우러지는 따뜻한 빛.
 *  · **참여한 가게의 작품만** 놓는다 — 쓰지 않는 자리는 아무것도 그리지 않는다(빈 슬롯·점선 없음).
 *  · 하루만 유지된다(다음 날 아침 VillageScene 이 stage=null 로 다시 그린다).
 *  · reducedMotion 이면 반짝임·둥실임 같은 자동 애니메이션을 생략한 정적 연출로 그린다.
 */
import { Container, Graphics, Sprite, canvasSprite, makeLayer, texFromCanvas } from './kit';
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
import { residentComboReady } from '../assets';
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
  props: Array<{ kind: string; x: number; y: number }>;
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

function addProp(root: Container, kind: TableauPropKind, x: number, y: number, scale: number, hostKind: string, spin: Array<{ sp: Sprite; base: number; phase: number; y: number }> | null, twinkle = false): void {
  const canvas = propCanvas(kind, hostKind, scale);
  const sp = canvasSprite(canvas, 2);
  sp.anchor.set(0.5, PROP_ANCHOR_Y);
  sp.position.set(x, y);
  sp.zIndex = y;
  root.addChild(sp);
  if (spin && (kind === 'note' || kind === 'lantern' || (kind === 'starlight' && twinkle))) {
    spin.push({ sp, base: kind === 'starlight' ? 1 : 0.95, phase: x * 0.013 + y * 0.007, y });
  }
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
    if (!hasGrowthStage) {
      addProp(root, 'stage', 1040, 668, 1.35, hostKind, null);
      meta.props.push({ kind: 'stage', x: 1040, y: 668 });
    }
    // 무대 위 배너·전구줄
    addProp(root, 'banner', 1040, 590, 0.9, hostKind, null);
    meta.props.push({ kind: 'banner', x: 1040, y: 590 });
    addProp(root, 'pennant', cx, 628, 1.15, hostKind, null);
    meta.props.push({ kind: 'pennant', x: cx, y: 628 });
  } else if (hostKind === 'birthday') {
    addProp(root, 'pennant', cx, 654, 1.25, hostKind, null);
    addProp(root, 'balloon', 862, 720, 0.95, hostKind, null);
    addProp(root, 'balloon', 1262, 730, 0.95, hostKind, null);
    addProp(root, 'cakeTable', cx, 812, 1.05, hostKind, null);
    addProp(root, 'giftBox', 986, 858, 0.8, hostKind, null);
    addProp(root, 'giftBox', 1168, 860, 0.8, hostKind, null);
    meta.props.push(
      { kind: 'pennant', x: cx, y: 654 },
      { kind: 'balloon', x: 862, y: 720 },
      { kind: 'balloon', x: 1262, y: 730 },
      { kind: 'cakeTable', x: cx, y: 812 },
      { kind: 'giftBox', x: 986, y: 858 },
      { kind: 'giftBox', x: 1168, y: 860 },
    );
  } else if (hostKind === 'picnic') {
    addProp(root, 'mat', cx, 872, 1.55, hostKind, null);
    addProp(root, 'basket', 872, 884, 0.95, hostKind, null);
    addProp(root, 'flowerPot', 1284, 886, 0.95, hostKind, null);
    meta.props.push(
      { kind: 'mat', x: cx, y: 872 },
      { kind: 'basket', x: 872, y: 884 },
      { kind: 'flowerPot', x: 1284, y: 886 },
    );
  } else {
    // exhibit
    addProp(root, 'arch', cx, 742, 1.25, hostKind, null);
    addProp(root, 'mat', cx, 874, 1.45, hostKind, null);
    addProp(root, 'easel', 1274, 802, 0.9, hostKind, null);
    addProp(root, 'flowerPot', 868, 864, 0.95, hostKind, null);
    addProp(root, 'flowerPot', 1286, 884, 0.95, hostKind, null);
    meta.props.push(
      { kind: 'arch', x: cx, y: 742 },
      { kind: 'mat', x: cx, y: 874 },
      { kind: 'easel', x: 1274, y: 802 },
      { kind: 'flowerPot', x: 868, y: 864 },
      { kind: 'flowerPot', x: 1286, y: 884 },
    );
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
    let n = 0;
    for (const [nx, ny, ns] of [
      [944, 566, 0.7],
      [1108, 552, 0.8],
      [1186, 640, 0.66],
      [888, 648, 0.6],
    ] as Array<[number, number, number]>) {
      addProp(root, 'note', nx, ny, ns, hostKind, spin);
      meta.props.push({ kind: 'note', x: nx, y: ny });
      n++;
    }
    addProp(root, 'starlight', cx, 560, 1.2, hostKind, spin, true);
    meta.props.push({ kind: 'starlight', x: cx, y: 560 });
    addProp(root, 'lantern', 826, 704, 0.85, hostKind, spin);
    addProp(root, 'lantern', 1318, 704, 0.85, hostKind, spin);
    meta.props.push({ kind: 'lantern', x: 826, y: 704 }, { kind: 'lantern', x: 1318, y: 704 });
  } else if (hostKind === 'birthday') {
    addProp(root, 'candle', 1046, 792, 0.85, hostKind, spin);
    addProp(root, 'candle', 1108, 792, 0.85, hostKind, spin);
    meta.props.push({ kind: 'candle', x: 1046, y: 792 }, { kind: 'candle', x: 1108, y: 792 });
  } else if (hostKind === 'picnic') {
    addProp(root, 'starlight', cx, 610, 0.9, hostKind, spin, true);
    meta.props.push({ kind: 'starlight', x: cx, y: 610 });
  } else {
    addProp(root, 'starlight', cx, 610, 0.9, hostKind, spin, true);
    meta.props.push({ kind: 'starlight', x: cx, y: 610 });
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
