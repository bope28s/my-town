#!/usr/bin/env python3
"""라운드6 2단계 — 누끼·테두리·질감 보정 (Pillow / NumPy / SciPy)

대상:
  fashion/deco-pearl.png      : 진주 3개만 남기고 아래·오른쪽 크림 덩어리 제거(소프트 3D 진주로 재생성)
  vet/animal-dog.png          : 발밑 크림 잔여 테두리 정리(발톱·털 보존)
  florist/leaf-green.png      : 잎·줄기 뒤쪽 베이지 잔여 자국 제거
  furniture/sewing_table.png  : 다리 밑·테두리 크림 배경 제거
  furniture/outfit_display.png: 다리 밑·테두리 크림 배경 제거
  vet/card-*.png              : 카드 바깥 크림 테두리 제거
  baker/cookie.png            : 쿠키 바깥 크림 테두리 제거(쿠키 표면 보존)
  baker/cream.png             : 이미지 유지(질감은 render/pastry.ts 에서 보강)

사용: python3 scripts/round6_polish_assets.py [--dry]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets")
AUDIT = os.path.join(ROOT, "tmp-qa", "round6")
DRY = "--dry" in sys.argv


def save_audit(arr: np.ndarray, name: str) -> None:
    if DRY:
        return
    os.makedirs(AUDIT, exist_ok=True)
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    bg = Image.new("RGBA", im.size, (40, 120, 120, 255))
    bg.alpha_composite(im)
    bg.resize((im.width * 2, im.height * 2), Image.LANCZOS).convert("RGB").save(os.path.join(AUDIT, f"final-{name}-audit.png"))


def warm_paper(rgb, rgmax=24, gbmax=34, cmax=0.22, lmin=0.72):
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
    mx = rgb.max(2)
    mn = rgb.min(2)
    ch = (mx - mn) / np.maximum(1.0, mx)
    return (r - g >= 3) & (r - g <= rgmax) & (g - b >= 3) & (g - b <= gbmax) & (luma > lmin) & (ch < cmax)


def drop_specks(arr, min_size=40):
    al = arr[:, :, 3]
    lab, n = ndimage.label(al > 24)
    if n > 0:
        sizes = ndimage.sum(al > 24, lab, range(1, n + 1))
        for i in range(1, n + 1):
            if sizes[i - 1] < min_size:
                arr[lab == i, 3] = 0


def flood_clean(arr, paper, add_enclosed=None):
    al = arr[:, :, 3] / 255.0
    free = (al < 0.06) | (paper & (al > 0.02))
    seeds = np.zeros_like(free)
    seeds[0, :] = free[0, :]
    seeds[-1, :] = free[-1, :]
    seeds[:, 0] = free[:, 0]
    seeds[:, -1] = free[:, -1]
    reach = ndimage.binary_propagation(seeds, mask=free)
    removed = reach & (al > 0.02) & paper
    removed |= ndimage.binary_dilation(removed, iterations=1) & paper & (al > 0.02)
    if add_enclosed is not None:
        removed |= add_enclosed
    arr[removed, 3] = 0
    return removed


def clean_furniture(rel, enclosed_min, enclosed_ymin, extra_zone=None):
    path = os.path.join(OUT, rel)
    arr = np.array(Image.open(path).convert("RGBA")).astype(np.float32)
    al = arr[:, :, 3] / 255.0
    rgb = arr[:, :, :3]
    p = warm_paper(rgb)
    h, w = al.shape
    yy, xx = np.mgrid[0:h, 0:w]
    enclosed = np.zeros_like(p)
    lab, n = ndimage.label(p & (al > 0.02))
    for i in range(1, n + 1):
        m = lab == i
        if m.sum() < enclosed_min:
            continue
        ys, _ = np.where(m)
        if ys.min() < enclosed_ymin:
            continue
        if rgb[m].std(0).mean() > 18:
            continue
        enclosed |= m
    removed = flood_clean(arr, p, enclosed)
    if extra_zone is not None:
        # 아래쪽의 평평한 남은 크림/그림자 조각 (목재 다리·옷감 색은 보존)
        r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
        luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
        mx = rgb.max(2)
        mn = rgb.min(2)
        ch = (mx - mn) / np.maximum(1.0, mx)
        zone = extra_zone(xx, yy)
        cond = zone & (arr[:, :, 3] > 12) & (luma > 0.58) & (luma < 0.80) & (ch < 0.27) & (r - g >= 6) & (r - g <= 30) & (g - b >= 6) & (g - b <= 34)
        arr[cond, 3] = 0
        removed |= cond
    # 추가: 아주 낮은 채도로 남은 밝은 테두리 조각
    if extra_zone is not None:
        zone = extra_zone(xx, yy)
        cond2 = zone & (arr[:, :, 3] > 12) & warm_paper(arr[:, :, :3], 26, 38, 0.22, 0.74)
        arr[cond2, 3] = 0
        removed |= cond2
    drop_specks(arr, 40)
    if not DRY:
        Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA").save(path, "PNG", optimize=True)
    save_audit(arr, rel.replace("/", "_"))
    print(f"{rel}: removed {int(removed.sum())} px")


def clean_green_leaf():
    rel = "florist/leaf-green.png"
    path = os.path.join(OUT, rel)
    arr = np.array(Image.open(path).convert("RGBA")).astype(np.float32)
    al = arr[:, :, 3] / 255.0
    rgb = arr[:, :, :3]
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
    mx = rgb.max(2)
    mn = rgb.min(2)
    ch = (mx - mn) / np.maximum(1.0, mx)
    # 잎(초록, r<g)이 아니라 따뜻한 베이지 잔여물(r>=g)만 지운다 — 줄기·잎은 보존
    beige = (al > 0.05) & (r > g - 3) & (g >= b) & (luma > 0.56) & (ch < 0.24)
    beige &= ~((ch > 0.30) | (luma < 0.5))
    # 아주 작은 점은 남기고 12px 이상 잔여물 덩어리 제거
    lab, n = ndimage.label(beige)
    removed = np.zeros_like(beige)
    for i in range(1, n + 1):
        m = lab == i
        if m.sum() >= 12:
            removed |= m
    removed |= ndimage.binary_dilation(removed, iterations=1) & beige
    arr[removed, 3] = 0
    drop_specks(arr, 40)
    if not DRY:
        Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA").save(path, "PNG", optimize=True)
    save_audit(arr, "florist_leaf-green")
    print(f"{rel}: removed {int(removed.sum())} px")


def clean_dog():
    rel = "vet/animal-dog.png"
    path = os.path.join(OUT, rel)
    arr = np.array(Image.open(path).convert("RGBA")).astype(np.float32)
    rgb = arr[:, :, :3]
    al = arr[:, :, 3]
    h, w = al.shape
    removed = 0

    def lc(x, y):
        r, g, b = rgb[y, x]
        l = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
        mx = max(r, g, b)
        mn = min(r, g, b)
        return l, (mx - mn) / max(1, mx)

    # 발밑 아래쪽으로 튀어나온 밝은 크림 잔여물만 조금씩 깎는다 (짙은 발톱 선·황금 털은 유지)
    for x in range(20, w - 4):
        ys = np.where(al[:, x] > 120)[0]
        if len(ys) == 0:
            continue
        y = int(ys.max())
        if y < 245:
            continue
        steps = 0
        while y >= 245 and steps < 8:
            l, c = lc(x, y)
            if l < 0.55 or c > 0.30:
                break
            al[y, x] = 0
            removed += 1
            y -= 1
            steps += 1
    # 오른쪽 옆면에 남은 밝은 테두리
    for x in range(180, w):
        for y in range(190, 250):
            if al[y, x] > 100:
                l, c = lc(x, y)
                if l > 0.78 and c < 0.22:
                    al[y, x] = 0
                    removed += 1
    arr[:, :, 3] = al
    # 아래쪽의 떨어진 작은 잔여 조각 제거
    op = al > 80
    lab, n = ndimage.label(op)
    if n > 0:
        sizes = ndimage.sum(op, lab, range(1, n + 1))
        for i in range(1, n + 1):
            m = lab == i
            ys, _ = np.where(m)
            if ys.max() >= 245 and sizes[i - 1] < 180:
                arr[m, 3] = 0
                removed += int(sizes[i - 1])
    if not DRY:
        Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA").save(path, "PNG", optimize=True)
    save_audit(arr, "vet_animal-dog")
    print(f"{rel}: removed {int(removed)} px")


def clean_card(rel):
    path = os.path.join(OUT, rel)
    arr = np.array(Image.open(path).convert("RGBA")).astype(np.float32)
    rgb = arr[:, :, :3]
    al = arr[:, :, 3] / 255.0
    p = warm_paper(rgb, 22, 34, 0.22, 0.72)
    removed = flood_clean(arr, p)
    # 카드 테두리(프레임) 안쪽만 남겨 바깥 종이 테두리·그림자 잔여물을 확실히 정리한다
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
    mx = rgb.max(2)
    mn = rgb.min(2)
    ch = (mx - mn) / np.maximum(1.0, mx)
    al2 = arr[:, :, 3] / 255.0
    paper_like = (luma > 0.68) & (ch < 0.22) & (r >= g - 4) & (g >= b - 4)
    solid = (al2 > 0.08) & ~paper_like
    lab, n = ndimage.label(solid)
    if n > 0:
        sizes = ndimage.sum(solid, lab, range(1, n + 1))
        frame = lab == (int(np.argmax(sizes)) + 1)
        filled = ndimage.binary_dilation(ndimage.binary_fill_holes(frame), iterations=2)
        arr[~filled, 3] = 0
        removed |= (al2 > 0.02) & ~filled
    drop_specks(arr, 40)
    if not DRY:
        Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA").save(path, "PNG", optimize=True)
    save_audit(arr, rel.replace("/", "_"))
    print(f"{rel}: removed {int(removed.sum())} px")


def clean_cookie():
    rel = "baker/cookie.png"
    path = os.path.join(OUT, rel)
    arr = np.array(Image.open(path).convert("RGBA")).astype(np.float32)
    al = arr[:, :, 3] / 255.0
    rgb = arr[:, :, :3]
    p1 = warm_paper(rgb, 18, 30, 0.17, 0.76)
    removed = flood_clean(arr, p1)
    # 남은 바깥 크림/종이 테두리만 조금 더 넓은 기준으로 (오염 부위 주변 12px 띠 안에서만)
    p2r, p2g, p2b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    l2 = (0.299 * p2r + 0.587 * p2g + 0.114 * p2b) / 255.0
    mx = rgb.max(2)
    mn = rgb.min(2)
    ch2 = (mx - mn) / np.maximum(1.0, mx)
    p2 = (p2r - p2g >= 2) & (p2r - p2g <= 26) & (p2g - p2b >= 2) & (p2g - p2b <= 38) & (l2 > 0.62) & (ch2 < 0.26)
    al_now = arr[:, :, 3] / 255.0
    halo_zone = ndimage.binary_dilation(removed | (al_now < 0.06), iterations=12)
    free2 = (al_now < 0.06) | removed | (p2 & (al_now > 0.02) & halo_zone)
    seeds2 = (al_now < 0.06) & halo_zone
    reach2 = ndimage.binary_propagation(seeds2, mask=free2)
    rem2 = reach2 & (al_now > 0.02) & p2
    arr[rem2, 3] = 0
    removed |= rem2
    drop_specks(arr, 40)
    if not DRY:
        Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA").save(path, "PNG", optimize=True)
    save_audit(arr, "baker_cookie")
    print(f"{rel}: removed {int(removed.sum())} px")


def make_pearl():
    """진주 구슬 3개만 남긴 소프트 3D 진주 장식 (148×150) — 아래·오른쪽 크림 덩어리 제거"""
    w, h = 148, 150
    ss = 4
    W, H = w * ss, h * ss
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xx = (xx + 0.5) / ss
    yy = (yy + 0.5) / ss
    out = np.zeros((H, W, 4), np.float32)
    # 부드러운 접지 그림자 (진주 아래쪽)
    sx, sy, srx, sry = 68.0, 110.0, 46.0, 15.0
    sd = ((xx - sx) / srx) ** 2 + ((yy - sy) / sry) ** 2
    sh_a = np.clip(1 - sd, 0, 1) ** 1.6 * 0.24
    out[:, :, 0] = 88
    out[:, :, 1] = 70
    out[:, :, 2] = 56
    out[:, :, 3] = sh_a * 255
    # 진주 3개 — 위, 왼쪽 아래, 오른쪽 아래
    pearls = [(64.0, 51.0, 24.0), (42.0, 87.0, 25.0), (87.0, 86.0, 24.5)]
    light = np.array([-0.42, -0.55, 0.72], np.float32)
    light /= np.linalg.norm(light)
    for cx, cy, r in pearls:
        dx = (xx - cx) / r
        dy = (yy - cy) / r
        d2 = dx * dx + dy * dy
        inside = d2 <= 1.0
        nz = np.sqrt(np.clip(1 - d2, 0, 1))
        # 표면 법선 + 살짝 아래쪽 터치 포함 구면 음영
        lam = np.clip(dx * light[0] + dy * light[1] + nz * light[2], 0, 1)
        lam = 0.5 + (lam - 0.5) * 1.02
        # 아이보리 진주 팔레트 (어두운 쪽 → 중간 → 밝은 하이라이트)
        dark = np.array([176, 156, 130], np.float32)
        mid = np.array([229, 217, 196], np.float32)
        hi = np.array([255, 250, 238], np.float32)
        t = np.clip(lam, 0, 1)
        col = np.where(
            (t < 0.55)[:, :, None],
            dark + (mid - dark) * (t / 0.55)[:, :, None],
            mid + (hi - mid) * ((t - 0.55) / 0.45)[:, :, None],
        )
        # 아래 오른쪽 림 라이트(은은한 반사) + 가장자리 어두운 림
        rim = np.clip((np.sqrt(d2) - 0.78) / 0.22, 0, 1)
        rim_light = rim * np.clip((dx * 0.45 + dy * 0.55), 0, 1) * 0.20
        col = np.clip(col + rim_light[:, :, None] * 255, 0, 255)
        edge = np.clip((1.0 - np.sqrt(d2)) * r, 0, 1.2)  # 1.2px 부드러운 경계
        a = np.where(inside, np.clip(edge, 0, 1), 0.0) * 255
        # 합성 (앞 진주가 뒤 진주를 덮음)
        na = a / 255.0
        oa = out[:, :, 3] / 255.0
        out_a = na + oa * (1 - na)
        safe = np.maximum(out_a, 1e-5)
        for c in range(3):
            out[:, :, c] = (col[:, :, c] * na + out[:, :, c] * oa * (1 - na)) / safe
        out[:, :, 3] = out_a * 255
    im = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA").resize((w, h), Image.LANCZOS)
    if not DRY:
        im.save(os.path.join(OUT, "fashion/deco-pearl.png"), "PNG", optimize=True)
    arr = np.array(im).astype(np.float32)
    save_audit(arr, "fashion_deco-pearl")
    print("fashion/deco-pearl.png: regenerated (3 pearls, cream blob removed)")


def main():
    make_pearl()
    clean_dog()
    clean_green_leaf()
    clean_furniture("furniture/sewing_table.png", 300, 120, extra_zone=lambda xx, yy: yy >= 175)
    clean_furniture("furniture/outfit_display.png", 1500, 150, extra_zone=lambda xx, yy: yy >= 205)
    for nm in ("card-heart", "card-star", "card-paw", "card-rainbow"):
        clean_card(f"vet/{nm}.png")
    clean_cookie()


if __name__ == "__main__":
    main()
