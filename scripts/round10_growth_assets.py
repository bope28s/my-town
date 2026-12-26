#!/usr/bin/env python3
"""라운드10 — 마을 성장 3D 클레이 에셋 8종 누끼·크롭·정규화

입력(images CLI 로 만든 원본, #222222 단색 배경): asset-src/growth/raw/{fountain,flowerbed-1,flowerbed-2,stall,lamp,stage,banner-1,banner-2}.png
출력(투명 배경 RGBA): public/assets/growth/growth-{...}.png  (높이 512px, 내용에 맞춰 크롭)

  · 밑단 바닥 판·받침대 없이 깨끗하게 누끼(배경색에서 멀어지는 픽셀만 오브젝트로 판정 → 가장자리 2px 깎기 + 1.4px 페더 + 디프린지)
  · 접지 그림자는 여기서 굽지 않고 렌더러(villageGrowth.ts)가 기존 7개 건물과 같은 방향성(오른쪽 아래) 그림자를 얹는다

검사 프리뷰: tmp-qa/round10-growth/after-<name>-dark.png  (#222222 배경 위 흰 테두리·배경 잔여물 확인)

사용: python3 scripts/round10_growth_assets.py
"""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "growth", "raw")
OUT = os.path.join(ROOT, "public", "assets", "growth")
AUDIT = os.path.join(ROOT, "tmp-qa", "round10-growth")

NAMES = ["fountain", "flowerbed-1", "flowerbed-2", "stall", "lamp", "stage", "banner-1", "banner-2"]
TARGET_H = 512
BG_TOL = 24  # 배경색(≈36,36,36)과의 최대 채널 차이가 이보다 크면 오브젝트


