#!/usr/bin/env python3
"""라운드13 — 기존 PNG 에셋의 누끼 잔여물 보정 (원본 재생성 없이 Pillow/NumPy/SciPy).

  · baker/topping-* (5)      : 빵 토핑 아래 흰/베이지 바닥 잔여물·프린지 제거
  · vet/clue-sleep, clue-fur : 타일 바깥 검은 톱니 잔여물 제거
  · furniture/* (8)          : 바닥·다리 사이 흰 그림자 잔여물 제거 (아래쪽 영역만 안전하게)
  · hotelier/theme-sunny     : 우하단·아래 가장자리 흰/회색 잔여 조각 제거
  · stargazer/vessel-mobile  : 상단 리본 고리·금속 링 안 회색 막 제거(투명 처리)
  · teacher/sticker-lantern  : 초록 받침대·갓의 작은 알파 구멍(뜯김) 복원
  · char-v032/char-curly-vest.mask : 오른쪽 소매(조끼 가장자리)에 번진 머리(R) 가중치 제거

사용: python3 scripts/round13_cleanup_assets.py [--dry]
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "public", "assets")
DRY = "--dry" in sys.argv


def load(path):
    im = Image.open(os.path.join(A, path)).convert("RGBA")
    return np.array(im).astype(np.float32)


def save(path, arr):
    if DRY:
        return
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA").save(os.path.join(A, path), "PNG", optimize=True)


def stats(im):
    r, g, b, a = im[..., 0], im[..., 1], im[..., 2], im[..., 3]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / np.maximum(mx, 1.0)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    return r, g, b, a, sat, lum


def border_connected(cand, a, alpha_low=16):
    """투명(alpha<=alpha_low) 영역과 이어진 후보 픽셀만 고른다 (팔방향 flood)."""
    passable = (a <= alpha_low) | cand
    lab, n = ndimage.label(passable, structure=np.ones((3, 3)))
    if n == 0:
        return np.zeros_like(cand)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    border.discard(0)
    if not border:
        return np.zeros_like(cand)
    return cand & np.isin(lab, list(border))


def clear(im, mask):
    im[mask] = 0
    return int(mask.sum())


# ── 1) 빵 토핑 5종: 따뜻한 베이지/흰 잔여물을 투명 경계에서부터 벗긴다 ─────────
def clean_topping(path):
    im = load(path)
    r, g, b, a, sat, lum = stats(im)
    # 잔여물은 따뜻한 베이지/흰색(예: 210,195,177) — 핑크(하트)·노랑(별) 본체의 밝은 면과 구분한다
    cand = (
        (a > 0)
        & (lum >= 160)
        & (sat <= 0.34)
        & ((r - g) >= 4)
        & ((r - g) <= 30)
        & ((g - b) >= 10)
        & ((g - b) <= 38)
    )
    out = border_connected(cand, a, alpha_low=16)
    n = clear(im, out)
    n += clear(im, (im[..., 3] <= 4))
    save(path, im)
    return n


# ── 2) 가구 8종: 아래쪽 영역의 흰/베이지 그림자 잔여물 + 다리 사이 흰 바탕 제거 ──
FURNITURE = [
    ("furniture/stool.png", 0.52),
    ("furniture/wall_shelf.png", 0.50, True),
    ("furniture/sofa.png", 0.72),
    ("furniture/flower_stand.png", 0.55, True),
    ("furniture/florist_table.png", 0.55),
    ("furniture/mannequin.png", 0.78),
    ("furniture/teddy.png", 0.70),
    ("furniture/pet_bed.png", 0.62),
]


def clean_furniture(path, y_frac, pale_all=False):
    im = load(path)
    h = im.shape[0]
    r, g, b, a, sat, lum = stats(im)
    yy = np.arange(h)[:, None] * np.ones((1, im.shape[1]))
    # A) 밝은 크림/흰 바탕 잔여물 (다리 사이·책 사이에 남은 배경)
    #    · 투명 경계에 닿은 것, 또는 아주 평평하고 밝은(평균 lum>=241·표준편차<=6.5) 고립 흰 패치
    pale = (a > 0) & (lum >= 213) & (sat <= 0.13) & ((r - g) <= 22) & ((g - b) <= 27)
    pale_soft = (a > 0) & (a < 180) & (lum >= 200) & (sat <= 0.16)
    out_a = border_connected(pale_soft, a, alpha_low=24)
    # 밝은 크림/흰 패치 — 통째로 지워도 되는 것만 고른다
    #   · pale_all 자산(벽 선반·꽃 선반): 크림 빛 바탕 잔여물을 모두 제거
    #   · 투명 경계에 맞닿은 작은 조각(<=700px): 가장자리 잔여물 (쿠션처럼 큰 물체는 지킨다)
    #   · 투명 경계에 맞닿지 않은 고립 흰 패치: 아주 평평·밝을 때만(다리 사이 삼각형)
    transparent = a <= 24
    near_trans = ndimage.binary_dilation(transparent, structure=np.ones((3, 3)))
    lab, ncomp = ndimage.label(pale & ~out_a, structure=np.ones((3, 3)))
    pale_remove = np.zeros_like(pale)
    for i in range(1, ncomp + 1):
        comp = lab == i
        size = int(comp.sum())
        if size < 60:
            continue
        touches = bool((comp & near_trans).any())
        if pale_all:
            pale_remove |= comp
        elif touches:
            if size <= 700:
                pale_remove |= comp
        elif size >= 100 and float(lum[comp].mean()) >= 241 and float(lum[comp].std()) <= 6.5:
            pale_remove |= comp
    out_a = out_a | pale_remove
    # B) 아래쪽 흰/베이지 그림자 잔여물 (따뜻한 저채도 베이지 — 초록·분홍·나무 하이라이트와 구분)
    shadow = (
        (a > 0)
        & (yy >= int(y_frac * h))
        & (lum >= 160)
        & (sat <= 0.26)
        & ((r - g) >= 2)
        & ((r - g) <= 30)
        & ((g - b) >= 3)
        & ((g - b) <= 32)
    )
    out_b = border_connected(shadow, a, alpha_low=24)
    n = clear(im, out_a | out_b)
    n += clear(im, (im[..., 3] <= 4))
    save(path, im)
    return n


# ── 3) 동물병원 단서 타일 2종: 바깥 검은 톱니/잔여물 제거 ───────────────────
def clean_vet_clue(path):
    im = load(path)
    r, g, b, a, sat, lum = stats(im)
    cand = (a > 0) & (lum <= 118)
    out = border_connected(cand, a, alpha_low=16)
    n = clear(im, out)
    n += clear(im, (im[..., 3] <= 4))
    save(path, im)
    return n


# ── 4) 호텔 테마 sunny: 아래 가장자리의 흰/회색 잔여 조각 제거 ────────────────
def clean_theme_sunny(path):
    im = load(path)
    h = im.shape[0]
    r, g, b, a, sat, lum = stats(im)
    yy = np.arange(h)[:, None] * np.ones((1, im.shape[1]))
    band = yy >= int(0.74 * h)
    light_gray = (a > 0) & band & (sat <= 0.14) & (lum >= 130) & (np.abs(r - b) <= 26)
    dark_gray = (a > 0) & band & (sat <= 0.10) & (lum < 130) & (lum >= 45) & (np.abs(r - b) <= 14)
    out = border_connected(light_gray | dark_gray, a, alpha_low=16)
    n = clear(im, out)
    n += clear(im, (im[..., 3] <= 4))
    save(path, im)
    return n


# ── 5) 별지기 초승달 모빌: 리본 고리·금속 링 안의 회색 막을 투명하게 ──────────
def clean_vessel_mobile(path):
    im = load(path)
    h, w = im.shape[:2]
    r, g, b, a, sat, lum = stats(im)
    yy, xx = np.mgrid[0:h, 0:w]
    region = (xx >= int(0.40 * w)) & (xx <= int(0.60 * w)) & (yy >= int(0.03 * h)) & (yy <= int(0.60 * h))
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    gray = (a > 0) & region & ((mx - mn) <= 8) & (r >= 132) & (r <= 162)
    n = clear(im, gray)
    # 회색 막 가장자리에 남은 반투명 회색 테두리도 정리
    r2, g2, b2, a2, _, _ = stats(im)
    mx2 = np.maximum(np.maximum(r2, g2), b2)
    mn2 = np.minimum(np.minimum(r2, g2), b2)
    rim = (a2 > 0) & region & ((mx2 - mn2) <= 10) & (r2 >= 132) & (r2 <= 176) & (a2 < 240)
    n += clear(im, rim)
    save(path, im)
    return n


# ── 6) 교사 랜턴: 작은 알파 구멍(초록 받침대·갓 뜯김) 복원 ───────────────────
def fix_lantern_holes(path):
    im = load(path)
    a = im[..., 3]
    solid = a >= 128
    filled = ndimage.binary_fill_holes(solid)
    holes = filled & ~solid
    lab, n = ndimage.label(holes, structure=np.ones((3, 3)))
    fixed = 0
    src = im.copy()
    for i in range(1, n + 1):
        comp = lab == i
        size = int(comp.sum())
        if size > 80:  # 손잡이·가드 사이의 큰 투명 틈은 원래 배경이므로 그대로 둔다
            continue
        # 가장 가까운 불투명 픽셀의 색으로 메운다
        dist, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
        im[comp, 0] = src[iy[comp], ix[comp], 0]
        im[comp, 1] = src[iy[comp], ix[comp], 1]
        im[comp, 2] = src[iy[comp], ix[comp], 2]
        im[comp, 3] = 255
        fixed += size
    save(path, im)
    return fixed


# ── 7) 곱슬머리 조끼 마스크: 오른쪽 소매 가장자리에 번진 머리(R) 제거 ─────────
def fix_curly_vest_mask(path):
    im = load(path)  # RGB but loaded as RGBA (alpha 255)
    h, w = im.shape[:2]
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    yy, xx = np.mgrid[0:h, 0:w]
    # 오른쪽 소매(조끼 가장자리) 세로 띠: y 0.51h..0.70h, x 0.60w..0.70w
    band = (yy >= int(0.51 * h)) & (yy <= int(0.70 * h)) & (xx >= int(0.60 * w)) & (xx <= int(0.70 * w))
    bleed = band & (r > 8)
    n = int(bleed.sum())
    im[bleed, 0] = 0
    a = np.full(im.shape[:2], 255, np.float32)
    rgb = np.dstack([im[..., 0], im[..., 1], im[..., 2]]).astype(np.uint8)
    if not DRY:
        Image.fromarray(rgb, "RGB").save(os.path.join(A, path), "PNG", optimize=True)
    return n


def main():
    total = {}
    for p in ["baker/topping-strawberry.png", "baker/topping-blueberry.png", "baker/topping-chocochip.png", "baker/topping-heart_candy.png", "baker/topping-star_candy.png"]:
        total[p] = clean_topping(p)
    for row in FURNITURE:
        p, f = row[0], row[1]
        total[p] = clean_furniture(p, f, bool(row[2] if len(row) > 2 else False))
    for p in ["vet/clue-sleep.png", "vet/clue-fur.png"]:
        total[p] = clean_vet_clue(p)
    total["hotelier/theme-sunny.png"] = clean_theme_sunny("hotelier/theme-sunny.png")
    total["stargazer/vessel-mobile.png"] = clean_vessel_mobile("stargazer/vessel-mobile.png")
    total["teacher/sticker-lantern.png"] = fix_lantern_holes("teacher/sticker-lantern.png")
    total["char-v032/char-curly-vest.mask.png"] = fix_curly_vest_mask("char-v032/char-curly-vest.mask.png")
    for k, v in total.items():
        print(f"{k:44s} {v:6d} px")


if __name__ == "__main__":
    main()
