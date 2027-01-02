/**
 * v2.2 (Phase 1 · 축 4-2 / 4-5) — 살아있는 주민의 하루 동선 (순수 함수 · 결정적).
 *
 * 아침에는 전원 자기 가게 앞. 오후에는 그날(day 시드)의 두 갈래가 함께 열린다:
 *   ① 고정 단짝 5쌍 중 그날의 한 쌍이 서로의 가게에 놀러 가 대화
 *   ② 단짝이 아닌 다른 이웃과의 일반 교류 (놀러 가기 · 광장 벤치 수다 · 음악실 앞 감상 · 선물 받은 옷 산책)
 * 저녁에는 모두 자기 가게로 돌아와 인사하고 문 안으로 사라진다(집 = 가게 연출).
 *
 * 보상·부탁 없음 · 저장 없음(파생). 경로는 `routeBetween()`(나무다리·장애물 우회)을 그대로 쓴다.
 * 성능: 오후에 실제로 걷는 크루는 최대 4명.
 */
import type { Building, DayPhase, GameData, JobId, Resident, WorkKind } from './types';
import { PLOT_LAYOUT, PLAZA, VILLAGE_W } from '../data/npc';
import { JOB_BY_ID } from '../data/jobs';
import { BESTIE_PAIRS, crewProfileOf, fillProfileLine, isWorkKindJobId } from '../data/crewProfiles';
import { MUSIC_LISTEN_LINES, OUTFIT_WALK_LINES, EVENING_HOME_LINES, PLAZA_CHAT_LINES, pairLinesFor } from '../data/neighborLines';
import { buildObstacles, isWalkablePoint, routeBetween, type ObstacleRect, type TerrainPoint } from './villageTerrain';
import { growthLevelOf } from './villageGrowth';
import { greeterOfShop, protagonistOf } from './firstJob';
import { crewMemoryLines } from './crewMemory';
import { composerTraceOf, traceWornWorkFor, traceWorkOf } from './villageTraces';

export type CrewSceneId = 'D-1' | 'D-2' | 'D-3' | 'D-4' | 'D-5';
export type CrewZone = 'shop' | 'visit' | 'plaza' | 'music' | 'walk' | 'home';
export type CrewRelation = 'shop' | 'best' | 'neighbor' | 'plaza' | 'music' | 'walk' | 'home';

/** 가게 크루가 서 있는 앞마당 중심 — 기존 makeShopResidentActor 의 산책 타원 중심과 같다 */
export const CREW_SPOT = { dx: 74, dy: 62 } as const;
/** 광장 벤치 두 자리 (분수·꽃 화단·가로등과 겹치지 않는 광장 동쪽 돌판) */
export const PLAZA_BENCH: ReadonlyArray<{ x: number; y: number }> = [
  { x: 1226, y: 762 },
  { x: 1268, y: 754 },
];
/** 음악실 앞 감상 자리 (작곡가 가게 앞마당) */
export const MUSIC_LISTEN_OFFSETS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: -62, dy: 60 },
  { dx: 52, dy: 78 },
];
export const MAX_AFTERNOON_MOVERS = 4;

export interface CrewPlan {
  residentId: string;
  jobId: WorkKind;
  name: string;
  zone: CrewZone;
  /** 자기 가게 앞마당 중심 */
  shopAnchor: { x: number; y: number };
  /** 서는(또는 맴돌) 자리 */
  anchor: { x: number; y: number };
  /** 목적지까지 걷는 경로(없으면 제자리) */
  route: TerrainPoint[] | null;
  /** 함께 이야기하는 상대 크루 */
  partnerId: string | null;
  relation: CrewRelation;
  scene: CrewSceneId | null;
  /** 이 계획이 낳은 대화 묶음 key (없으면 조용히 지나간다) */
  talkKey: string | null;
  /** 들고 있거나 입는 것 — 없음. 옷 산책(D-4)은 wornWorkId 를 그대로 쓴다 */
  worn?: boolean;
}

/** 주고받는 말풍선 한 줄 — 같은 talkKey 끼리 순서대로 나눈다 */
export interface CrewTalk {
  talkKey: string;
  scene: CrewSceneId | null;
  /** 이 말을 하는 크루의 residentId */
  residentId: string;
  text: string;
  /** 같은 묶음 안에서 몇 번째인지 (0부터) */
  order: number;
}

