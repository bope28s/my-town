#!/usr/bin/env python3
"""신규 직업 ③ 호텔리어(구름 호텔) 누끼 검수 게이트.

투명 배경 에셋을 #222222(짙은 회색) · #4F6836(유색 초록) 배경 위에 올려
1~2px 하얀 프린지·배경 잔여물·안쪽 파먹힘을 컨택트 시트 + 수치로 확인한다.

검수 대상: 건물 외관(shop-hotelier) · 가구 4종 · 객실 테마 4종 · 기본 소품 6종 · 웰컴 기프트 4종

출력: screenshots/hotelier/cutout-check-222.png · cutout-check-4f6836.png · cutout-metrics.json · zoom-*.png
실행: python3 scripts/hotelier_cutout_check.py
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets")
OUT = os.path.join(ROOT, "screenshots", "hotelier")
DARK = (0x22, 0x22, 0x22)
GREEN = (0x4F, 0x68, 0x36)

BUILDING = ("img/shop-hotelier.png", "shop-hotelier (building)")
FURNITURE = [
    ("furniture/reception_desk.png", "reception_desk"),
    ("furniture/luggage_cart.png", "luggage_cart"),
    ("furniture/lobby_sofa.png", "lobby_sofa"),
    ("furniture/key_rack.png", "key_rack"),
]
THEMES = [(f"hotelier/theme-{t}.png", f"theme-{t}") for t in ["sunny", "cloud", "forest", "sunset"]]
PROPS = [(f"hotelier/prop-{s}.png", f"prop-{s}") for s in ["cake", "vase", "teacup", "cushion", "lamp", "teddy"]]
GIFTS = [(f"hotelier/gift-{s}.png", f"gift-{s}") for s in ["macaron", "herbtea", "starcookie", "flowerletter"]]
ASSETS = [BUILDING] + FURNITURE + THEMES + PROPS + GIFTS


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
    """컨택트 시트 — 건물·가구·테마·소품·기프트를 유색 배경 위에 올린다."""
    W, H = 2060, 1720
    sheet = Image.new("RGB", (W, H), bg)
    dr = ImageDraw.Draw(sheet)
    label_fill = (235, 230, 215) if bg == DARK else (240, 238, 220)
    # 행 1 좌: 건물(크게) + 가구 4종
    b = Image.open(os.path.join(A, BUILDING[0])).convert("RGBA")
    b = fit(b, 420, 560)
    sheet.paste(b, (30 + (420 - b.width) // 2, 20), b)
    dr.text((30, 588), BUILDING[1], fill=label_fill)
    for i, (p, label) in enumerate(FURNITURE):
        im = fit(Image.open(os.path.join(A, p)).convert("RGBA"), 240, 240)
        x = 480 + (i % 2) * 255
        y = 20 + (i // 2) * 290
        sheet.paste(im, (x + (240 - im.width) // 2, y + (240 - im.height) // 2), im)
        dr.text((x, y + 244), label, fill=label_fill)
    # 행 1 우: 테마 4종 (2×2)
    for i, (p, label) in enumerate(THEMES):
        im = fit(Image.open(os.path.join(A, p)).convert("RGBA"), 250, 250)
        x = 1020 + (i % 2) * 260
        y = 20 + (i // 2) * 280
        sheet.paste(im, (x + (250 - im.width) // 2, y + (250 - im.height) // 2), im)
        dr.text((x, y + 254), label, fill=label_fill)
    # 행 2: 소품 6종 (3×2)
    for i, (p, label) in enumerate(PROPS):
        im = fit(Image.open(os.path.join(A, p)).convert("RGBA"), 180, 180)
        x = 1020 + (i % 3) * 190
        y = 600 + (i // 3) * 215
        sheet.paste(im, (x + (180 - im.width) // 2, y + (180 - im.height) // 2), im)
        dr.text((x, y + 184), label, fill=label_fill)
    # 행 2 좌: 기프트 4종 (2×2)
    for i, (p, label) in enumerate(GIFTS):
        im = fit(Image.open(os.path.join(A, p)).convert("RGBA"), 200, 200)
        x = 30 + (i % 2) * 215
        y = 620 + (i // 2) * 235
        sheet.paste(im, (x + (200 - im.width) // 2, y + (200 - im.height) // 2), im)
        dr.text((x, y + 204), label, fill=label_fill)
    # 행 3: 확대 컷 (가장자리 프린지 확인용 ×2)
    zoom_list = [FURNITURE[0], FURNITURE[1], PROPS[0], PROPS[1], GIFTS[0], GIFTS[3]]
    for i, (p, label) in enumerate(zoom_list):
        im = Image.open(os.path.join(A, p)).convert("RGBA")
        im = im.resize((im.width * 2, im.height * 2), Image.LANCZOS)
        im = fit(im, 320, 320)
        x = 30 + i * 335
        y = 1130
        sheet.paste(im, (x + (320 - im.width) // 2, y + (320 - im.height) // 2), im)
        dr.text((x, y + 324), f"{label} ×2", fill=label_fill)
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
    # 확대 컷 — 건물 간판·구름 꼭대기, 테마 방 테두리, 소품/기프트
    zoom_crop("img/shop-hotelier.png", (0.0, 0.6, 0.4, 0.92), "zoom-building-sign-222.png", DARK, 2.6)
    zoom_crop("img/shop-hotelier.png", (0.15, 0.0, 0.85, 0.3), "zoom-building-cloud-4f6836.png", GREEN, 2.0)
    zoom_crop("hotelier/theme-cloud.png", (0.0, 0.0, 0.5, 0.5), "zoom-theme-cloud-corner-4f6836.png", GREEN, 2.0)
    zoom_crop("hotelier/theme-sunny.png", (0.18, 0.45, 0.82, 0.95), "zoom-theme-sunny-bed-222.png", DARK, 2.0)
    zoom_crop("hotelier/prop-vase.png", (0.0, 0.0, 1.0, 1.0), "zoom-prop-vase-4f6836.png", GREEN, 2.4)
    zoom_crop("hotelier/gift-herbtea.png", (0.0, 0.0, 1.0, 1.0), "zoom-gift-herbtea-222.png", DARK, 2.4)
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
