import type {
  FloristBloomStage,
  FloristCare,
  FloristFlowerId,
  FloristLeafId,
  FloristLeafPlacement,
  FloristStem,
  FloristStyleId,
  FloristTintId,
  FloristVesselId,
  FloristWorkPayload,
  MissionCondition,
  MissionType,
  OrderCheck,
  WaterLevel,
} from '../domain/types';

/** 물주기 게이지: 0.55~0.85 가 '촉촉 싱그러움' 구간 (예전 꽃집 저장·옛 주문 호환) */
export const WATER_SWEET_MIN = 0.55;
export const WATER_SWEET_MAX = 0.85;
export const WATER_FILL_PER_SEC = 0.62;

export function waterLevelFromMeter(meter: number): WaterLevel {
  const m = Math.max(0, Math.min(1, Number(meter) || 0));
  if (m < WATER_SWEET_MIN) return 'thirsty';
  if (m <= WATER_SWEET_MAX) return 'perfect';
  return 'over';
}

export interface FloristWaterUi {
  /** 실제 성공 조건(초록 구간)을 채웠는지 — 다음 단계·꾸미기 가능 조건 */
  waterOk: boolean;
  pourLabel: string;
  retryLabel: string;
  retryStrong: boolean;
  nextDisabled: boolean;
  guide: string;
}

/** 물주기 버튼·설명·다음 단계 활성화가 모두 같은 성공 조건(초록 구간)을 쓰도록 한 곳에서 만든다 */
export function floristWaterUi(level: WaterLevel, watered: boolean, pouring: boolean): FloristWaterUi {
  const waterOk = level === 'perfect';
  const pourLabel = watered
    ? waterOk
      ? '물 줬어요!'
      : level === 'thirsty'
        ? '물이 부족해요'
        : '물이 너무 많아요'
    : pouring
      ? '물 주는 중...'
      : '꾹 눌러 물 주기';
  const retryLabel = waterOk ? '다시 물 주기' : level === 'thirsty' ? '다시 물 주기 (부족)' : '다시 물 주기 (과다)';
  const guide = waterOk
    ? '초록 구간에 딱 맞췄어요!'
    : watered
      ? level === 'thirsty'
        ? '물이 부족해요 — 다시 물 주기!'
        : '물이 너무 많아요 — 다시 물 주기!'
      : '꾹 누르고 있다가 초록 구간에서 손을 떼요!';
  return { waterOk, pourLabel, retryLabel, retryStrong: watered && !waterOk, nextDisabled: !waterOk, guide };
}

export const WATER_LEVELS: Record<WaterLevel, { name: string; message: string }> = {
  thirsty: { name: '물이 부족해요', message: '물을 조금 더 줘서 초록 구간에서 멈춰야 해요!' },
  perfect: { name: '촉촉 싱그러움', message: '꽃들이 기분 좋아 보여요! 다음 단계로 가요' },
  over: { name: '물이 너무 많아요', message: '물을 다시 줘서 초록 구간에서 멈춰야 해요!' },
};

export interface FloristStyleDef {
  id: FloristStyleId;
  name: string;
  hint: string;
}

/** 예전 꽃집 스타일 (옛 저장·옛 주문 호환용) */
export const FLORIST_STYLES: FloristStyleDef[] = [
  { id: 'bouquet', name: '꽃다발', hint: '포장지에 싸서 선물하기 좋아요' },
  { id: 'pot', name: '화분', hint: '화분에 심어 오래오래 곁에 둬요' },
];

export interface FloristFlowerDef {
  id: FloristFlowerId;
  name: string;
  color: string;
  hint: string;
}

export const FLORIST_FLOWERS: FloristFlowerDef[] = [
  { id: 'rose', name: '장미', color: '#EFA9BC', hint: '포근한 분홍 장미' },
  { id: 'tulip', name: '튤립', color: '#F3B26B', hint: '봄 햇살 같은 튤립' },
  { id: 'sunflower', name: '해바라기', color: '#F4CE5A', hint: '해님을 닮은 해바라기' },
  { id: 'daisy', name: '데이지', color: '#FFFDF8', hint: '하얀 꽃잎의 데이지' },
];

export interface FloristLeafDef {
  id: FloristLeafId;
  name: string;
  hint: string;
}

export const FLORIST_LEAVES: FloristLeafDef[] = [
  { id: 'green', name: '초록 잎', hint: '싱그러운 초록 잎' },
  { id: 'silver', name: '은빛 잎', hint: '부드러운 은빛 잎' },
  { id: 'heart', name: '하트 잎', hint: '사랑스런 하트 잎' },
];

export interface FloristOptionDef {
  id: string;
  name: string;
  hint: string;
}

export const FLORIST_WRAPS: FloristOptionDef[] = [
  { id: 'cream', name: '크림 포장지', hint: '포근한 크림색' },
  { id: 'pink', name: '분홍 포장지', hint: '사랑스러운 분홍색' },
  { id: 'mint', name: '민트 포장지', hint: '산뜻한 민트색' },
  { id: 'sky', name: '하늘 포장지', hint: '맑은 하늘색' },
];

export const FLORIST_RIBBONS: FloristOptionDef[] = [
  { id: 'pink', name: '분홍 리본', hint: '말랑한 분홍 리본' },
  { id: 'sage', name: '세이지 리본', hint: '차분한 세이지 리본' },
  { id: 'butter', name: '버터 리본', hint: '노란 버터 리본' },
  { id: 'lavender', name: '라벤더 리본', hint: '보랏빛 라벤더 리본' },
];

export const FLORIST_CARDS: FloristOptionDef[] = [
  { id: 'heart', name: '하트 카드', hint: '고마운 마음을 담아요' },
  { id: 'star', name: '별 카드', hint: '반짝이는 축하 카드' },
  { id: 'flower', name: '꽃 카드', hint: '꽃이 피어난 카드' },
];

export const FLORIST_POTS: FloristOptionDef[] = [
  { id: 'terracotta', name: '테라코타 화분', hint: '따뜻한 흙빛 화분' },
  { id: 'sage', name: '세이지 화분', hint: '산뜻한 민트빛 화분' },
];