export interface CrewSchedule {
  phase: DayPhase;
  plans: CrewPlan[];
  talks: CrewTalk[];
  /** 이 시간대에 실제로 일어나는 일상 장면(중복 제거) */
  scenes: CrewSceneId[];
}

export function crewSpotOf(building: Building | undefined): { x: number; y: number } {
  const def = building ? PLOT_LAYOUT[building.plotId] : undefined;
  if (!def) return { x: 0, y: 0 };
  return { x: def.x + CREW_SPOT.dx, y: def.y + CREW_SPOT.dy };
}

function shopNameOf(data: GameData, jobId: JobId): string {
  const b = data.buildings.find((x) => x.jobId === jobId);
  if (!b) return JOB_BY_ID[jobId]?.buildingName ?? '가게';
  return b.customName || b.facade.signText || JOB_BY_ID[jobId]?.buildingName || '가게';
}

interface CrewInfo {
  resident: Resident;
  jobId: WorkKind;
  name: string;
  spot: { x: number; y: number };
}

function crewsOf(data: GameData): CrewInfo[] {
  const protagonist = protagonistOf(data);
  const out: CrewInfo[] = [];
  for (const b of data.buildings) {
    if (!isWorkKindJobId(b.jobId)) continue;
    const crew = greeterOfShop(data, b.jobId);
    if (!crew) continue;
    // 주인공이 그 가게를 겸하는 옛 세이브는 주인공을 크루로 움직이지 않는다
    if (protagonist && crew.id === protagonist.id) continue;
    out.push({ resident: crew, jobId: b.jobId, name: crew.name, spot: crewSpotOf(b) });
  }
  return out;
}

function dedupe<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

function isWalkable(spot: TerrainPoint, obstacles: ObstacleRect[]): boolean {
  return isWalkablePoint(spot.x, spot.y, obstacles) && spot.x > 0 && spot.x < VILLAGE_W;
}

/** 경로를 만들고, 갈 수 없으면 null(그때는 그 자리에 머문다) */
function routeTo(from: TerrainPoint, to: TerrainPoint, obstacles: ObstacleRect[]): TerrainPoint[] | null {
  if (!isWalkable(to, obstacles)) return null;
  const r = routeBetween(from, to, obstacles);
  return r && r.length > 0 ? r : null;
}

/** 기준 계획(아침·제자리) — 모두 자기 가게 앞 */
function basePlans(crews: CrewInfo[]): CrewPlan[] {
  return crews.map((c) => ({
    residentId: c.resident.id,
    jobId: c.jobId,
    name: c.name,
    zone: 'shop',
    shopAnchor: { ...c.spot },
    anchor: { ...c.spot },
    route: null,
    partnerId: null,
    relation: 'shop',
    scene: null,
    talkKey: null,
  }));
}

function pushTalk(talks: CrewTalk[], talkKey: string, scene: CrewSceneId | null, entries: Array<{ residentId: string; text: string }>) {
  let order = 0;
  for (const e of entries) {
    if (!e.text) continue;
    talks.push({ talkKey, scene, residentId: e.residentId, text: e.text, order: order++ });
  }
}

interface AfternoonResult {
  plans: CrewPlan[];
  talks: CrewTalk[];
  scenes: CrewSceneId[];
}

