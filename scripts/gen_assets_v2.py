#!/usr/bin/env python3
"""Soft 3D miniature asset generator v2 (uses the `images` CLI).

v2 re-generates:
 - scenery: wide 2400x1600 village world (full-bleed meadow), title panorama,
   clean low-wall wide 2:1 isometric empty room shell
 - furniture: 33 items re-drawn in ONE consistent exact 2:1 isometric view
 - baker: matte clay / toy miniature food (cookie bases, pastel cream, 6 toppings)

Raw images are saved under asset-src/raw/ and later processed by process_assets.py.
The `images` CLI resolves --out relative to the workspace root (/workspace).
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
    "soft matte clay miniature toy food, chunky rounded 3D storybook toy, matte powdery clay texture, "
    "no shine, no gloss, pastel desaturated colors, cozy cream #FAF5EA sage #A8BCA1 wood #D6B99B "
    "dusty rose #E8B6B5 palette, soft warm studio lighting, no outlines"
)

P = {}

# ── Scenery ────────────────────────────────────────────────────────────
P["title-bg"] = (
    "Wide 3:2 establishing view of a cozy soft 3D miniature storybook village in soft golden morning light. "
    "Near the center-right foreground stands a charming cream-and-timber bakery with a terracotta tiled roof, "
    "a small brick chimney, a striped cream and dusty-rose awning and a large display window with breads. "
    "A winding cream cobblestone path leads through lush sage-green meadow to a few cute little pastel cottages "
    "with sage and cream roofs in the distance, a small clear blue stream with an arched wooden bridge, round "
    "fluffy sage-green trees, pastel flower beds with dusty-rose and butter-yellow tulips, low wooden rail fences, "
    "soft rolling hills and a warm cream morning sky with a few soft clouds. " + STYLE + ". "
    "Full-bleed composition, no border, no frame, no vignette, no people, no animals, no text, no signage, no UI."
)
P["village-bg-wide"] = (
    "Wide 3:2 full-bleed isometric miniature diorama of a spacious cozy storybook village meadow world, seen from "
    "an elevated three-quarter bird's-eye isometric view. The entire frame is filled edge to edge with lush "
    "sage-green rolling meadow and soft clover, gentle rolling terrain with no borders and no cream margins. "
    "A large circular cream cobblestone plaza sits slightly left of center at a path junction. Several curved "
    "cream cobblestone paths branch outward across the meadow to open flat grassy clearings: one toward the upper "
    "left, one toward the upper right, one toward the lower left, one toward the lower right. A clear light-blue "
    "winding stream enters from the upper right and curves down through the center-right, crossed near the center "
    "by a little arched wooden bridge. Around the meadow are colorful pastel flower beds with dusty rose and "
    "butter-yellow tulips and daisies, round fluffy sage-green trees and bushes, a small vegetable patch with "
    "cabbages and carrots, a tiny wooden park bench, low wooden rail fences around some garden patches, stepping "
    "stones, clover and tiny white wildflowers. " + STYLE + ". No buildings, no houses, no people, no animals, "
    "no signposts, no text, no signs, no UI, no frame, no vignette."
)
P["room-shell-empty"] = (
    "Empty clean isometric cutaway room diorama viewed from the open front corner, exact 2:1 isometric projection "
    "with a wide diamond-shaped floor that is twice as wide as tall. Two back walls (an upper-left wall and an "
    "upper-right wall) meet at the top back corner; the walls are short and low, plain smooth warm cream plaster "
    "with a simple thin light-oak baseboard, completely bare: NO roof, NO ceiling, NO wooden beams, NO shelves, "
    "NO window, NO pictures, NO wall decor, NO bunting. The floor is one large wide empty clean light-oak "
    "herringbone wood floor that fills the whole diamond, with a low flat wooden platform trim strip along the two "
    "open front edges (lower-left and lower-right). Completely empty: no furniture, no appliances, no rugs, no "
    "plants, no people, no text, no labels. " + STYLE + ". Isolated and centered on a flat solid warm cream "
    "background (#FAF5EA), soft even studio lighting, soft shadow, entire room fully visible."
)

# ── Baker stage foods (matte clay toy miniature tone) ───────────────────
for key, shape in [
    ("baker2-cookie", "round with slightly wavy hand-pressed edges"),
    ("baker2-star", "five-pointed star shaped"),
    ("baker2-heart", "heart shaped"),
    ("baker2-toast", "a thick slice of soft milk bread toast with a rounded top"),
]:
    P[key] = (
        f"A thick soft hand-molded toy cookie base, {shape}, soft pale butter-cream color, {TOY}, "
        "viewed from a 35-degree angle from above, isolated on a flat solid warm cream background (#FAF5EA), "
        "soft contact shadow, no cream, no toppings, no text."
    )
P["baker2-cream"] = (
    "A piped cluster of soft matte clay cream swirls: a ring of small rosettes around one swirl in the center, "
    "creamy off-white color, " + TOY + ", viewed from a 35-degree angle from above, isolated on a flat solid warm "
    "cream background (#FAF5EA), no shadow, no text."
)
P["baker2-toppings"] = (
    "A clean sprite sheet of six separate small soft matte clay miniature toy dessert toppings arranged in a 3x2 "
    "grid with generous empty space between them, each item centered in its own cell, nothing overlapping, " + TOY +
    ", viewed from a 35-degree angle from above, flat solid warm cream background (#FAF5EA), no text, no labels. "
    "Top-left: a matte clay strawberry in soft dusty rose-red with a small sage-green leaf top. "
    "Top-middle: three plump matte dusty-blue blueberries. "
    "Top-right: a small pastel pink-and-white striped birthday candle with a tiny soft warm flame. "
    "Bottom-left: a matte cocoa-brown rounded chocolate chunk. "
    "Bottom-middle: a soft butter-yellow matte star-shaped sugar candy. "
    "Bottom-right: a soft pastel pink matte heart-shaped candy."
)

# ── Furniture sheets (2x2 grids, unified exact 2:1 isometric view) ─────
SHEET_HEAD = (
    "A clean sprite sheet of four separate soft 3D miniature objects arranged in a 2x2 grid (top-left, top-right, "
    "bottom-left, bottom-right), each object centered in its quadrant with generous empty space around it, nothing "
    "overlapping or touching the middle lines. Every object is drawn in the same exact 2:1 isometric game view, "
    "aligned to a 2:1 isometric floor diamond (camera elevated 30 degrees, we see the front-left and front-right "
    "sides, consistent scale, consistent lighting), no ground shadow, " + STYLE + ", isolated on a flat solid warm "
    "cream background (#FAF5EA), no text, no labels, no people. "
)
ISO = " (2:1 isometric game object view)"
FLAT = " (flat front-facing wall decor, straight-on front view, no perspective)"
FURNITURE_V2 = {
    "iso-sheet-1": [
        "a retro mint-green and cream bakery oven with a glass door showing warm glowing bread and brass knobs" + ISO,
        "a light oak wooden dough preparation table with flour dusting, a rolling pin, a round ball of dough and a small ceramic bowl" + ISO,
        "a wooden bakery display case with a curved glass front filled with small breads, croissants and pastries" + ISO,
        "a mint-green stand mixer with a stainless mixing bowl" + ISO,
    ],
    "iso-sheet-2": [
        "a cream wooden bakery counter with a small retro cash register and a tiny potted plant" + ISO,
        "a white ceramic pedestal cake stand holding a small pastel strawberry cream cake" + ISO,
        "a small round cream cafe table with a white top and a central pedestal leg" + ISO,
        "a long light-oak dining table with a tiny vase of flowers" + ISO,
    ],
    "iso-sheet-3": [
        "a small dusty-rose upholstered chair with a rounded back and wooden legs" + ISO,
        "a small sage-green upholstered chair with a rounded back and wooden legs" + ISO,
        "a wooden bench with dusty-rose and sage cushions" + ISO,
        "a light wooden shelving unit with jars, cups and small boxes" + ISO,
    ],
    "iso-sheet-4": [
        "a warm wooden bookcase filled with pastel books" + ISO,
        "a cozy dusty-rose two-seat sofa with cream cushions" + ISO,
        "a small round sage-green padded stool with wooden legs" + ISO,
        "a two-tier wooden flower stand filled with small flower pots" + ISO,
    ],
    "iso-sheet-5": [
        "a bouquet of three pastel balloons in dusty rose, sage and butter yellow tied to a small wooden weight" + ISO,
        "a soft brown teddy bear with a dusty-rose ribbon" + ISO,
        "a two-tier pastel strawberry cream cake on a white ceramic stand with a small candle" + ISO,
        "a warm cream floor lamp with a glowing fabric shade" + ISO,
    ],
    "iso-sheet-6": [
        "a cute star-shaped glowing lamp on a wooden stand" + ISO,
        "a monstera plant in a dusty-rose ceramic pot" + ISO,
        "a small pot of pink and butter-yellow tulips in a sage ceramic pot" + ISO,
        "a round cactus with a small pink flower in a terracotta pot" + ISO,
    ],
    "iso-sheet-7": [
        "a tall sunflower in a butter-yellow pot" + ISO,
        "a small wooden picture frame containing a painted croissant illustration" + FLAT,
        "a round wooden-framed window with a blue sky and cloud view" + FLAT,
        "a round wooden wall clock with a cream face and thin hands" + FLAT,
    ],
    "iso-sheet-8": [
        "a pastel fabric triangle bunting garland in rose, sage, cream and butter yellow" + FLAT,
        "a small wooden wall-mounted shelf with tiny jars, books and a small plant" + FLAT,
        "a flat square pastel rug with a cream base, a dusty-rose flower in the center and a sage border, drawn as a flat 2:1 isometric diamond lying on the floor",
        "a flat square pastel rug with a lavender base and butter-yellow stars, drawn as a flat 2:1 isometric diamond lying on the floor",
    ],
}
for key, items in FURNITURE_V2.items():
    P[key] = SHEET_HEAD + f"Top-left: {items[0]}. Top-right: {items[1]}. Bottom-left: {items[2]}. Bottom-right: {items[3]}."
P["iso-sheet-rugs"] = (
    "A clean sprite sheet of three separate flat square pastel rugs arranged side by side in a single horizontal row, "
    "each rug centered in its third of the image with generous empty space between them, every rug drawn as a flat "
    "2:1 isometric diamond lying on the floor (same exact isometric angle, no thickness), " + STYLE + ", isolated on "
    "a flat solid warm cream background (#FAF5EA), no ground shadow, no text, no labels. "
    "Left: a pastel rug with a cream base, a dusty-rose flower in the center and a sage border. "
    "Middle: a pastel rug with a lavender base and butter-yellow stars. "
    "Right: a pastel rug with a soft rainbow arch on a cream base."
)

GROUPS = {
    "scenery": ["title-bg", "room-shell-empty"],
    "furniture": [k for k in P if k.startswith("iso-sheet-")],
    "baker": [k for k in P if k.startswith("baker2-")],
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
            print("skip (exists)", k)
            continue
        out_rel = os.path.relpath(out, WS)
        t0 = time.time()
        r = subprocess.run(["images", P[k], "--out", out_rel], capture_output=True, text=True)
        print(f"{k}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:160]}")
        if r.returncode != 0:
            print(r.stderr[:300])


if __name__ == "__main__":
    main()
