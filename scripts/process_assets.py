#!/usr/bin/env python3
"""Process raw generated art into optimized game assets (v2).

v2 changes:
 - Wide full-bleed village world (2400x1600) + title panorama
 - Clean low-wall wide 2:1 isometric room shell: the raw herringbone floor diamond is
   perspective-corrected into an exact 2:1 isometric diamond (so the floor grid is exact 2:1)
 - 33 furniture items from the unified exact-2:1 isometric sheets (iso-sheet-*)
 - Matte clay toy miniature baker foods (baker2-*)

Run: python3 scripts/process_assets.py [scenery|furniture|baker|chars]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "raw")
OUT = os.path.join(ROOT, "public", "assets")

for sub in ["img", "char", "room", "baker", "furniture"]:
    os.makedirs(os.path.join(OUT, sub), exist_ok=True)

WORLD_W, WORLD_H = 2400, 1600
TITLE_W, TITLE_H = 1600, 1067

# Exact 2:1 isometric floor target used for the room shell (see InteriorScene ROOM constants)
ROOM_FLOOR = {
    "src_T": (575, 300), "src_R": (990, 522), "src_B": (585, 750), "src_L": (165, 520),
    "cx": 578, "cy": 523, "half_w": 413, "half_h": 206.5,
}


def border_bg_color(arr):
    h, w, _ = arr.shape
    ring = np.concatenate(
        [
            arr[:8, :, :].reshape(-1, 3),
            arr[-8:, :, :].reshape(-1, 3),
            arr[:, :8, :].reshape(-1, 3),
            arr[:, -8:, :].reshape(-1, 3),
        ]
    )
    return np.median(ring, axis=0)


def remove_bg_legacy(im, t_main=28, t_shadow=92, sat_max=0.16, ratio_min=0.68):
    """이전 세대 누끼 (캐릭터 통짜 인형 전용) — 크림 하이라이트를 복원하는 load_base 보정과 함께
    검증된 결과가 나오므로 캐릭터는 이 경로를 유지한다."""
    rgb = im.convert("RGB")
    arr = np.asarray(rgb).astype(np.float32)
    bg = border_bg_color(arr)
    dist = np.sqrt(((arr - bg) ** 2).sum(axis=2))
    lum = arr @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    bg_lum = float(bg @ np.array([0.299, 0.587, 0.114], dtype=np.float32))
    ratio = lum / max(1.0, bg_lum)
    mx = arr.max(axis=2)
    mn = arr.min(axis=2)
    sat = (mx - mn) / np.maximum(1.0, mx)
    shadow_like = (ratio > ratio_min) & (ratio < 1.03) & (sat < sat_max) & (dist < 110)
    cand = (dist < t_main) | (shadow_like & (dist < t_shadow))
    labels, n = ndimage.label(cand)
    border = set(np.unique(labels[0, :])) | set(np.unique(labels[-1, :])) | set(np.unique(labels[:, 0])) | set(np.unique(labels[:, -1]))
    border.discard(0)
    bg_mask = np.isin(labels, list(border))
    fg = ~bg_mask
    fg = ndimage.binary_opening(fg, iterations=1)
    labels2, n2 = ndimage.label(fg)
    if n2 > 1:
        sizes = ndimage.sum(fg, labels2, range(1, n2 + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= max(60, sizes.max() * 0.01)}
        fg = np.isin(labels2, list(keep))
    alpha = (fg * 255).astype(np.float32)
    alpha_img = Image.fromarray(alpha.astype(np.uint8), mode="L")
    eroded = alpha_img.filter(ImageFilter.MinFilter(3))
    alpha_img = Image.blend(eroded, alpha_img, 0.55)
    alpha_img = alpha_img.filter(ImageFilter.GaussianBlur(0.8))
    alpha_img = alpha_img.point(lambda v: 0 if v < 12 else (255 if v > 243 else int(v)))
    out = rgb.convert("RGBA")
    out.putalpha(alpha_img)
    return out


# Matting profiles (see remove_bg). The old cream-distance threshold (28px) and the loose
# shadow heuristic flooded into cream/white/pastel objects; the new matte uses a tight
# noise-adaptive distance, a hysteresis gradient barrier around every silhouette, and a
# smoothness-gated shadow pass so soft ground shadow is cleared without eating pale surfaces.
MATTE_PROFILES = {
    "default": {},
    # Conservative: never bypass the edge barrier for flat shadow (keeps very pale, smooth
    # white objects such as the gauze bandage and pearl beads intact; leaves a soft shadow rim).
    "keep_pale": {"lstd_max": 0.0},
}

MATTE_DEFAULTS = dict(
    sigma=1.2, t_bg_mult=2.2, t_bg_min=6.0,
    proj_lo=0.70, proj_hi=1.01, shadow_resid=24.0, shadow_sat=0.24, shadow_dist=150.0,
    t_lo=0.8, t_hi=3.2, lstd_max=0.92, hp_sigma=3.0, win=5,
    pocket_dist=4.0, pocket_min=40, pocket_lstd=0.9, pocket_gm=1.0,
)


def remove_bg(im, t_main=None, t_shadow=None, sat_max=None, ratio_min=None, profile=None):
    """Return RGBA PIL image with the cream studio background (and soft shadow) removed.

    Legacy kwargs (t_main/t_shadow/sat_max/ratio_min) are accepted for compatibility and ignored;
    pass profile="keep_pale" (or a dict of MATTE_DEFAULTS overrides) to tune a sheet.
    """
    P = dict(MATTE_DEFAULTS)
    if isinstance(profile, str):
        P.update(MATTE_PROFILES[profile])
    elif isinstance(profile, dict):
        P.update(profile)
    rgb = im.convert("RGB")
    arr = np.asarray(rgb).astype(np.float32)
    bg = border_bg_color(arr)
    dist = np.sqrt(((arr - bg) ** 2).sum(axis=2))
    bd = np.concatenate([dist[:8].ravel(), dist[-8:].ravel(), dist[:, :8].ravel(), dist[:, -8:].ravel()])
    noise = max(1.0, float(np.percentile(bd, 99)))
    t_bg = max(P["t_bg_min"], P["t_bg_mult"] * noise)

    # Colour gradient magnitude; weak edges only count where they connect to a strong edge
    # (hysteresis), so soft shading noise never forms a barrier on its own.
    sm = ndimage.gaussian_filter(arr, (P["sigma"], P["sigma"], 0))
    gy3 = np.gradient(sm, axis=0)
    gx3 = np.gradient(sm, axis=1)
    gm = np.sqrt((gx3 ** 2).sum(2) + (gy3 ** 2).sum(2))
    weak = gm > P["t_lo"]
    strong = gm > P["t_hi"]
    lab_e, _ = ndimage.label(weak, structure=np.ones((3, 3)))
    hit = set(np.unique(lab_e[strong])) - {0}
    barrier = np.isin(lab_e, list(hit))

    # Shadow colour model: darker than the backdrop along the backdrop's own colour ray
    proj = (arr * bg).sum(2) / (bg ** 2).sum()
    resid = np.sqrt(np.maximum(0, (arr ** 2).sum(2) - proj ** 2 * (bg ** 2).sum()))
    mx = arr.max(2)
    mn = arr.min(2)
    sat = (mx - mn) / np.maximum(1.0, mx)
    shadow = (
        (proj > P["proj_lo"]) & (proj < P["proj_hi"]) & (resid < P["shadow_resid"])
        & (sat < P["shadow_sat"]) & (dist < P["shadow_dist"])
    )
    # Smooth (texture-free) shadow bypasses the edge barrier; pale but textured surfaces do not.
    lum = arr @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    hp = lum - ndimage.gaussian_filter(lum, P["hp_sigma"])
    lstd = np.sqrt(np.maximum(0.0, ndimage.uniform_filter(hp * hp, P["win"]) - ndimage.uniform_filter(hp, P["win"]) ** 2))
    shadow_flat = shadow & (lstd < P["lstd_max"]) if P["lstd_max"] > 0 else np.zeros_like(shadow)

    passable = (dist < t_bg) | shadow_flat | (shadow & ~barrier)
    lab, n = ndimage.label(passable)
    border = set(np.unique(lab[0, :])) | set(np.unique(lab[-1, :])) | set(np.unique(lab[:, 0])) | set(np.unique(lab[:, -1]))
    border.discard(0)
    bg_mask = np.isin(lab, list(border))

    # Enclosed pure-backdrop pockets (gaps between balloon strings, inside handles)
    pocket = (~bg_mask) & (dist < P["pocket_dist"]) & (gm < P["pocket_gm"]) & (lstd < P["pocket_lstd"])
    plab, pn = ndimage.label(pocket)
    if pn:
        sizes = ndimage.sum(pocket, plab, range(1, pn + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= P["pocket_min"]}
        if keep:
            bg_mask |= np.isin(plab, list(keep))

    fg = ~bg_mask
    # clean tiny speckles in the background and stray foreground islands
    fg = ndimage.binary_opening(fg, iterations=1)
    labels2, n2 = ndimage.label(fg)
    if n2 > 1:
        sizes = ndimage.sum(fg, labels2, range(1, n2 + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= max(60, sizes.max() * 0.01)}
        fg = np.isin(labels2, list(keep))

    alpha = (fg * 255).astype(np.float32)
    # soften the alpha edge by 1px and slightly erode to avoid cream fringes
    alpha_img = Image.fromarray(alpha.astype(np.uint8), mode="L")
    eroded = alpha_img.filter(ImageFilter.MinFilter(3))
    alpha_img = Image.blend(eroded, alpha_img, 0.55)
    alpha_img = alpha_img.filter(ImageFilter.GaussianBlur(0.8))
    alpha_img = alpha_img.point(lambda v: 0 if v < 12 else (255 if v > 243 else int(v)))
    out = rgb.convert("RGBA")
    out.putalpha(alpha_img)
    return out



def _cap_matte(arr, remove, feather=1.25):
    """Clear a selected matte in-place; cap (do not multiply) the adjacent alpha."""
    if not remove.any():
        return
    dist = ndimage.distance_transform_edt(~remove)
    ceiling = np.rint(np.clip(dist / feather, 0, 1) * 255).astype(np.uint8)
    arr[..., 3] = np.minimum(arr[..., 3], ceiling)


def finish_furniture_matte(im, item_id):
    """Trim only the documented studio spill, after centering at output size."""
    if item_id not in ("shelf", "rug_flower"):
        return im
    arr = np.array(im.convert("RGBA"))
    h, w = arr.shape[:2]
    yy, xx = np.ogrid[:h, :w]
    x, y = xx / w, yy / h
    work = arr[..., :3].astype(np.int16)
    r, g, b = np.moveaxis(work, 2, 0)
    if item_id == "shelf":
        # Open spaces between uprights; exclude cream pottery above the middle shelf.
        openings = (((x > .13) & (x < .36) & (y > .25) & (y < .68)) |
                    ((x > .64) & (x < .88) & (y > .36) & (y < .76)) |
                    ((x > .36) & (x < .45) & (y > .330) & (y < .372)) |
                    ((x > .535) & (x < .64) & (y > .389) & (y < .448)))
        white = (b >= 205) & (r >= 222) & (g >= 215) & (r - g < 14) & (g - b < 24)
        remove = white & openings
    else:
        # The 2:1 framed flower rug has a gray studio strip outside its woven right edge.
        # Keep the corner and the green binding; this line is in normalized output space.
        right_edge = np.minimum(np.minimum(.470 + 1.02 * y, 1.460 - y), .944)
        remove = (x > right_edge) & (x > .495)
    _cap_matte(arr, remove, feather=1.6)
    return Image.fromarray(arr, "RGBA")


def finish_character_matte(im, hair_kind, region_mask):
    """Remove leftover studio ground and narrow light gaps from a framed doll."""
    arr = np.array(im.convert("RGBA"))
    h, w = arr.shape[:2]
    yy, xx = np.ogrid[:h, :w]
    x, y = xx / w, yy / h
    r, g, b = np.moveaxis(arr[..., :3].astype(np.int16), 2, 0)
    skin = region_mask[..., 1]
    near_neutral = (r - g < 23) & (g - b < 33) & (r - b < 46)
    # Canvas height and the shoe contact row are fixed by place_base_canvas.
    # Above the shoe bed, only clear spill past the feet (not pale trouser fabric).
    floor_roi = ((y > .883) & (region_mask[..., 2] < 89)) | (
        (y > .865) & ((x < .385) | (x > .623)) & (region_mask[..., 2] < 50)
    )
    floor_color = (r - g < 26) & (g - b < 35) & (r - b < 50)
    ground = floor_roi & (b >= 154) & floor_color & (skin < 80)
    # Include the dotted pale edge of the matte, without clipping warm brown shoes.
    ground |= ndimage.binary_dilation(ground, iterations=1) & floor_roi & near_neutral & (b >= 133) & (skin < 60)
    _cap_matte(arr, ground)
    if hair_kind == "long":
        cheek_zones = ((x > .225) & (x < .425) | (x > .575) & (x < .785)) & (y > .335) & (y < .438)
        pale = cheek_zones & near_neutral & (b > 169) & (skin < 106) & (arr[..., 3] > 40)
        labels, _ = ndimage.label(pale, structure=np.ones((3, 3), dtype=bool))
        gaps = np.zeros((h, w), dtype=bool)
        for k, box in enumerate(ndimage.find_objects(labels), start=1):
            if box is None:
                continue
            dy, dx = (sl.stop - sl.start for sl in box)
            hit = labels[box] == k
            if 6 <= hit.sum() <= 210 and dy > 1.12 * dx:
                gaps[box] |= hit
        _cap_matte(arr, gaps, feather=1.3)
    return Image.fromarray(arr, "RGBA")


def bbox_crop(im, pad_ratio=0.03):
    a = np.asarray(im.getchannel("A"))
    ys, xs = np.where(a > 16)
    if len(xs) == 0:
        return im
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    pad = int(max(x1 - x0, y1 - y0) * pad_ratio)
    x0 = max(0, x0 - pad)
    y0 = max(0, y0 - pad)
    x1 = min(im.width, x1 + pad)
    y1 = min(im.height, y1 + pad)
    return im.crop((x0, y0, x1, y1))


def find_homography(dst_pts, src_pts):
    """Homography mapping dst(x,y) -> src(u,v), returned in PIL PERSPECTIVE coefficient order."""
    A, b = [], []
    for (x, y), (u, v) in zip(dst_pts, src_pts):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        b.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        b.append(v)
    return np.linalg.solve(np.array(A, dtype=np.float64), np.array(b, dtype=np.float64))


def fit_resize(im, max_dim):
    w, h = im.size
    s = max_dim / max(w, h)
    if s != 1:
        im = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
    return im


def save_png(im, path, max_dim=None, crop=True):
    if crop:
        im = bbox_crop(im)
    if max_dim:
        im = fit_resize(im, max_dim)
    if os.path.basename(os.path.dirname(path)) == "furniture":
        im = finish_furniture_matte(im, os.path.splitext(os.path.basename(path))[0])
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "PNG", optimize=True)
    print("saved", os.path.relpath(path, ROOT), im.size, f"{os.path.getsize(path)//1024}KB")


def save_jpg(im, path, quality=86, max_dim=None):
    if max_dim:
        im = fit_resize(im.convert("RGB"), max_dim)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.convert("RGB").save(path, "JPEG", quality=quality, optimize=True, progressive=True)
    print("saved", os.path.relpath(path, ROOT), im.size, f"{os.path.getsize(path)//1024}KB")


def src(name):
    return Image.open(os.path.join(RAW, name + ".png")).convert("RGBA")


# ── 1. Scenery ────────────────────────────────────────────────────────
def build_scenery():
    # Wide full-bleed world background 2400x1600
    bg = src("village-bg-wide").convert("RGB")
    bg = bg.resize((WORLD_W, WORLD_H), Image.LANCZOS)
    save_jpg(bg, os.path.join(OUT, "img", "village-bg.jpg"), quality=84)

    # Title panorama
    tb = src("title-bg").convert("RGB")
    tb = tb.resize((TITLE_W, TITLE_H), Image.LANCZOS)
    save_jpg(tb, os.path.join(OUT, "img", "title-bg.jpg"), quality=86)

    # Room shell: perspective-correct the herringbone floor into an exact 2:1 diamond
    room = src("room-shell-empty").convert("RGB")
    W, H = room.size
    f = ROOM_FLOOR
    T, R, B, L = f["src_T"], f["src_R"], f["src_B"], f["src_L"]
    cx, cy, hw, hh = f["cx"], f["cy"], f["half_w"], f["half_h"]
    Tp, Rp, Bp, Lp = (cx, cy - hh), (cx + hw, cy), (cx, cy + hh), (cx - hw, cy)
    h = find_homography([Tp, Rp, Bp, Lp], [T, R, B, L])
    warp = room.transform((W, H), Image.PERSPECTIVE, tuple(h.tolist()), resample=Image.BICUBIC, fillcolor=(247, 243, 231))
    arr = np.asarray(warp).astype(np.float32)
    border = border_bg_color(arr)
    dist = np.sqrt(((arr - border) ** 2).sum(axis=2))
    ys, xs = np.where(dist > 40)
    pad = 14
    box = (int(max(0, xs.min() - pad)), int(max(0, ys.min() - pad)), int(min(W, xs.max() + 1 + pad)), int(min(H, ys.max() + 1 + pad)))
    room_c = warp.crop(box)
    save_jpg(room_c, os.path.join(OUT, "room", "room-shell.jpg"), quality=90)
    ox, oy = box[0], box[1]
    rw, rh = room_c.size
    print("ROOM crop box:", box, "size:", room_c.size)
    print("ROOM floor corners (in room-shell.jpg):")
    for name, p in [("T", Tp), ("R", Rp), ("B", Bp), ("L", Lp)]:
        print(f"  {name}: ({p[0]-ox:.1f}, {p[1]-oy:.1f})")
    print(f"  U = ({(Rp[0]-Tp[0])/9:.3f}, {(Rp[1]-Tp[1])/9:.3f})  V = ({(Lp[0]-Tp[0])/5:.3f}, {(Lp[1]-Tp[1])/5:.3f})")
    # save a gridded debug copy for the repo's asset-src (useful when tuning the grid)
    dbg = room_c.copy()
    from PIL import ImageDraw
    d = ImageDraw.Draw(dbg)
    def iso(u, v):
        return (Tp[0]-ox + u*(Rp[0]-Tp[0])/9 + v*(Lp[0]-Tp[0])/5, Tp[1]-oy + u*(Rp[1]-Tp[1])/9 + v*(Lp[1]-Tp[1])/5)
    for i in range(10):
        d.line([iso(i, 0), iso(i, 5)], fill=(220, 60, 60), width=2)
    for j in range(6):
        d.line([iso(0, j), iso(9, j)], fill=(60, 90, 220), width=2)
    dbg.save(os.path.join(RAW, "room-shell-grid-debug.png"))

    # Keep the bakery building & plot signpost assets (unchanged soft 3D sprites)
    if os.path.exists(os.path.join(RAW, "bakery.png")):
        save_png(remove_bg(src("bakery")), os.path.join(OUT, "img", "bakery.png"), 560)
    if os.path.exists(os.path.join(RAW, "plot.png")):
        save_png(remove_bg(src("plot")), os.path.join(OUT, "img", "plot.png"), 420)


# ── 2. Furniture sheets (unified 2:1 isometric v2) ────────────────────
SHEET_ITEMS = {
    "iso-sheet-1": ["oven", "dough_table", "display_case", "mixer"],
    "iso-sheet-2": ["counter", "cake_stand", "table_round", "table_long"],
    "iso-sheet-3": ["chair_pink", "chair_mint", "bench", "shelf"],
    "iso-sheet-4": ["bookcase", "sofa", "stool", "flower_stand"],
    "iso-sheet-5": ["balloon", "teddy", "cake_model", "lamp"],
    "iso-sheet-6": ["star_lamp", "plant_monstera", "plant_tulip", "plant_cactus"],
    "iso-sheet-7": ["plant_sunflower", "frame_croissant", "window_round", "clock"],
    "iso-sheet-8": ["bunting", "wall_shelf", "rug_flower", "rug_star"],
}

WALL_ITEMS = {"frame_croissant", "window_round", "clock", "bunting", "wall_shelf"}


def build_furniture():
    for sheet, ids in SHEET_ITEMS.items():
        if not os.path.exists(os.path.join(RAW, sheet + ".png")):
            print("skip missing", sheet)
            continue
        im = remove_bg(src(sheet))
        w, h = im.size
        hw, hh = w // 2, h // 2
        quads = [(0, 0, hw, hh), (hw, 0, w, hh), (0, hh, hw, h), (hw, hh, w, h)]
        for item_id, box in zip(ids, quads):
            # The checked-in v2 tabletop is restored art; the old sheet cutout
            # can erase the pale top, so don't overwrite it during a batch run.
            if item_id == "table_round":
                continue
            cell = im.crop(box)
            is_rug = item_id.startswith("rug_")
            max_dim = 320 if is_rug else 300
            save_png(cell, os.path.join(OUT, "furniture", f"{item_id}.png"), max_dim)

    # rugs sheet: 3 flat 2:1 isometric diamond rugs in a horizontal row
    if os.path.exists(os.path.join(RAW, "iso-sheet-rugs.png")):
        im = remove_bg(src("iso-sheet-rugs"), t_main=26, t_shadow=48, sat_max=0.12)
        w, h = im.size
        tw = w // 3
        for i, item_id in enumerate(["rug_flower", "rug_star", "rug_rainbow"]):
            cell = im.crop((i * tw, 0, (i + 1) * tw if i < 2 else w, h))
            save_png(cell, os.path.join(OUT, "furniture", f"{item_id}.png"), 320)


# ── 3. Baker stage (matte clay toy miniature food) ────────────────────
def build_baker():
    if os.path.exists(os.path.join(RAW, "baker-bench.png")):
        save_jpg(src("baker-bench"), os.path.join(OUT, "baker", "bench-bg.jpg"), quality=86)

    plate_src = "baker-plate2" if os.path.exists(os.path.join(RAW, "baker-plate2.png")) else "baker-plate"
    if os.path.exists(os.path.join(RAW, plate_src + ".png")):
        plate = Image.open(os.path.join(RAW, plate_src + ".png")).convert("RGBA")
        arr = np.asarray(plate.convert("RGB")).astype(np.float32)
        bg = border_bg_color(arr)
        dist = np.sqrt(((arr - bg) ** 2).sum(axis=2))
        ys, xs = np.where(dist > 16)
        cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
        rx, ry = (xs.max() - xs.min()) / 2, (ys.max() - ys.min()) / 2
        yy, xx = np.mgrid[0 : plate.height, 0 : plate.width]
        e = ((xx - cx) / (rx * 1.0)) ** 2 + ((yy - cy) / (ry * 1.0)) ** 2
        mask = np.clip((1.06 - e) / 0.08, 0, 1)
        alpha = (mask * 255).astype(np.uint8)
        plate.putalpha(Image.fromarray(alpha, mode="L"))
        save_png(plate, os.path.join(OUT, "baker", "plate.png"), 560)

    suffix = "2" if os.path.exists(os.path.join(RAW, "baker2-cookie.png")) else ""
    for shape in ["cookie", "star", "heart", "toast"]:
        save_png(remove_bg(src(f"baker{suffix}-{shape}")), os.path.join(OUT, "baker", f"{shape}.png"), 360)
    save_png(remove_bg(src(f"baker{suffix}-cream"), t_main=30, t_shadow=70), os.path.join(OUT, "baker", "cream.png"), 360)

    # toppings sheet 3x2
    im = remove_bg(src(f"baker{suffix}-toppings"))
    w, h = im.size
    cw, ch = w // 3, h // 2
    ids = ["strawberry", "blueberry", "candle", "chocochip", "star_candy", "heart_candy"]
    k = 0
    for r in range(2):
        for c in range(3):
            cell = im.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))
            save_png(cell, os.path.join(OUT, "baker", f"topping-{ids[k]}.png"), 150)
            k += 1


# ── 4. Characters (unchanged soft 3D doll assets) ─────────────────────
def build_chars():
    hairs = ["bob", "short", "ponytail", "bun", "cap"]
    outfits = ["dress", "overalls", "tee", "hoodie"]
    for hair in hairs:
        for outfit in outfits:
            name = f"char-{hair}-{outfit}"
            if not os.path.exists(os.path.join(RAW, name + ".png")):
                continue
            save_png(remove_bg(src(name)), os.path.join(OUT, "char", f"{name}.png"), 400)


if __name__ == "__main__":
    groups = sys.argv[1:] or ["scenery", "furniture", "baker", "chars"]
    if "scenery" in groups:
        build_scenery()
    if "furniture" in groups:
        build_furniture()
    if "baker" in groups:
        build_baker()
    if "chars" in groups:
        build_chars()
    print("done")
