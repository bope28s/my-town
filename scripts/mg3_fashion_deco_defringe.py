#!/usr/bin/env python3
"""3차 부티크 와펜·장식 6종 누끼 재정리 (하얀/크림 프린지 제거)

원본: asset-src/raw/fashion-decos.png (3×2 시트, 크림 스튜디오 배경 + 부드러운 그림자)
출력: public/assets/fashion/deco-{ribbon,button,star,flower,heart,pearl}.png (덮어쓰기, 원본은 백업)

이전 누끼(remove_bg / remove_bg_tight)는 그림자와 배경 사이의 연한 크림 띠를 물체 테두리로
함께 남겨, 어두운 배경·분홍 원피스 위에서 지저분한 하얀 프린지로 보였다.

  · 색 오브젝트 5종: 배경 대비 '비율 색도(ratio chroma)' 로 물체만 분리
      ratio = px / bg,  chroma = |ratio − mean(ratio)|
    그림자는 ratio 가 거의 (k,k,k) 에 가까워 색도가 낮고, 핑크·노랑·초록·보라·크림 물체는
    색도가 뚜렷하다. 큰 연결 성분만 남기고 구멍(단추 크림 면·꽃술)을 메운 뒤,
    테두리 2px 깎기 + 경계 색을 안쪽 불투명 색으로 바꿔치기(디프린지) + 부드러운 알파.
  · 진주 3구슬: 배경과 거의 같은 크림색이라 색도로는 안쪽이 비어 버린다 → 하이패스 명암의
    원형 윤곽을 Hough 원으로 찾아 세 원의 합집합을 마스크로 쓴다(반지름 −1.5px 안쪽 + 디프린지).
  · 꽃: 핑크 꽃잎의 밝은 림(하이라이트)은 색도가 낮고, 꽃잎에 반사된 핑크빛 접지 그림자는
    색도가 높아 색도 임계값만으로는 둘을 가를 수 없다(림이 깎이거나 그림자가 붙는다).
    꽃잎은 색상(hue) < 17.5°(분홍), 그림자는 20° 이상(따뜻한 베이지)이라 색상으로 가르고,
    가운데 노란 꽃술은 (g−b) 노랑 조건으로 더한 뒤 구멍을 메운다. 테두리 1px 안쪽으로 깎고
    안쪽 꽃잎 색으로 디프린지, 알파 프리멀티플라이 리샘플로 어두운 배경에서도 밝은 띠가 없다.

검사용 컨택트 시트: tmp-qa/mg3-fix/deco-after.png (어두운 #222222 · 분홍 #F1ABAB 배경)
사용: python3 scripts/mg3_fashion_deco_defringe.py
"""
import os
import shutil
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "raw", "fashion-decos.png")
OUT = os.path.join(ROOT, "public", "assets", "fashion")
BACKUP = os.path.join(ROOT, "asset-src", "backup", "fashion-deco-pre-defringe")
QA = os.path.join(ROOT, "tmp-qa", "mg3-fix")

NAMES = ["ribbon", "button", "star", "flower", "heart", "pearl"]
CELL = 416

# 오브젝트별 색·모양 기준 (그림자 배제)
#  · mode chroma: 비율 색도 |ratio − mean(ratio)| 임계값 (그림자는 거의 무채색 → 낮음)
#  · mode hue   : 물체 고유 색 방향(rc 단위벡터)으로의 투영값 — 보라 하트처럼 채도는 낮지만
#                 색상이 그림자(따뜻한 베이지)와 반대 방향인 경우(그림자 투영값은 음수)
#  · mode green : 초록 링의 g>r 우세(비율) — 단추 그림자는 따뜻한 베이지라 g<r
#  · bg_min     : (b비율 − g비율) 하한 — 핑크 물체(꽃잎·리본)에 붉게 반사된 그림자는 b<g 로
#                 떨어지므로 배제한다. 꽃술(노랑)처럼 가운데 있는 저채도 부위는 fill 로 되찾는다.
OBJ_CFG = {
    "ribbon": {"mode": "chroma", "t": 0.110, "bg_min": -0.050, "fill": True},
    "button": {"mode": "green", "t": 0.016, "bg_min": None, "fill": True},
    "star": {"mode": "chroma", "t": 0.150, "bg_min": None, "fill": False},
    "flower": {"mode": "chroma", "t": 0.110, "bg_min": -0.020, "fill": True},
    "heart": {"mode": "hue", "t": 0.045, "bg_min": None, "fill": False},
}
MIN_DIST = 14.0
MAX_DIM = 150


def cell_of(idx: int) -> np.ndarray:
    r, c = divmod(idx, 3)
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


