import type { GameData, JobId, Resident } from '../domain/types';
import { JOB_BY_ID } from './jobs';
import { playerJobIdOf, isFirstOrderDone } from '../domain/firstJob';
import { josa } from '../domain/josa';

/**
 * 마을 디오라마 월드 (2400×1600 넓은 초원 배경 — `img/village-bg.jpg`)
 *  - 10개 구역(부지)을 넉넉한 간격으로 미리 배치한 마스터 배치도
 *  - p1: 달콤 베이커리(광장 위쪽), 나머지 9곳: 빈 부지(표지판)
 */
export const VILLAGE_W = 2400;
export const VILLAGE_H = 1600;
/** 마을 지도 배경(img/village-bg.jpg)이 월드 y=0 위로 펌쳐 놓은 윗 여유(월드 px).
 *  위쪽 가게 지붕(-263)이 지도 밖 크림 여백으로 삐져나가지 않게 배경 상단을 이만큼 연장한다.
 *  scripts/process_assets.py VILLAGE_BG_TOP 과 같은 값.
 */
export const VILLAGE_BG_TOP = 300;

/** 중앙 광장(곡선 돌길이 모이는 큰 원형 광장) — 시각적 타원 */
export const PLAZA = { cx: 700, cy: 780, rx: 380, ry: 190 };
/** 광장 안쪽 산책 타원 (미나) — 빵집(p1, 광장 서쪽 초원)과 부티크(p4, 광장 동쪽 가장자리) 사이
 *  빈 광장 가운데를 돈다. 라운드10 보정: 분수대(g-fountain, 광장 원판 중앙 758,800)가 서면서
 *  그 밑판(반지름 62)과 겹치지 않도록 산책 타원을 광장 서쪽으로 옮기고 좌우로 좀혔다.
 *  말풍선(가로 약 270·세로 약 90, 발밑에서 148~240 위)이 왼쪽 빵집(x≤431)과
 *  오른쪽 부티크(x≥879)의 지붕·간판을 가리지 않는 폭으로 좁혔다 */
export const PLAZA_WALK = { cx: 629, cy: 792, rx: 50, ry: 24, speed: 0.28, startAngle: Math.PI * 1.05 };

export interface PlotDef {
  id: string;
  x: number;
  y: number;
  heading: 'down' | 'up' | 'left' | 'right';
}

/**
 * 10개 구역 마스터 배치도 (y는 스프라이트 발밑 기준점)
 * 2026-12-27 배치 v3: 건물의 실제 월드 표시 크기는 가게 277×310(그림 좌우 ±131, 지붕 꼭대기 y−252, 바닥 y+12),
 * 빈 부지 표지판 187×173(그림 ±75·y−137~y−14, 배지 163×40이 y−162에 떠서 y−182~y−142)이다.
 * 2400×1900 배경의 돌길·시냇물·나무·꽃밭을 픽셀 마스크로 실측해 발자국이 풀밭에만 닿도록 맵 전체의 열린 초원/정원
 * 구획(서쪽 초원 · 꽃 울타리 정원 · 북쪽 초원 3곳 · 다리 건너 동쪽 초원 · 남쪽 잔디 정원 · 동쪽 텃밭 너머 초원)에
 * |dx| ≥ 292 또는 |dy| ≥ 360 간격으로 넉넉히 배치했다. 기본 4개 가게(p1~p4)는 네 구역(서쪽 초원 · 꽃 정원 ·
 * 동쪽 목장 · 북동 초원)에 두어 첫 화면에서도 지붕·간판·말풍선이 겹치지 않는다.
 */
