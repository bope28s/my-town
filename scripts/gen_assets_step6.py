#!/usr/bin/env python3
"""v3 6단계 — 예술가(아뜰리에/화실) 에셋 원본 생성 스크립트 (images CLI).

asset-src/raw/ 아래에 소프트 3D 점토·미니어처 톤 원본을 만든다.
 - building-artist : 예술가 화실 건물 외관 (크림 배경 → 누끼)
 - shop-iso-artist : 화실 가구 2×2 아이소메트릭 시트 (이젤 · 물감 진열대 · 그림 작업대 · 물감 수레)
 - artist-stamps   : 미니게임 스탬프 3종 (별 · 나뭇잎 · 반짝이) 3×1 시트
 - room-artist     : 화실 실내 배경 (빈 방 셸, 1005×655 로 맞춰 저장)
 - stage-artist    : 미니게임 무대 배경 (작업대)

실행: python3 scripts/gen_assets_step6.py [building|furniture|stamps|room|stage ...]
존재하는 원본은 FORCE=1 이 아니면 건너뛴다.
"""
import os
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
RAW = os.path.join(ROOT, "asset-src", "raw")
os.makedirs(RAW, exist_ok=True)

STYLE = (
    "soft 3D clay and felt miniature diorama style, cozy storybook palette of cream #FAF5EA, "
    "sage green #A8BCA1, wood tan #D6B99B, dusty rose #E8B6B5, deep brown #554B45, soft warm "
    "studio lighting, matte handmade clay texture, chunky rounded shapes, clean simple forms, no outlines"
)
TOY = (
    "soft matte clay miniature toy, chunky rounded 3D storybook toy, matte powdery clay texture, "
    "no shine, no gloss, pastel desaturated colors, cozy cream #FAF5EA sage #A8BCA1 wood #D6B99B "
    "dusty rose #E8B6B5 palette with a few warm butter-yellow and terracotta accents, soft warm studio "
    "lighting, no outlines"
)
ISO = " (2:1 isometric game object view)"

BUILDING_HEAD = (
    "A single charming tiny storybook shop building, soft 3D clay miniature diorama, cozy palette of cream #FAF5EA, "
    "sage green #A8BCA1, wood tan #D6B99B, dusty rose #E8B6B5 and deep brown #554B45, warm soft studio lighting, "
    "handmade matte clay texture, chunky rounded shapes, clean simple forms, no outlines. Front three-quarter view "
    "seen slightly from above (same angle as a toy dollhouse shop), cream plaster walls with warm wooden timber "
    "framing, a pitched tiled roof with a small brick chimney, a striped cream-and-pastel fabric awning, a big "
    "display window at the front-right side, an arched wooden front door on the front-left side, a plain BLANK "
    "hanging wooden signboard with no text mounted above the front door, a little stone step at the door, soft "
    "green bushes and small pastel flowers around the base. Entire building fully visible with margin, isolated on "
    "a flat solid warm cream background (#FAF5EA), soft contact shadow only under the building, no people, no "
    "animals, no text, no letters, no labels."
)

SHEET_HEAD = (
    "A clean sprite sheet of four separate soft 3D miniature objects arranged in a 2x2 grid (top-left, top-right, "
    "bottom-left, bottom-right), each object centered in its quadrant with generous empty space around it, nothing "
    "overlapping or touching the middle lines. Every object is drawn in the same exact 2:1 isometric game view, "
    "aligned to a 2:1 isometric floor diamond (camera elevated 30 degrees, we see the front-left and front-right "
    "sides, consistent scale, consistent lighting), no ground shadow, " + STYLE + ", isolated on a flat solid "
    "medium neutral gray background (#8E8E8E), no text, no labels, no people. "
)

P = {}

# ── 화실 건물 외관 ─────────────────────────────────────────────────────
P["building-artist"] = (
    BUILDING_HEAD + " This one is a painter's art studio (atelier): a warm apricot-terracotta tiled roof with a tall "
    "slanted glass skylight window in the roof, cream plaster walls with warm wooden timber framing, a cream and "
    "butter-yellow striped awning, a large arched display window showing a wooden easel holding a small colorful "
    "flower painting and a jar of paintbrushes, a tiny painter's palette with bright paint dabs mounted on the wall "
    "beside the window, a plain BLANK hanging wooden signboard with no text above the front door, pots of "
    "sunflowers and little paint pots beside the stone step, small green bushes and pastel flowers around the base."
)

