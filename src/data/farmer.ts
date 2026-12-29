import type {
  FarmerBaseCropId,
  FarmerBasketId,
  FarmerCareId,
  FarmerCross,
  FarmerCropId,
  FarmerGridId,
  FarmerHybridCropId,
  FarmerLayoutId,
  FarmerPestId,
  FarmerPipeKind,
  FarmerPlant,
  FarmerRibbonId,
  FarmerTagId,
  FarmerTileState,
  FarmerWorkPayload,
  MissionCondition,
  MissionType,
  OrderCheck,
} from '../domain/types';

/**
 * v3 7단계 — 농부(햇살 농장 / 텃밭 온실) 3단계 미니게임 데이터.
 *
 *  1단계: 씨앗 고르기 & 텃밭 구획에 심기 — 4칸/6칸 텃밭 구획에 작물 6종 씨앗을 심는다
 *  2단계: 햇빛·물·영양 흙으로 가꾸기 — 작물마다 순서가 다른 돌봄(햇빛 창문 · 물뿌리개 · 영양 흙)으로
 *         새싹 → 꽃 → 열매 순서로 키운다
 *  3단계: 수확 & 바구니 담기 — 다 자란 작물을 톡톡 수확해 바구니(3종)에 담고 리본·라벨 태그를 골라 완성
 *
 * 예술가(빈 캔버스에 직접 그리기)와 달리, 정해진 텃밭 구획에 씨앗을 심고 때에 맞는 돌봄으로 키워
 * 수확한 작물을 바구니에 담는 '과정·조립(코어 엔진 B)' 손맛이다. 실시간 대기 없이 한 번에 완성된다.
 */

export type FarmerTool = FarmerCareId | 'plant' | 'harvest';

export interface FarmerCropDef {
  id: FarmerCropId;
  /** 작물 이름 (딸기 · 당근 …) */
  name: string;
  /** 완성 이름에 쓰는 말 (딸기 바구니 …) */
  noun: string;
  hint: string;
  /** 3D 점토 작물 PNG 에셋 */
  asset: string;
  /** 기억 카드·견본 색 */
  hex: string;
  /** 기억 카드의 대표 이름 */
  lookLabel: string;
  /** 성장 단계(0→1 새싹 · 1→2 꽃 · 2→3 열매)마다 필요한 돌봄 — 씨앗마다 순서가 다르다 */
  care: [FarmerCareId, FarmerCareId, FarmerCareId];
}

export const FARMER_CROPS: FarmerCropDef[] = [
  {
    id: 'strawberry',
    name: '딸기',
    noun: '딸기 바구니',
    hint: '달콤한 빨간 딸기 — 물을 좋아해요',
    asset: 'farmer/crop-strawberry.png',
    hex: '#E86A5E',
    lookLabel: '딸기',
    care: ['water', 'sun', 'fertilizer'],
  },
  {
    id: 'carrot',
    name: '당근',
    noun: '당근 바구니',
    hint: '주황빛 당근 — 영양 흙을 좋아해요',
    asset: 'farmer/crop-carrot.png',
    hex: '#F29B4B',
    lookLabel: '당근',
    care: ['water', 'fertilizer', 'water'],
  },
  {
    id: 'tomato',
    name: '방울토마토',
    noun: '방울토마토 바구니',
    hint: '톡톡 터지는 방울토마토 — 햇빛을 좋아해요',
    asset: 'farmer/crop-tomato.png',
    hex: '#E0564B',
    lookLabel: '방울토마토',
    care: ['sun', 'water', 'fertilizer'],
  },
  {
    id: 'corn',
    name: '옥수수',
    noun: '옥수수 바구니',
    hint: '노랗고 알찬 옥수수 — 햇빛을 듬뿍 받아요',
    asset: 'farmer/crop-corn.png',
    hex: '#F4CE5A',
    lookLabel: '옥수수',
    care: ['water', 'sun', 'sun'],
  },
  {
    id: 'herb',
    name: '허브',
    noun: '허브 향기 바구니',
    hint: '향긋한 초록 허브 — 물을 자주 마셔요',
    asset: 'farmer/crop-herb.png',
    hex: '#6FB97A',
    lookLabel: '허브',
    care: ['water', 'water', 'sun'],
  },
  {
    id: 'sunflower',
    name: '해바라기',
    noun: '해바라기 바구니',
    hint: '해 닮은 노란 해바라기 — 햇빛이 제일 좋아요',
    asset: 'farmer/crop-sunflower.png',
    hex: '#F2B33D',
    lookLabel: '해바라기',
    care: ['sun', 'water', 'sun'],
  },
];
export const FARMER_BASE_CROPS: FarmerCropDef[] = FARMER_CROPS;

// ── 4차 개편: 씨앗 교배 실험실 — 교배 작물 4종(달빛딸기는 숨은 희귀 품종) ──────
export interface FarmerHybridDef extends FarmerCropDef {
  id: FarmerHybridCropId;
  /** 희귀(숨은) 품종인지 — 도감에서 발견 전에는 ??? 로 보인다 */
  rare: boolean;
  /** 품종 설명 카드 한 줄 */
  desc: string;
  /** 발견 힌트 (도감 ??? 칸에 보여 준다) */
  hintLine: string;
}

export const FARMER_HYBRIDS: FarmerHybridDef[] = [
  {
    id: 'rainbowcarrot',
    name: '무지개당근',
    noun: '무지개당근',
    hint: '당근의 달콤함과 알록달록 무늬가 만난 당근',
    asset: 'farmer2/hybrid-rainbowcarrot.png',
    hex: '#F29B4B',
    lookLabel: '무지개당근',
    care: ['water', 'sun', 'fertilizer'],
    rare: false,
    desc: '주황 당근 몸에 일곱 빛깔 빗살무늬가 감긴 신기한 당근이에요.',
    hintLine: '주황빛 당근이 씨앗 하나와 만나면 태어나요',
  },
  {
    id: 'hearttomato',
    name: '하트토마토',
    noun: '하트토마토',
    hint: '두근두근 하트 모양 토마토',
    asset: 'farmer2/hybrid-hearttomato.png',
    hex: '#E85F64',
    lookLabel: '하트토마토',
    care: ['water', 'sun', 'fertilizer'],
    rare: false,
    desc: '빨간 열매 둘이 만나 하트 모양으로 부풀어 오른 사랑스러운 토마토예요.',
    hintLine: '빨간 둥근 씨앗 두 가지가 만나면 태어나요',
  },
  {
    id: 'candycorn',
    name: '캔디옥수수',
    noun: '캔디옥수수',
    hint: '분홍-노랑 알갱이가 파스텔 캔디 같은 옥수수',
    asset: 'farmer2/hybrid-candycorn.png',
    hex: '#F0A9B8',
    lookLabel: '캔디옥수수',
    care: ['water', 'sun', 'fertilizer'],
    rare: false,
    desc: '알갱이가 분홍과 버터 노랑으로 층층이 물든 달콤한 옥수수예요.',
    hintLine: '노란 옥수수가 다른 씨앗과 만나면 태어나요',
  },
  {
    id: 'moonberry',
    name: '달빛딸기',
    noun: '달빛딸기',
    hint: '해바라기 왕관을 쓴 황금빛 전설의 딸기',
    asset: 'farmer2/hybrid-moonberry.png',
    hex: '#F4C34E',
    lookLabel: '달빛딸기',
    care: ['water', 'sun', 'fertilizer'],
    rare: true,
    desc: '해바라기처럼 빛나는 왕관을 쓰고 별가루가 반짝이는 전설의 황금 딸기예요.',
    hintLine: '빨간 딸기와 해님 닮은 꽃이 만나면… 어쩌면 전설이 태어날지도!',
  },
];
export const HYBRID_BY_ID: Record<string, FarmerHybridDef> = Object.fromEntries(FARMER_HYBRIDS.map((c) => [c.id, c]));
export const FARMER_ALL_CROPS: FarmerCropDef[] = [...FARMER_CROPS, ...FARMER_HYBRIDS];
export const CROP_BY_ID: Record<string, FarmerCropDef> = Object.fromEntries(FARMER_ALL_CROPS.map((c) => [c.id, c]));
export const FARMER_BASE_CROP_IDS: FarmerBaseCropId[] = ['strawberry', 'carrot', 'tomato', 'corn', 'herb', 'sunflower'];

/** 교배 결과표 키 — 두 부모 id 를 사전순으로 정렬해 + 로 잇는다 */
function pairKey(a: string, b: string): string {
  return [a, b].sort().join('+');
}