export const STYLE_BY_ID: Record<string, FloristStyleDef> = Object.fromEntries(FLORIST_STYLES.map((s) => [s.id, s]));
export const FLOWER_BY_ID: Record<string, FloristFlowerDef> = Object.fromEntries(FLORIST_FLOWERS.map((f) => [f.id, f]));
export const LEAF_BY_ID: Record<string, FloristLeafDef> = Object.fromEntries(FLORIST_LEAVES.map((l) => [l.id, l]));
export const WRAP_BY_ID: Record<string, FloristOptionDef> = Object.fromEntries(FLORIST_WRAPS.map((w) => [w.id, w]));
export const RIBBON_BY_ID: Record<string, FloristOptionDef> = Object.fromEntries(FLORIST_RIBBONS.map((r) => [r.id, r]));
export const CARD_BY_ID: Record<string, FloristOptionDef> = Object.fromEntries(FLORIST_CARDS.map((c) => [c.id, c]));
export const POT_BY_ID: Record<string, FloristOptionDef> = Object.fromEntries(FLORIST_POTS.map((p) => [p.id, p]));

// ════════════════════════════════════════════════════════════════════
// 3차 개편(v2) — 「꽃내음 화원 · 봉오리 개화 꽃꽂이」
//  1단계: 그릇(꽃병·화분·꽃다발) 고르기 + 봉오리(종류·색·자리)와 잎 꽂기
//  2단계: 물·햇빛·영양 조절 + 시든 잎 정리 → 봉오리가 단계적으로 활짝
//  3단계: 리본·카드 마무리 + 개화 서프라이즈 공개
// ════════════════════════════════════════════════════════════════════

/** 꽃 색(파스텔 틴트) 8종 — 흰 클레이 봉오리·꽃·그릇을 이 색으로 물들인다 */
export interface FloristTintDef {
  id: FloristTintId;
  name: string;
  hex: string;
}

export const FLORIST_TINTS: FloristTintDef[] = [
  { id: 'pink', name: '분홍', hex: '#F2A0B8' },
  { id: 'peach', name: '복숭아', hex: '#FFB585' },
  { id: 'butter', name: '버터', hex: '#F6D96E' },
  { id: 'sky', name: '하늘', hex: '#95C6EF' },
  { id: 'mint', name: '민트', hex: '#9BD9B8' },
  { id: 'lavender', name: '라벤더', hex: '#BFA6EC' },
  { id: 'berry', name: '베리', hex: '#D3729E' },
  { id: 'cream', name: '크림', hex: '#FBF0DC' },
];

export const TINT_BY_ID: Record<string, FloristTintDef> = Object.fromEntries(FLORIST_TINTS.map((t) => [t.id, t]));

/** 그릇 4종 */
export interface FloristVesselDef {
  id: FloristVesselId;
  name: string;
  hint: string;
  /** 이 그릇에 고를 수 있는 색 목록 (id → 이름) */
  colors: Array<{ id: string; name: string }>;
}

export const FLORIST_VESSELS: FloristVesselDef[] = [
  {
    id: 'vase',
    name: '높은 꽃병',
    hint: '길쭉한 도자기 꽃병에 꽂아요',
    colors: [
      { id: 'cream', name: '크림' },
      { id: 'pink', name: '분홍' },
      { id: 'sky', name: '하늘' },
      { id: 'lavender', name: '라벤더' },
    ],
  },
  {
    id: 'bowl',
    name: '동그란 꽃병',
    hint: '볼록한 도자기 꽃병에 담아요',
    colors: [
      { id: 'cream', name: '크림' },
      { id: 'pink', name: '분홍' },
      { id: 'sky', name: '하늘' },
      { id: 'mint', name: '민트' },
    ],
  },
  {
    id: 'pot',
    name: '화분',
    hint: '흙빛 화분에 심어요',
    colors: [
      { id: 'terracotta', name: '테라코타' },
      { id: 'sage', name: '세이지' },
    ],
  },
  {
    id: 'bouquet',
    name: '꽃다발',
    hint: '포장지에 싸서 선물해요',
    colors: [
      { id: 'cream', name: '크림 포장지' },
      { id: 'pink', name: '분홍 포장지' },
      { id: 'mint', name: '민트 포장지' },
      { id: 'sky', name: '하늘 포장지' },
    ],
  },
];

export const VESSEL_BY_ID: Record<string, FloristVesselDef> = Object.fromEntries(FLORIST_VESSELS.map((v) => [v.id, v]));

/** 무대 배경 cover 좌표계(장면 프레임) 가로/세로 비 — 세로 % 단위를 가로 %로 바꿀 때 나눈다 */
export const FLORIST_FRAME_ASPECT = 16 / 9;

/** 꽂는 자리 5곳 — 좌우 대칭 부채꼴. x·y 는 무대 장면 프레임 기준(%)의 꽃 중심, scale 은 크기 배율 */
export interface FloristSlotDef {
  id: number;
  name: string;
  x: number;
  y: number;
  scale: number;
  rot: number;
}

/**
 * 꽃 자리 기본 레이아웃(높은 꽃병 기준 값) — 좌우 오프셋은 프레임 '높이 %' 단위(H 단위)다.
 * 그릇마다 입구(림) 높이가 달라서 꽃·잎·줄기 좌표는 floristVesselLayout(vessel) 으로 계산한다.
 */
export const FLORIST_SLOT_DX_H = [-12.0, -6.2, 0, 6.2, 12.0];
/** 꽃 중심을 그릇 림 위로 띄우는 높이(H 단위) — 활짝 핀 꽃 아래로 줄기가 보이도록 */
export const FLORIST_SLOT_LIFT_H = [8.6, 10.3, 12.5, 10.3, 8.6];
export const FLORIST_LEAF_DX_H = 17.0;
export const FLORIST_LEAF_LIFT_H = 4.0;
/** 활짝 핀 가운데 꽃(scale 1)의 프레임 높이 % — 캔버스 렌더러가 같은 배치 비율을 쓴다 */
export const FLORIST_BLOOM_HEIGHT_H = 17.5;

const hToW = (h: number) => h / FLORIST_FRAME_ASPECT;

