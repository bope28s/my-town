#!/usr/bin/env python3
"""v0.3.2 통짜 v2 인형 파이프라인.

asset-src/raw/char-{hair}-{outfit}.png (소프트 3D 통짜 인형 원본, 1024 정사각)
  → public/assets/char-v032/char-{hair}-{outfit}.png        (480×680 정규 프레임 투명 PNG)
  → public/assets/char-v032/char-{hair}-{outfit}.mask.png   (R=머리, G=피부, B=의상 가중치 마스크)
  → public/assets/char-v032/char-{hair}-{outfit}.pe.png     (눈 지우기 패치: 주변 피부로 인페인팅)
  → public/assets/char-v032/char-{hair}-{outfit}.pm.png     (입 지우기 패치)
  → public/assets/char-v032/acc-*.png                       (소품 8종 레이어)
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

HAIRS = ["bob", "short", "ponytail", "bun", "long", "buzz", "side", "curly"]
OUTFITS = ["dress", "overalls", "tee", "hoodie", "baker_apron", "baker_chef", "vet_coat", "shirt", "vest", "sweater"]
# 흰 가운처럼 하이라이트가 크림 배경과 거의 같은(거리 < t_bg) 옷 — 누끼에 에지 장벽을 켠다
PALE_OUTFITS = ("vet_coat",)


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


# ── 원본 처리 ─────────────────────────────────────────────────────────
def load_base(name, outfit_kind=None):
    p = os.path.join(RAW, name + ".png")
    raw_im = Image.open(p).convert("RGBA")
    # 크림 옷(멜빵 흰 줄무늬·후드 바지·티셔츠 반바지·조리복 넥타이)을 파먹지 않는 안전 누끼.
    # (remove_bg_legacy 는 바닥 그림자 규칙이 크림 옷 실루엣 가장자리를 빗살처럼 지웠다)
    # 흰 의사 가운(vet_coat)은 하이라이트가 배경색과 사실상 같아 소매·어깨가 파먹히므로
    # 윤곽 색 경사를 플러드 장벽으로 세운다.
    barrier = (1.0, 3.0) if outfit_kind in PALE_OUTFITS else None
    im = pa.remove_bg_character(raw_im, edge_barrier=barrier)
    im = pa.bbox_crop(im)
    im = pa.fit_resize(im, 400)
    return im  # RGBA 400px tall


def vet_coat_outfit(fg, rgb, h, sv, v, rg):
    """흰 의사 가운(vet_coat): 초록 옷이 없으므로 '흰 가운'을 의상(B) 가중치로 잡는다.

    안에 입은 민트 셔츠·베이지 바지·갈색 신발·머리·피부는 원래 색을 유지하도록 제외한다.
    가운 윤곽/하이라이트는 크림 배경과 거의 같은 색이지만 누끼 단계에서 에지 장벽으로
    지켜졌으므로, 여기서는 가슴·어깨에서 시작하는 큰 가운 덩어리(앞판 좌·우)만 고른다.
    (바지의 밝은 하이라이트 조각은 작고 아래쪽에 있어 걸러진다)
    """
    H, W = fg.shape
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    shirt = (h >= 80) & (h <= 170) & (sv >= 0.05) & (v >= 0.45)
    tan = (sv >= 0.20) & (v <= 0.92) & (h >= 12) & (h <= 52) & (r - b >= 22)
    warm = (h <= 48) | (h >= 342)
    haircand = fg & warm & (v <= 0.66) & (((sv >= 0.22) & (sv <= 0.72)) | ((sv > 0.72) & (v <= 0.50)))
    skinrough = fg & ((h <= 36) | (h >= 340)) & (rg >= 1.165) & (sv >= 0.16) & (sv <= 0.78) & (v >= 0.76)
    cand = (
        fg
        & ~shirt
        & ~tan
        & ~haircand
        & ~skinrough
        & (v >= 0.50)
        & (sv <= 0.20)
        & ((r - b) <= 26)
        & ((g - (r + b) / 2) <= 7)
    )
    outfit = np.zeros_like(cand)
    # 얇은 윤곽선(머리카락·바지 가장자리의 밝은 안티앨리어싱 링)이 가운과 이어져 한 덩어리가
    # 되지 않도록, 두꺼운 핵만 남긴 뒤(열기) 거기서부터 cand 안으로 다시 펀다.
    core = ndimage.binary_opening(cand, structure=disk(2))
    lab, n = ndimage.label(core, structure=np.ones((3, 3)))
    seed = np.zeros_like(cand)
    if n:
        sizes = ndimage.sum(core, lab, range(1, n + 1))
        for i, s in enumerate(sizes):
            if s < 900:
                continue
            ys, _xs = np.where(lab == i + 1)
            if ys.min() < 0.62 * H:  # 가슴·어깨에서 시작하는 가운 앞판 (바지·신발 조각 제외)
                seed |= lab == i + 1
    if seed.any():
        # cand 전체로 번식(propagation)시키면 긴 머리카락 윤곽 링·바지 밝은 조각까지 이어진다.
        # 핵 주변 3px 안의 cand만 다시 덮어 가운 테두리만 살린다.
        outfit = ndimage.binary_dilation(seed, structure=disk(3)) & (cand | seed)
    outfit = ndimage.binary_closing(outfit, structure=disk(3)) & fg & ~shirt & ~skinrough
    outfit = ndimage.binary_fill_holes(outfit) & fg & ~shirt & ~skinrough
    return outfit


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
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]

    # 1) 의상: 세이지 그린 계열 (어두운 안감도 포함) — 흰 의사 가운은 전용 규칙
    if outfit_kind == "vet_coat":
        outfit = vet_coat_outfit(fg, rgb, h, sv, v, rg)
    else:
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
    if outfit_kind == "vet_coat":
        # 가운의 밝은 윤곽 테두리까지 의상으로 — 단 민트 셔츠·베이지 바지 가장자리는 남긴다
        edge = ndimage.binary_dilation(outfit, structure=disk(2)) & fg & ~hair & ~skin
        edge &= ~((h >= 80) & (h <= 170) & (sv >= 0.05))
        edge &= ~((sv >= 0.20) & (h >= 12) & (h <= 52) & ((r - b) >= 22))
        outfit = outfit | edge
    else:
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


# ── 마스크 보정: 피부 구멍(하이라이트·그림자) 메우기 & 눈동자 분리 ──────
# 기본 segment() 의 피부 마스크는 밝고 따뜻한 핵심 픽셀만 잡아서
#   · 볼·코·이마의 밝은 하이라이트와 옅은 그림자 (sv/rg 문턱 밖)
#   · 눈꺼풀 테두리 (eye_zone 제거)
# 가 구멍으로 남는다. 피부색을 크림이 아닌 색으로 재칠하면 그 구멍만 원래 크림색으로 남아
# 얼룩덜룩해지고, 눈동자(짙은 갈색)는 머리카락으로 분류돼 머리색으로 재칠돼 버린다.
# → 얼굴 내부 구멍을 피부로 메우고, 눈(홍채·흰자·속눈썹)만 피부/머리에서 따로 떼어낸다.
def refine_masks(im, seg, face):
    arr = np.asarray(im).astype(np.float32)
    rgb = arr[..., :3]
    al = arr[..., 3] / 255.0
    fg = al > 0.35
    H, W = fg.shape
    h, sv, v = hsv_arrays(rgb)
    hair = seg["hair"].copy()
    skin = seg["skin"].copy()
    outfit = seg["outfit"].copy()
    yy, xx = np.mgrid[0:H, 0:W]

    # 1) 눈(홍채 + 흰자 + 속눈썹): 검출된 눈 bbox 바로 주변(±2px)에서만 찾는다
    #    (주변 머리카락을 눈으로 잘못 삼키지 않도록)
    eye_ball = np.zeros((H, W), dtype=bool)
    for e in face.get("eyes", []):
        cx, cy, x0, x1, y0, y1 = e[:6]
        ex0 = max(0, int(x0 - 2))
        ex1 = min(W - 1, int(x1 + 2))
        ey0 = max(0, int(y0 - 2))
        ey1 = min(H - 1, int(y1 + 2))
        box = (xx >= ex0) & (xx <= ex1) & (yy >= ey0) & (yy <= ey1)
        dark = v <= 0.72                     # 홍채·속눈썹·그림자 경계
        sclera = (sv <= 0.20) & (v >= 0.68)  # 흰자(피부 하이라이트보다 채도가 낮다)
        skinlike = (sv >= 0.215) & (v >= 0.80) & (rgb[..., 0] > rgb[..., 1])
        eye_ball |= box & fg & (dark | sclera) & ~skinlike
    eye_ball = ndimage.binary_opening(eye_ball, structure=np.ones((2, 2)))
    eye_ball = ndimage.binary_closing(eye_ball, structure=disk(1)) & fg
    eye_ball = ndimage.binary_dilation(eye_ball, structure=disk(1)) & fg
    hair &= ~eye_ball  # 눈동자는 머리색 재칠 대상에서 뺀다 (원래 짙은 갈색 유지)

    # 2) 피부: 얼굴 안쪽의 구멍(하이라이트·그림자·눈가 피부)을 메운다
    closed = ndimage.binary_closing(skin, structure=disk(2))
    filled = ndimage.binary_fill_holes(closed)
    skin2 = (filled | skin) & fg & ~hair & ~outfit & ~eye_ball
    shoe_line = int(0.855 * H)
    skin2[shoe_line:, :] = False
    return hair, skin2, outfit, eye_ball


def soft_masks(hair, skin, outfit):
    def soft(m, sigma=0.9):
        return np.clip(soft_blur(m.astype(np.float32), sigma), 0, 1)

    wh = soft(hair)
    wo = soft(outfit) * (1 - wh)
    ws = soft(skin) * (1 - wh) * (1 - wo)
    return wh, ws, wo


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
    """region 안을 source_mask(주변 피부 등) 색으로 부드럽게 채운다.
    region 밖의 원본 픽셀(눈썹·속눈썹·머리카락 같은 어두운 색)이 블러를 타고 안으로 새지 않도록
    기준 픽셀 밖은 먼저 가장 가까운 기준 픽셀 색으로 연장해 두고 번지게 한다."""
    known = source_mask & ~region
    if not known.any():
        return rgb
    ind = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
    out = rgb[ind[0], ind[1]].copy()
    out[known] = rgb[known]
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



def protect_ear_skin(canvas, mask, eyes, variant=""):
    """Transfer warm ear pixels mislabeled as hair, preserving the dark hair between ear and cheek."""
    if len(eyes) != 2:
        return mask
    e0, e1 = sorted(eyes, key=lambda eye: eye[0])
    span = (e1[0] - e0[0]) * S
    if span < 30:
        return mask

    rgba = np.asarray(canvas.convert("RGBA"))
    m = np.array(mask.convert("RGB"))
    r, g, b = np.moveaxis(rgba[..., :3].astype(np.float32), 2, 0)
    hair, skin, outfit = np.moveaxis(m, 2, 0)
    h, w = hair.shape
    yy, xx = np.ogrid[:h, :w]
    mx = (e0[0] + e1[0]) * S / 2
    my = (e0[1] + e1[1]) * S / 2
    dx = np.abs(xx - mx) / span
    dy = (yy - my) / span
    fg = rgba[..., 3] > 55

    cheek = fg & (skin >= 200) & (dx < .78) & (dy > .14) & (dy < .47)
    if cheek.sum() < 40:
        return mask
    red_ref, green_ref, _ = np.median(rgba[..., :3][cheek], axis=0)
    # Ears can be completely cut off from the face's G region by a strand of
    # hair, notably in bob/long styles. Seed from the real ear's skin color
    # inside a face-relative window instead of dilating the cheek through hair.
    window = (((dx - 1.12) / .28) ** 2 + ((dy - .15) / .38) ** 2 <= 1) & (dx < 1.29)
    colored = (r - g > 13) & (r - b > 27) & (g - b > 4) & (r - g < 98)
    base = window & fg & colored & (outfit < 100)
    solid = base & (r > max(157, red_ref * .74)) & (g > max(102, green_ref * .58))
    edge = base & (r > max(141, red_ref * .66)) & (g > max(84, green_ref * .49))
    detail = np.zeros((h, w), dtype=bool)
    if variant == "bob|overalls":
        # This framing has a far-side ear beyond the default window and in
        # shadow. Use an eye-relative oval confined to that visible lobe.
        detail_d = (((xx - mx) / span - 1.28) / .128) ** 2 + (dy / .25) ** 2
        detail = (detail_d <= 1) & fg & colored & (outfit < 100)
        solid |= detail & (r >= 149) & (g >= 99)
        edge |= detail & (r >= 137) & (g >= 85)
    labs, n = ndimage.label(solid, structure=np.ones((3, 3), dtype=bool))
    if not n:
        return mask
    areas = np.bincount(labs.ravel())
    # Start next to the face; pale outer highlights on a long lock are not ears.
    seeds = (labs > 0) & (areas[labs] >= 18) & ((dx < 1.20) | detail)
    ears = ndimage.binary_propagation(seeds, mask=edge)
    if not ears.any():
        return mask

    # Never desaturate neighboring hair: the feather is applied only to the
    # selected skin pixels, and the transferred weight keeps the old coverage.
    soft = ndimage.gaussian_filter(ears.astype(np.float32), .8, truncate=2.)
    inner_weight = np.broadcast_to(np.clip((1.29 - dx) / .055, 0, 1), (h, w)).copy()
    if variant == "bob|overalls":
        inner_weight[detail] = np.maximum(inner_weight[detail], np.clip((1 - detail_d[detail]) * 5, 0, 1))
    amount = np.where(ears, np.clip(soft * 1.2, 0, 1) * inner_weight, 0)
    carried = np.rint(hair.astype(np.float32) * amount).astype(np.uint8)
    m[..., 0] = hair - carried
    m[..., 1] = np.maximum(skin, carried)
    return Image.fromarray(m, "RGB")


# Small source-specific fixes for visible slivers partially covered by hair.
# Positions are in the final 480x680 frame, not raw image coordinates.
EXPOSED_EAR_DETAILS = {
    "bob|hoodie": [(165, 226, 6, 12), (340, 241, 10, 19)],
    "bob|tee": [(154, 239, 7, 17), (403, 240, 8, 17)],
    "long|hoodie": [(344, 226, 7, 13)],
    "ponytail|dress": [(123, 246, 8, 19), (339, 242, 10, 24)],
    "ponytail|hoodie": [(141, 225, 9, 26), (334, 234, 8, 17)],
    "ponytail|overalls": [(107, 229, 9, 25), (318, 235, 8, 21)],
    "ponytail|tee": [(87, 250, 8, 24), (316, 249, 8, 26)],
}


def protect_facial_features(canvas, mask, eyes, variant):
    """Keep iris, pupil and white neutral; remove residual hair weights from visible ears."""
    a = np.asarray(canvas.convert("RGBA"))
    m = np.array(mask.convert("RGB"))
    h, w = m.shape[:2]
    yy, xx = np.ogrid[:h, :w]
    r, g, b = np.moveaxis(a[..., :3].astype(np.int16), 2, 0)
    fg = a[..., 3] > 45
    warm_skin = fg & (r >= 158) & (g >= 109) & (r - g >= 10) & (r - g < 85) & (r - b >= 23)
    for cx, cy, rx, ry in EXPOSED_EAR_DETAILS.get(variant, ()):
        d = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
        amount = np.clip((1.03 - d) * 4.8, 0, 1) * warm_skin
        moved = np.rint(m[..., 0] * amount).astype(np.uint8)
        m[..., 0] -= moved
        m[..., 1] = np.maximum(m[..., 1], moved)

    protection = np.zeros((h, w), dtype=np.float32)
    for cx, cy, ew, eh in eyes:
        if ew <= 0 or eh <= 0:
            continue
        relative = ((xx - cx * S) / (ew * S * .62)) ** 2 + ((yy - cy * S) / (eh * S * .62)) ** 2
        # The central iris is unconditional; the outer rim must look like an
        # eyelash/iris or a whitish sclera, not surrounding warm eyelid skin.
        dark_eye = (r < 149) & (g < 129) & (b < 124)
        sclera = (r > 160) & (r - g < 29) & (g - b < 28)
        core = (relative < .63) | dark_eye | sclera
        weight = np.clip((1.08 - relative) / .29, 0, 1) * core * fg
        protection = np.maximum(protection, weight)
    # This pass is a hair-dye veto; keep the existing skin and cloth masks
    # so selecting a skin tone doesn't leave a hard, pale ellipse around the eye.
    m[..., 0] = np.rint(m[..., 0] * (1.0 - protection)).astype(np.uint8)
    return Image.fromarray(m, "RGB")


def _rgb_hsv_stats(cols):
    """cols: (N,3) 0..255 → 평균 픽셀의 (h, s, v)"""
    r, g, b = cols.mean(axis=0) / 255.0
    mx, mn = max(r, g, b), min(r, g, b)
    d = mx - mn
    if d == 0:
        return 0.0, 0.0, mx
    s = d / mx
    if mx == r:
        h = ((g - b) / d) % 6
    elif mx == g:
        h = ((b - r) / d) + 2
    else:
        h = ((r - g) / d) + 4
    return h * 60.0, s, mx


def fill_pale_hand_skin(canvas, mask):
    """손목의 아주 밝은 살구빛(피부)이 임계값 밖이어서 피부(G)·머리(R)·옷(B) 어디에도
    안 잡혀 원래 크림색으로 남는 작은 구멍을 피부 가중치로 채운다. (예: 단발 dress 왼손목)
    짧은 반바지·크림 소매도 같은 밝기지만 색조(h≈35~37)가 달라 제외된다."""
    rgba = np.asarray(canvas)
    m = np.array(mask.convert("RGB"))
    h, w = rgba.shape[:2]
    fg = rgba[..., 3] > 128
    yy, _xx = np.mgrid[0:h, 0:w]
    gap = fg & (m.max(axis=2) < 24) & (yy > int(0.53 * h))
    labels, n = ndimage.label(gap, structure=np.ones((3, 3)))
    fill = np.zeros((h, w), bool)
    rgb = rgba[..., :3].astype(np.float32)
    for i in range(1, n + 1):
        comp = labels == i
        size = int(comp.sum())
        if size < 20 or size > 800:
            continue
        hh, ss, vv = _rgb_hsv_stats(rgb[comp])
        if hh <= 31.0 and 0.17 <= ss <= 0.36 and vv >= 0.88:
            fill |= comp
    if not fill.any():
        return mask
    weight = ndimage.gaussian_filter(fill.astype(np.float32), sigma=0.8)
    weight = np.clip(weight * 1.25, 0, 1)
    m[..., 0] = np.rint(m[..., 0] * (1 - weight)).astype(np.uint8)
    m[..., 2] = np.rint(m[..., 2] * (1 - weight)).astype(np.uint8)
    m[..., 1] = np.maximum(m[..., 1], np.rint(weight * 255)).astype(np.uint8)
    return Image.fromarray(m, "RGB")


def normalize_eyebrows(canvas, mask, eyes):
    """눈썹은 머리카락과 같은 털 → 머리색을 칠할 때 좌우 눈썹이 같은 정도로 물들어야 한다.
    기존 마스크는 한쪽 눈썹만 R(머리)로 잡히고 반대쪽은 G(피부)로 덮여, 머리색을 바꾸면
    한쪽만 파랗고 다른 쪽은 갈색빛으로 남는 비대칭이 있었다. 눈 바로 위 타원 창에서
    따뜻한 눈썹 픽셀만 골라 R 가중치를 주고 G를 뺀다."""
    if not eyes:
        return mask
    a = np.asarray(canvas.convert("RGBA")).astype(np.float32)
    m = np.array(mask.convert("RGB"))
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    fg = a[..., 3] > 128
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    v = mx / 255.0
    sat = (mx - mn) / np.maximum(mx, 1.0)
    weight = np.zeros((h, w), np.float32)
    for cx, cy, ew, eh in eyes:
        if ew <= 0 or eh <= 0:
            continue
        X, Y, Wp, Hp = cx * S, cy * S, ew * S, eh * S
        top = Y - Hp / 2.0
        d = ((xx - (X + 0.02 * Wp)) / (0.80 * Wp)) ** 2 + ((yy - (top - 0.47 * Hp)) / (0.38 * Hp)) ** 2
        zone = (d <= 1.0) & fg
        warm = zone & ((r - g) >= 34) & ((g - b) >= 5) & (sat >= 0.30) & (v > 0.30) & (v <= 0.73)
        weight = np.maximum(weight, warm.astype(np.float32))
    if not weight.any():
        return mask
    soft = np.clip(ndimage.gaussian_filter(weight, sigma=0.55) * 1.3, 0, 1)
    m[..., 0] = np.maximum(m[..., 0], np.rint(soft * 255).astype(np.uint8))
    m[..., 1] = np.where(soft > 0.3, 0, m[..., 1]).astype(np.uint8)
    m[..., 2] = np.where(soft > 0.3, 0, m[..., 2]).astype(np.uint8)
    return Image.fromarray(m, "RGB")


def fix_bob_neck_bleed(canvas, mask, eyes, mouth=None):
    """단발: 턱 아래 목 그늘이 머리(R)로 잡혀 머리색을 바꾸면 목이 파래지고,
    반대로 흰 칼라 그늘에는 G(피부)가 번져 피부색을 바꾸면 칼라에 얼굴색 얼룩이 진다.
    턱·칼라 띠에서 따뜻도가 낮은(피부가 아닌) 픽셀의 G를 걷어낸다."""
    if not eyes:
        return mask
    e0, e1 = sorted(eyes, key=lambda e: e[0])
    ecx = (e0[0] + e1[0]) / 2.0 * S
    if mouth:
        mcx, mcy, mw, mh = mouth[:4]
        y0 = (mcy + 1.35 * mh) * S
        y1 = (mcy + 3.4 * mh) * S
    else:
        y0 = (e0[1] + 42.0) * S
        y1 = (e0[1] + 66.0) * S
        mcx = ecx / S
    a = np.asarray(canvas.convert("RGBA")).astype(np.float32)
    m = np.array(mask.convert("RGB"))
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    fg = a[..., 3] > 128
    band = fg & (yy > y0) & (yy < y1) & (np.abs(xx - mcx * S) < S * 34)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    v = mx / 255.0
    not_skin = band & (m[..., 1] > 0) & ((r - g) < 34) & (v >= 0.55)
    m[..., 1][not_skin] = 0
    return Image.fromarray(m, "RGB")


def fix_baker_apron_masks(canvas, mask):
    """제빵사 앞치마: ① 앞치마와 소매 사이 그늘 주름이 머리(R)로 잡혀 머리색을 바꾸면
    소매·앞치마 가장자리에 파란 줄이 생긴다 → 그늘 주름(밝은 갈색)을 옷(B)으로 옮긴다.
    ② 주머니 속 나무 숟가락이 옷(B)에 들어가 옷 색을 바꾸면 숟가락까지 물든다 → 빼낸다."""
    a = np.asarray(canvas.convert("RGBA")).astype(np.float32)
    m = np.array(mask.convert("RGB"))
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    fg = a[..., 3] > 128
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    v = mx / 255.0
    sat = (mx - mn) / np.maximum(mx, 1.0)
    fabric = m[..., 2] > 100
    band = ndimage.binary_dilation(fabric, structure=disk(14))
    crease = band & fg & (m[..., 0] > 4) & ((r - g) <= 36) & (sat <= 0.44) & (v >= 0.30) & ((g - b) <= 44)
    if crease.any():
        moved = np.rint(m[..., 0].astype(np.float32) * crease).astype(np.uint8)
        m[..., 0] = m[..., 0] - moved
        m[..., 2] = np.maximum(m[..., 2], moved)
    # 주머니 속 나무 숟가락(따뜻한 목재색) — 옷·머리 가중치 제거
    pocket = fg & (np.abs(xx - w * 0.5) < w * 0.22) & (yy > h * 0.575) & (yy < h * 0.69)
    wood = pocket & ((r - g) >= 20) & ((g - b) >= 14) & (r > 135) & (r < 240) & (v > 0.45) & (sat >= 0.2) & ((m[..., 1] < 100))
    if wood.any():
        m[..., 2][wood] = 0
        m[..., 0][wood] = 0
    return Image.fromarray(m, "RGB")


def fix_collar_bleed(canvas, mask, mouth):
    """턱 아래 흰 칼라 그늘이 머리카락(R)으로 잡혀 머리색을 바꾸면 칼라 일부가 머리색으로
    물든다 (예: 양갈래 dress·hoodie 의 오른쪽 칼라 날개). 턱~칼라 띠에서 창빛이 덜 배지만
    밝은 크림 픽셀의 R(머리) 가중치를 걷어낸다."""
    if not mouth:
        return mask
    mcx, mcy, mw, mh = mouth[:4]
    a = np.asarray(canvas.convert("RGBA")).astype(np.float32)
    m = np.array(mask.convert("RGB"))
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    fg = a[..., 3] > 128
    band = fg & (yy > (mcy + 0.45 * mh) * S) & (yy < (mcy + 2.9 * mh) * S) & (np.abs(xx - mcx * S) < S * 30)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    v = mx / 255.0
    sat = (mx - mn) / np.maximum(mx, 1.0)
    # 창백한 크림 픽셀과 그늘진 크림(밤색보람 덜한 갈색빛) 모두 포함 — 진한 밤색 머리카락(r-g>36)은 유지
    pale = band & (m[..., 0] > 0) & ((r - g) <= 36) & (sat <= 0.42)
    m[..., 0][pale] = 0
    return Image.fromarray(m, "RGB")


def finish_frame_masks(canvas, mask, hair_kind, outfit_kind, eyes=(), mouth=None):
    """Apply the same finishing pass to fresh frames or the checked-in PNGs."""
    m = np.array(mask.convert("RGB"))
    canvas = pa.finish_character_matte(canvas, hair_kind, m)
    rgba = np.asarray(canvas)
    h, w = rgba.shape[:2]
    yy, xx = np.ogrid[:h, :w]
    x, y = xx / w, yy / h
    fg = rgba[..., 3] > 32
    r, g, b = np.moveaxis(rgba[..., :3].astype(np.int16), 2, 0)
    hair, skin, fabric = np.moveaxis(m, 2, 0)
    head = y < .579
    neck_window = (outfit_kind == "overalls") & (abs(x - .5) < .129) & (y > .442) & (y < .526)
    # The long-haired variants have genuine dark hair right behind the collar.
    # Select only cream/mint textile pixels there, never the dark hair by location alone.
    collar = neck_window & (skin < 105) & (g > 113) & (r - g < 17)
    short_neck = neck_window & (hair_kind == "short") & (abs(x - .5) < .099) & (hair > 28)
    neck_skin = short_neck & (r > 112) & (r - g >= 24) & (r - b >= 40)
    neck_fabric = short_neck & ~neck_skin & (g > 96) & (r - g < 20) & (g - b >= 9)
    skin[neck_skin] = np.maximum(skin[neck_skin], hair[neck_skin])
    fabric[neck_fabric] = np.maximum(fabric[neck_fabric], hair[neck_fabric])
    collar |= neck_skin | neck_fabric
    towel = (outfit_kind == "baker_apron") & (abs(x - .5) > .125) & (y > .597) & (y < .817) & (skin < 110)
    protected = collar | towel | (skin > 181) | (fabric > 168) | ~fg
    core = (hair > 127) & ~protected
    original = (hair > 9) & ~protected
    if hair_kind == "short":
        # Ear/nape browns must be close to a real hair edge; don't absorb the eye/face.
        short_sides = (abs(x - .5) > .148) & (y > .262) & (y < .457)
        nape = short_sides & (r - g > 22) & (r - b > 39) & (g < 127) & (skin < 100)
        repair = nape & ndimage.binary_dilation(core, iterations=3) & ~protected
        # Fill only enclosed gaps above the eyebrow line.
        closed = ndimage.binary_closing(core, structure=disk(2))
        holes = ndimage.binary_fill_holes(closed) & ~core & (y < .293) & fg & ~protected
        labels, n = ndimage.label(holes)
        if n:
            count = np.bincount(labels.ravel())
            holes &= (count[labels] <= 360)
        core |= repair | holes
        original |= repair | holes
    # 1–2 output pixels of edge feather, bounded by the foreground and
    # existing material assignments. Preserve fine interior details.
    smooth = ndimage.gaussian_filter(core.astype(np.float32), sigma=.9, truncate=2.)
    edge = ndimage.binary_dilation(original, iterations=1) & head & ~protected
    strength = hair.astype(np.float32) / 255
    strength[edge] = .35 * strength[edge] + .65 * smooth[edge]
    strength[core & (smooth >= .86)] = np.maximum(strength[core & (smooth >= .86)], .9)
    if hair_kind == "short":
        strength[repair | holes] = np.maximum(strength[repair | holes], smooth[repair | holes])
    strength[collar | towel | ~fg] = 0
    m[..., 0] = np.rint(strength * 255).astype(np.uint8)
    m[rgba[..., 3] == 0] = 0
    variant = f"{hair_kind}|{outfit_kind}"
    skin_mask = protect_ear_skin(canvas, Image.fromarray(m, "RGB"), eyes, variant)
    skin_mask = protect_facial_features(canvas, skin_mask, eyes, variant)
    skin_mask = fill_pale_hand_skin(canvas, skin_mask)
    skin_mask = normalize_eyebrows(canvas, skin_mask, eyes)
    skin_mask = fix_collar_bleed(canvas, skin_mask, mouth)
    if hair_kind == "bob":
        skin_mask = fix_bob_neck_bleed(canvas, skin_mask, eyes, mouth)
    if outfit_kind == "baker_apron":
        skin_mask = fix_baker_apron_masks(canvas, skin_mask)
    return canvas, skin_mask


def trim_lower_lip_matte(im):
    """Keep the mouth cavity and lips; feather the shadow baked below the lip."""
    rgba = np.array(im.convert("RGBA"))
    h, w = rgba.shape[:2]
    y = np.linspace(0, 1, h)[:, None]
    x = np.abs(np.linspace(-1, 1, w)[None, :])
    # Outer boundary measured on the existing open-smile art; the corners
    # rise, while the center of the lower lip reaches about 82% of the image.
    lower_edge = .821 - .61 * x ** 2.48
    taper = np.clip((lower_edge + .033 - y) / .066, 0, 1)
    rgba[..., 3] = np.minimum(rgba[..., 3], np.rint(taper * 255).astype(np.uint8))
    return Image.fromarray(rgba, "RGBA")


def finish_smile_matte(im):
    """Soften the pale/cool padding below the lip without changing the mouth interior."""
    arr = np.array(im.convert("RGBA"))
    h, w = arr.shape[:2]
    yy = np.arange(h)[:, None] / h
    r, g, b = np.moveaxis(arr[..., :3].astype(np.float32), 2, 0)
    # Preserve saturated lip and teeth; only lighten the outer skin-colored fringe.
    warmth = r - g
    fringe = np.clip((39 - warmth) / 24, 0, 1) * np.clip((yy - .63) / .32, 0, 1)
    a = arr[..., 3].astype(np.float32)
    arr[..., 3] = np.rint(a * (1 - .83 * fringe)).astype(np.uint8)
    arr[..., 2] = np.rint(np.clip(b - fringe * 7, 0, 255)).astype(np.uint8)
    return trim_lower_lip_matte(Image.fromarray(arr, "RGBA"))


def build_base(debug=False):
    meta = {}
    refs = {"skin": [], "hair": [], "fabric": []}
    for hair in HAIRS:
        for outfit in OUTFITS:
            name = f"char-{hair}-{outfit}"
            im = load_base(name, outfit)
            W, H = im.size
            wh0, ws0, wo0, seg = segment(im, outfit)
            face = detect_face(im, seg)
            # 얼굴 좌표(meta)는 원래 검출 결과 그대로 두고, 재칠 마스크만 보정한다
            hair_r, skin_r, outfit_r, _eye_ball = refine_masks(im, seg, face)
            wh, ws, wo = soft_masks(hair_r, skin_r, outfit_r)
            arr = np.asarray(im).astype(np.float32)
            rgb = arr[..., :3]
            al = arr[..., 3].astype(np.float32) / 255.0
            fg = al > 0.35

            # 마스크 기준값 (색 재칠 기준 HSL)
            # vet_coat(흰 가운)은 밝기·색 계열이 달라 기준에서 빼 기존 30종의 색 재칠 결과를 그대로 둔다.
            for key, wmask, sat_min in ([] if outfit in PALE_OUTFITS else [("skin", ws, 0.0), ("hair", wh, 0.0), ("fabric", wo, 0.0)]):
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

            # 인페인팅 (깨끗한 피부 픽셀만 소스로 — 눈썹·속눈썹 가장자리 색이 섞여 들어가지 않게)
            near_edge = (
                ndimage.binary_dilation(hair_r, structure=disk(2))
                | ndimage.binary_dilation(_eye_ball, structure=disk(2))
                | ndimage.binary_dilation(outfit_r, structure=disk(1))
            )
            lum_im = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
            sk_core = (ws > 0.85) & ~near_edge & ~patch_e & ~patch_m
            valid_lum = lum_im[sk_core]
            # 눈썹·속눈썹처럼 아주 어두운 색만 빼고 주변 피부의 명암·블러시를 그대로 이어받게 한다
            # (패치가 주변보다 밝거나 어둡게 떠 보이지 않도록)
            thr = float(np.percentile(valid_lum, 3)) if valid_lum.size else 0.0
            src_mask = sk_core & (lum_im > thr)
            inp_e = rgb.copy()
            if patch_e.any():
                inp_e = inpaint_region(rgb, patch_e, src_mask)
            inp_m = rgb.copy()
            if patch_m.any():
                inp_m = inpaint_region(rgb, patch_m, src_mask)

            # 캔버스 저장
            canvas, x0, y0, nw, nh = place_base_canvas(im)

            def weight_canvas(wmask):
                wim = Image.fromarray((np.clip(wmask, 0, 1) * 255).astype(np.uint8), "L").resize((nw, nh), Image.BILINEAR)
                full = Image.new("L", (FW, FH), 0)
                full.paste(wim, (x0, y0))
                return np.asarray(full).astype(np.float32) / 255.0

            whc, wsc, woc = weight_canvas(wh), weight_canvas(ws), weight_canvas(wo)
            mask_rgb = np.dstack([whc, wsc, woc, np.ones_like(whc)])
            mask = Image.fromarray((np.clip(mask_rgb, 0, 1) * 255).astype(np.uint8), "RGBA").convert("RGB")
            canvas, mask = finish_frame_masks(canvas, mask, hair, outfit, geo["eyes"], geo.get("mouth"))
            canvas.save(os.path.join(OUT, f"{name}.png"), "PNG", optimize=True)
            mask.save(os.path.join(OUT, f"{name}.mask.png"), "PNG", optimize=True)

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
def _acc_bg(arr):
    ring = np.concatenate([
        arr[:8, :, :].reshape(-1, 3), arr[-8:, :, :].reshape(-1, 3),
        arr[:, :8, :].reshape(-1, 3), arr[:, -8:, :].reshape(-1, 3),
    ])
    bg = np.median(ring, axis=0)
    return bg, bg / max(1e-6, float(np.linalg.norm(bg)))


def _acc_resid(arr):
    """배경색 축(밝기 방향)에서 벗어난 정도. 스튜디오 그림자(같은 색의 어두운 그늘)는 작게 나온다."""
    bg, bgn = _acc_bg(arr)
    lum = arr @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    bg_lum = float(bg @ np.array([0.299, 0.587, 0.114], dtype=np.float32))
    resid = np.sqrt(((arr - ((arr @ bgn)[..., None] * bgn)) ** 2).sum(axis=2))
    return resid, lum, bg_lum


def _defringe_ex(im, skip=None):
    """가장자리 반투명 픽셀 RGB를 가장 가까운 불투명 색으로 바꿔 배경 헤일로 제거 (skip 마스크는 제외)."""
    arr = np.asarray(im.convert("RGBA")).astype(np.uint8).copy()
    a = arr[..., 3]
    solid = a > 232
    if solid.all() or not solid.any():
        return im
    ind = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    nearest = arr[ind[0], ind[1]]
    soft = (a <= 232) & (a > 0)
    if skip is not None:
        soft &= ~skip
    arr[soft, :3] = nearest[soft, :3]
    return Image.fromarray(arr, "RGBA")


def _crop_alpha_box(im, pad=2, thr=16):
    a = np.asarray(im.getchannel("A"))
    ys, xs = np.where(a > thr)
    x0, y0 = max(0, int(xs.min()) - pad), max(0, int(ys.min()) - pad)
    x1, y1 = min(im.width, int(xs.max()) + 1 + pad), min(im.height, int(ys.max()) + 1 + pad)
    return im.crop((x0, y0, x1, y1))


def cutout_ramp(im, t0, t1, fill_holes_max=1200):
    """깨끗한 단색 스튜디오 배경(초록·크림)용: resid 소프트 램프."""
    rgb = im.convert("RGB")
    arr = np.asarray(rgb).astype(np.float32)
    resid, lum, bg_lum = _acc_resid(arr)
    alpha = np.clip((resid - t0) / max(1e-3, t1 - t0), 0, 1)
    hard = alpha > 0.3
    lab, n = ndimage.label(hard)
    if n > 1:
        sizes = ndimage.sum(hard, lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= max(60, sizes.max() * 0.02)])
        alpha = alpha * ndimage.binary_dilation(keep, structure=disk(1))
    inv = alpha < 0.3
    lab2, n2 = ndimage.label(inv)
    if n2 > 1:
        sizes = ndimage.sum(inv, lab2, range(1, n2 + 1))
        border = set(np.unique(lab2[0])) | set(np.unique(lab2[-1])) | set(np.unique(lab2[:, 0])) | set(np.unique(lab2[:, -1]))
        for i, s in enumerate(sizes):
            if (i + 1) not in border and s <= fill_holes_max:
                alpha = np.where(lab2 == i + 1, 1.0, alpha)
    out = rgb.convert("RGBA")
    out.putalpha(Image.fromarray((np.clip(alpha, 0, 1) * 255).astype(np.uint8), "L"))
    return out, None


def cutout_core(im, t_core=26, dark_frac=0.55, keep_frac=0.05, t_edge0=10, t_edge1=26, lens_alpha=None):
    """그림자 여파가 큰 배경용: 확실한 물체(고 resid)만 코어로 잡고 테두리만 소프트하게.
    안경은 렌즈 안쪽(낮은 resid의 유리)을 코어 구멍으로 채워 lens_alpha 반투명 유리를 만든다."""
    rgb = im.convert("RGB")
    arr = np.asarray(rgb).astype(np.float32)
    resid, lum, bg_lum = _acc_resid(arr)
    core = (resid > t_core) | (lum < bg_lum * dark_frac)
    core = ndimage.binary_opening(core, structure=np.ones((3, 3)))
    lab, n = ndimage.label(core)
    if n > 1:
        sizes = ndimage.sum(core, lab, range(1, n + 1))
        core = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= sizes.max() * keep_frac])
    filled = ndimage.binary_fill_holes(core)
    holes = filled & ~core
    lens = holes if lens_alpha is not None else np.zeros_like(core)
    solid = core if lens_alpha is not None else filled
    alpha = solid.astype(np.float32)
    band = solid & ~ndimage.binary_erosion(solid, iterations=2)
    alpha[band] = np.clip((resid[band] - t_edge0) / max(1e-3, t_edge1 - t_edge0), 0.15, 1)
    grow = ndimage.binary_dilation(solid, structure=disk(1)) & ~solid
    alpha[grow] = np.clip((resid[grow] - t_edge0) / max(1e-3, t_edge1 - t_edge0), 0, 0.5)
    if lens_alpha is not None:
        alpha[lens] = lens_alpha
    out = rgb.convert("RGBA")
    out.putalpha(Image.fromarray((np.clip(alpha, 0, 1) * 255).astype(np.uint8), "L"))
    return out, lens


def cutout_gradient(im, T=22.0, sigma=1.2, colored_t=26, erase=0, fill_holes_max=1200):
    """바닥에 닿은 부드러운 그림자가 물체와 붙어 있는 사진용 (머리핀).
    그림자·배경은 경계 기울기가 약해 테두리에서 멈추는 경사 기반 플러드로 배경을 뺀 뒤,
    색이 있는 물체 픽셀(resid/잎/어두운 금속)만 남긴다."""
    rgb = im.convert("RGB")
    arr = np.asarray(rgb).astype(np.float32)
    H, W = arr.shape[:2]
    resid, lum, bg_lum = _acc_resid(arr)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    leaf = (g > r + 1) & (g > b + 8)
    blur = np.stack([ndimage.gaussian_filter(arr[..., c], sigma) for c in range(3)], -1)
    gx = np.zeros((H, W), np.float32)
    gy = np.zeros((H, W), np.float32)
    for c in range(3):
        gx += ndimage.sobel(blur[..., c], axis=1) ** 2
        gy += ndimage.sobel(blur[..., c], axis=0) ** 2
    gmag = np.sqrt(gx + gy)
    lab, _n = ndimage.label(gmag < T)
    border = set(np.unique(lab[0])) | set(np.unique(lab[-1])) | set(np.unique(lab[:, 0])) | set(np.unique(lab[:, -1]))
    border.discard(0)
    obj = ~np.isin(lab, list(border))
    obj = ndimage.binary_opening(obj, structure=np.ones((3, 3)))
    lab2, n2 = ndimage.label(obj)
    if n2 > 1:
        sizes = ndimage.sum(obj, lab2, range(1, n2 + 1))
        obj = np.isin(lab2, [i + 1 for i, s in enumerate(sizes) if s >= sizes.max() * 0.01])
    colored = (resid > colored_t) | leaf | (lum < bg_lum * 0.45)
    core = obj & colored
    core = ndimage.binary_closing(core, structure=np.ones((3, 3)))
    inv = ~core
    lab3, n3 = ndimage.label(inv)
    if n3 > 1:
        sizes = ndimage.sum(inv, lab3, range(1, n3 + 1))
        border3 = set(np.unique(lab3[0])) | set(np.unique(lab3[-1])) | set(np.unique(lab3[:, 0])) | set(np.unique(lab3[:, -1]))
        for i, s in enumerate(sizes):
            if (i + 1) not in border3 and s <= fill_holes_max:
                core = np.where(lab3 == i + 1, True, core)
    if erase > 0:
        core = ndimage.binary_erosion(core, iterations=erase)
    soft = ndimage.gaussian_filter(core.astype(np.float32), 1.0)
    alpha = np.clip((soft - 0.18) / 0.64, 0, 1)
    out = rgb.convert("RGBA")
    out.putalpha(Image.fromarray((np.clip(alpha, 0, 1) * 255).astype(np.uint8), "L"))
    return out, None


def build_bag_strap(src_rgba):
    """작은 가방 전용 끈 레이어(acc-bag-strap.png) — 원본 스프라이트의 짧은 끈 스텁 색·질감을
    그대로 이어 어깨까지 길게 닿는 크로스백 끈 밴드를 만든다. (런타임이 회전·클리핑해 그린다)"""
    arr = np.asarray(src_rgba.convert("RGBA")).astype(np.float32)
    H, W = arr.shape[:2]
    p0 = np.array([12.0, 12.0])
    p1 = np.array([186.0, 330.0])
    d = p1 - p0
    u = d / float(np.linalg.norm(d))
    perp = np.array([-u[1], u[0]])
    OFF = 4.0   # 스텁 중심선의 수직 보정
    half = 18.0
    prof = []
    for s in np.arange(-half, half + 0.01, 0.5):
        cols = []
        for t in np.linspace(0.15, 0.85, 28):
            c = p0 + d * t + perp * (s + OFF)
            x, y = int(round(c[0])), int(round(c[1]))
            if 0 <= x < W and 0 <= y < H and arr[y, x, 3] > 200:
                cols.append(arr[y, x, :3])
        prof.append(np.median(np.array(cols), axis=0) if len(cols) > 3 else None)
    BW, BH = 640, 44
    band = np.zeros((BH, BW, 4), dtype=np.float32)
    rng = np.random.default_rng(7)
    noise = rng.normal(0.0, 1.6, (BH, BW)).astype(np.float32)
    for yi in range(BH):
        s = (yi - (BH - 1) / 2) / ((BH - 1) / 2) * half
        idx = int(np.clip(round((s + half) / 0.5), 0, len(prof) - 1))
        base = prof[idx]
        if base is None:
            base = np.array([160.0, 110.0, 78.0])
        edge = float(np.clip((half - abs(s)) / 2.5, 0, 1))
        for xi in range(BW):
            shade = 1.0 + 0.035 * np.sin(xi / 23.0)
            band[yi, xi, :3] = np.clip(base * shade + noise[yi, xi], 0, 255)
            band[yi, xi, 3] = edge * 255
    xs = np.arange(BW)
    band[..., 3] *= np.clip(np.minimum(xs, BW - 1 - xs) / 6.0, 0, 1)[None, :]
    return Image.fromarray(band.clip(0, 255).astype(np.uint8), "RGBA")


def build_acc():
    # (추출 방식, 인자) — 배경색과 그림자 여파에 맞춰 자산별로 고른다
    RECIPES = {
        "baker_hat": (cutout_ramp, dict(t0=6, t1=16)),      # 초록 배경 · 깨끗한 흰 모자
        "beret": (cutout_ramp, dict(t0=5, t1=14)),          # 크림 배경 · 분홍 베레모
        "bag": (cutout_ramp, dict(t0=8, t1=18)),            # 초록 배경 · 갈색 가방
        "hairpin": (cutout_gradient, dict(T=22.0, colored_t=26, fill_holes_max=1200)),  # 크림 배경 + 붙은 그림자
        "glasses": (cutout_core, dict(t_core=26, keep_frac=0.05, lens_alpha=0.24)),     # 갈색 테 + 반투명 유리 렌즈
        # 2단계 직업 소품 3종 — 단색 스튜디오 배경(파우더 블루/세이지 그린)
        "flower_crown": (cutout_ramp, dict(t0=12, t1=26)),  # 파우더 블루 배경 · 꽃 화관
        "stethoscope": (cutout_ramp, dict(t0=6, t1=16)),    # 세이지 그린 배경 · 청진기
        "ribbon_brooch": (cutout_ramp, dict(t0=6, t1=16)),  # 세이지 그린 배경 · 리본 브로치 (패션디자이너 Lv.5)
    }
    for aid in ["baker_hat", "beret", "hairpin", "glasses", "bag", "flower_crown", "stethoscope", "ribbon_brooch"]:
        raw_name = f"cp-acc-{aid}"
        p = os.path.join(RAW, raw_name + ".png")
        src = Image.open(p).convert("RGBA")
        fn, kw = RECIPES[aid]
        out, lens = fn(src, **kw)
        out = _defringe_ex(out, skip=lens if lens is not None else None)
        out = _crop_alpha_box(out, pad=2)
        if aid == "bag":
            # 크로스백 끈은 런타임 레이어(acc-bag-strap.png)로 어깨까지 새로 그린다.
            # 원본의 짧은 끈 스텁은 잘라내고 가방 본체만 남긴다.
            strap = build_bag_strap(out)
            strap.save(os.path.join(OUT, "acc-bag-strap.png"), "PNG", optimize=True)
            print("acc bag strap", strap.size)
            arr = np.array(out.convert("RGBA"))
            hh, ww = arr.shape[:2]
            yy, xx = np.mgrid[0:hh, 0:ww]
            cut = (yy < int(0.513 * hh)) | (xx < int(0.336 * ww))
            arr[..., 3][cut] = 0
            out = _crop_alpha_box(Image.fromarray(arr, "RGBA"), pad=2)
        out.save(os.path.join(OUT, f"acc-{aid}.png"), "PNG", optimize=True)
        print("acc", aid, out.size)
    # 가방 주머니 중심의 스프라이트 내 상대 위치 (런타임 배치용)
    bag = Image.open(os.path.join(OUT, "acc-bag.png")).convert("RGBA")
    arr = np.asarray(bag.getchannel("A")) > 40
    bh, bw = arr.shape
    lower = arr.copy()
    lower[: int(bh * 0.5), :] = False
    ys, xs = np.where(lower)
    print("BAG_POUCH_FRAC", round(float(xs.mean()) / bw, 4), round(float(ys.mean()) / bh, 4))


def build_acc_group():
    """소품 스프라이트만 다시 만든다 (원본·레시피 그대로)."""
    build_acc()


# ── 표정 오버레이 (웃는 호 눈 / 활짝 웃는 입) ────────────────────────
def build_expr():
    # cp-eyes 2×2: TL round, TR happy(웃는 호), BL sparkle, BR sleepy
    sheet = pa.remove_bg_legacy(Image.open(os.path.join(RAW, "cp-eyes.png")).convert("RGBA"))
    cells = bp.split_cells_raw(sheet, 2, 2)
    happy = cells[1]
    # TR 칸에는 웃는 호(⌒ ⌒) 위에 별도의 갈색 눈썹 2개가 함께 들어 있다.
    # 모든 통짜 인형에 이미 자기 눈썹이 있으므로, 아래쪽의 짙은 호 2개만 골라 남긴다.
    harr = np.asarray(happy).astype(np.float32)
    al = harr[..., 3] / 255.0
    hh, sv, v = hsv_arrays(harr[..., :3])
    fg = al > 0.25
    lab, n = ndimage.label(fg, structure=np.ones((3, 3)))
    keep = np.zeros_like(fg)
    for i in range(1, n + 1):
        ys, xs = np.where(lab == i)
        if len(xs) < 1200:
            continue
        cy = float(ys.mean())
        w_ = int(xs.max() - xs.min() + 1)
        h_ = int(ys.max() - ys.min() + 1)
        # 눈썹은 위쪽(y≈204~246, 밝은 테라코타), 호 눈은 아래쪽(y≥286, 짙은 갈색)
        if cy >= 260 and w_ >= 1.3 * h_ and float(v[ys, xs].mean()) <= 0.62:
            keep |= lab == i
    if not keep.any():
        raise RuntimeError("happy eye arcs not found in cp-eyes TR cell")
    win = ndimage.binary_dilation(keep, structure=disk(1))
    a2 = harr.copy()
    a2[..., 3] = np.where(win, harr[..., 3], 0.0)
    # 가장자리 반투명 노이즈 정리: 호 주변만 남기고 얇은 번짐 제거
    a2[..., 3] = np.clip(a2[..., 3] * 1.05, 0, 255)
    ys, xs = np.where(a2[..., 3] > 24)
    pad = 2
    box = (max(0, xs.min() - pad), max(0, ys.min() - pad), min(happy.width, xs.max() + 1 + pad), min(happy.height, ys.max() + 1 + pad))
    happy2 = Image.fromarray(a2.clip(0, 255).astype(np.uint8), "RGBA").crop(box)
    happy2.save(os.path.join(OUT, "expr-eyes-happy.png"), "PNG", optimize=True)
    print("expr eyes happy", happy2.size)

    # cp-mouths 2×2: TL smile, TR open(활짝), BL cat, BR grin
    ms = pa.remove_bg_legacy(Image.open(os.path.join(RAW, "cp-mouths.png")).convert("RGBA"))
    mc = bp.split_cells_raw(ms, 2, 2)
    for idx, key in [(1, "open"), (2, "cat")]:
        m = bp.crop_alpha(pa.remove_bg_legacy(mc[idx]), pad=2)
        if key == "open":
            m = finish_smile_matte(m)
        m.save(os.path.join(OUT, f"expr-mouth-{key}.png"), "PNG", optimize=True)
        print("expr mouth", key, m.size)


def main():
    if DEBUG and "--debug" in sys.argv:
        build_base(debug=True)
        return
    if "--acc" in sys.argv:
        build_acc()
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
