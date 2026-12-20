#!/usr/bin/env python3
"""v0.3.2 통짜 v2 인형 파이프라인.

asset-src/raw/char-{hair}-{outfit}.png (소프트 3D 통짜 인형 원본, 1024 정사각)
  → public/assets/char-v032/char-{hair}-{outfit}.png        (480×680 정규 프레임 투명 PNG)
  → public/assets/char-v032/char-{hair}-{outfit}.mask.png   (R=머리, G=피부, B=의상 가중치 마스크)
  → public/assets/char-v032/char-{hair}-{outfit}.pe.png     (눈 지우기 패치: 주변 피부로 인페인팅)
  → public/assets/char-v032/char-{hair}-{outfit}.pm.png     (입 지우기 패치)
  → public/assets/char-v032/acc-*.png                       (소품 5종 레이어)
  → public/assets/char-v032/expr-eyes-happy.png / expr-mouth-open.png (표정 오버레이)
  → src/render/charMeta.ts (얼굴 좌표), src/render/charPartRefs.ts (재칠 기준 HSL)

사용: python3 scripts/build_char_v2.py [base|acc|expr|meta|all] [--debug]
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "raw")
OUT = os.path.join(ROOT, "public", "assets", "char-v032")
DEBUG = "--debug" in sys.argv
DBG = os.path.join(ROOT, "tmp-inspect", "mask-debug")
os.makedirs(OUT, exist_ok=True)
if DEBUG:
    os.makedirs(DBG, exist_ok=True)

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import process_assets as pa  # noqa: E402
import build_parts as bp  # noqa: E402

# ── 정규 프레임 (논리 240×340 × DPR2 = 480×680) ─────────────────────
LW, LH = 240, 340
S = 2
FW, FH = LW * S, LH * S
CX = 120
# 원본(높이 400) → 프레임: 300 논리 px 높이(=600px), 아래 끝 y=332 논리
DOLL_H = 300
DOLL_TOP = 332 - DOLL_H  # 32
SCALE = DOLL_H / 400.0   # 0.75 (논리 px / 원본 px)

HAIRS = ["bob", "short", "ponytail", "bun", "long"]
OUTFITS = ["dress", "overalls", "tee", "hoodie", "baker_apron", "baker_chef"]


# ── 색 공간 도우미 ───────────────────────────────────────────────────
def hsv_arrays(rgb):
    """rgb: (...,3) 0..255 float → h(0..360), sv(0..1), v(0..1)"""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    d = mx - mn
    v = mx / 255.0
    sv = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0.0)
    h = np.zeros_like(v)
    nz = d > 0
    rm = nz & (mx == r)
    gm = nz & (mx == g) & ~rm
    bm = nz & ~rm & ~gm
    h[rm] = ((g[rm] - b[rm]) / d[rm]) % 6
    h[gm] = ((b[gm] - r[gm]) / d[gm]) + 2
    h[bm] = ((r[bm] - g[bm]) / d[bm]) + 4
    return h * 60.0, sv, v


def rgb_to_hsl_np(rgb01):
    """rgb01: (N,3) 0..1 → (N,3) h(0..360), s(0..1), l(0..1)."""
    return bp.rgb_to_hsl_np(rgb01)


def soft_blur(mask_f, sigma):
    return ndimage.gaussian_filter(mask_f.astype(np.float32), sigma=sigma)


def disk(r):
    y, x = np.mgrid[-r : r + 1, -r : r + 1]
    return (x * x + y * y) <= r * r + 0.01


def fill_small_holes(mask, max_area):
    """얼굴처럼 큰 구멍은 그대로 두고, 머리카락 속 작은 틈만 메운다."""
    inv = ~mask
    lab, n = ndimage.label(inv)
    out = mask.copy()
    if n == 0:
        return out
    sizes = ndimage.sum(inv, lab, range(1, n + 1))
    for i, s in enumerate(sizes):
        if s <= max_area:
            out |= lab == (i + 1)
    return out


# ── 원본 처리 (v2 process_assets.build_chars 와 동일) ────────────────
def load_base(name):
    p = os.path.join(RAW, name + ".png")
    raw_im = Image.open(p).convert("RGBA")
    im = pa.remove_bg(raw_im)
    # remove_bg 가 옷 하이라이트를 배경으로 착각해 빼버린 안쪽 픽셀을 원본으로 복원
    arr = np.asarray(im).astype(np.float32).copy()
    raw_rgb = np.asarray(raw_im.convert("RGB")).astype(np.float32)
    hh, ww = raw_rgb.shape[:2]
    ring = np.concatenate([
        raw_rgb[:8, :, :].reshape(-1, 3), raw_rgb[-8:, :, :].reshape(-1, 3),
        raw_rgb[:, :8, :].reshape(-1, 3), raw_rgb[:, -8:, :].reshape(-1, 3),
    ])
    bg = np.median(ring, axis=0)
    dist = np.sqrt(((raw_rgb - bg) ** 2).sum(axis=2))
    trans = arr[..., 3] < 128
    cand = trans & (dist > 36)  # 원본에서 배경색과 확실히 다른 안쪽 픽셀
    if cand.any():
        outside = trans & ~cand
        lab, n = ndimage.label(outside)
        if n > 0:
            border = set(np.unique(lab[0])) | set(np.unique(lab[-1])) | set(np.unique(lab[:, 0])) | set(np.unique(lab[:, -1]))
            border.discard(0)
            out_border = np.isin(lab, list(border))
            restore = cand & ~ndimage.binary_dilation(out_border, structure=disk(1))
            arr[..., :3][restore] = raw_rgb[restore]
            arr[..., 3][restore] = 255.0
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    im = pa.bbox_crop(im)
    im = pa.fit_resize(im, 400)
    return im  # RGBA 400px tall


# ── 세그멘테이션 (머리 / 피부 / 의상) ────────────────────────────────
def segment(im, outfit_kind=None):
    arr = np.asarray(im).astype(np.float32)
    rgb = arr[..., :3]
    al = arr[..., 3] / 255.0
    fg = al > 0.35
    H, W = fg.shape
    h, sv, v = hsv_arrays(rgb)
    yy, xx = np.mgrid[0:H, 0:W]
    rg = rgb[..., 0] / np.maximum(rgb[..., 1], 1.0)

    # 1) 의상: 세이지 그린 계열 (어두운 안감도 포함)
    green = fg & (h >= 50) & (h <= 178) & (sv >= 0.05) & (v >= 0.12) & (v <= 0.96)
    lab, n = ndimage.label(green)
    outfit = np.zeros_like(green)
    if n > 0:
        sizes = ndimage.sum(green, lab, range(1, n + 1))
        for i, s in enumerate(sizes):
            if s >= 90:
                outfit |= lab == (i + 1)
    outfit = ndimage.binary_closing(outfit, structure=disk(2))
    outfit = fill_small_holes(outfit, 0.004 * H * W) & fg

    # 2) 머리: 따뜻하고 어두운(체스트넛) 후보 중 머리 꼭대기와 연결된 덩어리
    warm = (h <= 48) | (h >= 342)
    # 머리카락: 따뜻한 갈색(중간톤) + 아주 어둡고 진한 머리카락 그늘(채도 높음)
    hair_cand = fg & warm & (v <= 0.66) & (((sv >= 0.22) & (sv <= 0.72)) | ((sv > 0.72) & (v <= 0.50))) & ~outfit
    lab, n = ndimage.label(hair_cand, structure=np.ones((3, 3)))
    top_rows = int(H * 0.24)
    seed_labels = set(np.unique(lab[:top_rows][hair_cand[:top_rows]])) - {0}
    hair = np.isin(lab, list(seed_labels))
    # 눈썹·땋은 머리 끝처럼 머리 꼭대기와 떨어진 작은 갈색 덩어리도 머리카락으로
    for i in range(1, n + 1):
        if i in seed_labels:
            continue
        ys, xs = np.where(lab == i)
        if len(xs) < 60 or len(xs) > 4000:
            continue
        cy, cx = ys.mean(), xs.mean()
        dxc = abs(cx - W / 2.0)
        w_ = xs.max() - xs.min() + 1
        h_ = ys.max() - ys.min() + 1
        if 0.20 * H < cy < 0.42 * H and dxc < 0.30 * W and w_ >= 1.6 * h_:
            hair |= lab == i  # 눈썹 호
        elif len(xs) >= 100 and (cy < 0.40 * H or (dxc > 0.20 * W and cy < 0.62 * H)):
            hair |= lab == i  # 땋은 머리 끝 등
    hair = fill_small_holes(hair, 0.012 * H * W) & fg
    hair = ndimage.binary_closing(hair, structure=disk(2)) & fg
    hair &= ~outfit

    # 3) 피부(밝은 살구색 핵심) — 크림 옷은 R/G 비가 작아 제외된다
    warm2 = (h <= 36) | (h >= 340)
    skin_cand = fg & warm2 & (rg >= 1.165) & (sv >= 0.16) & (sv <= 0.78) & (v >= 0.76) & ~hair & ~outfit
    shoe_line = int(0.855 * H)
    skin_cand[shoe_line:, :] = False
    if outfit_kind in ("baker_apron", "baker_chef"):
        side_hands = (np.abs(xx - W / 2.0) > 0.215 * W) & (yy > 0.50 * H) & (yy < 0.82 * H)
        skin_cand &= (yy < 0.54 * H) | side_hands
    lab, n = ndimage.label(skin_cand)
    skin = np.zeros_like(skin_cand)
    if n > 0:
        for i in range(1, n + 1):
            comp = lab == i
            ys, xs = np.where(comp)
            if len(xs) < 40:
                continue
            if ys.max() > 0.905 * H and ys.min() > 0.84 * H:
                continue
            skin |= comp
    # 눈(짙은 갈색 유리알)·속눈썹은 피부에서 제외
    eye_dark = fg & (v <= 0.40) & (sv >= 0.55) & ~hair & ~outfit
    eye_zone = ndimage.binary_dilation(eye_dark, structure=disk(1))
    skin &= ~eye_zone

    # 4) 애매한 중간 톤(턱선·목 그림자 ↔ 머리카락 하이라이트)
    #    - 턱·목 그림자는 안쪽(배경과 멀리)에서 피부로, 실루엣의 머리 하이라이트는 바깥쪽에서 머리로
    amb = (
        fg
        & warm2
        & (rg >= 1.17)
        & (sv >= 0.20)
        & (sv <= 0.75)
        & (v >= 0.45)
        & (v < 0.76)
        & ~hair
        & ~outfit
        & ~skin
        & ~eye_zone
    )
    amb[shoe_line:, :] = False
    if outfit_kind in ("baker_apron", "baker_chef"):
        side_hands0 = (np.abs(xx - W / 2.0) > 0.215 * W) & (yy > 0.50 * H) & (yy < 0.82 * H)
        amb &= (yy < 0.54 * H) | side_hands0
    bg_zone = ndimage.binary_dilation(~fg, structure=disk(2))
    for _ in range(18):
        sk_add = amb & ndimage.binary_dilation(skin, structure=disk(2)) & ~bg_zone
        hr_add = amb & ndimage.binary_dilation(hair, structure=disk(2)) & bg_zone
        if not sk_add.any() and not hr_add.any():
            break
        skin |= sk_add
        hair |= hr_add
        amb &= ~sk_add & ~hr_add
    # 남은 애매 픽셀은 더 가까운 쪽에
    if amb.any():
        d_sk = ndimage.distance_transform_edt(~skin)
        d_hr = ndimage.distance_transform_edt(~hair)
        skin |= amb & (d_sk <= d_hr) & (d_sk <= 3)
        hair |= amb & (d_hr < d_sk) & (d_hr <= 3)
    hair &= ~outfit
    skin = ndimage.binary_closing(skin, structure=disk(1)) & fg
    skin &= ~hair & ~outfit & ~eye_zone
    skin[shoe_line:, :] = False

    # 5) 실루엣 가장자리(반투명·밝은 테두리)를 각자 영역으로 흡수
    hair = hair | (ndimage.binary_dilation(hair, structure=disk(2)) & fg & ~skin & ~outfit)
    outfit = outfit | (
        ndimage.binary_dilation(outfit, structure=disk(2))
        & fg
        & ~hair
        & ~skin
        & (h >= 44)
        & (h <= 182)
        & (sv >= 0.04)
    )
    # 후드 안쪽 같은 깊은 그늘(어두운 올리브빛)도 의상으로 흡수
    for _ in range(5):
        dark_add = (
            ndimage.binary_dilation(outfit, structure=disk(2))
            & fg
            & ~hair
            & ~skin
            & (h >= 30)
            & (h <= 120)
            & (sv >= 0.22)
            & (v <= 0.58)
        )
        if not dark_add.any():
            break
        outfit |= dark_add
    hair &= ~outfit

    def soft(m, sigma=0.9):
        return np.clip(soft_blur(m.astype(np.float32), sigma), 0, 1)

    wh = soft(hair)
    wo = soft(outfit)
    ws = soft(skin)
    wo = wo * (1 - wh)
    ws = ws * (1 - wh) * (1 - wo)
    return wh, ws, wo, {"hair": hair, "skin": skin, "outfit": outfit}


# ── 표정 패치용: 눈 / 입 검출 ────────────────────────────────────────
def detect_face(im, seg):
    arr = np.asarray(im).astype(np.float32)
    rgb = arr[..., :3]
    al = arr[..., 3] / 255.0
    fg = al > 0.35
    H, W = fg.shape
    h, sv, v = hsv_arrays(rgb)
    hair, outfit, skin = seg["hair"], seg["outfit"], seg["skin"]
    # 눈: 머리/의상/피부 마스크 밖의 아주 어두운 덩어리 (얼굴 띠 안)
    dark = fg & (v <= 0.42) & (sv <= 0.78) & ~outfit
    # 머리카락 안쪽(앞머리 그림자) 제외: 피부에 둘러싸인 것만
    lab, n = ndimage.label(dark, structure=np.ones((3, 3)))
    eyes = []
    yy, xx = np.mgrid[0:H, 0:W]
    band = skin & (yy > 0.18 * H) & (yy < 0.50 * H)
    face_cx = float(xx[band].mean()) if band.any() else W / 2.0
    for i in range(1, n + 1):
        ys, xs = np.where(lab == i)
        if len(xs) < 120 or len(xs) > 4500:
            continue
        cy, cx = ys.mean(), xs.mean()
        w_ = xs.max() - xs.min() + 1
        h_ = ys.max() - ys.min() + 1
        if not (0.24 * H < cy < 0.46 * H):
            continue
        if w_ > 0.22 * W or h_ > 0.16 * H:
            continue
        ratio = w_ / max(1.0, h_)
        if ratio < 0.72 or ratio > 1.85:
            continue
        # 눈 주위가 대부분 밝은 피부여야 한다
        y0, y1 = max(0, ys.min() - 6), min(H, ys.max() + 7)
        x0, x1 = max(0, xs.min() - 6), min(W, xs.max() + 7)
        ring = skin[y0:y1, x0:x1].mean()
        if ring < 0.30:
            continue
        eyes.append((cx, cy, xs.min(), xs.max(), ys.min(), ys.max(), int(len(xs))))
    # 얼굴 중심 좌우로 대칭이고 높이가 비슷한 최적의 두 눈 쌍 고르기
    best_pair = None
    best_score = -1e9
    for a in range(len(eyes)):
        for b in range(a + 1, len(eyes)):
            e1, e2 = sorted([eyes[a], eyes[b]], key=lambda e: e[0])
            if e2[0] - e1[0] < 0.10 * W:
                continue
            if abs(e1[1] - e2[1]) > 0.09 * H:
                continue
            sym = abs((e1[0] - face_cx) + (e2[0] - face_cx)) / W
            if sym > 0.14:
                continue
            size_sim = abs(e1[6] - e2[6]) / max(e1[6], e2[6])
            score = e1[6] + e2[6] - sym * 3000 - size_sim * 500
            if score > best_score:
                best_score = score
                best_pair = (e1, e2)
    eyes = list(best_pair) if best_pair else []
    out = {"eyes": eyes}
    if len(eyes) == 2:
        ecx = (eyes[0][0] + eyes[1][0]) / 2
        ey = (eyes[0][1] + eyes[1][1]) / 2
        eh = max(eyes[0][5] - eyes[0][4], eyes[1][5] - eyes[1][4])
        # 입: 눈 아래 중앙의 붉은/테라코타 하이라이트
        mouth_cand = fg & ((h <= 28) | (h >= 335)) & (sv >= 0.30) & (v >= 0.30) & (v <= 0.84)
        mouth_cand &= ~hair & ~outfit
        mb = np.zeros_like(mouth_cand)
        mb[int(ey + 0.55 * eh) : int(ey + 2.4 * eh), int(ecx - 0.28 * W) : int(ecx + 0.28 * W)] = True
        mc = mouth_cand & mb
        # 피부에서 떨어진 입술선만: 주변보다 채도가 높고 어둡다
        skin_v = ndimage.uniform_filter(v, size=9)
        mc &= (v < skin_v - 0.05) & (sv > ndimage.uniform_filter(sv, size=9) + 0.05)
        lab2, n2 = ndimage.label(ndimage.binary_dilation(mc, structure=disk(2)))
        best = None
        for i in range(1, n2 + 1):
            ys, xs = np.where(lab2 == i)
            if len(xs) < 30:
                continue
            cy, cx = ys.mean(), xs.mean()
            if abs(cx - ecx) > 0.16 * W:
                continue
            if best is None or len(xs) > best[0]:
                best = (len(xs), cx, cy, xs.min(), xs.max(), ys.min(), ys.max())
        out["mouth"] = best
    return out


def inpaint_region(rgb, region, source_mask, iters=140):
    """region 안을 source_mask(주변 피부 등) 색으로 부드럽게 채운다."""
    known = source_mask & ~region
    if not known.any():
        return rgb
    out = rgb.copy()
    # 초기값: 가장 가까운 known 픽셀
    ind = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
    out[region] = rgb[ind[0][region], ind[1][region]]
    for _ in range(iters):
        for c in range(3):
            ch = ndimage.gaussian_filter(out[..., c], sigma=2.2)
            out[..., c][region] = ch[region]
        # 알려진 픽셀은 원래 값 유지
        out[known] = rgb[known]
    return out


def ellipse_mask(H, W, cx, cy, rx, ry):
    yy, xx = np.mgrid[0:H, 0:W]
    return ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1.0


# ── 프레임 배치 ──────────────────────────────────────────────────────
def place_base_canvas(im):
    """400px 높이 원본 → 480×680 프레임 캔버스(600px 높이, 아래 끝 y=664px)."""
    w, h = im.size
    nw, nh = round(w * S * SCALE), round(h * S * SCALE)  # 1.5 배
    res = im.resize((nw, nh), Image.LANCZOS)
    c = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    x0 = round((FW - nw) / 2)
    y0 = DOLL_TOP * S
    c.alpha_composite(res, (x0, y0))
    return c, x0, y0, nw, nh


def to_frame(x_img, y_img, w_img=400.0):
    """400px 기준 원본 좌표 → 논리 프레임 좌표(240×340)."""
    return CX + (x_img - w_img / 2.0) * SCALE, DOLL_TOP + y_img * SCALE


def build_base(debug=False):
    meta = {}
    refs = {"skin": [], "hair": [], "fabric": []}
    for hair in HAIRS:
        for outfit in OUTFITS:
            name = f"char-{hair}-{outfit}"
            im = load_base(name)
            W, H = im.size
            wh, ws, wo, seg = segment(im, outfit)
            face = detect_face(im, seg)
            arr = np.asarray(im).astype(np.float32)
            rgb = arr[..., :3]
            al = arr[..., 3].astype(np.float32) / 255.0
            fg = al > 0.35

            # 마스크 기준값 (색 재칠 기준 HSL)
            for key, wmask, sat_min in [("skin", ws, 0.0), ("hair", wh, 0.0), ("fabric", wo, 0.0)]:
                m = (wmask > 0.66) & fg
                if m.any():
                    px = rgb[m] / 255.0
                    hl = rgb_to_hsl_np(px)
                    refs[key].append(hl.mean(axis=0))

            # 표정 패치 (눈 / 입)
            patch_e = np.zeros((H, W), dtype=bool)
            patch_m = np.zeros((H, W), dtype=bool)
            ys_fg, _ = np.where(fg)
            head_top = round(float(DOLL_TOP + ys_fg.min() * SCALE), 1)
            geo = {"eyes": [], "mouth": None, "eyeMid": [CX, 128.0], "span": 72.0, "headTop": head_top}
            if len(face["eyes"]) == 2:
                for (cx, cy, x0, x1, y0, y1, sz) in face["eyes"]:
                    rx = max(8.0, (x1 - x0 + 1) / 2 * 1.50 + 3.0)
                    ry = max(8.0, (y1 - y0 + 1) / 2 * 1.50 + 3.0)
                    patch_e |= ellipse_mask(H, W, cx, cy, rx, ry)
                    fx, fy = to_frame(cx, cy, W)
                    geo["eyes"].append([round(fx, 1), round(fy, 1), round((x1 - x0 + 1) * SCALE, 1), round((y1 - y0 + 1) * SCALE, 1)])
                ex0 = geo["eyes"][0][0] - geo["eyes"][0][2] / 2
                ex1 = geo["eyes"][1][0] + geo["eyes"][1][2] / 2
                geo["eyeMid"] = [round((geo["eyes"][0][0] + geo["eyes"][1][0]) / 2, 1), round((geo["eyes"][0][1] + geo["eyes"][1][1]) / 2, 1)]
                geo["span"] = round(ex1 - ex0, 1)
            if face.get("mouth"):
                _, cx, cy, x0, x1, y0, y1 = face["mouth"]
                rx = max(6.0, (x1 - x0 + 1) / 2 * 1.30 + 2.5)
                ry = max(5.0, (y1 - y0 + 1) / 2 * 1.55 + 2.5)
                patch_m |= ellipse_mask(H, W, cx, cy, rx, ry)
                fx, fy = to_frame(cx, cy, W)
                geo["mouth"] = [round(fx, 1), round(fy, 1), round((x1 - x0 + 1) * SCALE, 1), round((y1 - y0 + 1) * SCALE, 1)]
            meta[f"{hair}|{outfit}"] = geo

            # 인페인팅 (피부 픽셀만 소스로)
            src_mask = (ws > 0.5) & ~patch_e & ~patch_m
            inp_e = rgb.copy()
            if patch_e.any():
                inp_e = inpaint_region(rgb, patch_e, src_mask)
            inp_m = rgb.copy()
            if patch_m.any():
                inp_m = inpaint_region(rgb, patch_m, src_mask)

            # 캔버스 저장
            canvas, x0, y0, nw, nh = place_base_canvas(im)
            canvas.save(os.path.join(OUT, f"{name}.png"), "PNG", optimize=True)

            def weight_canvas(wmask):
                wim = Image.fromarray((np.clip(wmask, 0, 1) * 255).astype(np.uint8), "L").resize((nw, nh), Image.BILINEAR)
                full = Image.new("L", (FW, FH), 0)
                full.paste(wim, (x0, y0))
                return np.asarray(full).astype(np.float32) / 255.0

            whc, wsc, woc = weight_canvas(wh), weight_canvas(ws), weight_canvas(wo)
            mask_rgb = np.dstack([whc, wsc, woc, np.ones_like(whc)])
            Image.fromarray((np.clip(mask_rgb, 0, 1) * 255).astype(np.uint8), "RGBA").convert("RGB").save(
                os.path.join(OUT, f"{name}.mask.png"), "PNG", optimize=True
            )

            def save_patch(inp_rgb, pmask, suffix):
                if not pmask.any():
                    return
                am = ndimage.gaussian_filter(pmask.astype(np.float32), sigma=1.6)
                am = np.clip(am * 1.25, 0, 1)
                rgba = np.dstack([inp_rgb, am * 255.0]).astype(np.uint8)
                pim = Image.fromarray(rgba, "RGBA").resize((nw, nh), Image.LANCZOS)
                full = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
                full.alpha_composite(pim, (x0, y0))
                full.save(os.path.join(OUT, f"{name}.{suffix}.png"), "PNG", optimize=True)

            save_patch(inp_e, patch_e, "pe")
            save_patch(inp_m, patch_m, "pm")

            if debug:
                dbg = rgb.copy()
                dbg[..., 0] = dbg[..., 0] * (1 - 0.5 * wo) + 255 * 0.5 * wo
                dbg[..., 1] = dbg[..., 1] * (1 - 0.5 * ws) + 255 * 0.5 * ws
                dbg[..., 2] = dbg[..., 2] * (1 - 0.6 * wh) + 255 * 0.6 * wh
                out = np.dstack([dbg, arr[..., 3]]).astype(np.uint8)
                Image.fromarray(out, "RGBA").save(os.path.join(DBG, f"{name}-mask.png"))
            print("base", name, im.size, "eyes", len(geo["eyes"]), "mouth", bool(geo["mouth"]))

    # 기준 HSL (전체 평균)
    ref_out = {}
    for k, v in refs.items():
        a = np.array(v).mean(axis=0)
        ref_out[k] = [round(float(a[0]), 3), round(float(a[1]), 3), round(float(a[2]), 3)]
    with open(os.path.join(ROOT, "src", "render", "charMeta.ts"), "w", encoding="utf-8") as f:
        f.write("/** 자동 생성: scripts/build_char_v2.py — 통짜 인형 얼굴 좌표(논리 240×340 프레임) */\n")
        f.write("export interface CharFaceMeta {\n  eyes: Array<[number, number, number, number]>; // [cx, cy, w, h]\n  mouth: [number, number, number, number] | null; // [cx, cy, w, h]\n  eyeMid: [number, number]; // 두 눈 중심의 중간점\n  span: number; // 두 눈 바깥끝 사이 폭(논리 px)\n  headTop: number; // 머리카락 맨 위 y(논리 px, 모자 앉힘 기준)\n}\n")
        f.write("export const CHAR_FACE_META: Record<string, CharFaceMeta> = ")
        f.write(json.dumps(meta, indent=1))
        f.write(";\n")
    return ref_out


# ── 소품 5종 스프라이트 (크롭된 RGBA — 프레임 배치는 런타임이 얼굴 좌표에 맞춰 계산) ──
def build_acc():
    for aid in ["baker_hat", "beret", "hairpin", "glasses", "bag"]:
        raw_name = f"cp-acc-{aid}"
        p = os.path.join(RAW, raw_name + ".png")
        src = Image.open(p).convert("RGBA")
        if aid in ("baker_hat", "glasses", "bag"):
            im = bp.remove_bg_global(src, t0=12, t1=30)
        else:
            im = pa.remove_bg(src)
        im = bp.crop_alpha(im, pad=2)
        if aid == "glasses":
            # 렌즈(연한 파란 유리)를 반투명하게 — 뒤의 눈이 자연스럽게 보이도록
            arr_g = np.asarray(im).astype(np.float32).copy()
            rg_ = arr_g[..., 0]
            gg_ = arr_g[..., 1]
            bg_ = arr_g[..., 2]
            lens_f = np.clip(((bg_ - rg_) - 2.0) / 8.0, 0.0, 1.0) * np.clip((gg_ - rg_ - 1.0) / 6.0, 0.0, 1.0)
            arr_g[..., 3] = arr_g[..., 3] * (1.0 - lens_f * 0.66)
            im = Image.fromarray(np.clip(arr_g, 0, 255).astype(np.uint8), "RGBA")
        im.save(os.path.join(OUT, f"acc-{aid}.png"), "PNG", optimize=True)
        print("acc", aid, im.size)
    # 가방 주머니 중심의 스프라이트 내 상대 위치 (런타임 배치용)
    bag = Image.open(os.path.join(OUT, "acc-bag.png")).convert("RGBA")
    arr = np.asarray(bag.getchannel("A")) > 40
    bh, bw = arr.shape
    lower = arr.copy()
    lower[: int(bh * 0.5), :] = False
    ys, xs = np.where(lower)
    print("BAG_POUCH_FRAC", round(float(xs.mean()) / bw, 4), round(float(ys.mean()) / bh, 4))


# ── 표정 오버레이 (웃는 호 눈 / 활짝 웃는 입) ────────────────────────
def build_expr():
    # cp-eyes 2×2: TL round, TR happy(웃는 호), BL sparkle, BR sleepy
    sheet = pa.remove_bg(Image.open(os.path.join(RAW, "cp-eyes.png")).convert("RGBA"))
    cells = bp.split_cells_raw(sheet, 2, 2)
    happy = bp.crop_alpha(pa.remove_bg(cells[1]), pad=2)
    harr = np.asarray(happy).astype(np.float32)
    hh, sv, v = hsv_arrays(harr[..., :3])
    al = harr[..., 3] / 255.0
    dark = (al > 0.4) & (v <= 0.55)  # 눈썹(테라코타, 밝음) 제외한 짙은 호 눈
    ys, xs = np.where(dark)
    box = (max(0, xs.min() - 2), max(0, ys.min() - 2), min(happy.width, xs.max() + 3), min(happy.height, ys.max() + 3))
    happy2 = happy.crop(box)
    # 짙은 호만 남기기 (혹시 섞인 밝은 부분 alpha 제거)
    a2 = np.asarray(happy2).astype(np.float32)
    h2, sv2, v2 = hsv_arrays(a2[..., :3])
    keep = np.where(v2 <= 0.58, 255.0, 0.0)
    keep = ndimage.gaussian_filter(keep, 0.8)
    a2[..., 3] = np.minimum(a2[..., 3], keep)
    Image.fromarray(a2.astype(np.uint8), "RGBA").save(os.path.join(OUT, "expr-eyes-happy.png"), "PNG", optimize=True)
    print("expr eyes happy", happy2.size)

    # cp-mouths 2×2: TL smile, TR open(활짝), BL cat, BR grin
    ms = pa.remove_bg(Image.open(os.path.join(RAW, "cp-mouths.png")).convert("RGBA"))
    mc = bp.split_cells_raw(ms, 2, 2)
    for idx, key in [(1, "open"), (2, "cat")]:
        m = bp.crop_alpha(pa.remove_bg(mc[idx]), pad=2)
        m.save(os.path.join(OUT, f"expr-mouth-{key}.png"), "PNG", optimize=True)
        print("expr mouth", key, m.size)


def main():
    if DEBUG and "--debug" in sys.argv:
        build_base(debug=True)
        return
    refs = build_base(debug=False)
    build_acc()
    build_expr()
    with open(os.path.join(ROOT, "src", "render", "charPartRefs.ts"), "w", encoding="utf-8") as f:
        f.write("/** 자동 생성: scripts/build_char_v2.py — 색 재칠 기준 HSL (h:0..360, s:0..1, l:0..1) */\n")
        f.write("export type HslRef = [number, number, number];\n")
        f.write("export const CHAR_PART_REFS: Record<'skin' | 'hair' | 'fabric', HslRef> = ")
        f.write(json.dumps(refs, indent=2).replace('"', "'") + ";\n")
    print("refs", refs)
    print("done")


if __name__ == "__main__":
    main()
