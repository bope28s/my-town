#!/usr/bin/env python3
"""v3 7단계 누끼 검수 게이트 — 농부(햇살 농장) 투명 배경 에셋을 #222222 어두운 배경 위에 올려
흰 테두리·배경 잔여물을 확인하고 컨택트 시트 + 수치를 남긴다.

검수 대상: 건물 외관(shop-farmer) · 가구 4종 · 작물 6종 · 바구니 3종 · 밀짚모자(acc-straw_hat)

출력: screenshots/v3-step7/cutout-check-222.png · screenshots/v3-step7/cutout-metrics.json
실행: python3 scripts/farmer_cutout_check.py
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets")
OUT = os.path.join(ROOT, "screenshots", "v3-step7")
DARK = (0x22, 0x22, 0x22)

ASSETS = [
    ("img/shop-farmer.png", "shop-farmer (building)"),
    ("furniture/seed_shelf.png", "seed_shelf"),
    ("furniture/sprout_stand.png", "sprout_stand"),
    ("furniture/harvest_table.png", "harvest_table"),
    ("furniture/watering_cart.png", "watering_cart"),
    ("farmer/crop-strawberry.png", "crop-strawberry"),
    ("farmer/crop-carrot.png", "crop-carrot"),
    ("farmer/crop-tomato.png", "crop-tomato"),
    ("farmer/crop-corn.png", "crop-corn"),
    ("farmer/crop-herb.png", "crop-herb"),
    ("farmer/crop-sunflower.png", "crop-sunflower"),
    ("farmer/basket-wicker.png", "basket-wicker"),
    ("farmer/basket-crate.png", "basket-crate"),
    ("farmer/basket-cloth.png", "basket-cloth"),
    ("char-v032/acc-straw_hat.png", "acc-straw_hat"),
]


def metrics(path):
    im = Image.open(os.path.join(A, path)).convert("RGBA")
    arr = np.asarray(im).astype(np.float32)
    r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    # 테두리(불투명 픽셀 중 4이웃에 반투명·투명 픽셀이 있는 것) = 실루엣 가장자리
    # (반투명 안티에일리어싱 띠가 1~2px 있는 에셋도 놓치지 않도록 a<128 을 '바깥'으로 본다)
    solid = a >= 128
    empty = a < 128
    edge = solid & (
        np.roll(empty, 1, 0) | np.roll(empty, -1, 0) | np.roll(empty, 1, 1) | np.roll(empty, -1, 1)
    )
    edge[0, :] = edge[-1, :] = edge[:, 0] = edge[:, -1] = False
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = (arr[..., :3].max(2) - arr[..., :3].min(2)) / np.maximum(1, arr[..., :3].max(2))
    edge_n = int(edge.sum())
    # 가장자리 밝은 무채색 픽셀(흰 테두리 후보): 밝기 235 이상 + 채도 낮음
    white_edge = edge & (lum >= 235) & (sat < 0.12)
    # 반투명 잔여물(알파 20~100) = 배경 때 후보
    semi = (a >= 20) & (a <= 110)
    total = int(arr.shape[0] * arr.shape[1])
    # 배경 잔여물(실루엣에서 떨어진 반투명 픽셀) — 모서리 알파 0이면 가장자리 플러드필이 깨끗함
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


def main():
    os.makedirs(OUT, exist_ok=True)
    W, H = 1600, 1120
    sheet = Image.new("RGB", (W, H), DARK)
    dr = ImageDraw.Draw(sheet)
    # 배치: (목록 인덱스, x, y, w, h)
    layout = [
        (0, 20, 20, 430, 420),
        (1, 480, 24, 240, 230),
        (2, 740, 24, 240, 230),
        (3, 1000, 24, 240, 230),
        (4, 1260, 24, 240, 230),
        (5, 480, 290, 170, 190),
        (6, 670, 290, 170, 190),
        (7, 860, 290, 170, 190),
        (8, 480, 520, 170, 190),
        (9, 670, 520, 170, 190),
        (10, 860, 520, 170, 190),
        (11, 1060, 290, 160, 190),
        (12, 1230, 290, 160, 190),
        (13, 1400, 290, 160, 190),
        (14, 1060, 520, 300, 200),
    ]
    rows = []
    for idx, x, y, w, h in layout:
        path, label = ASSETS[idx]
        im = Image.open(os.path.join(A, path)).convert("RGBA")
        im.thumbnail((w, h), Image.LANCZOS)
        sheet.paste(im, (x + (w - im.width) // 2, y + (h - im.height) // 2), im)
        dr.text((x, y + h + 4), label, fill=(235, 230, 215))
        rows.append(metrics(path))
    # 아래쪽: 확대 검수(건물 간판·지붕 가장자리 2.5배) + 작물/바구니 확대 1.5배
    b = Image.open(os.path.join(A, "img/shop-farmer.png")).convert("RGBA")
    crop = b.crop((0, 60, min(b.width, 220), min(b.height, 290))).resize((528, 552), Image.NEAREST)
    sheet.paste(crop, (30, 480), crop)
    dr.text((30, 458), "shop-farmer edge x2.4 (top-left 220x230px)", fill=(235, 230, 215))
    # 간판 주변 확대(로지컬 70~160, 290~380 → 554x560 좌표)
    sc = min(554 / b.width, 560 / b.height)
    lw, lh = b.width * sc, b.height * sc
    lx, ly = (554 - lw) / 2, 560 - lh
    box = (
        max(0, int((70 - lx) / sc)),
        max(0, int((290 - ly) / sc)),
        min(b.width, int((160 - lx) / sc)),
        min(b.height, int((380 - ly) / sc)),
    )
    sign = b.crop(box).resize((360, 360), Image.NEAREST)
    sheet.paste(sign, (600, 720), sign)
    dr.text((600, 698), "shop-farmer sign board zoom", fill=(235, 230, 215))
    crops = Image.new("RGB", (9 * 104, 110), DARK)
    for i, idx in enumerate([5, 6, 7, 8, 9, 10, 11, 12, 13, 14][:9]):
        path = ASSETS[idx][0]
        im = Image.open(os.path.join(A, path)).convert("RGBA")
        im.thumbnail((92, 92), Image.LANCZOS)
        crops.paste(im, (i * 104 + (104 - im.width) // 2, 4 + (92 - im.height) // 2), im)
    sheet.paste(crops, (1000, 760))
    dr.text((1000, 742), "crops x 6 + baskets x 3 (1:1)", fill=(235, 230, 215))

    out = os.path.join(OUT, "cutout-check-222.png")
    sheet.save(out)
    with open(os.path.join(OUT, "cutout-metrics.json"), "w", encoding="utf-8") as f:
        json.dump({"background": "#222222", "assets": rows}, f, ensure_ascii=False, indent=2)
    for r in rows:
        print(
            f"{r['path']}: size={r['size']} opaque={r['opaqueRatio']} "
            f"whiteEdge={r['whiteEdgePixels']}/{r['edgePixels']} ({r['whiteEdgeRatio']:.3f}) "
            f"semi={r['semiTransparentRatio']} corners={r['cornerAlpha']}"
        )
    print("saved", out)


if __name__ == "__main__":
    main()
