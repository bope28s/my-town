import { describe, expect, it } from 'vitest';
import {
  addPlacement,
  checkInvariants,
  createInitialGame,
  footprintOf,
  rotatePlacement,
  movePlacement,
  unlockItem,
} from '../src/domain/logic';
import { ITEM_BY_ID } from '../src/data/catalog';
import { itemArtPath, itemHasBackArt, ITEM_BACK_IDS } from '../src/render/items';
import { DISH_SHAPES, DISH_COLORS } from '../src/data/baker';
import type { ResidentAppearance } from '../src/domain/types';

const APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'bob',
  hairColor: '#8A5E45',
  outfitStyle: 'dress',
  outfitColor: '#E8B6B5',
};

function base() {
  return createInitialGame(1, '마을', 'baker', '하늘', APP, 1000);
}

const SEATS = ['chair_pink', 'chair_mint', 'stool', 'sofa', 'bench'];

describe('v0.3.1 앉는 가구 4방향 회전', () => {
  it('앉는 가구 5종은 회전 가능하고 원형 테이블은 그대로 회전 불가다', () => {
    for (const id of SEATS) {
      expect(ITEM_BY_ID[id], id).toBeTruthy();
      expect(ITEM_BY_ID[id].rotatable, id).toBe(true);
    }
    expect(ITEM_BY_ID.table_round.rotatable).toBe(false);
    // 기존 회전 가구 호환
    expect(ITEM_BY_ID.dough_table.rotatable).toBe(true);
    expect(ITEM_BY_ID.table_long.rotatable).toBe(true);
  });

  it('0·90도는 앞모습, 180·270도는 뒷모습 에셋을 고른다 (나머지 가구는 항상 앞모습)', () => {
    for (const id of SEATS) {
      expect(itemHasBackArt(id), id).toBe(true);
      expect(itemArtPath(id, 0)).toBe(`furniture/${id}.png`);
      expect(itemArtPath(id, 90)).toBe(`furniture/${id}.png`);
      expect(itemArtPath(id, 180)).toBe(`furniture/${id}_back.png`);
      expect(itemArtPath(id, 270)).toBe(`furniture/${id}_back.png`);
    }
    expect([...ITEM_BACK_IDS].sort()).toEqual([...SEATS].sort());
    // 앉는 가구가 아닌 회전 가구는 뒷모습 에셋 없이 기존처럼 좌우 반전
    expect(itemHasBackArt('dough_table')).toBe(false);
    expect(itemArtPath('dough_table', 180)).toBe('furniture/dough_table.png');
    expect(itemArtPath('dough_table', 270)).toBe('furniture/dough_table.png');
    expect(itemHasBackArt('table_round')).toBe(false);
    expect(itemHasBackArt('plant_monstera')).toBe(false);
  });

  it('의자 회전은 0→90→180→270→0 으로 네 방향을 돈다', () => {
    const g = base();
    // 기본 배치: table_round (7,2) 옆 (8,2)의 분홍 의자
    const chair = g.placements.find((p) => p.itemId === 'chair_pink' && p.x === 8 && p.y === 2)!;
    expect(chair).toBeTruthy();
    expect(chair.rotation).toBe(0);
    let d = g;
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      const res = rotatePlacement(d, chair.placementId);
      expect(res.ok).toBe(true);
      d = res.data;
      seen.push(d.placements.find((p) => p.placementId === chair.placementId)!.rotation);
    }
    expect(seen).toEqual([90, 180, 270, 0]);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('테이블을 사이에 두고 두 의자가 서로 마주 보게(0도와 180도) 놓을 수 있다', () => {
    let g = base();
    const bid = g.buildings[0].id;
    // (3,2) 빈 칸에 분홍 의자(0도 = ↘)를 놓고, 테이블을 사이에 두고 반대쪽(5,2)에 180도(↖) 의자
    const left = addPlacement(g, bid, 'chair_pink', 3, 2, 0, 'floor');
    expect(left.ok).toBe(true);
    g = left.data;
    // 테이블(4,2) 추가 — chair_pink 가 기본 배치에 없는 자리라 충돌 없음
    const table = addPlacement(g, bid, 'table_round', 4, 2, 0, 'floor');
    expect(table.ok).toBe(true);
    g = table.data;
    const right = addPlacement(g, bid, 'chair_pink', 5, 2, 180, 'floor');
    expect(right.ok).toBe(true);
    g = right.data;
    const a = g.placements.find((p) => p.placementId === left.placement!.placementId)!;
    const b = g.placements.find((p) => p.placementId === right.placement!.placementId)!;
    // 0도(↘)와 180도(↖)는 서로 마주 보는 짝
    expect(((a.rotation + 180) % 360)).toBe(b.rotation);
    expect(itemArtPath(a.itemId!, a.rotation)).toBe('furniture/chair_pink.png');
    expect(itemArtPath(b.itemId!, b.rotation)).toBe('furniture/chair_pink_back.png');
    expect(checkInvariants(g)).toEqual([]);
  });

  it('예전 저장 데이터(0·90도)와 새 4방향(180·270도) 모두 그대로 불러와 회전·이동된다', () => {
    let g = base();
    const bid = g.buildings[0].id;
    g = unlockItem(g, 'sofa').data;
    g = unlockItem(g, 'bench').data;
    g = unlockItem(g, 'stool').data;
    // 2×1 소파: 90도 회전 시 세로(1×2) footprint, 180도는 가로 유지 + 뒷모습
    const sofaAdd = addPlacement(g, bid, 'sofa', 2, 3, 90, 'floor');
    expect(sofaAdd.ok).toBe(true);
    const sofa = sofaAdd.placement!;
    expect(footprintOf(ITEM_BY_ID.sofa, sofa.x, sofa.y, 90)).toMatchObject({ w: 1, h: 2 });
    expect(footprintOf(ITEM_BY_ID.sofa, sofa.x, sofa.y, 180)).toMatchObject({ w: 2, h: 1 });
    expect(footprintOf(ITEM_BY_ID.sofa, sofa.x, sofa.y, 270)).toMatchObject({ w: 1, h: 2 });
    let d = sofaAdd.data;
    const r180 = rotatePlacement(d, sofa.placementId);
    expect(r180.ok).toBe(true);
    d = r180.data;
    expect(d.placements.find((p) => p.placementId === sofa.placementId)!.rotation).toBe(180);
    const moved = movePlacement(d, sofa.placementId, 2, 4, 180);
    expect(moved.ok).toBe(true);
    const pl = moved.data.placements.find((p) => p.placementId === sofa.placementId)!;
    expect(pl.rotation).toBe(180);
    expect(itemArtPath(pl.itemId!, pl.rotation)).toBe('furniture/sofa_back.png');
    expect(checkInvariants(moved.data)).toEqual([]);
    // 벤치도 0→90→180→270 으로 네 방향 회전
    const bench = addPlacement(moved.data, bid, 'bench', 3, 2, 0, 'floor');
    expect(bench.ok).toBe(true);
    const bpid = bench.placement!.placementId;
    const r1 = rotatePlacement(bench.data, bpid);
    expect(r1.ok).toBe(true);
    const r2 = rotatePlacement(r1.data, bpid);
    expect(r2.ok).toBe(true);
    expect(r2.data.placements.find((p) => p.placementId === bpid)!.rotation).toBe(180);
    expect(itemArtPath('bench', 180)).toBe('furniture/bench_back.png');
    // 1×1 스툴은 자리 그대로 네 방향
    const stool = addPlacement(r2.data, bid, 'stool', 8, 4, 0, 'floor');
    expect(stool.ok).toBe(true);
    let sd = stool.data;
    for (let i = 0; i < 4; i++) {
      const rr = rotatePlacement(sd, stool.placement!.placementId);
      expect(rr.ok).toBe(true);
      sd = rr.data;
    }
    expect(sd.placements.find((p) => p.placementId === stool.placement!.placementId)!.rotation).toBe(0);
    expect(checkInvariants(sd)).toEqual([]);
  });

  it('그릇 4종 모양·색 선택지는 그대로 유지된다', () => {
    expect(DISH_SHAPES.map((d) => d.id)).toEqual(['round', 'lace', 'wood', 'tray']);
    expect(DISH_COLORS).toHaveLength(5);
  });
});
