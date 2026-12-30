#!/usr/bin/env python3
"""신규 직업 ① 별지기(별빛 천문대) 원본 이미지를 게임 에셋으로 가공한다.

 - building-stargazer : 평평한 중성 회색(#8E8E8E) 스튜디오 원본 → cut_gray_studio → public/assets/img/shop-stargazer.png (최대 560)
 - shop-iso-stargazer : 2×2 아이소메트릭 시트(gray #8E8E8E) remove_bg_flat → furniture/{telescope,starchart_desk,star_shelf,celestial_globe}.png (300)
 - room-stargazer     : room-shell.jpg 구도 유지본(1005×655) → room/room-stargazer.jpg
 - stage-stargazer    : stage-stargazer.png → img/stage-stargazer.jpg
 - vessel-jar / vessel-mobile / vessel-lantern → stargazer/vessel-{jar,mobile,lantern}.png (최대 440)
 - charm-sheet        : 2×2 시트 → stargazer/charm-{moon,star,cloud,comet}.png (160)

실행: python3 scripts/process_assets_stargazer.py [building|furniture|room|stage|vessels|charms]
"""
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from process_assets import save_png, save_jpg, src, OUT, RAW  # noqa: E402
from process_assets_stage2 import remove_bg_flat, grid_cells  # noqa: E402
from process_assets_redesign import cut_gray_studio  # noqa: E402


def raw_exists(key):
    return os.path.exists(os.path.join(RAW, key + ".png"))


def build_building():
    if not raw_exists("building-stargazer"):
        print("skip missing building-stargazer")
        return
    im = cut_gray_studio(src("building-stargazer"))
    save_png(im, os.path.join(OUT, "img", "shop-stargazer.png"), 560)


def build_furniture():
    if not raw_exists("shop-iso-stargazer"):
        print("skip missing shop-iso-stargazer")
        return
    im = remove_bg_flat(src("shop-iso-stargazer"), t_main=26)
    ids = ["telescope", "starchart_desk", "star_shelf", "celestial_globe"]
    for cell, item_id in zip(grid_cells(im, 2, 2), ids):
        save_png(cell, os.path.join(OUT, "furniture", f"{item_id}.png"), 300)


def build_room():
    if not raw_exists("room-stargazer"):
        print("skip missing room-stargazer")
        return
    im = src("room-stargazer").resize((1005, 655), Image.LANCZOS) if src("room-stargazer").size != (1005, 655) else src("room-stargazer")
    save_jpg(im, os.path.join(OUT, "room", "room-stargazer.jpg"), quality=88)


def build_stage():
    if not raw_exists("stage-stargazer"):
        print("skip missing stage-stargazer")
        return
    save_jpg(src("stage-stargazer"), os.path.join(OUT, "img", "stage-stargazer.jpg"), quality=82)


def build_vessels():
    for vid in ("jar", "mobile", "lantern"):
        key = f"vessel-{vid}"
        if not raw_exists(key):
            print("skip missing", key)
            continue
        im = remove_bg_flat(src(key), t_main=24)
        save_png(im, os.path.join(OUT, "stargazer", f"vessel-{vid}.png"), 440)


def build_charms():
    if not raw_exists("charm-sheet"):
        print("skip missing charm-sheet")
        return
    im = remove_bg_flat(src("charm-sheet"), t_main=24)
    ids = ["moon", "star", "cloud", "comet"]
    for cell, cid in zip(grid_cells(im, 2, 2), ids):
        save_png(cell, os.path.join(OUT, "stargazer", f"charm-{cid}.png"), 160)


if __name__ == "__main__":
    groups = sys.argv[1:] or ["building", "furniture", "room", "stage", "vessels", "charms"]
    if "building" in groups:
        build_building()
    if "furniture" in groups:
        build_furniture()
    if "room" in groups:
        build_room()
    if "stage" in groups:
        build_stage()
    if "vessels" in groups:
        build_vessels()
    if "charms" in groups:
        build_charms()
    print("done")
