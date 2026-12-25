#!/usr/bin/env python3
"""라운드8 — 동물병원 잔여 누끼 보정 (알파 경계 디프린지 + 페더)

대상:
  vet/animal-dog.png              : 발밑 흰 누끼 자국 · 왼쪽 앞발의 뚫린 구멍(투명) 메움 · 바닥 그림자 잔여 제거
  vet/tool-ointment.png           : 카드에 그려지는 연고 아이콘 — 오른쪽·아래 흰크림 그림자 덩어리 제거
  vet/tool-thermometer.png        : 체온계 아이콘 — 오른쪽·아래 흰크림 그림자 덩어리 제거
  vet/tool-water_bowl.png         : 물그릇 아이콘 — 오른쪽·아래 흰크림 그림자 덩어리 제거

보정 방식:
  1) 알파 경계 바깥의 흰/크림 그림자 잔여물을 대상 실루엣(손으로 잡은 다각형) 밖에서 잘라 낸다.
  2) 실루엣 경계를 1px 부드럽게 페더(알파 블러)하고,
  3) 반투명 경계 픽셀의 색을 안쪽 불투명 픽셀 색으로 번지게 해(de-fringe) 흰 테두리를 없앤다.
  4) 뚫린 투명 구멍(작은 것)은 주변 불투명 색으로 메운다.

사용: python3 scripts/round8_polish_assets.py [--dry]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets")
AUDIT = os.path.join(ROOT, "tmp-qa", "round8")
DRY = "--dry" in sys.argv


def save(path: str, arr: np.ndarray, name: str) -> None:
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    if not DRY:
        im.save(path, "PNG", optimize=True)
        os.makedirs(AUDIT, exist_ok=True)
        for bgc, tag in (((40, 40, 48, 255), "dark"), ((250, 245, 234, 255), "cream")):
            bg = Image.new("RGBA", im.size, bgc)
            bg.alpha_composite(im)
            bg.resize((im.width * 3, im.height * 3), Image.NEAREST).convert("RGB").save(os.path.join(AUDIT, f"final-{name}-{tag}.png"))


def polygon_mask(size, points) -> np.ndarray:
    w, h = size
    im = Image.new("L", (w, h), 0)
    ImageDraw.Draw(im).polygon(points, fill=255)
    return np.asarray(im).astype(np.float32) / 255.0


def defringe_and_feather(arr: np.ndarray, feather_px: float = 0.55) -> np.ndarray:
    """알파 경계 디프린지 + 1px 페더 — 흰 배경 잔여 색이 반투명 픽셀에 남지 않게 안쪽 색을 번지게 한다."""
    rgb = arr[:, :, :3].copy()
    al = arr[:, :, 3].copy() / 255.0
    interior = al >= 0.985
    # 가장 가까운 '안쪽 불투명' 픽셀의 색을 경계 픽셀에 입힌다
    if interior.any():
        dist, (iy, ix) = ndimage.distance_transform_edt(~interior, return_indices=True)
        edge = (al > 0.0) & (~interior | (ndimage.binary_dilation(al < 0.02) & (al > 0)))
        # 완전 투명 픽셀 주변(반투명 안티에일리어싱)과 경계 행까지 색을 채워 리샘플링 때 흰 테두리가 끼지 않게
        near = (dist <= 2.2) & (~interior)
        patch = near & (al > 0)
        rgb[patch] = arr[iy[patch], ix[patch], :3]
        halo = near & (al <= 0) & (dist <= 1.5)
        rgb[halo] = arr[iy[halo], ix[halo], :3]
        _ = edge
    # 알파를 살짝만 부드럽게(1px 이하) — 경계가 딱딱하게 잘린 느낌을 없앤다
    if feather_px > 0:
        a_im = Image.fromarray(np.clip(al * 255, 0, 255).astype(np.uint8), "L")
        blurred = np.asarray(a_im.filter(ImageFilter.GaussianBlur(feather_px))).astype(np.float32) / 255.0
        # 안쪽은 그대로, 경계 근처만 블러 값을 섞는다
        band = ndimage.binary_dilation((al > 0.02) & (al < 0.98), iterations=1)
        al_new = np.where(band, np.minimum(al, blurred + 0.12), al)
        # 완전 투명 바깥으로 번진 블러는 지운다
        al_new = np.where((al <= 0.0), 0.0, al_new)
    else:
        al_new = al
    out = np.zeros_like(arr)
    out[:, :, :3] = rgb
    out[:, :, 3] = al_new * 255.0
    return out


def fill_holes(arr: np.ndarray, max_area: int = 220) -> int:
    """실루엣 안쪽에 뚫린 작은 투명 구멍을 주변 색으로 메운다(흰 배경과 같은 색이라 누끼가 파먹은 부분)."""
    al = arr[:, :, 3]
    transparent = al < 24
    lab, n = ndimage.label(transparent)
    border = set(np.unique(np.concatenate([lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]])))
    filled = 0
    for i in range(1, n + 1):
        if i in border:
            continue
        m = lab == i
        area = int(m.sum())
        if area > max_area:
            continue
        # 구멍을 둘러싼 불투명 픽셀 색 평균으로 채운다
        ring = ndimage.binary_dilation(m, iterations=2) & ~m & (al >= 200)
        if ring.sum() == 0:
            continue
        col = np.median(arr[ring, :3], axis=0)
        arr[m, :3] = col
        arr[m, 3] = 255
        filled += area
    return filled


def clean_dog() -> None:
    rel = "vet/animal-dog.png"
    path = os.path.join(OUT, rel)
    arr = np.array(Image.open(path).convert("RGBA")).astype(np.float32)
    h, w = arr.shape[:2]
    al = arr[:, :, 3]
    rgb = arr[:, :, :3]
    luma = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]) / 255.0

    # 1) 발밑 아래로 붙어 있던 바닥 그림자(매우 낮은 알파의 어두운 띠 + 그 가장자리 밝은 테) 제거
    yy, xx = np.mgrid[0:h, 0:w]
    shadow = (yy >= 266) & (al > 0)  # 발끝(불투명 y≈265) 아래의 순수 그림자 잔여
    al[shadow] = 0
    # 발끝 바로 아래(256~265)의 반투명 어두운 그림자 + 밝은 테두리 픽셀도 정리
    low = (yy >= 256) & (yy < 266) & (al > 0) & (al < 170)
    al[low & ((luma < 0.55) | (luma > 0.74))] = 0
    arr[:, :, 3] = al

    # 2) 왼쪽 앞발·발끝 사이에 뚫린 작은 투명 구멍(흰 배경과 같은 밝은 털색이라 누끼가 파먹은 곳) 메움
    filled = fill_holes(arr, 220)

    # 3) 남은 아주 작은 크림 잔여 조각 제거
    op = arr[:, :, 3] > 40
    lab, n = ndimage.label(op)
    removed_speck = 0
    if n > 0:
        sizes = ndimage.sum(op, lab, range(1, n + 1))
        for i in range(1, n + 1):
            if sizes[i - 1] < 60:
                arr[lab == i, 3] = 0
                removed_speck += int(sizes[i - 1])

    # 4) 알파 경계 디프린지 + 페더
    arr = defringe_and_feather(arr, 0.5)
    save(path, arr, "vet_animal-dog")
    print(f"{rel}: shadow rows cleared, holes filled {filled}px, specks {removed_speck}px, defringed")


# 대상 실루엣(170px 폭 기준 픽셀 좌표) — 원본 생성 이미지의 크림 그림자 덩어리(오른쪽·아래) 밖만 남긴다
SILHOUETTES = {
    "tool-water_bowl": [
        (55, 8), (72, 7), (90, 8), (106, 11), (120, 17), (130, 26), (136, 36), (138, 48), (137, 60),
        (133, 72), (126, 82), (116, 90), (104, 96), (90, 99), (76, 100), (62, 98), (50, 93), (40, 85),
        (33, 75), (29, 63), (28, 50), (30, 38), (36, 27), (45, 17),
    ],
    "tool-ointment": [
        (56, 4), (72, 4), (88, 8), (100, 15), (109, 25), (113, 38), (114, 55), (115, 78), (113, 96),
        (108, 110), (99, 120), (86, 127), (70, 130), (54, 129), (40, 124), (28, 115), (20, 103),
        (16, 88), (15, 68), (17, 50), (21, 36), (30, 17), (42, 8),
    ],
    "tool-thermometer": [
        (108, 6), (120, 6), (130, 9), (137, 15), (140, 24), (139, 34), (134, 41), (127, 44), (118, 52),
        (110, 60), (102, 67), (92, 76), (82, 84), (72, 91), (62, 97), (52, 102), (42, 106), (32, 111),
        (24, 116), (18, 121), (12, 120), (8, 113), (11, 106), (17, 98), (25, 88), (33, 79), (41, 69),
        (49, 59), (57, 49), (65, 40), (74, 31), (84, 22), (94, 15), (102, 9),
    ],
}


def clean_tool(name: str) -> None:
    rel = f"vet/{name}.png"
    path = os.path.join(OUT, rel)
    arr = np.array(Image.open(path).convert("RGBA")).astype(np.float32)
    h, w = arr.shape[:2]
    mask = polygon_mask((w, h), SILHOUETTES[name])
    # 다각형 밖으로 삐져나온 크림 그림자 덩어리 제거 (안쪽 실루엣은 그대로, 경계는 1px 부드럽게)
    buy = 1.5
    # 다각형 경계를 살짝 안쪽으로 다듬어 흰 테두리 픽셀이 덜 남게 (안쪽은 원래 알파 유지)
    before = int((arr[:, :, 3] > 10).sum())
    arr[:, :, 3] = arr[:, :, 3] * np.clip(mask, 0, 1)
    # 다각형 경계에서 살짝 번지는 원경계 반투명 흰 픽셀 제거
    er = ndimage.binary_erosion(mask > 0.5, iterations=1)
    edge_band = (mask > 0.5) & ~er
    rgb = arr[:, :, :3]
    luma = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]) / 255.0
    mx = rgb.max(2)
    mn = rgb.min(2)
    ch = (mx - mn) / np.maximum(1, mx)
    pale = edge_band & (luma > 0.86) & (ch < 0.16) & (arr[:, :, 3] > 0)
    arr[pale, 3] = arr[pale, 3] * 0.35
    arr = defringe_and_feather(arr, 0.5)
    after = int((arr[:, :, 3] > 10).sum())
    save(path, arr, rel.replace("/", "_"))
    print(f"{rel}: silhouette clipped ({before} -> {after} px), defringed")


def main() -> None:
    clean_dog()
    for n in ("tool-water_bowl", "tool-ointment", "tool-thermometer"):
        clean_tool(n)


if __name__ == "__main__":
    main()