export const FLORIST_FLOWER_SLOTS: FloristSlotDef[] = [
  { id: 0, name: '왼쪽 아래', x: 50 + hToW(FLORIST_SLOT_DX_H[0]), y: 51.5 - FLORIST_SLOT_LIFT_H[0], scale: 0.8, rot: -18 },
  { id: 1, name: '왼쪽 위', x: 50 + hToW(FLORIST_SLOT_DX_H[1]), y: 51.5 - FLORIST_SLOT_LIFT_H[1], scale: 0.9, rot: -9 },
  { id: 2, name: '가운데 위', x: 50, y: 51.5 - FLORIST_SLOT_LIFT_H[2], scale: 1, rot: 0 },
  { id: 3, name: '오른쪽 위', x: 50 + hToW(FLORIST_SLOT_DX_H[3]), y: 51.5 - FLORIST_SLOT_LIFT_H[3], scale: 0.9, rot: 9 },
  { id: 4, name: '오른쪽 아래', x: 50 + hToW(FLORIST_SLOT_DX_H[4]), y: 51.5 - FLORIST_SLOT_LIFT_H[4], scale: 0.8, rot: 18 },
];

export const FLORIST_SLOT_BY_ID: Record<number, FloristSlotDef> = Object.fromEntries(FLORIST_FLOWER_SLOTS.map((s) => [s.id, s]));

/** 잎 가지 자리 2곳 — 꽃 뒤쪽 좌우 */
export const FLORIST_LEAF_SLOTS: Array<{ id: number; x: number; y: number; rot: number; scale: number }> = [
  { id: 0, x: 50 - hToW(FLORIST_LEAF_DX_H), y: 51.5 - FLORIST_LEAF_LIFT_H, rot: -36, scale: 0.92 },
  { id: 1, x: 50 + hToW(FLORIST_LEAF_DX_H), y: 51.5 - FLORIST_LEAF_LIFT_H, rot: 36, scale: 0.92 },
];

/**
 * 그릇별 장면 프레임 배치 — 그릇 윗입구(rimY)와 꽃줄기가 꽃히는 입구 속(mouthY),
 * 입구 안에서 줄기 끝이 버리는 반포(mouthHalfW) 를 H 단위(프레임 높이 %)로 정의한다.
 * (DOM 무대는 프레임 %로, 앨범·결과 캔버스는 512 좌표로 각자 변환해 그린다)
 */
export interface FloristVesselLayoutDef {
  /** 그릇 윗입구(림) 높이 — 프레임 세로 % */
  rimY: number;
  /** 꽃줄기가 들어가는 입구 속 — 프레임 세로 % */
  mouthY: number;
  /** 입구 안에서 줄기 끝이 버리는 반포 — H 단위 */
  mouthHalfW: number;
  /** 리본 활 너비 — 프레임 가로 % (그릇 폭에 맞춪) — 그릇 앞면에 매고 입구·줄기는 가리지 않는다 */
  ribbonW: number;
  /** 리본 활 웃단을 그릇 림 아래로 내리는 높이 — H 단위 */
  ribbonLift: number;
}

/** 그릇 4종의 장면 프레임 세로 배치 (VESSEL_DRAW: vase h27.5·bottom21 → top51.5, bowl 21·21 → 58, pot 19.5·21 → 59.5, bouquet 30·20 → 50) */
export const FLORIST_VESSEL_LAYOUT: Record<FloristVesselId, FloristVesselLayoutDef> = {
  vase: { rimY: 51.5, mouthY: 53.6, mouthHalfW: 2.0, ribbonW: 13.0, ribbonLift: 1.2 },
  bowl: { rimY: 58.0, mouthY: 60.8, mouthHalfW: 3.2, ribbonW: 11.2, ribbonLift: 1.2 },
  pot: { rimY: 59.5, mouthY: 64.6, mouthHalfW: 3.3, ribbonW: 10.2, ribbonLift: 1.2 },
  bouquet: { rimY: 50.0, mouthY: 62.2, mouthHalfW: 1.3, ribbonW: 13.5, ribbonLift: 1.5 },
};

/**
 * 그릇 스프라이트마다의 입구(구멍) 타원 — 스프라이트 크기(px) 기준 픽셀 좌표.
 * 꽃줄기는 이 타원의 앞쪽 림(아래 호) 위에서만 그릇 앞에 보이고, 그 아래(앞벽 뒤)는 가려진다.
 * (무대 DOM SVG 클립패스와 512 캔버스 클립이 같은 값을 쓴다)
 */
export const FLORIST_VESSEL_MOUTH: Record<FloristVesselId, { w: number; h: number; cx: number; cy: number; rx: number; ry: number }> = {
  vase: { w: 164, h: 320, cx: 79, cy: 12.5, rx: 33, ry: 7.5 },
  bowl: { w: 307, h: 320, cx: 159, cy: 24, rx: 82, ry: 14 },
  pot: { w: 237, h: 260, cx: 120, cy: 40, rx: 93, ry: 23 },
  bouquet: { w: 163, h: 300, cx: 80, cy: 98, rx: 64, ry: 19 },
};

/** 입구 타원을 그릇 높이로 나눈 비율 — dx(중심에서 가로 오프셋)·dy(그릇 꼭대기에서 아래로)·rx·ry */
export function floristVesselMouth(vessel: FloristVesselId): { dx: number; dy: number; rx: number; ry: number } {
  const m = FLORIST_VESSEL_MOUTH[vessel] ?? FLORIST_VESSEL_MOUTH.vase;
  return { dx: (m.cx - m.w / 2) / m.h, dy: m.cy / m.h, rx: m.rx / m.h, ry: m.ry / m.h };
}

export function floristVesselLayout(vessel: FloristVesselId): FloristVesselLayoutDef {
  return FLORIST_VESSEL_LAYOUT[vessel] ?? FLORIST_VESSEL_LAYOUT.vase;
}

/** 그릇에 맞게 림 위로 옮긴 꽃 자리 5곳 (프레임 %) */
export function floristSlotDefs(vessel: FloristVesselId): FloristSlotDef[] {
  const L = floristVesselLayout(vessel);
  return FLORIST_FLOWER_SLOTS.map((s, i) => ({
    ...s,
    x: 50 + hToW(FLORIST_SLOT_DX_H[i]),
    y: L.rimY - FLORIST_SLOT_LIFT_H[i],
  }));
}

