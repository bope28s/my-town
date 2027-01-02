/**
 * v2.4 (Phase 3 · 축 5) — 아침·오후·저녁 3단 조명 데이터 + `lightingOf(data)`.
 *
 *  상태 기준은 Phase 1 그대로: 활동 2회 → 오후(`AFTERNOON_AT`), 4회 → 저녁(`EVENING_AT`) · 되돌아가지 않음.
 *  이 파일은 그 상태(`dayPhaseOf(data)`)를 읽어 **그림 파라미터**(틴트·긴 그림자·불빛)만 계산한다.
 *    · 아침(morning)   — 맑고 상쾌한 기본 톤 (아주 옅은 햇살 틴트 · 불빛 없음 · 별자리 없음)
 *    · 오후(afternoon) — 따뜻한 황금빛 틴트 + 오른쪽 아래로 길게 늘어진 그림자 결
 *    · 저녁(evening)   — 차분한 남보라 틴트 + 가로등·가게 창문·집 창문·무대 불빛(glow) + 별자리 하늘 띠(부드럽게 블렌딩)
 *  `prefers-reduced-motion`(settings.reducedMotion)이면 트윈·깜빡임을 쓰지 않는다(정적).
 */
import type { DayPhase, GameData, JobId } from '../domain/types';
import { dayPhaseOf } from '../domain/dayPhase';
import { growthLevelOf } from '../domain/villageGrowth';
import { GROWTH_SCENERY } from '../domain/villageGrowth';
import { PLOT_LAYOUT } from './npc';
import { HOME_ANCHOR, HOME_WINDOW_LIGHTS } from './home';

export interface TintSpec {
  /** 0xRRGGBB */
  color: number;
  alpha: number;
}

export interface GlowSpec {
  /** 월드 좌표 — 불빛 중심 */
  x: number;
  y: number;
  /** 빛 번짐 반지름(월드 px) */
  r: number;
  color: number;
  alpha: number;
  kind: 'lamp' | 'window' | 'home' | 'stage';
  /** 바닥에 깔리는 은은한 빛무리 중심 y (없으면 바닥 빛무리 없음) */
  groundY?: number;
  /** 바닥 빛무리 가로 반지름(없으면 r * 1.1) */
  groundRx?: number;
}

