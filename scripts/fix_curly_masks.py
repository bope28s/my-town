#!/usr/bin/env python3
"""곱슬머리(curly) 마스크 보정 — 금발 등 밝은 머리색으로 칠할 때 색이 얼굴·턱·목까지 타고 내려오던 문제.

원인(2026-12-30 라운드12):
  curly 마스크는 색 분할 단계에서 ① 브라운 눈썹을 머리(R)로, ② 턱선 바로 옆 얼굴 테두리 그늘 픽셀을 머리(R)로
  잡았다. 고동색 기본 머리에서는 티가 안 났지만, 금발처럼 밝은 머리색을 칠하면 이 테두리가 밝은 노랑으로
  물들어 '금발이 얼굴을 타고 목으로 내려오는' 것처럼 보였다(다른 헤어 7종은 해당 없음).
수정:
  1) 얼굴 피부(G)로 둘러싸인 눈·눈썹 구멍 → 머리 가중치 제거(중립: 원래 브라운 눈썹 유지)
  2) 눈 위 눈썹 창 안의 밝은 갈색 눈썹 픽셀(반대쪽 눈썹 포함) → 머리 가중치 제거
  3) 얼굴 경계 1.5px 테두리의 따뜻한 픽셀 → 머리(R) 대신 피부(G) 가중치로 옮겨 피부색을 따라가게 함

사용: python3 scripts/fix_curly_masks.py [--check]
"""
import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets", "char-v032")
OUTFITS = ["dress", "overalls", "tee", "hoodie", "baker_apron", "baker_chef", "vet_coat", "shirt", "vest", "sweater"]


def fix_one(outfit: str, check: bool) -> str:
    name = f"char-curly-{outfit}"
    img_p = os.path.join(OUT, name + ".png")
    msk_p = os.path.join(OUT, name + ".mask.png")
    a = np.array(Image.open(img_p).convert("RGBA")).astype(np.float32)
    m = np.array(Image.open(msk_p).convert("RGB")).astype(np.float32)
    h, w, _ = a.shape
    r, g, b, alpha = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    fg = alpha > 32
    R, G = m[..., 0].copy(), m[..., 1].copy()
    yy, xx = np.mgrid[0:h, 0:w]
    head = yy < int(0.56 * h)
    skin = G > 0.45
    filled = ndimage.binary_fill_holes(skin) & fg & head
    holes = filled & ~skin
    # 1) enclosed holes inside face: eyebrows (have hair weight) → neutral; eyes already neutral
    lbl, n = ndimage.label(holes, structure=np.ones((3, 3)))
    brows_neutral = 0
    for i in range(1, n + 1):
        comp = lbl == i
        size = int(comp.sum())
        if size < 4 or size > 700:
            continue
        if float(R[comp].mean()) > 40:
            R[comp] = 0
            G[comp] = 0
            brows_neutral += size
    # 2) eyebrow band above each eye (find the two largest neutral dark enclosed blobs = eyes)
    eye_blobs = []
    for i in range(1, n + 1):
        comp = lbl == i
        size = int(comp.sum())
        if 300 <= size <= 1400 and float(R[comp].mean()) < 20:
            ys, xs = np.where(comp)
            if ys.mean() > (y_guess := 0):  # noqa: F841
                eye_blobs.append((xs.min(), xs.max(), ys.min(), ys.max()))
    brows_zone = 0
    for x0, x1, y0, y1 in eye_blobs:
        ew, eh = (x1 - x0 + 1), (y1 - y0 + 1)
        cx = (x0 + x1) / 2.0
        top = y0
        d = ((xx - (cx + 0.02 * ew)) / (0.80 * ew)) ** 2 + ((yy - (top - 0.47 * eh)) / (0.38 * eh)) ** 2
        zone = (d <= 1.0) & fg
        warm_brow = zone & (R > 32) & (r >= 118) & (r <= 216) & (g >= 82) & ((r - g) >= 26) & ((g - b) >= 12)
        # exclude very dark real hair right above the brow (keep it dyeable)
        warm_brow &= (r >= 135)
        if warm_brow.any():
            R[warm_brow] = 0
            G[warm_brow] = 0
            brows_zone += int(warm_brow.sum())
    # 3) face rim halo: warm skin-ish pixels within 1.5px outside the filled face
    dist = ndimage.distance_transform_edt(~filled)
    rim = (R > 0) & (dist <= 1.0) & fg & head
    warm = (r - g >= 18) & (r - g <= 75) & (r >= 120) & (g >= 78) & (g - b >= 12)
    rim_skin = rim & warm
    # 테두리 픽셀은 머리색·피부색 어느 쪽으로도 물들이지 않고 원래 그늘색을 유지한다(밝은 머리색 테두리 번짐 방지)
    R[rim_skin] = 0
    G[rim_skin] = 0
    # 4) 턱 아래 목 — 그늘진 목 피부가 머리(R)로 잡혀 금발을 칠하면 목이 노랗게 물든다.
    #    목 폭(중심 ±30px) 안쪽의 따뜻한 피부 픽셀은 피부(G)로 옮긴다.
    neck_allowed = (
        fg
        & (yy > 0.40 * h)
        & (yy < 0.56 * h)
        & (np.abs(xx - w / 2.0) < 48)
        & (r >= 95)
        & ((r - g) >= 16)
    )
    neck_seed = (G > 0.45) & (np.abs(xx - w / 2.0) < 22) & (yy > 0.42 * h) & (yy < 0.50 * h)
    neck_region = ndimage.binary_propagation(neck_seed, mask=neck_allowed)
    neck_core = neck_region & (R > 0)
    moved_n = np.rint(R[neck_core]).astype(np.float32)
    R[neck_core] = 0
    G[neck_core] = np.maximum(G[neck_core], moved_n)
    # 4b) 턱 아래 칼라 띠 — 크림 칼라 그늘이 머리(R)로 잡혀 금발을 칠하면 칼라가 노랗게 물든다
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    val = mx / 255.0
    sat = (mx - mn) / np.maximum(mx, 1.0)
    band = (yy > 0.40 * h) & (yy < 0.57 * h) & (np.abs(xx - w / 2.0) < 62) & (R > 16) & fg
    skinish = band & (sat <= 0.46) & (val >= 0.56) & ((r - g) >= 32) & ((g - b) >= 10)
    fabricish = band & (sat <= 0.42) & (val >= 0.55) & ~skinish
    moved_s = np.rint(R[skinish]).astype(np.float32)
    R[skinish] = 0
    G[skinish] = np.maximum(G[skinish], moved_s)
    R[fabricish] = 0
    G[fabricish] = 0
    changed = int(brows_neutral + brows_zone + rim_skin.sum() + neck_core.sum() + skinish.sum() + fabricish.sum())
    if not check and changed:
        m[..., 0] = R
        m[..., 1] = G
        Image.fromarray(np.clip(m, 0, 255).astype(np.uint8), "RGB").save(msk_p, "PNG", optimize=True)
    return f"{outfit:12s} holes={brows_neutral:4d} browZone={brows_zone:4d} rim={int(rim_skin.sum()):4d} neckCore={int(neck_core.sum()):4d} neckSkin={int(skinish.sum()):4d} collar={int(fabricish.sum()):4d}"


def main():
    check = "--check" in sys.argv
    for o in OUTFITS:
        print(fix_one(o, check))
    print("done" if not check else "check only")


if __name__ == "__main__":
    main()
