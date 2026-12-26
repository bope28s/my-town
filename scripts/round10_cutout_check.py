#!/usr/bin/env python3
"""라운드10 누끼 검수 게이트 — 마을 성장 3D 클레이 에셋 8종 + 동물병원 동물 3종을
#222222 어두운 배경 위에 올려 흰 테두리·배경 잔여물·낮은 알파 잔여를 확인하고 컨택트 시트 + 수치를 남긴다.

출력: screenshots/round10-step1/cutout-check-222.png · screenshots/round10-step1/cutout-metrics.json
실행: python3 scripts/round10_cutout_check.py
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets")
OUT = os.path.join(ROOT, "screenshots", "round10-step1")
DARK = (0x22, 0x22, 0x22)

ASSETS = [
    ("growth/growth-fountain.png", "growth-fountain"),
    ("growth/growth-flowerbed-1.png", "growth-flowerbed-1"),
    ("growth/growth-flowerbed-2.png", "growth-flowerbed-2"),
    ("growth/growth-stall.png", "growth-stall"),
    ("growth/growth-lamp.png", "growth-lamp"),
    ("growth/growth-stage.png", "growth-stage"),
    ("growth/growth-banner-1.png", "growth-banner-1"),
    ("growth/growth-banner-2.png", "growth-banner-2"),
    ("vet/animal-cat.png", "vet-animal-cat"),
    ("vet/animal-rabbit.png", "vet-animal-rabbit"),
    ("vet/animal-dog.png", "vet-animal-dog"),
]


def metrics(path):
    im = Image.open(os.path.join(A, path)).convert("RGBA")
    arr = np.asarray(im).astype(np.float32)
    r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    solid = a >= 128
    empty = a < 128
    edge = solid & (np.roll(empty, 1, 0) | np.roll(empty, -1, 0) | np.roll(empty, 1, 1) | np.roll(empty, -1, 1))
    edge[0, :] = edge[-1, :] = edge[:, 0] = edge[:, -1] = False
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = (arr[..., :3].max(2) - arr[..., :3].min(2)) / np.maximum(1, arr[..., :3].max(2))
    edge_n = int(edge.sum())
    white_edge = edge & (lum >= 235) & (sat < 0.12)
    semi = (a >= 20) & (a <= 110)
    low = (a > 0) & (a <= 72)
    total = int(arr.shape[0] * arr.shape[1])
    return {
        "path": path,
        "size": [im.width, im.height],
        "opaqueRatio": round(float((a >= 128).sum()) / total, 4),
        "edgePixels": edge_n,
        "whiteEdgePixels": int(white_edge.sum()),
        "whiteEdgeRatio": round(float(white_edge.sum()) / max(1, edge_n), 4),
        "semiTransparentRatio": round(float(semi.sum()) / total, 4),
        "lowAlphaPixels(1..72)": int(low.sum()),
        "cornerAlpha": [int(a[0, 0]), int(a[0, -1]), int(a[-1, 0]), int(a[-1, -1])],
    }


def main():
    os.makedirs(OUT, exist_ok=True)
    cols, cw, ch = 4, 320, 300
    rows = (len(ASSETS) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cw, rows * ch), DARK)
    dr = ImageDraw.Draw(sheet)
    out = []
    for i, (path, label) in enumerate(ASSETS):
        im = Image.open(os.path.join(A, path)).convert("RGBA")
        im.thumbnail((cw - 24, ch - 44), Image.LANCZOS)
        x = (i % cols) * cw + (cw - im.width) // 2
        y = (i // cols) * ch + 26 + (ch - 44 - im.height) // 2
        sheet.paste(im, (x, y), im)
        dr.text(((i % cols) * cw + 8, (i // cols) * ch + 7), label, fill=(235, 230, 215))
        out.append(metrics(path))
    sheet.save(os.path.join(OUT, "cutout-check-222.png"))
    with open(os.path.join(OUT, "cutout-metrics.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    bad = [m for m in out if m["whiteEdgeRatio"] > 0.06 or any(m["cornerAlpha"])]
    for m in out:
        print(f"{m['path']}: size={m['size']} whiteEdgeRatio={m['whiteEdgeRatio']} lowAlpha={m['lowAlphaPixels(1..72)']} corners={m['cornerAlpha']}")
    print("checked", len(out), "assets · flagged", len(bad))


if __name__ == "__main__":
    main()
