#!/usr/bin/env python3
"""v3 7단계 — 농부(햇살 농장 / 텃밭 온실) 에셋 원본 생성 스크립트 (images CLI).

asset-src/raw/ 아래에 소프트 3D 점토·미니어처 톤 원본을 만든다.
 - building-farmer : 농부 가게(햇살 농장) 건물 외관 (크림 배경 → 누끼)
 - shop-iso-farmer : 농장 가구 2×2 아이소메트릭 시트 (씨앗 선반 · 모종 진열대 · 수확 작업대 · 물뿌리개 수레)
 - farmer-crops    : 미니게임 작물 6종 3×2 시트 (딸기 · 당근 · 방울토마토 / 옥수수 · 허브 · 해바라기)
 - farmer-baskets  : 완성 바구니 3종 3×1 시트 (고리 바구니 · 나무 상자 · 천 바구니)
 - room-farmer     : 농장 실내 배경 (빈 방 셸, 1005×655 로 맞춰 저장)
 - stage-farmer    : 미니게임 무대 배경 (텃밭 작업대)
 - acc-straw-hat   : 농부 캐릭터 소품 — 밀짚모자 (캐릭터 액세서리)

실행: python3 scripts/gen_assets_step7.py [building|furniture|crops|baskets|room|stage|hat ...]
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

# ── 농장 건물 외관 ─────────────────────────────────────────────────────
P["building-farmer"] = (
    BUILDING_HEAD + " This one is a cozy little farm and vegetable garden shop (sunny farm): a warm terracotta-red "
    "tiled roof with a small sage-green glass greenhouse roof section, cream plaster walls with warm wooden timber "
    "framing, a cream and sage-green striped awning, a big display window showing wooden crates of fresh vegetables "
    "(orange carrots, red tomatoes, yellow pumpkins) and potted baby green sprouts, a small wooden hayloft door in "
    "the gable, a plain BLANK hanging wooden signboard with no text above the front door, two little wooden raised "
    "vegetable garden beds with rows of green sprouts and orange carrots beside the stone step, a small wooden fence, "
    "a hay bale and a little wooden crate of vegetables beside the door, a sunflower patch by the window, small "
    "green bushes and pastel flowers around the base."
)

# ── 농장 가구 2×2 아이소메트릭 시트 ───────────────────────────────────
P["shop-iso-farmer"] = (
    SHEET_HEAD
    + " IMPORTANT: absolutely no shadow anywhere — no cast shadow, no contact shadow, no drop shadow, no floor "
    "shading and no reflection under or around any object; every object floats on one perfectly uniform flat solid "
    "medium neutral gray #8E8E8E background right up to its own crisp clay edge. "
    + " Top-left: a warm wooden seed shelf cabinet with two open shelves full of little colorful seed packets and "
    "tiny glass jars of seeds, a trowel and a small watering can on top" + ISO + ". "
    " Top-right: a wooden seedling display stand with two tiers of little terracotta pots holding happy green "
    "sprouts and baby seedlings" + ISO + ". "
    " Bottom-left: a sturdy wooden harvest work table with a woven basket of fresh vegetables, a wooden crate, a "
    "small trowel and green leafy stems" + ISO + ". "
    " Bottom-right: a small two-tier wooden garden cart on tiny wheels holding a mint-green watering can, a terracotta "
    "pot, a burlap sack of soil and garden gloves" + ISO + "."
)

# ── 미니게임 작물 6종 (3×2) ───────────────────────────────────────────
P["farmer-crops"] = (
    "A clean sprite sheet of six separate soft 3D clay miniature vegetable and fruit crops arranged in a 3x2 grid "
    "(three in the top row, three in the bottom row), each crop centered in its cell with generous empty space around "
    "it, nothing overlapping, flat front view facing the viewer, chunky rounded shapes, " + TOY + ", isolated on a "
    "flat solid medium neutral gray background (#8E8E8E), no ground shadow, no text, no labels. "
    " Top-left: a plump red strawberry with a green leafy cap and tiny yellow seeds. "
    " Top-middle: a cute orange carrot with a fluffy green leafy top, lying slightly tilted. "
    " Top-right: a cluster of three glossy red cherry tomatoes on a tiny green vine with leaves. "
    " Bottom-left: a cheerful yellow ear of corn with light green husk leaves peeled open. "
    " Bottom-middle: a small lush sprig of fresh green kitchen herbs (basil and mint leaves) tied with a tiny twine. "
    " Bottom-right: a bright tall sunflower with golden petals, a brown seed center and a green stem with two leaves."
)

# ── 완성 바구니 3종 (3×1) ─────────────────────────────────────────────
P["farmer-baskets"] = (
    "A clean sprite sheet of three separate soft 3D clay miniature empty harvest baskets arranged side by side in a "
    "single horizontal row (left, middle, right), each basket centered in its third of the image with generous empty "
    "space, nothing overlapping, flat front three-quarter view facing the viewer, chunky rounded shapes, " + TOY +
    ", isolated on a flat solid medium neutral gray background (#8E8E8E), no ground shadow, no text, no labels. "
    " Left: a round woven wicker basket with a curved handle, warm honey-tan colored. "
    " Middle: a slatted wooden crate with a little rope handle on the side, light wood tan. "
    " Right: a rounded woven basket lined with a soft cream linen cloth folded over the rim."
)

# ── 농장 실내 배경 (빈 방 셸) ─────────────────────────────────────────
P["room-farmer"] = (
    "A tiny soft 3D clay miniature dollhouse cutaway room box: two back walls meeting in a corner (left wall and "
    "right wall, back corner near the top center) and a warm wooden floor seen as a diamond (front corner near the "
    "bottom center), viewed from above at about 30 degrees, the same camera angle and framing as a toy room-box "
    "diorama, the room box fills most of the frame with no roof. A cozy little farm shop room: warm cream plaster "
    "walls with soft sage-green wooden wainscot paneling along the bottom and thin honey-wood trim, a few tiny "
    "pinned vegetable garden sketch cards on the wall, a warm honey-colored wooden plank floor, soft warm morning "
    "sunlight from the upper left, the room is completely EMPTY with no furniture, no shelves, no table, no chairs, "
    "no baskets, no pots, no rug, no people, " + STYLE + ", isolated on a plain solid warm cream background (#FAF5EA), "
    "soft shadow under the room box, no text, no labels."
)

# ── 미니게임 무대 배경 ────────────────────────────────────────────────
P["stage-farmer"] = (
    "Wide soft 3D clay miniature greenhouse backdrop for a vegetable garden farm shop: a clean warm honey-wood "
    "potting worktable surface in the center foreground, softly blurred cream and sage greenhouse interior in the "
    "background with a sunny glass roof, hanging garden tools, shelves of terracotta pots with green sprouts, a "
    "mint watering can and stacked wooden crates, warm soft morning sunlight streaming from the upper left, empty "
    "clean center table space with nothing on the table, " + STYLE + ", no people, no text, no labels, full-bleed, "
    "no border."
)

# ── 농부 밀짚모자 (캐릭터 액세서리) ────────────────────────────────────
P["acc-straw-hat"] = (
    "A single soft 3D clay miniature wide-brimmed straw farmer hat, flat front view facing the viewer, chunky rounded "
    "3D storybook toy shape with a round crown and a wide gently curved brim, warm butter-yellow woven straw color "
    "with a terracotta-orange ribbon band tied around the crown, matte powdery clay texture, no shine, soft warm "
    "studio lighting, no outlines, centered in the frame with generous empty space around it, isolated on a flat "
    "solid medium neutral gray background (#8E8E8E), no ground shadow, no person, no face, no text, no labels."
)

GROUPS = {
    "building": ["building-farmer"],
    "furniture": ["shop-iso-farmer"],
    "crops": ["farmer-crops"],
    "baskets": ["farmer-baskets"],
    "room": ["room-farmer"],
    "stage": ["stage-farmer"],
    "hat": ["acc-straw-hat"],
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
