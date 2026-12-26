#!/usr/bin/env python3
"""라운드10 보정 — 화실 나무 조각·물레 도자기 3D 클레이 에셋 처리.

입력(images CLI 로 만든 원본, 흰 배경 #FFFFFF + 부드러운 접지 그림자):
  asset-src/artist3d/raw/wood-board-{light,walnut,cherry}.png  — 3D 두께·나뭇결 나무판 (세 톤 같은 기하)
  asset-src/artist3d/raw/pottery-wheel.png                     — 3D 물레 회전판(세이지 테두리·원심 물레 결)
  asset-src/artist3d/raw/wood-carve-tex.png                    — 깎았을 때 드러나는 밝은 속살 나무 질감(불투명)

출력(public/assets/artist/):
  wood-board-{tone}.png  — 투명 RGBA. 흰 배경은 지우고, 흰 배경 위 접지 그림자는
                           '어두운 정도 → 알파'로 바꿔 따뜻한 반투명 그림자로 남긴다.
  pottery-wheel.png      — 투명 RGBA (같은 방식)
  wood-carve-tex.jpg     — 512 정사각 불투명 질감 타일
  + meta.json            — 나무판 '윗면(조각이 새겨질 면)' 상대 좌표 (tmp-qa/round10-artist3d/meta.json)

사용: python3 scripts/round10_artist3d_assets.py
"""
import json
import os

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "artist3d", "raw")
OUT = os.path.join(ROOT, "public", "assets", "artist")
QA = os.path.join(ROOT, "tmp-qa", "round10-artist3d")

SHADOW_RGB = np.array([54, 38, 24], dtype=np.float32)


