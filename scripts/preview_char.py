#!/usr/bin/env python3
"""빌드된 char-parts PNG 를 런타임과 같은 순서·색 재칠로 합성해 미리보기 시트를 만든다."""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CP = os.path.join(ROOT, "public", "assets", "char-parts")
OUT = os.path.join(ROOT, "tmp-char-preview.png")

REFS = {
    "skin": (29.0, 0.62, 0.80),
    "hair": (22.0, 0.42, 0.42),
    "fabric": (359.0, 0.45, 0.80),
    "shoe": (0.0, 0.35, 0.70),
    "beret": (355.0, 0.30, 0.78),
}
# builder 가 만든 실제 refs.ts 를 읽는다
import re

with open(os.path.join(ROOT, "src", "render", "charPartRefs.ts"), encoding="utf-8") as f:
    txt = f.read()
for k in REFS:
    m = re.search(rf"'{k}':\s*\[([^\]]+)\]", txt)
    if m:
        REFS[k] = tuple(float(x) for x in m.group(1).split(","))


def hex_to_hsl(hexstr):
    hx = hexstr.lstrip("#")
    r, g, b = [int(hx[i:i + 2], 16) / 255 for i in (0, 2, 4)]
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


def hsl_to_rgb(h, s, l):
    if s <= 0:
        return (l, l, l)
    q = l * (1 + s) if l < 0.5 else l + s - l * s
    p = 2 * l - q
    hk = ((h % 360) + 360) % 360 / 360

    def hue(t):
        if t < 0:
            t += 1
        if t > 1:
            t -= 1
        if t < 1 / 6:
            return p + (q - p) * 6 * t
        if t < 1 / 2:
            return q
        if t < 2 / 3:
            return p + (q - p) * (2 / 3 - t) * 6
        return p

    return (hue(hk + 1 / 3), hue(hk), hue(hk - 1 / 3))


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


_recolor_cache = {}


def recolor_part(name, key, tgt_hex, mode="all", shadow_keep=False):
    ck = (name, key, tgt_hex, mode)
    if ck in _recolor_cache:
        return _recolor_cache[ck]
    im = Image.open(os.path.join(CP, f"{name}.png")).convert("RGBA")
    arr = np.asarray(im).astype(np.float32)
    a = arr[:, :, 3]
    m = a > 6
    rgb = arr[:, :, :3][m] / 255.0
    hsl = rgb_to_hsl_arr(rgb)
    refh, refs, refl = REFS[key]
    tgth, tgts, tgtl = hex_to_hsl(tgt_hex)
    n = len(hsl)
    th, ts, tl = hsl[:, 0], hsl[:, 1], hsl[:, 2]
    if mode == "all":
        allow = np.ones(n, dtype=bool)
        h2 = tgth + (th - refh) * 0.5
    else:  # 붉은/분홍 계열 천만 색 재칠 (크림·회색·흰색 부분은 유지)
        allow = (ts >= 0.06) & ((th <= 20) | (th >= 300))
        h2 = np.full(n, tgth)
    # 밝기: 기준 밝기를 목표 밝기로 옮기고 명암비는 비율을 절제해 유지
    k = float(np.clip(tgtl / max(1e-3, refl), 0.5, 1.0))
    l2 = np.clip(tgtl + (tl - refl) * k, 0, 1)
    l2 = np.where(l2 > 0.86, 0.86 + (l2 - 0.86) * 0.45, l2)
    # 채도: 비율을 완만하게 반영
    s2 = np.clip(tgts * (0.72 + 0.28 * (ts / max(1e-3, refs))), 0, 1)
    new = hsl_to_rgb_arr(np.stack([h2, s2, l2], axis=1)) * 255.0
    out = arr.copy()
    sub = out[:, :, :3]
    sub[m] = np.where(allow[:, None], new, rgb * 255.0)
    out[:, :, :3] = sub
    res = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")
    _recolor_cache[ck] = res
    return res


def shade_hex(hexstr, amount):
    hx = hexstr.lstrip("#")
    r, g, b = [int(hx[i:i + 2], 16) for i in (0, 2, 4)]
    t = 0 if amount < 0 else 255
    f = lambda c: round(c + (t - c) * abs(amount))
    return "#{:02x}{:02x}{:02x}".format(f(r), f(g), f(b))


