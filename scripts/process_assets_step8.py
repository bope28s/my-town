#!/usr/bin/env python3
"""v3 8단계 — 작곡가(별빛 음악실) 원본 이미지를 게임 에셋으로 가공한다.

 - building-composer : remove_bg_building(크림 스튜디오 3차 곡면 누끼) → public/assets/img/shop-composer.png (최대 560)
 - shop-iso-composer : 2×2 아이소메트릭 시트(gray #8E8E8E) remove_bg_flat → furniture/{piano,music_shelf,composing_desk,gramophone}.png (300)
 - room-composer-v2  : room-composer-v2.png(room-artist-v2 구도 편집본, 1005×655) → room/room-composer.jpg
 - stage-composer    : stage-composer.png → img/stage-composer.jpg

실행: python3 scripts/process_assets_step8.py [building|furniture|room|stage]
"""
import os
import sys

from process_assets import save_png, save_jpg, src, OUT, RAW  # noqa: E402
from process_assets_stage2 import remove_bg_building, remove_bg_flat, grid_cells  # noqa: E402


def raw_exists(key):
    return os.path.exists(os.path.join(RAW, key + ".png"))


def build_building():
    if not raw_exists("building-composer"):
        print("skip missing building-composer")
        return
    save_png(remove_bg_building(src("building-composer")), os.path.join(OUT, "img", "shop-composer.png"), 560)


def build_furniture():
    if not raw_exists("shop-iso-composer"):
        print("skip missing shop-iso-composer")
        return
    # 중성 회색(#8E8E8E) 단색 배경 + 바닥 그림자 없음 → 크림색 가구도 안쪽이 파이지 않게 거리 기반 플러드필
    im = remove_bg_flat(src("shop-iso-composer"), t_main=26)
    ids = ["piano", "music_shelf", "composing_desk", "gramophone"]
    for cell, item_id in zip(grid_cells(im, 2, 2), ids):
        save_png(cell, os.path.join(OUT, "furniture", f"{item_id}.png"), 300)


def build_room():
    key = "room-composer-v2" if raw_exists("room-composer-v2") else "room-composer"
    if not raw_exists(key):
        print("skip missing room-composer")
        return
    save_jpg(src(key), os.path.join(OUT, "room", "room-composer.jpg"), quality=88)


def build_stage():
    if not raw_exists("stage-composer"):
        print("skip missing stage-composer")
        return
    save_jpg(src("stage-composer"), os.path.join(OUT, "img", "stage-composer.jpg"), quality=82)


if __name__ == "__main__":
    groups = sys.argv[1:] or ["building", "furniture", "room", "stage"]
    if "building" in groups:
        build_building()
    if "furniture" in groups:
        build_furniture()
    if "room" in groups:
        build_room()
    if "stage" in groups:
        build_stage()
    print("done")
