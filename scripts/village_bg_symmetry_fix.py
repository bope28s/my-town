#!/usr/bin/env python3
"""마을 배경 좌우 확장 띠(320px) 좌우 대칭 제거 — AI 생성 띠 합성 스크립트 (라운드11 후속).

배경: 라운드11 에서 2400×1900 지도를 좌우로 320px 씩 넓혀 3040×1900(16:10) 로 만들 때
      가장자리 320px 띠를 거울 반전으로 채워 좌우가 거울처럼 대칭이었다.
      이 스크립트는 가운데 2400×1900 원본(asset-src/backup/village-bg-2400x1900.jpg)은
      픽셀 그대로 보존하고, 왼쪽 320px 띠(0..320)와 오른쪽 320px 띠(2720..3040)만
      AI 이미지 편집(`images --edit`)으로 새로 만든 결과(asset-src/village-bg/raw/gen_left.png,
      gen_right.png)를 정합·보정해 합친다.

원본 AI 출력과 정합(호모그래피, 출력→입력 1070×1900 프레임)은 ORB 특징점 + RANSAC 으로
구한 값을 고정해 두었다(결과가 같도록). 실행:

    python3 scripts/village_bg_symmetry_fix.py

산출물:
    asset-src/village-bg/village-bg-3040x1900-master.jpg  (무손실급 마스터, quality 92)
    public/assets/img/village-bg.jpg                      (게임 배포용, quality 84)
"""
import os

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CENTER = os.path.join(ROOT, "asset-src", "backup", "village-bg-2400x1900.jpg")
GEN_LEFT = os.path.join(ROOT, "asset-src", "village-bg", "raw", "gen_left.png")
GEN_RIGHT = os.path.join(ROOT, "asset-src", "village-bg", "raw", "gen_right.png")
MASTER = os.path.join(ROOT, "asset-src", "village-bg", "village-bg-3040x1900-master.jpg")
OUT_PUBLIC = os.path.join(ROOT, "public", "assets", "img", "village-bg.jpg")

WORLD_W, WORLD_H = 3040, 1900
CENTER_W = 2400
SIDE = 320          # 좌우 확장 띠 폭
FRAME_W = SIDE + 750  # AI 입력 캔버스 폭(띠 320 + 가운데 원본 750 겹침)
SEAM_L = 320        # 왼쪽 띠와 가운데 원본 경계 (world x)
SEAM_R = 2720       # 가운데 원본과 오른쪽 띠 경계 (world x)

# AI 출력 → 입력 1070×1900 프레임 호모그래피 (ORB+RANSAC 실측, 고정)
H_LEFT = np.array(
    [
        [1.41715928e00, 5.41729746e-04, -6.11638075e-01],
        [1.48851980e-03, 1.41629684e00, -1.53180708e00],
        [7.49341271e-07, 8.40811407e-07, 1.00000000e00],
    ],
    dtype=np.float64,
)
H_RIGHT = np.array(
    [
        [1.41409807e00, 4.50678851e-04, -4.43977524e-01],
        [-3.51530556e-03, 1.41240981e00, 1.41227083e00],
        [-2.45935408e-06, 6.10358476e-08, 1.00000000e00],
    ],
    dtype=np.float64,
)

# 왼쪽 띠 색조 보정(가운데 원본과 같은 팔레트로 맞춤) — 띠 vs 인접 원본의 재질별 평균 차이 실측값.
#  · 풀/수관(grass): AI 띠의 초록이 원본보다 노랗다(파랑 −15). 파랑만 +10 (경계 행 평균 기준으로 균형).
#  · 벽돌(stone): AI 띠 벽돌이 원본보다 살짝 밝고 따뜻하다(약 +7).
#  · 꽃·울타리·나무줄기 등 나머지는 건드리지 않는다.
LEFT_DELTA_GRASS = np.array([0.3, -0.5, 10.0], dtype=np.float32)
LEFT_DELTA_STONE = np.array([-7.2, -6.5, -5.7], dtype=np.float32)

# p6 빈 부지(160,650) 발자국 정리 — 레이아웃 점검(village_layout_check.py)의 부지 박스와 겹치지 않게.
#  · 왼쪽 띠의 벽돌길 호가 p6 표지판 박스(±82, y−182..y+40) 왼쪽 위 모서리를 침범 → 길 호를 부드럽게 왼쪽으로
#    최대 40px 밀어낸다(가로 변위장, y 600~945 구간, 파장 넓게 완화).
#  · p6 발밑 박스 하단의 데이지 한 송이(흰 꽃잎이 돌길 색으로 분류됨) → 옆 풀밭 패치로 덮어 없앤다.
# 기준(world 이미지 좌표 = 띠 로컬 x + 0):
#   base box x±108 → 52..268, y−108..y+12(+300) → 842..962 / sign box x±82 → 78..242, y−182..y+40(+300) → 768..990
P6_SHIFT_PTS_Y = [600, 660, 700, 745, 770, 800, 830, 842, 865, 890, 915, 945]
P6_SHIFT_PTS_D = [0, 10, 22, 36, 40, 32, 30, 30, 24, 10, 0, 0]  # 왼쪽으로 미는 양(px)
P6_SHIFT_FALLOFF = (80, 265)  # x <= 80 은 그만큼 이동, 80..265 부드럽게 0 으로
P6_DAISY_BOX = (160, 940, 218, 1010)  # 덮을 데이지 영역 (x0, y0, x1, y1)
P6_DAISY_DONOR_OFFSET = (-62, -44)    # 같은 띠의 깨끗한 풀밭에서 가져올 상대 위치


def grass_mask(a: np.ndarray) -> np.ndarray:
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return ((g >= r - 4) & (g > b + 18) & (g > 105) & (r > 95)).astype(np.float32)


