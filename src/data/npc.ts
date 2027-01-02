import type { GameData, JobId, Resident, WorkKind } from '../domain/types';
import { JOB_BY_ID } from './jobs';
import { ITEM_CATALOG } from './catalog';
import { playerJobIdOf, isFirstOrderDone } from '../domain/firstJob';
import { josa } from '../domain/josa';
import { HOME_ANCHOR } from './home';

/** 가구 상점에서 아직 안 산 가구 중 가장 싼 값 — 토토의 '코인이 모였어!' 말풍선 하한 기준 */
export function cheapestShopItemCost(data: GameData): number {
  const owned = new Set((data.itemUnlocks ?? []).map((u) => u.itemId));
  let min = Infinity;
  for (const item of ITEM_CATALOG) {
    if (item.unlockRule !== 'shop' || owned.has(item.id)) continue;
    min = Math.min(min, item.cost ?? 0);
  }
  return Number.isFinite(min) ? min : Infinity;
}

/**
 * 마을 디오라마 월드 (3040×1600 넓은 초원 배경 — `img/village-bg.jpg`, 위 300px 여유 포함 3040×1900)
 *  - 10개 구역(부지)을 넉넉한 간격으로 미리 배치한 마스터 배치도
 *  - 라운드13 2단계(안 B): 10개 부지 맞춤 최종 배경(redesign_c2)으로 전면 리디자인 —
 *    울타리 없는 열린 초원 · 10개의 둥근 잔디 마당 · 중앙 광장에서 갈라지는 돌길·디딤돌 · 나무다리.
 *    좌표는 새 배경(3040×1900) 픽셀에서 직접 실측했다.
 */
export const VILLAGE_W = 3040;
export const VILLAGE_H = 1600;
/** 마을 지도 배경(img/village-bg.jpg)이 월드 y=0 위로 펌쳐 놓은 윗 여유(월드 px).
 *  위쪽 가게 지붕(-282)이 지도 밖 크림 여백으로 삐져나가지 않게 배경 상단을 이만큼 연장한다.
 *  scripts/round13_village_bg.py · process_assets.py VILLAGE_BG_TOP 과 같은 값.
 */
export const VILLAGE_BG_TOP = 300;
/** 라운드11(지도 3040 확장) 때 기존 마을 아트를 오른쪽으로 옮긴 거리 — 라운드13 2단계에서 배경을
 *  새로 그리며 좌표계를 다시 실측했으므로 이제는 옛 세이브 좌표 호환 기록용 상수만 남긴다. */
export const VILLAGE_SHIFT_X = 320;

/** 중앙 광장(돌길이 모이는 큰 원형 돌 광장) — 시각적 타원 (새 배경 실측: 돌 원판 중심 1077,822) */
export const PLAZA = { cx: 1077, cy: 822, rx: 378, ry: 212 };
/** 광장 안쪽 산책 타원 (미나) — 분수대(중앙 메달리온 1040,787) 서쪽 빈 돌판을 돈다.
 *  말풍선(가로 약 270·세로 약 90, 발밑에서 148~240 위)이 주변 가게 지붕·간판을 가리지 않는 폭으로 좁혔다 */
export const PLAZA_WALK = { cx: 930, cy: 812, rx: 44, ry: 19, speed: 0.28, startAngle: Math.PI * 1.05 };

export interface PlotDef {
  id: string;
  x: number;
  y: number;
  heading: 'down' | 'up' | 'left' | 'right';
}