def finish_mask(mask: np.ndarray, cell: np.ndarray, erode_px: int = 2, defringe_px: float = 5.0, sigma: float = 1.0, premult: bool = False) -> Image.Image:
    """마스크 → 가장자리 깎기 · 디프린지 · 안티알리아스 알파 → 150px 정규화 RGBA"""
    core = ndimage.binary_erosion(mask, iterations=erode_px)
    soft = ndimage.gaussian_filter(core.astype(np.float32), sigma)
    alpha = np.clip((soft - 0.40) / 0.50, 0, 1)
    alpha[alpha < 0.02] = 0

    # 경계(알파>0 이지만 core 바깥)의 색을 가장 가까운 안쪽 불투명 색으로 바꿔치기
    dist_t, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    rgb = cell.copy()
    edge = (alpha > 0) & (~core)
    rgb[edge] = cell[iy[edge], ix[edge]]
    _ = dist_t

    ys, xs = np.where(alpha > 0.04)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    arr = np.dstack([np.clip(rgb, 0, 255), alpha * 255.0]).astype(np.uint8)
    im = Image.fromarray(arr, "RGBA").crop((x0, y0, x1, y1))
    scale = MAX_DIM / max(im.size)
    size = (max(1, round(im.width * scale)), max(1, round(im.height * scale)))
    if premult:
        # 알파 프리멀티플라이로 리샘플 — 투명 픽셀의 검은 RGB 가 가장자리로 새지 않게
        a = np.asarray(im).astype(np.float32) / 255.0
        a[:, :, :3] *= a[:, :, 3:4]
        pre = Image.fromarray(np.clip(a * 255.0, 0, 255).astype(np.uint8), "RGBA").resize(size, Image.LANCZOS)
        out = np.asarray(pre).astype(np.float32) / 255.0
        out[:, :, :3] = np.where(out[:, :, 3:4] > 1e-4, out[:, :, :3] / np.maximum(out[:, :, 3:4], 1e-4), 0)
        return Image.fromarray(np.clip(out * 255.0, 0, 255).astype(np.uint8), "RGBA")
    return im.resize(size, Image.LANCZOS)


def cut_colored(name: str, cell: np.ndarray) -> Image.Image:
    bg = cell_bg(cell)
    sm = ndimage.gaussian_filter(cell, (1.0, 1.0, 0))
    ratio = sm / bg
    rc = ratio - ratio.mean(2, keepdims=True)
    chroma = np.sqrt((rc ** 2).sum(2))
    dist = np.sqrt(((sm - bg) ** 2).sum(2))
    cfg = OBJ_CFG[name]
    mode, t = cfg["mode"], cfg["t"]
    if mode == "chroma":
        score = chroma
    elif mode == "hue":
        # 물체 고유 색 방향 = 가장 색도가 강한 상위 5% 픽셀의 평균 색도 방향
        sel = chroma > np.quantile(chroma, 0.95)
        u = rc[sel].mean(0)
        u = u / max(1e-6, float(np.linalg.norm(u)))
        score = rc @ u
    else:
        score = ratio[:, :, 1] - ratio[:, :, 0]

    hard = (score > t) & (dist > MIN_DIST)
    if cfg["bg_min"] is not None:
        hard &= (ratio[:, :, 2] - ratio[:, :, 1]) > cfg["bg_min"]
    hard = ndimage.binary_opening(hard, iterations=1)
    hard = ndimage.binary_closing(hard, iterations=2)

    lab, k = ndimage.label(hard)
    best = None
    for j in range(1, k + 1):
        ys, xs = np.where(lab == j)
        if len(ys) < 100:
            continue
        score = len(ys) - np.hypot(ys.mean() - CELL / 2, xs.mean() - CELL / 2) * 5
        if best is None or score > best[0]:
            best = (score, j)
    if best is None:
        raise RuntimeError(f"no object found: {name}")
    mask = lab == best[1]
    # 구멍 메우기는 단추(크림 면)·꽃(가운데 꽃술)만 — 꽃잎·리본 꼬리 사이의 바깥 그림자 틈까지
    # 채우면 그림자 색이 남는다
    if cfg["fill"]:
        mask = ndimage.binary_fill_holes(mask)
    mask = ndimage.binary_opening(mask, iterations=1)
    return finish_mask(mask, cell, erode_px=2, defringe_px=5.0, sigma=1.15)


def cut_flower(cell: np.ndarray) -> Image.Image:
    """꽃 와펜 — 꽃잎(분홍 hue) + 꽃술(노랑) 마스크. 핑크빛 그림자·밝은 림 모두 보존한다."""
    bg = cell_bg(cell)
    sm = ndimage.gaussian_filter(cell, (1.2, 1.2, 0))
    R, G, B = sm[:, :, 0], sm[:, :, 1], sm[:, :, 2]
    mx = np.maximum(np.maximum(R, G), B)
    mn = np.minimum(np.minimum(R, G), B)
    sat = np.where(mx > 1, (mx - mn) / np.maximum(mx, 1), 0)
    # 빨강이 최대 채널일 때의 색상각(도): 분홍 꽃잎 0~15°, 베이지 그림자 20°+
    hue = np.where(mx - R < 1e-3, 60 * ((G - B) / np.maximum(mx - mn, 1e-3)), 999)
    pink = (R - G) / np.maximum(R, 1)
    yel = (G - B) / np.maximum(G, 1)
    fg = ((hue < 17.5) & (pink > 0.06) & (sat > 0.05)) | ((R > G) & (yel > 0.14) & (G > 150))
    fg &= np.abs(sm - bg).max(2) > 10
    hard = ndimage.binary_opening(fg, iterations=1)
    hard = ndimage.binary_closing(hard, iterations=2)

    lab, k = ndimage.label(hard)
    sizes = ndimage.sum(hard, lab, range(1, k + 1))
    if k == 0 or sizes.max() < 100:
        raise RuntimeError("no object found: flower")
    mask = lab == (1 + int(np.argmax(sizes)))
    mask = ndimage.binary_fill_holes(mask)  # 가운데 노란 꽃술·꽃잎 사이 안쪽 그늘
    mask = ndimage.binary_opening(mask, iterations=1)
    return finish_mask(mask, cell, erode_px=1, defringe_px=5.0, sigma=1.1, premult=True)


