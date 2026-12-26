#!/usr/bin/env python3
"""라운드9 — 동물병원 동물 친구들(보리·루루·콩이) 발밑·외곽 잔여 누끼 정리

대상:
  vet/animal-cat.png    (고양이 보리) : 발밑 크림 바닥 그림자 판 + 오른쪽으로 삐져나온 그림자 조각 제거
  vet/animal-rabbit.png (토끼 루루)   : 발밑 크림 바닥 그림자 판 + 오른쪽·왼쪽 그림자 조각 제거
  vet/animal-dog.png    (강아지 콩이) : 남은 1~20 알파 미세 잔여 조각 제거 + 외곽 디프린지

보정 방식(라운드8의 도구 보정과 같은 원칙):
  1) 아래쪽 실루엣 다각형(발바닥 접지선을 따라 손으로 잡은 좌표) 밖의 바닥 그림자 잔여물을 잘라 낸다.
     접지선은 발바닥 아래의 어두운 그림자 선(y 찾기)을 기준으로 하며, 그 아래 밝은 크림 테두리/판은 남기지 않는다.
  2) 작은 연결 조각(미세 잔여물)을 지우고 아주 낮은 알파(≤6)는 0으로 맞춘다.
  3) 알파 경계는 안쪽 불투명 색을 번지게 해(de-fringe) 흰 테두리를 없애고 0.5px만 부드럽게(페더) 한다.

사용: python3 scripts/round9_polish_assets.py [--dry]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets")
AUDIT = os.path.join(ROOT, "tmp-qa", "round9-polish")
DRY = "--dry" in sys.argv

# 화면 좌표(픽셀)로 손으로 잡은 아래쪽 실루엣 — 위 끝(y=214)은 그대로 두고 아래쪽만 이 다각형 밖을 잘라 낸다.
# 좌표는 각 에셋(animal-*.png) 현재 픽셀 기준이며, 발바닥 접지선(어두운 선) 바로 아래를 지나간다.
BOTTOM_POLYS = {
    # y 좌표는 발바닥 아래 어두운 접지선이 끝나는 행의 바로 아래(경계선) — 그 아래 밝은 크림 테두리/그림자 판은 잘린다.
    "cat": [
        (10, 214), (11, 222), (13, 227), (15, 231), (18, 236), (20, 242), (20, 248), (21, 252), (21, 254),
        (24, 254), (25, 255), (34, 255), (35, 256), (44, 256), (45, 259), (49, 262), (51, 263), (55, 263),
        (56, 264), (58, 264), (86, 264), (87, 262), (90, 261), (93, 260), (96, 262), (97, 263), (103, 263),
        (105, 264), (125, 264), (126, 263), (131, 263), (132, 262), (136, 261), (139, 259), (143, 258),
        (147, 257), (152, 256), (155, 255), (158, 254), (160, 252), (161, 251), (160, 246), (160, 240),
        (161, 235), (162, 230), (163, 225), (165, 218), (166, 214),
    ],
    "rabbit": [
        (18, 214), (16, 220), (13, 226), (10, 231), (9, 236), (10, 241), (13, 246), (17, 251),
        (20, 256), (22, 261), (23, 264), (28, 265), (32, 265), (33, 266), (50, 266), (51, 265),
        (55, 265), (56, 264), (60, 263), (86, 264), (92, 263), (104, 263), (105, 264), (107, 265),
        (108, 266), (113, 266), (114, 267), (118, 267), (120, 266), (131, 266), (132, 265), (134, 264),
        (137, 260), (139, 256), (141, 252), (142, 247), (142, 242), (141, 237), (140, 232), (138, 227),
        (136, 222), (134, 218), (132, 214),
    ],
}


def save(path: str, arr: np.ndarray, name: str) -> None:
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    if not DRY:
        im.save(path, "PNG", optimize=True)
        os.makedirs(AUDIT, exist_ok=True)
        for bgc, tag in (((0x22, 0x22, 0x22, 255), "dark"), ((250, 245, 234, 255), "cream")):
            bg = Image.new("RGBA", im.size, bgc)
            bg.alpha_composite(im)
            bg.resize((im.width * 3, im.height * 3), Image.NEAREST).convert("RGB").save(os.path.join(AUDIT, f"after-{name}-{tag}.png"))


def polygon_mask(size, points, ss: int = 4) -> np.ndarray:
    """4배 슈퍼샘플링한 다각형 마스크(0~1) — 잘린 경계가 계단처럼 딱딱하지 않게 안티에일리어싱 값으로 돌려준다."""
    w, h = size
    im = Image.new("L", (w * ss, h * ss), 0)
    ImageDraw.Draw(im).polygon([(x * ss, y * ss) for x, y in points], fill=255)
    im = im.resize((w, h), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255.0


def defringe_and_feather(arr: np.ndarray, feather_px: float = 0.5) -> np.ndarray:
    """알파 경계 디프린지 + 페더 — 흰 배경 잔여 색이 반투명 픽셀에 남지 않게 안쪽 색을 번지게 한다."""
    rgb = arr[:, :, :3].copy()
    al = arr[:, :, 3].copy() / 255.0
    interior = al >= 0.985
    if interior.any():
        dist, (iy, ix) = ndimage.distance_transform_edt(~interior, return_indices=True)
        near = (dist <= 2.2) & (~interior)
        patch = near & (al > 0)
        rgb[patch] = arr[iy[patch], ix[patch], :3]
        halo = near & (al <= 0) & (dist <= 1.5)
        rgb[halo] = arr[iy[halo], ix[halo], :3]
    if feather_px > 0:
        a_im = Image.fromarray(np.clip(al * 255, 0, 255).astype(np.uint8), "L")
        blurred = np.asarray(a_im.filter(ImageFilter.GaussianBlur(feather_px))).astype(np.float32) / 255.0
        band = ndimage.binary_dilation((al > 0.02) & (al < 0.98), iterations=1)
        al_new = np.where(band, np.minimum(al, blurred + 0.12), al)
        al_new = np.where(al <= 0.0, 0.0, al_new)
    else:
        al_new = al
    out = np.zeros_like(arr)
    out[:, :, :3] = rgb
    out[:, :, 3] = al_new * 255.0
    return out


def drop_specks(arr: np.ndarray, min_area: int = 40) -> int:
    """알파가 붙어 있는 작은 잔여 조각(면적 < min_area)을 지운다."""
    op = arr[:, :, 3] > 0
    lab, n = ndimage.label(op)
    removed = 0
    if n > 0:
        sizes = ndimage.sum(op, lab, range(1, n + 1))
        for i in range(1, n + 1):
            if sizes[i - 1] < min_area:
                arr[lab == i, 3] = 0
                removed += int(sizes[i - 1])
    return removed


def clip_bottom(arr: np.ndarray, name: str) -> int:
    """아래쪽 실루엣 다각형 밖의 바닥 그림자 잔여물을 잘라 낸다."""
    h, w = arr.shape[:2]
    mask = polygon_mask((w, h), BOTTOM_POLYS[name])
    # 다각형 위쪽 끝(y=214) 부근은 손대지 않는다 — 위쪽 실루엣은 이미 깨끗하고,
    # 슈퍼샘플 경계가 몸통 가운데를 가로질러 옅은 이음선을 남기지 않게 217행 위는 통째로 통과시킨다
    mask[:217, :] = 1.0
    before = int((arr[:, :, 3] > 0).sum())
    arr[:, :, 3] = arr[:, :, 3] * np.clip(mask, 0, 1)
    after = int((arr[:, :, 3] > 0).sum())
    return before - after


def clean_animal(name: str) -> None:
    rel = f"vet/animal-{name}.png"
    path = os.path.join(OUT, rel)
    arr = np.array(Image.open(path).convert("RGBA")).astype(np.float32)
    cut = 0
    if name in BOTTOM_POLYS:
        cut = clip_bottom(arr, name)
    # 아주 낮은 알파 잔여는 0으로 — 반투명 테두리(안티에일리어싱)는 1~2px만 남는다
    arr[arr[:, :, 3] <= 6, 3] = 0
    specks = drop_specks(arr, 40)
    arr = defringe_and_feather(arr, 0.5)
    arr[arr[:, :, 3] <= 4, 3] = 0
    save(path, arr, f"vet_animal-{name}")
    print(f"{rel}: clipped {cut}px, specks {specks}px, defringed/feathered")


def main() -> None:
    for name in ("cat", "rabbit", "dog"):
        clean_animal(name)


if __name__ == "__main__":
    main()
