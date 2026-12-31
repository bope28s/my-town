/**
 * 라운드11 1차 — 실내 가구 회전·탁자 소품 접지 · 검수 리포트 P1/P2 반영 · 마을 지도 좌우 확장.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ITEM_BY_ID, ITEM_CATALOG, TABLETOP_HOST_IDS } from '../src/data/catalog';
import { footprintOf } from '../src/domain/logic';
import {
  floorSpriteMetrics,
  gridLowerEdgeYAtCenterX,
  gridRegionRect,
  type IsoGrid,
} from '../src/domain/interiorMetrics';
import { propArtTrim, surfaceTopPoint, surfaceTopUV, tabletopPropGround, type HostSpriteBox } from '../src/domain/tabletop';
import { PLOT_LAYOUT, PLAZA, PLAZA_WALK, PLAYER_HOME, TOTO_PATH, VILLAGE_BG_TOP, VILLAGE_H, VILLAGE_SHIFT_X, VILLAGE_W } from '../src/data/npc';
import { BRIDGE_RECT, STREAM_POINTS } from '../src/domain/villageTerrain';
import { GROWTH_SCENERY } from '../src/domain/villageGrowth';
import { SHOP_FOOTPRINT } from '../src/render/village';

const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p)).toString('utf8');
/** InteriorScene.ROOM 과 같은 실내 아이소메트릭 격자 (9×5칸, 2:1) */
const ROOM: IsoGrid = { ORIGIN_X: 448, ORIGIN_Y: 194.5, U_X: 45.889, U_Y: 22.944, V_X: -82.6, V_Y: 41.3 };