/** 그릇에 맞게 옮긴 잎 자리 2곳 (프레임 %) */
export function floristLeafDefs(vessel: FloristVesselId): Array<{ id: number; x: number; y: number; rot: number; scale: number }> {
  const L = floristVesselLayout(vessel);
  return FLORIST_LEAF_SLOTS.map((s, i) => ({
    ...s,
    x: 50 + hToW(i === 0 ? -FLORIST_LEAF_DX_H : FLORIST_LEAF_DX_H),
    y: L.rimY - FLORIST_LEAF_LIFT_H,
  }));
}

export interface FloristStemGuide {
  slot: number;
  /** 꽃 중심 — 가로는 프레임 중심에서의 오프셋(H 단위), 세로는 프레임 세로 % */
  fx: number;
  fy: number;
  /** 줄기가 꽃히는 입구 속 지점 — 가로 오프셋(H 단위), 세로 프레임 세로 % */
  mx: number;
  my: number;
}

const V2_MOUTH_SPREAD = [-1, -0.5, 0, 0.5, 1];

/** 꽂힌 자리들의 줄기 안내선 — 꽃 중심에서 그릇 입구 속으로 모이는 곡선의 양 끝 */
export function floristStemGuides(vessel: FloristVesselId, slots: number[]): FloristStemGuide[] {
  const L = floristVesselLayout(vessel);
  return [...slots]
    .filter((s) => s >= 0 && s <= 4)
    .sort((a, b) => a - b)
    .map((slot) => ({
      slot,
      fx: FLORIST_SLOT_DX_H[slot],
      fy: L.rimY - FLORIST_SLOT_LIFT_H[slot],
      mx: V2_MOUTH_SPREAD[slot] * L.mouthHalfW,
      my: L.mouthY,
    }));
}

/** 꽃 종류별 가꾸기 특성 (0~100 목표 중심값) — 조합에 따라 알맞은 구간이 달라진다 */
export const FLORIST_FLOWER_TRAITS: Record<FloristFlowerId, FloristCare> = {
  rose: { water: 55, sun: 55, nutrient: 70 },
  tulip: { water: 45, sun: 50, nutrient: 45 },
  sunflower: { water: 55, sun: 75, nutrient: 55 },
  daisy: { water: 50, sun: 60, nutrient: 42 },
};

/** 꽃별 한 줄 성격 안내 (2단계 화면의 '꽃들의 부탁' 카드) */
export const FLORIST_FLOWER_NEEDS: Record<FloristFlowerId, { water: string; sun: string; nutrient: string }> = {
  rose: { water: '보통', sun: '보통', nutrient: '듬뿍' },
  tulip: { water: '조금', sun: '보통', nutrient: '조금' },
  sunflower: { water: '보통', sun: '듬뿍', nutrient: '보통' },
  daisy: { water: '보통', sun: '듬뿍', nutrient: '조금' },
};

export const FLORIST_CARE_KEYS: Array<keyof FloristCare> = ['water', 'sun', 'nutrient'];
export const FLORIST_CARE_LABELS: Record<keyof FloristCare, { name: string; icon: string; unit: string }> = {
  water: { name: '물', icon: '💧', unit: '컵' },
  sun: { name: '햇빛', icon: '☀️', unit: '시간' },
  nutrient: { name: '영양제', icon: '🌿', unit: '방울' },
};
/** 가꾸기 조절 단위 (%) */
export const FLORIST_CARE_STEP = 10;
/** 시든 잎 개수 — 2단계에서 모두 정리한다 */
export const FLORIST_WILTED_COUNT = 2;

/** 꽃 조합에 맞는 가꾸기 목표 구간 — 평균 특성 ± 허용폭. 한 종류만 있으면 넉넉하고, 섞을수록 촘촘하다 */
export interface FloristCareZone {
  water: { center: number; tol: number };
  sun: { center: number; tol: number };
  nutrient: { center: number; tol: number };
  /** 여러 꽃이 섞였는지 (안내용) */
  mixed: boolean;
  /** 꽂힌 꽃 종류 목록 */
  flowers: FloristFlowerId[];
}

export function floristCareZone(stems: Pick<FloristStem, 'flower'>[]): FloristCareZone {
  const list = stems.length > 0 ? stems : [{ flower: 'rose' as FloristFlowerId }];
  const kinds = Array.from(new Set(list.map((s) => s.flower)));
  const mixed = kinds.length > 1;
  const avg = (key: keyof FloristCare) => list.reduce((a, s) => a + FLORIST_FLOWER_TRAITS[s.flower][key], 0) / list.length;
  const clamp = (n: number) => Math.max(15, Math.min(85, Math.round(n * 10) / 10));
  const tol = mixed ? 8 : 12;
  return {
    water: { center: clamp(avg('water')), tol },
    sun: { center: clamp(avg('sun')), tol },
    nutrient: { center: clamp(avg('nutrient')), tol },
    mixed,
    flowers: kinds,
  };
}

/** 한 게이지 값이 알맞은 구간 안에 있는지 */
export function floristCareInZone(value: number, zone: { center: number; tol: number }): boolean {
  return Math.abs(value - zone.center) <= zone.tol + 0.001;
}

export function floristCareOk(care: FloristCare, zone: FloristCareZone): boolean {
  return FLORIST_CARE_KEYS.every((k) => floristCareInZone(care[k], zone[k]));
}

/** 게이지 표 시작을 위한 기본값 */
export const EMPTY_CARE: FloristCare = { water: 0, sun: 0, nutrient: 0 };

/** 꽃다발 포장지 이름·화분 색 이름을 한글 이름으로 */
export function floristVesselColorName(vessel: FloristVesselId, color: string): string {
  const def = VESSEL_BY_ID[vessel];
  return def?.colors.find((c) => c.id === color)?.name ?? color;
}

export function floristVesselName(vessel: FloristVesselId): string {
  return VESSEL_BY_ID[vessel]?.name ?? '꽃병';
}

/** 꽂은 자리 순서대로 정리한 꽃 목록 */
export function sortedStems(stems: FloristStem[]): FloristStem[] {
  return [...stems].sort((a, b) => a.slot - b.slot);
}

