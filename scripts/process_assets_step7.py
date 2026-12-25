#!/usr/bin/env python3
"""v3 7단계 — 농부(햇살 농장 / 텃밭 온실) 원본 이미지를 게임 에셋으로 가공한다.

 - building-farmer  : remove_bg_building(크림 스튜디오 3차 곡면 누끼) → public/assets/img/shop-farmer.png (최대 560)
 - shop-iso-farmer  : 2×2 아이소메트릭 시트(gray #8E8E8E) remove_bg_flat → furniture/{seed_shelf,sprout_stand,harvest_table,watering_cart}.png (300)
 - farmer-crops     : 3×2 작물 시트(gray #8E8E8E) remove_bg_flat → farmer/crop-{strawberry,carrot,tomato,corn,herb,sunflower}.png (220)
 - farmer-baskets   : 3×1 바구니 시트(gray #8E8E8E) remove_bg_flat → farmer/basket-{wicker,crate,cloth}.png (220)
 - room-farmer-v2   : room-farmer-v2.png(room-artist-v2 구도 편집본, 1005×655) → room/room-farmer.jpg
 - stage-farmer     : stage-farmer.png → img/stage-farmer.jpg
 - acc-straw-hat    : 밀짚모자 시트(gray #8E8E8E) remove_bg_flat → char-v032/acc-straw_hat.png (640)

실행: python3 scripts/process_assets_step7.py [building|furniture|crops|baskets|room|stage|hat]
"""
import os
import sys

from process_assets import save_png, save_jpg, src, OUT, RAW  # noqa: E402
from process_assets_stage2 import remove_bg_building, remove_bg_flat, grid_cells  # noqa: E402


def raw_exists(key):
    return os.path.exists(os.path.join(RAW, key + ".png"))


def build_building():
    if not raw_exists("building-farmer"):
        print("skip missing building-farmer")
        return
    save_png(remove_bg_building(src("building-farmer")), os.path.join(OUT, "img", "shop-farmer.png"), 560)


def build_furniture():
    if not raw_exists("shop-iso-farmer"):
        print("skip missing shop-iso-farmer")
        return
    # 중성 회색(#8E8E8E) 단색 배경 + 바닥 그림자 없음 → 크림색 가구도 안쪽이 파이지 않게 거리 기반 플러드필
    im = remove_bg_flat(src("shop-iso-farmer"), t_main=26)
    ids = ["seed_shelf", "sprout_stand", "harvest_table", "watering_cart"]
    for cell, item_id in zip(grid_cells(im, 2, 2), ids):
        save_png(cell, os.path.join(OUT, "furniture", f"{item_id}.png"), 300)


def build_crops():
    if not raw_exists("farmer-crops"):
        print("skip missing farmer-crops")
        return
    im = remove_bg_flat(src("farmer-crops"), t_main=22)
    ids = ["strawberry", "carrot", "tomato", "corn", "herb", "sunflower"]
    for cell, cid in zip(grid_cells(im, 3, 2), ids):
        save_png(cell, os.path.join(OUT, "farmer", f"crop-{cid}.png"), 220)


def build_baskets():
    if not raw_exists("farmer-baskets"):
        print("skip missing farmer-baskets")
        return
    im = remove_bg_flat(src("farmer-baskets"), t_main=22)
    ids = ["wicker", "crate", "cloth"]
    for cell, bid in zip(grid_cells(im, 3, 1), ids):
        save_png(cell, os.path.join(OUT, "farmer", f"basket-{bid}.png"), 220)


def build_room():
    key = "room-farmer-v2" if raw_exists("room-farmer-v2") else "room-farmer"
    if not raw_exists(key):
        print("skip missing room-farmer")
        return
    save_jpg(src(key), os.path.join(OUT, "room", "room-farmer.jpg"), quality=88)


def build_stage():
    if not raw_exists("stage-farmer"):
        print("skip missing stage-farmer")
        return
    save_jpg(src("stage-farmer"), os.path.join(OUT, "img", "stage-farmer.jpg"), quality=82)


def build_hat():
    if not raw_exists("acc-straw-hat"):
        print("skip missing acc-straw-hat")
        return
    im = remove_bg_flat(src("acc-straw-hat"), t_main=22)
    # 화면 가운데 여백을 잘라내 밀짚모자만 꽉 차게 (액세서리 스프라이트는 가로세로 비율로 크기를 맞춘다)
    bbox = im.split()[3].getbbox()
    if bbox:
        im = im.crop(bbox)
    save_png(im, os.path.join(OUT, "char-v032", "acc-straw_hat.png"), 640)


if __name__ == "__main__":
    groups = sys.argv[1:] or ["building", "furniture", "crops", "baskets", "room", "stage", "hat"]
    if "building" in groups:
        build_building()
    if "furniture" in groups:
        build_furniture()
    if "crops" in groups:
        build_crops()
    if "baskets" in groups:
        build_baskets()
    if "room" in groups:
        build_room()
    if "stage" in groups:
        build_stage()
    if "hat" in groups:
        build_hat()
    print("done")