function buildAfternoon(data: GameData, crews: CrewInfo[]): AfternoonResult {
  const plans = basePlans(crews);
  const byId = new Map(plans.map((p) => [p.residentId, p]));
  const crewByJob = new Map<WorkKind, CrewInfo>(crews.map((c) => [c.jobId, c]));
  const talks: CrewTalk[] = [];
  const scenes = new Set<CrewSceneId>();
  const day = data.village.day;
  const obstacles = buildObstacles(data.buildings, growthLevelOf(data));
  const busy = new Set<string>(); // 이미 이번 오후에 다른 장면에 나간 크루
  let movers = 0;

  const memoryOf = (jobId: WorkKind) => {
    const lines = crewMemoryLines(data, jobId);
    return lines[0] ?? null;
  };

  // ── ① 고정 단짝 1쌍 — 그날의 쌍이 순환한다 ──
  const openPairs = BESTIE_PAIRS.filter(([a, b]) => crewByJob.has(a) && crewByJob.has(b));
  let bestieCoveredD1 = false;
  if (openPairs.length > 0 && movers < MAX_AFTERNOON_MOVERS) {
    const pair = openPairs[((day % openPairs.length) + openPairs.length) % openPairs.length];
    // 방향도 날마다 번갈아 — 어느 쪽이 놀러 가는지 결정적
    const flip = ((day + Math.floor(day / openPairs.length)) % 2) === 0;
    const vJob = flip ? pair[0] : pair[1];
    const hJob = flip ? pair[1] : pair[0];
    const v = crewByJob.get(vJob)!;
    const h = crewByJob.get(hJob)!;
    if (isWalkable(h.spot, obstacles)) {
      const dest = { x: h.spot.x - 52, y: h.spot.y + 4 };
      const route = isWalkable(dest, obstacles) ? routeTo(v.spot, dest, obstacles) : null;
      if (route) {
        const vp = byId.get(v.resident.id)!;
        const scene: CrewSceneId | null = (vJob === 'farmer' && hJob === 'baker') || (vJob === 'baker' && hJob === 'farmer') ? 'D-1' : null;
        vp.zone = 'visit';
        vp.anchor = dest;
        vp.route = route;
        vp.partnerId = h.resident.id;
        vp.relation = 'best';
        vp.scene = scene;
        vp.talkKey = `best:${vJob}>${hJob}`;
        const vProf = crewProfileOf(vJob);
        const hProf = crewProfileOf(hJob);
        const lines = dedupe(
          [
            memoryOf(vJob),
            vProf ? fillProfileLine(vJob === 'farmer' && hJob === 'baker' ? pairLinesFor('farmer', 'baker', day).visitor : vProf.visitLine, { shop: shopNameOf(data, hJob), name: h.name }) : '',
            memoryOf(hJob),
            hProf ? fillProfileLine(hJob === 'baker' && vJob === 'farmer' ? pairLinesFor('farmer', 'baker', day).host : hProf.visitReply, { shop: shopNameOf(data, hJob), name: v.name }) : '',
            vJob === 'farmer' && hJob === 'baker' ? pairLinesFor('farmer', 'baker', day).visitor2 ?? '' : '',
          ].filter(Boolean) as string[],
        ).slice(0, 3);
        pushTalk(
          talks,
          vp.talkKey!,
          scene,
          lines.map((text, i) => ({ residentId: i % 2 === 0 ? v.resident.id : h.resident.id, text })),
        );
        busy.add(v.resident.id);
        busy.add(h.resident.id);
        movers += 1;
        if (scene === 'D-1') {
          scenes.add('D-1');
          bestieCoveredD1 = true;
        }
      }
    }
  }

  // ── ② 다른 이웃과의 일반 교류 — 놀러 가기(방문) 공통 ──
  const doneVisit = (v: CrewInfo, h: CrewInfo, scene: CrewSceneId | null, relation: CrewPlan['relation'], keyPrefix: string): boolean => {
    if (movers >= MAX_AFTERNOON_MOVERS) return false;
    const dest = { x: h.spot.x - 48, y: h.spot.y - 4 };
    const route = isWalkable(dest, obstacles) ? routeTo(v.spot, dest, obstacles) : null;
    if (!route) return false;
    const vp = byId.get(v.resident.id)!;
    vp.zone = 'visit';
    vp.anchor = dest;
    vp.route = route;
    vp.partnerId = h.resident.id;
    vp.relation = relation;
    vp.scene = scene;
    vp.talkKey = `${keyPrefix}:${v.jobId}>${h.jobId}`;
    const pair = pairLinesFor(v.jobId, h.jobId, day);
    const vProf = crewProfileOf(v.jobId);
    const hProf = crewProfileOf(h.jobId);
    const vars = { shop: shopNameOf(data, h.jobId), name: h.name };
    const lines = dedupe(
      [
        memoryOf(v.jobId),
        vProf ? fillProfileLine(vProf.neighborVisitLine, vars) : '',
        memoryOf(h.jobId),
        pair ? fillProfileLine(pair.host, vars) : hProf ? fillProfileLine(hProf.visitReply, vars) : '',
        pair?.visitor2 ? fillProfileLine(pair.visitor2, vars) : '',
      ].filter(Boolean) as string[],
    ).slice(0, 3);
    pushTalk(talks, vp.talkKey!, scene, lines.map((text, i) => ({ residentId: i % 2 === 0 ? v.resident.id : h.resident.id, text })));
    busy.add(v.resident.id);
    busy.add(h.resident.id);
    movers += 1;
    if (scene) scenes.add(scene);
    return true;
  };

  // D-1 농부가 빵집에 놀러 감 — 단짝 방문이 이미 D-1 이 아니면 일반 교류로 오후마다 함께 열린다
  if (!scenes.has('D-1') && crewByJob.has('farmer') && crewByJob.has('baker')) {
    const v = crewByJob.get('farmer')!;
    const h = crewByJob.get('baker')!;
    if (!busy.has(v.resident.id) && !busy.has(h.resident.id)) doneVisit(v, h, 'D-1', 'neighbor', 'd1');
  }
  void bestieCoveredD1;

  // ── ③ 남은 자리(최대 4명) — 날마다 돌아가며 D-2 / D-3 / D-4 / 일반 교류 이웃 방문을 채운다 ──
  const doNeighborVisit = (): boolean => {
    if (movers >= MAX_AFTERNOON_MOVERS) return false;
    const candidates: Array<[CrewInfo, CrewInfo]> = [];
    for (const v of crews) {
      for (const h of crews) {
        if (v.jobId === h.jobId) continue;
        if (busy.has(v.resident.id) || busy.has(h.resident.id)) continue;
        const prof = crewProfileOf(v.jobId);
        if (prof && prof.bestie === h.jobId) continue; // 단짝은 ①에서만
        candidates.push([v, h]);
      }
    }
    if (candidates.length === 0) return false;
    const pick = candidates[(((day * 5 + Math.floor(day / 2)) % candidates.length) + candidates.length) % candidates.length];
    return doneVisit(pick[0], pick[1], null, 'neighbor', 'nb');
  };

  const doPlaza = (): boolean => {
    if (movers + 2 > MAX_AFTERNOON_MOVERS) return false;
    const free = crews.filter((c) => !busy.has(c.resident.id));
    const pairs: Array<[CrewInfo, CrewInfo]> = [];
    for (const a of free) for (const b of free) if (a.jobId !== b.jobId) pairs.push([a, b]);
    if (pairs.length === 0) return false;
    const [a, b] = pairs[(((day * 3 + 1) % pairs.length) + pairs.length) % pairs.length];
    const ra = routeTo(a.spot, PLAZA_BENCH[0], obstacles);
    const rb = routeTo(b.spot, PLAZA_BENCH[1], obstacles);
    if (!ra || !rb) return false;
    const ap = byId.get(a.resident.id)!;
    const bp = byId.get(b.resident.id)!;
    ap.zone = 'plaza';
    ap.anchor = { ...PLAZA_BENCH[0] };
    ap.route = ra;
    ap.partnerId = b.resident.id;
    ap.relation = 'plaza';
    ap.scene = 'D-2';
    ap.talkKey = `plaza:${a.jobId}+${b.jobId}`;
    bp.zone = 'plaza';
    bp.anchor = { ...PLAZA_BENCH[1] };
    bp.route = rb;
    bp.partnerId = a.resident.id;
    bp.relation = 'plaza';
    bp.scene = 'D-2';
    bp.talkKey = ap.talkKey;
    const chat = PLAZA_CHAT_LINES[day % PLAZA_CHAT_LINES.length];
    const memA = memoryOf(a.jobId);
    const memB = memoryOf(b.jobId);
    const raw = dedupe([memA, chat.a, memB, chat.b].filter(Boolean) as string[]).slice(0, 3);
    const ordered = raw.map((text, i) => ({ residentId: i % 2 === 0 ? a.resident.id : b.resident.id, text }));
    pushTalk(talks, ap.talkKey!, 'D-2', ordered);
    busy.add(a.resident.id);
    busy.add(b.resident.id);
    movers += 2;
    scenes.add('D-2');
    return true;
  };

  const doWearWalk = (): boolean => {
    if (movers >= MAX_AFTERNOON_MOVERS) return false;
    // v2.3 — 저장된 wornWorkId 뿐 아니라 패션 흔적의 대표 옷(선물받은 옷·부티크 크루의 대표 옷)도 입고 산책한다
    const walker = crews.find((c) => !busy.has(c.resident.id) && (!!c.resident.wornWorkId || !!traceWornWorkFor(data, c.resident)));
    if (!walker) return false;
    const cx = PLAZA.cx;
    const cy = PLAZA.cy + 20;
    const rx = Math.min(PLAZA.rx - 78, 286);
    const ry = Math.min(PLAZA.ry - 40, 150);
    const start = ((day % 4) * Math.PI) / 2;
    const loop: TerrainPoint[] = [];
    for (let k = 1; k <= 4; k++) {
      const ang = start + (k * Math.PI) / 2;
      loop.push({ x: Math.round(cx + Math.cos(ang) * rx), y: Math.round(cy + Math.sin(ang) * ry) });
    }
    let cur: TerrainPoint = walker.spot;
    const route: TerrainPoint[] = [];
    for (const wp of loop) {
      const leg = routeTo(cur, wp, obstacles);
      if (!leg) return false;
      route.push(...leg);
      cur = wp;
    }
    const homeLeg = routeTo(cur, walker.spot, obstacles);
    if (!homeLeg) return false;
    route.push(...homeLeg);
    const wp = byId.get(walker.resident.id)!;
    wp.zone = 'walk';
    wp.anchor = { ...walker.spot };
    wp.route = route;
    wp.relation = 'walk';
    wp.scene = 'D-4';
    wp.talkKey = `walk:${walker.jobId}`;
    wp.worn = true;
    // v2.3 — 대표 옷(패션 흔적)을 입고 걸을 때는 그 옷 제목을 언급한다
    const traceFit = traceWornWorkFor(data, walker.resident);
    const walkLine = traceFit ? `「${(traceFit.title ?? '').trim() || '대표 옷'}」 입고 걸으니 정말 신나! 광장을 한 바퀴 돌아 볼래!` : OUTFIT_WALK_LINES[day % OUTFIT_WALK_LINES.length];
    pushTalk(talks, wp.talkKey!, 'D-4', [{ residentId: walker.resident.id, text: walkLine }]);
    busy.add(walker.resident.id);
    movers += 1;
    scenes.add('D-4');
    return true;
  };

  const doMusic = (maxListeners: number): boolean => {
    if (movers >= MAX_AFTERNOON_MOVERS || !crewByJob.has('composer')) return false;
    const composer = crewByJob.get('composer')!;
    if (busy.has(composer.resident.id)) return false;
    const listeners = crews.filter((c) => c.jobId !== 'composer' && !busy.has(c.resident.id));
    const pickCount = Math.min(MAX_AFTERNOON_MOVERS - movers, maxListeners, listeners.length);
    if (pickCount <= 0) return false;
    const startIdx = day % listeners.length;
    let placed = 0;
    for (let k = 0; k < listeners.length && placed < pickCount; k++) {
      const l = listeners[(startIdx + k) % listeners.length];
      const spot = {
        x: composer.spot.x + MUSIC_LISTEN_OFFSETS[placed % MUSIC_LISTEN_OFFSETS.length].dx,
        y: composer.spot.y + MUSIC_LISTEN_OFFSETS[placed % MUSIC_LISTEN_OFFSETS.length].dy,
      };
      const route = routeTo(l.spot, spot, obstacles);
      if (!route) continue;
      const lp = byId.get(l.resident.id)!;
      lp.zone = 'music';
      lp.anchor = spot;
      lp.route = route;
      lp.relation = 'music';
      lp.scene = 'D-3';
      lp.talkKey = `music:${composer.jobId}:${l.jobId}`;
      lp.partnerId = composer.resident.id;
      // v2.3 — 작곡가의 마을 흔적 곡이 있으면 감상 장면에서 그 곡 제목을 언급한다
      const traceSong = composerTraceOf(data)?.work;
      const listenLine = traceSong
        ? `「${(traceSong.title ?? '').trim() || '새 노래'}」… 정말 좋은 곡이야! 나도 자꾸 흥얼거리게 돼.`
        : MUSIC_LISTEN_LINES[(day + placed) % MUSIC_LISTEN_LINES.length];
      pushTalk(talks, lp.talkKey, 'D-3', [{ residentId: l.resident.id, text: listenLine }]);
      busy.add(l.resident.id);
      movers += 1;
      placed += 1;
    }
    if (placed === 0) return false;
    const cKey = `music:${composer.jobId}:${composer.jobId}`;
    const cp = byId.get(composer.resident.id)!;
    cp.talkKey = cKey;
    cp.scene = 'D-3';
    const composerSong = traceWorkOf(data, 'composer');
    pushTalk(talks, cKey, 'D-3', [
      { residentId: composer.resident.id, text: composerSong ? `「${(composerSong.title ?? '').trim() || '새 노래'}」, 들어 줘서 고마워! 기분이 좋아!` : '내 노래를 들어 줘서 고마워! 기분이 좋아!' },
    ]);
    scenes.add('D-3');
    return true;
  };

  const r = ((day % 3) + 3) % 3;
  if (r === 0) {
    // 광장 벤치 수다(D-2) — 단짝이 아닌 두 크루가 나란히 앉아 수다
    if (!doPlaza()) {
      if (!doNeighborVisit()) doMusic(1);
    }
  } else if (r === 1) {
    // 선물 받은 옷 입고 산책(D-4) + 음악실 앞 감상(D-3)
    doWearWalk();
    doMusic(2);
    doNeighborVisit();
  } else {
    // 다른 이웃과의 일반 교류 방문 + 음악 감상(D-3) 또는 옷 산책(D-4)
    doNeighborVisit();
    if (!doMusic(1)) doWearWalk();
    if (movers < MAX_AFTERNOON_MOVERS) {
      if (!doWearWalk()) doMusic(1);
    }
  }

  return { plans, talks, scenes: Array.from(scenes) };
}