/**
 * 결정론적 교배 레시피표.
 *  - 당근이 들어가면 → 무지개당근
 *  - 옥수수가 들어가면(당근 제외) → 캔디옥수수
 *  - 토마토가 들어가면(위 제외) → 하트토마토
 *  - 딸기 + 해바라기 → 달빛딸기 (숨은 희귀 품종 ★)
 *  - 딸기 + 허브 / 허브 + 해바라기 → 서로 비슷해 새 품종 없이 한 부모가 그대로 난다
 */
export const FARMER_RECIPE_TABLE: Record<string, FarmerHybridCropId> = {
  [pairKey('strawberry', 'carrot')]: 'rainbowcarrot',
  [pairKey('tomato', 'carrot')]: 'rainbowcarrot',
  [pairKey('corn', 'carrot')]: 'rainbowcarrot',
  [pairKey('herb', 'carrot')]: 'rainbowcarrot',
  [pairKey('sunflower', 'carrot')]: 'rainbowcarrot',
  [pairKey('strawberry', 'corn')]: 'candycorn',
  [pairKey('tomato', 'corn')]: 'candycorn',
  [pairKey('herb', 'corn')]: 'candycorn',
  [pairKey('sunflower', 'corn')]: 'candycorn',
  [pairKey('strawberry', 'tomato')]: 'hearttomato',
  [pairKey('herb', 'tomato')]: 'hearttomato',
  [pairKey('sunflower', 'tomato')]: 'hearttomato',
  [pairKey('strawberry', 'sunflower')]: 'moonberry',
};

/** 두 씨앗을 교배한다 — 결정론적 (같은 조합이면 언제나 같은 결과) */
export function crossSeeds(a: FarmerBaseCropId, b: FarmerBaseCropId): FarmerCross {
  if (a === b) return { a, b, result: a, hybrid: false };
  const hit = FARMER_RECIPE_TABLE[pairKey(a, b)];
  if (hit) return { a, b, result: hit, hybrid: true };
  // 새 품종이 안 나오는 조합 — 허브가 섞였으면 허브가 아닌 쪽이 그대로 난다
  const result: FarmerCropId = a === 'herb' ? b : b === 'herb' ? a : a;
  return { a, b, result, hybrid: false };
}

/** 어떤 교배 작물을 만들 수 있는 부모 조합 목록 (도감·완성 도우미) */
export function recipesForHybrid(hybrid: FarmerHybridCropId): Array<[FarmerBaseCropId, FarmerBaseCropId]> {
  const out: Array<[FarmerBaseCropId, FarmerBaseCropId]> = [];
  for (const [k, v] of Object.entries(FARMER_RECIPE_TABLE)) {
    if (v !== hybrid) continue;
    const [a, b] = k.split('+') as [FarmerBaseCropId, FarmerBaseCropId];
    out.push([a, b]);
  }
  return out;
}


export interface FarmerCareDef {
  id: FarmerCareId;
  name: string;
  /** 도구 이름 (버튼 글자) */
  toolName: string;
  hint: string;
  /** 작물이 이 돌봄을 기다릴 때 보여 주는 말 */
  needLine: string;
  /** 잘못된 돌봄을 줬을 때 한 마디 */
  wrongLine: string;
  iconKey: string;
}

export const FARMER_CARE: FarmerCareDef[] = [
  {
    id: 'sun',
    name: '햇빛',
    toolName: '햇빛 창문',
    hint: '햇빛 창문을 활짝 열어 햇빛을 쬐어 줘요',
    needLine: '햇빛이 기다려요!',
    wrongLine: '지금은 햇빛이 아니라 다른 돌봄이 필요해요.',
    iconKey: 'sun',
  },
  {
    id: 'water',
    name: '물주기',
    toolName: '물뿌리개',
    hint: '물뿌리개로 흠뻑 물을 줘요',
    needLine: '목이 말라요!',
    wrongLine: '지금은 물을 줄 때가 아니에요.',
    iconKey: 'drop',
  },
  {
    id: 'fertilizer',
    name: '영양 흙',
    toolName: '영양 흙',
    hint: '영양 흙을 뿌려 든든하게 키워요',
    needLine: '영양 흙이 필요해요!',
    wrongLine: '지금은 영양 흙을 줄 때가 아니에요.',
    iconKey: 'sprout',
  },
];
export const CARE_BY_ID: Record<string, FarmerCareDef> = Object.fromEntries(FARMER_CARE.map((c) => [c.id, c]));

export interface FarmerLayoutDef {
  id: FarmerLayoutId;
  name: string;
  hint: string;
  count: number;
  cols: number;
}

export const FARMER_LAYOUTS: FarmerLayoutDef[] = [
  { id: 'beds4', name: '4칸 텃밭', hint: '아담한 네 칸 텃밭 — 처음 시작하기 좋아요', count: 4, cols: 2 },
  { id: 'beds6', name: '6칸 텃밭', hint: '넓은 여섯 칸 텃밭 — 작물을 가득 심어요', count: 6, cols: 3 },
];
export const LAYOUT_BY_ID: Record<string, FarmerLayoutDef> = Object.fromEntries(FARMER_LAYOUTS.map((l) => [l.id, l]));

// ── 4차 개편: 물길 회전 퍼즐 밭 판 — 4종(4×3 · 4×4 · 5×3 · 5×4) ──────────
export interface FarmerGridDef {
  id: FarmerGridId;
  name: string;
  hint: string;
  cols: number;
  rows: number;
  /** 수원(우물) 타일 번호 */
  source: number;
  /** 밭(작물 심는 곳) 타일 번호 */
  plots: number[];
  /** 바위 장애물 타일 번호 */
  rocks: number[];
  /** 해충 수 */
  pests: number;
}

export const FARMER_GRIDS: FarmerGridDef[] = [
  { id: 'g43', name: '4×3 밭', hint: '아담한 4×3 밭 — 밭 2곳 · 해충 1마리', cols: 4, rows: 3, source: 8, plots: [1, 11], rocks: [5], pests: 1 },
  { id: 'g44', name: '4×4 밭', hint: '넓어진 4×4 밭 — 밭 3곳 · 해충 2마리', cols: 4, rows: 4, source: 12, plots: [2, 7, 13], rocks: [5, 15], pests: 2 },
  { id: 'g53', name: '5×3 밭', hint: '기다란 5×3 밭 — 밭 3곳 · 해충 2마리', cols: 5, rows: 3, source: 10, plots: [2, 6, 14], rocks: [7, 4], pests: 2 },
  { id: 'g54', name: '5×4 밭', hint: '큰 5×4 밭 — 밭 4곳 · 해충 2마리', cols: 5, rows: 4, source: 15, plots: [2, 6, 9, 18], rocks: [7, 4], pests: 2 },
];
export const GRID_BY_ID: Record<string, FarmerGridDef> = Object.fromEntries(FARMER_GRIDS.map((g) => [g.id, g]));
export const DEFAULT_FARMER_GRID: FarmerGridId = 'g43';

/** 방향 — 0 북 · 1 동 · 2 남 · 3 서 */
export const FARMER_DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/** 관 모양·회전 → 물이 통하는 방향 목록 (회전은 시계방향 90°×rot) */
export function pipePorts(kind: FarmerPipeKind | undefined, rot: number | undefined): number[] {
  const base = kind === 'straight' ? [1, 3] : kind === 'elbow' ? [0, 1] : kind === 'tee' ? [1, 2, 3] : [];
  const r = ((Math.floor(Number(rot) || 0) % 4) + 4) % 4;
  return base.map((d) => (d + r) % 4);
}

/** 수원 타일의 물길 — 상하좌우 어느 쪽으로도 물을 보낸다 */
export const SOURCE_PORTS = [0, 1, 2, 3];

export interface FarmerWater {
  /** 물이 든 타일 번호 */
  wet: number[];
  /** 물이 닿은 밭 타일 번호 */
  wateredPlots: number[];
  /** 물이 든 관 타일의 통하는 방향 (번호 → 방향[]) */
  wetPorts: Record<number, number[]>;
}

