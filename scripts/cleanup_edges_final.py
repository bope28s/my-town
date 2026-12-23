#!/usr/bin/env python3
"""잔여 흰 테두리·배경 덩어리 정리 (Pillow / NumPy / SciPy ndimage)

  - 기존 산출물(PNG)만 후처리한다 — 원본을 다시 만들지 않는다.
  - 가장자리에서 안쪽으로 이어진 '밝고 채도 낮은 종이/흰색' 픽업을 플러드필(binary_propagation)로 찾아
    지우고, 피사체 고유의 진한 색(황금빛 강아지털·초록 잎·분홍 리본·베이지 포장지)은 남긴다.
  - 대상:
      vet/animal-dog.png   : 발밑·오른쪽 큰 흰 배경 덩어리 제거(발·몸 색은 보호) + 부드러운 접지 그림자
      vet/animal-cat.png · vet/animal-rabbit.png : 외곽 흰 잔여물 약하게 정리
      florist/leaf-*.png · ribbon-*.png · card-*.png · wrap-*.png : 흰 테두리 정리
      fashion/deco-pearl.png : 배경과 같은 크림색이라 자동 분리가 어려워 원본 유지(검토 메모 참고)
  사용: python3 scripts/cleanup_edges_final.py [--dry]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets")
DRY = "--dry" in sys.argv
PREVIEW_DIR = os.path.join(ROOT, "tmp-qa", "asset-clean")


def luma_chroma(rgb):
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
    mx = rgb.max(axis=2)
    mn = rgb.min(axis=2)
    chroma = (mx - mn) / np.maximum(1.0, mx)
    return luma, chroma


def drop_specks(arr: np.ndarray, min_size: int = 12) -> int:
    al = arr[:, :, 3]
    lab, n = ndimage.label(al > 24)
    removed = 0
    if n <= 0:
        return 0
    sizes = ndimage.sum(al > 24, lab, range(1, n + 1))
    for i in range(1, n + 1):
        if sizes[i - 1] < min_size:
            arr[lab == i] = 0
            removed += 1
    return removed


def cleanup(path: str, lmin: float, cmax: float, grow: int = 0, lmin2: float = 0.7, cmax2: float = 0.25,
            region: np.ndarray | None = None, protect_chroma: float | None = None, protect_dil: int = 2,
            stdmax: float | None = None, min_size: int = 12) -> dict:
    im = Image.open(path).convert("RGBA")
    arr = np.array(im).astype(np.float32)
    al = arr[:, :, 3] / 255.0
    luma, chroma = luma_chroma(arr[:, :, :3])
    h, w = al.shape
    R = np.ones((h, w), bool) if region is None else region
    outside = al < 0.06
    paper = R & (al > 0.02) & (luma > lmin) & (chroma < cmax)
    if stdmax is not None:
        m = luma * 255
        mean = ndimage.uniform_filter(m, 5)
        sq = ndimage.uniform_filter(m * m, 5)
        std = np.sqrt(np.maximum(0, sq - mean * mean)) / 255.0
        paper &= std < stdmax
    semi = R & (al > 0.02) & (al < 0.8) & (luma > lmin - 0.04) & (chroma < cmax + 0.04)
    free = outside | paper | semi
    seeds = np.zeros_like(free)
    seeds[0, :] = free[0, :]
    seeds[-1, :] = free[-1, :]
    seeds[:, 0] = free[:, 0]
    seeds[:, -1] = free[:, -1]
    reach = ndimage.binary_propagation(seeds, mask=free)
    removed = reach & (paper | semi)
    loose = R & (al > 0.02) & (luma > lmin2) & (chroma < cmax2)
    for _ in range(grow):
        removed = removed | (ndimage.binary_dilation(removed, iterations=1) & loose)
    if protect_chroma is not None:
        strong = (al > 0.5) & ((chroma > protect_chroma) | (luma < 0.6))
        protect = ndimage.binary_dilation(strong, iterations=protect_dil)
        removed = removed & ~protect
    n_removed = int((removed & (al > 0)).sum())
    arr[removed, 3] = 0
    specks = drop_specks(arr, min_size)
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    if not DRY:
        out.save(path, "PNG", optimize=True)
    return {"removed_px": n_removed, "specks": specks, "size": im.size}


def add_contact_shadow(path: str, cx: float, cy: float, rx: float, ry: float, alpha: int = 70) -> None:
    """발밑에 부드러운 접지 그림자 타원을 얹는다 (피사체 뒤 레이어)"""
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(sh)
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(72, 56, 44, alpha))
    sh = sh.filter(ImageFilter.GaussianBlur(max(2.0, ry * 0.6)))
    out = Image.alpha_composite(sh, im)
    if not DRY:
        out.save(path, "PNG", optimize=True)


def main() -> None:
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    # 개별 규칙: (파일, lmin, cmax, grow, lmin2, cmax2, region, protect_chroma, protect_dil, stdmax)
    jobs = []
    # 강아지 — 발밑·오른쪽 영역만, 황금빛 털 주변은 보호
    h, w = 280, 216
    yy, xx = np.mgrid[0:h, 0:w]
    dog_region = ((yy >= 230) & (xx >= 55)) | ((xx >= 166) & (yy >= 140))
    jobs.append(("vet/animal-dog.png", 0.76, 0.2, 3, 0.72, 0.27, dog_region, 0.3, 2, None))
    jobs.append(("vet/animal-cat.png", 0.88, 0.1, 0, 0.7, 0.25, None, None, 0, 0.03))
    jobs.append(("vet/animal-rabbit.png", 0.93, 0.08, 0, 0.7, 0.25, None, None, 0, 0.03))
    for nm in ("leaf-green", "leaf-heart", "leaf-silver"):
        jobs.append((f"florist/{nm}.png", 0.85, 0.15, 1, 0.8, 0.2, None, None, 0, 0.06))
    for nm in ("ribbon-pink", "ribbon-sage", "ribbon-butter", "ribbon-lavender"):
        jobs.append((f"florist/{nm}.png", 0.86, 0.14, 1, 0.8, 0.2, None, None, 0, 0.06))
    for nm in ("card-heart", "card-star", "card-flower"):
        jobs.append((f"florist/{nm}.png", 0.9, 0.1, 0, 0.86, 0.16, None, None, 0, 0.08))
    for nm in ("wrap-cream", "wrap-pink", "wrap-mint", "wrap-sky"):
        jobs.append((f"florist/{nm}.png", 0.93, 0.09, 0, 0.9, 0.13, None, None, 0, None))
    for rel, lmin, cmax, grow, lmin2, cmax2, region, pch, pdil, stdm in jobs:
        p = os.path.join(OUT, rel)
        if not os.path.exists(p):
            print("skip", rel)
            continue
        before = Image.open(p).convert("RGBA")
        res = cleanup(p, lmin, cmax, grow, lmin2, cmax2, region, pch, pdil, stdm)
        print(rel, res)
        after = Image.open(p).convert("RGBA")
        bg = Image.new("RGBA", (before.width * 2 + 8, before.height), (40, 40, 48, 255))
        bg.alpha_composite(before, (0, 0))
        bg.alpha_composite(after, (before.width + 8, 0))
        bg.convert("RGB").save(os.path.join(PREVIEW_DIR, rel.replace("/", "_")))
    dog = os.path.join(OUT, "vet/animal-dog.png")
    if os.path.exists(dog) and not DRY:
        add_contact_shadow(dog, cx=216 * 0.5, cy=280 * 0.93, rx=216 * 0.33, ry=280 * 0.055, alpha=70)


if __name__ == "__main__":
    main()
