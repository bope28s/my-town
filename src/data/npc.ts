import type { GameData, Resident } from '../domain/types';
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
/** 광장 안쪽 산책 타원 (미나) — 빵집 입구 정면(700, 760)에서 살짝 오른쪽으로 비켜 돌게 한다 */
export const PLAZA_WALK = { cx: 790, cy: 776, rx: 120, ry: 46, speed: 0.28, startAngle: Math.PI * 1.05 };

export interface PlotDef {
  id: string;
  x: number;
  y: number;
  heading: 'down' | 'up' | 'left' | 'right';
}

/**
 * 10개 구역 마스터 배치도 (y는 스프라이트 발밑 기준점)
 * 2026-12-23 재배치: 배경(village-bg.jpg) 위 나무·시냇물·다리를 덮지 않고 실제 풀밭·광장 가장자리·길가 땅에
 * 앉도록 실측(스프라이트 합성 검수) 좌표로 다시 잡았다. 건물 스프라이트(약 277×280)와 빈 부지 표지판(약 187×172)이
 * 서로 겹치지 않게 간격을 두었고, 기본 4개 가게(p1~p4)는 광장·잔디밭 쪽에 모아 첫 화면이 마을 중심으로 줌인된다.
 */
export const PLOT_LAYOUT: Record<string, PlotDef> = {
  p1: { id: 'p1', x: 700, y: 690, heading: 'down' }, // 달콤 베이커리 — 광장 위쪽
  p2: { id: 'p2', x: 665, y: 300, heading: 'down' }, // 위쪽 울타리 잔디밭 (꽃송이 꽃집)
  p3: { id: 'p3', x: 450, y: 810, heading: 'right' }, // 광장 왼쪽 가장자리 (몽글 동물병원)
  p4: { id: 'p4', x: 990, y: 800, heading: 'left' }, // 광장 오른쪽 가장자리 (반짝 부티크)
  p5: { id: 'p5', x: 150, y: 640, heading: 'right' }, // 왼쪽 울타리 잔디밭 (2챕터 농부 자리)
  p6: { id: 'p6', x: 2030, y: 815, heading: 'left' }, // 오른쪽 울타리 잔디밭 (2챕터 예술가 자리)
  p7: { id: 'p7', x: 1710, y: 880, heading: 'left' }, // 나무다리 건너편 잔디밭 (3챕터 작곡가 자리)
  p8: { id: 'p8', x: 620, y: 1360, heading: 'up' }, // 아래쪽 큰 초원 왼편 (3챕터 소방관 자리)
  p9: { id: 'p9', x: 920, y: 1470, heading: 'up' }, // 아래쪽 큰 초원 오른편 (3챕터 교사 자리)
  p10: { id: 'p10', x: 1050, y: 1110, heading: 'up' }, // 광장 아래 길가 잔디밭 (4챕터 호텔리어 자리)
};

export const BAKERY_DOOR = { x: 700, y: 760 };
export const PLAYER_HOME = { x: 600, y: 900 };

/** 포커스 뷰가 담아야 할 여백 — 건물 지붕은 발밑에서 약 500 위까지(554×620 아틀라스, GROUND_Y 520 → 지붕 꼭대기 ≈ 505), 가로는 ±139, 아래는 발밑+120 */
export const FOCUS_PAD = { side: 330, top: 545, bottom: 120, minW: 1400, minH: 1050 } as const;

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
  const minX = Math.min(...defs.map((d) => d.x));
  const maxX = Math.max(...defs.map((d) => d.x));
  const minY = Math.min(...defs.map((d) => d.y));
  const maxY = Math.max(...defs.map((d) => d.y));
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

/** 토토가 걷는 돌길·나무 다리 코스 (광장 → 다리 → 오른쪽 초원) */
export const TOTO_PATH: Array<[number, number]> = [
  [430, 500],
  [500, 548],
  [580, 608],
  [660, 678],
  [722, 735],
  [792, 778],
  [870, 800],
  [948, 800],
  [1030, 784],
  [1110, 756],
  [1190, 745],
  [1270, 760],
  [1350, 772],
  [1430, 772],
  [1510, 760],
  [1590, 745],
  [1670, 750],
  [1750, 765],
  [1840, 766],
  [1930, 755],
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
  const homeShopName = homeBuilding?.customName || homeBuilding?.facade?.signText || jobDef?.buildingName || '우리 가게';
  const workCount = data.works.length;
  const shopUnlocked = data.itemUnlocks.filter((u) => u.source === 'purchase').length;
  const openMission = data.missions.find((m) => m.jobId === firstJobId && m.status === 'open');

  const mina: string[] = [];
  const toto: string[] = [];

  if (!firstDone) {
    mina.push(`${homeShopName}${josa(homeShopName, '을/를')} 눌러 봐! ${jobDef?.name ?? '가게'} 안으로 들어갈 수 있어.`);
    if (openMission) {
      const need = openMission.concreteConditions.map((c) => c.label).join(', ');
      mina.push(`첫 주문은 ${openMission.orderTitle}! ${need}만 챙기면 돼.`);
    }
    toto.push('모양이랑 색은 네 마음대로 골라도 돼!');
    toto.push(`가구를 끌어서 ${homeShopName} 안을 예쁘게 꾸며 봐!`);
  } else {
    mina.push(`우와, 멋진 ${jobDef?.name ?? ''} 작품을 만들었구나! 작품 앨범에서 다시 볼 수 있어.`);
    mina.push('모양도 색도 마음대로! 또 다른 작품도 만들어 볼까?');
    toto.push('상점에서 새 가구를 열어서 방을 꾸며 봐!');
    toto.push('다음 주문은 또 다른 친구가 기다리고 있어!');
  }
  if (workCount > 0 && shopUnlocked === 0) toto.push('코인이 모였어! 가구 상점을 눌러 새 가구를 열어 봐.');
  if (workCount >= 2) mina.push('네가 만든 작품이 벌써 여러 개야! 앨범이 반짝반짝해.');
  toto.push('나무 다리 위로 시냇물이 졸졸 흘러!');
  toto.push('네가 만든 건 다 특별해! 천천히 꾸며도 괜찮아.');
  mina.push('천천히 둘러보고, 마음에 드는 대로 꾸며 봐!');

  return { mina, toto };
}
