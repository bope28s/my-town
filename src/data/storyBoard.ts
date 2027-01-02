/**
 * v2.3 (Phase 2 · 축 3) — 교사의 ‘이야기 게시판’과 호텔리어의 ‘웰컴 입간판’ 자리.
 *
 * 두 흔적은 가게 건물 앞마당에 서는 작은 소품이라 부지 발밑 좌표 기준 상대 위치로 둔다
 * (건물 옮기기로 가게가 옮겨지면 흔적도 그대로 따라간다).
 *  - 교사: 학교 앞 이야기 게시판 1점 — 최신 3컷 동화책 표지·제목 카드, 탭하면 3컷 미리보기 모달
 *  - 호텔리어: 호텔 문 앞 웰컴 입간판 — 최신 객실 작품의 웰컴 카드 문구·실링 색 + 손님 1명
 * 좌표는 `tests/v2-3.test.ts` 로 겹침 0을 검증한다.
 */
import type { TraceShopOffset } from './npc';

/** 학교 앞 이야기 게시판 — 정면 오른쪽 앞마당 (문 앞·크루 자리 반대쪽) */
export const STORY_BOARD_SPOT: TraceShopOffset = { dx: 178, dy: 34, rx: 34, ry: 10, h: 112 };

/** 호텔 문 앞 웰컴 입간판 — 정면 왼쪽 앞마당 */
export const HOTEL_WELCOME_SPOT: TraceShopOffset = { dx: -172, dy: 40, rx: 28, ry: 10, h: 86 };

/** 웰컴 입간판 곁에 서서 손님을 맞이하는 손님 1명의 자리 (호텔 부지 기준 상대) */
export const HOTEL_WELCOME_GUEST_OFFSET = { dx: -224, dy: 66 } as const;

export const STORY_BOARD_LABEL = '이야기 게시판';
export const HOTEL_WELCOME_LABEL = '웰컴 입간판';

/** 부지 발밑 좌표 + 상대 자리 → 월드 좌표 */
export function boardSpotOf(base: { x: number; y: number }, off: TraceShopOffset): { x: number; y: number; rx: number; ry: number; h: number } {
  return { x: base.x + off.dx, y: base.y + off.dy, rx: off.rx, ry: off.ry, h: off.h };
}

export function hotelWelcomeGuestPos(base: { x: number; y: number }): { x: number; y: number } {
  return { x: base.x + HOTEL_WELCOME_GUEST_OFFSET.dx, y: base.y + HOTEL_WELCOME_GUEST_OFFSET.dy };
}
