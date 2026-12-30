#!/usr/bin/env python3
"""신규 직업 ① 별지기(별빛 천문대) 원본 이미지를 게임 에셋으로 가공한다.

 - building-stargazer : 평평한 중성 회색(#8E8E8E) 스튜디오 원본 → cut_gray_studio → public/assets/img/shop-stargazer.png (최대 560)
 - shop-iso-stargazer : 2×2 아이소메트릭 시트(gray #8E8E8E) remove_bg_flat → furniture/{telescope,starchart_desk,star_shelf,celestial_globe}.png (300)
 - room-stargazer     : room-shell.jpg 구도 유지본(1005×655) → room/room-stargazer.jpg
 - stage-stargazer    : stage-stargazer.png → img/stage-stargazer.jpg
 - vessel-jar / vessel-mobile / vessel-lantern → stargazer/vessel-{jar,mobile,lantern}.png (최대 440)
 - vessel-jar-front   : vessel-jar.png에서 유리 앞면 레이어(유리 윤기·명줄·금빛 별 장식) → stargazer/vessel-jar-front.png
 - charm-sheet        : 2×2 시트 → stargazer/charm-{moon,star,cloud,comet}.png (160)

실행: python3 scripts/process_assets_stargazer.py [building|furniture|room|stage|vessels|charms]
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from process_assets import save_png, save_jpg, src, OUT, RAW  # noqa: E402
from process_assets_stage2 import remove_bg_flat, grid_cells  # noqa: E402
from process_assets_redesign import cut_gray_studio  # noqa: E402


def raw_exists(key):
    return os.path.exists(os.path.join(RAW, key + ".png"))


def build_building():
    if not raw_exists("building-stargazer"):
        print("skip missing building-stargazer")
        return
    im = cut_gray_studio(src("building-stargazer"))
    save_png(im, os.path.join(OUT, "img", "shop-stargazer.png"), 560)


def build_furniture():
    if not raw_exists("shop-iso-stargazer"):
        print("skip missing shop-iso-stargazer")
        return
    im = remove_bg_flat(src("shop-iso-stargazer"), t_main=26)
    ids = ["telescope", "starchart_desk", "star_shelf", "celestial_globe"]
    for cell, item_id in zip(grid_cells(im, 2, 2), ids):
        save_png(cell, os.path.join(OUT, "furniture", f"{item_id}.png"), 300)


def build_room():
    if not raw_exists("room-stargazer"):
        print("skip missing room-stargazer")
        return
    im = src("room-stargazer").resize((1005, 655), Image.LANCZOS) if src("room-stargazer").size != (1005, 655) else src("room-stargazer")
    save_jpg(im, os.path.join(OUT, "room", "room-stargazer.jpg"), quality=88)


def build_stage():
    if not raw_exists("stage-stargazer"):
        print("skip missing stage-stargazer")
        return
    save_jpg(src("stage-stargazer"), os.path.join(OUT, "img", "stage-stargazer.jpg"), quality=82)


def build_vessels():
    for vid in ("jar", "mobile", "lantern"):
        key = f"vessel-{vid}"
        if not raw_exists(key):
            print("skip missing", key)
            continue
        im = remove_bg_flat(src(key), t_main=24)
        save_png(im, os.path.join(OUT, "stargazer", f"vessel-{vid}.png"), 440)
    build_jar_front()


def build_jar_front():
    """유리병 앞면 레이어 — 별하늘 위에 덮어 그릴 유리 윤기(테두리·곡면 반사)와 명줄·금빛 별 장식.

    vessel-jar.png(누끼 완료본)에서 뽑는다. 별자리 렌더러가 별하늘 위에 이 레이어를 덮어 그려야
    유리병 고유의 별 장식·테두리 빛이 원형 마스크에 가리지 않고 '병 속에 담긴 별빛'처럼 보인다.
      · 장식: 따뜻한 색(R>B, 채도>30)이면서 유리 배(타원) 안쪽인 픽셀 → 명줄·금빛 별·고리
      · 유리 윤기: 밝기 하이패스(작게 번진 밝기 − 크게 번진 밝기) → 유리 테두리 빛·곡면 반사
    """
    path = os.path.join(OUT, "stargazer", "vessel-jar.png")
    if not os.path.exists(path):
        print("skip missing vessel-jar.png for front layer")
        return
    im = Image.open(path).convert("RGBA")
    arr = np.asarray(im).astype(np.float32)
    h, w = arr.shape[:2]
    rgb = arr[..., :3]
    a = arr[..., 3]
    lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
    chroma = rgb.max(2) - rgb.min(2)
    warm = (rgb[..., 0] - rgb[..., 2]) > 28
    yy, xx = np.mgrid[0:h, 0:w]
    # 유리 배(둥근 몸통) — 중심 (0.5, 0.622) · 반지름 0.369 (상자 높이 = 그림 높이 기준)
    ell = np.sqrt(((xx - 0.5 * w) / (0.369 * h)) ** 2 + ((yy - 0.622 * h) / (0.369 * h)) ** 2)
    inside = ell < 1.02
    ornament = warm & (chroma > 30) & inside & (a > 128)
    hp = ndimage.gaussian_filter(lum, 3) - ndimage.gaussian_filter(lum, 20)
    glint = np.clip((hp - 6) / 16.5, 0, 1) * 0.55 * (a / 255)
    front = np.zeros((h, w, 4), np.float32)
    front[..., :3] = rgb
    front[..., 3] = np.where(ornament, a, 0)
    front[..., 3] = np.maximum(front[..., 3], np.where(inside, glint * 255, 0))
    front[..., :3] = np.where(front[..., 3:4] > 0, front[..., :3], 0)  # 투명 픽셀 RGB는 비워 PNG를 가볍게
    out = os.path.join(OUT, "stargazer", "vessel-jar-front.png")
    Image.fromarray(np.clip(front, 0, 255).astype(np.uint8), "RGBA").save(out, "PNG", optimize=True)
    print("saved", os.path.relpath(out, os.path.dirname(OUT)), im.size, f"{os.path.getsize(out)//1024}KB")


def build_charms():
    if not raw_exists("charm-sheet"):
        print("skip missing charm-sheet")
        return
    im = remove_bg_flat(src("charm-sheet"), t_main=24)
    ids = ["moon", "star", "cloud", "comet"]
    for cell, cid in zip(grid_cells(im, 2, 2), ids):
        save_png(cell, os.path.join(OUT, "stargazer", f"charm-{cid}.png"), 160)


if __name__ == "__main__":
    groups = sys.argv[1:] or ["building", "furniture", "room", "stage", "vessels", "charms"]
    if "building" in groups:
        build_building()
    if "furniture" in groups:
        build_furniture()
    if "room" in groups:
        build_room()
    if "stage" in groups:
        build_stage()
    if "vessels" in groups:
        build_vessels()
    if "charms" in groups:
        build_charms()
    print("done")