/** 저녁 — 모두 자기 가게로 돌아온다. 낮에 나갔던 크루는 걸어서 돌아오고, 나머지는 가게 문 앞에서 사라진다(D-5) */
function buildEvening(data: GameData, crews: CrewInfo[], afternoon: AfternoonResult): AfternoonResult {
  const plans = basePlans(crews);
  const byId = new Map(plans.map((p) => [p.residentId, p]));
  const talks: CrewTalk[] = [];
  const obstacles = buildObstacles(data.buildings, growthLevelOf(data));
  const day = data.village.day;
  const afterById = new Map(afternoon.plans.map((p) => [p.residentId, p]));
  for (const c of crews) {
    const p = byId.get(c.resident.id)!;
    p.zone = 'home';
    p.relation = 'home';
    p.scene = 'D-5';
    p.anchor = { ...c.spot };
  }
  // 낮에 다른 곳에 있던 크루: 지금 서 있는 자리(낮 계획의 도착지)에서 가게로 돌아오는 경로
  for (const c of crews) {
    const a = afterById.get(c.resident.id);
    if (!a) continue;
    const wasOut = a.zone === 'visit' || a.zone === 'plaza' || a.zone === 'music';
    if (!wasOut) continue;
    const back = routeTo(a.anchor, c.spot, obstacles);
    if (!back) continue;
    const p = byId.get(c.resident.id)!;
    p.route = back;
    p.talkKey = `home:${c.jobId}`;
    p.partnerId = null;
    pushTalk(talks, p.talkKey!, 'D-5', [{ residentId: c.resident.id, text: EVENING_HOME_LINES[(day + crews.indexOf(c)) % EVENING_HOME_LINES.length] }]);
  }
  // 오늘의 손님맞이 인사 한 줄 — 밖에 나갔던 크루가 한 명도 없으면 대표 크루 하나가 문 앞에서 인사
  if (talks.length === 0 && crews.length > 0) {
    const c = crews[day % crews.length];
    const p = byId.get(c.resident.id)!;
    p.talkKey = `home:${c.jobId}`;
    pushTalk(talks, p.talkKey!, 'D-5', [{ residentId: c.resident.id, text: EVENING_HOME_LINES[day % EVENING_HOME_LINES.length] }]);
  }
  return { plans, talks, scenes: ['D-5'] };
}

/** 하루 동선 전체(계획 + 대화 + 장면) — day·phase·가게·옷차림이 바뀔 때만 다시 계산한다 */
export function crewScheduleOf(data: GameData, phase: DayPhase): CrewSchedule {
  const crews = crewsOf(data);
  if (crews.length === 0) return { phase, plans: [], talks: [], scenes: [] };
  if (phase === 'morning') return { phase, plans: basePlans(crews), talks: [], scenes: [] };
  if (phase === 'evening') {
    const afternoon = buildAfternoon(data, crews);
    const ev = buildEvening(data, crews, afternoon);
    return { phase, ...ev };
  }
  const afternoon = buildAfternoon(data, crews);
  return { phase, ...afternoon };
}

/** 오후에 실제로 걷는 크루 수 (성능 예산 확인용) */
export function moverCountOf(schedule: CrewSchedule): number {
  return schedule.plans.filter((p) => !!p.route && p.route.length > 0).length;
}

/** 그 시간대에 보이는 일상 장면 목록 (D-1~D-5) — 테스트·검증용 */
export function dailyScenesOf(data: GameData, phase: DayPhase): CrewSceneId[] {
  return crewScheduleOf(data, phase).scenes;
}
