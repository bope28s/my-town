#!/usr/bin/env python3
"""신규 직업 ① 별지기(별빛 천문대) 누끼 검수 게이트.

투명 배경 에셋을 #222222(짙은 회색) · #4F6836(유색 초록) 배경 위에 올려
1~2px 하얀 프린지·배경 잔여물·안쪽 파먹힘을 컨택트 시트 + 수치로 확인한다.

검수 대상: 건물 외관(shop-stargazer) · 가구 4종 · 그릇 3종 · 장식 참 4종

출력: screenshots/stargazer/cutout-check-222.png · cutout-check-4f6836.png · cutout-metrics.json · zoom-*.png
실행: python3 scripts/stargazer_cutout_check.py
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets")
OUT = os.path.join(ROOT, "screenshots", "stargazer")
DARK = (0x22, 0x22, 0x22)
GREEN = (0x4F, 0x68, 0x36)

ASSETS = [
    ("img/shop-stargazer.png", "shop-stargazer (building)"),
    ("furniture/telescope.png", "telescope"),
    ("furniture/starchart_desk.png", "starchart_desk"),
    ("furniture/star_shelf.png", "star_shelf"),
    ("furniture/celestial_globe.png", "celestial_globe"),
    ("stargazer/vessel-jar.png", "vessel-jar"),
    ("stargazer/vessel-mobile.png", "vessel-mobile"),
    ("stargazer/vessel-lantern.png", "vessel-lantern"),
    ("stargazer/charm-moon.png", "charm-moon"),
    ("stargazer/charm-star.png", "charm-star"),
    ("stargazer/charm-cloud.png", "charm-cloud"),
    ("stargazer/charm-comet.png", "charm-comet"),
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


def make_sheet(bg, name):
    """컨택트 시트 — 각 에셋을 2배 안팎으로 키워 유색 배경 위에 올린다."""
    W, H = 1780, 1520
    sheet = Image.new("RGB", (W, H), bg)
    dr = ImageDraw.Draw(sheet)
    # 건물(크게) · 가구 4종 · 그릇 3종 · 참 4종
    layout = [
        (0, 20, 20, 560, 700),
        (1, 620, 20, 280, 280),
        (2, 920, 20, 280, 280),
        (3, 1220, 20, 240, 300),
        (4, 1480, 20, 240, 300),
        (5, 620, 330, 330, 380),
        (6, 970, 330, 330, 380),
        (7, 1320, 330, 230, 380),
        (8, 620, 740, 250, 250),
        (9, 890, 740, 250, 250),
        (10, 1160, 740, 250, 250),
        (11, 1430, 740, 250, 250),
    ]
    for idx, x, y, w, h in layout:
        path, label = ASSETS[idx]
        im = Image.open(os.path.join(A, path)).convert("RGBA")
        im.thumbnail((w, h), Image.LANCZOS)
        sheet.paste(im, (x + (w - im.width) // 2, y + (h - im.height) // 2), im)
        dr.text((x, y + h + 4), label, fill=(235, 230, 215))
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
    # 확대 컷 — 건물 돔/간판 가장자리, 유리병·등불 테두리, 구름·달 참
    zoom_crop("img/shop-stargazer.png", (0.0, 0.0, 0.55, 0.45), "zoom-building-dome-222.png", DARK, 2.2)
    zoom_crop("img/shop-stargazer.png", (0.25, 0.40, 0.75, 0.85), "zoom-building-sign-222.png", DARK, 2.2)
    zoom_crop("stargazer/vessel-jar.png", (0.0, 0.10, 0.65, 0.70), "zoom-jar-4f6836.png", GREEN, 1.5)
    zoom_crop("stargazer/vessel-lantern.png", (0.0, 0.0, 1.0, 0.55), "zoom-lantern-222.png", DARK, 1.3)
    zoom_crop("stargazer/charm-moon.png", (0.0, 0.0, 1.0, 1.0), "zoom-charm-moon-4f6836.png", GREEN, 3.0)
    zoom_crop("stargazer/charm-cloud.png", (0.0, 0.0, 1.0, 1.0), "zoom-charm-cloud-222.png", DARK, 3.0)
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
