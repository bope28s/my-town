#!/usr/bin/env python3
"""라운드13 2단계 — 안 B: 10개 부지 맞춤 최종 마을 배경(3040×1900) 빌드 스크립트.

원본: asset-src/village-bg/raw/redesign_c2.png (1280×800, AI 이미지 편집으로 만든 10개 부지 맞춤 배경)
  1) 1280×800 → 3040×1900 (Lanczos + 약한 UnsharpMask) 로 업스케일
  2) 현관 앞 디딤돌 3곳 보강 — 기존 배경의 디딤돌(도너)을 떼어내 문 앞에 합성
     · p8 (구름 호텔 2600,1140) 문 앞 (2600,1192) · (2588,1220)
     · p9 (무지개 학교 425,1185) 문 앞 (428,1240) · (438,1270)
     · p10 (별빛 천문대 2855,190) 문 앞 (2852,242) · (2816,238)
  3) 마스터(quality 92) · 배포용 public(quality 84, progressive) 저장

실행: python3 scripts/round13_village_bg.py
"""
import os

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "village-bg", "raw", "redesign_c2.png")
MASTER = os.path.join(ROOT, "asset-src", "village-bg", "village-bg-3040x1900-master.jpg")
OUT_PUBLIC = os.path.join(ROOT, "public", "assets", "img", "village-bg.jpg")

# (도너 중심 world x,y, 반폭, 반높이) → (목적지 world x,y)
STONE_LINKS = [
    # p8 구름 호텔 문 앞 — p8 위쪽 디딤돌(2540~2700, 900~965)에서 복사
    ((2656, 912, 36, 24), (2600, 1192)),
    ((2591, 935, 34, 20), (2588, 1220)),
    # p9 무지개 학교 문 앞 — 같은 돌을 조금 작게
    ((2574, 900, 28, 17), (428, 1240)),
    ((2670, 953, 26, 15), (438, 1270)),
    # p10 별빛 천문대 문 앞 — p10 자체 디딤돌(2660~2770, 170~260)에서 복사
    ((2688, 236, 34, 26), (2852, 242)),
    ((2744, 180, 32, 18), (2816, 238)),
]


def build() -> None:
    im = Image.open(RAW).convert("RGB")
    big = im.resize((3040, 1900), Image.LANCZOS)
    big = big.filter(ImageFilter.UnsharpMask(radius=1.6, percent=48, threshold=2))
    arr = np.asarray(big).astype(np.float32)
    H, W, _ = arr.shape
    out = arr.copy()
    for (sx, sy, hw, hh), (tx, ty) in STONE_LINKS:
        sx0, sy0 = sx + 0, sy + 300  # world → image (+300 top overhang)
        ty0 = ty + 300
        patch = arr[sy0 - hh: sy0 + hh, sx0 - hw: sx0 + hw].copy()
        ph, pw, _ = patch.shape
        yy, xx = np.mgrid[0:ph, 0:pw].astype(np.float32)
        nx = (xx - (pw - 1) / 2) / (pw / 2)
        ny = (yy - (ph - 1) / 2) / (ph / 2)
        r = np.sqrt(nx * nx + ny * ny)
        alpha = np.clip((1.0 - r) / 0.33, 0.0, 1.0)
        alpha = alpha * alpha * (3 - 2 * alpha)
        dy0, dx0 = ty0 - hh, tx - hw
        region = out[dy0: dy0 + ph, dx0: dx0 + pw]
        out[dy0: dy0 + ph, dx0: dx0 + pw] = region * (1 - alpha[..., None]) + patch * alpha[..., None]
    res = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
    res.save(MASTER, quality=92)
    res.save(OUT_PUBLIC, quality=84, progressive=True)
    print("saved", MASTER, OUT_PUBLIC, res.size)


if __name__ == "__main__":
    build()