def cut_pearl(cell: np.ndarray) -> Image.Image:
    """진주 3구슬 — 하이패스 명암의 원형 윤곽을 Hough 원으로 찾아 원 합집합 마스크"""
    lum = cell @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    bgsub = lum - ndimage.gaussian_filter(lum, 25)
    sm = ndimage.gaussian_filter(bgsub, 1.2)
    g = np.hypot(np.gradient(sm, axis=0), np.gradient(sm, axis=1))
    g8 = np.clip(g * 30, 0, 255).astype(np.uint8)

    found = cv2.HoughCircles(
        g8, cv2.HOUGH_GRADIENT, dp=1, minDist=45, param1=80, param2=24, minRadius=46, maxRadius=60
    )
    if found is None or len(found[0]) < 3:
        raise RuntimeError("pearl circles not found")
    # 잡원(진주 사이를 가로지르는 큰 원) 제외: 반지름 46~60 & 세 원의 중심 간격이 충분한 조합
    cands = [c for c in found[0] if 46 <= c[2] <= 60]
    circles = sorted(cands[:3], key=lambda c: c[1])  # 위→아래
    if len(circles) != 3:
        raise RuntimeError(f"pearl circles incomplete: {cands[:5]}")
    yy, xx = np.mgrid[0:CELL, 0:CELL].astype(np.float32)

    # 원반 합집합의 부드러운 알파 (경계 1.4px 페더)
    alpha = np.zeros((CELL, CELL), dtype=np.float32)
    for cx, cy, r in circles:
        d = np.hypot(xx - cx, yy - cy)
        rr = float(r) - 1.5
        alpha = np.maximum(alpha, np.clip((rr - d) / 1.4 + 0.5, 0, 1))

    core = alpha >= 0.999
    core = ndimage.binary_erosion(core, iterations=1)
    dist_t, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    rgb = cell.copy()
    edge = alpha > 0
    edge &= ~core
    rgb[edge] = cell[iy[edge], ix[edge]]
    # 원 가장자리 전체를 core 색으로 한 번 더 정리(디프린지)
    edge_far = (alpha > 0) & (dist_t <= 6.0)
    rgb[edge_far] = cell[iy[edge_far], ix[edge_far]]

    ys, xs = np.where(alpha > 0.02)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    arr = np.dstack([np.clip(rgb, 0, 255), alpha * 255.0]).astype(np.uint8)
    im = Image.fromarray(arr, "RGBA").crop((x0, y0, x1, y1))
    scale = MAX_DIM / max(im.size)
    return im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)


def contact_sheet(items, path: str) -> None:
    S = 3
    W = H = 170 * S
    sheet = Image.new("RGB", (W * len(items), H * 2), (0, 0, 0))
    for i, (name, im) in enumerate(items):
        im2 = im.resize((im.width * S, im.height * S), Image.LANCZOS)
        for row, bgc in enumerate([(34, 34, 34), (241, 171, 171)]):
            tile = Image.new("RGB", (W, H), bgc)
            tile.paste(im2, ((W - im2.width) // 2, (H - im2.height) // 2), im2)
            sheet.paste(tile, (i * W, row * H))
    sheet.save(path)


def main() -> None:
    # 선택한 이름만 다시 만들 수 있다: python3 scripts/mg3_fashion_deco_defringe.py flower
    only = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    os.makedirs(BACKUP, exist_ok=True)
    os.makedirs(QA, exist_ok=True)
    items = []
    for i, name in enumerate(NAMES):
        src = os.path.join(OUT, f"deco-{name}.png")
        bak = os.path.join(BACKUP, f"deco-{name}.png")
        if os.path.exists(src) and not os.path.exists(bak):
            shutil.copy2(src, bak)
        if only is not None and name not in only:
            items.append((name, Image.open(src).convert("RGBA")))
            continue
        cell = cell_of(i)
        if name == "flower":
            im = cut_flower(cell)
        elif name == "pearl":
            im = cut_pearl(cell)
        else:
            im = cut_colored(name, cell)
        im.save(src, "PNG", optimize=True)
        items.append((name, im))
        print(f"fashion/deco-{name}.png {im.size}")
    contact_sheet(items, os.path.join(QA, "deco-after.png"))


if __name__ == "__main__":
    main()
