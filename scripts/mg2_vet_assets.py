#!/usr/bin/env python3
"""2차 개편 보정 — 동물병원 3D 클레이 에셋 8종 누끼·크롭·정규화

입력(images CLI 로 만든 원본, #222222 단색 배경): asset-src/vet2/raw/{name}.png
출력(투명 배경 RGBA): public/assets/vet2/{name}.png

  mortar · potion-syrup · potion-pill · potion-powder · potion-jelly · potion-empty
  clue-fur · clue-sleep

  · 배경색에서 멀어지는 픽셀만 오브젝트로 판정 → 가장자리 2px 깎기 + 1.4px 페더 + 디프린지
  · 접지 그림자는 렌더러가 따로 얹는다(여기서 굽지 않음)
  · potion-* 는 흰 클레이 원본이라 렌더러(vet.ts)가 영양제 색으로 파스텔 틴트한다

검사 프리뷰: tmp-qa/mg2-vet/after-<name>-dark.png · sheet-dark.png

사용: python3 scripts/mg2_vet_assets.py
"""
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "vet2", "raw")
OUT = os.path.join(ROOT, "public", "assets", "vet2")
AUDIT = os.path.join(ROOT, "tmp-qa", "mg2-vet")

# 이름: (목표 높이 px, 배경 허용 오차, 출력 폴더)
NAMES = {
    "mortar": (384, 26, "vet2"),
    "potion-syrup": (384, 26, "vet2"),
    "potion-pill": (384, 26, "vet2"),
    "potion-powder": (384, 26, "vet2"),
    "potion-jelly": (384, 26, "vet2"),
    "potion-empty": (384, 26, "vet2"),
    "clue-fur": (300, 24, "vet"),
    "clue-sleep": (300, 24, "vet"),
}


def out_dir(name: str) -> str:
    return os.path.join(ROOT, "public", "assets", NAMES[name][2])


def asset_rel(name: str) -> str:
    return f"{NAMES[name][2]}/{name}.png"


def cutout(name: str) -> None:
    target_h, tol, _sub = NAMES[name]
    outdir = out_dir(name)
    src = os.path.join(RAW, f"{name}.png")
    im = Image.open(src).convert("RGB")
    a = np.asarray(im).astype(np.float32)
    h, w = a.shape[:2]
    ring = np.concatenate([a[:8, :].reshape(-1, 3), a[-8:, :].reshape(-1, 3), a[:, :8].reshape(-1, 3), a[:, -8:].reshape(-1, 3)])
    bg = np.median(ring, axis=0)
    dist = np.abs(a - bg).max(axis=2)
    mask = dist > tol

    # 바깥 배경만 플러드필로 제거 (오브젝트 안쪽 어두운 틈은 보존)
    lab, _ = ndimage.label(~mask)
    border_labels = set(np.unique(np.concatenate([lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]]))) - {0}
    outside = np.isin(lab, list(border_labels))
    obj = mask & ~outside

    # 가장 큰 연결 성분만 (떠 있는 그림자 조각·먼지 제거)
    lab2, n2 = ndimage.label(obj)
    if n2 > 0:
        sizes = ndimage.sum(obj, lab2, range(1, n2 + 1))
        obj = lab2 == (int(np.argmax(sizes)) + 1)

    # 작은 구멍(≤60px) 메우기
    holes = ndimage.binary_fill_holes(obj) & ~obj
    hl, hn = ndimage.label(holes)
    for i in range(1, hn + 1):
        if int((hl == i).sum()) <= 60:
            obj[hl == i] = True

    core = ndimage.binary_erosion(obj, iterations=2)
    if core.sum() < obj.sum() * 0.55:
        core = ndimage.binary_erosion(obj, iterations=1)

    alpha = ndimage.gaussian_filter(core.astype(np.float32), 1.4)
    alpha = np.clip((alpha - 0.12) / 0.76, 0, 1) * 255.0
    alpha[alpha < 8] = 0

    # 디프린지 — 경계 반투명 픽셀 색을 안쪽 불투명 색으로
    rgb = a.copy()
    dist_t, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    edge = (alpha > 0) & (~core) & (dist_t <= 4.5)
    rgb[edge] = a[iy[edge], ix[edge]]

    arr = np.zeros((h, w, 4), dtype=np.float32)
    arr[:, :, :3] = rgb
    arr[:, :, 3] = alpha

    ys, xs = np.where(alpha > 0)
    y0, y1 = ys.min(), ys.max() + 1
    x0, x1 = xs.min(), xs.max() + 1
    pad = 6
    y0 = max(0, y0 - pad)
    x0 = max(0, x0 - pad)
    y1 = min(h, y1 + pad)
    x1 = min(w, x1 + pad)
    crop = arr[y0:y1, x0:x1]
    out_im = Image.fromarray(np.clip(crop, 0, 255).astype(np.uint8), "RGBA")
    scale = target_h / out_im.height
    out_im = out_im.resize((max(1, round(out_im.width * scale)), target_h), Image.LANCZOS)
    os.makedirs(outdir, exist_ok=True)
    dst = os.path.join(outdir, f"{name}.png")
    out_im.save(dst, "PNG", optimize=True)

    os.makedirs(AUDIT, exist_ok=True)
    for suffix, rgb_bg in (("dark", (0x22, 0x22, 0x22, 255)), ("cream", (0xFA, 0xF5, 0xEA, 255))):
        bg_im = Image.new("RGBA", out_im.size, rgb_bg)
        bg_im.alpha_composite(out_im)
        bg_im.convert("RGB").save(os.path.join(AUDIT, f"after-{name}-{suffix}.png"))
    print(f"{asset_rel(name)} {out_im.size}")


def main() -> None:
    for n in NAMES:
        cutout(n)
    names = list(NAMES)
    sheet = Image.new("RGB", (4 * 320, 2 * 340), (0x22, 0x22, 0x22))
    dr = ImageDraw.Draw(sheet)
    for i, n in enumerate(names):
        im = Image.open(os.path.join(out_dir(n), f"{n}.png")).convert("RGBA")
        im.thumbnail((300, 300), Image.LANCZOS)
        x = (i % 4) * 320 + (320 - im.width) // 2
        y = (i // 4) * 340 + 26 + (300 - im.height) // 2
        sheet.paste(im, (x, y), im)
        dr.text(((i % 4) * 320 + 8, (i // 4) * 340 + 8), asset_rel(n), fill=(240, 230, 200))
    sheet.save(os.path.join(AUDIT, "sheet-dark.png"))
    print("sheet:", os.path.join(AUDIT, "sheet-dark.png"))


if __name__ == "__main__":
    main()
