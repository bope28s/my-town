#!/usr/bin/env python3
"""v3 6단계 — 예술가(화실) 원본 이미지를 게임 에셋으로 가공한다.

 - building-artist : remove_bg_building(크림 스튜디오 3차 곡면 누끼) → public/assets/img/shop-artist.png (최대 560)
 - shop-iso-artist : 2×2 아이소메트릭 시트(gray #8E8E8E) remove_bg_flat → furniture/{easel,paint_shelf,art_table,paint_cart}.png (300)
 - artist-stamps   : 3×1 스탬프 시트(gray #8E8E8E) remove_bg_flat → artist/stamp-{star,leaf,sparkle}.png (220)
 - room-artist     : room-artist-v2.png(room-fashion 구도 편집본, 1005×655) → room/room-artist.jpg
 - stage-artist    : stage-artist.png → img/stage-artist.jpg

실행: python3 scripts/process_assets_step6.py [building|furniture|stamps|room|stage]
"""
import os
import sys

from process_assets import save_png, save_jpg, src, OUT, RAW  # noqa: E402
from process_assets_stage2 import remove_bg_building, remove_bg_flat, grid_cells  # noqa: E402


def raw_exists(key):
    return os.path.exists(os.path.join(RAW, key + ".png"))


def build_building():
    if not raw_exists("building-artist"):
        print("skip missing building-artist")
        return
    save_png(remove_bg_building(src("building-artist")), os.path.join(OUT, "img", "shop-artist.png"), 560)


def build_furniture():
    if not raw_exists("shop-iso-artist"):
        print("skip missing shop-iso-artist")
        return
    # 중성 회색(#8E8E8E) 단색 배경 + 바닥 그림자 없음 → 크림색 가구도 안쪽이 파이지 않게 거리 기반 플러드필
    im = remove_bg_flat(src("shop-iso-artist"), t_main=26)
    ids = ["easel", "paint_shelf", "art_table", "paint_cart"]
    for cell, item_id in zip(grid_cells(im, 2, 2), ids):
        save_png(cell, os.path.join(OUT, "furniture", f"{item_id}.png"), 300)


def build_stamps():
    if not raw_exists("artist-stamps"):
        print("skip missing artist-stamps")
        return
    im = remove_bg_flat(src("artist-stamps"), t_main=22)
    ids = ["star", "leaf", "sparkle"]
    for cell, sid in zip(grid_cells(im, 3, 1), ids):
        save_png(cell, os.path.join(OUT, "artist", f"stamp-{sid}.png"), 220)


def build_room():
    key = "room-artist-v2" if raw_exists("room-artist-v2") else "room-artist"
    if not raw_exists(key):
        print("skip missing room-artist")
        return
    save_jpg(src(key), os.path.join(OUT, "room", "room-artist.jpg"), quality=88)


def build_stage():
    if not raw_exists("stage-artist"):
        print("skip missing stage-artist")
        return
    save_jpg(src("stage-artist"), os.path.join(OUT, "img", "stage-artist.jpg"), quality=82)


if __name__ == "__main__":
    groups = sys.argv[1:] or ["building", "furniture", "stamps", "room", "stage"]
    if "building" in groups:
        build_building()
    if "furniture" in groups:
        build_furniture()
    if "stamps" in groups:
        build_stamps()
    if "room" in groups:
        build_room()
    if "stage" in groups:
        build_stage()
    print("done")
