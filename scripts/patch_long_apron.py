#!/usr/bin/env python3
"""char-long-baker_apron.png / .mask.png 복구 패치 (Pillow / NumPy / SciPy ndimage)

문제
  - `remove_bg_character`(에지 장벽 없음) 플러드가 크림색 왼소매 하이라이트를 배경으로 먹어
    왼소매에 투명 구멍/패임이 생겼고(오른소매에도 얇은 세로 틈), long 헤어 갭 정리
    (`finish_character_matte` 의 cheek ribbon 정리)가 소매의 밝은 세로 틈을 함께 지웠다.
  - 마스크(R=머리, G=피부, B=옷): 앞치마·소매 사이 그림자 주름이 머리(R)로 남고,
    소매를 먹은 자리의 잘못된 가장자리 가중치가 섞여 있었다.

해결
  1. 같은 raw(`asset-src/raw/char-long-baker_apron.png`)를 에지 장벽 (1.0, 3.0) 누끼로 다시 처리해
     build_char_v2 파이프라인(segment → refine_masks → finish_frame_masks)으로 깨끗한 소매·마스크를 만든다.
  2. 기존 산출물(모든 다른 부위가 깨끗함)에서 왼소매 복구 사각형(x 104..154, y 352..452)만 새 결과로 교체한다.
  3. 두 소매의 세로 틈(내부 구멍)은 새 결과에서도 남아 있으므로 raw 원본 픽셀로 메운다(눈 흰자 크레센트
     내부 구멍은 원본 아트의 일부이므로 건드리지 않는다).
  4. 새 마스크에서 앞치마 옆 그림자 주름에 남은 머리(R) 가중치를 옷(B)으로 옮긴다.

사용: python3 scripts/patch_long_apron.py
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import process_assets as pa  # noqa: E402
import build_char_v2 as B  # noqa: E402

OUT = os.path.join(ROOT, "public", "assets", "char-v032")
RAW = os.path.join(ROOT, "asset-src", "raw")
NAME = "char-long-baker_apron"
HAIR, OUTFIT = "long", "baker_apron"


def build_barrier_frame():
    raw_im = Image.open(os.path.join(RAW, NAME + ".png")).convert("RGBA")
    im = pa.remove_bg_character(raw_im, edge_barrier=(1.0, 3.0))
    im = pa.bbox_crop(im)
    im = pa.fit_resize(im, 400)
    W, _H = im.size
    wh0, ws0, wo0, seg = B.segment(im, OUTFIT)
    face = B.detect_face(im, seg)
    hair_r, skin_r, outfit_r, _eye = B.refine_masks(im, seg, face)
    wh, ws, wo = B.soft_masks(hair_r, skin_r, outfit_r)
    geo = {"eyes": [], "mouth": None}
    if len(face["eyes"]) == 2:
        for (cx, cy, x0, x1, y0, y1, _sz) in face["eyes"]:
            fx, fy = B.to_frame(cx, cy, W)
            geo["eyes"].append([round(fx, 1), round(fy, 1), round((x1 - x0 + 1) * B.SCALE, 1), round((y1 - y0 + 1) * B.SCALE, 1)])
    if face.get("mouth"):
        _, cx, cy, x0, x1, y0, y1 = face["mouth"]
        fx, fy = B.to_frame(cx, cy, W)
        geo["mouth"] = [round(fx, 1), round(fy, 1), round((x1 - x0 + 1) * B.SCALE, 1), round((y1 - y0 + 1) * B.SCALE, 1)]
    canvas, x0, y0, nw, nh = B.place_base_canvas(im)

    def weight(wmask):
        wim = Image.fromarray((np.clip(wmask, 0, 1) * 255).astype(np.uint8), "L").resize((nw, nh), Image.BILINEAR)
        full = Image.new("L", (B.FW, B.FH), 0)
        full.paste(wim, (x0, y0))
        return np.asarray(full).astype(np.float32) / 255.0

    whc, wsc, woc = weight(wh), weight(ws), weight(wo)
    mask_rgb = np.dstack([whc, wsc, woc, np.ones_like(whc)])
    mask = Image.fromarray((np.clip(mask_rgb, 0, 1) * 255).astype(np.uint8), "RGBA").convert("RGB")
    canvas, mask = B.finish_frame_masks(canvas, mask, HAIR, OUTFIT, geo["eyes"], geo.get("mouth"))
    return canvas, mask


def main():
    out_png = os.path.join(OUT, NAME + ".png")
    out_mask = os.path.join(OUT, NAME + ".mask.png")
    new_canvas, new_mask = build_barrier_frame()
    new = np.asarray(new_canvas.convert("RGBA")).astype(np.float32)
    old = np.asarray(Image.open(out_png).convert("RGBA")).astype(np.float32)
    H, W = old.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]

    # 2) 왼소매 복구 사각형만 새 누끼로 교체 (손가락-앞치마 사이 배경 틈은 건드리지 않는다)
    zone = (xx >= 104) & (xx <= 154) & (yy >= 352) & (yy <= 452)
    out = old.copy()
    out[zone] = new[zone]

    # 3) 소매 세로 틈(내부 구멍)만 raw 픽셀로 메운다
    fg = out[:, :, 3] > 128
    inv = ~fg
    lab, cnt = ndimage.label(inv)
    border = set(np.unique(lab[0])) | set(np.unique(lab[-1])) | set(np.unique(lab[:, 0])) | set(np.unique(lab[:, -1]))
    holes = np.zeros_like(fg)
    for i in range(1, cnt + 1):
        if i in border:
            continue
        m = lab == i
        if m.sum() < 4:
            continue
        ys, xs = np.where(m)
        # 눈 흰자 크레센트(287..293, 228..235)는 원본 아트의 일부 — 소매 틈(좌 x<160, 우 x>330)만
        if ys.min() > 200 and ys.max() < 300 and (xs.max() < 160 or xs.min() > 330):
            holes |= m
    hz = ndimage.binary_dilation(holes, structure=np.ones((3, 3)), iterations=4)
    d2 = np.add.outer(np.arange(-2, 3) ** 2, np.arange(-2, 3) ** 2) <= 4.5
    closed = ndimage.binary_closing(fg | holes, structure=d2)
    fill = closed & hz & ~fg
    raw = Image.open(os.path.join(RAW, NAME + ".png")).convert("RGB")
    crop = raw.crop((188, 117, 677, 1086)).resize((303, 600), Image.LANCZOS)
    frame_raw = Image.new("RGB", (W, H), (250, 245, 234))
    frame_raw.paste(crop, (88, 64))
    fr = np.asarray(frame_raw).astype(np.float32)
    out[fill, :3] = fr[fill]
    soft = np.clip(ndimage.gaussian_filter(closed.astype(np.float32), 0.6) * 255.0, 0, 255)
    out[fill, 3] = soft[fill]
    out = np.clip(out, 0, 255).astype(np.uint8)
    # 미세 부유 조각 제거
    lab2, n2 = ndimage.label(out[:, :, 3] > 16)
    sizes = ndimage.sum(out[:, :, 3] > 16, lab2, range(1, n2 + 1))
    for i, sz in enumerate(sizes, start=1):
        if sz < 8:
            out[lab2 == i] = 0
    Image.fromarray(out, "RGBA").save(out_png, "PNG", optimize=True)

    # 4) 마스크: 앞치마 옆 그림자 주름 R → B
    m = np.array(new_mask.convert("RGB"))
    im_rgb = out[:, :, :3].astype(np.int16)
    r, g, b = [im_rgb[:, :, i] for i in range(3)]
    fg2 = out[:, :, 3] > 100
    fabric = m[:, :, 2] > 100
    near_b = ndimage.binary_dilation(fabric, structure=np.ones((3, 3)), iterations=2)
    r_in = (m[:, :, 0] > 20) & near_b & (yy > 340) & (yy < 520) & (xx > 150) & (xx < 330) & fg2
    crease = (r - g < 42) & (np.maximum(np.maximum(r, g), b) < 170) & (r >= g - 5)
    sel = r_in & crease
    move = np.rint(m[:, :, 0].astype(np.float32) * sel).astype(np.uint8)
    m[:, :, 0] = m[:, :, 0] - move
    m[:, :, 2] = np.maximum(m[:, :, 2], move)
    Image.fromarray(m, "RGB").save(out_mask, "PNG", optimize=True)
    print("patched", NAME, "fill_px", int(fill.sum()), "mask_moved", int(sel.sum()))


if __name__ == "__main__":
    main()
