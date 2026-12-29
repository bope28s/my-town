#!/usr/bin/env python3
"""4차 보정 — 원목 받침대(pedestal.png) 새 누끼.

기존 받침대(asset-src/artist2/raw/kiln-sheet.png 아래-왼쪽 칸)는 다리가 4개 중 1개만 남고
3개가 잘려 나갔고(어두운 다리 그늘이 '접지 그림자'로 오인됨), 높은 stools 형태라 탁자 상판
깊이에 비해 세로로 길어 '한쪽 다리만 삐져나온' 그림이 됐다.

새 원본 asset-src/artist2/raw/pedestal-wide.png (images CLI 생성, 같은 3D 클레이 아카시아 원목):
  · 넓고 낮은 원형 상판 + 짧고 굵은 다리 3개 → 도자기보다 넓은 안정적인 받침대, 탁자 상판 안에 쏙 들어온다
누끼 규칙:
  · 배경 #232323 과 그림자는 무채색(sat<8) · 원목은 어두운 면도 따뜻한 색(sat>=8)
  · mask = (배경과의 거리 > 14) & (sat >= 8) → closing(2) → 바깥 플러드필 제거
    → 가장 큰 성분 → 안쪽 구멍 메움 → 안쪽 3px 깎기 → 페더 → 디프린지
  · 접지 그림자는 베이크하지 않는다(렌더러가 따로 얹는다)

출력: public/assets/artist2/pedestal.png (높이 320 정규화)
검수: tmp-qa/mg4/pedestal-check-{dark,green,cream}.png (#222222 · #4F6836 · #FAF5EA 배경 위)

사용: python3 scripts/mg4_pedestal_recut.py
"""
import os

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "artist2", "raw", "pedestal-wide.png")
OUT = os.path.join(ROOT, "public", "assets", "artist2", "pedestal.png")
AUDIT = os.path.join(ROOT, "tmp-qa", "mg4")
TARGET_H = 320


def main() -> None:
    im = Image.open(RAW).convert("RGB")
    a = np.asarray(im).astype(np.float32)
    h, w = a.shape[:2]
    ring = np.concatenate([a[:10, :].reshape(-1, 3), a[-10:, :].reshape(-1, 3), a[:, :10].reshape(-1, 3), a[:, -10:].reshape(-1, 3)])
    bg = np.median(ring, axis=0)
    dist = np.abs(a - bg).max(axis=2)
    sat = a.max(axis=2) - a.min(axis=2)
    print("bg", bg, "size", (w, h))

    mask = (dist > 14) & (sat >= 8)
    mask = ndimage.binary_closing(mask, iterations=2)

    lab, _ = ndimage.label(~mask)
    border = set(np.unique(np.concatenate([lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]]))) - {0}
    outside = np.isin(lab, list(border))
    obj = mask & ~outside

    lab2, n2 = ndimage.label(obj)
    sizes = ndimage.sum(obj, lab2, range(1, n2 + 1))
    obj = lab2 == (int(np.argmax(sizes)) + 1)

    # 안쪽 어두운 틈(다리 사이 배경이 갇힌 곳 등)은 오브젝트로 메운다
    holes = ndimage.binary_fill_holes(obj) & ~obj
    hl, hn = ndimage.label(holes)
    for i in range(1, hn + 1):
        if int((hl == i).sum()) <= 2500:
            obj[hl == i] = True

    # 어두운 접지 AO·그늘 경계 1~3px 를 잘라 내도록 안쪽으로 깎는다
    core = ndimage.binary_erosion(obj, iterations=3)
    alpha = ndimage.gaussian_filter(core.astype(np.float32), 1.3)
    alpha = np.clip((alpha - 0.1) / 0.8, 0, 1) * 255.0
    alpha[alpha < 8] = 0

    # 디프린지 — 가장자리 픽셀 색을 안쪽 불투명 색으로 채운다
    rgb = a.copy()
    _dt, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    edge = (alpha > 0) & (~core)
    rgb[edge] = a[iy[edge], ix[edge]]
    # 투명 픽셀에도 가장 가까운 오브젝트 색을 발라 축소 때 어두운 배경색이 섞이지 않게
    _d0, (iy0, ix0) = ndimage.distance_transform_edt(alpha == 0, return_indices=True)
    arr = np.zeros((h, w, 4), np.float32)
    arr[:, :, :3] = rgb[iy0, ix0]
    arr[:, :, 3] = alpha

    ys, xs = np.where(alpha > 0)
    yy0, yy1 = ys.min(), ys.max() + 1
    xx0, xx1 = xs.min(), xs.max() + 1
    pad = 6
    yy0 = max(0, yy0 - pad)
    xx0 = max(0, xx0 - pad)
    yy1 = min(h, yy1 + pad)
    xx1 = min(w, xx1 + pad)
    crop = arr[yy0:yy1, xx0:xx1]
    out_im = Image.fromarray(np.clip(crop, 0, 255).astype(np.uint8), "RGBA")
    scale = TARGET_H / out_im.height
    out_im = out_im.resize((max(1, round(out_im.width * scale)), TARGET_H), Image.LANCZOS)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    out_im.save(OUT, "PNG", optimize=True)
    print(f"pedestal.png {out_im.size} aspect {out_im.width / out_im.height:.3f}")

    # 검수 시트 — 유색 배경(#222222 · #4F6836 · #FAF5EA) 위 2배 확대
    os.makedirs(AUDIT, exist_ok=True)
    for name, rgb_bg in (("dark", (0x22, 0x22, 0x22)), ("green", (0x4F, 0x68, 0x36)), ("cream", (0xFA, 0xF5, 0xEA))):
        sheet = Image.new("RGB", (out_im.width * 2 + 30, out_im.height * 2 + 30), rgb_bg)
        big = out_im.resize((out_im.width * 2, out_im.height * 2), Image.LANCZOS)
        sheet.paste(big, (15, 15), big)
        sheet.save(os.path.join(AUDIT, f"pedestal-check-{name}.png"))

    al = np.asarray(out_im)[:, :, 3]
    H2, W2 = al.shape
    ys2, xs2 = np.where(al > 128)
    print("alpha bbox px:", xs2.min(), ys2.min(), xs2.max(), ys2.max(), "of", W2, H2)
    print("bbox fraction: x", round(xs2.min() / W2, 4), "to", round(xs2.max() / W2, 4),
          "y", round(ys2.min() / H2, 4), "to", round(ys2.max() / H2, 4))
    widths = (al > 128).sum(axis=1)
    print("width per row (every 5%):", [(round(k / 20, 2), int(widths[min(H2 - 1, int(H2 * k / 20))])) for k in range(20)])


if __name__ == "__main__":
    main()
