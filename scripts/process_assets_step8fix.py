#!/usr/bin/env python3
"""v3 8+9단계 시안 피드백 수정 — 농부 텃밭 성장 0~2단계(씨앗 · 새싹 · 꽃) 원본 이미지를 게임 에셋으로 가공한다.

 - farmer-stage-seed    : 씨앗 흙더미 단일 오브젝트(gray #8E8E8E) remove_bg_flat → farmer/stage-seed.png (220)
 - farmer-stage-sprout  : 두 잎 새싹 단일 오브젝트(gray #8E8E8E) remove_bg_flat → farmer/stage-sprout.png (260)
 - farmer-stage-flowers : 꽃 6종 3×2 시트(gray #8E8E8E) remove_bg_flat → farmer/stage-flower-{strawberry,carrot,tomato,corn,herb,sunflower}.png (260)

실행: python3 scripts/process_assets_step8fix.py [seed|sprout|flowers]
"""
import os
import sys

from process_assets import save_png, src, OUT, RAW  # noqa: E402
from process_assets_stage2 import remove_bg_flat, grid_cells  # noqa: E402

FLOWER_IDS = ["strawberry", "carrot", "tomato", "corn", "herb", "sunflower"]


def raw_exists(key):
    return os.path.exists(os.path.join(RAW, key + ".png"))


def build_seed():
    if not raw_exists("farmer-stage-seed"):
        print("skip missing farmer-stage-seed")
        return
    im = remove_bg_flat(src("farmer-stage-seed"), t_main=22)
    save_png(im, os.path.join(OUT, "farmer", "stage-seed.png"), 220)


def build_sprout():
    if not raw_exists("farmer-stage-sprout"):
        print("skip missing farmer-stage-sprout")
        return
    im = remove_bg_flat(src("farmer-stage-sprout"), t_main=22)
    save_png(im, os.path.join(OUT, "farmer", "stage-sprout.png"), 260)


def build_flowers():
    if not raw_exists("farmer-stage-flowers"):
        print("skip missing farmer-stage-flowers")
        return
    im = remove_bg_flat(src("farmer-stage-flowers"), t_main=22)
    for cell, cid in zip(grid_cells(im, 3, 2), FLOWER_IDS):
        save_png(cell, os.path.join(OUT, "farmer", f"stage-flower-{cid}.png"), 260)


if __name__ == "__main__":
    groups = sys.argv[1:] or ["seed", "sprout", "flowers"]
    if "seed" in groups:
        build_seed()
    if "sprout" in groups:
        build_sprout()
    if "flowers" in groups:
        build_flowers()
    print("done")
