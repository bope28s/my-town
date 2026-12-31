#!/usr/bin/env python3
"""v1.1 — MODERATE 누끼 3종 보정 (Pillow/NumPy/SciPy만 사용, 이미지 재생성 없음).

  · furniture/florist_table.png : 앞 왼쪽 다리 사이에 남은 불투명 흰 슬랩(+검은 얼룩) 제거
  · vet/tool-snack.png          : 우측·하단 크림색 그림자 슬랩 제거 (사발 실루엣을 다각형으로 오려 냄)
  · vet/tool-bandage.png        : 하단·우측 크림색 그림자 슬랩 제거 (붕대 실루엣을 다각형으로 오려 냄)

사용: python3 scripts/v11_cutout_fix.py [--preview]   (--preview: public/assets 는 건드리지 않고 tmp-v11/preview-* 만 생성)
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets")
PREVIEW = "--preview" in sys.argv
PREVIEW_DIR = os.path.join(ROOT, "tmp-v11")


def load(path):
    return np.array(Image.open(os.path.join(A, path)).convert("RGBA")).astype(np.float32)


def save(path, arr, tag=""):
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    if PREVIEW:
        os.makedirs(PREVIEW_DIR, exist_ok=True)
        out.save(os.path.join(PREVIEW_DIR, f"preview-{tag or os.path.basename(path)}"), "PNG")
    else:
        out.save(os.path.join(A, path), "PNG", optimize=True)


def poly_mask(w, h, pts, ss=4, feather=0.8):
    """다각형 내부 = 1, 바깥 = 0. ss 배율로 그린 뒤 줄여 부드러운 경계(계단 없음)"""
    big = Image.new("L", (w * ss, h * ss), 0)
    d = ImageDraw.Draw(big)
    d.polygon([(x * ss, y * ss) for x, y in pts], fill=255)
    small = big.resize((w, h), Image.LANCZOS)
    m = np.array(small).astype(np.float32) / 255.0
    if feather > 0:
        from scipy import ndimage
        m = ndimage.gaussian_filter(m, feather)
    return np.clip(m, 0, 1)


def fix_florist_table():
    path = "furniture/florist_table.png"
    im = load(path)
    h, w = im.shape[:2]
    r, g, b, a = im[..., 0], im[..., 1], im[..., 2], im[..., 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / np.maximum(mx, 1)
    yy, xx = np.mgrid[0:h, 0:w]
    # 앞 왼쪽 다리 사이 구멍: x 44..112, y 134..200 — 나무(채도 0.24 이상)는 건드리지 않고
    # 밝은 중성 흰 슬랩(밝기>=225·채도<=0.18)과 그 안의 검은 얼룩(이미 투명)만 투명으로 만든다
    roi = (xx >= 44) & (xx <= 112) & (yy >= 133) & (yy <= 201)
    slab = roi & (a > 0) & (lum >= 222) & (sat <= 0.19)
    # 슬랩에 둘러싸인 어두운 얼룩(알파 0 영역)과 슬랩의 반투명 가장자리도 함께 정리
    edge = roi & (a > 0) & (a < 200) & (sat <= 0.25) & (lum >= 180)
    # 슬랩에 인접한 1px 안티에일리어싱 테두리(흰빛) 제거
    from scipy import ndimage
    near = ndimage.binary_dilation(slab, structure=np.ones((3, 3)), iterations=1)
    fringe = near & roi & (a > 0) & (lum >= 200) & (sat <= 0.22)
    clear = slab | edge | fringe
    im[clear] = 0
    save(path, im)
    return int(clear.sum())


# 사발(그릇) 바깥 실루엣 — 오른쪽·아래쪽 그림자 슬랩과 만나는 선을 따라 손으로 잡은 다각형 (170×134 기준)
SNACK_POLY = [
    (60, 6), (86, 5), (108, 10), (124, 20), (134, 31), (139, 44), (140, 55),
    (137, 66), (131, 76), (121, 86), (108, 94), (93, 100), (76, 102), (60, 100),
    (48, 93), (41, 86), (36, 76), (33, 66), (31, 55), (31, 43), (36, 29), (45, 17),
]

# 붕대(말이 + 펼친 거즈) 바깥 실루엣 — 오른쪽·아래쪽 그림자 슬랩과 만나는 선 (170×144 기준)
BANDAGE_POLY = [
    (60, 4), (80, 8), (96, 17), (106, 28), (119, 32), (133, 40), (141, 52), (141, 64),
    (136, 76), (128, 87), (117, 97), (108, 106), (100, 116), (92, 127), (82, 138),
    (74, 140), (62, 134), (44, 121), (26, 107), (8, 96), (4, 91), (12, 82), (28, 72),
    (34, 60), (36, 46), (43, 33), (50, 22), (55, 11),
]


def clip_to_poly(path, pts, post=None):
    from scipy import ndimage
    im = load(path)
    h, w = im.shape[:2]
    m = poly_mask(w, h, pts)
    im[..., 3] = im[..., 3] * m
    # 알파가 거의 0 인 픽셀은 완전히 투명하게
    im[im[..., 3] < 2] = 0
    if post is not None:
        im = post(im)
    # 본체와 떨어진 작은 잔여 조각(예: 사발 왼쪽 옆의 흰 부스러기) 제거 — 가장 큰 덩어리만 남긴다
    lab, n = ndimage.label(im[..., 3] > 8, structure=np.ones((3, 3)))
    if n > 1:
        sizes = ndimage.sum(np.ones_like(lab), lab, index=range(1, n + 1))
        keep = int(np.argmax(sizes)) + 1
        drop = (lab != 0) & (lab != keep)
        im[drop] = 0
    save(path, im)
    return int((im[..., 3] > 8).sum())


def snack_nub_cleanup(im):
    """사발 왼쪽 옅은 흰 프린지(알파 9~50 짜리 밝은 픽셀 띠) 정리 — x<=34, y 54..74 영역만"""
    h, w = im.shape[:2]
    r, g, b, a = im[..., 0], im[..., 1], im[..., 2], im[..., 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / np.maximum(mx, 1)
    yy, xx = np.mgrid[0:h, 0:w]
    zone = (xx <= 34) & (yy >= 54) & (yy <= 74)
    fringe = zone & (a > 0) & (a < 70) & (lum >= 225) & (sat <= 0.16)
    im[fringe] = 0
    return im


def main():
    n1 = fix_florist_table()
    print("florist_table: cleared px", n1)
    clip_to_poly("vet/tool-snack.png", SNACK_POLY, post=snack_nub_cleanup)
    print("tool-snack: clipped")
    clip_to_poly("vet/tool-bandage.png", BANDAGE_POLY)
    print("tool-bandage: clipped")


if __name__ == "__main__":
    main()
