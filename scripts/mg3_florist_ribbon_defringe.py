#!/usr/bin/env python3
"""꽃집 리본 활 4종 누끼 재정리 (하얀/크림 프린지 제거)

원본: asset-src/raw/florist-ribbons.png (2×2 시트, 크림 스튜디오 배경 + 부드러운 그림자)
출력: public/assets/florist/ribbon-{pink,sage,butter,lavender}.png (덮어쓰기, 원본은 백업)

기존 누끼(remove_bg)는 활 옆·아래의 연한 크림 그림자 띠를 활 테두리로 함께 남겨,
무대에 매단 활 둘레에 지저분한 하얀 종이 프린지가 보였다.

  · 배경 대비 비율 색도(ratio chroma) 방향으로의 투영값(핑크·버터·라벤더) 또는
    초록 우세(세이지: g − r 비율)로 활만 분리 → 그림자(따뜻한 베이지) 배제
  · 핑크 활은 붉게 반사된 그림자(b<g)를 추가로 배제
  · 작은 접힘 구멍은 메우고, 바깥 그림자 틈은 살린다(구멍 메우기는 활 안쪽에 갇힌 것만)
  · 테두리 2px 깎기 + 경계 색을 안쪽 불투명 색으로 바꿔치기(디프린지) + 부드러운 알파

검사용 컨택트 시트: tmp-qa/mg3-fix/florist-ribbon-after.png
사용: python3 scripts/mg3_florist_ribbon_defringe.py
"""
import os
import shutil

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "raw", "florist-ribbons.png")
OUT = os.path.join(ROOT, "public", "assets", "florist")
BACKUP = os.path.join(ROOT, "asset-src", "backup", "florist-ribbon-pre-defringe")
QA = os.path.join(ROOT, "tmp-qa", "mg3-fix")

NAMES = ["pink", "sage", "butter", "lavender"]
CELL = 512
MAX_DIM = 180

# (mode, 임계값, b−g 하한)
CFG = {
    "pink": ("proj", 0.090, -0.030),
    "sage": ("green", 0.020, None),
    "butter": ("proj", 0.120, None),
    "lavender": ("proj", 0.065, None),
}


def cell_of(idx: int) -> np.ndarray:
    r, c = divmod(idx, 2)
    im = Image.open(RAW).convert("RGB").crop((c * CELL, r * CELL, (c + 1) * CELL, (r + 1) * CELL))
    return np.asarray(im).astype(np.float32)


def cell_bg(cell: np.ndarray) -> np.ndarray:
    ring = np.concatenate(
        [
            cell[:10].reshape(-1, 3),
            cell[-10:].reshape(-1, 3),
            cell[:, :10].reshape(-1, 3),
            cell[:, -10:].reshape(-1, 3),
        ]
    )
    return np.median(ring, axis=0)


def cut(name: str, cell: np.ndarray) -> Image.Image:
    bg = cell_bg(cell)
    sm = ndimage.gaussian_filter(cell, (1.0, 1.0, 0))
    ratio = sm / bg
    rc = ratio - ratio.mean(2, keepdims=True)
    chroma = np.sqrt((rc ** 2).sum(2))
    dist = np.sqrt(((sm - bg) ** 2).sum(2))

    mode, t, bg_min = CFG[name]
    if mode == "proj":
        # 활 고유 색 방향 = 가장 색도가 강한 상위 5% 픽셀의 평균 색도 방향
        sel = chroma > np.quantile(chroma, 0.95)
        u = rc[sel].mean(0)
        u = u / max(1e-6, float(np.linalg.norm(u)))
        score = rc @ u
    else:
        score = ratio[:, :, 1] - ratio[:, :, 0]

    hard = (score > t) & (dist > 18)
    if bg_min is not None:
        hard &= (ratio[:, :, 2] - ratio[:, :, 1]) > bg_min
    hard = ndimage.binary_opening(hard, iterations=2)
    hard = ndimage.binary_closing(hard, iterations=3)

    lab, k = ndimage.label(hard)
    sizes = ndimage.sum(hard, lab, range(1, k + 1))
    mask = lab == (int(np.argmax(sizes)) + 1)
    # 활 안쪽 접힘에 생긴 작은 구멍만 메운다 (바깥 그림자 틈은 원래 열려 있어 영향 없음)
    holes = ndimage.binary_fill_holes(mask) & ~mask
    hl, hn = ndimage.label(holes)
    for j in range(1, hn + 1):
        if int((hl == j).sum()) <= 2500:
            mask[hl == j] = True
    mask = ndimage.binary_opening(mask, iterations=2)

    core = ndimage.binary_erosion(mask, iterations=2)
    soft = ndimage.gaussian_filter(core.astype(np.float32), 2.5)
    alpha = np.clip((soft - 0.40) / 0.50, 0, 1)
    alpha[alpha < 0.02] = 0

    # 디프린지 — 경계 색을 가장 가까운 안쪽 불투명 색으로
    _, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    rgb = cell.copy()
    edge = (alpha > 0) & (~core)
    rgb[edge] = cell[iy[edge], ix[edge]]

    ys, xs = np.where(alpha > 0.04)
    arr = np.dstack([np.clip(rgb, 0, 255), alpha * 255.0]).astype(np.uint8)
    im = Image.fromarray(arr, "RGBA").crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    scale = MAX_DIM / max(im.size)
    return im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)


def contact_sheet(items, path: str) -> None:
    S = 3
    W = H = 200 * S
    sheet = Image.new("RGB", (W * len(items), H * 2), (0, 0, 0))
    for i, (name, im) in enumerate(items):
        im2 = im.resize((im.width * S, im.height * S), Image.LANCZOS)
        for row, bgc in enumerate([(34, 34, 34), (241, 171, 171)]):
            tile = Image.new("RGB", (W, H), bgc)
            tile.paste(im2, ((W - im2.width) // 2, (H - im2.height) // 2), im2)
            sheet.paste(tile, (i * W, row * H))
    sheet.save(path)


def main() -> None:
    os.makedirs(BACKUP, exist_ok=True)
    os.makedirs(QA, exist_ok=True)
    items = []
    for i, name in enumerate(NAMES):
        src = os.path.join(OUT, f"ribbon-{name}.png")
        bak = os.path.join(BACKUP, f"ribbon-{name}.png")
        if os.path.exists(src) and not os.path.exists(bak):
            shutil.copy2(src, bak)
        im = cut(name, cell_of(i))
        im.save(src, "PNG", optimize=True)
        items.append((name, im))
        print(f"florist/ribbon-{name}.png {im.size}")
    contact_sheet(items, os.path.join(QA, "florist-ribbon-after.png"))


if __name__ == "__main__":
    main()