/** 가장 많은 꽃 종류 (동률이면 먼저 꽂힌 쪽) */
export function dominantFlower(stems: FloristStem[]): FloristFlowerId {
  const counts = new Map<FloristFlowerId, number>();
  for (const s of stems) counts.set(s.flower, (counts.get(s.flower) ?? 0) + 1);
  let best: FloristFlowerId = stems[0]?.flower ?? 'rose';
  let bestN = 0;
  for (const [f, n] of counts) {
    if (n > bestN) {
      best = f;
      bestN = n;
    }
  }
  return best;
}

/** 개화 서프라이즈 — 조합에 따라 달라지는 한 줄 */
export interface FloristSurprise {
  id: string;
  title: string;
  line: string;
}

const TINT_LINES: Record<FloristTintId, string> = {
  pink: '분홍빛이 몽글몽글 번져요. 봄날의 정원이 집으로 들어왔어요!',
  peach: '복숭아빛 햇살이 감도는, 달콤한 꽃꽂이가 됐어요!',
  butter: '버터빛 꽃잎이 반짝반짝, 해님을 닮은 꽃꽂이예요!',
  sky: '하늘빛 꽃잎이 시원하게 트였어요. 맑은 바람이 솔솔~',
  mint: '민트빛 꽃잎이 상큼해요. 숲속 산책 같은 기분이에요!',
  lavender: '라벤더빛 꽃잎이 은은해요. 향기가 날 것 같은 꽃꽂이예요!',
  berry: '베리빛 꽃잎이 쨍하게 빛나요. 화려한 무대에 올라갈 만해요!',
  cream: '크림빛 꽃잎이 부드러워요. 포근한 우유빛 정원 같아요!',
};

const VESSEL_LINES: Record<FloristVesselId, string> = {
  vase: '도자기 꽃병 위로 꽃들이 살랑살랑 고개를 내밀었어요.',
  bowl: '동그란 꽃병에 꽃들이 옹기종기 모여 예쁜 둥지를 이뤘어요.',
  pot: '화분 위로 꽃들이 활짝 피어나 향긋한 화분이 됐어요.',
  bouquet: '포장지 위로 꽃다발이 활짝 피어나 선물하기 딱 좋아요!',
};

export function floristSurpriseOf(stems: FloristStem[], vessel: FloristVesselId): FloristSurprise {
  const list = stems.length > 0 ? stems : [{ flower: 'rose' as FloristFlowerId, tint: 'pink' as FloristTintId, slot: 2, bloom: 3 as FloristBloomStage }];
  const kinds = Array.from(new Set(list.map((s) => s.flower)));
  const tints = list.map((s) => s.tint);
  const tintCounts = new Map<FloristTintId, number>();
  for (const t of tints) tintCounts.set(t, (tintCounts.get(t) ?? 0) + 1);
  let topTint: FloristTintId = tints[0];
  let topN = 0;
  for (const [t, n] of tintCounts) {
    if (n > topN) {
      topTint = t;
      topN = n;
    }
  }
  const flowerNames = (kinds.length === 1 ? [FLOWER_BY_ID[kinds[0]].name] : kinds.map((k) => FLOWER_BY_ID[k].name)).join('·');
  const vesselNoun = vessel === 'bouquet' ? '꽃다발' : vessel === 'pot' ? '화분' : '꽃꽂이';
  let title: string;
  if (kinds.length === 1) {
    title = `${flowerNames} 활짝 ${vesselNoun}`;
  } else if (kinds.length === 2) {
    title = `${flowerNames} 하모니 ${vesselNoun}`;
  } else {
    title = `알록달록 ${flowerNames} ${vesselNoun}`;
  }
  const line = `${TINT_LINES[topTint]} ${VESSEL_LINES[vessel]}`;
  return { id: `${vessel}-${kinds.join('-')}-${topTint}`, title, line };
}

export interface FloristBuildInput {
  vessel: FloristVesselId;
  vesselColor: string;
  stems: FloristStem[];
  leaves: FloristLeafPlacement[];
  care?: FloristCare;
  trimmedLeaves?: number;
  ribbon: string;
  card: string;
}

/**
 * 화면에서 만든 조합을 저장용 FloristWorkPayload(v2)로 만든다.
 * 옛 화면·옛 주문 호환을 위해 style·flower·leaf·water·waterLevel·wrap·pot 필드도 함께 채운다.
 */
export function buildFloristPayload(input: FloristBuildInput): FloristWorkPayload {
  const stems = input.stems.map((s) => ({ ...s }));
  const leaves = (input.leaves ?? []).map((l) => ({ ...l }));
  const vessel = input.vessel;
  const vesselColor = input.vesselColor || VESSEL_BY_ID[vessel]?.colors[0]?.id || 'cream';
  const flowers = stems.map((s) => s.flower);
  const flower = dominantFlower(stems);
  const leafCounts = new Map<FloristLeafId, number>();
  for (const l of leaves) leafCounts.set(l.kind, (leafCounts.get(l.kind) ?? 0) + 1);
  let leaf: FloristLeafId = leaves[0]?.kind ?? 'green';
  let leafN = 0;
  for (const [k, n] of leafCounts) {
    if (n > leafN) {
      leaf = k;
      leafN = n;
    }
  }
  const zone = floristCareZone(stems);
  const care = input.care;
  let waterLevel: WaterLevel = 'thirsty';
  let water = 0;
  if (care) {
    water = Math.max(0, Math.min(1, care.water / 100));
    if (floristCareInZone(care.water, zone.water)) waterLevel = 'perfect';
    else waterLevel = care.water < zone.water.center ? 'thirsty' : 'over';
  }
  const surprise = floristSurpriseOf(stems, vessel);
  const payload: FloristWorkPayload = {
    kind: 'florist',
    style: vessel === 'pot' ? 'pot' : 'bouquet',
    flower,
    leaf,
    trimmed: Math.max(0, Math.min(3, Math.floor(Number(input.trimmedLeaves) || 0))),
    water,
    waterLevel,
    wrap: vessel === 'bouquet' ? vesselColor : 'none',
    ribbon: input.ribbon || 'none',
    card: input.card || 'none',
    ...(vessel === 'pot' ? { pot: vesselColor } : {}),
    rev: 2,
    vessel,
    vesselColor,
    stems: sortedStems(stems),
    leaves,
    ...(care ? { care: { water: care.water, sun: care.sun, nutrient: care.nutrient } } : {}),
    trimmedLeaves: Math.max(0, Math.min(FLORIST_WILTED_COUNT, Math.floor(Number(input.trimmedLeaves) || 0))),
    surpriseId: surprise.id,
    surpriseTitle: surprise.title,
    surpriseLine: surprise.line,
  };
  if (!payload.flower) payload.flower = flower;
  void flowers;
  return payload;
}