/** 지금 회전 상태에서 수원에서 물이 퍼지는 타일을 계산한다 (해충이 앉은 타일은 막힘) */
export function computeFarmerWater(
  tiles: FarmerTileState[],
  cols: number,
  rows: number,
  lockPests = true,
): FarmerWater {
  const wet = new Set<number>();
  const wetPorts: Record<number, number[]> = {};
  const wateredPlots = new Set<number>();
  const source = tiles.findIndex((t) => t.kind === 'source');
  if (source < 0) return { wet: [], wateredPlots: [], wetPorts };
  const queue: number[] = [source];
  wet.add(source);
  wetPorts[source] = [...SOURCE_PORTS];
  while (queue.length > 0) {
    const i = queue.shift() as number;
    const r = Math.floor(i / cols);
    const c = i % cols;
    const ports = wetPorts[i] ?? [];
    for (const d of ports) {
      const [dc, dr] = FARMER_DIRS[d];
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const j = nr * cols + nc;
      const t = tiles[j];
      if (!t) continue;
      if (t.kind === 'plot') {
        wateredPlots.add(j);
        continue;
      }
      if (t.kind !== 'pipe') continue;
      if (lockPests && t.pest) continue;
      if (wet.has(j)) continue;
      const jp = pipePorts(t.pipe, t.rot);
      if (!jp.includes((d + 2) % 4)) continue;
      wet.add(j);
      wetPorts[j] = jp;
      queue.push(j);
    }
  }
  const wetList = Array.from(wet).sort((a, b) => a - b);
  return { wet: wetList, wateredPlots: Array.from(wateredPlots).sort((a, b) => a - b), wetPorts };
}

/** 밭 판이 풀렸는지 — 모든 밭에 물이 닿고(심어져 있고) 해충이 남아 있지 않아야 한다 */
export function isFarmerPuzzleSolved(tiles: FarmerTileState[], cols: number, rows: number): boolean {
  const plots = tiles.map((t, i) => (t.kind === 'plot' ? i : -1)).filter((i) => i >= 0);
  if (plots.length === 0) return false;
  if (tiles.some((t) => t.pest)) return false;
  const w = computeFarmerWater(tiles, cols, rows);
  return plots.every((p) => w.wateredPlots.includes(p));
}

/** 밭 판 각 관 타일에 배정된 정답 회전을 적용한다 (힌트·빠른 완성·테스트용) */
export function applyFarmerSolution(tiles: FarmerTileState[], solutionRots: Record<number, number>): FarmerTileState[] {
  return tiles.map((t, i) => {
    const out: FarmerTileState = { ...t };
    if (out.pest) {
      delete out.pest;
      delete out.pestKind;
    }
    if (out.kind === 'pipe' && solutionRots[i] !== undefined) {
      out.rot = (((solutionRots[i] % 4) + 4) % 4) as 0 | 1 | 2 | 3;
    }
    return out;
  });
}

export interface FarmerPuzzle {
  gridId: FarmerGridId;
  cols: number;
  rows: number;
  tiles: FarmerTileState[];
  /** 관 타일 번호 → 정답 회전 */
  solutionRots: Record<number, number>;
  seed: number;
  pests: number;
}

function farmerRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pipeKindForPorts(ports: number[]): { kind: FarmerPipeKind; rot: number } | null {
  const want = Array.from(new Set(ports)).sort((x, y) => x - y).join(',');
  if (Object.keys(ports).length < 0) return null;
  for (const kind of ['straight', 'elbow', 'tee'] as FarmerPipeKind[]) {
    for (let rot = 0; rot < 4; rot++) {
      const got = pipePorts(kind, rot).sort((x, y) => x - y).join(',');
      if (got === want) return { kind, rot };
    }
  }
  return null;
}

/**
 * 밭 판 퍼즐을 만든다 — 결정론적(같은 gridId·seed → 같은 판).
 *  1) 수원에서 각 밭 옆 칸까지 무작위 최단 경로를 뚫는다
 *  2) 경로가 합쳐진 칸의 방향 집합으로 관 모양(직선·ㄱ자·T자)을 정한다
 *  3) 관 회전을 섞고, 정답 경로 위 관 타일에 해충을 앉힌다
 */
export function buildFarmerPuzzle(gridId: FarmerGridId, seed: number): FarmerPuzzle {
  const def = GRID_BY_ID[gridId] ?? FARMER_GRIDS[0];
  const { cols, rows, source, plots, rocks, pests } = def;
  const rockSet = new Set(rocks);
  const plotSet = new Set(plots);
  const baseSeed = (seed | 0) || 1;
  for (let attempt = 0; attempt < 400; attempt++) {
    const rng = farmerRng(baseSeed + attempt * 7919);
    const dirOrder = [0, 1, 2, 3];
    const ports: number[][] = Array.from({ length: cols * rows }, () => []);
    const passable = (i: number) => !rockSet.has(i) && !plotSet.has(i) && i !== source;
    let fail = false;
    for (const plot of plots) {
      const pr = Math.floor(plot / cols);
      const pc = plot % cols;
      // 밭 옆 칸(들) 중 통과 가능한 칸을 목표로 하는 무작위 BFS
      const targets = new Set<number>();
      for (let d = 0; d < 4; d++) {
        const nc = pc + FARMER_DIRS[d][0];
        const nr = pr + FARMER_DIRS[d][1];
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const ni = nr * cols + nc;
        if (passable(ni)) targets.add(ni);
      }
      const prev = new Map<number, number>();
      const seen = new Set<number>([source]);
      const q: number[] = [source];
      let found = -1;
      while (q.length > 0) {
        const cur = q.shift() as number;
        // 밭 옆 칸은 여기서 경로가 끝난다 — 포트가 최대 3개(티자)를 넘지 않을 때만 목표로 삼는다(4방향 십자 방지)
        if (targets.has(cur)) {
          const r0 = Math.floor(cur / cols);
          const c0 = cur % cols;
          const dPlot = FARMER_DIRS.findIndex(([dx, dy]) => dx === pc - c0 && dy === pr - r0);
          // 들어온 방향(prev)과 밭 방향을 합쳐도 포트가 3개(티자) 이하여야 목표로 삼는다
          const pv = prev.get(cur);
          const bk = pv === undefined ? -1 : FARMER_DIRS.findIndex(([dx, dy]) => dx === (pv % cols) - c0 && dy === Math.floor(pv / cols) - r0);
          const need = [...ports[cur], dPlot, ...(bk >= 0 ? [bk] : [])];
          if (dPlot >= 0 && new Set(need).size <= 3) {
            found = cur;
            break;
          }
        }
        const r = Math.floor(cur / cols);
        const c = cur % cols;
        const order = dirOrder.slice();
        for (let k = order.length - 1; k > 0; k--) {
          const j = Math.floor(rng() * (k + 1));
          [order[k], order[j]] = [order[j], order[k]];
        }
        for (const d of order) {
          const nc = c + FARMER_DIRS[d][0];
          const nr = r + FARMER_DIRS[d][1];
          if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
          const ni = nr * cols + nc;
          if (!passable(ni) || seen.has(ni)) continue;
          // ni 로 들어가고(되돌아 나가는 방향) 지나가는 방향까지 합쳐 3개(티자)를 넘으면 4방향 십자가 된다
          const back = (d + 2) % 4;
          if (new Set([...ports[ni], back, d]).size > 3) continue;
          seen.add(ni);
          prev.set(ni, cur);
          q.push(ni);
        }
      }
      if (found < 0) {
        fail = true;
        break;
      }
      // 경로를 되짚어 방향 포트를 쌓는다
      let cur = found;
      // 마지막 칸 → 밭 방향
      {
        const r = Math.floor(cur / cols);
        const c = cur % cols;
        const dr = pr - r;
        const dc = pc - c;
        const d = FARMER_DIRS.findIndex(([dx, dy]) => dx === dc && dy === dr);
        if (d < 0) {
          fail = true;
          break;
        }
        ports[cur].push(d);
      }
      while (cur !== source) {
        const p = prev.get(cur);
        if (p === undefined) {
          fail = true;
          break;
        }
        const r1 = Math.floor(cur / cols);
        const c1 = cur % cols;
        const r2 = Math.floor(p / cols);
        const c2 = p % cols;
        const dToPrev = FARMER_DIRS.findIndex(([dx, dy]) => dx === c2 - c1 && dy === r2 - r1);
        const dToCur = (dToPrev + 2) % 4;
        if (dToPrev < 0) {
          fail = true;
          break;
        }
        ports[cur].push(dToPrev);
        if (p !== source) ports[p].push(dToCur);
        cur = p;
      }
      if (fail) break;
    }
    if (fail) continue;

    const tiles: FarmerTileState[] = Array.from({ length: cols * rows }, () => ({ kind: 'empty' as const }));
    tiles[source] = { kind: 'source' };
    for (const r of rocks) tiles[r] = { kind: 'rock' };
    for (const p of plots) tiles[p] = { kind: 'plot', crop: null };
    const solutionRots: Record<number, number> = {};
    const pathCells: number[] = [];
    let ok = true;
    for (let i = 0; i < tiles.length; i++) {
      const ps = Array.from(new Set(ports[i]));
      if (ps.length === 0) continue;
      if (ps.length < 2 || ps.length > 3) {
        ok = false;
        break;
      }
      const k = pipeKindForPorts(ps);
      if (!k) {
        ok = false;
        break;
      }
      tiles[i] = { kind: 'pipe', pipe: k.kind, rot: k.rot as 0 | 1 | 2 | 3 };
      solutionRots[i] = k.rot;
      pathCells.push(i);
    }
    if (!ok || pathCells.length < plots.length) continue;

    // 회전을 섞는다 — 처음부터 풀려 있으면 다시 섞는다
    const pestKinds: FarmerPestId[] = ['caterpillar', 'snail', 'weed'];
    for (let shuffleTry = 0; shuffleTry < 30; shuffleTry++) {
      const rng2 = farmerRng(baseSeed + attempt * 7919 + 501 + shuffleTry * 17);
      for (const i of pathCells) {
        const sol = solutionRots[i];
        const delta = 1 + Math.floor(rng2() * 3); // 반드시 정답과 다르게 섞는다
        tiles[i].rot = ((sol + delta) % 4) as 0 | 1 | 2 | 3;
      }
      // 해충 — 경로 위 관 타일 중 하나 이상(수원 바로 옆은 피한다)
      const candidates = pathCells.filter((i) => Math.abs(Math.floor(i / cols) - Math.floor(source / cols)) + Math.abs((i % cols) - (source % cols)) > 1);
      const pool = candidates.length >= pests ? candidates.slice() : pathCells.slice();
      for (let k = pool.length - 1; k > 0; k--) {
        const j = Math.floor(rng2() * (k + 1));
        [pool[k], pool[j]] = [pool[j], pool[k]];
      }
      for (const t of tiles) {
        delete t.pest;
        delete t.pestKind;
      }
      pool.slice(0, Math.min(pests, pool.length)).forEach((i, idx) => {
        tiles[i].pest = true;
        tiles[i].pestKind = pestKinds[idx % pestKinds.length];
      });
      if (!isFarmerPuzzleSolved(tiles, cols, rows)) {
        return { gridId: def.id, cols, rows, tiles, solutionRots, seed: baseSeed + attempt * 7919, pests: Math.min(pests, pool.length) };
      }
    }
  }
  // 마지막 안전망 — 아주 단순한 판(수원 옆 밭)
  const tiles: FarmerTileState[] = Array.from({ length: cols * rows }, () => ({ kind: 'empty' as const }));
  tiles[source] = { kind: 'source' };
  for (const p of plots) tiles[p] = { kind: 'plot', crop: null };
  return { gridId: def.id, cols, rows, tiles, solutionRots: {}, seed: baseSeed, pests: 0 };
}

