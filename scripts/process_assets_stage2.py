#!/usr/bin/env python3
"""Process stage 2 raw images (florist / vet / fashion) into optimized game assets.

Reuses the v2 soft-3D cutout pipeline (cream studio background removal) from process_assets.py.

Run: python3 scripts/process_assets_stage2.py [buildings|furniture|florist|vet|fashion|stages]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from process_assets import remove_bg, save_png, save_jpg, src, OUT, RAW, border_bg_color  # noqa: E402


def raw_exists(key):
    return os.path.exists(os.path.join(RAW, key + '.png'))


def remove_bg_flat(im, t_main=34):
    """Flood-fill cutout for a flat solid studio backdrop without a cast shadow.

    The pale cream assets (cream wrap paper, cream gift tags, cream dress) were lost when the
    handler shadow heuristic treated their pale surfaces as shadow. Their raws are regenerated
    on a flat, shadow-free dark charcoal backdrop so only distance-to-backdrop decides the matte.
    """
    rgb = im.convert('RGB')
    arr = np.asarray(rgb).astype(np.float32)
    bg = border_bg_color(arr)
    dist = np.sqrt(((arr - bg) ** 2).sum(axis=2))
    cand = dist < t_main
    labels, _n = ndimage.label(cand)
    border = (
        set(np.unique(labels[0, :]))
        | set(np.unique(labels[-1, :]))
        | set(np.unique(labels[:, 0]))
        | set(np.unique(labels[:, -1]))
    )
    border.discard(0)
    bg_mask = np.isin(labels, list(border))
    fg = ~bg_mask
    fg = ndimage.binary_opening(fg, iterations=1)
    labels2, n2 = ndimage.label(fg)
    if n2 > 1:
        sizes = ndimage.sum(fg, labels2, range(1, n2 + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= max(60, sizes.max() * 0.01)}
        fg = np.isin(labels2, list(keep))
    alpha = (fg * 255).astype(np.float32)
    alpha_img = Image.fromarray(alpha.astype(np.uint8), mode='L')
    eroded = alpha_img.filter(ImageFilter.MinFilter(3))
    alpha_img = Image.blend(eroded, alpha_img, 0.55)
    alpha_img = alpha_img.filter(ImageFilter.GaussianBlur(0.8))
    alpha_img = alpha_img.point(lambda v: 0 if v < 12 else (255 if v > 243 else int(v)))
    out = rgb.convert('RGBA')
    out.putalpha(alpha_img)
    return out


def remove_bg_tight(im, t=8):
    """매우 빽빽한 배경 거리 임계값(t)으로 테두리부터만 플러드필하는 누끼.

    크림/흰색이 배경과 거의 같은 파스텔 도구(체온계·붕대·연고·물그릇·찜질팩 등)는 배경 거리·그림자
    모델이 물체 안쪽까지 침투해 구멍을 낸다. 배경 색과의 거리가 아주 작은 픽셀만 배경으로 보고,
    작은 미세 조각(그라데이션 잡음)은 버리고 안쪽 구멍은 채워 물체를 온전히 남긴다.
    대신 바닥 그림자는 함께 남는다(연한 크림색)."""
    rgb = im.convert('RGB')
    arr = np.asarray(rgb).astype(np.float32)
    bg = border_bg_color(arr)
    dist = np.sqrt(((arr - bg) ** 2).sum(axis=2))
    cand = dist < t
    labels, _n = ndimage.label(cand)
    border = (
        set(np.unique(labels[0, :]))
        | set(np.unique(labels[-1, :]))
        | set(np.unique(labels[:, 0]))
        | set(np.unique(labels[:, -1]))
    )
    border.discard(0)
    fg = ~np.isin(labels, list(border))
    fg = ndimage.binary_opening(fg, iterations=1)
    lab2, n2 = ndimage.label(fg)
    if n2 > 1:
        sizes = ndimage.sum(fg, lab2, range(1, n2 + 1))
        keep = {i + 1 for i, sz in enumerate(sizes) if sz >= sizes.max() * 0.15}
        fg = np.isin(lab2, list(keep))
    fg = ndimage.binary_fill_holes(fg)
    alpha_img = Image.fromarray((fg * 255).astype(np.uint8), mode='L')
    alpha_img = alpha_img.filter(ImageFilter.GaussianBlur(0.7))
    alpha_img = alpha_img.point(lambda v: 0 if v < 16 else (255 if v > 240 else int(v)))
    out = rgb.convert('RGBA')
    out.putalpha(alpha_img)
    return out


def flood_from_border(cand):
    """테두리(가장자리)에서 이어진 후보 영역만 True — 물체 안쪽에 갇힌 영역은 건드리지 않는다."""
    lab, _n = ndimage.label(cand)
    border = set(np.unique(np.r_[lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]]))
    border.discard(0)
    return np.isin(lab, list(border))


def cut_flat_strict(im, d_main=26.0, chroma_max=5.0, d_core=5.0, min_speck=40, erode=1, sigma=0.8, glow_r=0.0):
    """평평한 중성 회색 스튜디오 배경 위 3D 클레이 에셋 전용 누끼 — 테두리 플러드필만 쓴다.

    remove_bg_flat(t_main≈24~26)은 배경색과의 단순 거리만 보기 때문에, 실루엣·안쪽의 회색빛
    어두운 그늘이 배경으로 새어 파먹힌다(별냥이 턱밑·목 그림자, 쿠션 밑단 그늘, 파란 마카롱 옆 그늘).
    여기서는 플러드필 후보를 '중성에 가까운 픽셀(채도 < chroma_max)' 또는 '거의 배경색(d_core)'으로
    제한해 색기가 도는 그늘(라벤더·청록 등)은 배경으로 뚫리지 않게 막는다.
    glow_r > 0 이면 밝은 따뜻한 발광 참 주변 glow_r px 안의 빛무리는 배경 후보로 허용한다(글로우 헤일로 제거).
    테두리는 코어를 erode px 깎은 뒤 가우시안 소프트 알파 + 경계 디프린지(안쪽 불투명 색으로 바꿔치기).
    """
    rgb = im.convert("RGB")
    arr = np.asarray(rgb).astype(np.float32)
    ring = np.concatenate(
        [arr[:8].reshape(-1, 3), arr[-8:].reshape(-1, 3), arr[:, :8].reshape(-1, 3), arr[:, -8:].reshape(-1, 3)]
    )
    bg = np.median(ring, axis=0)
    dist = np.sqrt(((arr - bg) ** 2).sum(axis=2))
    chroma = arr.max(axis=2) - arr.min(axis=2)
    near_glow = np.zeros(dist.shape, bool)
    if glow_r > 0:
        R, G, B = arr[..., 0], arr[..., 1], arr[..., 2]
        glow = (R > 225) & (G > 140) & (B < 150) & ((R - B) > 70)
        glab, gn = ndimage.label(glow)
        if gn:
            gs = ndimage.sum(glow, glab, range(1, gn + 1))
            big = [i + 1 for i, s in enumerate(gs) if s >= 300]
            if big:
                near_glow = ndimage.distance_transform_edt(~np.isin(glab, big)) <= glow_r
    cand = ((dist < d_main) & ((chroma < chroma_max) | near_glow)) | (dist < d_core)
    fg = ~flood_from_border(cand)
    # 배경 잡음 잔점 제거
    lab, n = ndimage.label(fg)
    if n > 1:
        sizes = ndimage.sum(fg, lab, range(1, n + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= max(min_speck, sizes.max() * 0.002)}
        fg = np.isin(lab, list(keep))
    core = ndimage.binary_erosion(fg, iterations=erode) if erode > 0 else fg
    soft = ndimage.gaussian_filter(core.astype(np.float32), sigma)
    alpha = np.clip((soft - 0.35) / 0.5, 0, 1)
    alpha[alpha < 0.03] = 0
    _d, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    out_rgb = arr.copy()
    edge = (alpha > 0) & (~core)
    out_rgb[edge] = arr[iy[edge], ix[edge]]
    out_rgb[alpha == 0] = 0
    out = np.dstack([np.clip(out_rgb, 0, 255), alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def premult_resize(im, size):
    """알파 프리멀티플라이 리샘플 — 투명 픽셀의 RGB가 가장자리로 새지 않게."""
    a = np.asarray(im.convert("RGBA")).astype(np.float32) / 255.0
    a[..., :3] *= a[..., 3:4]
    pre = Image.fromarray(np.clip(a * 255.0, 0, 255).astype(np.uint8), "RGBA").resize(size, Image.LANCZOS)
    out = np.asarray(pre).astype(np.float32) / 255.0
    out[..., :3] = np.where(out[..., 3:4] > 1e-4, out[..., :3] / np.maximum(out[..., 3:4], 1e-4), 0)
    return Image.fromarray(np.clip(out * 255.0, 0, 255).astype(np.uint8), "RGBA")


def grid_cells(im, cols, rows):
    w, h = im.size
    cw, ch = w // cols, h // rows
    cells = []
    for r in range(rows):
        for c in range(cols):
            x0, x1 = c * cw, (c + 1) * cw if c < cols - 1 else w
            y0, y1 = r * ch, (r + 1) * ch if r < rows - 1 else h
            cells.append(im.crop((x0, y0, x1, y1)))
    return cells


def cut_sheet(key, cols, rows, ids, subdir, prefix, max_dim, t_main=28, t_shadow=92, method='bg', flat_t=34,
              profile=None, pale=(), tight=()):
    """Cut a grid sheet into cells. Items listed in `pale` are matted with the conservative
    keep_pale profile (no flat-shadow bypass) because their smooth white surface is matte-identical
    to the backdrop; the rest use the normal profile."""
    if not raw_exists(key):
        print("skip missing", key)
        return
    if method == 'flat':
        im = remove_bg_flat(src(key), t_main=flat_t)
    elif method == 'tight':
        im = remove_bg_tight(src(key), t=flat_t)
    else:
        im = remove_bg(src(key), profile=profile)
        im_pale = remove_bg(src(key), profile='keep_pale') if pale else None
    cells = grid_cells(im, cols, rows)
    cells_pale = grid_cells(im_pale, cols, rows) if pale else None
    cells_tight = grid_cells(remove_bg_tight(src(key), t=flat_t), cols, rows) if tight else None
    for idx, (cell, item_id) in enumerate(zip(cells, ids)):
        if cells_tight is not None and item_id in tight:
            cell = cells_tight[idx]
        elif cells_pale is not None and item_id in pale:
            cell = cells_pale[idx]
        save_png(cell, os.path.join(OUT, subdir, f"{prefix}{item_id}.png"), max_dim)


def remove_bg_building(im, t_sure=8.0, t_cand=17.0, t_edge=1.9, lstd_max=2.2):
    """건물 v2 원본 전용 누끼 — 비네트 있는 크림 스튜디오 배경을 3차 곡면으로 추정해 배경·바닥 그림자만 지운다.

    기본 remove_bg(그림자 모델 포함)는 크림/흰 벽면을 그림자로 착각해 벽을 파먹었고(온실 유리틀·크림 벽),
    단순 거리 임계 플러드필은 반대로 크림 벽의 밝은 하이라이트를 배경과 함께 남겼다.
    - 테두리 링 픽셀로 배경색을 채널별 3차 곡면으로 맞춰 비네트까지 흡수(dist).
    - 배경 후보: dist < t_sure 는 항상, dist < t_cand 는 색 경사가 약할 때(gm <= t_edge)만.
    - 바닥의 부드러운 그림자(smooth_shadow)는 색이 배경의 어두운 쪽 광선 위(proj<1.02, resid<22)면서
      질감이 거의 없는(lstd < lstd_max) 픽셀만 통과시킨다. 벽·유리틀·돌밑판은 질감이 있어 보호된다.
    """
    rgb = im.convert('RGB')
    arr = np.asarray(rgb).astype(np.float32)
    H, W = arr.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xn = (xx - W / 2) / (W / 2)
    yn = (yy - H / 2) / (H / 2)
    ring = np.zeros((H, W), bool)
    ring[:8] = True
    ring[-8:] = True
    ring[:, :8] = True
    ring[:, -8:] = True
    med = np.median(arr[ring], axis=0)
    sel = ring & (np.sqrt(((arr - med) ** 2).sum(2)) < 30)
    terms = [np.ones_like(xn), xn, yn, xn ** 2, xn * yn, yn ** 2, xn ** 3, xn ** 2 * yn, xn * yn ** 2, yn ** 3]
    A = np.stack([t[sel] for t in terms], axis=1)
    bg_model = np.zeros_like(arr)
    for c in range(3):
        coef = np.linalg.lstsq(A, arr[sel][:, c], rcond=None)[0]
        bg_model[:, :, c] = sum(coef[i] * terms[i] for i in range(len(terms)))
    dist = np.sqrt(((arr - bg_model) ** 2).sum(2))
    sm = ndimage.gaussian_filter(arr, (1.1, 1.1, 0))
    gm = np.sqrt((np.gradient(sm, axis=1) ** 2).sum(2) + (np.gradient(sm, axis=0) ** 2).sum(2))
    lum = arr @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    hp = lum - ndimage.gaussian_filter(lum, 3.0)
    lstd = np.sqrt(np.maximum(0.0, ndimage.uniform_filter(hp * hp, 5) - ndimage.uniform_filter(hp, 5) ** 2))
    proj = (arr * bg_model).sum(2) / np.maximum(1.0, (bg_model ** 2).sum(2))
    resid = np.sqrt(np.maximum(0.0, (arr ** 2).sum(2) - proj ** 2 * (bg_model ** 2).sum(2)))
    mx = arr.max(2)
    mn = arr.min(2)
    sat = (mx - mn) / np.maximum(1, mx)
    shadowlike = (proj > 0.68) & (proj < 1.02) & (resid < 22) & (sat < 0.27) & (dist < 130)
    barrier = gm > t_edge
    smooth_shadow = shadowlike & (lstd < lstd_max)
    passable = (dist < t_sure) | ((dist < t_cand) & ~barrier) | smooth_shadow
    labels, _n = ndimage.label(passable)
    border = (
        set(np.unique(labels[0, :]))
        | set(np.unique(labels[-1, :]))
        | set(np.unique(labels[:, 0]))
        | set(np.unique(labels[:, -1]))
    )
    border.discard(0)
    bg_mask = np.isin(labels, list(border))
    fg = ~bg_mask
    fg = ndimage.binary_opening(fg, iterations=1)
    labels2, n2 = ndimage.label(fg)
    if n2 > 1:
        sizes = ndimage.sum(fg, labels2, range(1, n2 + 1))
        keep = {i + 1 for i, s in enumerate(sizes) if s >= max(60, sizes.max() * 0.01)}
        fg = np.isin(labels2, list(keep))
    alpha = (fg * 255).astype(np.float32)
    alpha_img = Image.fromarray(alpha.astype(np.uint8), mode='L')
    eroded = alpha_img.filter(ImageFilter.MinFilter(3))
    alpha_img = Image.blend(eroded, alpha_img, 0.55)
    alpha_img = alpha_img.filter(ImageFilter.GaussianBlur(0.8))
    alpha_img = alpha_img.point(lambda v: 0 if v < 12 else (255 if v > 243 else int(v)))
    out = rgb.convert('RGBA')
    out.putalpha(alpha_img)
    return out


def build_buildings():
    # v2(2026-12-23): 꽃집=유리 온실 · 동물병원=아치 클리닉 · 부티크=2층 망사르드 살롱 — 형태가 서로 다른 건물 3종.
    # 원본은 building-*-v2.png 우선, 없으면 예전 building-*.png 로 떨어진다.
    for legacy, name in [("building-florist", "shop-florist"), ("building-vet", "shop-vet"), ("building-fashion", "shop-fashion")]:
        if raw_exists(legacy + "-v2"):
            save_png(remove_bg_building(src(legacy + "-v2")), os.path.join(OUT, "img", f"{name}.png"), 560)
        elif raw_exists(legacy):
            save_png(remove_bg(src(legacy)), os.path.join(OUT, "img", f"{name}.png"), 560)


def build_furniture():
    SHEETS = {
        "shop-iso-florist": ["florist_table", "flower_display", "watering_can", "blossom_stand"],
        "shop-iso-vet": ["exam_table", "medicine_shelf", "pet_bed", "cat_tree"],
        "shop-iso-fashion": ["sewing_table", "outfit_display", "mannequin", "wall_mirror"],
    }
    for sheet, ids in SHEETS.items():
        if not raw_exists(sheet):
            print("skip missing", sheet)
            continue
        im = remove_bg(src(sheet))
        for cell, item_id in zip(grid_cells(im, 2, 2), ids):
            save_png(cell, os.path.join(OUT, "furniture", f"{item_id}.png"), 300)


def build_florist():
    cut_sheet("florist-flowers", 2, 2, ["rose", "tulip", "sunflower", "daisy"], "florist", "flower-", 260)
    cut_sheet("florist-leaves", 2, 2, ["green", "silver", "heart", "wilted"], "florist", "leaf-", 240)
    # wraps: dark charcoal flat raw (pale wrapping paper survived the cutout)
    cut_sheet("florist-wraps", 2, 2, ["cream", "pink", "mint", "sky"], "florist", "wrap-", 300, method='flat')
    cut_sheet("florist-ribbons", 2, 2, ["pink", "sage", "butter", "lavender"], "florist", "ribbon-", 180)
    cut_sheet("florist-cards", 3, 1, ["heart", "star", "flower"], "florist", "card-", 180)
    cut_sheet("florist-pots", 2, 1, ["terracotta", "sage"], "florist", "pot-", 260)


def build_vet():
    cut_sheet("vet-animals", 3, 1, ["dog", "cat", "rabbit"], "vet", "animal-", 280)
    # 흰 거즈 붕대·크림 뚜껑·연한 물그릇은 배경과 색이 거의 같아 배경 거리·그림자 모델이 물체 안쪽까지 파먹는다
    # → 아주 빽빽한 임계값(t=8) 테두리 플러드필로 물체를 온전히 살린다 (바닥 그림자는 연하게 함께 남음)
    cut_sheet("vet-tools", 3, 2, ["thermometer", "bandage", "snack", "ointment", "water_bowl", "warm_pack"], "vet", "tool-", 170,
              method='tight', flat_t=8)
    cut_sheet("vet-clues", 3, 2, ["fever", "paw", "tummy", "ear", "thirsty", "tired"], "vet", "clue-", 160)
    cut_sheet("vet-cards", 2, 2, ["heart", "star", "paw", "rainbow"], "vet", "card-", 340)


def build_fashion():
    # bases: medium gray flat raw, no cast shadow — the pale mint tee and cream dress lost shaded
    # edges to the cream-backdrop shadow heuristic, so use the flat cutout here too
    cut_sheet("fashion-bases", 2, 2, ["dress", "tee", "jacket", "hat"], "fashion", "base-", 420, method='flat', flat_t=14)
    # white pearl beads are texture-free and background-coloured: 아주 빽빽한 임계값(t=8) 테두리 누끼로 구슬을 온전히 살린다
    cut_sheet("fashion-decos", 3, 2, ["ribbon", "button", "star", "flower", "heart", "pearl"], "fashion", "deco-", 150,
              tight=("pearl",), flat_t=8)


def build_stages():
    for key, name in [("stage-florist", "stage-florist"), ("stage-vet", "stage-vet"), ("stage-fashion", "stage-fashion")]:
        raw = os.path.join(RAW, key + ".png")
        if not os.path.exists(raw):
            print("skip missing", key)
            continue
        save_jpg(src(key), os.path.join(OUT, "img", f"{name}.jpg"), quality=82)


if __name__ == "__main__":
    groups = sys.argv[1:] or ["buildings", "furniture", "florist", "vet", "fashion", "stages"]
    if "buildings" in groups:
        build_buildings()
    if "furniture" in groups:
        build_furniture()
    if "florist" in groups:
        build_florist()
    if "vet" in groups:
        build_vet()
    if "fashion" in groups:
        build_fashion()
    if "stages" in groups:
        build_stages()
    print("done")