/** v2 페이로드인지 */
export function isFloristV2(p: Partial<FloristWorkPayload> | null | undefined): boolean {
  return !!p && p.rev === 2 && Array.isArray(p.stems);
}

const V2_FLOWER_IDS: FloristFlowerId[] = ['rose', 'tulip', 'sunflower', 'daisy'];
const V2_TINT_IDS: FloristTintId[] = ['pink', 'peach', 'butter', 'sky', 'mint', 'lavender', 'berry', 'cream'];
const V2_LEAF_IDS: FloristLeafId[] = ['green', 'silver', 'heart'];

/** 저장·불러오기용 v2 꽃집 페이로드 정리 — 알 수 없는 값은 안전한 기본값으로 되돌린다 */
export function sanitizeFloristPayload(p: Partial<FloristWorkPayload> | null | undefined): FloristWorkPayload {
  const raw = (p ?? {}) as Partial<FloristWorkPayload>;
  if (!isFloristV2(raw)) {
    const style: FloristStyleId = raw.style === 'pot' ? 'pot' : 'bouquet';
    return {
      kind: 'florist',
      style,
      flower: V2_FLOWER_IDS.includes(raw.flower as FloristFlowerId) ? (raw.flower as FloristFlowerId) : 'rose',
      leaf: V2_LEAF_IDS.includes(raw.leaf as FloristLeafId) ? (raw.leaf as FloristLeafId) : 'green',
      trimmed: Math.max(0, Math.min(3, Math.floor(Number(raw.trimmed) || 0))),
      water: Math.max(0, Math.min(1, Number(raw.water) || 0)),
      waterLevel: ['thirsty', 'perfect', 'over'].includes(String(raw.waterLevel)) ? (raw.waterLevel as WaterLevel) : 'thirsty',
      // 화분에는 포장지가 렌더링되지 않으므로 저장할 때도 'none' 으로 맞춘다
      wrap: style === 'pot' ? 'none' : String(raw.wrap || 'none'),
      ribbon: String(raw.ribbon || 'none'),
      card: String(raw.card || 'none'),
      ...(raw.pot ? { pot: String(raw.pot) } : {}),
    };
  }
  const vessel: FloristVesselId = raw.vessel && raw.vessel in VESSEL_BY_ID ? raw.vessel : 'vase';
  const colorDef = VESSEL_BY_ID[vessel];
  const vesselColor = colorDef.colors.some((c) => c.id === raw.vesselColor) ? String(raw.vesselColor) : colorDef.colors[0].id;
  const seenSlots = new Set<number>();
  const stems: FloristStem[] = [];
  for (const s of Array.isArray(raw.stems) ? raw.stems : []) {
    if (!s || typeof s !== 'object') continue;
    const flower = s.flower;
    const tint = s.tint;
    const slot = Number(s.slot);
    if (!V2_FLOWER_IDS.includes(flower) || !V2_TINT_IDS.includes(tint)) continue;
    if (!Number.isInteger(slot) || slot < 0 || slot > 4 || seenSlots.has(slot)) continue;
    seenSlots.add(slot);
    const b = Math.floor(Number(s.bloom) || 1);
    stems.push({ flower, tint, slot, bloom: (b >= 3 ? 3 : b === 2 ? 2 : 1) as FloristBloomStage });
    if (stems.length >= 5) break;
  }
  const seenLeaf = new Set<number>();
  const leaves: FloristLeafPlacement[] = [];
  for (const l of Array.isArray(raw.leaves) ? raw.leaves : []) {
    if (!l || typeof l !== 'object') continue;
    const kind = l.kind;
    const slot = Number(l.slot);
    if (!V2_LEAF_IDS.includes(kind) || (slot !== 0 && slot !== 1) || seenLeaf.has(slot)) continue;
    seenLeaf.add(slot);
    leaves.push({ kind, slot });
    if (leaves.length >= 2) break;
  }
  const clampCare = (n: unknown) => Math.max(0, Math.min(100, Math.round((Number(n) || 0) / 5) * 5));
  const care: FloristCare | undefined = raw.care
    ? { water: clampCare(raw.care.water), sun: clampCare(raw.care.sun), nutrient: clampCare(raw.care.nutrient) }
    : undefined;
  const ribbon = raw.ribbon && String(raw.ribbon) in RIBBON_BY_ID ? String(raw.ribbon) : 'none';
  const card = raw.card && String(raw.card) in CARD_BY_ID ? String(raw.card) : 'none';
  const trimmedLeaves = Math.max(0, Math.min(FLORIST_WILTED_COUNT, Math.floor(Number(raw.trimmedLeaves ?? raw.trimmed) || 0)));
  return buildFloristPayload({ vessel, vesselColor, stems, leaves, care, trimmedLeaves, ribbon, card });
}

/** v2 꽃 목록에서 조건별 개수 세기 */
export function floristCounts(stems: FloristStem[]): {
  byFlower: Record<string, number>;
  byTint: Record<string, number>;
  kinds: number;
  center: FloristFlowerId | null;
} {
  const byFlower: Record<string, number> = {};
  const byTint: Record<string, number> = {};
  for (const s of stems) {
    byFlower[s.flower] = (byFlower[s.flower] ?? 0) + 1;
    byTint[s.tint] = (byTint[s.tint] ?? 0) + 1;
  }
  const centerStem = stems.find((s) => s.slot === 2);
  return { byFlower, byTint, kinds: Object.keys(byFlower).length, center: centerStem?.flower ?? null };
}

// ── 주문 템플릿 (3차 개편) ──────────────────────────────────────────

