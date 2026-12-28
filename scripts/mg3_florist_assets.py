#!/usr/bin/env python3
"""3차 개편 — 꽃집 3D 클레이 에셋(봉오리·반개화·활짝·꽃병) 누끼·크롭·정규화

입력(images CLI 로 만든 원본, #222222 단색 배경): asset-src/florist2/raw/*.png
출력(투명 배경 RGBA): public/assets/florist2/*.png

  buds-sheet.png  (2×2) → bud-rose · bud-tulip · bud-sunflower · bud-daisy
  half-sheet.png  (2×2) → half-rose · half-tulip · half-sunflower · half-daisy
  bloom-sheet.png (2×2) → bloom-rose · bloom-tulip · bloom-sunflower · bloom-daisy
  vases.png       (1×2) → vase-tall · vase-round

  · 원본은 흰/크림 클레이(무채색) → 렌더러가 고른 꽃 색으로 파스텔 틴트한다
  · 배경색에서 멀어지는 픽셀만 오브젝트로 판정 → 가장자리 깎기 + 페더 + 디프린지
  · 접지 그림자는 렌더러가 따로 얹는다(여기서 굽지 않음)

검사 프리뷰: tmp-qa/mg3-florist/sheet-dark.png · sheet-cream.png

사용: python3 scripts/mg3_florist_assets.py
"""
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "florist2", "raw")
OUT = os.path.join(ROOT, "public", "assets", "florist2")
AUDIT = os.path.join(ROOT, "tmp-qa", "mg3-florist")

# (출력 이름, 원본 파일, 칸(행, 열), 목표 높이 px, 배경 허용 오차)
JOBS = []
for prefix, sheet in (("bud", "buds-sheet.png"), ("half", "half-sheet.png"), ("bloom", "bloom-sheet.png")):
    for i, name in enumerate(("rose", "tulip", "sunflower", "daisy")):
        JOBS.append((f"{prefix}-{name}", sheet, (i // 2, i % 2), 256, 26))
JOBS.append(("vase-tall", "vases.png", (0, 0), 320, 24))
JOBS.append(("vase-round", "vases.png", (0, 1), 320, 24))
# vases.png 는 1행(행 0) 2열 — 칸 수 계산은 파일 크기로 나눈다


def cell_box(w, h, row, col, rows, cols):
    x0 = round(col * w / cols)
    x1 = round((col + 1) * w / cols)
    y0 = round(row * h / rows)
    y1 = round((row + 1) * h / rows)
    return x0, y0, x1, y1


def cutout(name, sheet, cell, target_h, tol):
    src = os.path.join(RAW, sheet)
    im = Image.open(src).convert("RGB")
    W, H = im.size
    row, col = cell
    cols = 2
    rows = 2 if sheet != "vases.png" else 1
    x0, y0, x1, y1 = cell_box(W, H, row, col, rows, cols)
    a = np.asarray(im).astype(np.float32)[y0:y1, x0:x1]
    h, w = a.shape[:2]
    ring = np.concatenate([a[:8, :].reshape(-1, 3), a[-8:, :].reshape(-1, 3), a[:, :8].reshape(-1, 3), a[:, -8:].reshape(-1, 3)])
    bg = np.median(ring, axis=0)
    dist = np.abs(a - bg).max(axis=2)
    mask = dist > tol

    # 바깥 배경만 플러드필로 제거 (오브젝트 안쪽 어두운 틈은 보존)
    lab, _ = ndimage.label(~mask)
    border_labels = set(np.unique(np.concatenate([lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]]))) - {0}
    outside = np.isin(lab, list(border_labels))
    obj = mask & ~outside

    # 가장 큰 연결 성분만 (먼지·조각 제거)
    lab2, n2 = ndimage.label(obj)
    if n2 > 0:
        sizes = ndimage.sum(obj, lab2, range(1, n2 + 1))
        obj = lab2 == (int(np.argmax(sizes)) + 1)

    # 작은 구멍(≤80px) 메우기
    holes = ndimage.binary_fill_holes(obj) & ~obj
    hl, hn = ndimage.label(holes)
    for i in range(1, hn + 1):
        if int((hl == i).sum()) <= 80:
            obj[hl == i] = True

    core = ndimage.binary_erosion(obj, iterations=2)
    if core.sum() < obj.sum() * 0.55:
        core = ndimage.binary_erosion(obj, iterations=1)

    alpha = ndimage.gaussian_filter(core.astype(np.float32), 1.4)
    alpha = np.clip((alpha - 0.12) / 0.76, 0, 1) * 255.0
    alpha[alpha < 8] = 0

    # 디프린지 — 경계 반투명 픽셀 색을 안쪽 불투명 색으로
    rgb = a.copy()
    dist_t, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    edge = (alpha > 0) & (~core) & (dist_t <= 4.5)
    rgb[edge] = a[iy[edge], ix[edge]]

    arr = np.zeros((h, w, 4), dtype=np.float32)
    arr[:, :, :3] = rgb
    arr[:, :, 3] = alpha

    ys, xs = np.where(alpha > 0)
    if len(ys) == 0:
        raise RuntimeError(f"empty cutout: {name}")
    yy0, yy1 = ys.min(), ys.max() + 1
    xx0, xx1 = xs.min(), xs.max() + 1
    pad = 6
    yy0 = max(0, yy0 - pad)
    xx0 = max(0, xx0 - pad)
    yy1 = min(h, yy1 + pad)
    xx1 = min(w, xx1 + pad)
    crop = arr[yy0:yy1, xx0:xx1]
    out_im = Image.fromarray(np.clip(crop, 0, 255).astype(np.uint8), "RGBA")
    scale = target_h / out_im.height
    out_im = out_im.resize((max(1, round(out_im.width * scale)), target_h), Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    out_im.save(os.path.join(OUT, f"{name}.png"), "PNG", optimize=True)
    print(f"florist2/{name}.png {out_im.size}")


def main() -> None:
    for job in JOBS:
        cutout(*job)
    os.makedirs(AUDIT, exist_ok=True)
    names = [j[0] for j in JOBS]
    for suffix, rgb in (("dark", (0x22, 0x22, 0x22)), ("cream", (0xFA, 0xF5, 0xEA))):
        cols = 6
        rows = (len(names) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * 200, rows * 220), rgb)
        dr = ImageDraw.Draw(sheet)
        for i, n in enumerate(names):
            im = Image.open(os.path.join(OUT, f"{n}.png")).convert("RGBA")
            im.thumbnail((180, 180), Image.LANCZOS)
            x = (i % cols) * 200 + (200 - im.width) // 2
            y = (i // cols) * 220 + 26 + (180 - im.height) // 2
            sheet.paste(im, (x, y), im)
            dr.text(((i % cols) * 200 + 6, (i // cols) * 220 + 6), n, fill=(240, 230, 200) if suffix == "dark" else (60, 50, 40))
        sheet.save(os.path.join(AUDIT, f"sheet-{suffix}.png"))
    print("sheets:", AUDIT)


if __name__ == "__main__":
    main()
