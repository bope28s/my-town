/**
 * 라운드9 마무리 + 라운드10: 실내 담당 크루 말풍선 자리 계산 (캔버스 기준 좌표를 돌려준다).
 *
 *  - 기본은 크루 머리 위 가운데.
 *  - 실내 상단 HUD(목표 배지·도구 막대·퀘스트 배너·안내·줌)나 크루 몸과 겹치면
 *    크루 오른쪽 → 왼쪽 → 왼쪽 위(목표 배지 아래) → 오른쪽 아래 → 왼쪽 아래 → 위쪽 HUD 아래 가운데 → 크루 아래 순서로
 *    겹치지 않는 첫 자리를 고른다.
 *  - 667×320 처럼 무대가 작아 상단이 HUD 로 꽉 차 있어도 말풍선이 목표 배지·'다시'·'기본 배치' 뒤로 들어가지 않는다.
 *  - 모든 후보가 HUD·크루 몸과 겹치면 null 을 돌려준다 — 부르는 쪽은 말풍선을 생략하고 상단 부탁 카드로 내용을 보여 준다.
 *    (라운드10: 꽃집뿐 아니라 음악실·화실·농장까지 같은 검사를 적용)
 */
export interface BubbleRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function placeCrewBubble(
  sx: number,
  tailY: number,
  body: BubbleRect,
  vw: number,
  vh: number,
  w: number,
  h: number,
  avoid: ReadonlyArray<BubbleRect>,
): { left: number; top: number } | null {
  const M = 4; // 무대 가장자리 여백
  const GAP = 3; // HUD·크루와 띄울 최소 간격
  const clamp = (left: number, top: number) => ({
    left: Math.max(M, Math.min(Math.max(M, vw - w - M), left)),
    top: Math.max(M, Math.min(Math.max(M, vh - h - M), top)),
  });
  const overlaps = (a: { left: number; top: number }, o: BubbleRect, gap: number) =>
    !(a.left + w <= o.left - gap || a.left >= o.left + o.width + gap || a.top + h <= o.top - gap || a.top >= o.top + o.height + gap);
  const hit = (r: { left: number; top: number }) => overlaps(r, body, GAP) || avoid.some((o) => overlaps(r, o, GAP));
  // 말풍선 가로 범위와 겹치는 위쪽 HUD 의 가장 아래 끝
  const belowHudTop = () => {
    const l = sx - w / 2;
    let bottom = 0;
    for (const o of avoid) {
      if (l + w <= o.left || l >= o.left + o.width) continue;
      bottom = Math.max(bottom, o.top + o.height);
    }
    return bottom ? bottom + 6 : body.top - 8 - h;
  };
  // 왼쪽 HUD(도구 막대·목표 배지)가 차지하는 맨 아래 끝 — 크루 왼쪽 위·중간 자리의 기준
  const leftHudBottom = () => {
    let bottom = 0;
    for (const o of avoid) {
      if (o.left >= body.left) continue;
      if (o.top >= body.top) continue;
      bottom = Math.max(bottom, o.top + o.height);
    }
    return bottom;
  };
  const lhb = leftHudBottom();
  const candidates = [
    { left: sx - w / 2, top: tailY - h }, // 1) 크루 머리 위 가운데(기본)
    { left: body.left + body.width + 8, top: body.top - 2 }, // 2) 크루 오른쪽
    { left: body.left - 8 - w, top: body.top - 2 }, // 3) 크루 왼쪽
    { left: body.left - 8 - w, top: lhb + 6 }, // 4) 크루 왼쪽 위(왼쪽 HUD 바로 아래)
    { left: body.left + body.width + 8, top: body.top + h * 0.35 }, // 5) 크루 오른쪽 아래
    { left: body.left - 8 - w, top: body.top + h * 0.35 }, // 6) 크루 왼쪽 아래
    { left: sx - w / 2, top: belowHudTop() }, // 7) 위쪽 HUD 아래 가운데
    { left: body.left + body.width + 8, top: lhb + 6 }, // 8) 크루 오른쪽 위(왼쪽 HUD 바로 아래)
    { left: sx - w / 2, top: body.top + body.height + 8 }, // 9) 크루 아래
  ];
  for (const c of candidates) {
    const r = clamp(c.left, c.top);
    if (!hit(r)) return r;
  }
  return null;
}