export interface FloristOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_FLORIST_ORDER: FloristOrderTemplate = {
  templateId: 'florist-first',
  title: '봄 햇살 튤립 꽃병',
  icon: '🌷',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'vessel', label: '도자기 꽃병에 꽂기', icon: '🏺', value: 'vase', hint: '1단계에서 그릇을 [높은 꽃병]으로 골라요' },
    { key: 'flower:tulip', label: '튤립 봉오리 2송이', icon: '🌷', value: 2, hint: '튤립 봉오리를 두 자리 이상 꽂아요' },
    // 라운드13 — '버터빛 튤립'은 같은 줄기가 튤립이면서 버터빛일 때만 통과한다
    { key: 'tint:butter', label: '버터빛 튤립 2송이', icon: '💛', value: 2, matchFlower: 'tulip', hint: '꽃 색에서 [버터]를 골라 튤립을 꽂아요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const FLORIST_ORDER_POOL: FloristOrderTemplate[] = [
  {
    templateId: 'florist-pink-rose-pot',
    title: '분홍 장미 화분',
    icon: '🌹',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'vessel', label: '화분에 심기', icon: '🪴', value: 'pot', hint: '1단계에서 그릇을 [화분]으로 골라요' },
      { key: 'flower:rose', label: '장미 봉오리 2송이', icon: '🌹', value: 2, hint: '장미 봉오리를 두 자리 이상 꽂아요' },
      { key: 'tint:pink', label: '분홍빛 꽃 2송이', icon: '💗', value: 2, hint: '꽃 색에서 [분홍]을 골라 꽂아요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'florist-sunflower-center',
    title: '가운데 해바라기 꽃다발',
    icon: '🌻',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'vessel', label: '꽃다발 포장지에 싸기', icon: '💐', value: 'bouquet', hint: '1단계에서 그릇을 [꽃다발]로 골라요' },
      { key: 'center', label: '가운데 위에 해바라기', icon: '🌻', value: 'sunflower', hint: '가운데 위 자리에 해바라기를 꽂아요' },
      { key: 'flower:sunflower', label: '해바라기 2송이', icon: '🌻', value: 2, hint: '해바라기를 두 자리 이상 꽂아요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'florist-sky-daisy-vase',
    title: '하늘빛 데이지 꽃병',
    icon: '🌼',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'vessel', label: '동그란 꽃병에 담기', icon: '🏺', value: 'bowl', hint: '1단계에서 그릇을 [동그란 꽃병]으로 골라요' },
      { key: 'flower:daisy', label: '데이지 봉오리 3송이', icon: '🌼', value: 3, hint: '데이지를 세 자리 이상 꽂아요' },
      { key: 'tint:sky', label: '하늘빛 꽃 3송이', icon: '💙', value: 3, hint: '꽃 색에서 [하늘]을 골라 꽂아요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'florist-lavender-leaf',
    title: '잎이 싱그러운 라벤더 꽃병',
    icon: '🌿',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'tint:lavender', label: '라벤더빛 꽃 3송이', icon: '💜', value: 3, hint: '꽃 색에서 [라벤더]를 골라 꽂아요' },
      { key: 'leaves', label: '잎 가지 2개', icon: '🌿', value: 2, hint: '꽃 뒤 왼쪽·오른쪽 자리에 잎을 꽂아요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'florist-mix-bouquet',
    title: '알록달록 봄 꽃다발',
    icon: '💐',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'vessel', label: '꽃다발로 싸기', icon: '💐', value: 'bouquet', hint: '1단계에서 그릇을 [꽃다발]로 골라요' },
      { key: 'mix', label: '꽃 3가지를 섞기', icon: '🌈', value: 3, hint: '서로 다른 꽃을 세 가지 이상 꽂아요' },
      { key: 'ribbon', label: '분홍 리본 달기', icon: '🎀', value: 'pink', hint: '3단계에서 [분홍 리본]을 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'florist-peach-rose-vase',
    title: '복숭아빛 장미 꽃병',
    icon: '🌹',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'vessel', label: '높은 꽃병에 꽂기', icon: '🏺', value: 'vase', hint: '1단계에서 그릇을 [높은 꽃병]으로 골라요' },
      { key: 'flower:rose', label: '장미 봉오리 3송이', icon: '🌹', value: 3, hint: '장미를 세 자리 이상 꽂아요' },
      { key: 'tint:peach', label: '복숭아빛 꽃 3송이', icon: '🧡', value: 3, hint: '꽃 색에서 [복숭아]를 골라 꽂아요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'florist-heart-card-pot',
    title: '하트 카드 장미 화분',
    icon: '💌',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'vessel', label: '화분에 심기', icon: '🪴', value: 'pot', hint: '1단계에서 그릇을 [화분]으로 골라요' },
      { key: 'flower:rose', label: '장미 봉오리 2송이', icon: '🌹', value: 2, hint: '장미를 두 자리 이상 꽂아요' },
      { key: 'card', label: '하트 카드 달기', icon: '💌', value: 'heart', hint: '3단계에서 [하트 카드]를 골라요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'florist-star-daisy-bouquet',
    title: '별 카드 데이지 꽃다발',
    icon: '⭐',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'vessel', label: '꽃다발로 싸기', icon: '💐', value: 'bouquet', hint: '1단계에서 그릇을 [꽃다발]로 골라요' },
      { key: 'flower:daisy', label: '데이지 봉오리 2송이', icon: '🌼', value: 2, hint: '데이지를 두 자리 이상 꽂아요' },
      { key: 'tint:butter', label: '버터빛 꽃 2송이', icon: '💛', value: 2, hint: '꽃 색에서 [버터]를 골라 꽂아요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
];

export function isFloristConditionKeyValid(key: string): boolean {
  if (['style', 'flower', 'leaf', 'water', 'wrap', 'ribbon', 'card', 'vessel', 'center', 'leaves', 'mix', 'bloom'].includes(key)) return true;
  if (key.startsWith('flower:')) return key.slice('flower:'.length) in FLOWER_BY_ID;
  if (key.startsWith('tint:')) return key.slice('tint:'.length) in TINT_BY_ID;
  return false;
}

export function validateFloristConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 3) return false;
  for (const c of conditions) {
    if (!isFloristConditionKeyValid(c.key)) return false;
    const v = String(c.value);
    if (c.key === 'style' && !(v in STYLE_BY_ID)) return false;
    if (c.key === 'flower' && !(v in FLOWER_BY_ID)) return false;
    if (c.key === 'leaf' && !(v in LEAF_BY_ID)) return false;
    if (c.key === 'water' && !['thirsty', 'perfect', 'over'].includes(v)) return false;
    if (c.key === 'wrap' && !(v in WRAP_BY_ID)) return false;
    if (c.key === 'ribbon' && !(v in RIBBON_BY_ID)) return false;
    if (c.key === 'card' && !(v in CARD_BY_ID)) return false;
    if (c.key === 'vessel' && !(v in VESSEL_BY_ID)) return false;
    if (c.key === 'center' && !(v in FLOWER_BY_ID)) return false;
    if (c.key === 'leaves' || c.key === 'mix' || c.key === 'bloom') {
      const n = Number(c.value);
      if (!Number.isFinite(n) || n < 1 || n > 5) return false;
    }
    if (c.key.startsWith('flower:')) {
      const n = Number(c.value);
      if (!Number.isFinite(n) || n < 1 || n > 5) return false;
    }
    if (c.key.startsWith('tint:')) {
      const n = Number(c.value);
      if (!Number.isFinite(n) || n < 1 || n > 5) return false;
    }
    if (c.matchFlower !== undefined && !(String(c.matchFlower) in FLOWER_BY_ID)) return false;
  }
  return true;
}