export interface LongShadowSpec {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export interface LightingSpec {
  phase: DayPhase;
  /** 화면 전체에 까는 반투명 틴트(없으면 null) */
  tint: TintSpec | null;
  /** 오후 오른쪽 아래로 길게 늘어진 그림자 (아침·저녁은 빈 목록) */
  longShadows: LongShadowSpec[];
  glows: GlowSpec[];
  /** 별지기 별자리 하늘 띠를 띄울지 — 저녁에만 true */
  constellation: boolean;
  /** 별자리 띠를 저녁 배경에 부드럽게 녹이는 방식(저녁='soft') */
  constellationBlend: 'plain' | 'soft';
  /** 틴트·불빛이 바뀔 때 트윈 시간(ms). reducedMotion 이면 0(즉시) */
  transitionMs: number;
  /** reducedMotion 이면 깜빡임 없이 정적 */
  still: boolean;
}

/** 3단 틴트 — 아침은 거의 느껴지지 않는 맑은 햇살, 오후는 황금빛, 저녁은 남보라 */
export const LIGHTING_TINT: Record<DayPhase, TintSpec | null> = {
  morning: { color: 0xfff3d6, alpha: 0.05 },
  afternoon: { color: 0xffc272, alpha: 0.16 },
  evening: { color: 0x2a2f6b, alpha: 0.3 },
};

export const GLOW_COLOR = {
  lamp: 0xffd98a,
  window: 0xffcf7a,
  home: 0xffd27f,
  stage: 0xffe2a8,
} as const;

/**
 * 가게 창문 불빛 자리 — 부지 발밑(def.x, def.y) 기준 상대 좌표 한 곳(가게마다 창문 위치가 조금씩 다르다).
 * 가게 그림 실제 크기(277×310 · 지붕 꼭대기 y−252 · 바닥 y+12) 안의 창·문 자리.
 */
export const SHOP_LIGHT_SPOTS: Partial<Record<JobId, { dx: number; dy: number; r: number }>> = {
  baker: { dx: 0, dy: -122, r: 74 },
  florist: { dx: 6, dy: -118, r: 74 },
  vet: { dx: 0, dy: -120, r: 72 },
  fashion: { dx: 0, dy: -106, r: 70 },
  farmer: { dx: 4, dy: -118, r: 72 },
  artist: { dx: 0, dy: -112, r: 72 },
  composer: { dx: 8, dy: -120, r: 74 },
  stargazer: { dx: 0, dy: -120, r: 72 },
  teacher: { dx: 0, dy: -118, r: 72 },
  hotelier: { dx: 0, dy: -122, r: 74 },
};

/** 가로등 불빛 — 가로등 기둥 꼭대기(발밑 y − h + 16)와 바닥 빛무리 */
export const LAMP_GROUND_RX = 104;

function lampGlows(growthLevel: number): GlowSpec[] {
  if (growthLevel < 3) return [];
  const out: GlowSpec[] = [];
  for (const item of GROWTH_SCENERY) {
    if (item.kind !== 'lamp' || item.level > growthLevel) continue;
    out.push({
      x: item.x,
      y: item.y - item.h + 16,
      r: 94,
      color: GLOW_COLOR.lamp,
      alpha: 0.42,
      kind: 'lamp',
      groundY: item.y + 2,
      groundRx: LAMP_GROUND_RX,
    });
  }
  return out;
}

export interface LightingOpts {
  growthLevel: number;
  /** 지어진 가게의 직업과 부지 — 부지가 옮겨지면 불빛도 따라간다 */
  shops: Array<{ jobId: JobId; plotId: string }>;
  reducedMotion?: boolean;
}

/** 시간대와 마을 구성으로 조명 파라미터를 만든다(순수 함수 — 렌더·테스트 공용) */
export function lightingSpecFor(phase: DayPhase, opts: LightingOpts): LightingSpec {
  const still = !!opts.reducedMotion;
  const base: LightingSpec = {
    phase,
    tint: LIGHTING_TINT[phase] ?? null,
    longShadows: [],
    glows: [],
    constellation: phase === 'evening',
    constellationBlend: phase === 'evening' ? 'soft' : 'plain',
    transitionMs: still ? 0 : phase === 'evening' ? 650 : 520,
    still,
  };
  if (phase !== 'evening') {
    if (phase === 'afternoon') {
      // 빛이 왼쪽 위 → 오른쪽 아래로 비스듬히 — 가게·집 발밑에서 오른쪽 아래로 길게 늘어진 그림자
      const shadows: LongShadowSpec[] = [];
      for (const s of opts.shops) {
        const def = PLOT_LAYOUT[s.plotId];
        if (!def) continue;
        shadows.push({ x: def.x + 78, y: def.y + 16, rx: 132, ry: 34 });
      }
      shadows.push({ x: HOME_ANCHOR.x + 74, y: HOME_ANCHOR.y + 14, rx: 124, ry: 32 });
      base.longShadows = shadows;
    }
    return base;
  }
  // 저녁 — 가로등(성장 3 이상) + 가게 창문 + 집 창문 + 무대(성장 4)
  const glows: GlowSpec[] = [];
  glows.push(...lampGlows(opts.growthLevel));
  for (const s of opts.shops) {
    const def = PLOT_LAYOUT[s.plotId];
    const spot = SHOP_LIGHT_SPOTS[s.jobId];
    if (!def || !spot) continue;
    glows.push({
      x: def.x + spot.dx,
      y: def.y + spot.dy,
      r: spot.r,
      color: GLOW_COLOR.window,
      alpha: 0.4,
      kind: 'window',
      groundY: def.y + 16,
      groundRx: spot.r * 1.25,
    });
  }
  const hw = HOME_WINDOW_LIGHTS[0];
  if (hw) {
    glows.push({
      x: HOME_ANCHOR.x + hw.dx,
      y: HOME_ANCHOR.y + hw.dy,
      r: hw.r + 24,
      color: GLOW_COLOR.home,
      alpha: 0.46,
      kind: 'home',
      groundY: HOME_ANCHOR.y + 16,
      groundRx: 104,
    });
  }
  if (opts.growthLevel >= 4) {
    const stage = GROWTH_SCENERY.find((g) => g.kind === 'stage');
    if (stage) {
      glows.push({ x: stage.x, y: stage.y - 48, r: 104, color: GLOW_COLOR.stage, alpha: 0.24, kind: 'stage' });
    }
  }
  base.glows = glows;
  return base;
}

/** `lightingOf(data)` — 지금 마을 데이터에서 조명 파라미터를 읽는다 */
export function lightingOf(data: GameData): LightingSpec {
  const phase = dayPhaseOf(data);
  return lightingSpecFor(phase, {
    growthLevel: growthLevelOf(data),
    shops: (data.buildings ?? []).map((b) => ({ jobId: b.jobId, plotId: b.plotId })),
    reducedMotion: !!data.settings?.reducedMotion,
  });
}

/** 조명 서명 — 이 값이 바뀔 때만 장면의 조명 레이어를 다시 그린다 */
export function lightingSignatureOf(data: GameData): string {
  const spec = lightingOf(data);
  return `${spec.phase}|${spec.glows.map((g) => `${g.kind}:${Math.round(g.x)},${Math.round(g.y)}:${Math.round(g.r)}`).join(',')}|${spec.longShadows.length}|${spec.transitionMs}`;
}
