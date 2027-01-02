#!/usr/bin/env python3
"""v3.0 후속 — 광장 무대 3D 클레이 소품 6종 누끼·정리 (public/assets/stage/*.png).

원본은 `images` CLI 로 만든 순백 배경(#FFFFFF) 이미지(asset-src/stage-raw/*.png).
  balloons.png      풍선 묶음 (핑크·하늘·크림 3구 + 얇은 줄)
  garland.png       삼각 깃발 가랜드 (코랄·세이지·크림·라벤더)
  party-table.png   크림 식탁보 파티 테이블
  gift-box.png      파스텔 핑크 리본 선물 상자
  stage-banner.png  나무 기둥 2개 달린 네이비/골드 무대 배너
  lantern.png       따뜻한 노란 불빛 광장 랜턴

v3.0 후속(clay cake) — 생일 파티 촛불·빵 토큰 2종:
  birthday-cake.png 생일 파티 테이블 위 딸기 크림 미니 케이크 + 촛불 2개(촛불 2D 도형 대체)
  token-baker.png   한 컷 추억첩 빵집 대체 토큰 — 딸기 크림 미니 케이크(‘빵’ 글자 스티커 대체)
  token-composer.png 한 컷 추억첩 작곡가 대체 토큰 — 라벤더 3D 클레이 음표(‘♪’ 글자 스티커 대체)

누끼 규칙(기존 process_assets_stage2.cut_flat_strict 와 같은 계열 — 평평한 흰 배경판 전용):
  · 테두리에서 이어진 '흰색에 가까운 중성 픽셀'(채도 낮음)만 배경으로 본다 → 크림 식탁보·크림 풍선처럼
    색기가 도는 밝은 면은 배경으로 뚫리지 않는다.
  · 바닥 그림자는 중성 회색이라 배경 후보에 함께 넣어 정리한다(d_main 개체별 조정).
  · 물체에 둘러싸여 테두리 플러드필이 닿지 못한 '진짜 순백' 구멍(리본 고리·랜턴 손잡이)만 따로 뚫는다.
  · 경계는 erode·가우시안 소프트 알파 + 안쪽 불투명 색으로 디프린지(흰 테두리 방지).
  · 오토크롭(투명 여백 제거 + 2px 패딩) 후 최대 변 기준으로 premultiplied 리샘플.

Run: python3 scripts/process_assets_stage.py [balloons garland ...]
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RAW_DIR = os.path.join(ROOT, "asset-src", "stage-raw")
OUT_DIR = os.path.join(ROOT, "public", "assets", "stage")

# id: (d_main, chroma_max, d_core, max_dim, punch_holes)
SPECS = {
    "balloons": dict(d_main=36.0, chroma_max=7.0, d_core=5.0, max_dim=480, holes=True),
    "garland": dict(d_main=32.0, chroma_max=7.0, d_core=5.0, max_dim=960, holes=True),
    "party-table": dict(d_main=26.0, chroma_max=7.0, d_core=5.0, max_dim=520, holes=True),
    "gift-box": dict(d_main=28.0, chroma_max=7.0, d_core=5.0, max_dim=440, holes=True),
    "stage-banner": dict(d_main=28.0, chroma_max=7.0, d_core=5.0, max_dim=620, holes=True),
    "lantern": dict(d_main=28.0, chroma_max=7.0, d_core=5.0, max_dim=380, holes=True),
    # 크림 프로스팅(밝은 크림색)은 색기가 있어 배경으로 뚫리지 않는다 — d_main 24 로 흰 배경·연한 회백 테두리만 정리
    "birthday-cake": dict(d_main=24.0, chroma_max=7.0, d_core=5.0, max_dim=480, holes=False),
    "token-baker": dict(d_main=24.0, chroma_max=7.0, d_core=5.0, max_dim=400, holes=False),
    "token-composer": dict(d_main=24.0, chroma_max=7.0, d_core=5.0, max_dim=360, holes=False),
}


def flood_from_border(cand: np.ndarray) -> np.ndarray:
    lab, _n = ndimage.label(cand)
    border = set(np.unique(np.r_[lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]]))
    border.discard(0)
    return np.isin(lab, list(border))


def punch_pure_white_holes(arr: np.ndarray, fg: np.ndarray, tol=12.0) -> np.ndarray:
    """물체 안쪽에 갇힌 '진짜 순백' 구멍만 뚫는다 (리본 고리·손잡이 고리)."""
    bg = np.array([255.0, 255.0, 255.0], np.float32)
    dist = np.sqrt(((arr - bg) ** 2).sum(2))
    chroma = arr.max(2) - arr.min(2)
    hole = fg & (dist < tol) & (chroma < 6.0)
    lab, n = ndimage.label(hole)
    out = fg.copy()
    for i in range(1, n + 1):
        m = lab == i
        area = int(m.sum())
        if area < 40:
            continue
        if float(dist[m].mean()) > 6.0:
            continue
        if float((dist[m] < 4.0).mean()) < 0.55:
            continue
        out[m] = False
    return out


def cut_stage_prop(im: Image.Image, d_main=28.0, chroma_max=7.0, d_core=5.0, holes=True, erode=1, sigma=0.8) -> Image.Image:
    rgb = im.convert("RGB")
    arr = np.asarray(rgb).astype(np.float32)
    ring = np.concatenate(
        [arr[:8].reshape(-1, 3), arr[-8:].reshape(-1, 3), arr[:, :8].reshape(-1, 3), arr[:, -8:].reshape(-1, 3)]
    )
    bg = np.median(ring, axis=0)
    dist = np.sqrt(((arr - bg) ** 2).sum(axis=2))
    chroma = arr.max(axis=2) - arr.min(axis=2)
    cand = ((dist < d_main) & (chroma < chroma_max)) | (dist < d_core)
    fg = ~flood_from_border(cand)
    # 배경 잡음 잔점 제거
    lab, n = ndimage.label(fg)
    if n > 1:
        sizes = ndimage.sum(fg, lab, range(1, n + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= max(60, sizes.max() * 0.004)}
        fg = np.isin(lab, list(keep))
    if holes:
        fg = punch_pure_white_holes(arr, fg)
    core = ndimage.binary_erosion(fg, iterations=erode) if erode > 0 else fg
    soft = ndimage.gaussian_filter(core.astype(np.float32), sigma)
    alpha = np.clip((soft - 0.35) / 0.5, 0, 1)
    alpha[alpha < 0.03] = 0
    _d, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    out_rgb = arr.copy()
    edge = (alpha > 0) & (~core)
    out_rgb[edge] = arr[iy[edge], ix[edge]]
    out_rgb[alpha == 0] = 0
    out = np.dstack([np.clip(out_rgb, 0, 255), alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def autocrop(im: Image.Image, pad=3) -> Image.Image:
    a = np.asarray(im)[..., 3]
    ys, xs = np.nonzero(a > 8)
    if len(xs) == 0:
        return im
    x0, x1 = max(0, xs.min() - pad), min(im.width, xs.max() + 1 + pad)
    y0, y1 = max(0, ys.min() - pad), min(im.height, ys.max() + 1 + pad)
    return im.crop((x0, y0, x1, y1))


def premult_resize(im: Image.Image, max_dim: int) -> Image.Image:
    w, h = im.size
    scale = min(1.0, max_dim / max(w, h))
    if scale >= 1.0:
        return im
    size = (max(1, round(w * scale)), max(1, round(h * scale)))
    a = np.asarray(im.convert("RGBA")).astype(np.float32) / 255.0
    a[..., :3] *= a[..., 3:4]
    pre = Image.fromarray(np.clip(a * 255.0, 0, 255).astype(np.uint8), "RGBA").resize(size, Image.LANCZOS)
    out = np.asarray(pre).astype(np.float32) / 255.0
    out[..., :3] = np.where(out[..., 3:4] > 1e-4, out[..., :3] / np.maximum(out[..., 3:4], 1e-4), 0)
    return Image.fromarray(np.clip(out * 255.0, 0, 255).astype(np.uint8), "RGBA")


def build_one(pid: str) -> None:
    spec = SPECS[pid]
    src_path = os.path.join(RAW_DIR, f"{pid}.png")
    im = Image.open(src_path)
    cut = cut_stage_prop(
        im,
        d_main=spec["d_main"],
        chroma_max=spec["chroma_max"],
        d_core=spec["d_core"],
        holes=spec["holes"],
    )
    cut = autocrop(cut, pad=3)
    out = premult_resize(cut, spec["max_dim"])
    os.makedirs(OUT_DIR, exist_ok=True)
    dst = os.path.join(OUT_DIR, f"{pid}.png")
    out.save(dst, "PNG", optimize=True)
    print(f"saved {os.path.relpath(dst, ROOT)} {out.size} {os.path.getsize(dst) // 1024}KB")


if __name__ == "__main__":
    ids = sys.argv[1:] or list(SPECS.keys())
    for pid in ids:
        build_one(pid)
