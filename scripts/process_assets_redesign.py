#!/usr/bin/env python3
"""v3 8단계 재디자인 — 건물 외관 3종·실내 껍데기 3종 가공 + 누끼/정렬 검수.

건물(평평한 중성 회색 #8E8E8E 스튜디오 배경 · 그림자 없음):
  building-artist-v3 / building-composer-v3 / building-farmer-v3
    → cut_gray_studio() (3차 곡면 배경 추정 + 바닥 그림자 플러드 + 테두리 색 번짐 제거)
    → bbox_crop → fit 560 → public/assets/img/shop-{artist,composer,farmer}.png

실내 껍데기(room-shell.jpg 를 --edit 기준으로 만든 1005×655 구도 유지본):
  room-artist-v3 / room-farmer-v3 / room-composer-v3 → public/assets/room/room-{job}.jpg
  → 정렬 검증: room-shell.jpg 의 2:1 아이소메트릭 바닥 마름모(ROOM 상수)를 겹쳐
    screenshots/v3-step8-redesign/07-{job}-interior-alignment.png 로 저장, 마름모 4모서리 실측 오차 보고.

실행: python3 scripts/process_assets_redesign.py [buildings|rooms|align|all]
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from process_assets import bbox_crop, fit_resize  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "raw")
OUT = os.path.join(ROOT, "public", "assets")
SHOTS = os.path.join(ROOT, "screenshots", "v3-step8-redesign")

BUILDINGS = [
    ("building-artist-v3", "shop-artist.png"),
    ("building-composer-v3", "shop-composer.png"),
    ("building-farmer-v3", "shop-farmer.png"),
]

ROOMS = [
    ("room-artist-v3", "room-artist.jpg"),
    ("room-farmer-v3", "room-farmer.jpg"),
    ("room-composer-v3", "room-composer.jpg"),
]

# InteriorScene.tsx ROOM 상수와 같은 값 (1005×655 논리 좌표계의 2:1 아이소메트릭 바닥 마름모)
ROOM_W, ROOM_H = 1005, 655
ROOM_GRID = dict(
    COLS=9, ROWS=5, OX=448.0, OY=194.5, UX=45.889, UY=22.944, VX=-82.6, VY=41.3, WALL_H=176.0, BASEBOARD=10.0,
)


def iso_point(u, v, g=ROOM_GRID):
    return g["OX"] + u * g["UX"] + v * g["VX"], g["OY"] + u * g["UY"] + v * g["VY"]


def cut_gray_studio(im):
    """평평한 중성 회색 스튜디오 배경(#8E8E8E 계열, 은은한 세로 그라데이션) 전용 누끼.

    - 배경: 테두리 링으로 3차 곡면을 맞춰 그라데이션까지 흡수.
    - 바닥 그림자: 배경과 이어진 '매끄러운 무채색(살짝 따뜻한) 어두운 면'만 플러드로 통과.
    - 실루엣 가장자리 1px 안쪽까지 색을 안쪽에서 끌어와(bleed) 흰/회색 테두리(halo)를 없앤다.
    """
    rgb = im.convert("RGB")
    arr = np.asarray(rgb).astype(np.float32)
    H, W = arr.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xn = (xx - W / 2) / (W / 2)
    yn = (yy - H / 2) / (H / 2)
    ring = np.zeros((H, W), bool)
    ring[:10] = True
    ring[-10:] = True
    ring[:, :10] = True
    ring[:, -10:] = True
    med = np.median(arr[ring], axis=0)
    sel = ring & (np.sqrt(((arr - med) ** 2).sum(2)) < 30)
    terms = [np.ones_like(xn), xn, yn, xn ** 2, xn * yn, yn ** 2, xn ** 3, xn ** 2 * yn, xn * yn ** 2, yn ** 3]
    A = np.stack([t[sel] for t in terms], axis=1)
    bgm = np.zeros_like(arr)
    for c in range(3):
        coef = np.linalg.lstsq(A, arr[sel][:, c], rcond=None)[0]
        bgm[:, :, c] = sum(coef[i] * terms[i] for i in range(len(terms)))
    dist = np.sqrt(((arr - bgm) ** 2).sum(2))
    sm = ndimage.gaussian_filter(arr, (1.1, 1.1, 0))
    gm = np.sqrt((np.gradient(sm, axis=1) ** 2).sum(2) + (np.gradient(sm, axis=0) ** 2).sum(2))
    lum = arr @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    hp = lum - ndimage.gaussian_filter(lum, 3.0)
    lstd = np.sqrt(np.maximum(0.0, ndimage.uniform_filter(hp * hp, 5) - ndimage.uniform_filter(hp, 5) ** 2))
    proj = (arr * bgm).sum(2) / np.maximum(1.0, (bgm ** 2).sum(2))
    resid = np.sqrt(np.maximum(0.0, (arr ** 2).sum(2) - proj ** 2 * (bgm ** 2).sum(2)))
    mx = arr.max(2)
    mn = arr.min(2)
    sat = (mx - mn) / np.maximum(1, mx)

    shadowlike = (proj > 0.45) & (proj < 1.07) & (resid < 18) & (sat < 0.19) & (dist < 145)
    smooth_shadow = shadowlike & (lstd < 4.0) & (gm < 8.0)
    barrier = gm > 2.2
    passable = (dist < 9.0) | ((dist < 20.0) & ~barrier) | smooth_shadow
    labels, _n = ndimage.label(passable)
    border = (
        set(np.unique(labels[0, :])) | set(np.unique(labels[-1, :]))
        | set(np.unique(labels[:, 0])) | set(np.unique(labels[:, -1]))
    )
    border.discard(0)
    bg_mask = np.isin(labels, list(border))
    fg = ~bg_mask

    # 2차 정리: 실루엣 경계에 붙어 남은 그림자 혀(매끄러운 무채색 어두운 면)를 바깥에서 안쪽으로 벗겨낸다.
    #  바깥 배경/그림자와 닿은 경계 픽셀 중 '무채색에 가깝고(resid·sat 낮음) 배경보다 어둡거나 비슷한' 것만
    #  최대 16px 깊이까지 반복 제거 — 베이지빛 돌 기단·흰 벽(resid 18~25, sat 0.17+)은 보호된다.
    for _ in range(16):
        boundary = fg & ndimage.binary_dilation(~fg, iterations=1)
        grayish = (proj > 0.35) & (proj < 1.06) & (resid < 14) & (sat < 0.13) & (lstd < 8) & (gm < 16)
        rem = boundary & grayish
        if not rem.any():
            break
        fg = fg & ~rem

    fg = ndimage.binary_closing(fg, structure=np.ones((3, 3), bool), iterations=1)
    fg = ndimage.binary_opening(fg, iterations=1)
    lab2, n2 = ndimage.label(fg)
    if n2 > 1:
        sizes = ndimage.sum(fg, lab2, range(1, n2 + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= max(200, sizes.max() * 0.01)}
        fg = np.isin(lab2, list(keep))
    fg = ndimage.binary_fill_holes(fg)

    alpha = (fg * 255).astype(np.uint8)
    ai = Image.fromarray(alpha, "L")
    er = ai.filter(ImageFilter.MinFilter(3))  # 1px 축소 — 배경이 섞인 테두리 픽셀 제거
    ai = Image.blend(er, ai, 0.45)
    ai = ai.filter(ImageFilter.GaussianBlur(0.75))
    ai = ai.point(lambda v: 0 if v < 14 else (255 if v > 240 else int(v)))
    a = np.asarray(ai).astype(np.float32) / 255.0

    # 색 번짐(bleed): 알파가 완전하지 않은 테두리 픽셀은 '안쪽 불투명 픽셀'의 색을 끌어온다 → halo 0
    solid = a >= 0.98
    inner = ndimage.binary_erosion(solid, iterations=2)
    if inner.any():
        # 테두리 색 번짐: 안쪽 불투명 픽셀들의 국소 평균색을 경계 띠에 채운다(흰·회색 halo 0, 다크 틱 방지)
        wmask = inner.astype(np.float32)
        sig = 2.2
        num = np.stack([ndimage.gaussian_filter(arr[..., c] * wmask, sig) for c in range(3)], axis=-1)
        den = np.maximum(1e-4, ndimage.gaussian_filter(wmask, sig))[..., None]
        bleed = num / den
        band = (~inner) & (a > 0.02)
        out_rgb = arr.copy()
        out_rgb[band] = bleed[band]
    else:
        out_rgb = arr.copy()
    out = Image.fromarray(np.clip(out_rgb, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    out.putalpha(ai)
    return out


def build_buildings():
    for key, out_name in BUILDINGS:
        src_path = os.path.join(RAW, key + ".png")
        if not os.path.exists(src_path):
            print("skip missing", key)
            continue
        im = cut_gray_studio(Image.open(src_path).convert("RGBA"))
        im = bbox_crop(im, pad_ratio=0.02)
        im = fit_resize(im, 560)
        dst = os.path.join(OUT, "img", out_name)
        im.save(dst, "PNG", optimize=True)
        print("saved", os.path.relpath(dst, ROOT), im.size, f"{os.path.getsize(dst)//1024}KB")


def _floor_region_metrics(im, shell_arr):
    """room-shell.jpg 와 비교해 바닥 마름모 영역의 정렬을 수치로 검증한다.

    - 바닥 마름모(양 끝 모서리에서 조금 들어온 내부)에서 room-shell.jpg 와의 픽셀 차이 중앙값·평균
    - 정수 평행이동(±8px) 중 차이를 가장 줄이는 이동량 — (0,0)이면 가이드와 픽셀 단위로 맞은 것
    """
    g = ROOM_GRID
    arr = np.asarray(im.convert("RGB").resize((ROOM_W, ROOM_H))).astype(np.float32)
    H, W = ROOM_H, ROOM_W
    mask_img = Image.new("L", (W, H), 0)
    pts = [iso_point(0.15, 0.4, g), iso_point(g["COLS"] - 0.15, 0.4, g), iso_point(g["COLS"] - 0.15, g["ROWS"] - 0.2, g), iso_point(0.15, g["ROWS"] - 0.2, g)]
    ImageDraw.Draw(mask_img).polygon([(float(p[0]), float(p[1])) for p in pts], fill=255)
    m = np.asarray(mask_img) > 0
    diff = np.abs(arr - shell_arr).mean(2)
    best = None
    for dy in range(-8, 9):
        for dx in range(-8, 9):
            shifted = np.roll(np.roll(arr, dy, 0), dx, 1)
            v = float(np.abs(shifted - shell_arr).mean(2)[m].mean())
            if best is None or v < best[0]:
                best = (v, dx, dy)
    return {
        "floorMedianAbsDiff": round(float(np.median(diff[m])), 2),
        "floorMeanAbsDiff": round(float(diff[m].mean()), 2),
        "floorP90AbsDiff": round(float(np.percentile(diff[m], 90)), 2),
        "bestShiftPx": {"dx": int(best[1]), "dy": int(best[2])},
        "bestShiftMeanDiff": round(float(best[0]), 2),
    }


def build_rooms():
    for key, out_name in ROOMS:
        src_path = os.path.join(RAW, key + ".png")
        if not os.path.exists(src_path):
            print("skip missing", key)
            continue
        im = Image.open(src_path).convert("RGB")
        if im.size != (ROOM_W, ROOM_H):
            im = im.resize((ROOM_W, ROOM_H), Image.LANCZOS)
        dst = os.path.join(OUT, "room", out_name)
        im.save(dst, "JPEG", quality=88, optimize=True, progressive=True)
        print("saved", os.path.relpath(dst, ROOT), im.size, f"{os.path.getsize(dst)//1024}KB")


def align_rooms():
    """room-shell.jpg(기준)와 새 실내 3종에 아이소메트릭 격자·벽 윤곽·바닥 마름모를 겹친 검수 이미지 + 정렬 수치."""
    os.makedirs(SHOTS, exist_ok=True)

    g = ROOM_GRID
    corner = {
        "top": iso_point(0, 0, g),
        "right": iso_point(g["COLS"], 0, g),
        "bottom": iso_point(g["COLS"], g["ROWS"], g),
        "left": iso_point(0, g["ROWS"], g),
    }
    shell_arr = np.asarray(Image.open(os.path.join(OUT, "room", "room-shell.jpg")).convert("RGB").resize((ROOM_W, ROOM_H))).astype(np.float32)
    items = [("shell", os.path.join(OUT, "room", "room-shell.jpg"))] + [
        (k.replace("room-", ""), os.path.join(OUT, "room", out)) for k, out in ROOMS
    ]
    report = {"guide": {"corners": {k: [round(v[0], 1), round(v[1], 1)] for k, v in corner.items()}}, "rooms": {}}
    for name, path in items:
        im = Image.open(path).convert("RGB").resize((ROOM_W, ROOM_H))
        d = ImageDraw.Draw(im)
        # 격자
        for c in range(g["COLS"] + 1):
            d.line([iso_point(c, 0, g), iso_point(c, g["ROWS"], g)], fill=(214, 58, 58), width=1)
        for r in range(g["ROWS"] + 1):
            d.line([iso_point(0, r, g), iso_point(g["COLS"], r, g)], fill=(52, 98, 214), width=1)
        # 바닥 마름모(굵게) + 벽 윤곽
        pts = [corner["top"], corner["right"], corner["bottom"], corner["left"]]
        for i in range(4):
            d.line([pts[i], pts[(i + 1) % 4]], fill=(255, 220, 0), width=2)
        up = g["WALL_H"]
        d.line([(corner["left"][0], corner["left"][1] - up), (corner["top"][0], corner["top"][1] - up)], fill=(0, 190, 90), width=2)
        d.line([(corner["top"][0], corner["top"][1] - up), (corner["right"][0], corner["right"][1] - up)], fill=(0, 190, 90), width=2)
        d.line([(corner["left"][0], corner["left"][1] - up), (corner["left"][0], corner["left"][1])], fill=(0, 190, 90), width=2)
        d.line([(corner["right"][0], corner["right"][1] - up), (corner["right"][0], corner["right"][1])], fill=(0, 190, 90), width=2)
        out = os.path.join(SHOTS, f"07-{name}-interior-alignment.png")
        im.save(out)
        if name != "shell":
            met = _floor_region_metrics(Image.open(path), shell_arr)
            report["rooms"][name] = met
            print(name, met)
        print("saved", os.path.relpath(out, ROOT))
    with open(os.path.join(SHOTS, "room-alignment-report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(json.dumps(report["rooms"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    groups = sys.argv[1:] or ["buildings", "rooms", "align"]
    if "buildings" in groups or "all" in groups:
        build_buildings()
    if "rooms" in groups or "all" in groups:
        build_rooms()
    if "align" in groups or "all" in groups:
        align_rooms()
    print("done")
