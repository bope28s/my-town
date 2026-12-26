#!/usr/bin/env python3
"""라운드10 — 동물병원 동물 친구들(보리·루루·콩이) 잔여 누끼 2차 정리

라운드9 보정 뒤에도 남아 있던 것을 마저 지운다:
  - 발밑에 깔린 반투명(알파 ≈ 65) 바닥 그림자 잔여 띠(1px 높이의 절단 흔적)
  - 고양이 보리 오른쪽 뒷다리 테두리에 붙어 있던 반투명 돌출 픽셀(알파 61~223)
  - 알파 1~70 의 미세 잔여 조각

방식:
  1) 알파 ≤ 72 인 경계/미세 잔여는 0 으로 (안티에일리어싱은 알파 90 이상만 남긴다)
  2) 손으로 잡은 영역(오른쪽 뒷다리·오른쪽 발 테두리)에서 투명과 맞닿은 반투명(알파 < 255) 돌출 픽셀을
     반복해서 잘라 낸다 — 실루엣이 매끈해질 때까지(최대 8회)
  3) 면적 40px 미만의 떨어진 조각 제거
  4) 경계 디프린지 + 0.35px 약한 페더 → 알파 ≤ 30 정리
  5) #222222 어두운 배경 검사용 프리뷰 저장: tmp-qa/round10-polish/after-<name>-dark.png · magenta.png

사용: python3 scripts/round10_polish_assets.py [--dry]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets")
AUDIT = os.path.join(ROOT, "tmp-qa", "round10-polish")
DRY = "--dry" in sys.argv

# 투명과 맞닿은 반투명 돌출 픽셀을 잘라 낼 영역 (x0, y0, x1, y1) — 현재 에셋 픽셀 기준
PEEL_BOXES = {
    # 보리: 오른쪽 뒷다리·발 테두리(x≥159, y 236~253)의 반투명 돌출 띠
    "cat": [(159, 236, 400, 254)],
    # 루루: 오른쪽 엉덩이·발 바깥 테두리(x≥132) 돌출 반투명
    "rabbit": [(132, 214, 400, 268)],
    # 콩이: 오른쪽 옆구리 바깥 테두리(x≥186) 돌출 반투명
    "dog": [(186, 200, 400, 270)],
}
LOW_ALPHA_CUT = 72
SPECKS_MIN_AREA = 40


def defringe_and_feather(arr: np.ndarray, feather_px: float = 0.35) -> np.ndarray:
    """알파 경계 디프린지 + 약한 페더 — 흰 배경 잔여 색이 반투명 픽셀에 남지 않게 안쪽 색을 번지게 한다."""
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


def peel(arr: np.ndarray, box: tuple[int, int, int, int], max_iter: int = 8, thr: int = 254) -> int:
    """영역 안에서 투명과 맞닿은 반투명(알파 ≤ thr) 돌출 픽셀을 반복해서 잘라 낸다 — 잘라 낸 픽셀 수를 돌려준다."""
    x0, y0, x1, y1 = box
    h, w = arr.shape[:2]
    x1 = min(x1, w)
    y1 = min(y1, h)
    removed = 0
    for _ in range(max_iter):
        al = arr[:, :, 3]
        trans = al <= 0
        adj = np.zeros_like(trans)
        adj[1:, :] |= trans[:-1, :]
        adj[:-1, :] |= trans[1:, :]
        adj[:, 1:] |= trans[:, :-1]
        adj[:, :-1] |= trans[:, 1:]
        cand = np.zeros_like(trans)
        cand[y0:y1, x0:x1] = True
        target = cand & adj & (al > 0) & (al <= thr)
        if not target.any():
            break
        removed += int(target.sum())
        arr[target, 3] = 0
    return removed


def clean_animal(name: str) -> dict:
    rel = f"vet/animal-{name}.png"
    path = os.path.join(OUT, rel)
    arr = np.array(Image.open(path).convert("RGBA")).astype(np.float32)
    h, w = arr.shape[:2]

    low_before = int(((arr[:, :, 3] > 0) & (arr[:, :, 3] <= LOW_ALPHA_CUT)).sum())
    arr[arr[:, :, 3] <= LOW_ALPHA_CUT, 3] = 0

    peeled = 0
    for box in PEEL_BOXES.get(name, []):
        peeled += peel(arr, box)

    op = arr[:, :, 3] > 0
    lab, n = ndimage.label(op)
    specks = 0
    for i in range(1, n + 1):
        if int((lab == i).sum()) < SPECKS_MIN_AREA:
            specks += int((lab == i).sum())
            arr[lab == i, 3] = 0

    arr = defringe_and_feather(arr, 0.35)
    arr[arr[:, :, 3] <= 30, 3] = 0
    arr[arr[:, :, 3] <= 0, 3] = 0

    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    if not DRY:
        im.save(path, "PNG", optimize=True)
        os.makedirs(AUDIT, exist_ok=True)
        for bgc, tag in (((0x22, 0x22, 0x22, 255), "dark"), ((255, 0, 255, 255), "magenta")):
            bg = Image.new("RGBA", im.size, bgc)
            bg.alpha_composite(im)
            bg.resize((im.width * 3, im.height * 3), Image.NEAREST).convert("RGB").save(os.path.join(AUDIT, f"after-{name}-{tag}.png"))

    a = arr
    info = {
        "asset": rel,
        "size": [w, h],
        "lowAlphaRemoved": low_before,
        "peeledBoundary": peeled,
        "specksRemoved": specks,
        "opaquePixels": int((a[:, :, 3] >= 128).sum()),
        "remainingLowAlpha(1..72)": int(((a[:, :, 3] > 0) & (a[:, :, 3] <= LOW_ALPHA_CUT)).sum()),
        "bottomRowAlphaMax": int(max(a[h - 1, :, 3].max(), a[h - 2, :, 3].max())),
    }
    print(f"{rel}: lowAlpha {low_before}px, peeled {peeled}px, specks {specks}px, opaque {info['opaquePixels']}, bottomMax {info['bottomRowAlphaMax']}")
    return info


def main() -> None:
    for name in ("cat", "rabbit", "dog"):
        clean_animal(name)


if __name__ == "__main__":
    main()
