#!/usr/bin/env python3
"""4차 개편 — 농부(물길 타일·교배 작물·해충) · 화실(스텐실·가마) 3D 클레이 에셋 누끼·크롭·정규화

입력(images CLI 로 만든 원본, #222222 단색 배경): asset-src/{farmer2,artist2}/raw/*.png
출력(투명 배경 RGBA): public/assets/farmer2/*.png · public/assets/artist2/*.png
  + 농부 교배 작물 성장 꽃(stage-flower-<hybrid>.png) 4종은 기존 3D 클레이 꽃 에셋을 색조만 바꿔 farmer/ 에 저장

  pipes-sheet.png    (2×2) → source · pipe-straight · pipe-elbow · pipe-tee
  hybrids-sheet.png  (2×2) → hybrid-rainbowcarrot · hybrid-hearttomato · hybrid-candycorn · hybrid-moonberry
  pests-sheet.png    (2×2) → pest-caterpillar · pest-snail · pest-weed · pest-pebble
  stencils-sheet.png (3행×2열) → stencil-cloud · stencil-mountain · stencil-flower · stencil-star · stencil-house · stencil-cat
  kiln-sheet.png     (2×2) → kiln-closed · kiln-open · pedestal · glaze-jar

  · 배경색에서 멀어지는 픽셀만 오브젝트로 판정 → 가장자리 깎기 + 페더 + 디프린지
  · 접지 그림자는 렌더러가 따로 얹는다(여기서 굽지 않음)

검사 프리뷰: tmp-qa/mg4/sheet-dark.png · sheet-cream.png

사용: python3 scripts/mg4_assets.py
"""
import colorsys
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIT = os.path.join(ROOT, "tmp-qa", "mg4")

# (출력 폴더, 출력 이름, 원본 파일, (행, 열), 행 수, 열 수, 목표 높이 px, 배경 허용 오차)
JOBS = [
    # farmer2
    ("farmer2", "source", "pipes-sheet.png", (0, 0), 2, 2, 260, 26),
    ("farmer2", "pipe-straight", "pipes-sheet.png", (0, 1), 2, 2, 240, 26),
    ("farmer2", "pipe-elbow", "pipes-sheet.png", (1, 0), 2, 2, 240, 26),
    ("farmer2", "pipe-tee", "pipes-sheet.png", (1, 1), 2, 2, 240, 26),
    ("farmer2", "hybrid-rainbowcarrot", "hybrids-sheet.png", (0, 0), 2, 2, 256, 26),
    ("farmer2", "hybrid-hearttomato", "hybrids-sheet.png", (0, 1), 2, 2, 256, 26),
    ("farmer2", "hybrid-candycorn", "hybrids-sheet.png", (1, 0), 2, 2, 256, 26),
    ("farmer2", "hybrid-moonberry", "hybrids-sheet.png", (1, 1), 2, 2, 256, 26),
    ("farmer2", "pest-caterpillar", "pests-sheet.png", (0, 0), 2, 2, 220, 26),
    ("farmer2", "pest-snail", "pests-sheet.png", (0, 1), 2, 2, 220, 26),
    ("farmer2", "pest-weed", "pests-sheet.png", (1, 0), 2, 2, 220, 26),
    ("farmer2", "pest-pebble", "pests-sheet.png", (1, 1), 2, 2, 220, 26),
    # artist2
    ("artist2", "stencil-cloud", "stencils-sheet.png", (0, 0), 3, 2, 300, 26),
    ("artist2", "stencil-mountain", "stencils-sheet.png", (0, 1), 3, 2, 300, 26),
    ("artist2", "stencil-flower", "stencils-sheet.png", (1, 0), 3, 2, 300, 26),
    ("artist2", "stencil-star", "stencils-sheet.png", (1, 1), 3, 2, 300, 26),
    ("artist2", "stencil-house", "stencils-sheet.png", (2, 0), 3, 2, 300, 26),
    ("artist2", "stencil-cat", "stencils-sheet.png", (2, 1), 3, 2, 300, 26),
    ("artist2", "kiln-closed", "kiln-sheet.png", (0, 0), 2, 2, 320, 16),
    ("artist2", "kiln-open", "kiln-sheet.png", (0, 1), 2, 2, 320, 16),
    ("artist2", "pedestal", "kiln-sheet.png", (1, 0), 2, 2, 320, 26),
    ("artist2", "glaze-jar", "kiln-sheet.png", (1, 1), 2, 2, 320, 26),
]

RAW_DIRS = {
    "farmer2": os.path.join(ROOT, "asset-src", "farmer2", "raw"),
    "artist2": os.path.join(ROOT, "asset-src", "artist2", "raw"),
}


def cell_box(w, h, row, col, rows, cols):
    x0 = round(col * w / cols)
    x1 = round((col + 1) * w / cols)
    y0 = round(row * h / rows)
    y1 = round((row + 1) * h / rows)
    return x0, y0, x1, y1