/**
 * 10개 구역 마스터 배치도 (y는 스프라이트 발밑 기준점)
 * 2026-12-31 라운드13 2단계(안 B) — 새 배경의 둥근 잔디 마당 10곳에 맞춘 최종 배치.
 * 2026-12-31 v1.0 마감 보정 — 건물이 각 둥근 잔디 마당의 "시각적 정중앙"에 앉도록 배경 픽셀에서
 *  실측한 마당 타원의 중심 (cx, cy) + 아래쪽 40px(발밑 여유)으로 10곳을 다시 맞췄다.
 *  · 실측 마당 중심(반지름): p1 (395,40, rx205,ry88) · p2 (1055,262, 192,92) · p3 (1545,175, 178,92) ·
 *    p4 (2570,362, 230,125) · p5 (1185,1365, 228,148) · p6 (579,590, 176,96) · p7 (1753,809, 212,126) ·
 *    p8 (2670,1105, 232,145) · p9 (345,1099, 238,144) · p10 (2790,90, 186,80)
 *  · p4는 마당 중심보다 36px 왼쪽, p10은 36px 오른쪽(반짝 부티크 이름표 ↔ 별빛 천문대 건물 모서리가
 *    겹치지 않게 좌우로 서로 비켜 앉힌 것 — 지도에 그려진 두 마당의 간격이 건물+이름표보다 좁다).
 * 건물의 실제 월드 표시 크기는 가게 277×310(그림 좌우 ±131, 지붕 꼭대기 y−252, 바닥 y+12),
 * 빈 부지 표지판 187×173(그림 ±75·y−137~y−14, 배지 163×40이 y−162에 떠서 y−182~y−142)이다.
 * - 왼쪽(서쪽) 7곳: p1 북서 마당 · p2 위쪽 가운데 왼쪽 마당 · p3 위쪽 가운데 마당 · p6 안쪽 고리길 마당 ·
 *   p9 남서 마당 · p5 남쪽 가운데 마당 · p7 다리 남쪽 강 서쪽 마당
 * - 오른쪽(동쪽, 다리 건너) 3곳: p10 북동 마당 · p4 동쪽 위 마당 · p8 동쪽 아래 마당
 * - 모든 부지는 |dx| ≥ 292 또는 |dy| ≥ 360 간격을 지키고, 문 앞(doorFrontOf = y+42)은 돌길·디딤돌 위에 떨어진다
 *   (배경 스크립트 scripts/round13_village_bg.py 가 문 앞~돌길 사이 디딤돌을 잇는다).
 */
export const PLOT_LAYOUT: Record<string, PlotDef> = {
  p1: { id: 'p1', x: 395, y: 80, heading: 'down' }, // 달콤 베이커리 — 북서 마당 (돌길 가지 끝)
  p2: { id: 'p2', x: 1055, y: 302, heading: 'down' }, // 꽃송이 꽃집 — 위쪽 가운데 왼쪽 마당 (디딤돌 1칸)
  p3: { id: 'p3', x: 1545, y: 215, heading: 'down' }, // 몽글 동물병원 — 위쪽 가운데 마당 (북쪽 돌길 가지)
  p4: { id: 'p4', x: 2534, y: 402, heading: 'down' }, // 반짝 부티크 — 다리 건너 동쪽 위 마당 (디딤돌, 이름표 자리만큼 왼쪽)
  p5: { id: 'p5', x: 1185, y: 1405, heading: 'down' }, // 햇살 농장 — 남쪽 가운데 마당 (서쪽 디딤돌까지 4칸)
  p6: { id: 'p6', x: 579, y: 630, heading: 'down' }, // 알록 화실 — 고리길 안쪽 마당 (고리길까지 3칸)
  p7: { id: 'p7', x: 1753, y: 849, heading: 'down' }, // 별빛 음악실 — 다리 남쪽 강 서쪽 마당 (돌길까지 2칸)
  p8: { id: 'p8', x: 2670, y: 1145, heading: 'down' }, // 구름 호텔 — 동쪽 아래 마당 (서쪽을 돌아 디딤돌 길까지 7칸)
  p9: { id: 'p9', x: 345, y: 1139, heading: 'down' }, // 무지개 학교 — 남서 마당 (남쪽 돌길까지 3칸)
  p10: { id: 'p10', x: 2826, y: 130, heading: 'down' }, // 별빛 천문대 — 북동 마당 (이름표 자리만큼 오른쪽)
};

/** 빵집 앞마당 — p1(북서 마당) 발밑 바로 앞 돌길 위 */
export const BAKERY_DOOR = { x: PLOT_LAYOUT.p1.x, y: PLOT_LAYOUT.p1.y + 42 };
/** 주인공이 처음 서 있는 자리 — 광장 남서쪽 돌판, 분수대(1064,795) 왼쪽 아래 (걸을 수 있는 돌길 위) */
export const PLAYER_HOME = { x: 1005, y: 905 };

/** 포커스 뷰가 담아야 할 여백 — 가게 그림 실측(월드): 좌우 ±131, 지붕 꼭대기 y−252, 바닥 y+12(스프라이트 277×310).
 *  위 450은 모바일 첫 화면에서 미나 말풍선·지붕·간판이 상단 칩 아래에 들어오도록 남긴 위쪽 여유,
 *  옆 180·아래 100은 넓어진 기본 4개 가게를 데스크톱·태블릿에서는 줌인으로 담고 모바일에서는 가로 덮개 배율에 맡긴다 */
export const FOCUS_PAD = { side: 180, top: 450, bottom: 100, minW: 1400, minH: 1050 } as const;