/** 밭 판의 해충이 모두 정리됐는지 세는 도우미 — 처음 해충 수(total)와 남은 수 */
export function farmerPestCounts(tiles: FarmerTileState[]): { remaining: number } {
  return { remaining: tiles.filter((t) => t.pest).length };
}


export interface FarmerBasketDef {
  id: FarmerBasketId;
  name: string;
  hint: string;
  asset: string;
}

export const FARMER_BASKETS: FarmerBasketDef[] = [
  { id: 'wicker', name: '고리 바구니', hint: '둥글둥글 따뜻한 고리버들 바구니', asset: 'farmer/basket-wicker.png' },
  { id: 'crate', name: '나무 상자', hint: '튼튼한 나무 상자에 차곡차곡', asset: 'farmer/basket-crate.png' },
  { id: 'cloth', name: '천 바구니', hint: '크림 천을 덮어 포근한 바구니', asset: 'farmer/basket-cloth.png' },
];
export const BASKET_BY_ID: Record<string, FarmerBasketDef> = Object.fromEntries(FARMER_BASKETS.map((b) => [b.id, b]));

export interface FarmerRibbonDef {
  id: FarmerRibbonId;
  name: string;
  hex: string;
  hint: string;
}

export const FARMER_RIBBONS: FarmerRibbonDef[] = [
  { id: 'pink', name: '분홍 리본', hex: '#F28FA8', hint: '사랑스러운 분홍 리본' },
  { id: 'butter', name: '버터 리본', hex: '#F0D58C', hint: '따뜻한 버터 노랑 리본' },
  { id: 'sage', name: '세이지 리본', hex: '#A8BCA1', hint: '싱그러운 세이지 초록 리본' },
  { id: 'sky', name: '하늘 리본', hex: '#9CCBE8', hint: '맑은 하늘빛 리본' },
];
export const RIBBON_BY_ID: Record<string, FarmerRibbonDef> = Object.fromEntries(FARMER_RIBBONS.map((r) => [r.id, r]));

export interface FarmerTagDef {
  id: FarmerTagId;
  name: string;
  hint: string;
  hex: string;
}

export const FARMER_TAGS: FarmerTagDef[] = [
  { id: 'heart', name: '하트 라벨', hint: '몽글몽글 하트 라벨', hex: '#E8757F' },
  { id: 'star', name: '별 라벨', hint: '반짝반짝 별 라벨', hex: '#E8B84C' },
  { id: 'leaf', name: '잎 라벨', hint: '싱그러운 나뭇잎 라벨', hex: '#7FAE6E' },
  { id: 'sun', name: '해 라벨', hint: '따뜻한 해님 라벨', hex: '#F0A23F' },
];
export const TAG_BY_ID: Record<string, FarmerTagDef> = Object.fromEntries(FARMER_TAGS.map((t) => [t.id, t]));

export const FARMER_LIMITS = {
  harvested: 24,
} as const;

export const FARMER_GROWTH_LABELS = ['씨앗', '새싹', '꽃', '열매'] as const;

export function plantsForLayout(layout: FarmerLayoutId): FarmerPlant[] {
  const count = LAYOUT_BY_ID[layout]?.count ?? 4;
  return Array.from({ length: count }, () => ({ crop: null, growth: 0 as const }));
}

export function emptyFarmerPayload(layout: FarmerLayoutId = 'beds4'): FarmerWorkPayload {
  return { kind: 'farmer', layout, plants: plantsForLayout(layout), harvested: [], basket: 'wicker', ribbon: 'pink', tag: 'heart' };
}

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** 4차 개편(v2) 페이로드인지 — 밭 판(tiles)·교배(cross)가 담긴 새 페이로드 */
export function isFarmerV2(p: Partial<FarmerWorkPayload> | null | undefined): boolean {
  return !!p && p.rev === 2 && Array.isArray(p.tiles) && !!p.cross && typeof p.gridId === 'string' && p.gridId in GRID_BY_ID;
}