# ── 화실 가구 2×2 아이소메트릭 시트 ───────────────────────────────────
P["shop-iso-artist"] = (
    SHEET_HEAD
    + " Top-left: a tall wooden painter's easel holding a blank cream canvas, with a small wooden palette dabbed with "
    "pastel paint resting at its foot" + ISO + ". "
    " Top-right: a cream wooden paint shelf cabinet with two open shelves full of little colorful paint jars, a cup "
    "of paintbrushes and a wooden palette on top" + ISO + ". "
    " Bottom-left: a wooden painter's work table with a cream canvas lying flat, little jars of paint, a cup of "
    "brushes and a wooden palette" + ISO + ". "
    " Bottom-right: a small two-tier wooden paint cart on tiny wheels holding colorful paint jars and a cup of "
    "brushes" + ISO + "."
)

# ── 미니게임 스탬프 3종 (3×1) ─────────────────────────────────────────
P["artist-stamps"] = (
    "A clean sprite sheet of three separate soft 3D clay miniature stamp shapes arranged side by side in a single "
    "horizontal row (left, middle, right), each shape centered in its third of the image with generous empty space, "
    "nothing overlapping, flat front view facing the viewer, chunky rounded shapes, " + TOY + ", isolated on a flat "
    "solid medium neutral gray background (#8E8E8E), no ground shadow, no text, no labels. "
    " Left: a plump butter-yellow five-pointed star. "
    " Middle: a fresh sage-green pointed leaf sprig with a curling stem and two tiny leaves. "
    " Right: a soft lavender four-pointed sparkle with two tiny companion sparkles."
)

# ── 화실 실내 배경 (빈 방 셸) ─────────────────────────────────────────
P["room-artist"] = (
    "A tiny soft 3D clay miniature dollhouse cutaway room box: two back walls meeting in a corner (left wall and "
    "right wall, back corner near the top center) and a warm wooden floor seen as a diamond (front corner near the "
    "bottom center), viewed from above at about 30 degrees, the same camera angle and framing as a toy room-box "
    "diorama, the room box fills most of the frame with no roof. A cozy painter's art studio: warm cream plaster "
    "walls with soft sage-green wooden wainscot paneling along the bottom and thin honey-wood trim, a few tiny "
    "pastel paint-swatch cards pinned neatly on the wall, a warm honey-colored wooden plank floor, soft warm "
    "morning light from the upper left, the room is completely EMPTY with no furniture, no easel, no table, no "
    "chairs, no rug, no people, " + STYLE + ", isolated on a plain solid warm cream background (#FAF5EA), soft "
    "shadow under the room box, no text, no labels."
)

# ── 미니게임 무대 배경 ────────────────────────────────────────────────
P["stage-artist"] = (
    "Wide soft 3D clay miniature studio backdrop for a painter's art studio: a clean warm honey-wood worktable "
    "surface in the center foreground, softly blurred cream and sage atelier interior in the background with a "
    "wooden easel, shelves of little colorful paint jars, paintbrushes in cups and a few small framed pastel "
    "pictures on the wall, warm soft studio light from the upper left, empty clean center table space with nothing "
    "on the table, " + STYLE + ", no people, no text, no labels, full-bleed, no border."
)

GROUPS = {
    "building": ["building-artist"],
    "furniture": ["shop-iso-artist"],
    "stamps": ["artist-stamps"],
    "room": ["room-artist"],
    "stage": ["stage-artist"],
}


def main():
    args = sys.argv[1:]
    keys = []
    if not args:
        keys = list(P.keys())
    else:
        for a in args:
            if a in GROUPS:
                keys.extend(GROUPS[a])
            elif a in P:
                keys.append(a)
            else:
                print("unknown key/group:", a)
                sys.exit(1)
    for k in keys:
        out = os.path.join(RAW, f"{k}.png")
        if os.path.exists(out) and os.environ.get("FORCE") != "1":
            print("skip (exists)", k, flush=True)
            continue
        out_rel = os.path.relpath(out, WS)
        t0 = time.time()
        r = subprocess.run(["images", P[k], "--out", out_rel], capture_output=True, text=True)
        print(f"{k}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:200]}", flush=True)
        if r.returncode != 0:
            print(r.stderr[:400], flush=True)


if __name__ == "__main__":
    main()