export interface FocusRect {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/**
 * 현재 가게들이 놓인 부지들(동적 plotAssignments)을 모두 담는 포커스 영역.
 * 건물이 빈 부지로 옮겨지면 기본 줌인 화면도그 자리를 따라 함께 움직인다.
 */
export function focusRectForPlots(plotIds: Array<string | null | undefined>): FocusRect {
  const defs = plotIds.map((id) => (id ? PLOT_LAYOUT[id] : undefined)).filter((d): d is PlotDef => !!d);
  if (defs.length === 0) return { ...FOCUS };
  // 기본 보기에는 열린 가게들 뿐 아니라 · 광장·주민(내 주민이 서 있는 앞마당)·주인공의 집(v2.4 D1 A안)까지 함께 담는다
  const anchors = [...defs, { x: PLAZA.cx, y: PLAZA.cy + 40 }, { x: PLAYER_HOME.x, y: PLAYER_HOME.y }, { x: HOME_ANCHOR.x, y: HOME_ANCHOR.y }];
  const minX = Math.min(...anchors.map((d) => d.x));
  const maxX = Math.max(...anchors.map((d) => d.x));
  const minY = Math.min(...defs.map((d) => d.y));
  const maxY = Math.max(...anchors.map((d) => d.y));
  const left = Math.max(0, minX - FOCUS_PAD.side);
  const right = Math.min(VILLAGE_W, maxX + FOCUS_PAD.side);
  const top = Math.max(-VILLAGE_BG_TOP, minY - FOCUS_PAD.top);
  const bottom = Math.min(VILLAGE_H, maxY + FOCUS_PAD.bottom);
  let w = right - left;
  let h = bottom - top;
  let cx = (left + right) / 2;
  let cy = (top + bottom) / 2;
  if (w < FOCUS_PAD.minW) {
    w = Math.min(VILLAGE_W, FOCUS_PAD.minW);
    cx = Math.max(w / 2, Math.min(VILLAGE_W - w / 2, cx));
  }
  if (h < FOCUS_PAD.minH) {
    h = Math.min(VILLAGE_H + VILLAGE_BG_TOP, FOCUS_PAD.minH);
    cy = Math.max(-VILLAGE_BG_TOP + h / 2, Math.min(VILLAGE_H - h / 2, cy));
  }
  return { cx, cy, w, h };
}

/** 첫 화면(줌인 포커스 뷰) 기본 영역 — 기본 4개 가게(p1~p4) 배치 기준. 실제 뷰는 현재 부지 배정으로 매 프레임 다시 계산한다 */
export const FOCUS: FocusRect = focusRectForPlots(['p1', 'p2', 'p3', 'p4']);

/** 토토가 걷는 돌길·나무 다리 코스 — 북쪽 돌길을 내려와(위 가장자리) 다리 앞 가지에서 동쪽으로 꺾어
 *  나무 다리를 건너고, 다리 건너 디딤돌 길 끝(p4 반짝 부티크 앞)에서 돌아온다 */
export const TOTO_PATH: Array<[number, number]> = [
  [1956, -250],
  [1883, -220],
  [1852, -180],
  [1902, -140],
  [1964, -100],
  [1998, -60],
  [1990, -20],
  [1940, 20],
  [1894, 60],
  [1862, 100],
  [1847, 140],
  [1846, 200],
  [1850, 260],
  [1839, 300],
  [1790, 360],
  [1730, 425],
  [1700, 455],
  [1800, 490],
  [1880, 520],
  [1950, 560],
  [1990, 590],
  [2050, 597],
  [2200, 597],
  [2290, 600],
  [2350, 590],
  [2410, 565],
  [2465, 535],
  [2500, 522],
];

export function makeGuideResidents(villageId: string): Resident[] {
  return [
    {
      id: `${villageId}-npc-mina`,
      villageId,
      name: '미나',
      jobId: null,
      appearance: {
        skin: '#FBE3CE',
        hairStyle: 'ponytail',
        hairColor: '#8A5E45',
        outfitStyle: 'dress',
        outfitColor: '#A8BCA1',
        faceShape: 'soft',
        eyeStyle: 'happy',
        noseStyle: 'dot',
        mouthStyle: 'smile',
        earStyle: 'round',
        accessory: 'hairpin',
      },
      outfitRefs: [],
      personality: '다정다감한 안내 친구',
      preferences: { color: '세이지색', food: '딸기 우유', hobby: '꽃 구경' },
      fictionalBirthday: '봄 3일',
      petRef: null,
      isGuide: true,
      guideColor: '#A8BCA1',
    },
    {
      id: `${villageId}-npc-toto`,
      villageId,
      name: '토토',
      jobId: null,
      appearance: {
        skin: '#F1CCA9',
        hairStyle: 'short',
        hairColor: '#5A463C',
        outfitStyle: 'overalls',
        outfitColor: '#9DBBD1',
        faceShape: 'round',
        eyeStyle: 'sparkle',
        noseStyle: 'button',
        mouthStyle: 'grin',
        earStyle: 'round',
        accessory: 'beret',
      },
      outfitRefs: [],
      personality: '씩씩하고 장난기 많은 안내 친구',
      preferences: { color: '하늘색', food: '갓 구운 빵', hobby: '나무 다리 건너기' },
      fictionalBirthday: '가을 7일',
      petRef: null,
      isGuide: true,
      guideColor: '#7598B2',
    },
  ];
}

export function buildGuideLines(data: GameData): Record<'mina' | 'toto', string[]> {
  const firstJobId = playerJobIdOf(data);
  const jobDef = JOB_BY_ID[firstJobId];
  const firstDone = isFirstOrderDone(data, firstJobId);
  const homeBuilding = data.buildings.find((b) => b.jobId === firstJobId);
  const homeShopName = homeBuilding?.customName || homeBuilding?.facade.signText || jobDef?.buildingName || '우리 가게';
  const workCount = data.works.length;
  const shopUnlocked = data.itemUnlocks.filter((u) => u.source === 'purchase').length;
  const openMission = data.missions.find((m) => m.jobId === firstJobId && m.status === 'open');

  // 칭찬은 '가장 최근에 완성한 직업' 기준 — 첫 직업만 반복해서 칭찬하지 않는다
  const completedMissions = data.missions
    .filter((m) => m.status === 'completed')
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const lastCompleted = completedMissions[0] ?? null;
  const lastWork = [...data.works].sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
  const recentJobId: JobId = lastCompleted?.jobId ?? lastWork?.jobId ?? firstJobId;
  const recentJobDef = JOB_BY_ID[recentJobId] ?? jobDef;
  const recentBuilding = data.buildings.find((b) => b.jobId === recentJobId) ?? homeBuilding;
  const recentShopName = recentBuilding?.customName || recentBuilding?.facade.signText || recentJobDef?.buildingName || '우리 가게';
  const hasAnyWork = !!lastCompleted || workCount > 0;

  const mina: string[] = [];
  const toto: string[] = [];

  // v3 5단계 — 무직 '마을 주인공'으로 시작한 빈 광장: 첫 가게를 지어 달라는 안내
  if ((data.buildings?.length ?? 0) === 0) {
    // v2.2 — 마을의 한 줄 정체성과 공동 창작자 역할을 첫 인사에 담는다
    mina.push('조용한 마을에 온 걸 환영해! 나는 안내 친구 미나야.');
    mina.push('친구들의 재능과 네 상상이 모이면 세상에 하나뿐인 마을이 돼!');
    mina.push('빈터 표지판을 누르면 첫 가게를 지을 수 있어! 첫 가게는 무료야.');
    toto.push('빈터는 열 곳이나 있어! 어디에 지어도 돼!');
    toto.push('가게를 누르면 안으로 들어가서 주문을 받을 수 있어.');
    toto.push('너는 마을 주인공이야! 어떤 가게든 자유롭게 돌아다녀 봐!');
    return { mina, toto };
  }

  if (!firstDone && !hasAnyWork) {
    const placeName =
      firstJobId === 'vet' ? '동물병원' : firstJobId === 'fashion' ? '부티크' : firstJobId === 'florist' ? '꽃집' : firstJobId === 'artist' ? '화실' : firstJobId === 'farmer' ? '농장' : firstJobId === 'composer' ? '음악실' : firstJobId === 'stargazer' ? '천문대' : '빵집';
    mina.push(
      firstJobId === 'fashion'
        ? `${homeShopName}${josa(homeShopName, '을/를')} 눌러 봐! 부티크에 들어가 볼까?`
        : `${homeShopName}${josa(homeShopName, '을/를')} 눌러 봐! ${placeName}에 들어갈 수 있어!`,
    );
    if (openMission) {
      const need = openMission.concreteConditions.map((c) => c.label).join(', ');
      mina.push(`첫 주문은 ${openMission.orderTitle}! ${need}만 챙기면 돼.`);
    }
    toto.push('모양이랑 색은 네 마음대로 골라도 돼!');
    toto.push(`가구를 끌어서 ${homeShopName} 안을 예쁘게 꾸며 봐!`);
  } else {
    mina.push(`우와, ${recentShopName}에서 멋진 ${recentJobDef?.name ?? ''} 작품을 만들었구나! 작품 앨범에서 다시 볼 수 있어.`);
    mina.push('모양도 색도 마음대로! 또 다른 작품도 만들어 볼까?');
    toto.push(`가구를 끌어서 ${recentShopName} 안을 예쁘게 꾸며 봐!`);
    toto.push('다음 주문은 또 다른 친구가 기다리고 있어!');
  }
  // v1.1 — 가구 상점에서 가장 싼 가구를 열 만큼 코인이 있는지도 확인한다 (코인이 모자라는데 '코인이 모였어!'가 나오지 않게)
  if (workCount > 0 && shopUnlocked === 0 && data.village.coins >= cheapestShopItemCost(data)) {
    toto.push('코인이 모였어! 가구 상점을 눌러 새 가구를 열어 봐.');
  }
  if (workCount >= 2) mina.push('네가 만든 작품이 벌써 여러 개야! 앨범이 반짝반짝해.');
  toto.push('나무 다리 위로 시냇물이 졸졸 흘러!');
  toto.push('네가 만든 건 다 특별해! 천천히 꾸며도 괜찮아.');
  mina.push('천천히 둘러보고, 마음에 드는 대로 꾸며 봐!');

  return { mina, toto };
}

// ──────────────────────────────────────────────────────────
// v2.3 (Phase 2 · 축 3) — 10개 직업 ‘마을 흔적’ 자리
// ──────────────────────────────────────────────────────────

/** 흔적 한 자리 — x,y = 발밑(또는 하늘 띠 중심), rx·ry = 접지 밑판 반지름, h = 그림 높이 */
export interface TraceSpotDef {
  x: number;
  y: number;
  rx: number;
  ry: number;
  h: number;
}

/** 가게 부지(발밑) 기준 상대 자리 — 흔적이 가게를 따라간다(건물 옮기기 대응) */
export interface TraceShopOffset {
  dx: number;
  dy: number;
  rx: number;
  ry: number;
  h: number;
}

/**
 * 광장·화단·노점처럼 절대 좌표에 붙는 흔적 자리.
 * 라운드13 배경(3040×1900) 실측 좌표 기준 — `tests/v2-3.test.ts` 로 모든 부지에 가게가 서 있고
 * 성장 단계 4인 마을에서 건물·빈터·동선·광장 전시·성장 풍경·손님·크루 자리와 겹침 0을 검증한다.
 *  - bakerPicnic: 광장 남동쪽 피크닉 매트 (꽃 화단 2 · 거리 노점 곁)
 *  - floristBed1/2: 꽃 화단 두 곳 곁의 꽃다발 자리
 *  - farmerStall: 거리 노점(g-stall 1250,995) 위 카운터에 바구니를 올리는 자리 (노점 그림과 자연스럽게 겹침)
 *  - farmerGround: 성장 3단계 미만(노점이 아직 없을 때) 같은 자리에 놓는 나무 상자 자리
 *  - stargazerSky: 저녁 하늘 별자리 띠(지도 위 여유 공간, 어떤 가게 지붕보다 위)
 */
export const TRACE_PLAZA_SPOTS: {
  bakerPicnic: TraceSpotDef;
  floristBed1: TraceSpotDef;
  floristBed2: TraceSpotDef;
  farmerStall: TraceSpotDef;
  farmerGround: TraceSpotDef;
  stargazerSky: TraceSpotDef;
} = {
  bakerPicnic: { x: 1150, y: 1012, rx: 36, ry: 14, h: 58 },
  floristBed1: { x: 938, y: 708, rx: 22, ry: 8, h: 62 },
  floristBed2: { x: 1206, y: 966, rx: 22, ry: 8, h: 54 },
  farmerStall: { x: 1256, y: 966, rx: 20, ry: 8, h: 54 },
  farmerGround: { x: 1256, y: 995, rx: 20, ry: 8, h: 54 },
  stargazerSky: { x: 1520, y: -180, rx: 270, ry: 116, h: 232 },
};

/** 가게 건물에 붙는 흔적 자리(부지 발밑 기준 상대) — 교사 게시판·호텔 입간판은 data/storyBoard.ts 에 있다 */
export const TRACE_SHOP_OFFSETS: Partial<Record<WorkKind, TraceShopOffset>> = {
  vet: { dx: 172, dy: 44, rx: 28, ry: 10, h: 52 },
  artist: { dx: -176, dy: 36, rx: 30, ry: 10, h: 74 },
  composer: { dx: -170, dy: 28, rx: 24, ry: 9, h: 58 },
};

/** 부지 발밑 좌표 + 상대 자리 → 월드 흔적 자리 */
export function traceShopSpot(base: { x: number; y: number }, off: TraceShopOffset): TraceSpotDef {
  return { x: base.x + off.dx, y: base.y + off.dy, rx: off.rx, ry: off.ry, h: off.h };
}