function sanitizeFarmerV2(raw: Partial<FarmerWorkPayload>): FarmerWorkPayload {
  const gridId: FarmerGridId = raw.gridId && raw.gridId in GRID_BY_ID ? (raw.gridId as FarmerGridId) : DEFAULT_FARMER_GRID;
  const def = GRID_BY_ID[gridId];
  const cols = def.cols;
  const rows = def.rows;
  const n = cols * rows;
  const rawTiles = Array.isArray(raw.tiles) ? raw.tiles : [];
  const tiles: FarmerTileState[] = [];
  for (let i = 0; i < n; i++) {
    const t = (rawTiles[i] ?? {}) as Partial<FarmerTileState>;
    const kind: FarmerTileState['kind'] = ['source', 'plot', 'pipe', 'rock', 'empty'].includes(String(t.kind))
      ? (t.kind as FarmerTileState['kind'])
      : 'empty';
    const out: FarmerTileState = { kind };
    if (kind === 'pipe') {
      out.pipe = t.pipe === 'straight' || t.pipe === 'elbow' || t.pipe === 'tee' ? t.pipe : 'straight';
      out.rot = (((Math.floor(Number(t.rot) || 0) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
      if (t.pest) {
        out.pest = true;
        const pk = t.pestKind;
        out.pestKind = pk === 'caterpillar' || pk === 'snail' || pk === 'weed' || pk === 'pebble' ? pk : 'caterpillar';
      }
    } else if (kind === 'plot') {
      const c = t.crop;
      out.crop = c === null || c === undefined ? null : typeof c === 'string' && c in CROP_BY_ID ? (c as FarmerCropId) : null;
    }
    tiles.push(out);
  }
  // 교배 — 부모는 기본 씨앗 6종, 결과는 표에서 다시 계산해 저장본과 일치시킨다
  const rc = (raw.cross ?? {}) as Partial<FarmerCross>;
  const a: FarmerBaseCropId = rc.a && (FARMER_BASE_CROP_IDS as string[]).includes(rc.a) ? rc.a : 'strawberry';
  let b: FarmerBaseCropId = rc.b && (FARMER_BASE_CROP_IDS as string[]).includes(rc.b) ? rc.b : 'tomato';
  if (a === b) b = (FARMER_BASE_CROP_IDS.find((id) => id !== a) ?? 'carrot') as FarmerBaseCropId;
  const cross = crossSeeds(a, b);
  const rawHarvested = Array.isArray(raw.harvested) ? raw.harvested : [];
  const harvested: FarmerCropId[] = [];
  for (const h of rawHarvested) {
    if (harvested.length >= FARMER_LIMITS.harvested) break;
    if (typeof h === 'string' && h in CROP_BY_ID) harvested.push(h as FarmerCropId);
  }
  const basket: FarmerBasketId = raw.basket && raw.basket in BASKET_BY_ID ? (raw.basket as FarmerBasketId) : 'wicker';
  const ribbon: FarmerRibbonId = raw.ribbon && raw.ribbon in RIBBON_BY_ID ? (raw.ribbon as FarmerRibbonId) : 'pink';
  const tag: FarmerTagId = raw.tag && raw.tag in TAG_BY_ID ? (raw.tag as FarmerTagId) : 'heart';
  // 옛 필드(plants·layout) 호환 — 밭 타일에 심긴 작물을 그대로 옮김
  const plotCrops = tiles.filter((t) => t.kind === 'plot').map((t) => t.crop ?? null);
  const layout: FarmerLayoutId = plotCrops.length > 4 ? 'beds6' : 'beds4';
  const count = LAYOUT_BY_ID[layout].count;
  const plants: FarmerPlant[] = [];
  for (let i = 0; i < count; i++) {
    const crop = i < plotCrops.length ? plotCrops[i] : null;
    if (crop) {
      plants.push({ crop, growth: 3, ...(harvested.includes(crop) ? { harvested: true } : {}) });
    } else {
      plants.push({ crop: null, growth: 0 });
    }
  }
  const out: FarmerWorkPayload = {
    kind: 'farmer',
    layout,
    plants,
    harvested,
    basket,
    ribbon,
    tag,
    tagColor: TAG_BY_ID[tag].hex,
    rev: 2,
    gridId,
    cols,
    rows,
    tiles,
    cross,
    pestsCleared: Math.max(0, Math.min(12, Math.floor(num(raw.pestsCleared, 0)))),
  };
  if (typeof raw.surpriseId === 'string' && raw.surpriseId) out.surpriseId = raw.surpriseId.slice(0, 40);
  if (typeof raw.surpriseTitle === 'string' && raw.surpriseTitle) out.surpriseTitle = raw.surpriseTitle.slice(0, 40);
  if (typeof raw.surpriseLine === 'string' && raw.surpriseLine) out.surpriseLine = raw.surpriseLine.slice(0, 120);
  return out;
}

export function sanitizeFarmerPayload(p: Partial<FarmerWorkPayload> | null | undefined): FarmerWorkPayload {
  if (p && p.rev === 2) return sanitizeFarmerV2(p);
  const layout: FarmerLayoutId = p && typeof p.layout === 'string' && p.layout in LAYOUT_BY_ID ? (p.layout as FarmerLayoutId) : 'beds4';
  const count = LAYOUT_BY_ID[layout].count;
  const rawPlants = Array.isArray(p?.plants) ? p!.plants : [];
  const plants: FarmerPlant[] = [];
  for (let i = 0; i < count; i++) {
    const raw = rawPlants[i] as Partial<FarmerPlant> | undefined;
    const crop = raw && typeof raw.crop === 'string' && raw.crop in CROP_BY_ID ? (raw.crop as FarmerCropId) : null;
    const g = crop ? Math.max(0, Math.min(3, Math.floor(num(raw?.growth, 0)))) : 0;
    const picked = !!(crop && g >= 3 && raw?.harvested);
    plants.push({ crop, growth: g as FarmerPlant['growth'], ...(picked ? { harvested: true } : {}) });
  }
  const rawHarvested = Array.isArray(p?.harvested) ? p!.harvested : [];
  const harvested: FarmerCropId[] = [];
  for (const h of rawHarvested) {
    if (harvested.length >= FARMER_LIMITS.harvested) break;
    if (typeof h === 'string' && h in CROP_BY_ID) harvested.push(h as FarmerCropId);
  }
  const basket: FarmerBasketId = p && typeof p.basket === 'string' && p.basket in BASKET_BY_ID ? (p.basket as FarmerBasketId) : 'wicker';
  const ribbon: FarmerRibbonId = p && typeof p.ribbon === 'string' && p.ribbon in RIBBON_BY_ID ? (p.ribbon as FarmerRibbonId) : 'pink';
  const tag: FarmerTagId = p && typeof p.tag === 'string' && p.tag in TAG_BY_ID ? (p.tag as FarmerTagId) : 'heart';
  const tagColor = p && typeof p.tagColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.tagColor) ? p.tagColor : TAG_BY_ID[tag].hex;
  return { kind: 'farmer', layout, plants, harvested, basket, ribbon, tag, tagColor };
}

/** 지금 작물이 기다리는 돌봄 — 다 자랐으면 null */
export function nextCareOf(plant: FarmerPlant): FarmerCareId | null {
  if (!plant.crop || plant.growth >= 3) return null;
  return CROP_BY_ID[plant.crop]?.care[Math.min(2, plant.growth)] ?? null;
}

/** 작물마다 심을 수 있는 칸 수 — 텃밭 구획 수 */
export function plantedCount(payload: FarmerWorkPayload): number {
  return payload.plants.filter((pl) => pl.crop !== null).length;
}

export function readyCount(payload: FarmerWorkPayload): number {
  return payload.plants.filter((pl) => pl.crop !== null && pl.growth >= 3 && !pl.harvested).length;
}

/** 3단계에서 아직 바구니에 담지 않은, 다 자란(수확 가능) 작물 칸 번호 */
export function harvestableIndices(payload: FarmerWorkPayload): number[] {
  const out: number[] = [];
  payload.plants.forEach((pl, i) => {
    if (pl.crop !== null && pl.growth >= 3 && !pl.harvested) out.push(i);
  });
  return out;
}

/** 다음에 심으면 좋은 빈 칸 번호 — 빈 칸이 없으면 -1 */
export function firstEmptyPlot(payload: FarmerWorkPayload): number {
  return payload.plants.findIndex((pl) => pl.crop === null);
}

/** 이 작물이 텃밭에 심어져 있는지 */
export function hasCrop(payload: FarmerWorkPayload, crop: FarmerCropId): boolean {
  return payload.plants.some((pl) => pl.crop === crop);
}

/** 바구니에 가장 많이 담긴(없으면 텃밭에 가장 많이 심은) 작물 */
export function dominantFarmerCrop(payload: FarmerWorkPayload): FarmerCropId | null {
  const countHarvested = new Map<FarmerCropId, number>();
  for (const h of payload.harvested) countHarvested.set(h, (countHarvested.get(h) ?? 0) + 1);
  let best: FarmerCropId | null = null;
  let bestN = 0;
  for (const c of FARMER_ALL_CROPS) {
    const n = countHarvested.get(c.id as FarmerCropId) ?? 0;
    if (n > bestN) {
      best = c.id as FarmerCropId;
      bestN = n;
    }
  }
  if (best) return best;
  const counts = new Map<FarmerCropId, number>();
  for (const pl of payload.plants) {
    if (pl.crop) counts.set(pl.crop, (counts.get(pl.crop) ?? 0) + 1);
  }
  for (const c of FARMER_ALL_CROPS) {
    const n = counts.get(c.id as FarmerCropId) ?? 0;
    if (n > bestN) {
      best = c.id as FarmerCropId;
      bestN = n;
    }
  }
  return best;
}

/** 바구니에 담긴 작물 색 (담은 순서대로, 중복 제거) */
export function harvestedColors(payload: FarmerWorkPayload): string[] {
  const out: string[] = [];
  for (const h of payload.harvested) {
    const hex = CROP_BY_ID[h]?.hex;
    if (hex && !out.includes(hex)) out.push(hex);
  }
  return out;
}

/** 수확한 작물 종류 수 */
export function harvestedKindCount(payload: FarmerWorkPayload): number {
  return new Set(payload.harvested).size;
}

// ──────────────────────────────────────────────────────────
// 주문 조건 판정
// ──────────────────────────────────────────────────────────

export function isFarmerConditionKeyValid(key: string): boolean {
  if (['crop', 'harvest', 'layout', 'basket', 'ribbon', 'tag', 'count', 'seed', 'cross', 'grid', 'pests', 'kinds'].includes(key)) return true;
  if (key.startsWith('crop:')) return key.slice('crop:'.length) in CROP_BY_ID;
  if (key.startsWith('harvest:')) return key.slice('harvest:'.length) in CROP_BY_ID;
  if (key.startsWith('seed:')) return (FARMER_BASE_CROP_IDS as string[]).includes(key.slice('seed:'.length));
  if (key.startsWith('cross:')) return key.slice('cross:'.length) in CROP_BY_ID;
  if (key.startsWith('basket:')) return key.slice('basket:'.length) in BASKET_BY_ID;
  if (key.startsWith('ribbon:')) return key.slice('ribbon:'.length) in RIBBON_BY_ID;
  if (key.startsWith('tag:')) return key.slice('tag:'.length) in TAG_BY_ID;
  return false;
}

export function validateFarmerConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 3) return false;
  for (const c of conditions) {
    if (!isFarmerConditionKeyValid(c.key)) return false;
    const v = String(c.value);
    if (c.key === 'crop' && !(v in CROP_BY_ID)) return false;
    if (c.key === 'harvest' && !(v in CROP_BY_ID)) return false;
    if (c.key === 'seed' && !(FARMER_BASE_CROP_IDS as string[]).includes(v)) return false;
    if (c.key === 'cross' && !(v in CROP_BY_ID)) return false;
    if (c.key === 'grid' && !(v in GRID_BY_ID)) return false;
    if (c.key === 'layout' && !(v in LAYOUT_BY_ID)) return false;
    if (c.key === 'basket' && !(v in BASKET_BY_ID)) return false;
    if (c.key === 'ribbon' && !(v in RIBBON_BY_ID)) return false;
    if (c.key === 'tag' && !(v in TAG_BY_ID)) return false;
    if (c.key === 'pests') {
      const n = Number(c.value);
      if (!Number.isFinite(n) || n < 1 || n > 6) return false;
    }
    if (c.key === 'kinds') {
      const n = Number(c.value);
      if (!Number.isFinite(n) || n < 1 || n > 4) return false;
    }
    if (c.key === 'count') {
      const n = Number(c.value);
      if (!Number.isFinite(n) || n < 1 || n > FARMER_LIMITS.harvested) return false;
    }
  }
  return true;
}