def cutout(name: str) -> dict:
    src = os.path.join(RAW, f"{name}.png")
    im = Image.open(src).convert("RGB")
    a = np.asarray(im).astype(np.float32)
    h, w = a.shape[:2]
    # 배경색 — 테두리 고리 표본의 중앙값
    ring = np.concatenate([a[:8, :].reshape(-1, 3), a[-8:, :].reshape(-1, 3), a[:, :8].reshape(-1, 3), a[:, -8:].reshape(-1, 3)])
    bg = np.median(ring, axis=0)
    dist = np.abs(a - bg).max(axis=2)
    mask = dist > BG_TOL

    # 배경에서 시작하는 플러드필로 '바깥 배경'만 떼어 낸다 — 오브젝트 안쪽의 어두운 그림자(틈)는 건드리지 않는다
    outside = np.zeros((h, w), dtype=bool)
    outside[0, :] = ~mask[0, :]
    outside[-1, :] = ~mask[-1, :]
    outside[:, 0] = ~mask[:, 0]
    outside[:, -1] = ~mask[:, -1]
    # 연결된 배경 영역 확장(반복 라벨링으로 빠르게)
    bg_component = ~mask
    lab, n = ndimage.label(bg_component)
    border_labels = set(np.unique(np.concatenate([lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]]))) - {0}
    outside = np.isin(lab, list(border_labels))
    obj = mask & ~outside
    # 가장 큰 연결 성분만 남긴다(작은 배경 잔여·그림자 조각 제거) + 먼지 제거
    lab2, n2 = ndimage.label(obj)
    if n2 > 0:
        sizes = ndimage.sum(obj, lab2, range(1, n2 + 1))
        keep = int(np.argmax(sizes)) + 1
        obj = lab2 == keep
    # 작은 구멍(≤40px)은 메운다
    holes = ndimage.binary_fill_holes(obj) & ~obj
    hl, hn = ndimage.label(holes)
    for i in range(1, hn + 1):
        if int((hl == i).sum()) <= 40:
            obj[hl == i] = True

    # 가장자리를 2px 깎아 어두운 배경 헤일로를 없앤다(얇은 가로등 기둥·깃발 꼭지가 살아남도록 1px→2px 순)
    core = ndimage.binary_erosion(obj, iterations=2)
    if core.sum() < obj.sum() * 0.55:
        core = ndimage.binary_erosion(obj, iterations=1)
    # 부드러운 알파: 1.4px 가우시안 → 0~255
    alpha = ndimage.gaussian_filter(core.astype(np.float32), 1.4)
    alpha = np.clip((alpha - 0.12) / 0.76, 0, 1) * 255.0
    alpha[alpha < 8] = 0

    # 디프린지 — 경계 반투명 픽셀의 색을 안쪽 불투명 색으로 번지게(어두운 헤일로 제거)
    rgb = a.copy()
    interior = core
    dist_t, (iy, ix) = ndimage.distance_transform_edt(~interior, return_indices=True)
    edge = (alpha > 0) & (~interior) & (dist_t <= 4.5)
    rgb[edge] = a[iy[edge], ix[edge]]

    arr = np.zeros((h, w, 4), dtype=np.float32)
    arr[:, :, :3] = rgb
    arr[:, :, 3] = alpha

    ys, xs = np.where(alpha > 0)
    y0, y1 = ys.min(), ys.max() + 1
    x0, x1 = xs.min(), xs.max() + 1
    pad = 6
    y0 = max(0, y0 - pad)
    x0 = max(0, x0 - pad)
    y1 = min(h, y1 + pad)
    x1 = min(w, x1 + pad)
    crop = arr[y0:y1, x0:x1]
    out_im = Image.fromarray(np.clip(crop, 0, 255).astype(np.uint8), "RGBA")
    scale = TARGET_H / out_im.height
    out_im = out_im.resize((max(1, round(out_im.width * scale)), TARGET_H), Image.LANCZOS)
    dst = os.path.join(OUT, f"growth-{name}.png")
    out_im.save(dst, "PNG", optimize=True)

    os.makedirs(AUDIT, exist_ok=True)
    bgdark = Image.new("RGBA", out_im.size, (0x22, 0x22, 0x22, 255))
    bgdark.alpha_composite(out_im)
    bgdark.convert("RGB").save(os.path.join(AUDIT, f"after-{name}-dark.png"))

    # 흰 테두리 검사
    aa = np.asarray(out_im).astype(np.float32)
    r, g, b, al = aa[..., 0], aa[..., 1], aa[..., 2], aa[..., 3]
    solid = al >= 128
    empty = al < 128
    ed = solid & (np.roll(empty, 1, 0) | np.roll(empty, -1, 0) | np.roll(empty, 1, 1) | np.roll(empty, -1, 1))
    ed[0, :] = ed[-1, :] = ed[:, 0] = ed[:, -1] = False
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = (aa[..., :3].max(2) - aa[..., :3].min(2)) / np.maximum(1, aa[..., :3].max(2))
    white_edge = ed & (lum >= 235) & (sat < 0.12)
    info = {
        "name": name,
        "size": list(out_im.size),
        "opaqueRatio": round(float(solid.mean()), 3),
        "edgePixels": int(ed.sum()),
        "whiteEdgeRatio": round(float(white_edge.sum()) / max(1, int(ed.sum())), 4),
        "cornerAlpha": [int(al[0, 0]), int(al[0, -1]), int(al[-1, 0]), int(al[-1, -1])],
    }
    print(f"growth-{name}.png {info['size']} opaque {info['opaqueRatio']} whiteEdge {info['whiteEdgeRatio']} corners {info['cornerAlpha']}")
    return info


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(AUDIT, exist_ok=True)
    infos = [cutout(n) for n in NAMES]
    # 컨택트 시트(검수용)
    sheet = Image.new("RGB", (4 * 420, 2 * 440), (0x22, 0x22, 0x22))
    dr = ImageDraw.Draw(sheet)
    for i, n in enumerate(NAMES):
        im = Image.open(os.path.join(OUT, f"growth-{n}.png")).convert("RGBA")
        im.thumbnail((400, 400), Image.LANCZOS)
        x = (i % 4) * 420 + (420 - im.width) // 2
        y = (i // 4) * 440 + 30 + (400 - im.height) // 2
        sheet.paste(im, (x, y), im)
        dr.text(((i % 4) * 420 + 8, (i // 4) * 440 + 8), f"growth-{n}", fill=(240, 230, 200))
    sheet.save(os.path.join(AUDIT, "sheet-dark.png"))
    print("sheet:", os.path.join(AUDIT, "sheet-dark.png"))


if __name__ == "__main__":
    main()