/** 예전(v1) 꽃집 조건 판정 — 옛 저장·옛 주문 호환 */
export function evaluateFloristCondition(condition: MissionCondition, payload: FloristWorkPayload): boolean {
  if (isFloristV2(payload)) return evaluateFloristConditionV2(condition, payload);
  switch (condition.key) {
    case 'style':
      return payload.style === condition.value;
    case 'flower':
      return payload.flower === condition.value;
    case 'leaf':
      return payload.leaf === condition.value;
    case 'water':
      return payload.waterLevel === condition.value;
    case 'wrap':
      // 포장지는 꽃다발에만 입혀진다 — 화분 스타일에서는 포장지 옵션이 보이지 않으므로 조건도 충족되지 않는다
      return payload.style === 'bouquet' && payload.wrap === condition.value;
    case 'ribbon':
      return payload.ribbon === condition.value;
    case 'card':
      return payload.card === condition.value;
    default:
      return false;
  }
}

export function evaluateFloristConditionV2(condition: MissionCondition, payload: FloristWorkPayload): boolean {
  const stems = payload.stems ?? [];
  const counts = floristCounts(stems);
  const vessel = payload.vessel ?? (payload.style === 'pot' ? 'pot' : 'bouquet');
  switch (condition.key) {
    case 'vessel':
      return vessel === condition.value;
    case 'center':
      return counts.center === condition.value;
    case 'mix':
      return counts.kinds >= Number(condition.value);
    case 'leaves':
      return (payload.leaves?.length ?? 0) >= Number(condition.value);
    case 'bloom':
      return stems.length > 0 && stems.every((s) => s.bloom >= Number(condition.value || 3));
    case 'ribbon':
      return payload.ribbon === condition.value;
    case 'card':
      return payload.card === condition.value;
    case 'wrap':
      return vessel === 'bouquet' && payload.vesselColor === condition.value;
    case 'flower':
      return payload.flower === condition.value;
    case 'style':
      return payload.style === condition.value;
    case 'leaf':
      return payload.leaf === condition.value;
    case 'water':
      return payload.waterLevel === condition.value;
    default:
      if (condition.key.startsWith('flower:')) {
        const id = condition.key.slice('flower:'.length);
        return (counts.byFlower[id] ?? 0) >= Number(condition.value);
      }
      if (condition.key.startsWith('tint:')) {
        const id = condition.key.slice('tint:'.length);
        // 같은 줄기 판정 — '버터빛 튤립'처럼 꽃종이 함께 적힌 색 조건은 꽃종과 색이 한 줄기에서 동시에 맞아야 한다
        if (condition.matchFlower) {
          return stems.filter((s) => s.tint === id && s.flower === condition.matchFlower).length >= Number(condition.value);
        }
        return (counts.byTint[id] ?? 0) >= Number(condition.value);
      }
      return false;
  }
}

export function evaluateFloristOrder(conditions: MissionCondition[], payload: FloristWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    // 화분 스타일에서 포장지 조건이 남아 있으면 왜 안 되는지 알려 준다
    hint: c.key === 'wrap' && payload.style === 'pot' && !isFloristV2(payload) ? '꽃다발 스타일로 바꾸고 꾸미기에서 포장지를 골라요' : c.hint,
    met: evaluateFloristCondition(c, payload),
  }));
}

export function suggestFloristTitle(payload: FloristWorkPayload): string {
  if (isFloristV2(payload)) {
    const stems = payload.stems ?? [];
    const vessel = payload.vessel ?? 'vase';
    const flower = FLOWER_BY_ID[dominantFlower(stems)]?.name ?? '꽃';
    const tints = stems.map((s) => s.tint);
    const tintCounts = new Map<string, number>();
    for (const t of tints) tintCounts.set(t, (tintCounts.get(t) ?? 0) + 1);
    let topTint: string = tints[0] ?? 'pink';
    let topN = 0;
    for (const [t, n] of tintCounts) {
      if (n > topN) {
        topTint = t;
        topN = n;
      }
    }
    const tintName = TINT_BY_ID[topTint]?.name ?? '';
    const vesselName = vessel === 'bouquet' ? '꽃다발' : vessel === 'pot' ? '화분' : '꽃병';
    const parts = [tintName, flower, vesselName].filter(Boolean);
    const base = parts.join(' ');
    return base.length > 16 ? base.slice(0, 16) : base;
  }
  const ribbon = payload.ribbon !== 'none' ? RIBBON_BY_ID[payload.ribbon]?.name.replace(' 리본', '') : '';
  const flower = FLOWER_BY_ID[payload.flower]?.name ?? '꽃';
  const style = STYLE_BY_ID[payload.style]?.name ?? '꽃다발';
  const parts = [ribbon, flower, style].filter(Boolean);
  const base = parts.join(' ');
  return base.length > 16 ? base.slice(0, 16) : base;
}
