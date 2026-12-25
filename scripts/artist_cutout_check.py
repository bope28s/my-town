#!/usr/bin/env python3
"""v3 6단계 누끼 검수 게이트 — 예술가 투명 배경 에셋을 #222222 어두운 배경 위에 올려
흰 테두리·배경 잔여물을 확인하고 컨택트 시트 + 수치를 남긴다.

출력: screenshots/v3-step6/cutout-check-222.png · screenshots/v3-step6/cutout-metrics.json
실행: python3 scripts/artist_cutout_check.py
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets")
OUT = os.path.join(ROOT, "screenshots", "v3-step6")
DARK = (0x22, 0x22, 0x22)

ASSETS = [
    ("img/shop-artist.png", "shop-artist (building)", 380),
    ("furniture/easel.png", "easel", 190),
    ("furniture/paint_shelf.png", "paint_shelf", 190),
    ("furniture/art_table.png", "art_table", 190),
    ("furniture/paint_cart.png", "paint_cart", 190),
    ("artist/stamp-star.png", "stamp-star", 130),
    ("artist/stamp-leaf.png", "stamp-leaf", 130),
    ("artist/stamp-sparkle.png", "stamp-sparkle", 130),
]


def metrics(path):
    im = Image.open(os.path.join(A, path)).convert("RGBA")
    arr = np.asarray(im).astype(np.float32)
    r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    # 테두리(불투명 픽셀 중 4이웃에 투명 픽셀이 있는 것) = 실루엣 가장자리
    solid = a >= 128
    empty = a < 32
    edge = solid & (
        np.roll(empty, 1, 0) | np.roll(empty, -1, 0) | np.roll(empty, 1, 1) | np.roll(empty, -1, 1)
    )
    edge[0, :] = edge[-1, :] = edge[:, 0] = edge[:, -1] = False
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = (arr[..., :3].max(2) - arr[..., :3].min(2)) / np.maximum(1, arr[..., :3].max(2))
    edge_n = int(edge.sum())
    # 가장자리 밝은 무채색 픽셀(흰 테두리 후보): 밝기 235 이상 + 채도 낮음
    white_edge = edge & (lum >= 235) & (sat < 0.12)
    # 반투명 잔여물(알파 20~100)이 실루엣에서 떨어져 있는 픽셀 = 배경 때 후보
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
    W, H = 1400, 1000
    sheet = Image.new("RGB", (W, H), DARK)
    dr = ImageDraw.Draw(sheet)
    # 큰 건물 + 2×2 가구 + 3 스탬프 배치
    rows = []
    layout = [
        (ASSETS[0], 20, 20, 420, 540),
        (ASSETS[1], 460, 30, 210, 250),
        (ASSETS[2], 680, 30, 210, 250),
        (ASSETS[3], 900, 30, 210, 250),
        (ASSETS[4], 1120, 30, 210, 250),
        (ASSETS[5], 470, 330, 130, 130),
        (ASSETS[6], 620, 330, 130, 130),
        (ASSETS[7], 770, 330, 130, 130),
    ]
    for (path, label, _), x, y, w, h in layout:
        im = Image.open(os.path.join(A, path)).convert("RGBA")
        im.thumbnail((w, h), Image.LANCZOS)
        sheet.paste(im, (x + (w - im.width) // 2, y + (h - im.height) // 2), im)
        dr.text((x, y + h + 4), label, fill=(235, 230, 215))
        rows.append(metrics(path))
    # 아래쪽: 확대 검수(건물 간판·지붕 가장자리 3배)
    b = Image.open(os.path.join(A, "img/shop-artist.png")).convert("RGBA")
    crop = b.crop((0, 0, min(b.width, 220), min(b.height, 260))).resize((440, 520), Image.NEAREST)
    sheet.paste(crop, (930, 470), crop)
    dr.text((930, 450), "shop-artist edge x2 (top-left 220x260px)", fill=(235, 230, 215))
    out = os.path.join(OUT, "cutout-check-222.png")
    sheet.save(out)
    with open(os.path.join(OUT, "cutout-metrics.json"), "w", encoding="utf-8") as f:
        json.dump({"background": "#222222", "assets": rows}, f, ensure_ascii=False, indent=2)
    for r in rows:
        print(f"{r['path']}: size={r['size']} opaque={r['opaqueRatio']} whiteEdge={r['whiteEdgePixels']}/{r['edgePixels']} ({r['whiteEdgeRatio']:.3f}) semi={r['semiTransparentRatio']} corners={r['cornerAlpha']}")
    print("saved", out)


if __name__ == "__main__":
    main()
