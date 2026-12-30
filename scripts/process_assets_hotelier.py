#!/usr/bin/env python3
"""신규 직업 ③ 호텔리어(구름 호텔) 원본 이미지를 게임 에셋으로 가공한다.

 - building-hotelier : 평평한 중성 회색(#8E8E8E) 스튜디오 원본 → cut_gray_studio → public/assets/img/shop-hotelier.png (최대 560)
 - shop-iso-hotelier : 2×2 아이소메트릭 시트(gray #8E8E8E) remove_bg_flat → furniture/{reception_desk,luggage_cart,lobby_sofa,key_rack}.png (300)
 - room-hotelier     : room-shell.jpg 구도 유지본(1005×655) → room/room-hotelier.jpg
 - stage-hotelier    : stage-hotelier.png → img/stage-hotelier.jpg
 - theme-sheet       : 2×2 시트 → hotelier/theme-{sunny,cloud,forest,sunset}.png (정사각 400 · 알파 경계 크롭)
 - prop-sheet        : 3×2 시트 → hotelier/prop-{cake,vase,teacup,cushion,lamp,teddy}.png (정사각 160 · cushion은 cut_flat_strict로 따로 누끼)
 - gift-sheet        : 2×2 시트 → hotelier/gift-{macaron,herbtea,starcookie,flowerletter}.png (정사각 160 · macaron은 cut_flat_strict로 따로 누끼)

실행: python3 scripts/process_assets_hotelier.py [building|furniture|room|stage|themes|props|gifts]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from process_assets import save_png, save_jpg, src, OUT, RAW  # noqa: E402
from process_assets_stage2 import remove_bg_flat, grid_cells, cut_flat_strict, premult_resize  # noqa: E402
from process_assets_redesign import cut_gray_studio  # noqa: E402


def raw_exists(key):
    return os.path.exists(os.path.join(RAW, key + ".png"))


def alpha_bbox(im):
    a = np.asarray(im.convert("RGBA"))[..., 3]
    ys, xs = np.where(a >= 28)
    if len(xs) == 0:
        return 0, 0, im.width, im.height
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def save_square_png(im, rel_path, size, pad=0.05, align="center", premult=False):
    """알파 경계로 잘라 정사각 캔버스에 가운데(또는 아래) 정렬해 저장 — 캔버스에서 위치를 예측하기 쉽게."""
    im = im.convert("RGBA")
    im = im.crop(alpha_bbox(im))
    inner = int(size * (1 - pad * 2))
    k = min(inner / im.width, inner / im.height)
    w = max(1, int(round(im.width * k)))
    h = max(1, int(round(im.height * k)))
    sm = premult_resize(im, (w, h)) if premult else im.resize((w, h), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    x = (size - w) // 2
    if align == "bottom":
        y = size - int(round(size * pad)) - h
    else:
        y = (size - h) // 2
    canvas.paste(sm, (x, y), sm)
    path = os.path.join(OUT, rel_path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    canvas.save(path, "PNG", optimize=True)
    print("saved", os.path.relpath(path, os.path.dirname(OUT)), canvas.size, f"{os.path.getsize(path)//1024}KB")


def build_building():
    if not raw_exists("building-hotelier"):
        print("skip missing building-hotelier")
        return
    im = cut_gray_studio(src("building-hotelier"))
    save_png(im, os.path.join(OUT, "img", "shop-hotelier.png"), 560)


def build_furniture():
    if not raw_exists("shop-iso-hotelier"):
        print("skip missing shop-iso-hotelier")
        return
    im = remove_bg_flat(src("shop-iso-hotelier"), t_main=30)
    ids = ["reception_desk", "luggage_cart", "lobby_sofa", "key_rack"]
    for cell, item_id in zip(grid_cells(im, 2, 2), ids):
        save_png(cell, os.path.join(OUT, "furniture", f"{item_id}.png"), 300)


def build_room():
    if not raw_exists("room-hotelier"):
        print("skip missing room-hotelier")
        return
    s = src("room-hotelier")
    im = s.resize((1005, 655), Image.LANCZOS) if s.size != (1005, 655) else s
    save_jpg(im, os.path.join(OUT, "room", "room-hotelier.jpg"), quality=88)


def build_stage():
    if not raw_exists("stage-hotelier"):
        print("skip missing stage-hotelier")
        return
    save_jpg(src("stage-hotelier"), os.path.join(OUT, "img", "stage-hotelier.jpg"), quality=82)


def cut_vignette_bg(cell):
    """테마 시트 전용 누끼 — 셀 가장자리의 부드러운 회색 비네트(밝기 138→170)와 바닥 그림자를
    테두리에서 플러드필로 지운다. 무채색(채도 낮음)이면서 국소 배경보다 어둡지 않은(=그림자 포함) 픽셀만 배경 후보."""
    rgb = cell.convert("RGB")
    arr = np.asarray(rgb).astype(np.float32)
    H, W = arr.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xn = (xx - W / 2) / (W / 2)
    yn = (yy - H / 2) / (H / 2)
    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    mx = arr.max(2)
    mn = arr.min(2)
    sat = (mx - mn) / np.maximum(1, mx)
    ring = np.zeros((H, W), bool)
    ring[:10] = True
    ring[-10:] = True
    ring[:, :10] = True
    ring[:, -10:] = True
    sel = ring & (sat < 0.075)
    terms = [np.ones_like(xn), xn, yn, xn ** 2, xn * yn, yn ** 2]
    A = np.stack([t[sel] for t in terms], axis=1)
    bgm = np.zeros_like(arr)
    for c in range(3):
        coef = np.linalg.lstsq(A, arr[sel][:, c], rcond=None)[0]
        bgm[:, :, c] = sum(coef[i] * terms[i] for i in range(len(terms)))
    bgl = 0.299 * bgm[..., 0] + 0.587 * bgm[..., 1] + 0.114 * bgm[..., 2]
    cand = (sat < 0.10) & ((mx - mn) < 18) & (lum < bgl + 24) & (lum > 55)
    labels, _n = ndimage.label(cand)
    border = set(np.unique(labels[0, :])) | set(np.unique(labels[-1, :])) | set(np.unique(labels[:, 0])) | set(np.unique(labels[:, -1]))
    border.discard(0)
    bg = np.isin(labels, list(border))
    fg = ~bg
    fg = ndimage.binary_opening(fg, iterations=1)
    lab2, n2 = ndimage.label(fg)
    if n2 > 1:
        sizes = ndimage.sum(fg, lab2, range(1, n2 + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= max(200, sizes.max() * 0.02)}
        fg = np.isin(lab2, list(keep))
    alpha_img = Image.fromarray((fg * 255).astype(np.uint8), mode="L")
    eroded = alpha_img.filter(ImageFilter.MinFilter(3))
    alpha_img = Image.blend(eroded, alpha_img, 0.5)
    alpha_img = alpha_img.filter(ImageFilter.GaussianBlur(0.7))
    alpha_img = alpha_img.point(lambda v: 0 if v < 14 else (255 if v > 240 else int(v)))
    out = rgb.convert("RGBA")
    out.putalpha(alpha_img)
    return out


def build_themes():
    if not raw_exists("theme-sheet"):
        print("skip missing theme-sheet")
        return
    sheet = src("theme-sheet")
    ids = ["sunny", "cloud", "forest", "sunset"]
    for cell, tid in zip(grid_cells(sheet, 2, 2), ids):
        cell = cut_vignette_bg(cell)
        # 방 장면 카드는 알파 경계로 잘라 꽉 찬 정사각으로 저장
        cell = cell.convert("RGBA").crop(alpha_bbox(cell))
        side = max(cell.width, cell.height)
        sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        sq.paste(cell, ((side - cell.width) // 2, (side - cell.height) // 2), cell)
        sq = sq.resize((400, 400), Image.LANCZOS)
        path = os.path.join(OUT, "hotelier", f"theme-{tid}.png")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        sq.save(path, "PNG", optimize=True)
        print("saved", os.path.relpath(path, os.path.dirname(OUT)), sq.size, f"{os.path.getsize(path)//1024}KB")


def punch_enclosed_bg(im, tol=30, d_core=5.0, core_frac=0.5, d_mean=6.5, min_area=40):
    """손잡이 고리 안처럼 물체에 둘러싸여 플러드필이 못 닿은 '진짜 배경 회색'만 투명으로 뚫는다.

    예전에는 배경과의 거리(tol)만 보고 셀 전체에서 배경색에 가까운 픽셀을 전부 뚫었다.
    그래서 쿠션 우측 하단 그늘·마카롱 아래쪽 그늘·유리 주전자 몸통·꽃병 그늘처럼
    배경색과 비슷한 회색빛 어두운 면까지 파먹혀 잔 구멍이 생겼다.
    이제는 tol 안의 '연결된 면'마다 통계를 내어, 거의 정확한 배경색(dist<d_core)이 절반 이상이고
    평균이 배경에 아주 가깝고(d_mean), 면적이 충분한(min_area) 진짜 고리 구멍만 뚫는다.
    주전자 손잡이 고리(teacup 744px · herbtea 2309px)는 통과하고, 그늘 덩어리들은 모두 탈락한다.
    """
    arr = np.asarray(im.convert("RGBA")).astype(np.float32).copy()
    h, w = arr.shape[:2]
    ring = np.zeros((h, w), bool)
    ring[:6] = True
    ring[-6:] = True
    ring[:, :6] = True
    ring[:, -6:] = True
    bg = np.median(arr[ring][:, :3], axis=0)
    dist = np.sqrt(((arr[..., :3] - bg) ** 2).sum(2))
    hole = (dist < tol) & (arr[..., 3] > 0)
    lab, n = ndimage.label(hole)
    punched = np.zeros_like(hole)
    for i in range(1, n + 1):
        m = lab == i
        if int(m.sum()) < min_area:
            continue
        if float(dist[m].mean()) > d_mean:
            continue
        if float((dist[m] < d_core).mean()) < core_frac:
            continue
        punched |= m
    arr[..., 3][punched] = 0
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")
    return out


# 내부·실루엣 그늘을 배경으로 파먹지 않도록 엄격한 테두리 플러드필로 따로 누끼 내는 2종
# (쿠션 밑단 그늘, 파란 마카롱 옆 그늘 → 예전 t_main=26 누끼가 베어 먹었다)
STRICT_PROP_IDS = {"cushion"}
STRICT_GIFT_IDS = {"macaron"}


def build_props():
    if not raw_exists("prop-sheet"):
        print("skip missing prop-sheet")
        return
    im = remove_bg_flat(src("prop-sheet"), t_main=26)
    ids = ["cake", "vase", "teacup", "cushion", "lamp", "teddy"]
    raw_cells = grid_cells(src("prop-sheet"), 3, 2)
    for cell, rcell, pid in zip(grid_cells(im, 3, 2), raw_cells, ids):
        if pid in STRICT_PROP_IDS:
            cut = cut_flat_strict(rcell, d_main=26.0)
            save_square_png(cut, f"hotelier/prop-{pid}.png", 160, pad=0.05, align="center", premult=True)
            continue
        cell = punch_enclosed_bg(cell)
        save_square_png(cell, f"hotelier/prop-{pid}.png", 160, pad=0.05, align="center")


def build_gifts():
    if not raw_exists("gift-sheet"):
        print("skip missing gift-sheet")
        return
    im = remove_bg_flat(src("gift-sheet"), t_main=26)
    ids = ["macaron", "herbtea", "starcookie", "flowerletter"]
    raw_cells = grid_cells(src("gift-sheet"), 2, 2)
    for cell, rcell, gid in zip(grid_cells(im, 2, 2), raw_cells, ids):
        if gid in STRICT_GIFT_IDS:
            cut = cut_flat_strict(rcell, d_main=26.0)
            save_square_png(cut, f"hotelier/gift-{gid}.png", 160, pad=0.05, align="center", premult=True)
            continue
        cell = punch_enclosed_bg(cell)
        save_square_png(cell, f"hotelier/gift-{gid}.png", 160, pad=0.05, align="center")


if __name__ == "__main__":
    groups = sys.argv[1:] or ["building", "furniture", "room", "stage", "themes", "props", "gifts"]
    if "building" in groups:
        build_building()
    if "furniture" in groups:
        build_furniture()
    if "room" in groups:
        build_room()
    if "stage" in groups:
        build_stage()
    if "themes" in groups:
        build_themes()
    if "props" in groups:
        build_props()
    if "gifts" in groups:
        build_gifts()
    print("done")
