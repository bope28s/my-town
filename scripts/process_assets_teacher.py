#!/usr/bin/env python3
"""신규 직업 ② 교사(무지개 학교) 원본 이미지를 게임 에셋으로 가공한다.

 - building-teacher : 평평한 중성 회색(#8E8E8E) 스튜디오 원본 → cut_gray_studio → public/assets/img/shop-teacher.png (최대 560)
 - shop-iso-teacher : 2×2 아이소메트릭 시트(gray #8E8E8E) remove_bg_flat → furniture/{chalkboard,story_shelf,story_desk,puppet_stage}.png (300)
 - room-teacher     : room-shell.jpg 구도 유지본(1005×655) → room/room-teacher.jpg
 - stage-teacher    : stage-teacher.png → img/stage-teacher.jpg
 - hero-sheet       : 2×2 시트 → cut_flat_strict(외곽 플러드필만·턱밑/목 그늘 보호·별빛 글로우 제거) → teacher/hero-{dragon,rabbit,squirrel,cat}.png (정사각 320 · 아래 정렬)
 - place-sheet      : 2×2 시트 → teacher/place-{cabin,cloud,train,hill}.png (정사각 360)
 - sticker-sheet    : 3×3 시트 → teacher/sticker-{key,star,umbrella,heart,letter,note,lantern,flower,rainbow}.png (정사각 128)

실행: python3 scripts/process_assets_teacher.py [building|furniture|room|stage|heroes|places|stickers]
"""
import os
import sys

import numpy as np
from PIL import Image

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
    if not raw_exists("building-teacher"):
        print("skip missing building-teacher")
        return
    im = cut_gray_studio(src("building-teacher"))
    save_png(im, os.path.join(OUT, "img", "shop-teacher.png"), 560)


def build_furniture():
    if not raw_exists("shop-iso-teacher"):
        print("skip missing shop-iso-teacher")
        return
    im = remove_bg_flat(src("shop-iso-teacher"), t_main=26)
    ids = ["chalkboard", "story_shelf", "story_desk", "puppet_stage"]
    for cell, item_id in zip(grid_cells(im, 2, 2), ids):
        save_png(cell, os.path.join(OUT, "furniture", f"{item_id}.png"), 300)


def build_room():
    if not raw_exists("room-teacher"):
        print("skip missing room-teacher")
        return
    s = src("room-teacher")
    im = s.resize((1005, 655), Image.LANCZOS) if s.size != (1005, 655) else s
    save_jpg(im, os.path.join(OUT, "room", "room-teacher.jpg"), quality=88)


def build_stage():
    if not raw_exists("stage-teacher"):
        print("skip missing stage-teacher")
        return
    save_jpg(src("stage-teacher"), os.path.join(OUT, "img", "stage-teacher.jpg"), quality=82)


def build_heroes():
    if not raw_exists("hero-sheet"):
        print("skip missing hero-sheet")
        return
    sheet = src("hero-sheet")
    ids = ["dragon", "rabbit", "squirrel", "cat"]
    for cell, hid in zip(grid_cells(sheet, 2, 2), ids):
        cut = cut_flat_strict(cell, d_main=24.0, glow_r=20.0)
        save_square_png(cut, f"teacher/hero-{hid}.png", 320, pad=0.04, align="bottom", premult=True)


def build_places():
    if not raw_exists("place-sheet"):
        print("skip missing place-sheet")
        return
    im = remove_bg_flat(src("place-sheet"), t_main=22)
    ids = ["cabin", "cloud", "train", "hill"]
    for cell, pid in zip(grid_cells(im, 2, 2), ids):
        # 장면 카드는 정사각 둥근 모서리 — 알파 경계로 잘라 꽉 찬 정사각으로 저장
        cell = cell.convert("RGBA").crop(alpha_bbox(cell))
        side = max(cell.width, cell.height)
        sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        sq.paste(cell, ((side - cell.width) // 2, (side - cell.height) // 2), cell)
        sq = sq.resize((360, 360), Image.LANCZOS)
        path = os.path.join(OUT, "teacher", f"place-{pid}.png")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        sq.save(path, "PNG", optimize=True)
        print("saved", os.path.relpath(path, os.path.dirname(OUT)), sq.size, f"{os.path.getsize(path)//1024}KB")


def punch_enclosed_bg(im, tol=30):
    """열쇠 고리 안처럼 물체에 둘러싸여 플러드필이 못 닿은 배경 회색을 투명으로 뚫는다."""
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
    arr[..., 3][hole] = 0
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")
    return out


def build_stickers():
    if not raw_exists("sticker-sheet"):
        print("skip missing sticker-sheet")
        return
    im = remove_bg_flat(src("sticker-sheet"), t_main=24)
    ids = ["key", "star", "umbrella", "heart", "letter", "note", "lantern", "flower", "rainbow"]
    for cell, sid in zip(grid_cells(im, 3, 3), ids):
        cell = punch_enclosed_bg(cell)
        save_square_png(cell, f"teacher/sticker-{sid}.png", 128, pad=0.05, align="center")


if __name__ == "__main__":
    groups = sys.argv[1:] or ["building", "furniture", "room", "stage", "heroes", "places", "stickers"]
    if "building" in groups:
        build_building()
    if "furniture" in groups:
        build_furniture()
    if "room" in groups:
        build_room()
    if "stage" in groups:
        build_stage()
    if "heroes" in groups:
        build_heroes()
    if "places" in groups:
        build_places()
    if "stickers" in groups:
        build_stickers()
    print("done")