def cutout_white_bg(im: Image.Image, core_chroma: float = 24.0, shadow_gain: float = 1.9, grow_iters: int = 2, grow_chroma: float = 18.0):
    """흰 배경 + 부드러운 회색 그림자 위의 3D 물체를 투명 PNG 로.

    그림자가 흰 배경을 살짝 물들인 회갈색(채도 5~21)이라 색 임계값만으로는 물체 가장자리와
    섞인다. 그래서 ① 채도가 뚜렷하거나(chroma≥core) 어두운 '물체 핵'만 잡고 ② 구멍을 채운 뒤
    ③ 가장자리만 조금 흡수해 실루엣을 닫는다. 나머지 배경은 '흰색에서 어두워진 만큼'을
    알파로 바꿔 따뜻한 그림자로 남긴다(물체 가까이의 그림자만). 가장자리 반투명 픽셀은
    가까운 불투명 픽셀 색으로 바꿔 흰 테두리를 없앤다.
    """
    arr = np.asarray(im.convert("RGB")).astype(np.float32)
    mx = arr.max(2)
    mn = arr.min(2)
    chroma = mx - mn
    lum = arr @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    r_, g_, b_ = arr[..., 0], arr[..., 1], arr[..., 2]
    greenish = (g_ >= r_ + 3) & (g_ >= b_ + 5)
    core = (chroma >= core_chroma) | (lum < 118) | greenish
    core = ndimage.binary_opening(core, iterations=1)
    labs, n2 = ndimage.label(core)
    if n2 > 1:
        sizes = ndimage.sum(core, labs, range(1, n2 + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= max(300, sizes.max() * 0.02)}
        core = np.isin(labs, list(keep))
    obj = ndimage.binary_fill_holes(core)
    st = np.ones((3, 3), dtype=bool)
    for _ in range(grow_iters):
        grow = ndimage.binary_dilation(obj, structure=st) & ((chroma >= grow_chroma) | greenish | (lum < 112))
        obj |= grow
    obj = ndimage.binary_closing(obj, structure=st, iterations=1)
    obj = ndimage.binary_fill_holes(obj)
    # 가장자리 반투명 픽셀 RGB → 가장 가까운 불투명(물체) 픽셀 색 (흰 테두리 제거)
    dist, ind = ndimage.distance_transform_edt(~obj, return_indices=True)
    edge = ~obj & (dist <= 2.5) & (chroma >= 6)
    near_rgb = arr[ind[0], ind[1]]
    arr_fixed = np.where(edge[..., None], near_rgb, arr)
    # 오브젝트 가장자리 페더
    soft = np.clip(ndimage.gaussian_filter(obj.astype(np.float32), 0.75), 0, 1)
    # 배경 위 그림자: 흰색에서 어두워진 만큼을 알파로 (흰 배경=0), 물체 가까이만
    bg_lum_ref = 252.0
    near = ndimage.binary_dilation(obj, iterations=90)
    dark = np.clip((bg_lum_ref - lum) / 255.0 * shadow_gain, 0, 0.72)
    dark = np.where(~obj & near & ~edge, dark, 0.0)
    a_obj = soft
    a_sh = dark * (1 - a_obj)
    alpha = a_obj + a_sh
    rgb = np.where(obj[..., None], arr_fixed, SHADOW_RGB[None, None, :])
    out = np.dstack([np.clip(rgb, 0, 255), np.clip(alpha * 255, 0, 255)]).astype(np.uint8)
    return Image.fromarray(out, "RGBA"), obj


def face_meta(obj: np.ndarray):
    ys, xs = np.where(obj)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    return dict(x0=int(x0), y0=int(y0), x1=int(x1), y1=int(y1))


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(QA, exist_ok=True)
    meta = {}

    boards = ["light", "walnut", "cherry"]
    for tone in boards:
        im = Image.open(os.path.join(RAW, f"wood-board-{tone}.png"))
        rgba, obj = cutout_white_bg(im, core_chroma=24.0, shadow_gain=1.85, grow_iters=2, grow_chroma=18.0)
        a = np.asarray(rgba)[..., 3]
        ys, xs = np.where(a > 6)
        pad = 4
        box = (max(0, xs.min() - pad), max(0, ys.min() - pad), min(rgba.width, xs.max() + 1 + pad), min(rgba.height, ys.max() + 1 + pad))
        rgba = rgba.crop(box)
        rgba.save(os.path.join(OUT, f"wood-board-{tone}.png"), "PNG", optimize=True)
        # 윗면(조각 새김 면) — 오브젝트 경계에서 베벨 두께만큼 안쪽
        ys2, xs2 = np.where(obj)
        bx0, bx1, by0, by1 = xs2.min() - box[0], xs2.max() - box[0], ys2.min() - box[1], ys2.max() - box[1]
        meta[f"wood-board-{tone}"] = dict(w=rgba.width, h=rgba.height, obj=[int(bx0), int(by0), int(bx1), int(by1)])
        print("saved", tone, rgba.size, meta[f"wood-board-{tone}"]["obj"])

    im = Image.open(os.path.join(RAW, "pottery-wheel.png"))
    rgba, obj = cutout_white_bg(im, core_chroma=22.0, shadow_gain=1.9, grow_iters=10, grow_chroma=10.0)
    a = np.asarray(rgba)[..., 3]
    ys, xs = np.where(a > 6)
    pad = 4
    box = (max(0, xs.min() - pad), max(0, ys.min() - pad), min(rgba.width, xs.max() + 1 + pad), min(rgba.height, ys.max() + 1 + pad))
    rgba = rgba.crop(box)
    rgba.save(os.path.join(OUT, "pottery-wheel.png"), "PNG", optimize=True)
    ys2, xs2 = np.where(obj)
    meta["pottery-wheel"] = dict(
        w=rgba.width, h=rgba.height,
        obj=[int(xs2.min() - box[0]), int(ys2.min() - box[1]), int(xs2.max() - box[0]), int(ys2.max() - box[1])],
    )
    print("saved wheel", rgba.size, meta["pottery-wheel"]["obj"])

    tex = Image.open(os.path.join(RAW, "wood-carve-tex.png")).convert("RGB")
    s = min(tex.size)
    tex = tex.crop(((tex.width - s) // 2, (tex.height - s) // 2, (tex.width + s) // 2, (tex.height + s) // 2)).resize((512, 512), Image.LANCZOS)
    tex.save(os.path.join(OUT, "wood-carve-tex.jpg"), "JPEG", quality=88, optimize=True)
    print("saved carve tex", tex.size)

    for tone in boards:
        m = meta[f"wood-board-{tone}"]
        m["face"] = [
            round(m["obj"][0] / m["w"], 4), round(m["obj"][1] / m["h"], 4),
            round(m["obj"][2] / m["w"], 4), round(m["obj"][3] / m["h"], 4),
        ]
    meta["pottery-wheel"]["center"] = [
        round((meta["pottery-wheel"]["obj"][0] + meta["pottery-wheel"]["obj"][2]) / 2 / meta["pottery-wheel"]["w"], 4),
    ]
    with open(os.path.join(QA, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=1)
    print(json.dumps(meta, indent=1))

    # 검수 컷: #222222 / 테이블 나무색 배경 합성
    tiles = []
    for name in ["wood-board-light.png", "wood-board-walnut.png", "wood-board-cherry.png", "pottery-wheel.png"]:
        p = Image.open(os.path.join(OUT, name)).convert("RGBA")
        p.thumbnail((300, 300), Image.LANCZOS)
        tiles.append((name, p))
    sheet = Image.new("RGB", (len(tiles) * 320, 660), (34, 34, 34))
    sheet.paste(Image.new("RGB", (len(tiles) * 320, 330), (206, 176, 142)), (0, 330))
    for i, (name, p) in enumerate(tiles):
        sheet.paste(p, (i * 320 + 10, 10), p)
        sheet.paste(p, (i * 320 + 10, 340), p)
    sheet.save(os.path.join(QA, "cutout-check.png"))
    print("qa sheet", os.path.join(QA, "cutout-check.png"))


if __name__ == "__main__":
    main()