def cutout(outdir, name, sheet, cell, rows, cols, target_h, tol):
    src = os.path.join(RAW_DIRS[outdir], sheet)
    im = Image.open(src).convert("RGB")
    W, H = im.size
    row, col = cell
    x0, y0, x1, y1 = cell_box(W, H, row, col, rows, cols)
    a = np.asarray(im).astype(np.float32)[y0:y1, x0:x1]
    h, w = a.shape[:2]
    ring = np.concatenate([a[:8, :].reshape(-1, 3), a[-8:, :].reshape(-1, 3), a[:, :8].reshape(-1, 3), a[:, -8:].reshape(-1, 3)])
    bg = np.median(ring, axis=0)
    dist = np.abs(a - bg).max(axis=2)
    # 배경보다 어두운 무채색 픽셀(구운 접지 그림자·AO)은 오브젝트가 아니다
    shadow = a.max(axis=2) <= bg.max() + 1
    mask = (dist > tol) & ~shadow

    # 바깥 배경만 플러드필로 제거 (오브젝트 안쪽 어두운 틈은 보존)
    lab, _ = ndimage.label(~mask)
    border_labels = set(np.unique(np.concatenate([lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]]))) - {0}
    outside = np.isin(lab, list(border_labels))
    obj = mask & ~outside

    # 가장 큰 연결 성분만 (먼지·조각 제거)
    lab2, n2 = ndimage.label(obj)
    if n2 > 0:
        sizes = ndimage.sum(obj, lab2, range(1, n2 + 1))
        obj = lab2 == (int(np.argmax(sizes)) + 1)

    # 오브젝트 안쪽 어두운 틈(가마 철문·눈동자 등) 메우기 — 배경에서 고립된 구멍은 모두 오브젝트로
    holes = ndimage.binary_fill_holes(obj) & ~obj
    hl, hn = ndimage.label(holes)
    for i in range(1, hn + 1):
        if int((hl == i).sum()) <= 3500:
            obj[hl == i] = True

    # 어두운 접지 AO·그늘 경계(1~3px)를 잘라 내도록 안쪽으로 깎는다
    core = ndimage.binary_erosion(obj, iterations=3)
    if core.sum() < obj.sum() * 0.55:
        core = ndimage.binary_erosion(obj, iterations=2)

    alpha = ndimage.gaussian_filter(core.astype(np.float32), 1.3)
    alpha = np.clip((alpha - 0.1) / 0.8, 0, 1) * 255.0
    alpha[alpha < 8] = 0

    # 디프린지 — alpha 가 있는 모든 가장자리 픽셀 색을 안쪽 불투명 색으로 채운다 (어두운 테두리·프린지 제거)
    rgb = a.copy()
    dist_t, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    edge = (alpha > 0) & (~core)
    rgb[edge] = a[iy[edge], ix[edge]]

    arr = np.zeros((h, w, 4), dtype=np.float32)
    arr[:, :, :3] = rgb
    arr[:, :, 3] = alpha
    # 투명 픽셀에는 가장 가까운 오브젝트 색을 발라 둔다 — 축소(LANCZOS) 때 어두운 배경색이 섞여
    # 1px 어두운 테두리가 생기는 것을 막는다
    _d0, (iy0, ix0) = ndimage.distance_transform_edt(alpha == 0, return_indices=True)
    filled_rgb = rgb[iy0, ix0]
    arr[:, :, :3] = filled_rgb

    ys, xs = np.where(alpha > 0)
    if len(ys) == 0:
        raise RuntimeError(f"empty cutout: {name}")
    yy0, yy1 = ys.min(), ys.max() + 1
    xx0, xx1 = xs.min(), xs.max() + 1
    pad = 6
    yy0 = max(0, yy0 - pad)
    xx0 = max(0, xx0 - pad)
    yy1 = min(h, yy1 + pad)
    xx1 = min(w, xx1 + pad)
    crop = arr[yy0:yy1, xx0:xx1]
    out_im = Image.fromarray(np.clip(crop, 0, 255).astype(np.uint8), "RGBA")
    scale = target_h / out_im.height
    out_im = out_im.resize((max(1, round(out_im.width * scale)), target_h), Image.LANCZOS)
    out = os.path.join(ROOT, "public", "assets", outdir)
    os.makedirs(out, exist_ok=True)
    out_im.save(os.path.join(out, f"{name}.png"), "PNG", optimize=True)
    print(f"{outdir}/{name}.png {out_im.size}")


