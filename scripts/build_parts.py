#!/usr/bin/env python3
"""v0.3.1 소프트 3D 파츠 가공 파이프라인.

asset-src/raw/ 의 원본 이미지를 투명 PNG 게임 에셋으로 가공한다.

  char  : asset-src/raw/cp-*.png       → public/assets/char-parts/*.png   (480×680 정규 프레임)
          + src/render/charPartRefs.ts (색 재칠 기준값)
  dish  : asset-src/raw/dish-sheet.png → public/assets/baker/dish-{round,lace,wood,tray}.png (512×512)
  rugs  : asset-src/raw/rug-*-top.png  → public/assets/furniture/rug_{flower,star,rainbow}.png (512×256, 정확한 2:1 마름모)
  seats : asset-src/raw/*_back.png     → public/assets/furniture/*_back.png

사용: python3 scripts/build_parts.py [char|dish|rugs|seats|preview|all]
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "raw")
OUT = os.path.join(ROOT, "public", "assets")
FORCE = os.environ.get("FORCE") == "1"

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import process_assets as pa  # noqa: E402  (remove_bg, bbox_crop, fit_resize 공용)

# ── 정규 캐릭터 프레임 (논리 240×340 × DPR2) ─────────────────────────
LW, LH = 240, 340
S = 2
FW, FH = LW * S, LH * S
CX = 120
HEAD_Y = 112
FACE_SHAPES = {
    "round": (56, 56),
    "oval": (52, 60),
    "soft": (56, 55),
}

# ── 투명 배경 제거 도우미 ────────────────────────────────────────────
def remove_bg_global(im, t0=12, t1=30):
    """안쪽에 갇힌 크림 배경(머리카락 얼굴 구멍, 안경 렌즈 사이, 가방 끈 사이)까지 투명하게."""
    rgb = im.convert("RGB")
    arr = np.asarray(rgb).astype(np.float32)
    h, w, _ = arr.shape
    ring = np.concatenate(
        [arr[:8, :, :].reshape(-1, 3), arr[-8:, :, :].reshape(-1, 3), arr[:, :8, :].reshape(-1, 3), arr[:, -8:, :].reshape(-1, 3)]
    )
    bg = np.median(ring, axis=0)
    dist = np.sqrt(((arr - bg) ** 2).sum(axis=2))
    alpha = np.clip((dist - t0) / (t1 - t0), 0, 1)
    # 부드러운 가장자리: 1px 침식 + 블러
    a = Image.fromarray((alpha * 255).astype(np.uint8), "L")
    a = a.filter(ImageFilter.MinFilter(3))
    a = Image.blend(a, Image.fromarray((alpha * 255).astype(np.uint8), "L"), 0.6)
    a = a.filter(ImageFilter.GaussianBlur(0.7))
    # 아주 작은 점은 제거
    mask = np.asarray(a) > 16
    labels, n = ndimage.label(mask)
    if n > 1:
        sizes = ndimage.sum(mask, labels, range(1, n + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= max(40, sizes.max() * 0.004)}
        mask = np.isin(labels, list(keep))
    out = rgb.convert("RGBA")
    a_arr = np.asarray(a).copy()
    a_arr[~mask] = 0
    out.putalpha(Image.fromarray(a_arr, "L"))
    return out


def defringe(im):
    """가장자리 반투명 픽셀의 RGB 를 가장 가까운 불투명 픽셀 색으로 바꿔 크림 배경 번짐(헤일로)을 없앤다."""
    arr = np.asarray(im.convert("RGBA")).astype(np.uint8).copy()
    a = arr[:, :, 3]
    solid = a > 232
    if solid.all() or not solid.any():
        return im
    ind = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    nearest = arr[ind[0], ind[1]]
    soft = a <= 232
    arr[soft, :3] = nearest[soft, :3]
    return Image.fromarray(arr, "RGBA")


def alpha_bbox(im, thr=16):
    a = np.asarray(im.getchannel("A"))
    ys, xs = np.where(a > thr)
    if len(xs) == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def crop_alpha(im, thr=16, pad=0):
    im = defringe(im)
    bb = alpha_bbox(im, thr)
    if not bb:
        return im
    x0, y0, x1, y1 = bb
    x0 = max(0, x0 - pad)
    y0 = max(0, y0 - pad)
    x1 = min(im.width, x1 + pad)
    y1 = min(im.height, y1 + pad)
    return im.crop((x0, y0, x1, y1))


def split_cells(im, cols, rows):
    w, h = im.size
    out = []
    for r in range(rows):
        for c in range(cols):
            x0 = round(c * w / cols)
            x1 = round((c + 1) * w / cols)
            y0 = round(r * h / rows)
            y1 = round((r + 1) * h / rows)
            out.append(im.crop((x0, y0, x1, y1)))
    return out


def split_cells_raw(im, cols, rows):
    w, h = im.size
    out = []
    for r in range(rows):
        for c in range(cols):
            x0 = round(c * w / cols)
            x1 = round((c + 1) * w / cols)
            y0 = round(r * h / rows)
            y1 = round((r + 1) * h / rows)
            out.append(im.crop((x0, y0, x1, y1)))
    return out


# ── 캐릭터 프레임 배치 도우미 (좌표는 논리 px, 내부에서 ×S) ──────────
def paste_scaled(canvas, img_rgba, x, y, w, h=None):
    """(x, y) 논리 좌표에 img 를 w(논리) 폭으로 붙인다. h 가 없으면 비율 유지."""
    if h is None:
        h = w * img_rgba.height / max(1, img_rgba.width)
    tw = max(1, round(w * S))
    th = max(1, round(h * S))
    resized = img_rgba.resize((tw, th), Image.LANCZOS)
    canvas.alpha_composite(resized, (round(x * S), round(y * S)))
    return h


def place_center(canvas, img_rgba, cx, cy, w, h=None):
    if h is None:
        h = w * img_rgba.height / max(1, img_rgba.width)
    return paste_scaled(canvas, img_rgba, cx - w / 2, cy - h / 2, w, h), h


def place_top_center(canvas, img_rgba, cx, top, w, h=None):
    if h is None:
        h = w * img_rgba.height / max(1, img_rgba.width)
    return paste_scaled(canvas, img_rgba, cx - w / 2, top, w, h), h


def place_bottom_center(canvas, img_rgba, cx, bottom, w, h=None):
    if h is None:
        h = w * img_rgba.height / max(1, img_rgba.width)
    return paste_scaled(canvas, img_rgba, cx - w / 2, bottom - h, w, h), h


def place_box(canvas, img_rgba, x0, y0, x1, y1):
    tw = max(1, round((x1 - x0) * S))
    th = max(1, round((y1 - y0) * S))
    resized = img_rgba.resize((tw, th), Image.LANCZOS)
    canvas.alpha_composite(resized, (round(x0 * S), round(y0 * S)))


def dark_centroid_y(im_rgba):
    """눈 파츠의 가장 어두운 픽셀 무게중심 y (bbox 기준 상대값 0..1)."""
    a = np.asarray(im_rgba).astype(np.float32)
    al = a[:, :, 3] / 255.0
    rgb = a[:, :, :3]
    lum = (rgb @ np.array([0.299, 0.587, 0.114])) / 255.0
    wgt = np.clip(0.55 - lum, 0, 1) * al
    if wgt.sum() <= 0:
        return 0.5
    ys = np.arange(im_rgba.height)
    cy = (wgt.sum(axis=1) * ys).sum() / wgt.sum()
    return cy / max(1, im_rgba.height)


def opening_metrics(im_rgba):
    """앞머리 파츠의 얼굴 개구부(양옆 머리카락 사이의 투명한 틈) 폭·위치를 잰다."""
    al = np.asarray(im_rgba.getchannel("A")) > 110
    h, w = al.shape
    gaps = []
    for y in range(h):
        row = al[y]
        xs = np.where(row)[0]
        if len(xs) < 2:
            gaps.append((0, 0, 0))
            continue
        lx, rx = xs[0], xs[-1]
        # 그 행에서 머리카락에 둘러싸인 가장 큰 빈 구간
        inner = ~row[lx:rx + 1]
        if not inner.any():
            gaps.append((0, 0, 0))
            continue
        labels, n = ndimage.label(inner)
        best = 0
        best_c = (lx + rx) / 2
        for i in range(1, n + 1):
            idx = np.where(labels == i)[0]
            if len(idx) > best:
                best = len(idx)
                best_c = lx + (idx[0] + idx[-1]) / 2
        gaps.append((best, best_c, y))
    widths = np.array([g[0] for g in gaps], dtype=np.float32)
    maxw = float(widths.max())
    if maxw <= 0:
        return None
    # 개구부가 뚜렷한 행(최대 폭의 35% 이상)들의 범위
    rows = [g for g in gaps if g[0] >= maxw * 0.35]
    top = min(g[2] for g in rows)
    bottom = max(g[2] for g in rows)
    cx = float(np.mean([g[1] for g in rows]))
    return {"maxw": maxw, "cx": cx, "top": top, "bottom": bottom, "h": h, "w": w}


# ── raw 로드 & 셀 분할 ────────────────────────────────────────────────
def raw(name):
    return Image.open(os.path.join(RAW, name + ".png")).convert("RGBA")


def build_char():
    outdir = os.path.join(OUT, "char-parts")
    os.makedirs(outdir, exist_ok=True)
    saved = {}

    def save_part(name, canvas):
        path = os.path.join(outdir, f"{name}.png")
        canvas.save(path, "PNG", optimize=True)
        saved[name] = canvas

    # 1) 얼굴형 3종 (시트 1×3)
    faces_sheet = pa.remove_bg(raw("cp-faces"))
    faces = [crop_alpha(pa.remove_bg(c)) for c in split_cells_raw(faces_sheet, 3, 1)]
    for (fid, (rx, ry)), fimg in zip(FACE_SHAPES.items(), faces):
        c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        place_box(c, fimg, CX - rx, HEAD_Y - ry, CX + rx, HEAD_Y + ry)
        save_part(f"face-{fid}", c)

    # 2) 눈 4종 (2×2: round, happy, sparkle, sleepy)
    eyes_sheet = pa.remove_bg(raw("cp-eyes"))
    eye_cells = [crop_alpha(pa.remove_bg(c)) for c in split_cells_raw(eyes_sheet, 2, 2)]
    EYE_CFG = [("round", 62, 0.56), ("happy", 62, 0.60), ("sparkle", 64, 0.56), ("sleepy", 64, 0.52)]
    for (eid, w, yfrac), eimg in zip(EYE_CFG, eye_cells):
        c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        h = w * eimg.height / eimg.width
        # 눈동자 무게중심이 eyeY(116)에 오도록
        cy_rel = yfrac
        top = HEAD_Y + 4 - h * cy_rel
        place_top_center(c, eimg, CX, top, w, h)
        save_part(f"eyes-{eid}", c)

    # 3) 코 3종 (1×3)
    noses_sheet = pa.remove_bg(raw("cp-noses"))
    nose_cells = [crop_alpha(pa.remove_bg(c)) for c in split_cells_raw(noses_sheet, 3, 1)]
    for nid, w, nimg in zip(["dot", "button", "tiny"], [9, 16, 11], nose_cells):
        c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        place_center(c, nimg, CX, HEAD_Y + 18, w)
        save_part(f"nose-{nid}", c)

    # 4) 입 4종 (2×2: smile, open, cat, grin)
    mouths_sheet = pa.remove_bg(raw("cp-mouths"))
    mouth_cells = [crop_alpha(pa.remove_bg(c)) for c in split_cells_raw(mouths_sheet, 2, 2)]
    for mid, w, mimg in zip(["smile", "open", "cat", "grin"], [25, 27, 30, 33], mouth_cells):
        c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        place_center(c, mimg, CX, HEAD_Y + 33, w)
        save_part(f"mouth-{mid}", c)

    # 5) 귀 3종 (1×3) — 왼쪽 귀 하나를 좌우 반전해 양쪽에
    ears_sheet = pa.remove_bg(raw("cp-ears"))
    ear_cells = [crop_alpha(pa.remove_bg(c)) for c in split_cells_raw(ears_sheet, 3, 1)]
    EAR_CFG = [("round", 31, 1), ("small", 21, 5), ("pointed", 34, 1)]
    for (eid, h, inset), eimg in zip(EAR_CFG, ear_cells):
        c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        w = h * eimg.width / eimg.height
        for rx, ry in FACE_SHAPES.values():
            pass
        # 얼굴형마다 rx 가 달라서, 기준(round rx=56) 기준 상대 위치를 저장하지 않고
        # 프레임에는 round 기준으로 배치하되 얼굴 폭 차이는 작아(±4px) 자연스럽게 겹친다.
        rx = 56
        left = eimg
        right = eimg.transpose(Image.FLIP_LEFT_RIGHT)
        place_center(c, left, CX - rx - 1 - inset + 4, HEAD_Y + 8, w, h)
        place_center(c, right, CX + rx + 1 + inset - 4, HEAD_Y + 8, w, h)
        save_part(f"ear-{eid}", c)

    # 6) 헤어 앞/뒤 5종
    HAIR_FRONT_CFG = {
        # style : (target opening width factor of face width, bangs bottom y offset from HEAD_Y)
        "bob": (0.90, -19),
        "short": (0.92, -22),
        "ponytail": (0.90, -20),
        "bun": (0.92, -19),
        "long": (0.90, -19),
    }
    for sty, (wf, bangs_dy) in HAIR_FRONT_CFG.items():
        himg = crop_alpha(remove_bg_global(raw(f"cp-hair-front-{sty}")), pad=2)
        c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        m = opening_metrics(himg)
        rx, ry = FACE_SHAPES["round"]
        if m:
            scale = (2 * rx * wf) / m["maxw"]           # raw px → logical px
            w_log = himg.width * scale
            h_log = himg.height * scale
            x = CX - m["cx"] * scale
            y = (HEAD_Y + bangs_dy) - m["top"] * scale
            paste_scaled(c, himg, x, y, w_log, h_log)
        else:
            place_top_center(c, himg, CX, HEAD_Y - ry - 20, 2 * rx + 30)
        save_part(f"hair-front-{sty}", c)

    HAIR_BACK_CFG = {
        # style : (width, top)
        "bob": (144, 36),
        "short": (126, 42),
        "ponytail": (176, 30),
        "bun": (124, 22),
        "long": (182, 30),
    }
    for sty, (w, top) in HAIR_BACK_CFG.items():
        himg = crop_alpha(remove_bg_global(raw(f"cp-hair-back-{sty}")), pad=2)
        c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        place_top_center(c, himg, CX, top, w)
        save_part(f"hair-back-{sty}", c)

    # 7) 몸 · 의상 · 신발
    body = crop_alpha(pa.remove_bg(raw("cp-body")))
    c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    h = 164
    w = h * body.width / body.height
    place_top_center(c, body, CX, 156, w, h)
    save_part("body", c)

    OUTFIT_CFG = {
        # id : (width, top)
        "dress": (116, 176),
        "overalls": (124, 175),
        "tee": (110, 175),
        "hoodie": (106, 172),
        "baker_apron": (103, 172),
        "baker_chef": (118, 172),
    }
    for oid, (w, top) in OUTFIT_CFG.items():
        if oid == "baker_chef":
            # 연한 셀이지 배경 위 흰 조리복 원본 → 배경색 거리 기반으로 투명 처리
            oimg = crop_alpha(remove_bg_global(raw(f"cp-outfit-{oid}"), t0=12, t1=30), pad=2)
        else:
            oimg = crop_alpha(pa.remove_bg(raw(f"cp-outfit-{oid}")), pad=2)
        c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        place_top_center(c, oimg, CX, top, w)
        save_part(f"outfit-{oid}", c)

    shoes = crop_alpha(pa.remove_bg(raw("cp-shoes"), t_main=16, t_shadow=40), pad=2)
    c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    place_bottom_center(c, shoes, CX, 333, 64)
    save_part("shoes", c)

    # 8) 소품 5종
    hat = crop_alpha(remove_bg_global(raw("cp-acc-baker_hat"), t0=12, t1=30), pad=2)
    c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    place_bottom_center(c, hat, CX, HEAD_Y - 56 + 9, 94)
    save_part("acc-baker_hat", c)

    beret = crop_alpha(pa.remove_bg(raw("cp-acc-beret")), pad=2)
    c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    place_bottom_center(c, beret, CX + 4, HEAD_Y - 56 + 16, 92)
    save_part("acc-beret", c)

    pin = crop_alpha(pa.remove_bg(raw("cp-acc-hairpin")), pad=2)
    c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    place_center(c, pin, CX + 56 - 17, HEAD_Y - 30, 31)
    save_part("acc-hairpin", c)

    glasses = crop_alpha(remove_bg_global(raw("cp-acc-glasses")), pad=2)
    c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    place_center(c, glasses, CX, HEAD_Y + 4, 76)
    save_part("acc-glasses", c)

    bag_full = remove_bg_global(raw("cp-acc-bag"), t0=12, t1=30)
    bag = crop_alpha(bag_full, pad=2)
    # 가방 주머니(아래쪽 덩어리) 중심을 오른쪽 허리(154, 248)에 맞춘다
    bag_arr = np.asarray(bag_full.getchannel("A")) > 40
    bh_px, bw_px = bag_arr.shape
    lower = bag_arr.copy()
    lower[: int(bh_px * 0.5), :] = False
    ys_b, xs_b = np.where(lower)
    pouch_cx = float(xs_b.mean())
    pouch_cy = float(ys_b.mean())
    c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    s_bag = 0.125
    x0 = 153 - pouch_cx * s_bag
    y0 = 247 - pouch_cy * s_bag
    paste_scaled(c, bag, x0, y0, bw_px * s_bag, bh_px * s_bag)
    save_part("acc-bag", c)

    # 9) 색 재칠 기준값 (기준 파츠의 불투명 픽셀 HSL 평균) → TS 상수 파일
    def mean_hsl(im_rgba, sat_min=0.0):
        a = np.asarray(im_rgba).astype(np.float32) / 255.0
        al = a[:, :, 3]
        m = al > 0.6
        rgb = a[:, :, :3][m]
        hs = rgb_to_hsl_np(rgb)
        if sat_min > 0:
            hs = hs[hs[:, 1] >= sat_min]
        return hs.mean(axis=0)

    skin_ref = mean_hsl(saved["face-round"])
    hair_ref = mean_hsl(saved["hair-back-bob"])
    dress_ref = mean_hsl(saved["outfit-dress"], sat_min=0.16)
    shoe_ref = mean_hsl(saved["shoes"], sat_min=0.18)
    beret_ref = mean_hsl(saved["acc-beret"])
    refs = {
        "skin": [round(float(v), 4) for v in skin_ref],
        "hair": [round(float(v), 4) for v in hair_ref],
        "fabric": [round(float(v), 4) for v in dress_ref],
        "shoe": [round(float(v), 4) for v in shoe_ref],
        "beret": [round(float(v), 4) for v in beret_ref],
    }
    ts_path = os.path.join(ROOT, "src", "render", "charPartRefs.ts")
    with open(ts_path, "w", encoding="utf-8") as f:
        f.write("/** 자동 생성: scripts/build_parts.py — 색 재칠 기준 HSL (h:0..360, s:0..1, l:0..1) */\n")
        f.write("export type HslRef = [number, number, number];\n")
        f.write("export const CHAR_PART_REFS: Record<'skin' | 'hair' | 'fabric' | 'shoe' | 'beret', HslRef> = ")
        f.write(json.dumps(refs, indent=2).replace('"', "'") + ";\n")
    print("char parts:", len(saved), "refs:", refs)
    return saved


def rgb_to_hsl_np(rgb):
    """rgb: (N,3) 0..1 → (N,3) h(0..360), s(0..1), l(0..1)"""
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    mx = rgb.max(axis=1)
    mn = rgb.min(axis=1)
    l = (mx + mn) / 2
    d = mx - mn
    s = np.where(d == 0, 0, np.where(l > 0.5, d / np.maximum(1e-6, 2 - mx - mn), d / np.maximum(1e-6, mx + mn)))
    h = np.zeros_like(l)
    nz = d > 0
    rm = nz & (mx == r)
    gm = nz & (mx == g) & ~rm
    bm = nz & ~rm & ~gm
    h[rm] = ((g[rm] - b[rm]) / d[rm] + np.where(g[rm] < b[rm], 6, 0)) * 60
    h[gm] = ((b[gm] - r[gm]) / d[gm] + 2) * 60
    h[bm] = ((r[bm] - g[bm]) / d[bm] + 4) * 60
    return np.stack([h, s, l], axis=1)


# ── 제빵 그릇 4종 ────────────────────────────────────────────────────
def build_dish():
    outdir = os.path.join(OUT, "baker")
    os.makedirs(outdir, exist_ok=True)
    sheet = raw("dish-sheet")
    cells = split_cells_raw(sheet, 2, 2)
    ids = ["round", "lace", "wood", "tray"]
    for did, cell in zip(ids, cells):
        # 셀이지 초록 배경(그림자 포함)은 초록기(G>R)로, 따뜻한 도자기·나무(R>=G)는 불투명하게
        arr = np.asarray(cell.convert("RGB")).astype(np.float32)
        greenness = arr[:, :, 1] - arr[:, :, 0]
        alpha = 1.0 - np.clip((greenness - 3.0) / 8.0, 0, 1)
        # 아주 작은 먼지 점 제거: 가장 큰 덩어리만 유지
        mask_main = alpha > 0.35
        labels, n = ndimage.label(mask_main)
        if n > 1:
            sizes = ndimage.sum(mask_main, labels, range(1, n + 1))
            keep = int(np.argmax(sizes)) + 1
            grown = ndimage.binary_dilation(labels == keep, iterations=2)
            alpha = alpha * grown
        arr4 = np.dstack([arr, (alpha * 255.0)]).astype(np.uint8)
        keyed = Image.fromarray(arr4, "RGBA")
        im = crop_alpha(keyed, thr=120, pad=8)
        # 정사각 512×512 캔버스에 가운데 정렬, 접시 지름이 캔버스의 약 88% 차지
        canvas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        side = max(im.width, im.height)
        scale = min(1.0, 460 / side)
        im2 = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
        canvas.alpha_composite(im2, ((512 - im2.width) // 2, (512 - im2.height) // 2))
        path = os.path.join(outdir, f"dish-{did}.png")
        canvas.save(path, "PNG", optimize=True)
        print("saved", os.path.relpath(path, ROOT), canvas.size, f"{os.path.getsize(path)//1024}KB")


# ── 러그 3종: 정사각 탑뷰 → 정확한 2:1 마름모(512×256) ───────────────
def build_rugs():
    outdir = os.path.join(OUT, "furniture")
    os.makedirs(outdir, exist_ok=True)
    W, H = 512, 256
    for rid, srcname in [("rug_flower", "rug-flower-top"), ("rug_star", "rug-star-top"), ("rug_rainbow", "rug-rainbow-top")]:
        im = raw(srcname).convert("RGB")
        arr = np.asarray(im).astype(np.float32)
        # 배경(크림)과의 거리로 러그 정사각형 마스크 추출
        h, w, _ = arr.shape
        ring = np.concatenate([arr[:6, :].reshape(-1, 3), arr[-6:, :].reshape(-1, 3), arr[:, :6].reshape(-1, 3), arr[:, -6:].reshape(-1, 3)])
        bg = np.median(ring, axis=0)
        dist = np.sqrt(((arr - bg) ** 2).sum(axis=2))
        mask = dist > 26
        labels, n = ndimage.label(mask)
        if n > 1:
            sizes = ndimage.sum(mask, labels, range(1, n + 1))
            keep = int(np.argmax(sizes)) + 1
            mask = labels == keep
        ys, xs = np.where(mask)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        side = max(x1 - x0, y1 - y0)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        half = side / 2
        half = half * 0.972
        crop = im.crop((round(cx - half), round(cy - half), round(cx + half), round(cy + half))).resize((512, 512), Image.LANCZOS)
        # 회전 45° 후 세로 0.5 배 → 정확한 2:1 마름모
        rot = crop.convert("RGBA").rotate(45, resample=Image.BICUBIC, expand=True)
        # 회전 후 마름모의 대각선 길이 = 512*sqrt(2) → 폭 W, 높이 H 로 리사이즈
        rot = rot.resize((W, H), Image.LANCZOS)
        out = rot.copy()
        # 정확한 2:1 마름모 알파 마스크 (가장자리 1px AA, 살짝 안쪽으로)
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        nx = (xx + 0.5 - W / 2) / (W / 2 - 1.5)
        ny = (yy + 0.5 - H / 2) / (H / 2 - 1.5)
        d = np.abs(nx) + np.abs(ny)
        alpha = np.clip((1.0 - d) / 0.012, 0, 1) * 255
        # 회전 여백에 남은 크림 배경 픽셀 제거
        ra = np.asarray(out).astype(np.float32)[:, :, :3]
        rdist = np.sqrt(((ra - bg) ** 2).sum(axis=2))
        alpha = alpha * np.clip((rdist - 12) / 18, 0, 1)
        # 가장자리 3D 패브릭 입체 음영: 위·왼쪽 밖에서 빛 → 가장자리 밴드에 밝기 변화
        edge = np.clip((d - 0.90) / 0.10, 0, 1)   # 테두리 밴드(가장자리로 갈수록 1)
        light = np.clip((-nx * 0.62 - ny * 0.78 + 0.35), -1, 1)  # 윗/왼쪽 밝게
        arr4 = np.asarray(out).astype(np.float32)
        rgb = arr4[:, :, :3]
        # 밴드 안쪽(0.90~0.94) 어두운 실밥 그림자 + 바깥 림 하이라이트/음영
        rim_dark = np.exp(-((d - 0.955) / 0.022) ** 2) * 0.22
        rim_hi = np.exp(-((d - 0.925) / 0.018) ** 2) * np.clip(light, 0, 1) * 0.34
        rim_sh = np.exp(-((d - 0.93) / 0.03) ** 2) * np.clip(-light, 0, 1) * 0.34
        shade = 1.0 - rim_dark - rim_sh + rim_hi
        rgb = np.clip(rgb * shade[:, :, None], 0, 255)
        # 아주 미세한 직조 노이즈 (니트 결)
        rng = np.random.default_rng(abs(hash(rid)) % 100000)
        weave = (np.sin((xx * 1.9 + yy * 0.9) * 1.0) * 0.5 + 0.5) * 3.0 - 1.5
        rgb = np.clip(rgb + weave[:, :, None], 0, 255)
        arr4[:, :, :3] = rgb
        arr4[:, :, 3] = alpha
        res = Image.fromarray(arr4.astype(np.uint8), "RGBA")
        # 바깥 2px 은 완전히 투명하게 정리
        path = os.path.join(outdir, f"{rid}.png")
        pa.finish_furniture_matte(res, rid).save(path, "PNG", optimize=True)
        print("saved", os.path.relpath(path, ROOT), res.size, f"{os.path.getsize(path)//1024}KB")


# ── 앉는 가구 뒷모습 ─────────────────────────────────────────────────
def build_seats():
    outdir = os.path.join(OUT, "furniture")
    # iso 시트 분할 때 가장자리가 잘렸던 앞모습 2종은 새 원본으로 교체
    for sid in ["chair_mint", "stool"]:
        rp = os.path.join(RAW, f"{sid}.png")
        if os.path.exists(rp):
            fim = pa.bbox_crop(pa.remove_bg(Image.open(rp).convert("RGBA")))
            fim = pa.fit_resize(fim, 300)
            if sid == "chair_mint":
                # v0.3.2: 민트 의자 앞모습만 반대 대각선(↙)을 보고 있어 0도(↘) 기준에 맞게 좌우 반전
                fim = fim.transpose(Image.FLIP_LEFT_RIGHT)
            fim.save(os.path.join(outdir, f"{sid}.png"), "PNG", optimize=True)
            print("saved front", sid, fim.size)
    for sid in ["chair_pink", "chair_mint", "stool", "sofa", "bench"]:
        front_path = os.path.join(outdir, f"{sid}.png")
        fh = Image.open(front_path).height
        im = pa.remove_bg(raw(f"{sid}_back"))
        if sid in ("chair_mint", "sofa"):
            # v0.3.2: 생성된 뒷모습이 ↗(반대 대각선) 기준으로 나와 180도(↖) 기준에 맞게 좌우 반전
            im = im.transpose(Image.FLIP_LEFT_RIGHT)
        im = pa.bbox_crop(im)
        # 앞모습과 같은 높이로 맞춰 회전 시 크기가 튀지 않게 한다
        scale = fh / im.height
        im = im.resize((round(im.width * scale), fh), Image.LANCZOS)
        path = os.path.join(outdir, f"{sid}_back.png")
        im.save(path, "PNG", optimize=True)
        print("saved", os.path.relpath(path, ROOT), im.size, f"{os.path.getsize(path)//1024}KB")


if __name__ == "__main__":
    groups = sys.argv[1:] or ["all"]
    if "all" in groups:
        groups = ["char", "dish", "rugs", "seats"]
    if "char" in groups or "preview" in groups:
        build_char()
    if "dish" in groups:
        build_dish()
    if "rugs" in groups:
        build_rugs()
    if "seats" in groups:
        build_seats()
    print("done")