def stone_mask(a: np.ndarray) -> np.ndarray:
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (
        (r - g >= 4) & (r - g <= 30) & (g - b >= 8) & (g - b <= 42)
        & (r - b >= 16) & (r - b <= 70) & (r > 160) & (g > 145) & (b > 110)
        & (g / np.maximum(r, 1) > 0.85)
    ).astype(np.float32)


def regrade_left(strip: np.ndarray) -> np.ndarray:
    """왼쪽 AI 띠의 풀·벽돌 색을 가운데 원본 팔레트에 맞춘다(마스크를 부드럽게 섞어 적용)."""
    g = cv2.GaussianBlur(grass_mask(strip), (0, 0), 3)
    s = cv2.GaussianBlur(stone_mask(strip), (0, 0), 3)
    tot = np.clip(g + s, 0, 1)
    g = g / np.maximum(tot, 1e-3)
    s = s / np.maximum(tot, 1e-3)
    corr = g[..., None] * LEFT_DELTA_GRASS + s[..., None] * LEFT_DELTA_STONE
    return np.clip(strip + corr, 0, 255)


def smooth_shift_left_near_p6(strip: np.ndarray) -> np.ndarray:
    """왼쪽 띠에서 p6 부지 박스를 침범한 벽돌길 호를 가로 변위장으로 부드럽게 왼쪽으로 민다."""
    h, w = strip.shape[:2]
    yy = np.arange(h, dtype=np.float32)
    dmag = np.interp(yy, P6_SHIFT_PTS_Y, P6_SHIFT_PTS_D).astype(np.float32)
    dmag = cv2.GaussianBlur(dmag.reshape(-1, 1), (0, 0), sigmaX=1, sigmaY=7).ravel()
    a, b = P6_SHIFT_FALLOFF
    t = np.zeros(w, dtype=np.float32)
    t[: a + 1] = 1.0
    for i in range(a + 1, b):
        t[i] = 0.5 * (1.0 + np.cos(np.pi * (i - a) / (b - a)))
    xx = np.arange(w, dtype=np.float32)
    map_x = (xx[None, :] + dmag[:, None] * t[None, :]).astype(np.float32)
    map_y = np.repeat(yy[:, None], w, axis=1).astype(np.float32)
    return cv2.remap(strip, map_x, map_y, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)


def clone_patch(img: np.ndarray, box: tuple, offset: tuple, feather: float = 6.0) -> None:
    """box 영역을 offset 만큼 떨어진 같은 이미지의 패치로 부드럽게 덮는다(제자리 수정)."""
    x0, y0, x1, y1 = box
    dx, dy = offset
    patch = img[y0 + dy : y1 + dy, x0 + dx : x1 + dx].copy()
    ph, pw = patch.shape[:2]
    mask = np.ones((ph, pw), dtype=np.float32)
    mask = cv2.GaussianBlur(mask, (0, 0), feather)
    mask = np.clip(mask * 1.15, 0, 1)[..., None]
    region = img[y0:y1, x0:x1]
    img[y0:y1, x0:x1] = region * (1 - mask) + patch * mask


def warp_gen(path: str, H: np.ndarray) -> np.ndarray:
    out = np.asarray(Image.open(path).convert("RGB"))
    warped = cv2.warpPerspective(
        out, H, (FRAME_W, WORLD_H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE
    )
    return warped.astype(np.float32)


def main() -> None:
    center = np.asarray(Image.open(CENTER).convert("RGB")).astype(np.float32)
    assert center.shape == (WORLD_H, CENTER_W, 3), center.shape

    warp_left = warp_gen(GEN_LEFT, H_LEFT)
    warp_right = warp_gen(GEN_RIGHT, H_RIGHT)
    strip_left = regrade_left(warp_left[:, 0:SIDE].copy())
    strip_left = smooth_shift_left_near_p6(strip_left)
    clone_patch(strip_left, P6_DAISY_BOX, P6_DAISY_DONOR_OFFSET)
    strip_right = warp_right[:, 750:750 + SIDE].copy()

    full = np.concatenate([strip_left, center, strip_right], axis=1)
    img = np.clip(np.rint(full), 0, 255).astype(np.uint8)
    assert img.shape == (WORLD_H, WORLD_W, 3), img.shape

    # 경계선 점검: 흐린 영상(σ=3)의 세로 경계 강도 — 좌우 경계가 주변 열과 비슷해야 한다
    blur = cv2.GaussianBlur(img.astype(np.float32), (0, 0), 3)
    gx = np.abs(np.diff(blur, axis=1)).mean(axis=(0, 2))
    print("경계 열 강도 L (X 318..322):", [round(float(gx[x]), 2) for x in range(318, 323)])
    print("경계 열 강도 R (X 2718..2722):", [round(float(gx[x]), 2) for x in range(2718, 2723)])
    # 가운데 2400px 원본 보존 확인
    same = np.array_equal(img[:, SEAM_L:SEAM_R], np.asarray(Image.open(CENTER).convert("RGB")))
    print("가운데 2400px 원본 보존(픽셀 동일):", same)

    os.makedirs(os.path.dirname(MASTER), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_PUBLIC), exist_ok=True)
    Image.fromarray(img).save(MASTER, "JPEG", quality=92, optimize=True)
    Image.fromarray(img).save(OUT_PUBLIC, "JPEG", quality=84, optimize=True, progressive=True)
    print("saved", os.path.relpath(MASTER, ROOT), os.path.getsize(MASTER) // 1024, "KB")
    print("saved", os.path.relpath(OUT_PUBLIC, ROOT), os.path.getsize(OUT_PUBLIC) // 1024, "KB")


if __name__ == "__main__":
    main()