def make_stage_flowers():
    """교배 작물의 2단계(꽃) 에셋 — 기존 3D 클레이 꽃 에셋을 색조만 바꿔 만든다"""
    src = os.path.join(ROOT, "public", "assets", "farmer")
    out = src
    # (하이브리드 id, 원본 꽃 id, 색조 회전(0~1) , 채도 배수, 밝기 배수)
    maps = [
        ("rainbowcarrot", "carrot", 0.42, 1.05, 1.02),
        ("hearttomato", "tomato", -0.06, 0.95, 1.06),
        ("candycorn", "corn", 0.9, 0.92, 1.08),
        ("moonberry", "strawberry", 0.14, 0.85, 1.1),
    ]
    for hid, base, dh, sat_k, val_k in maps:
        im = Image.open(os.path.join(src, f"stage-flower-{base}.png")).convert("RGBA")
        arr = np.asarray(im).astype(np.float32) / 255.0
        rgb = arr[:, :, :3]
        a = arr[:, :, 3]
        flat = rgb.reshape(-1, 3)
        hsv = np.array([colorsys.rgb_to_hsv(*p) for p in flat])
        hsv[:, 0] = (hsv[:, 0] + dh) % 1.0
        hsv[:, 1] = np.clip(hsv[:, 1] * sat_k, 0, 1)
        hsv[:, 2] = np.clip(hsv[:, 2] * val_k, 0, 1)
        # 초록 잎(색조 0.18~0.45)은 그대로 둔다
        orig_h = np.array([colorsys.rgb_to_hsv(*p)[0] for p in flat])
        leaf = (orig_h > 0.18) & (orig_h < 0.45) & (hsv[:, 1] > 0.15)
        hsv[leaf, 0] = orig_h[leaf]
        hsv[leaf, 1] = np.array([colorsys.rgb_to_hsv(*p)[1] for p in flat[leaf]])
        hsv[leaf, 2] = np.array([colorsys.rgb_to_hsv(*p)[2] for p in flat[leaf]])
        new_rgb = np.array([colorsys.hsv_to_rgb(*p) for p in hsv]).reshape(rgb.shape)
        out_arr = np.concatenate([new_rgb, a[:, :, None]], axis=2)
        out_im = Image.fromarray(np.clip(out_arr * 255, 0, 255).astype(np.uint8), "RGBA")
        out_im.save(os.path.join(out, f"stage-flower-{hid}.png"), "PNG", optimize=True)
        print(f"farmer/stage-flower-{hid}.png {out_im.size}")


def main() -> None:
    for job in JOBS:
        cutout(*job)
    make_stage_flowers()

    os.makedirs(AUDIT, exist_ok=True)
    by_dir = {}
    for job in JOBS:
        by_dir.setdefault(job[0], []).append(f"{job[0]}/{job[1]}.png")
    # 컨택트 시트 — #222222 와 #FAF5EA 배경 위 누끼 검수
    all_assets = [p for arr in by_dir.values() for p in arr]
    for suffix, rgb in (("dark", (0x22, 0x22, 0x22)), ("cream", (0xFA, 0xF5, 0xEA))):
        cols = 6
        rows = (len(all_assets) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * 200, rows * 220), rgb)
        dr = ImageDraw.Draw(sheet)
        for i, n in enumerate(all_assets):
            im = Image.open(os.path.join(ROOT, "public", "assets", n)).convert("RGBA")
            im.thumbnail((180, 180), Image.LANCZOS)
            x = (i % cols) * 200 + (200 - im.width) // 2
            y = (i // cols) * 220 + 26 + (180 - im.height) // 2
            sheet.paste(im, (x, y), im)
            label = os.path.basename(n).replace(".png", "")
            dr.text(((i % cols) * 200 + 6, (i // cols) * 220 + 6), label, fill=(240, 230, 200) if suffix == "dark" else (60, 50, 40))
        sheet.save(os.path.join(AUDIT, f"sheet-{suffix}.png"))
    # 확대 컷 (1:1 픽셀 확인용) — 절반 크기로만 모아 본다
    for suffix, rgb in (("dark", (0x22, 0x22, 0x22)), ("cream", (0xFA, 0xF5, 0xEA))):
        cols = 4
        rows = (len(all_assets) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * 320, rows * 340), rgb)
        dr = ImageDraw.Draw(sheet)
        for i, n in enumerate(all_assets):
            im = Image.open(os.path.join(ROOT, "public", "assets", n)).convert("RGBA")
            im.thumbnail((300, 300), Image.LANCZOS)
            x = (i % cols) * 320 + (320 - im.width) // 2
            y = (i // cols) * 340 + 30 + (300 - im.height) // 2
            sheet.paste(im, (x, y), im)
            dr.text(((i % cols) * 320 + 6, (i // cols) * 340 + 6), os.path.basename(n).replace(".png", ""), fill=(240, 230, 200) if suffix == "dark" else (60, 50, 40))
        sheet.save(os.path.join(AUDIT, f"zoom-{suffix}.png"))
    print("sheets:", AUDIT)


if __name__ == "__main__":
    main()
