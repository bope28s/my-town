#!/usr/bin/env python3
"""라운드10-2차 — 남자아이 헤어 3종 · 복장 3종 원본(asset-src/raw) 보완 스크립트.

배경: 새 헤어 3종(buzz·side·curly) × 복장 10종, 기존 헤어 5종 × 새 복장 3종(shirt·vest·sweater)
총 45장의 원본이 필요하다. `scripts/gen_char_v2.py` 의 `boyhairs`/`boyoutfits` 그룹으로
`images` CLI 생성(12s/장)을 시작했으나, 생성 도중 당일 사용량 한도(usage credits)가
소진되어 18장(char-buzz-전체 10 · char-side-기존 복장 7 · char-short-shirt)만 AI 생성됐다.
남은 27장은 같은 파이프라인에 넣을 수 있도록 다음 두 방법으로 채운다.

  1) curly(곱슬머리) 헤어 — AI 원본이 한 장도 없다. `char-side-dress`(눈썹이 보이는 남자아이
     얼굴) 위에 같은 붓·같은 체스트넛 팔레트의 소프트 클레이 컬 로브(구슬처럼 서로 얹힌
     곱슬 컬)를 절차적으로 그려 `char-curly-dress` 원본을 만든다.
     (얼굴 열림 영역은 눈썹 위까지 뚫린 슈퍼타원 — 앞머리가 눈썹을 덮지 않게)
  2) 머리+몸통 합성 — 같은 계열 복장 원본(char-buzz-{outfit})에서 몸통을 가져와,
     다른 헤어 원본(char-{hair}-dress)의 머리(얼굴·헤어)와 두 눈 중심·눈 폭을 기준으로
     정렬해 이어 붙인다. 턱 아래에서 부드럽게 섞고, 턱 아래로 내려오는 긴 머리카락은
     머리 쪽을 위에 그린다. 결과는 크림 배경 RGB(864×1152 계열과 같은 정규 높이 400)로 저장.

이미 있는 원본은 건드리지 않는다 (FORCE=1 이면 다시 만든다).

사용: python3 scripts/round10_step2_assets.py [review]
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import build_char_v2 as b  # noqa: E402

RAW = os.path.join(ROOT, "asset-src", "raw")
CREAM = np.array((248, 242, 230), dtype=np.float32)
FORCE = os.environ.get("FORCE") == "1"

EXISTING_HAIRS = ["bob", "short", "ponytail", "bun", "long"]
BOY_OUTFITS = ["shirt", "vest", "sweater"]
ALL_OUTFITS = ["dress", "overalls", "tee", "hoodie", "baker_apron", "baker_chef", "vet_coat", "shirt", "vest", "sweater"]


def _save_padded(img, out_path):
    """빌드 파이프라인(load_base: bbox_crop 3% 여백 → fit_resize 400)이 기존 35종과 같은
    정규 크기(400 기준 377px 인형)로 맞춰지도록, 3% 여백을 크림 배경으로 둘러 저장한다."""
    W, H = img.size
    pad = int(round(max(W, H) * 0.03))
    bg = Image.new("RGB", (W + pad * 2, H + pad * 2), tuple(int(v) for v in CREAM))
    bg.paste(img, (pad, pad))
    bg.save(out_path)
    return bg


# ── 1) 곱슬머리 원본 (절차적 소프트 클레이 컬) ──────────────────────────
def _blend_sphere(img, cx, cy, r, base, rng, clip_mask, light=(-0.42, -0.55, 0.72)):
    """소프트 클레이 컬 하나(구체 음영 + 나선 곱슬 결)를 float RGB 캔버스에 그린다."""
    H, W = img.shape[:2]
    pad = r * 1.05
    x0, x1 = max(0, int(np.floor(cx - pad))), min(W, int(np.ceil(cx + pad)))
    y0, y1 = max(0, int(np.floor(cy - pad))), min(H, int(np.ceil(cy + pad)))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    dx = (xx - cx) / r
    dy = (yy - cy) / r
    d2 = dx * dx + dy * dy
    inside = (d2 < 1.0) & clip_mask[y0:y1, x0:x1]
    if not inside.any():
        return
    dz = np.sqrt(np.clip(1 - d2, 0, 1))
    L = np.array(light, dtype=np.float32)
    L /= np.linalg.norm(L)
    diff = np.clip(dx * L[0] + dy * L[1] + dz * L[2], 0, 1)
    shade = (0.60 + 0.58 * diff) * (1 - np.clip(1 - dz, 0, 1) ** 2.2 * 0.38)
    # 나선 곱슬 결 — 동그란 공이 아니라 말린 머리 한 가닥처럼 보이게
    rho = np.sqrt(np.clip(d2, 0, 1))
    theta = np.arctan2(dy, dx)
    spiral = np.sin(2.0 * theta + 7.5 * rho + rng.uniform(0, 6.28))
    shade = shade * (1.0 + 0.085 * spiral * np.clip(rho * 1.6, 0, 1))
    col = base[None, None, :] * shade[..., None] * (1.0 + rng.uniform(-0.06, 0.06))
    spec = np.clip(diff, 0, 1) ** 14 * 0.16
    col = col + spec[..., None] * np.array([255, 244, 226], dtype=np.float32)[None, None, :]
    a = np.where(inside, np.clip((1.0 - rho) * r * 1.25, 0, 1), 0.0)
    sub = img[y0:y1, x0:x1]
    for c in range(3):
        sub[..., c] = sub[..., c] * (1 - a) + col[..., c] * a


def synth_curly_dress(out_path, seed=5):
    """char-side-dress 얼굴 위에 곱슬 컬 구름을 그린 char-curly-dress 원본을 만든다."""
    im = b.load_base("char-side-dress", "dress")
    W, H = im.size
    wh, ws, wo, seg = b.segment(im, "dress")
    face = b.detect_face(im, seg)
    e0, e1 = sorted(face["eyes"], key=lambda e: e[0])
    cx, cy = (e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2
    span = e1[0] - e0[0]
    arr = np.asarray(im).astype(np.float32)
    alpha = arr[..., 3:4] / 255.0
    canvas = arr[..., :3] * alpha + CREAM[None, None, :] * (1 - alpha)
    hp = arr[..., :3][seg["hair"] & (arr[..., 3] > 100)]
    base = np.percentile(hp, 72, axis=0).astype(np.float32) * 1.05

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # 머리 구름 영역 D (얼굴보다 조금 넓은 타원) − 얼굴 열림 F (눈썹 위까지 뚫린 슈퍼타원)
    D = (((xx - cx) / (1.10 * span)) ** 2 + ((yy - (cy - 0.55 * span)) / (1.12 * span)) ** 2) < 1.0
    F = (np.abs((xx - cx) / (0.86 * span)) ** 3.2 + np.abs((yy - (cy + 0.30 * span)) / (0.84 * span)) ** 3.2) < 1.0
    domain = D & ~F
    F2 = (
        np.abs((xx - cx) / (0.86 * span + 0.03 * span)) ** 3.2
        + np.abs((yy - (cy + 0.30 * span)) / (0.84 * span + 0.03 * span)) ** 3.2
    ) < 1.0

    rng = np.random.default_rng(seed)
    r = 0.27 * span
    lobes = []
    # 가장자리 컬 — 도메인 경계를 따라 일정 간격으로 조금 안쪽에 앉혀 실루엣이 물결치게
    boundary = domain & ~ndimage.binary_erosion(domain, iterations=2)
    bys, bxs = np.where(boundary)
    gy, gx = np.gradient(ndimage.gaussian_filter(domain.astype(np.float32), 6))
    chosen = []
    min_d2 = (r * 0.72) ** 2
    for i in rng.permutation(len(bys)):
        x, y = float(bxs[i]), float(bys[i])
        if any((px - x) ** 2 + (py - y) ** 2 < min_d2 for (px, py) in chosen):
            continue
        chosen.append((x, y))
        k = (min(H - 1, int(y)), min(W - 1, int(x)))
        dx, dy = gx[k], gy[k]
        n = float(np.hypot(dx, dy)) + 1e-6
        lobes.append((x + dx / n * r * 0.30, y + dy / n * r * 0.30, r * rng.uniform(0.92, 1.12)))
    # 속 컬 — 육각 격자
    spacing = r * 0.78
    row_h = spacing * 0.866
    y0, y1 = cy - 1.85 * span, cy + 0.75 * span
    j = 0
    while y0 + j * row_h < y1:
        y = y0 + j * row_h
        off = spacing / 2 if j % 2 else 0
        i = int((-1.35 * span - off) / spacing)
        while off + i * spacing < 1.35 * span:
            x = cx + off + i * spacing
            xi, yi = int(round(x)), int(round(y))
            if 0 <= xi < W and 0 <= yi < H and domain[yi, xi]:
                lobes.append((x + rng.uniform(-1.5, 1.5), y + rng.uniform(-1.5, 1.5), r * rng.uniform(0.9, 1.1)))
            i += 1
        j += 1
    lobes = [t for t in lobes if not F2[int(np.clip(t[1], 0, H - 1)), int(np.clip(t[0], 0, W - 1))]]
    rng.shuffle(lobes)
    lobes.sort(key=lambda t: t[1] + rng.uniform(-r * 0.9, r * 0.9))
    clip = ~F2
    for (x, y, rr) in lobes:
        _blend_sphere(canvas, x, y, rr, base, rng, clip)

    out = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), "RGB")
    _save_padded(out, out_path)
    print(f"curly-dress: {out.size} -> padded raw written")
    return out


# ── 2) 머리 + 몸통 합성 ────────────────────────────────────────────────
def _eye_geo(im, outfit):
    wh, ws, wo, seg = b.segment(im, outfit)
    face = b.detect_face(im, seg)
    eyes = face["eyes"]
    if len(eyes) != 2:
        raise RuntimeError(f"eyes={len(eyes)}")
    e0, e1 = sorted(eyes, key=lambda e: e[0])
    mid = np.array([(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2])
    return mid, (e1[0] - e0[0]), seg


def compose_char(head_name, head_outfit, body_name, body_outfit, out_path):
    """머리 원본(head)의 머리·얼굴과 몸통 원본(body)의 몸통을 눈 중심·눈 폭으로 정렬해 합성한다."""
    A = b.load_base(head_name, head_outfit)
    B = b.load_base(body_name, body_outfit)
    W, H = A.size
    midA, spanA, segA = _eye_geo(A, head_outfit)
    midB, spanB, segB = _eye_geo(B, body_outfit)

    # 턱 아래(얼굴 피부 폭이 목 폭으로 좁아지는 첫 줄)
    skin = segA["skin"]
    xc = midA[0]
    x0, x1 = int(xc - 0.75 * spanA), int(xc + 0.75 * spanA)
    y_jaw = None
    for y in range(int(midA[1] + 0.35 * spanA), min(H, int(midA[1] + 1.6 * spanA))):
        xs = np.where(skin[y, max(0, x0): min(skin.shape[1], x1)])[0]
        if len(xs) and (xs.max() - xs.min() + 1) < 0.52 * spanA:
            y_jaw = y
            break
    if y_jaw is None:
        y_jaw = int(midA[1] + spanA)

    # 몸통을 머리 쪽 눈 폭·위치에 맞춰 등비 확대/이동
    s = spanA / spanB
    a = 1.0 / s
    c = midB[0] - midA[0] / s
    f = midB[1] - midA[1] / s
    B_al = B.transform((W, H), Image.AFFINE, (a, 0, c, 0, a, f), resample=Image.BICUBIC)
    Bn = np.asarray(B_al).astype(np.float32) / 255.0
    An = np.asarray(A).astype(np.float32) / 255.0

    blend = max(3.0, 0.06 * spanA)
    yy = np.arange(H, dtype=np.float32)[:, None]
    w_head = np.clip((y_jaw + blend - yy) / (2 * blend), 0, 1)
    hairA = segA["hair"].astype(np.float32) * (yy >= y_jaw - blend * 0.5)
    w = np.maximum(w_head, np.clip(hairA, 0, 1))
    # 몸통 쪽 머리는 턱 위에서 지운다 (턱 띠에서만 부드럽게 섞음)
    Bn[..., 3] *= np.clip((yy - (y_jaw - blend)) / (2 * blend), 0, 1)
    # 몸통이 없는 곳(넓은 머리카락 옆 빈 배경)에서는 머리 쪽을 그대로 불투명하게 — 머리 영역 한정
    in_head = (yy < y_jaw + blend).astype(np.float32)
    w = np.maximum(w, (1 - np.clip(Bn[..., 3] * 3, 0, 1)) * in_head)

    aA = An[..., 3:4] * w[..., None]
    aB = Bn[..., 3:4]
    out_a = aA + aB * (1 - aA)
    prem = An[..., :3] * aA + Bn[..., :3] * aB * (1 - aA)
    rgb = np.where(out_a > 1e-5, prem / np.maximum(out_a, 1e-5), 0)
    al = out_a[..., 0]
    comp = rgb * al[..., None] + (CREAM / 255.0)[None, None, :] * (1 - al[..., None])
    img = Image.fromarray(np.clip(comp * 255, 0, 255).astype(np.uint8), "RGB")
    _save_padded(img, out_path)
    return img


def main():
    review = "review" in sys.argv
    os.makedirs(RAW, exist_ok=True)

    curly_path = os.path.join(RAW, "char-curly-dress.png")
    if FORCE or not os.path.exists(curly_path):
        synth_curly_dress(curly_path)

    # (헤어, 복장) → (머리 원본, 몸통 원본 복장)
    jobs = []
    for o in ALL_OUTFITS:
        if o != "dress":
            jobs.append(("curly", "curly-dress", "dress", "buzz", o))
    for o in BOY_OUTFITS:
        jobs.append(("side", "side-dress", "dress", "buzz", o))
        for h in EXISTING_HAIRS:
            if h == "short" and o == "shirt":
                continue  # char-short-shirt 는 AI 원본이 이미 있다
            jobs.append((h, f"{h}-dress", "dress", "buzz", o))

    made = 0
    for hair, head_name, head_outfit, body_hair, o in jobs:
        out_path = os.path.join(RAW, f"char-{hair}-{o}.png")
        if not FORCE and os.path.exists(out_path):
            continue
        compose_char(f"char-{head_name}", head_outfit, f"char-{body_hair}-{o}", o, out_path)
        made += 1
        print(f"composed char-{hair}-{o}")
    print(f"done: composed {made}, skipped {len(jobs) - made}")

    if review:
        names = [f"char-{h}-{o}" for h in ["bob", "short", "ponytail", "bun", "long", "buzz", "side", "curly"] for o in ALL_OUTFITS]
        cell = 200
        cols, rows = 10, 8
        sheet = Image.new("RGB", (cols * cell, rows * cell), (248, 242, 230))
        for i, n in enumerate(names):
            im = Image.open(os.path.join(RAW, n + ".png")).convert("RGB")
            im.thumbnail((cell, cell), Image.LANCZOS)
            x = (i % cols) * cell + (cell - im.width) // 2
            y = (i // cols) * cell + (cell - im.height) // 2
            sheet.paste(im, (x, y))
        rp = os.path.join(ROOT, "tmp-qa", "compose-proto", "_all80.png")
        os.makedirs(os.path.dirname(rp), exist_ok=True)
        sheet.save(rp)
        print("review sheet", rp)


if __name__ == "__main__":
    main()