describe('라운드11 — 실내 가구 회전: 크기 고정 · 칸 정중앙 접지', () => {
  it('회전(0/90/180/270)해도 가구 스프라이트 크기가 똑같다 — 기준 높이를 원래 칸(item.size)으로 정한다', () => {
    let checked = 0;
    for (const item of ITEM_CATALOG) {
      if (item.layer !== 'object' || !item.rotatable) continue;
      if (item.size.w === 0 || item.size.h === 0) continue;
      const aspect = 1.1;
      const m0 = floorSpriteMetrics(ROOM, item, 2, 2, footprintOf(item, 2, 2, 0), aspect);
      for (const rot of [90, 180, 270] as const) {
        const m = floorSpriteMetrics(ROOM, item, 2, 2, footprintOf(item, 2, 2, rot), aspect);
        expect(m.w, `${item.id}@${rot}`).toBeCloseTo(m0.w, 6);
        expect(m.h, `${item.id}@${rot}`).toBeCloseTo(m0.h, 6);
      }
      // 기준 높이: 118 + (원래 가로칸-1)×15 + (원래 세로칸-1)×20 — 2×1 가구는 133, 1×1 은 118
      expect(m0.h, item.id).toBeCloseTo(118 + (item.size.w - 1) * 15 + (item.size.h - 1) * 20, 6);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('발밑 접지점은 칸 영역 가로 정중앙 바로 아래(아래 경계) + 4px — 90°로 돌린 1×2 칸에서도 칸 밖으로 삐져나가지 않는다', () => {
    for (const item of [ITEM_BY_ID.dough_table, ITEM_BY_ID.table_long, ITEM_BY_ID.counter, ITEM_BY_ID.sofa]) {
      for (const rot of [0, 90, 180, 270] as const) {
        const fp = footprintOf(item, 1, 0, rot);
        const m = floorSpriteMetrics(ROOM, item, 1, 0, fp, 1.12);
        expect(m.cx).toBeCloseTo(m.rr.cx, 6);
        const edge = gridLowerEdgeYAtCenterX(ROOM, 1, 0, fp.w, fp.h);
        expect(m.bottom).toBeCloseTo(edge + 4, 6);
        // 접지점은 칸 영역 안(아래 경계 위) — 봉우리(정점)보다 아래로 빠지지 않는다
        expect(m.bottom).toBeLessThanOrEqual(m.rr.bottom + 4 + 1e-6);
      }
      // 90° 회전한 1×2 칸은 0° 2×1 칸보다 길게 기운 대각선 — 접지점은 0° 의 앞 정점보다 위(덜 내려간)에 선다
      const b0 = floorSpriteMetrics(ROOM, item, 1, 0, footprintOf(item, 1, 0, 0), 1.12);
      const b90 = floorSpriteMetrics(ROOM, item, 1, 0, footprintOf(item, 1, 0, 90), 1.12);
      expect(b90.bottom).toBeLessThan(b0.bottom + 20); // 90° 에서 칸 맨 아래 정점(최대 +41)까지 끌려 내려가지 않는다
      expect(Math.abs(b90.bottom - (b0.bottom))).toBeLessThan(25);
    }
    // 1×1 칸(의자)은 마름모 정중앙 아래 — 앞 정점(rr.bottom)보다 9px 위
    const chair = ITEM_BY_ID.chair_pink;
    const cm = floorSpriteMetrics(ROOM, chair, 2, 2, footprintOf(chair, 2, 2, 0), 273 / 300);
    expect(cm.rr.bottom - cm.bottom).toBeCloseTo(5.18, 1);
    expect(cm.bottom).toBeLessThan(cm.rr.bottom);
    expect(Number.isFinite(cm.cx) && Number.isFinite(cm.bottom)).toBe(true);
  });

  it('호스트(탁자) 상자도 같은 itemMetrics 를 써서, 90°로 돌린 받침 가구의 상판 좌표가 좌우 반전돼도 어긋나지 않는다', () => {
    for (const hostId of TABLETOP_HOST_IDS) {
      const host = ITEM_BY_ID[hostId];
      if (!host.rotatable) continue;
      const m0 = floorSpriteMetrics(ROOM, host, 3, 1, footprintOf(host, 3, 1, 0), 1);
      const m90 = floorSpriteMetrics(ROOM, host, 3, 1, footprintOf(host, 3, 1, 90), 1);
      const box0: HostSpriteBox = { cx: m0.cx, bottom: m0.bottom, w: m0.w, h: m0.h, flipped: false };
      const box90: HostSpriteBox = { cx: m90.cx, bottom: m90.bottom, w: m90.w, h: m90.h, flipped: true };
      // 회전해도 상자 크기는 같다 (상판 비율 좌표가 그대로 유효)
      expect(box90.w).toBeCloseTo(box0.w, 6);
      expect(box90.h).toBeCloseTo(box0.h, 6);
      const st = host.surfaceTop!;
      const s = st.slots[0];
      const p0 = surfaceTopPoint(st, box0, s.u, s.v);
      const p90 = surfaceTopPoint(st, box90, s.u, s.v);
      // 좌우 반전: 상자 중심 기준 거울
      expect(p90.x).toBeCloseTo(2 * box90.cx - surfaceTopPoint(st, { ...box90, flipped: false }, s.u, s.v).x, 6);
      expect(p90.x).toBeGreaterThanOrEqual(box90.cx - box90.w / 2);
      expect(p90.x).toBeLessThanOrEqual(box90.cx + box90.w / 2);
      const back = surfaceTopUV(st, box90, p90.x, p90.y);
      expect(back.u).toBeCloseTo(s.u, 6);
      expect(back.v).toBeCloseTo(s.v, 6);
      expect(p0.x).toBeGreaterThanOrEqual(box0.cx - box0.w / 2);
      expect(p0.x).toBeLessThanOrEqual(box0.cx + box0.w / 2);
    }
  });
});

describe('라운드11 — 탁자 위 소품 접지(그림자 정중앙에 딱 붙게)', () => {
  /** 가짜 캔버스 — 알파 배열로 불투명 영역을 흉내 낸다 */
  const fakeCanvas = (W: number, H: number, opaque: (x: number, y: number) => boolean): HTMLCanvasElement => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data[(y * W + x) * 4 + 3] = opaque(x, y) ? 255 : 0;
    return { width: W, height: H, getContext: () => ({ getImageData: () => ({ data }) }) } as unknown as HTMLCanvasElement;
  };

  it('소품 PNG 아래 투명 여백과 가로 중심을 재어, 보이는 밑바닥 가운데가 자리 점(pos)에 닿도록 내려 그린다', () => {
    // 10×10 캔버스: 불투명 영역 x 1..8, y 1..6  → 가로 중심 0.5, 아래 여백 (10-1-6)/10 = 0.3
    const c = fakeCanvas(10, 10, (x, y) => x >= 1 && x <= 8 && y >= 1 && y <= 6);
    const trim = propArtTrim(c);
    expect(trim.cx).toBeCloseTo((1 + 8 + 1) / 2 / 10, 6);
    expect(trim.padBottom).toBeCloseTo(0.3, 6);
    const size = { w: 40, h: 60 };
    const g = tabletopPropGround(trim, size);
    expect(g.dx).toBeCloseTo(-(trim.cx - 0.5) * size.w, 6);
    expect(g.dy).toBeCloseTo(0.3 * 60, 6);
    // 스프라이트(anchor 0.5, 1)를 (pos.x+dx, pos.y+dy) 에 그리면 보이는 밑바닥 y = pos.y, 가로 중심 = pos.x
    const pos = { x: 100, y: 200 };
    const spriteBottomCenterY = pos.y + g.dy - trim.padBottom * size.h;
    const spriteVisibleCenterX = pos.x + g.dx + (trim.cx - 0.5) * size.w;
    expect(spriteBottomCenterY).toBeCloseTo(pos.y, 6);
    expect(spriteVisibleCenterX).toBeCloseTo(pos.x, 6);
    // 같은 캔버스는 한 번만 잰다(캐시)
    expect(propArtTrim(c)).toBe(trim);
  });

  it('InteriorScene: 소품 그림자 타원을 pos.y + 0.5 로 올리고 propArtTrim/tabletopPropGround 로 밑바닥을 맞춘다', () => {
    const scene = read('src/pixi/InteriorScene.tsx');
    expect(scene).not.toContain('shadow.position.set(pos.x, pos.y + 1.5);');
    expect(scene).toContain('shadow.position.set(pos.x, pos.y + 0.5);');
    expect(scene).toContain('tabletopPropGround(propArtTrim(canvas), size)');
    expect(scene).toContain("import { floorSpriteMetrics } from '../domain/interiorMetrics';");
  });
});

describe('라운드11 — 검수 리포트 P1/P2 반영', () => {
  const artist = read('src/screens/ArtistScreen.tsx');

  it('P1-2: 도자기 조건(물레·유약·굽기 결과)이 있으면 빠른 완성이 물레 도자기로 만들고, 못 채운 조건이 있으면 완성 창을 열지 않고 남은 조건을 안내한다', () => {
    // 4차 개편 — 빠른 완성은 조건에 도자기 키가 있으면 도자기 트랙으로 전환해 completeArtistV2 로 채운다
    expect(artist).toContain("['pottery_form', 'glaze', 'glaze2', 'glazeStyle', 'shape', 'fired', 'pottery_pattern', 'clay'].includes(c.key)");
    expect(artist).toContain('completeArtistV2(conditions)');
    expect(artist).toContain('거의 다 됐어요!');
    expect(artist).toContain('evaluateArtistOrder(conditions, payload)');
    // 못 채운 조건이 있으면 완성 창을 열지 않고 missing-card 로 남은 조건을 안내한다
    expect(artist).toContain('setMissing(checks.filter((c) => !c.met));');
    // 자유 창작 모드는 주문 검사를 하지 않는다
    expect(artist).toContain('if (isFree) {');
  });

  it('P2-1: 되돌리기 기록을 쌓아 한 번에 되돌리고, 화면·데이터에 오탈자 끍 이 남지 않는다', () => {
    expect(artist).toContain('pushHistory');
    expect(artist).toContain('history.slice(0, -1)');
    // 물레 성형 값(높이·배·입)을 되돌리고 미리보기를 다시 그린다
    expect(artist).toContain('nudgePottery(sl.key');
    expect(artist).toContain("key: 'height' as const");
    expect(artist).toContain('firedOn: revealed');
    // 오탈자 통일 — 화면·데이터에 '끍' 이 남지 않는다
    for (const f of ['src/screens/ArtistScreen.tsx', 'src/data/artist.ts', 'src/render/artist.ts', 'src/domain/types.ts']) {
      expect(read(f).includes('끍'), f).toBe(false);
    }
    expect(read('src/data/artist.ts')).toContain('조각칼로 깎어');
  });

  it('P2-2: 가구·소품을 끌어 놓는 동안 직원·손님 일반 대화 말풍선만 잠시 숨긴다 (배치 안내는 유지)', () => {
    const scene = read('src/pixi/InteriorScene.tsx');
    expect(scene).toContain('hidingTalkBubbles');
    expect(scene).toContain('sp.visible = !hidingTalkBubbles();');
    expect(scene).toContain('b.sprite.visible = !hidingTalkBubbles();');
    // 가드가 스토어 이동 결과로 성공/실패 효과음을 가른다
    expect(read('src/screens/InteriorScreen.tsx')).toContain("sound.play(ok ? 'place' : 'softError');");
    expect(read('src/store/gameStore.ts')).toContain('moveFailText(reason)');
  });
});

describe('라운드11 — 마을 지도 좌우 확장(3040×1900, 16:10)과 10개 부지 고른 재배치', () => {
  it('지도는 3040×1900 규격을 유지한다 — 라운드13 2단계(안 B)에서 배경을 새로 그리며 광장·시냇물·다리·길 좌표를 실측 재배치했다', () => {
    expect(VILLAGE_W).toBe(3040);
    expect(VILLAGE_H).toBe(1600);
    expect(VILLAGE_BG_TOP).toBe(300);
    expect(VILLAGE_SHIFT_X).toBe(320);
    // 라운드13 2단계 최종 좌표 (새 배경 픽셀 실측)
    expect(PLAZA.cx).toBe(1077);
    expect(PLAZA_WALK.cx).toBe(930);
    expect(PLAYER_HOME).toEqual({ x: 1005, y: 905 });
    expect(BRIDGE_RECT).toMatchObject({ x0: 1985, x1: 2325, y0: 505, y1: 695 });
    expect(STREAM_POINTS[0].x).toBe(2453);
    expect(GROWTH_SCENERY.find((g) => g.kind === 'fountain')).toMatchObject({ x: 1040, y: 787 });
    expect(TOTO_PATH[0]).toEqual([1956, -250]);
    expect(TOTO_PATH[TOTO_PATH.length - 1]).toEqual([2500, 522]);
    // 시냇물은 오른쪽 가장자리 초원(2720~3040) 밖 — 동쪽 마당(p4·p8·p10)이 있는 마른 땅으로 흐르지 않는다
    expect(STREAM_POINTS.some((p) => p.x > 2720)).toBe(false);
  });

  it('10개 부지가 위·가운데·아래, 왼쪽·가운데·오른쪽에 고르게 퍼졌다 (위쪽 쏠림 없음)', () => {
    const plots = Object.values(PLOT_LAYOUT);
    expect(plots).toHaveLength(10);
    const top = plots.filter((p) => p.y < 480).length;
    const mid = plots.filter((p) => p.y >= 480 && p.y < 1000).length;
    const bottom = plots.filter((p) => p.y >= 1000).length;
    // 라운드13 2단계: 위쪽 가운데 초원·북동 마당까지 골고루 활용 (위 5 · 가운데 2 · 아래 3)
    expect(top).toBeLessThanOrEqual(5);
    expect(top).toBeGreaterThanOrEqual(4);
    expect(bottom).toBeGreaterThanOrEqual(3);
    expect(mid).toBeGreaterThanOrEqual(2);
    // 예전처럼 맨 위(y≈50)에 여러 채가 몰리지 않는다
    expect(plots.filter((p) => p.y <= 80).length).toBeLessThanOrEqual(1);
    const left = plots.filter((p) => p.x < 900).length;
    const center = plots.filter((p) => p.x >= 900 && p.x < 2100).length;
    const right = plots.filter((p) => p.x >= 2100).length;
    expect(left).toBeGreaterThanOrEqual(2);
    expect(center).toBeGreaterThanOrEqual(3);
    expect(right).toBeGreaterThanOrEqual(3);
    // 무게중심이 지도 한가운데(1520, 800) 근처
    const meanX = plots.reduce((s, p) => s + p.x, 0) / plots.length;
    const meanY = plots.reduce((s, p) => s + p.y, 0) / plots.length;
    expect(Math.abs(meanX - 1520)).toBeLessThan(220);
    // 라운드13 2단계 후속(공터 정중앙 보정): 부지 발밑 기준점이 각 잔디 마당의 중심+40px 로 올라가
    // 무게중심이 800 → 약 630 으로 30px 더 위(지도 배경은 위 300px 여유가 있어 위쪽 쏠림은 없다)
    expect(Math.abs(meanY - 800)).toBeLessThan(190);
    // 지도 밖으로 나가지 않는다
    for (const p of plots) {
      expect(p.x - SHOP_FOOTPRINT.HALF_W, p.id).toBeGreaterThanOrEqual(0);
      expect(p.x + SHOP_FOOTPRINT.HALF_W, p.id).toBeLessThanOrEqual(VILLAGE_W);
      expect(p.y - SHOP_FOOTPRINT.ROOF_TOP, p.id).toBeGreaterThanOrEqual(-VILLAGE_BG_TOP);
      expect(p.y + SHOP_FOOTPRINT.FOOT, p.id).toBeLessThanOrEqual(VILLAGE_H);
    }
  });

  it('마을 배경과 실내 metrics 모듈: 지도 배경은 3040×1900 이고, 확장 배경을 만드는 스크립트가 좌우 연장을 한다', () => {
    const proc = read('scripts/process_assets.py');
    expect(proc).toContain('VILLAGE_BG_SIDE = 320');
    expect(proc).toContain('def extend_village_bg_sides(bg, ext):');
    expect(proc).toContain('bg = extend_village_bg_sides(bg, VILLAGE_BG_SIDE)');
    expect(fs.existsSync(path.resolve(process.cwd(), 'asset-src/backup/village-bg-2400x1900.jpg'))).toBe(true);
    // 라이브 배경 크기(JPEG SOF) 확인 — 3040×1900
    const buf = fs.readFileSync(path.resolve(process.cwd(), 'public/assets/img/village-bg.jpg')) as unknown as { length: number; [i: number]: number; readUInt16BE: (o: number) => number };
    let size: { w: number; h: number } | null = null;
    for (let i = 2; i < buf.length - 9; ) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xc3) {
        size = { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        break;
      }
      i += 2 + len;
    }
    expect(size).toEqual({ w: 3040, h: 1900 });
    expect(gridRegionRect(ROOM, 0, 0, 1, 1).w).toBeCloseTo(45.889 + 82.6, 3);
  });
});
