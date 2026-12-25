#!/usr/bin/env python3
"""v3 8단계 재디자인 — 건물 누끼 검수 게이트 (v2).

새 건물 3종(화실·음악실·농장) + 기존 4종(빵집·꽃집·동물병원·부티크)을 게임과 똑같이 554×560 논리 박스에
배치해 `#222222` 어두운 배경과 `#4F6836` 마을 풀색 배경 위에 나란히 올리고,
흰 테두리(halo)·밝은 잔여물 픽셀 수를 수치로 남긴다.

출력:
 - screenshots/v3-step8-redesign/cutout-check-buildings-v2.png  (위 #222 / 아래 #4F6836, 7개 건물)
 - screenshots/v3-step8-redesign/cutout-metrics-buildings-v2.json
실행: python3 scripts/redesign_cutout_check.py
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets", "img")
OUT = os.path.join(ROOT, "screenshots", "v3-step8-redesign")
DARK = (0x22, 0x22, 0x22)
GRASS = (0x4F, 0x68, 0x36)

BUILDINGS = [
    ("artist", "shop-artist.png", "알록 화실 (new)"),
    ("composer", "shop-composer.png", "별빛 음악실 (new)"),
    ("farmer", "shop-farmer.png", "햇살 농장 (new)"),
    ("baker", "bakery.png", "달콤 베이커리"),
    ("florist", "shop-florist.png", "꽃송이 꽃집"),
    ("vet", "shop-vet.png", "몽글 동물병원"),
    ("fashion", "shop-fashion.png", "반짝 부티크"),
]


def normalized(name):
    """VillageScene 의 getShopSprite 와 같은 배치: 554×560 박스에 비율 유지·아래 맞춤."""
    im = Image.open(os.path.join(A, name)).convert("RGBA")
    w, h = im.size
    s = min(554 / w, 560 / h)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    im = im.resize((nw, nh), Image.LANCZOS)
    out = Image.new("RGBA", (554, 560), (0, 0, 0, 0))
    out.paste(im, ((554 - nw) // 2, 560 - nh))
    return out


def metrics(path):
    im = normalized(path)
    arr = np.asarray(im).astype(np.float32)
    r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    solid = a >= 128
    empty = a < 32
    edge = solid & (
        np.roll(empty, 1, 0) | np.roll(empty, -1, 0) | np.roll(empty, 1, 1) | np.roll(empty, -1, 1)
    )
    edge[0, :] = edge[-1, :] = edge[:, 0] = edge[:, -1] = False
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    mx = arr[..., :3].max(2)
    mn = arr[..., :3].min(2)
    sat = (mx - mn) / np.maximum(1, mx)
    edge_n = int(edge.sum())
    white_edge = edge & (lum >= 235) & (sat < 0.12)
    light_edge = edge & (lum >= 205) & (lum < 235) & (sat < 0.1)
    semi = (a >= 20) & (a <= 110)
    ys, xs = np.where(solid)
    bbox = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None
    return {
        "sprite": path,
        "normalizedSize": [554, 560],
        "opaqueBBox": bbox,
        "opaqueRatio": round(float(solid.sum()) / (554 * 560), 4),
        "edgePixels": edge_n,
        "whiteEdgePixels": int(white_edge.sum()),
        "whiteEdgeRatio": round(float(white_edge.sum()) / max(1, edge_n), 4),
        "lightEdgePixels": int(light_edge.sum()),
        "semiTransparentRatio": round(float(semi.sum()) / (554 * 560), 4),
        "cornerAlpha": [int(a[0, 0]), int(a[0, -1]), int(a[-1, 0]), int(a[-1, -1])],
    }


def _font(size):
    for p in ("/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf", "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def main():
    os.makedirs(OUT, exist_ok=True)
    CW, CH = 300, 310
    top = 30
    W = CW * len(BUILDINGS)
    H = top + CH * 2 + 46
    sheet = Image.new("RGB", (W, H), DARK)
    dr = ImageDraw.Draw(sheet)
    F_SM = _font(11)
    F_MD = _font(13)
    dr.rectangle([0, top + CH, W, top + CH * 2], fill=GRASS)
    dr.rectangle([0, top + CH * 2, W, H], fill=(18, 18, 18))
    dr.text((8, 8), "누끼 검수 v2 — 위 #222222 / 아래 #4F6836(마을 풀색) · 554×560 정규화 스프라이트", fill=(240, 235, 220), font=F_MD)
    rows = []
    for i, (job, name, label) in enumerate(BUILDINGS):
        im = normalized(name)
        im.thumbnail((CW - 16, CH - 30), Image.LANCZOS)
        x = i * CW + (CW - im.width) // 2
        sheet.paste(im, (x, top + (CH - im.height) // 2 - 6), im)
        sheet.paste(im, (x, top + CH + (CH - im.height) // 2 - 6), im)
        m = metrics(name)
        rows.append({"job": job, **m})
        t1 = f"{label} [{job}]"
        t2 = f"whiteEdge {m['whiteEdgePixels']}/{m['edgePixels']} ({m['whiteEdgeRatio']:.4f})"
        t3 = f"lightEdge {m['lightEdgePixels']} · opaque {m['opaqueRatio']:.3f}"
        dr.text((i * CW + 8, top + CH - 26), t1, fill=(255, 245, 200), font=F_MD)
        dr.text((i * CW + 8, top + CH - 12), t2, fill=(255, 245, 200), font=F_SM)
        dr.text((i * CW + 8, top + CH * 2 + 4), t3, fill=(255, 245, 200), font=F_SM)
    out = os.path.join(OUT, "cutout-check-buildings-v2.png")
    sheet.save(out)
    with open(os.path.join(OUT, "cutout-metrics-buildings-v2.json"), "w", encoding="utf-8") as f:
        json.dump({"backgrounds": ["#222222", "#4F6836"], "assets": rows}, f, ensure_ascii=False, indent=2)
    for r in rows:
        print(f"{r['job']:8s} {r['sprite']}: whiteEdge={r['whiteEdgePixels']}/{r['edgePixels']} ({r['whiteEdgeRatio']:.4f}) lightEdge={r['lightEdgePixels']} opaque={r['opaqueRatio']} bbox={r['opaqueBBox']} corners={r['cornerAlpha']}")
    print("saved", os.path.relpath(out, ROOT))


if __name__ == "__main__":
    main()
