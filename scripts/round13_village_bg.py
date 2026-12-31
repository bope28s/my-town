#!/usr/bin/env python3
"""라운드13 2단계 — 안 B: 10개 부지 맞춤 최종 마을 배경(3040×1900) 빌드 스크립트.

원본: asset-src/village-bg/raw/redesign_c2.png (1280×800, AI 이미지 편집으로 만든 10개 부지 맞춤 배경)
  1) 1280×800 → 3040×1900 (Lanczos + 약한 UnsharpMask) 로 업스케일
  2) 라운드13 2단계 후속(공터 정중앙 재배치) — 건물을 각 둥근 잔디 마당의 시각적 정중앙으로 옮긴 뒤
     문 앞(doorFrontOf = 부지 y+42)이 돌길/디딤돌에서 떨어지는 부지에, 기존 배경의 디딤돌(도너)을 떼어
     문 앞~돌길 사이를 끊김 없이 잇는 디딤돌을 합성한다.
     · p2 꽃송이 꽃집 (1055,302) 문 앞 (1055,344) → 왼쪽 자연 디딤돌 1칸
     · p5 햇살 농장 (1185,1405) 문 앞 (1185,1447) → 서쪽 자연 디딤돌까지 4칸
     · p6 알록 화실 (579,630) 문 앞 (579,672) → 고리길까지 3칸
     · p7 별빛 음악실 (1753,849) 문 앞 (1753,891) → 아래 돌길까지 2칸
     · p8 구름 호텔 (2670,1145) 문 앞 (2670,1187) → 건물 서쪽을 돌아 북쪽 디딤돌 길까지 7칸
     · p9 무지개 학교 (345,1139) 문 앞 (345,1181) → 남쪽 돌길까지 3칸
     · p10 별빛 천문대 (2826,130) 문 앞 (2826,172) → 왼쪽 디딤돌까지 1칸
     (p1·p3·p4 는 문 앞이 이미 돌길·디딤돌에 닿아 있다)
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
# 도너는 모두 원본 배경(arr)의 자연 디딤돌 — 여러 목적지가 같은 도너를 다시 써도 된다(원본은 변하지 않음).
STONE_LINKS = [
    # p2 꽃송이 꽃집 문 앞 (1055,344) — 왼쪽 자연 디딤돌 (997,369)까지 한 칸
    ((2515, 711, 26, 17), (1048, 357)),
    # p5 햇살 농장 문 앞 (1185,1447) — 서쪽 자연 디딤돌 (1005,1281)까지 4칸 (마당 남서쪽을 가로지른다)
    ((2516, 775, 31, 20), (1140, 1444)),
    ((2470, 736, 35, 22), (1092, 1420)),
    ((2560, 746, 37, 21), (1050, 1385)),
    ((2514, 475, 36, 20), (1014, 1340)),
    # p6 알록 화실 문 앞 (579,672) — 고리길 (592,785)까지 3칸
    ((2514, 475, 36, 20), (580, 706)),
    ((2424, 562, 35, 23), (585, 736)),
    ((2516, 775, 31, 20), (590, 762)),
    # p7 별빛 음악실 문 앞 (1753,891) — 아래 돌길 (1753,957)까지 2칸
    ((2515, 711, 26, 17), (1753, 917)),
    ((2616, 828, 22, 14), (1753, 941)),
    # p8 구름 호텔 문 앞 (2670,1187) — 건물 서쪽 여백을 돌아 북쪽 디딤돌 길 (2574,898)까지 7칸
    ((2515, 711, 26, 17), (2618, 1196)),
    ((2471, 502, 25, 16), (2574, 1170)),
    ((2516, 775, 31, 20), (2544, 1126)),
    ((2470, 736, 35, 22), (2536, 1073)),
    ((2560, 746, 37, 21), (2540, 1019)),
    ((2514, 475, 36, 20), (2548, 964)),
    ((2616, 828, 22, 14), (2556, 922)),
    # p9 무지개 학교 문 앞 (345,1181) — 남쪽 돌길까지 3칸
    ((2515, 711, 26, 17), (347, 1223)),
    ((2516, 775, 31, 20), (356, 1257)),
    ((2470, 736, 35, 22), (371, 1291)),
    # p10 별빛 천문대 문 앞 (2826,172) — 왼쪽 디딤돌 (2744,180)까지 한 칸
    ((2616, 828, 22, 14), (2796, 177)),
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
