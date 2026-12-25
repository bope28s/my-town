#!/usr/bin/env python3
"""v3 8단계 누끼 검수 게이트 — 작곡가(별빛 음악실) 투명 배경 에셋을 #222222 어두운 배경 위에 올려
흰 테두리·배경 잔여물을 확인하고 컨택트 시트 + 수치를 남긴다.

검수 대상: 건물 외관(shop-composer) · 가구 4종(piano · music_shelf · composing_desk · gramophone)

출력: screenshots/v3-step8/cutout-check-222.png · screenshots/v3-step8/cutout-metrics.json
실행: python3 scripts/composer_cutout_check.py
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets")
OUT = os.path.join(ROOT, "screenshots", "v3-step8")
DARK = (0x22, 0x22, 0x22)

ASSETS = [
    ("img/shop-composer.png", "shop-composer (building)"),
    ("furniture/piano.png", "piano"),
    ("furniture/music_shelf.png", "music_shelf"),
    ("furniture/composing_desk.png", "composing_desk"),
    ("furniture/gramophone.png", "gramophone"),
]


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


def main():
    os.makedirs(OUT, exist_ok=True)
    W, H = 1500, 1270
    sheet = Image.new("RGB", (W, H), DARK)
    dr = ImageDraw.Draw(sheet)
    layout = [
        (0, 20, 20, 520, 560),
        (1, 580, 20, 290, 280),
        (2, 890, 20, 290, 280),
        (3, 1200, 20, 280, 280),
        (4, 580, 320, 300, 300),
    ]
    rows = []
    for idx, x, y, w, h in layout:
        path, label = ASSETS[idx]
        im = Image.open(os.path.join(A, path)).convert("RGBA")
        im.thumbnail((w, h), Image.LANCZOS)
        sheet.paste(im, (x + (w - im.width) // 2, y + (h - im.height) // 2), im)
        dr.text((x, y + h - 2), label, fill=(235, 230, 215))
        rows.append(metrics(path))
    # 아래 왼쪽: 건물 가장자리 확대(2배) + 간판 주변 확대
    b = Image.open(os.path.join(A, "img/shop-composer.png")).convert("RGBA")
    top = Image.new("RGB", (b.width, b.height), DARK)
    top.paste(b, (0, 0), b)
    crop = top.crop((0, 0, min(b.width, 280), min(b.height, 300))).resize((520, 557), Image.NEAREST)
    sheet.paste(crop, (20, 680))
    dr.text((20, 662), "shop-composer edge x1.9 (top-left 280x300)", fill=(235, 230, 215))
    # 간판 주변 확대 (로지컬 85~215, 225~330 → 554x560 좌표, 흰 배경 위에 얹은 상태 그대로)
    bg = Image.new("RGB", (554, 560), (250, 245, 234))
    bg.paste(b, ((554 - b.width) // 2, 560 - b.height), b)
    sign = bg.crop((90, 230, 210, 325)).resize((520, 411), Image.LANCZOS)
    sheet.paste(sign, (560, 720))
    dr.text((560, 702), "shop-composer sign board zoom (logical 90-210, 230-325)", fill=(235, 230, 215))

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