/** 4차 개편(v2) 조건 판정 — 교배·밭 판·해충·품종까지 본다 */
export function evaluateFarmerConditionV2(condition: MissionCondition, payload: FarmerWorkPayload): boolean {
  const key = condition.key;
  const val = String(condition.value);
  const crop = payload.cross?.result ?? null;
  const planted = (payload.tiles ?? []).filter((t) => t.kind === 'plot' && t.crop).map((t) => t.crop as FarmerCropId);
  if (key === 'seed') return payload.cross?.a === val || payload.cross?.b === val;
  if (key === 'cross') return crop === val;
  if (key.startsWith('seed:')) return payload.cross?.a === key.slice(5) || payload.cross?.b === key.slice(5);
  if (key.startsWith('cross:')) return crop === key.slice(6);
  if (key === 'grid') return payload.gridId === val;
  if (key === 'pests') return (payload.pestsCleared ?? 0) >= Number(condition.value);
  if (key === 'kinds') return new Set(payload.harvested).size >= Number(condition.value);
  if (key === 'crop') return planted.includes(val as FarmerCropId) || payload.harvested.includes(val as FarmerCropId);
  if (key.startsWith('crop:')) return planted.includes(key.slice(5) as FarmerCropId) || payload.harvested.includes(key.slice(5) as FarmerCropId);
  if (key === 'harvest') return payload.harvested.includes(val as FarmerCropId);
  if (key.startsWith('harvest:')) return payload.harvested.includes(key.slice(8) as FarmerCropId);
  if (key === 'layout') return payload.layout === val;
  if (key === 'basket') return payload.basket === val;
  if (key.startsWith('basket:')) return payload.basket === key.slice(7);
  if (key === 'ribbon') return payload.ribbon === val;
  if (key.startsWith('ribbon:')) return payload.ribbon === key.slice(7);
  if (key === 'tag') return payload.tag === val;
  if (key.startsWith('tag:')) return payload.tag === key.slice(4);
  if (key === 'count') return payload.harvested.length >= Number(condition.value);
  return false;
}

export function evaluateFarmerCondition(condition: MissionCondition, payload: FarmerWorkPayload): boolean {
  if (isFarmerV2(payload)) return evaluateFarmerConditionV2(condition, payload);
  const key = condition.key;
  if (key === 'crop') return hasCrop(payload, condition.value as FarmerCropId);
  if (key === 'harvest') return payload.harvested.includes(condition.value as FarmerCropId);
  if (key === 'layout') return payload.layout === condition.value;
  if (key === 'basket') return payload.basket === condition.value;
  if (key === 'ribbon') return payload.ribbon === condition.value;
  if (key === 'tag') return payload.tag === condition.value;
  if (key === 'count') return payload.harvested.length >= Number(condition.value);
  if (key.startsWith('crop:')) return hasCrop(payload, key.slice('crop:'.length) as FarmerCropId);
  if (key.startsWith('harvest:')) return payload.harvested.includes(key.slice('harvest:'.length) as FarmerCropId);
  if (key.startsWith('basket:')) return payload.basket === key.slice('basket:'.length);
  if (key.startsWith('ribbon:')) return payload.ribbon === key.slice('ribbon:'.length);
  if (key.startsWith('tag:')) return payload.tag === key.slice('tag:'.length);
  return false;
}

export function evaluateFarmerOrder(conditions: MissionCondition[], payload: FarmerWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateFarmerCondition(c, payload),
  }));
}

export function suggestFarmerTitle(payload: FarmerWorkPayload): string {
  if (isFarmerV2(payload)) {
    const res = payload.cross?.result ?? null;
    const base = res ? CROP_BY_ID[res]?.name ?? '작물' : '신나는';
    const kinds = new Set(payload.harvested).size;
    if (payload.harvested.length === 0) return `${base} 씨앗 교배 밭`.slice(0, 24);
    const head = kinds >= 2 ? '알록달록' : base;
    const title = `${head} 수확 바구니`;
    return title.length > 16 ? title.slice(0, 16) : title;
  }
  const dom = dominantFarmerCrop(payload);
  const crop = dom ? CROP_BY_ID[dom] : null;
  if (payload.harvested.length === 0) return crop ? `${crop.name} 텃밭` : '신나는 텃밭';
  const kinds = harvestedKindCount(payload);
  let title = kinds >= 2 ? `${crop?.name ?? '싱싱'} 가득 수확 바구니` : `${crop?.noun ?? '수확 바구니'}`;
  if (title.length > 16) title = title.slice(0, 16);
  return title;
}

/** 3단계 개화·수확 서프라이즈 — 교배 결과·희귀 여부에 따라 달라진다 */
export function farmerSurpriseOf(cross: FarmerCross | undefined, hatched: boolean): { id: string; title: string; line: string } {
  if (!cross || !hatched) {
    return { id: 'same-seed', title: '두 씨앗이 서로 닮았어요', line: '다른 씨앗을 만나게 하면 새로운 품종이 태어날지도 몰라요!' };
  }
  const def = CROP_BY_ID[cross.result];
  const hyb = HYBRID_BY_ID[cross.result];
  if (hyb?.rare) {
    return { id: `discover-rare-${hyb.id}`, title: `전설의 품종 발견! ${def?.name ?? ''}`, line: hyb.desc };
  }
  return { id: `discover-${cross.result}`, title: `새 품종 발견! ${def?.name ?? ''}`, line: hyb?.desc ?? '씨앗 두 개가 만나 신기한 작물이 태어났어요!' };
}

/** 텃밭 구획을 바꿔도 심어 둔 작물은 앞 칸부터 그대로 남긴다 (늘리면 빈 칸 추가, 줄이면 뒤 칸은 정리) */
export function resizeFarmerPlants(plants: FarmerPlant[], layout: FarmerLayoutId): FarmerPlant[] {
  const count = LAYOUT_BY_ID[layout]?.count ?? 4;
  const out: FarmerPlant[] = [];
  for (let i = 0; i < count; i++) {
    const p = plants[i];
    out.push(p ? { ...p } : { crop: null, growth: 0 });
  }
  return out;
}

/**
 * '빠른 완성' — 주문 조건을 한 번에 채운다 (화면의 빠른 완성 버튼·테스트 공용).
 *  조건에 맞는 씨앗을 심고 · 다 자란 열매로 바꿔 수확하고 · 구획·바구니·리본·라벨을 고른다.
 *  조건과 상관없이 바구니에는 최소 1개 수확이 담기도록 맞춘다.
 */
