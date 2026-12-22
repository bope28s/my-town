#!/usr/bin/env python3
"""마무리 QA 에셋 후처리 (Pillow / NumPy / SciPy ndimage)

 1) 떠 있는 잔여 조각 제거 — scipy.ndimage.label 로 연결 성분을 라벨링해
    · 프레임 가장자리(셀 경계에서 잘려 나온 잔선)에 닿는 작은 성분
    · 8px 미만의 미세 먼지
    를 지우고 본체(가장 큰 성분)를 남긴다. (예: fashion/deco-pearl 위쪽 흰 막대,
    vet/clue-paw·clue-thirsty 왼쪽 세로 막대, vet/tool-* 의 가장자리 잔선)
 2) vet/clue-paw.png 상단 중앙 패임 — 카드 테두리 톤으로 메운다(닫힘 연산 + 주변 톤 확산).
 3) 거친 크림 그림자 덧 — 우하단/아래쪽에서 투명 경계에 닿은 매끈한 크림 그림자 가장자리를
    바깥쪽부터 부드럽게 페이드한다. (밝은 크림 오브젝트 표면과 스튜디오 그림자의 색이 거의 같아
    완전 분리는 하지 않는다 — 개별 raw 컷아웃이 없는 산출물의 후처리 한계.)

사용: python3 scripts/polish_assets_final.py
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets")

# 프레임 가장자리 잔선·떠 있는 조각이 있는 파일
FRAGMENT_FILES = [
    "fashion/deco-pearl.png",
    "vet/clue-paw.png",
    "vet/clue-thirsty.png",
    "vet/tool-snack.png",
    "vet/tool-warm_pack.png",
    "vet/tool-water_bowl.png",
]
# 그림자 가장자리 페이드를 적용할 파일 (스튜디오 그림자가 구워진 vet 도구·단서·카드, 패션 구슬)
SHADOW_FILES = (
    [f"vet/tool-{n}.png" for n in ("thermometer", "bandage", "snack", "ointment", "water_bowl", "warm_pack")]
    + [f"vet/clue-{n}.png" for n in ("fever", "paw", "tummy", "ear", "thirsty", "tired")]
    + [f"vet/card-{n}.png" for n in ("heart", "star", "paw", "rainbow")]
    + ["fashion/deco-pearl.png", "baker/plate.png"]
)


def drop_floating_fragments(path: str) -> int:
    im = Image.open(path).convert("RGBA")
    arr = np.array(im)
    al = arr[:, :, 3]
    lab, n = ndimage.label(al > 16)
    if n <= 1:
        return 0
    h, w = al.shape
    sizes = ndimage.sum(al > 16, lab, range(1, n + 1))
    main = int(np.argmax(sizes)) + 1
    removed = 0
    for i in range(1, n + 1):
        if i == main:
            continue
        m = lab == i
        sz = int(sizes[i - 1])
        touches = bool(m[0, :].any() or m[-1, :].any() or m[:, 0].any() or m[:, -1].any())
        if touches or sz < 8:
            arr[m] = 0
            removed += 1
    if removed:
        Image.fromarray(arr, "RGBA").save(path, "PNG", optimize=True)
    return removed


def patch_clue_paw_notch() -> None:
    path = os.path.join(OUT, "vet/clue-paw.png")
    im = Image.open(path).convert("RGBA")
    arr = np.array(im).astype(np.float32)
    al = arr[:, :, 3] / 255.0
    h, w = al.shape
    fg = al > 0.5
    yy, xx = np.mgrid[-5:6, -5:6]
    disk5 = (xx * xx + yy * yy) <= 26
    zone = np.zeros_like(fg)
    zone[0:26, int(w * 0.28) : int(w * 0.56)] = True  # 상단 중앙 패임 영역
    closed = ndimage.binary_closing(fg, structure=disk5)
    fill = closed & ~fg & zone
    if not fill.any():
        return
    # 패임 안쪽뿐 아니라 패임 가장자리의 반투명 테두리(점선처럼 남는 안티앨리어스 잔상)까지 함께 메운다
    rim = zone & closed & (al < 0.98) & ndimage.binary_dilation(fill, iterations=3)
    unknown = fill | rim
    rgb = arr[:, :, :3].copy()
    known = (closed & ~unknown & (al >= 0.98)).astype(np.float32)
    col = rgb * known[:, :, None]
    for _ in range(90):
        num = ndimage.gaussian_filter(col, (2.2, 2.2, 0))
        den = ndimage.gaussian_filter(known, 2.2)
        est = num / np.maximum(den[:, :, None], 1e-4)
        col = np.where(unknown[:, :, None], est, col)
        known = np.where(unknown, 1.0, known)
    rgb[unknown] = col[unknown]
    alpha = np.clip(ndimage.gaussian_filter(closed.astype(np.float32), 1.2) * 255.0, 0, 255)
    out_al = arr[:, :, 3].copy()
    out_al[unknown] = alpha[unknown]
    arr[:, :, :3] = rgb
    arr[:, :, 3] = out_al
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA").save(path, "PNG", optimize=True)


def feather_shadow_rim(path: str, depth_px: int = 5) -> int:
    im = Image.open(path).convert("RGBA")
    arr = np.array(im).astype(np.float32)
    rgb, al = arr[:, :, :3], arr[:, :, 3]
    h, w = al.shape
    opaque = al > 16
    if not opaque.any():
        return 0
    # 투명 픽셀의 RGB 는 0 이라 경계 근처 명암 분산 계산이 오염된다 — 가장 가까운 불투명 픽셀 색으로 채워 계산
    idx = ndimage.distance_transform_edt(~opaque, return_distances=False, return_indices=True)
    rgb_filled = rgb[idx[0], idx[1]]
    lum = (rgb_filled @ np.array([0.299, 0.587, 0.114], dtype=np.float32)) / 255.0
    mx = rgb_filled.max(2)
    mn = rgb_filled.min(2)
    sat = (mx - mn) / np.maximum(mx, 1.0)
    hp = lum - ndimage.gaussian_filter(lum, 2.0)
    lstd = np.sqrt(np.maximum(0.0, ndimage.uniform_filter(hp * hp, 5) - ndimage.uniform_filter(hp, 5) ** 2))
    smooth_cream = (lstd < 0.012) & (sat < 0.24) & (lum > 0.82) & opaque
    y_frac = np.arange(h)[:, None] / max(1, h - 1)
    allowed = (y_frac > 0.42) & smooth_cream
    # 투명 경계에서 시작해 매끈한 크림 그림자 영역으로 depth_px 만큼 들어가며 페이드
    reached = np.zeros((h, w), dtype=bool)
    frontier = (al > 16) & ndimage.binary_dilation(~(al > 16))
    total = 0
    for d in range(1, depth_px + 1):
        grow = frontier & allowed & ~reached & (al > 16)
        if not grow.any():
            break
        k = 1.0 - 0.72 * (d / depth_px)
        al = np.where(grow, al * k, al)
        reached |= grow
        frontier = ndimage.binary_dilation(grow) & ~reached
        total += int(grow.sum())
    out = np.dstack([rgb, al]).clip(0, 255).astype(np.uint8)
    Image.fromarray(out, "RGBA").save(path, "PNG", optimize=True)
    return total


# ── 2단계 가게 건물(꽃집·동물병원·부티크) 외곽 크림 테두리 정리 ──────────────
BUILDING_FILES = ["img/shop-florist.png", "img/shop-vet.png", "img/shop-fashion.png"]


def clean_building_halo(path: str, lum_min: float = 0.80, sat_max: float = 0.26, depth: int = 14) -> int:
    """건물 밑판 둘레에 남은 밝은 크림 배경 헤일로(외곽 1~6px)를 제거한다.

    투명 경계에서 시작해 밝고 옅은 크림 픽셀(밝기>0.80, 채도<0.26)로만 depth px 까지 번지며 지운다.
    벽면·지붕처럼 밝은 건물 내부는 경계에서 depth px 안쪽까지만 닿으므로 최외곽 띠만 깎인다.
    """
    im = Image.open(path).convert("RGBA")
    a = np.array(im).astype(np.float32)
    rgb, al = a[:, :, :3], a[:, :, 3]
    op = al > 128
    if not op.any():
        return 0
    idx = ndimage.distance_transform_edt(~op, return_distances=False, return_indices=True)
    rf = rgb[idx[0], idx[1]]
    lum = (rf @ np.array([0.299, 0.587, 0.114], dtype=np.float32)) / 255.0
    mx = rf.max(2)
    mn = rf.min(2)
    sat = (mx - mn) / np.maximum(mx, 1)
    # 따뜻한 크림 배경만 대상 (냉백색 차양 줄무늬 등은 건드리지 않는다)
    warm = rf[:, :, 0] >= rf[:, :, 1] - 4
    cand = op & (lum > lum_min) & (sat < sat_max) & warm
    frontier = op & ndimage.binary_dilation(~op)
    reach = np.zeros_like(op)
    for _ in range(depth):
        g = frontier & cand & ~reach
        if not g.any():
            break
        reach |= g
        frontier = ndimage.binary_dilation(g)
    half = (al > 8) & (al <= 128) & (lum > lum_min) & (sat < sat_max) & warm
    kill = reach | half
    if not kill.any():
        return 0
    al[kill] = 0
    a[:, :, 3] = al
    # 잔여 부유 조각 제거
    lab, cnt = ndimage.label(al > 16)
    if cnt > 1:
        sizes = ndimage.sum(al > 16, lab, range(1, cnt + 1))
        main = int(np.argmax(sizes)) + 1
        for i in range(1, cnt + 1):
            if i != main and sizes[i - 1] < max(60, sizes[main - 1] * 0.02):
                a[lab == i] = 0
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA").save(path, "PNG", optimize=True)
    return int(kill.sum())


def main() -> None:
    for rel in FRAGMENT_FILES:
        p = os.path.join(OUT, rel)
        n = drop_floating_fragments(p)
        print(f"fragments {rel}: removed {n}")
    patch_clue_paw_notch()
    print("patched vet/clue-paw.png notch")
    for rel in SHADOW_FILES:
        p = os.path.join(OUT, rel)
        n = feather_shadow_rim(p)
        print(f"shadow rim {rel}: feathered {n}px")
    # 건물 헤일로 정리는 산출물에 1회 적용 완료(배포본 상태 유지). 재적용이 필요하면 아래 주석을 해제한다.
    # (shop-vet 은 차양 흰 줄무늬까지 파고들 수 있어 2회 이상 반복 실행하지 않는다)
    # for rel in BUILDING_FILES:
    #     p = os.path.join(OUT, rel)
    #     n = clean_building_halo(p)
    #     print(f"building halo {rel}: removed {n}px")


if __name__ == "__main__":
    main()
