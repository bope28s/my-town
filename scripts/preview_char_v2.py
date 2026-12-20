#!/usr/bin/env python3
"""빌드된 통짜 v2 인형 에셋(베이스+마스크+표정 패치+소품)을 런타임과 같은 규칙으로 합성해 미리보기."""
import json
import os
import re
import sys

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CH = os.path.join(ROOT, "public", "assets", "char")
OUT = os.path.join(ROOT, "tmp-inspect")
FW, FH = 480, 680

REFS = {"skin": [24.0, 0.545, 0.702], "hair": [20.8, 0.402, 0.337], "fabric": [75.8, 0.141, 0.586]}


def hex_to_hsl(hexstr):
    hx = hexstr.lstrip("#")
    r, g, b = [int(hx[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    mx, mn = max(r, g, b), min(r, g, b)
    l = (mx + mn) / 2
    d = mx - mn
    if d == 0:
        return (0.0, 0.0, l)
    s = d / (2 - mx - mn) if l > 0.5 else d / (mx + mn)
    if mx == r:
        h = ((g - b) / d + (6 if g < b else 0)) * 60
    elif mx == g:
        h = ((b - r) / d + 2) * 60
    else:
        h = ((r - g) / d + 4) * 60
    return (h, s, l)


def rgb_to_hsl_arr(rgb):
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


def hsl_to_rgb_arr(hsl):
    h, s, l = hsl[:, 0], hsl[:, 1], hsl[:, 2]
    out = np.zeros((hsl.shape[0], 3), dtype=np.float32)
    gray = s <= 0
    out[gray] = l[gray, None]
    nz = ~gray
    if nz.any():
        hh, ss, ll = h[nz], s[nz], l[nz]
        q = np.where(ll < 0.5, ll * (1 + ss), ll + ss - ll * ss)
        p = 2 * ll - q
        hk = ((hh % 360) + 360) % 360 / 360

        def hue(t):
            t = np.mod(t, 1.0)
            res = np.where(t < 1 / 6, p + (q - p) * 6 * t, q)
            res = np.where((t >= 2 / 3), p, res)
            res = np.where((t >= 1 / 2) & (t < 2 / 3), p + (q - p) * (2 / 3 - t) * 6, res)
            return res

        out[nz, 0] = hue(hk + 1 / 3)
        out[nz, 1] = hue(hk)
        out[nz, 2] = hue(hk - 1 / 3)
    return out


def recolor(rgba_img, mask_img, targets):
    """targets: {'hair','skin','fabric'} → hex 또는 None. 런타임(TS)과 같은 알고리즘."""
    arr = np.asarray(rgba_img.convert("RGBA")).astype(np.float32)
    mk = np.asarray(mask_img.convert("RGB")).astype(np.float32) / 255.0
    a = arr[..., 3]
    fg = a > 8
    rgb = arr[..., :3] / 255.0
    out = arr[..., :3].copy()
    hsl = rgb_to_hsl_arr(rgb[fg])
    base = np.zeros((len(hsl), 3), dtype=np.float32)  # 누적 결과
    wsum = np.zeros(len(hsl), dtype=np.float32)
    result = hsl_to_rgb_arr(hsl)
    acc = result.copy()
    for ch, key in [(0, "hair"), (1, "skin"), (2, "fabric")]:
        w = np.clip(mk[..., ch][fg], 0, 1)
        tgt_hex = targets.get(key)
        if tgt_hex is None or not (w > 0).any():
            continue
        th, ts, tl = hex_to_hsl(tgt_hex)
        rh, rs, rl = REFS[key]
        h2 = th + (hsl[:, 0] - rh) * 0.35
        h2 = np.mod(h2, 360.0)
        s2 = np.clip(ts * (0.70 + 0.30 * (hsl[:, 1] / max(1e-3, rs))), 0, 1)
        k = float(np.clip(tl / max(1e-3, rl), 0.35, 1.0))
        l2 = np.clip(tl + (hsl[:, 2] - rl) * k, 0, 1)
        l2 = np.where(l2 > 0.86, 0.86 + (l2 - 0.86) * 0.45, l2)
        rec = hsl_to_rgb_arr(np.stack([h2, s2, l2], axis=1))
        acc = acc * (1 - w[:, None]) + rec * w[:, None]
    out[fg] = acc * 255.0
    arr[..., :3] = out
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")


def recolor_simple(img, tgt_hex):
    """단색 계열(베레모) 재칠: 픽셀 HSL 을 목표 색 기준으로."""
    arr = np.asarray(img.convert("RGBA")).astype(np.float32)
    a = arr[..., 3]
    fg = a > 8
    rgb = arr[..., :3][fg] / 255.0
    hsl = rgb_to_hsl_arr(rgb)
    # 기준: 베레모 원본(더스티로즈) 평균
    mean = hsl.mean(axis=0)
    th, ts, tl = hex_to_hsl(tgt_hex)
    h2 = np.full(len(hsl), th)
    s2 = np.clip(ts * (0.72 + 0.28 * (hsl[:, 1] / max(1e-3, mean[1]))), 0, 1)
    k = float(np.clip(tl / max(1e-3, mean[2]), 0.5, 1.0))
    l2 = np.clip(tl + (hsl[:, 2] - mean[2]) * k, 0, 1)
    l2 = np.where(l2 > 0.86, 0.86 + (l2 - 0.86) * 0.45, l2)
    new = hsl_to_rgb_arr(np.stack([h2, s2, l2], axis=1)) * 255.0
    out = arr.copy()
    sub = out[..., :3]
    sub[fg] = new
    out[..., :3] = sub
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")



ACC_DRAW = {
    # (width as span factor, dx, dy, bottom_y from headTop)
    "glasses": dict(w=1.14, dx=0.02, dy=0.03, anchor="eyes"),
    "hairpin": dict(w=0.42, dx=0.59, dy=-0.417, anchor="eyes"),
    "baker_hat": dict(w=1.12, dx=0.0, bottom=0.447, anchor="top"),
    "beret": dict(w=1.45, dx=0.03, bottom=0.517, anchor="top"),
    "bag": dict(w=0.86, dx=0.55, dy=1.625, anchor="eyes_pouch", pouch=(0.6598, 0.7412)),
}


def draw_acc(canvas, acc, m, outfit_color):
    spr = Image.open(os.path.join(CH, f"acc-{acc}.png")).convert("RGBA")
    if acc == "beret":
        spr = recolor_simple(spr, outfit_color)
    span = m["span"]
    mx, my = m["eyeMid"]
    cfg = ACC_DRAW[acc]
    dw = int(round(span * cfg["w"] * 2))
    dh = int(round(spr.height * dw / spr.width))
    spr2 = spr.resize((dw, dh), Image.LANCZOS)
    if cfg["anchor"] == "eyes":
        cx = (mx + cfg["dx"] * span) * 2
        cy = (my + cfg["dy"] * span) * 2
        x = int(round(cx - dw / 2))
        y = int(round(cy - dh / 2))
    elif cfg["anchor"] == "eyes_pouch":
        px, py = cfg["pouch"]
        cx = (mx + cfg["dx"] * span) * 2
        cy = (my + cfg["dy"] * span) * 2
        x = int(round(cx - px * dw))
        y = int(round(cy - py * dh))
    else:  # top: 머리 꼭대기 기준 bottom
        cy = m["headTop"] + cfg["bottom"] * span
        cx = mx + cfg["dx"] * span
        x = int(round(cx * 2 - dw / 2))
        y = int(round(cy * 2 - dh))
    canvas.alpha_composite(spr2, (x, y)) if x >= 0 and y >= 0 else canvas.alpha_composite(spr2.crop((max(0,-x), max(0,-y), dw, dh)), (max(0,x), max(0,y)))


def compose(app, meta, base_dir=CH, acc_dir=CH):
    hair, outfit = app["hair"], app["outfit"]
    name = f"char-{hair}-{outfit}"
    base = Image.open(os.path.join(base_dir, name + ".png")).convert("RGBA")
    mask = Image.open(os.path.join(base_dir, name + ".mask.png")).convert("RGB")
    targets = {}
    if app["skin"] != "#FBE3CE":
        targets["skin"] = app["skin"]
    if app["hairColor"] != "#8A5E45":
        targets["hair"] = app["hairColor"]
    if app["outfitColor"] != "#A8BCA1":
        targets["fabric"] = app["outfitColor"]
    if targets:
        canvas = recolor(base, mask, targets)
    else:
        canvas = base.copy()
    expr = app.get("expr", "smile")
    m = meta.get(f"{hair}|{outfit}")
    if expr != "smile" and m:
        if expr == "eyeSmile" and os.path.exists(os.path.join(base_dir, name + ".pe.png")):
            patch = Image.open(os.path.join(base_dir, name + ".pe.png")).convert("RGBA")
            if targets:
                patch = recolor(patch, mask, targets)
            canvas.alpha_composite(patch)
            # 웃는 호 눈: 두 눈 바깥끝 사이에 맞춰 배치
            ex = m["eyes"]
            x0 = ex[0][0] - ex[0][2] / 2
            x1 = ex[1][0] + ex[1][2] / 2
            span = (x1 - x0) * 2  # px
            cy = (ex[0][1] + ex[1][1]) / 2 * 2
            cx = (ex[0][0] + ex[1][0]) / 2 * 2
            spr = Image.open(os.path.join(base_dir, "expr-eyes-happy.png")).convert("RGBA")
            sw = int(round(span * 1.02))
            sh = int(round(spr.height * sw / spr.width))
            spr2 = spr.resize((sw, sh), Image.LANCZOS)
            canvas.alpha_composite(spr2, (int(round(cx - sw / 2)), int(round(cy - sh / 2))))
        if expr == "bigSmile" and os.path.exists(os.path.join(base_dir, name + ".pm.png")):
            patch = Image.open(os.path.join(base_dir, name + ".pm.png")).convert("RGBA")
            if targets:
                patch = recolor(patch, mask, targets)
            canvas.alpha_composite(patch)
            mc = m["mouth"]
            if mc:
                spr = Image.open(os.path.join(base_dir, "expr-mouth-open.png")).convert("RGBA")
                sw = int(round(mc[2] * 2 * 1.18))
                sh = int(round(spr.height * sw / spr.width))
                spr2 = spr.resize((sw, sh), Image.LANCZOS)
                canvas.alpha_composite(spr2, (int(round(mc[0] * 2 - sw / 2)), int(round(mc[1] * 2 - sh / 2 + 1))))
    acc = app.get("accessory", "none")
    if acc != "none" and m:
        draw_acc(canvas, acc, m, app["outfitColor"])
    return canvas


def main():
    with open(os.path.join(ROOT, "src", "render", "charMeta.ts"), encoding="utf-8") as f:
        txt = f.read()
    jtxt = txt[txt.index("= ") + 2 : txt.rindex(";")]
    meta = json.loads(jtxt)

    base = dict(hair="bob", outfit="dress", skin="#FBE3CE", hairColor="#8A5E45", outfitColor="#A8BCA1", accessory="none", expr="smile")
    # 1) 색 조합 극단 테스트 (턱선 번짐 확인)
    combos = [
        dict(hair="bob", outfit="dress", skin="#FBE3CE", hairColor="#3F3A38", outfitColor="#E8B6B5"),
        dict(hair="short", outfit="baker_apron", skin="#FBE3CE", hairColor="#3F3A38", outfitColor="#A8BCA1"),
        dict(hair="ponytail", outfit="tee", skin="#FBE3CE", hairColor="#3F3A38", outfitColor="#9DBBD1"),
        dict(hair="bun", outfit="hoodie", skin="#C3946E", hairColor="#D9B577", outfitColor="#E8B6B5"),
        dict(hair="long", outfit="baker_chef", skin="#FBE3CE", hairColor="#93AFC8", outfitColor="#C2B1DA"),
        dict(hair="bob", outfit="baker_chef", skin="#F1CCA9", hairColor="#D49AA8", outfitColor="#E3CB97"),
    ]
    size = (240, 340)
    sheet = Image.new("RGB", (size[0] * 6 * 2, size[1] * 2), (250, 245, 234))
    for i, c in enumerate(combos):
        a = {**base, **c}
        im = compose(a, meta).resize(size, Image.LANCZOS)
        bg = Image.new("RGB", size, (250, 245, 234)); bg.paste(im, (0, 0), im)
        sheet.paste(bg, (i * size[0], 0))
        # zoomed face (top 45%)
        f = compose(a, meta).crop((60, 60, 420, 420)).resize(size, Image.LANCZOS)
        fg = Image.new("RGB", size, (250, 245, 234)); fg.paste(f, (0, 0), f)
        sheet.paste(fg, (i * size[0], size[1]))
    sheet.save(os.path.join(OUT, "prev-colors.png"))

    # 2) 소품 5종 × 헤어 5종
    accs = ["baker_hat", "beret", "hairpin", "glasses", "bag"]
    hairs = ["bob", "short", "ponytail", "bun", "long"]
    sheet = Image.new("RGB", (size[0] * 5, size[1] * 5), (250, 245, 234))
    for r, ac in enumerate(accs):
        for c, h in enumerate(hairs):
            a = {**base, "hair": h, "outfit": "dress" if ac != "baker_hat" else "baker_apron", "accessory": ac}
            im = compose(a, meta).resize(size, Image.LANCZOS)
            bg = Image.new("RGB", size, (250, 245, 234)); bg.paste(im, (0, 0), im)
            sheet.paste(bg, (c * size[0], r * size[1]))
    sheet.save(os.path.join(OUT, "prev-accessories.png"))

    # 3) 표정 3종 × 헤어 5종
    exprs = ["smile", "eyeSmile", "bigSmile"]
    sheet = Image.new("RGB", (size[0] * 5, size[1] * 3), (250, 245, 234))
    for r, ex in enumerate(exprs):
        for c, h in enumerate(hairs):
            a = {**base, "hair": h, "expr": ex}
            im = compose(a, meta).crop((40, 40, 440, 460)).resize((size[0], int(size[0] * 420 / 400)), Image.LANCZOS)
            bg = Image.new("RGB", (size[0], size[1]), (250, 245, 234)); bg.paste(im, (0, 0), im)
            sheet.paste(bg, (c * size[0], r * size[1]))
    sheet.save(os.path.join(OUT, "prev-expressions.png"))
    print("saved previews")


if __name__ == "__main__":
    main()