def compose(app, size=240):
    canvas = Image.new("RGBA", (480, 680), (0, 0, 0, 0))
    skin, hair, outfit = app["skin"], app["hairColor"], app["outfitColor"]
    hs, hsc = app["hairStyle"], app["outfitStyle"]
    acc = app.get("accessory", "none")

    def add(im):
        canvas.alpha_composite(im)

    add(recolor_part(f"hair-back-{hs}", "hair", hair))
    add(recolor_part("body", "skin", skin))
    add(recolor_part(f"outfit-{hsc}", "fabric", outfit, mode="fabric"))
    shoe_col = "#7B6252" if hsc in ("baker_apron", "baker_chef") else shade_hex(outfit, -0.28)
    add(recolor_part("shoes", "shoe", shoe_col, mode="fabric"))
    add(recolor_part(f"ear-{app['earStyle']}", "skin", skin))
    add(recolor_part(f"face-{app['faceShape']}", "skin", skin))
    add(Image.open(os.path.join(CP, f"eyes-{app['eyeStyle']}.png")).convert("RGBA"))
    add(recolor_part(f"nose-{app['noseStyle']}", "skin", skin))
    add(Image.open(os.path.join(CP, f"mouth-{app['mouthStyle']}.png")).convert("RGBA"))
    add(recolor_part(f"hair-front-{hs}", "hair", hair))
    if acc == "baker_hat":
        add(Image.open(os.path.join(CP, "acc-baker_hat.png")).convert("RGBA"))
    elif acc == "beret":
        add(recolor_part("acc-beret", "beret", outfit))
    elif acc == "hairpin":
        add(Image.open(os.path.join(CP, "acc-hairpin.png")).convert("RGBA"))
    elif acc == "glasses":
        add(Image.open(os.path.join(CP, "acc-glasses.png")).convert("RGBA"))
    elif acc == "bag":
        add(Image.open(os.path.join(CP, "acc-bag.png")).convert("RGBA"))
    return canvas.resize((size, round(size * 680 / 480)), Image.LANCZOS)


def main():
    APPS = [
        dict(skin="#FBE3CE", hairColor="#8A5E45", outfitColor="#E8B6B5", hairStyle="bob", outfitStyle="dress", faceShape="round", eyeStyle="round", noseStyle="dot", mouthStyle="smile", earStyle="round", accessory="none"),
        dict(skin="#E2B48C", hairColor="#5A463C", outfitColor="#A8BCA1", hairStyle="ponytail", outfitStyle="overalls", faceShape="soft", eyeStyle="happy", noseStyle="button", mouthStyle="cat", earStyle="round", accessory="hairpin"),
        dict(skin="#FBE3CE", hairColor="#3F3A38", outfitColor="#9DBBD1", hairStyle="short", outfitStyle="tee", faceShape="oval", eyeStyle="round", noseStyle="dot", mouthStyle="smile", earStyle="small", accessory="glasses"),
        dict(skin="#F1CCA9", hairColor="#D9B577", outfitColor="#E3CB97", hairStyle="bun", outfitStyle="hoodie", faceShape="round", eyeStyle="sparkle", noseStyle="tiny", mouthStyle="grin", earStyle="round", accessory="beret"),
        dict(skin="#C3946E", hairColor="#D49AA8", outfitColor="#C2B1DA", hairStyle="long", outfitStyle="baker_apron", faceShape="oval", eyeStyle="happy", noseStyle="dot", mouthStyle="open", earStyle="pointed", accessory="baker_hat"),
        dict(skin="#FBE3CE", hairColor="#93AFC8", outfitColor="#E0B394", hairStyle="bob", outfitStyle="baker_chef", faceShape="soft", eyeStyle="sleepy", noseStyle="button", mouthStyle="smile", earStyle="small", accessory="bag"),
        dict(skin="#F1CCA9", hairColor="#8A5E45", outfitColor="#E8B6B5", hairStyle="short", outfitStyle="dress", faceShape="oval", eyeStyle="sparkle", noseStyle="dot", mouthStyle="open", earStyle="round", accessory="none"),
        dict(skin="#C3946E", hairColor="#3F3A38", outfitColor="#A8BCA1", hairStyle="long", outfitStyle="tee", faceShape="round", eyeStyle="round", noseStyle="button", mouthStyle="smile", earStyle="round", accessory="glasses"),
    ]
    size = 230
    sheet = Image.new("RGB", (size * 4, (size + 18) * 2), (250, 245, 234))
    d = ImageDraw.Draw(sheet)
    for i, a in enumerate(APPS):
        im = compose(a, size)
        x = (i % 4) * size
        y = (i // 4) * (size + 18)
        sheet.paste(im, (x, y), im)
        d.text((x + 6, y + size * 680 // 480 + 2), f"{a['hairStyle']}/{a['outfitStyle']}", fill=(60, 50, 40))
    sheet.save(OUT)
    print("saved", OUT, sheet.size)


if __name__ == "__main__":
    main()