function completeFarmerLegacy(payload: FarmerWorkPayload, conditions: MissionCondition[]): FarmerWorkPayload {
  let layout = payload.layout;
  let plants = payload.plants.map((p) => ({ ...p }));
  let harvested = [...payload.harvested];
  let basket = payload.basket;
  let ribbon = payload.ribbon;
  let tag = payload.tag;
  const ensureCapacity = () => {
    if (plants.length < (LAYOUT_BY_ID[layout]?.count ?? 4)) plants = resizeFarmerPlants(plants, layout);
    if (firstEmptyPlot({ kind: 'farmer', layout, plants, harvested, basket, ribbon, tag }) < 0) {
      // 빈 칸이 없으면 뒤쪽 칸을 새 작물 자리로 비운다
      const last = plants.length - 1;
      plants[last] = { crop: null, growth: 0 };
    }
  };
  const plantCrop = (crop: FarmerCropId) => {
    if (hasCrop({ kind: 'farmer', layout, plants, harvested, basket, ribbon, tag }, crop)) return;
    ensureCapacity();
    const idx = plants.findIndex((p) => p.crop === null);
    if (idx >= 0) plants[idx] = { crop, growth: 0 };
  };
  const growAndHarvest = (crop: FarmerCropId) => {
    let idx = plants.findIndex((p) => p.crop === crop);
    if (idx < 0) {
      ensureCapacity();
      idx = plants.findIndex((p) => p.crop === null);
      if (idx < 0) idx = plants.length - 1;
      plants[idx] = { crop, growth: 0 };
    }
    plants[idx] = { crop, growth: 3, harvested: true };
    if (!harvested.includes(crop)) harvested.push(crop);
  };
  for (const c of conditions) {
    if (evaluateFarmerCondition(c, { kind: 'farmer', layout, plants, harvested, basket, ribbon, tag })) continue;
    const key = c.key;
    const val = String(c.value);
    if (key === 'layout' && val in LAYOUT_BY_ID) {
      layout = val as FarmerLayoutId;
      plants = resizeFarmerPlants(plants, layout);
    } else if (key === 'basket' && val in BASKET_BY_ID) {
      basket = val as FarmerBasketId;
    } else if (key.startsWith('basket:') && key.slice(7) in BASKET_BY_ID) {
      basket = key.slice(7) as FarmerBasketId;
    } else if (key === 'ribbon' && val in RIBBON_BY_ID) {
      ribbon = val as FarmerRibbonId;
    } else if (key.startsWith('ribbon:') && key.slice(7) in RIBBON_BY_ID) {
      ribbon = key.slice(7) as FarmerRibbonId;
    } else if (key === 'tag' && val in TAG_BY_ID) {
      tag = val as FarmerTagId;
    } else if (key.startsWith('tag:') && key.slice(4) in TAG_BY_ID) {
      tag = key.slice(4) as FarmerTagId;
    } else if (key === 'crop' || key.startsWith('crop:')) {
      const id = (key === 'crop' ? val : key.slice(5)) as FarmerCropId;
      if (id in CROP_BY_ID) plantCrop(id);
    } else if (key === 'harvest' || key.startsWith('harvest:')) {
      const id = (key === 'harvest' ? val : key.slice(8)) as FarmerCropId;
      if (id in CROP_BY_ID) growAndHarvest(id);
    } else if (key === 'count') {
      const want = Math.max(1, Math.min(FARMER_LIMITS.harvested, Math.floor(Number(c.value) || 1)));
      // 이미 다 자란 칸을 먼저 바구니에 담고, 모자라면 씨앗을 심어 바로 수확한다
      for (let i = 0; i < plants.length && harvested.length < want; i++) {
        const p = plants[i];
        if (p.crop && p.growth >= 3 && !p.harvested) {
          p.harvested = true;
          harvested.push(p.crop);
        }
      }
      for (let i = 0; i < plants.length && harvested.length < want; i++) {
        const p = plants[i];
        if (p.crop && p.growth < 3) {
          plants[i] = { crop: p.crop, growth: 3, harvested: true };
          harvested.push(p.crop);
        }
      }
      let guard = 0;
      while (harvested.length < want && guard < 24) {
        guard += 1;
        let idx = plants.findIndex((p) => p.crop === null);
        if (idx < 0) {
          // 텃밭이 가득 차면 6칸으로 늘려 자리를 만든다
          if (layout === 'beds4') {
            layout = 'beds6';
            plants = resizeFarmerPlants(plants, layout);
            idx = plants.findIndex((p) => p.crop === null);
          }
          if (idx < 0) {
            idx = plants.length - 1;
            plants[idx] = { crop: 'strawberry', growth: 3, harvested: true };
            harvested.push('strawberry');
            continue;
          }
        }
        plants[idx] = { crop: 'strawberry', growth: 3, harvested: true };
        harvested.push('strawberry');
      }
    }
  }
  // 조건과 상관없이 바구니에는 최소 1개 수확이 담겨 있어야 완성이 된다
  if (harvested.length === 0) {
    const ready = plants.findIndex((p) => p.crop !== null && p.growth >= 3 && !p.harvested);
    if (ready >= 0) {
      const p = plants[ready];
      p.harvested = true;
      harvested.push(p.crop as FarmerCropId);
    } else {
      const idx = plants.findIndex((p) => p.crop !== null);
      if (idx >= 0) {
        const p = plants[idx];
        plants[idx] = { crop: p.crop, growth: 3, harvested: true };
        harvested.push(p.crop as FarmerCropId);
      }
    }
  }
  const out: FarmerWorkPayload = { kind: 'farmer', layout, plants, harvested, basket, ribbon, tag, tagColor: TAG_BY_ID[tag].hex };
  return sanitizeFarmerPayload(out);
}

export interface FarmerOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

function farmerNeedsV2(conditions: MissionCondition[]): boolean {
  return conditions.some(
    (c) => ['seed', 'cross', 'grid', 'pests', 'kinds'].includes(c.key) || c.key.startsWith('seed:') || c.key.startsWith('cross:'),
  );
}

/**
 * 빠른 완성(v2) — 주문 조건을 한 번에 채운 밭 판 페이로드를 만든다.
 *  조건에 맞는 교배 조합 → 밭 판 정답 회전 적용·해충 정리 → 밭에 심고 수확 → 바구니·리본·라벨.
 */
export function completeFarmerV2(conditions: MissionCondition[], gridOverride?: FarmerGridId): FarmerWorkPayload {
  const gridCond = conditions.find((c) => c.key === 'grid');
  const gridId: FarmerGridId =
    gridCond && GRID_BY_ID[String(gridCond.value)] ? (gridCond.value as FarmerGridId) : gridOverride && GRID_BY_ID[gridOverride] ? gridOverride : DEFAULT_FARMER_GRID;
  const def = GRID_BY_ID[gridId];
  const crossCond = conditions.find((c) => c.key === 'cross');
  const seedCond = conditions.find((c) => c.key === 'seed');
  // 교배 조건이 없어도 수확/심기 조건이 어떤 작물을 바라면 그 작물이 나오는 부모를 고른다
  let harvestTarget: string | null = null;
  for (const c of conditions) {
    if (c.key === 'harvest' || c.key === 'crop') harvestTarget = String(c.value);
    else if (c.key.startsWith('harvest:') || c.key.startsWith('crop:')) harvestTarget = c.key.slice(c.key.indexOf(':') + 1);
    if (harvestTarget) break;
  }
  const wantResult = crossCond ? String(crossCond.value) : harvestTarget;
  const wantSeed = seedCond ? String(seedCond.value) : null;
  const wantHybrid = wantResult && wantResult in HYBRID_BY_ID ? (wantResult as FarmerHybridCropId) : null;

  // 부모 조합 고르기
  let pair: [FarmerBaseCropId, FarmerBaseCropId] | null = null;
  const allPairs: Array<[FarmerBaseCropId, FarmerBaseCropId]> = [];
  for (let i = 0; i < FARMER_BASE_CROP_IDS.length; i++) {
    for (let j = i + 1; j < FARMER_BASE_CROP_IDS.length; j++) allPairs.push([FARMER_BASE_CROP_IDS[i], FARMER_BASE_CROP_IDS[j]]);
  }
  const matches = allPairs.filter(([a, b]) => {
    const c = crossSeeds(a, b);
    if (wantHybrid && !(c.hybrid && c.result === wantHybrid)) return false;
    if (wantResult && !wantHybrid && c.result !== wantResult) return false;
    if (wantSeed && a !== wantSeed && b !== wantSeed) return false;
    return true;
  });
  if (matches.length > 0) pair = matches[0];
  else if (wantHybrid) pair = recipesForHybrid(wantHybrid)[0] ?? allPairs[0];
  else if (wantResult && (FARMER_BASE_CROP_IDS as string[]).includes(wantResult)) {
    const base = FARMER_BASE_CROP_IDS.find((id) => id !== wantResult) ?? 'carrot';
    pair = [wantResult as FarmerBaseCropId, base];
  } else if (wantSeed) {
    const base = FARMER_BASE_CROP_IDS.find((id) => id !== wantSeed) ?? 'carrot';
    pair = (FARMER_BASE_CROP_IDS as string[]).includes(wantSeed) ? [wantSeed as FarmerBaseCropId, base] : allPairs[0];
  } else pair = ['strawberry', 'tomato'];
  const cross = crossSeeds(pair[0], pair[1]);

  // 밭 판 — 정답 회전과 해충 정리를 적용
  const puzzle = buildFarmerPuzzle(gridId, 424242);
  const tiles = applyFarmerSolution(puzzle.tiles, puzzle.solutionRots);
  const plots = tiles.map((t, i) => (t.kind === 'plot' ? i : -1)).filter((i) => i >= 0);
  const kindsCond = conditions.find((c) => c.key === 'kinds');
  const wantKinds = kindsCond ? Math.max(1, Number(kindsCond.value) || 1) : 1;
  const plantCrops: FarmerCropId[] = [];
  const extras = FARMER_ALL_CROPS.map((c) => c.id as FarmerCropId).filter((id) => id !== cross.result);
  for (let k = 0; k < plots.length; k++) {
    const crop = k === 0 ? cross.result : k < wantKinds ? extras[k - 1] ?? cross.result : cross.result;
    tiles[plots[k]] = { kind: 'plot', crop };
    plantCrops.push(crop);
  }
  const harvested: FarmerCropId[] = [];
  for (const c of plantCrops) harvested.push(c);

  const pickVal = (key: string) => conditions.find((c) => c.key === key)?.value;
  const basketRaw = String(pickVal('basket') ?? 'wicker');
  const ribbonRaw = String(pickVal('ribbon') ?? 'pink');
  const tagRaw = String(pickVal('tag') ?? 'heart');
  const basket: FarmerBasketId = basketRaw in BASKET_BY_ID ? (basketRaw as FarmerBasketId) : 'wicker';
  const ribbon: FarmerRibbonId = ribbonRaw in RIBBON_BY_ID ? (ribbonRaw as FarmerRibbonId) : 'pink';
  const tag: FarmerTagId = tagRaw in TAG_BY_ID ? (tagRaw as FarmerTagId) : 'heart';
  const surprise = farmerSurpriseOf(cross, cross.hybrid);
  return sanitizeFarmerPayload({
    kind: 'farmer',
    layout: 'beds4',
    plants: [],
    harvested,
    basket,
    ribbon,
    tag,
    rev: 2,
    gridId: def.id,
    cols: def.cols,
    rows: def.rows,
    tiles,
    cross,
    pestsCleared: puzzle.pests,
    surpriseId: surprise.id,
    surpriseTitle: surprise.title,
    surpriseLine: surprise.line,
  });
}

