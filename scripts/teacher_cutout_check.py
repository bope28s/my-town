#!/usr/bin/env python3
"""신규 직업 ② 교사(무지개 학교) 누끼 검수 게이트.

투명 배경 에셋을 #222222(짙은 회색) · #4F6836(유색 초록) 배경 위에 올려
1~2px 하얀 프린지·배경 잔여물·안쪽 파먹힘을 컨택트 시트 + 수치로 확인한다.

검수 대상: 건물 외관(shop-teacher) · 가구 4종 · 주인공 인형 4종 · 장소 4종 · 소품 스티커 9종

출력: screenshots/teacher/cutout-check-222.png · cutout-check-4f6836.png · cutout-metrics.json · zoom-*.png
실행: python3 scripts/teacher_cutout_check.py
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets")
OUT = os.path.join(ROOT, "screenshots", "teacher")
DARK = (0x22, 0x22, 0x22)
GREEN = (0x4F, 0x68, 0x36)

BUILDING = ("img/shop-teacher.png", "shop-teacher (building)")
FURNITURE = [
    ("furniture/chalkboard.png", "chalkboard"),
    ("furniture/story_shelf.png", "story_shelf"),
    ("furniture/story_desk.png", "story_desk"),
    ("furniture/puppet_stage.png", "puppet_stage"),
]
HEROES = [("teacher/hero-dragon.png", "hero-dragon"), ("teacher/hero-rabbit.png", "hero-rabbit"),
          ("teacher/hero-squirrel.png", "hero-squirrel"), ("teacher/hero-cat.png", "hero-cat")]
PLACES = [("teacher/place-cabin.png", "place-cabin"), ("teacher/place-cloud.png", "place-cloud"),
          ("teacher/place-train.png", "place-train"), ("teacher/place-hill.png", "place-hill")]
STICKERS = [(f"teacher/sticker-{s}.png", f"sticker-{s}") for s in
            ["key", "star", "umbrella", "heart", "letter", "note", "lantern", "flower", "rainbow"]]
ASSETS = [BUILDING] + FURNITURE + HEROES + PLACES + STICKERS


def metrics(path):
    im = Image.open(os.path.join(A, path)).convert("RGBA")
    arr = np.asarray(im).astype(np.float32)
    r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    solid = a >= 128
    empty = a < 128
    edge = solid & (
        np.roll(empty, 1, 0) | np.roll(empty, -1, 0) | np.roll(empty, 1, 1) | np.roll(empty, -1, 1)
    )
    edge[0, :] = edge[-1, :] = edge[:, 0] = edge[:, -1] = False
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = (arr[..., :3].max(2) - arr[..., :3].min(2)) / np.maximum(1, arr[..., :3].max(2))
    edge_n = int(edge.sum())
    white_edge = edge & (lum >= 235) & (sat < 0.12)
    semi = (a >= 20) & (a <= 110)
    total = int(arr.shape[0] * arr.shape[1])
    return {
        "path": path,
        "size": [im.width, im.height],
        "opaqueRatio": round(float((a >= 128).sum()) / total, 4),
        "edgePixels": edge_n,
        "whiteEdgePixels": int(white_edge.sum()),
        "whiteEdgeRatio": round(float(white_edge.sum()) / max(1, edge_n), 4),
        "semiTransparentRatio": round(float(semi.sum()) / total, 4),
        "cornerAlpha": [int(a[0, 0]), int(a[0, -1]), int(a[-1, 0]), int(a[-1, -1])],
    }


def fit(im, w, h):
    im2 = im.copy()
    im2.thumbnail((w, h), Image.LANCZOS)
    return im2


def make_sheet(bg, name):
    """컨택트 시트 — 건물·가구·주인공·장소·스티커를 유색 배경 위에 올린다."""
    W, H = 2060, 1720
    sheet = Image.new("RGB", (W, H), bg)
    dr = ImageDraw.Draw(sheet)
    label_fill = (235, 230, 215) if bg == DARK else (240, 238, 220)
    # 행 1: 건물(크게) + 가구 4종
    b = Image.open(os.path.join(A, BUILDING[0])).convert("RGBA")
    b = fit(b, 520, 640)
    sheet.paste(b, (30 + (520 - b.width) // 2, 20), b)
    dr.text((30, 668), BUILDING[1], fill=label_fill)
    for i, (p, label) in enumerate(FURNITURE):
        im = fit(Image.open(os.path.join(A, p)).convert("RGBA"), 250, 250)
        x = 620 + (i % 2) * 270
        y = 20 + (i // 2) * 300
        sheet.paste(im, (x + (250 - im.width) // 2, y + (250 - im.height) // 2), im)
        dr.text((x, y + 254), label, fill=label_fill)
    # 우측: 스티커 9종 3×3
    for i, (p, label) in enumerate(STICKERS):
        im = fit(Image.open(os.path.join(A, p)).convert("RGBA"), 120, 120)
        x = 1200 + (i % 3) * 140
        y = 20 + (i // 3) * 150
        sheet.paste(im, (x + (120 - im.width) // 2, y + (120 - im.height) // 2), im)
        dr.text((x, y + 122), label.replace("sticker-", ""), fill=label_fill)
    # 행 2: 주인공 4종
    for i, (p, label) in enumerate(HEROES):
        im = fit(Image.open(os.path.join(A, p)).convert("RGBA"), 250, 250)
        x = 30 + i * 260
        y = 720
        sheet.paste(im, (x + (250 - im.width) // 2, y + (250 - im.height) // 2), im)
        dr.text((x, y + 254), label, fill=label_fill)
    # 행 2 우측: 장소 4종 (2×2)
    for i, (p, label) in enumerate(PLACES):
        im = fit(Image.open(os.path.join(A, p)).convert("RGBA"), 230, 230)
        x = 1120 + (i % 2) * 250
        y = 700 + (i // 2) * 280
        sheet.paste(im, (x + (230 - im.width) // 2, y + (230 - im.height) // 2), im)
        dr.text((x, y + 234), label, fill=label_fill)
    # 행 3: 주인공·장소 확대 컷 (가장자리 프린지 확인용 2배)
    for i, (p, label) in enumerate(HEROES[:2] + PLACES[:2]):
        im = Image.open(os.path.join(A, p)).convert("RGBA")
        im = im.resize((im.width * 2, im.height * 2), Image.LANCZOS)
        im = fit(im, 480, 480)
        x = 30 + i * 500
        y = 1080
        sheet.paste(im, (x + (480 - im.width) // 2, y + (480 - im.height) // 2), im)
        dr.text((x, y + 484), f"{label} ×2", fill=label_fill)
    out = os.path.join(OUT, name)
    sheet.save(out)
    return out


def zoom_crop(asset, box_frac, out_name, bg, scale=2.0):
    """자산의 일부 영역을 확대해 배경 위에 붙인다 (가장자리 프린지·접지 확인용)."""
    im = Image.open(os.path.join(A, asset)).convert("RGBA")
    w, h = im.size
    x0, y0, x1, y1 = [int(v) for v in (box_frac[0] * w, box_frac[1] * h, box_frac[2] * w, box_frac[3] * h)]
    crop = im.crop((x0, y0, max(x0 + 1, x1), max(y0 + 1, y1)))
    big = crop.resize((max(1, int(crop.width * scale)), max(1, int(crop.height * scale))), Image.LANCZOS)
    plate = Image.new("RGB", (big.width + 20, big.height + 20), bg)
    plate.paste(big, (10, 10), big)
    out = os.path.join(OUT, out_name)
    plate.save(out)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    rows = [metrics(p) for p, _ in ASSETS]
    make_sheet(DARK, "cutout-check-222.png")
    make_sheet(GREEN, "cutout-check-4f6836.png")
    # 확대 컷 — 건물 간판·지붕 가장자리, 주인공 달 토끼(크림색 보존), 장소 구름 섬 모서리, 스티커
    zoom_crop("img/shop-teacher.png", (0.02, 0.52, 0.36, 0.86), "zoom-building-sign-222.png", DARK, 2.4)
    zoom_crop("img/shop-teacher.png", (0.22, 0.02, 0.78, 0.36), "zoom-building-roof-4f6836.png", GREEN, 2.0)
    zoom_crop("teacher/hero-rabbit.png", (0.0, 0.0, 1.0, 1.0), "zoom-hero-rabbit-4f6836.png", GREEN, 1.4)
    zoom_crop("teacher/hero-dragon.png", (0.0, 0.0, 1.0, 1.0), "zoom-hero-dragon-222.png", DARK, 1.4)
    zoom_crop("teacher/place-cloud.png", (0.0, 0.0, 0.5, 0.5), "zoom-place-cloud-corner-4f6836.png", GREEN, 2.0)
    zoom_crop("teacher/sticker-key.png", (0.0, 0.0, 1.0, 1.0), "zoom-sticker-key-4f6836.png", GREEN, 3.0)
    with open(os.path.join(OUT, "cutout-metrics.json"), "w", encoding="utf-8") as f:
        json.dump({"background": ["#222222", "#4F6836"], "assets": rows}, f, ensure_ascii=False, indent=2)
    for r in rows:
        print(
            f"{r['path']}: size={r['size']} opaque={r['opaqueRatio']} "
            f"whiteEdge={r['whiteEdgePixels']}/{r['edgePixels']} ({r['whiteEdgeRatio']:.3f}) "
            f"semi={r['semiTransparentRatio']} corners={r['cornerAlpha']}"
        )
    print("saved", OUT)


if __name__ == "__main__":
    main()