export const PLOT_LAYOUT: Record<string, PlotDef> = {
  // 라운드10 보정(배치 v3): village-bg.jpg(2400×1900)의 실제 돌길·시냇물·꽃밭 마스크를 실측해
  // 모든 부지의 발자국(가게 ±108 · 위 −108 · 아래 +12)이 풀밭 위에만 닿고, 부지끼리는 넉넉히 떨어뜨렸다.
  p1: { id: 'p1', x: 230, y: 650, heading: 'down' }, // 서쪽 작은 초원 (달콤 베이커리 — 광장 서쪽)
  p2: { id: 'p2', x: 800, y: 320, heading: 'down' }, // 위쪽 꽃 울타리 정원 안 (꽃송이 꽃집)
  p3: { id: 'p3', x: 1950, y: 780, heading: 'down' }, // 다리 건너 동쪽 울타리 초원 (몽글 동물병원)
  p4: { id: 'p4', x: 1830, y: 50, heading: 'down' }, // 북동 초원 · 위쪽 돌길 건너 (반짝 부티크)
  p5: { id: 'p5', x: 890, y: 1450, heading: 'up' }, // 남쪽 둥근 잔디 정원 한가운데 (2챕터 농부 자리)
  p6: { id: 'p6', x: 1110, y: 50, heading: 'down' }, // 북쪽 초원 · 꽃 정원 위 (2챕터 예술가 자리)
  p7: { id: 'p7', x: 490, y: 50, heading: 'down' }, // 북서 초원 · 꽃 정원 윗 울타리 앞 (3챕터 작곡가 자리)
  p8: { id: 'p8', x: 1410, y: 50, heading: 'down' }, // 북쪽 돌길 앞 초원 (3챕터 소방관 자리)
  p9: { id: 'p9', x: 2250, y: 1060, heading: 'down' }, // 동쪽 텃밭 너머 초원 (3챕터 교사 자리)
  p10: { id: 'p10', x: 1910, y: 1150, heading: 'up' }, // 동쪽 냇가 아래 초원 (4챕터 호텔리어 자리)
};

/** 빵집 앞마당 — p1(광장 서쪽 초원) 발밑 바로 앞 */
export const BAKERY_DOOR = { x: PLOT_LAYOUT.p1.x, y: PLOT_LAYOUT.p1.y + 70 };
/** 내 주민이 서 있는 광장 서쪽 — 미나의 산책 타원 바로 남쪽 (p1 서쪽 초원과 광장 사이) */
export const PLAYER_HOME = { x: 600, y: 900 };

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
  // 기본 보기에는 열린 가게들 뿐 아니라 · 광장·주민(내 주민이 서 있는 앞마당)까지 함께 담는다
  const anchors = [...defs, { x: PLAZA.cx, y: PLAZA.cy + 40 }, { x: PLAYER_HOME.x, y: PLAYER_HOME.y }];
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

/** 토토가 걷는 돌길·나무 다리 코스 (위쪽 돌길 → 광장 안 → 광장 남동쪽 → 나무 다리 → 다리 건너 디딤돌 앞).
 *  라운드10 보정: 광장 중앙 분수대(758,800)와 북쪽 가장자리 작은 무대(744,640)·배너를 피해
 *  무대 앞~분수대 북쪽 사잇길로 돌아 나간다. 부티크(p4) 앞마당 밑을 지나 다리 건너 p6 빈터 앞(1560,795)에서 돌아온다 */
export const TOTO_PATH: Array<[number, number]> = [
  [470, 520],
  [540, 580],
  [605, 680],
  [650, 710],
  [720, 730],
  [790, 735],
  [845, 765],
  [900, 830],
  [980, 860],
  [1060, 860],
  [1130, 850],
  [1165, 800],
  [1205, 764],
  [1270, 758],
  [1350, 768],
  [1430, 768],
  [1500, 772],
  [1560, 795],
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
    mina.push('빈 광장에 온 걸 환영해! 나는 안내 친구 미나야.');
    mina.push('빈터 표지판을 누르면 첫 가게를 지을 수 있어! 첫 가게는 무료야.');
    mina.push('가게를 지으면 그 가게를 도와줄 전담 크루 친구가 함께 와!');
    toto.push('빈터는 열 곳이나 있어! 어디에 지어도 돼!');
    toto.push('가게를 누르면 안으로 들어가서 주문을 받을 수 있어.');
    toto.push('너는 마을 주인공이야! 어떤 가게든 자유롭게 돌아다녀 봐!');
    return { mina, toto };
  }

  if (!firstDone && !hasAnyWork) {
    const placeName =
      firstJobId === 'vet' ? '동물병원' : firstJobId === 'fashion' ? '부티크' : firstJobId === 'florist' ? '꽃집' : firstJobId === 'artist' ? '화실' : firstJobId === 'farmer' ? '농장' : firstJobId === 'composer' ? '음악실' : '빵집';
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
  if (workCount > 0 && shopUnlocked === 0) toto.push('코인이 모였어! 가구 상점을 눌러 새 가구를 열어 봐.');
  if (workCount >= 2) mina.push('네가 만든 작품이 벌써 여러 개야! 앨범이 반짝반짝해.');
  toto.push('나무 다리 위로 시냇물이 졸졸 흘러!');
  toto.push('네가 만든 건 다 특별해! 천천히 꾸며도 괜찮아.');
  mina.push('천천히 둘러보고, 마음에 드는 대로 꾸며 봐!');

  return { mina, toto };
}