/**
 * '빠른 완성' — 주문 조건을 한 번에 채운다 (화면의 빠른 완성 버튼·테스트 공용).
 *  - 개편(v2) 조건(교배·밭 판·해충·품종)이면 completeFarmerV2 로,
 *  - 옛(v1) 조건이면 예전 방식 그대로 만든다.
 */
export function completeFarmerConditions(payload: FarmerWorkPayload, conditions: MissionCondition[]): FarmerWorkPayload {
  if (isFarmerV2(payload) || farmerNeedsV2(conditions)) {
    const out = completeFarmerV2(conditions, isFarmerV2(payload) ? payload.gridId : undefined);
    return out;
  }
  return completeFarmerLegacy(payload, conditions);
}

export const FIRST_FARMER_ORDER: FarmerOrderTemplate = {
  templateId: 'farmer-first',
  title: '무지개당근 수확 바구니',
  icon: '🥕',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'cross', label: '무지개당근 교배하기', icon: '🥕', value: 'rainbowcarrot', hint: '1단계에서 씨앗 두 가지를 골라 무지개당근을 만들어요' },
    { key: 'harvest', label: '무지개당근 수확하기', icon: '🧺', value: 'rainbowcarrot', hint: '물길을 이어 작물을 키워 3단계에서 수확해요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const FARMER_ORDER_POOL: FarmerOrderTemplate[] = [
  {
    templateId: 'farmer-hearttomato',
    title: '하트토마토 바구니',
    icon: '❤️',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'cross', label: '하트토마토 교배하기', icon: '❤️', value: 'hearttomato', hint: '1단계에서 빨간 둥근 씨앗 두 가지를 만나게 해요' },
      { key: 'harvest', label: '하트토마토 수확하기', icon: '🧺', value: 'hearttomato', hint: '물길을 이어 키우고 3단계에서 수확해요' },
      { key: 'ribbon', label: '분홍 리본 달기', icon: '🎀', value: 'pink', hint: '3단계에서 분홍 리본을 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'farmer-candycorn-crate',
    title: '캔디옥수수 나무 상자',
    icon: '🌽',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'cross', label: '캔디옥수수 교배하기', icon: '🌽', value: 'candycorn', hint: '1단계에서 노란 옥수수를 다른 씨앗과 만나게 해요' },
      { key: 'harvest', label: '캔디옥수수 수확하기', icon: '🧺', value: 'candycorn', hint: '물길을 이어 키우고 3단계에서 수확해요' },
      { key: 'basket', label: '나무 상자 고르기', icon: '📦', value: 'crate', hint: '3단계에서 나무 상자를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'farmer-moonberry',
    title: '달빛딸기 보물 바구니',
    icon: '🌟',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'cross', label: '숨은 품종 달빛딸기 만들기', icon: '🌟', value: 'moonberry', hint: '1단계에서 빨간 딸기와 해님 닮은 꽃을 만나게 해 봐요' },
      { key: 'harvest', label: '달빛딸기 수확하기', icon: '🧺', value: 'moonberry', hint: '물길을 이어 키우고 3단계에서 수확해요' },
    ],
    reward: { coins: 38, xp: 22 },
  },
  {
    templateId: 'farmer-seed-carrot',
    title: '당근 씨앗 무지개 밭',
    icon: '🥕',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'seed', label: '당근 씨앗 넣기', icon: '🌱', value: 'carrot', hint: '1단계 교배에서 부모 씨앗 하나로 당근을 골라요' },
      { key: 'cross', label: '무지개당근 만들기', icon: '🥕', value: 'rainbowcarrot', hint: '당근과 다른 씨앗을 만나게 해요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'farmer-grid-g44-kinds',
    title: '넓은 밭 알록달록 바구니',
    icon: '🧺',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'grid', label: '4×4 밭 고르기', icon: '🗺️', value: 'g44', hint: '1단계에서 4×4 밭을 골라요' },
      { key: 'kinds', label: '수확 3가지 모으기', icon: '🌈', value: 3, hint: '3단계 바구니에 서로 다른 작물을 3가지 담아요' },
    ],
    reward: { coins: 36, xp: 20 },
  },
  {
    templateId: 'farmer-pests-rainbow',
    title: '해충을 잡아라! 당근 밭',
    icon: '🐛',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'grid', label: '4×4 밭 고르기', icon: '🗺️', value: 'g44', hint: '1단계에서 4×4 밭을 골라요 (해충 2마리)' },
      { key: 'pests', label: '해충 2마리 정리하기', icon: '🐛', value: 2, hint: '2단계에서 물길을 막은 해충·잡초를 눌러 정리해요' },
      { key: 'harvest', label: '무지개당근 수확하기', icon: '🧺', value: 'rainbowcarrot', hint: '무지개당근을 교배해 키워 수확해요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'farmer-cloth-candy',
    title: '천 바구니 캔디옥수수',
    icon: '🧺',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'harvest', label: '캔디옥수수 수확하기', icon: '🌽', value: 'candycorn', hint: '캔디옥수수를 교배해 키워 수확해요' },
      { key: 'basket', label: '천 바구니 고르기', icon: '🧺', value: 'cloth', hint: '3단계에서 천 바구니를 골라요' },
      { key: 'tag', label: '별 라벨 달기', icon: '🏷️', value: 'star', hint: '3단계에서 별 라벨을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'farmer-g53-wave',
    title: '기다란 밭 하트토마토',
    icon: '🍅',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'grid', label: '5×3 밭 고르기', icon: '🗺️', value: 'g53', hint: '1단계에서 5×3 밭을 골라요' },
      { key: 'cross', label: '하트토마토 교배하기', icon: '❤️', value: 'hearttomato', hint: '빨간 둥근 씨앗 두 가지를 만나게 해요' },
      { key: 'harvest', label: '하트토마토 수확하기', icon: '🧺', value: 'hearttomato', hint: '물길을 이어 키우고 3단계에서 수확해요' },
    ],
    reward: { coins: 36, xp: 20 },
  },
];
