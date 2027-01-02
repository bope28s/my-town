#!/usr/bin/env python3
"""v2.4 클레이 에셋 교체 — 우리 집 3D 클레이 PNG 3종 가공.

asset-src/raw/home-{exterior,bed,desk}.png (images CLI 원본 · 평평한 중회색 #8E8E8E 스튜디오 배경)
 → public/assets/img/home-exterior.png      (우리 집 외관 · 최대 560)
 → public/assets/furniture/home-bed.png     (실내 침대 · 최대 300)
 → public/assets/furniture/home-desk.png    (실내 책상 · 최대 300)

검수용 프리뷰(짙은 배경 #222222 · 마젠타)를 tmp-qa/v2-4-clay/ 에 남긴다.
사용: python3 scripts/v2-4_clay_assets.py
"""
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from process_assets import ROOT, OUT, RAW, save_png  # noqa: E402
from process_assets_stage2 import remove_bg_flat  # noqa: E402
from process_assets_redesign import cut_gray_studio  # noqa: E402

QA = os.path.join(ROOT, "tmp-qa", "v2-4-clay")


def raw(name: str) -> Image.Image:
    return Image.open(os.path.join(RAW, name + ".png")).convert("RGBA")


def preview(im: Image.Image, name: str) -> None:
    os.makedirs(QA, exist_ok=True)
    for label, color in (("dark", (34, 34, 34, 255)), ("magenta", (255, 0, 255, 255))):
        bg = Image.new("RGBA", im.size, color)
        bg.alpha_composite(im)
        bg.convert("RGB").save(os.path.join(QA, f"{name}-{label}.png"))


def alpha_stats(im: Image.Image) -> str:
    a = np.asarray(im.convert("RGBA"))[..., 3]
    semi = int(((a > 0) & (a < 255)).sum())
    solid = int((a == 255).sum())
    return f"size={im.size} solid={solid} semi={semi}"


def build_exterior() -> None:
    im = cut_gray_studio(raw("home-exterior"))
    dst = os.path.join(OUT, "img", "home-exterior.png")
    save_png(im, dst, 560, crop=True)
    out = Image.open(dst).convert("RGBA")
    preview(out, "home-exterior")
    print("  exterior", alpha_stats(out))


def build_furniture(name: str, raw_key: str) -> None:
    im = remove_bg_flat(raw(raw_key), t_main=26)
    dst = os.path.join(OUT, "furniture", f"{name}.png")
    save_png(im, dst, 300, crop=True)
    out = Image.open(dst).convert("RGBA")
    preview(out, name)
    print(" ", name, alpha_stats(out))


def main() -> None:
    build_exterior()
    build_furniture("home-bed", "home-bed")
    build_furniture("home-desk", "home-desk")


if __name__ == "__main__":
    main()
