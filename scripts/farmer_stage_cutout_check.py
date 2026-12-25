#!/usr/bin/env python3
"""v3 8+9단계 시안 피드백 수정 — 농부 텃밭 성장 0~2단계 3D 점토 에셋 누끼 검수 게이트.

투명 배경 에셋(씨앗 · 새싹 · 꽃 6종)을 #222222 어두운 배경 위에 올려 흰 테두리·배경 잔여물을 확인하고
컨택트 시트와 수치를 남긴다.

검수 대상: farmer/stage-seed.png · farmer/stage-sprout.png · farmer/stage-flower-{strawberry,carrot,tomato,corn,herb,sunflower}.png

출력: screenshots/v3-step8-fix/cutout-check-farmer-stages-222.png
      screenshots/v3-step8-fix/cutout-metrics-farmer-stages.json
실행: python3 scripts/farmer_stage_cutout_check.py
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets")
OUT = os.path.join(ROOT, "screenshots", "v3-step8-fix")
DARK = (0x22, 0x22, 0x22)

FLOWERS = ["strawberry", "carrot", "tomato", "corn", "herb", "sunflower"]
ASSETS = [
    ("farmer/stage-seed.png", "stage-seed  (growth 0)"),
    ("farmer/stage-sprout.png", "stage-sprout  (growth 1)"),
    *[(f"farmer/stage-flower-{c}.png", f"stage-flower-{c}  (growth 2)") for c in FLOWERS],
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
    # 가장자리 밝은 무채색 픽셀(흰 테두리 후보): 밝기 235 이상 + 채도 낮음
    white_edge = edge & (lum >= 235) & (sat < 0.12)
    # 중간 회색 배경 잔여물 후보(무채색·중간 밝기): 배경 #8E8E8E 가 남아 있으면 가장자리 픽셀이 무채색 중간 밝기
    gray_edge = edge & (lum >= 95) & (lum <= 190) & (sat < 0.06)
    semi = (a >= 20) & (a <= 110)
    total = int(arr.shape[0] * arr.shape[1])
    # 알파가 살아 있는데 모서리에도 배경이 남았는지: 테두리 픽셀 알파 > 0 비율
    border = np.concatenate([a[0, :], a[-1, :], a[:, 0], a[:, -1]])
    return {
        "path": path,
        "size": [im.width, im.height],
        "opaqueRatio": round(float((a >= 128).sum()) / total, 4),
        "edgePixels": edge_n,
        "whiteEdgePixels": int(white_edge.sum()),
        "whiteEdgeRatio": round(float(white_edge.sum()) / max(1, edge_n), 4),
        "grayEdgeRatio": round(float(gray_edge.sum()) / max(1, edge_n), 4),
        "semiTransparentRatio": round(float(semi.sum()) / total, 4),
        "cornerAlpha": [int(a[0, 0]), int(a[0, -1]), int(a[-1, 0]), int(a[-1, -1])],
        "borderMaxAlpha": int(border.max()),
    }


def main():
    os.makedirs(OUT, exist_ok=True)
    W, H = 1600, 1000
    sheet = Image.new("RGB", (W, H), DARK)
    dr = ImageDraw.Draw(sheet)

    # 큰 컨택트: 씨앗 · 새싹 · 꽃 1종(딸기) 확대 + 꽃 6종 1:1
    big = [(0, 30, 40, 420, 300), (1, 470, 36, 330, 310), (2, 860, 30, 280, 320)]
    for idx, x, y, w, h in big:
        path, label = ASSETS[idx]
        im = Image.open(os.path.join(A, path)).convert("RGBA")
        im.thumbnail((w, h), Image.LANCZOS)
        sheet.paste(im, (x + (w - im.width) // 2, y + (h - im.height) // 2), im)
        dr.text((x, y + h + 8), label, fill=(235, 230, 215))

    # 꽃 6종 나란히 (가로 160px)
    fx = 1200
    for i, c in enumerate(FLOWERS):
        path = f"farmer/stage-flower-{c}.png"
        im = Image.open(os.path.join(A, path)).convert("RGBA")
        im.thumbnail((110, 150), Image.LANCZOS)
        col = i % 3
        row = i // 3
        sheet.paste(im, (fx + col * 120 + (110 - im.width) // 2, 20 + row * 180 + (150 - im.height) // 2), im)
        dr.text((fx + col * 120, 20 + row * 180 + 152), c, fill=(235, 230, 215))
    dr.text((fx, 388), "flowers x6 (1:1)", fill=(235, 230, 215))

    # 가장자리 확대(3배, NEAREST) — 흰 테두리·회색 잔여물 확인
    zooms = [
        ("farmer/stage-seed.png", "stage-seed edge x3", 10, 470, 360),
        ("farmer/stage-sprout.png", "stage-sprout edge x3", 400, 470, 360),
        ("farmer/stage-flower-strawberry.png", "stage-flower-strawberry edge x3", 790, 470, 360),
        ("farmer/stage-flower-herb.png", "stage-flower-herb edge x3", 1180, 470, 360),
    ]
    for path, label, x, y, box in zooms:
        im = Image.open(os.path.join(A, path)).convert("RGBA")
        # 왼쪽 위 모서리(꽃잎·잎 끝) 46% 영역을 3배로
        cw = int(im.width * 0.5)
        ch = int(im.height * 0.5)
        crop = im.crop((0, 0, cw, ch)).resize((cw * 3, ch * 3), Image.NEAREST)
        crop.thumbnail((box, box - 26), Image.NEAREST)
        sheet.paste(crop, (x + (box - crop.width) // 2, y), crop)
        dr.text((x, y + box - 20), label, fill=(235, 230, 215))

    # 아래: 작물 대비 크기 비교 — 텃밭 칸(밝은 흙색) 위에서도 확인
    soil = Image.new("RGB", (1540, 90), (176, 132, 91))
    sheet.paste(soil, (30, 890))
    dr.text((30, 870), "on soil #B0845B - seed / sprout / flower x6 / fruit strawberry (1:1)", fill=(235, 230, 215))
    x = 44
    for path in ["farmer/stage-seed.png", "farmer/stage-sprout.png"] + [f"farmer/stage-flower-{c}.png" for c in FLOWERS] + ["farmer/crop-strawberry.png"]:
        im = Image.open(os.path.join(A, path)).convert("RGBA")
        im.thumbnail((72, 72), Image.LANCZOS)
        sheet.paste(im, (x, 890 + (90 - im.height) // 2), im)
        x += 86

    out = os.path.join(OUT, "cutout-check-farmer-stages-222.png")
    sheet.save(out)
    rows = [metrics(p) for p, _ in ASSETS]
    with open(os.path.join(OUT, "cutout-metrics-farmer-stages.json"), "w", encoding="utf-8") as f:
        json.dump({"background": "#222222", "assets": rows}, f, ensure_ascii=False, indent=2)
    for r in rows:
        print(
            f"{r['path']}: size={r['size']} opaque={r['opaqueRatio']} "
            f"whiteEdge={r['whiteEdgePixels']}/{r['edgePixels']} ({r['whiteEdgeRatio']:.4f}) "
            f"grayEdge={r['grayEdgeRatio']:.4f} semi={r['semiTransparentRatio']} "
            f"corners={r['cornerAlpha']} borderMaxA={r['borderMaxAlpha']}"
        )
    print("saved", out)


if __name__ == "__main__":
    main()
