#!/usr/bin/env python3
"""Soft 3D miniature asset generator (uses the `images` CLI).

Usage: python3 scripts/gen_assets.py [group ...]
Groups: scenery, furniture, baker, chars
Raw images are saved under asset-src/raw/ and later processed by process_assets.py.
"""
import os
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "asset-src", "raw")
os.makedirs(RAW, exist_ok=True)

STYLE = (
    "soft 3D clay and felt miniature diorama style, cozy storybook palette of cream #FAF5EA, "
    "sage green #A8BCA1, wood tan #D6B99B, dusty rose #E8B6B5, deep brown #554B45, "
    "soft warm studio lighting, matte handmade texture"
)

P = {}

# ── Scenery ────────────────────────────────────────────────────────────
P["village-bg"] = (
    "Wide isometric miniature diorama of a cozy storybook village on a floating grassy island, "
    + STYLE
    + ", high detail game background. A winding curved cobblestone path crosses the island, a small clear blue "
    "stream with a little arched wooden bridge winds through the middle, several empty fenced grassy plots with "
    "wooden rail fences around, colorful flower beds with tulips and daisies, round fluffy green trees and bushes, "
    "a small vegetable patch, a circular stone plaza. No buildings, no houses, no people, no animals, no text, "
    "no signs. Clean solid warm cream background (#FAF5EA), entire island visible with soft contact shadow, no UI, no frame."
)
P["bakery"] = (
    "Single cute miniature bakery shop building, 3/4 isometric view, " + STYLE + ". Cream plaster walls with timber "
    "framing, terracotta orange tiled gable roof, small brick chimney with a wisp of white smoke, striped cream and "
    "dusty rose awning over an arched wooden door, a large display window with breads and croissants inside, flower "
    "boxes with pink flowers under the window, a basket of baguettes beside the door, small round green bushes at the "
    "base, a blank hanging wooden sign board above the door with NO text. Isolated on a flat solid warm cream "
    "background (#FAF5EA), no ground shadow, centered, no people, no text, no watermark."
)
P["plot"] = (
    "Small wooden signpost standing on a tiny fenced grassy plot, 3/4 isometric view, " + STYLE + ". Rounded wooden "
    "rail fence pieces around a square patch of lush green grass, a blank wooden sign board on a post in the center "
    "with no text and no symbol, a few tiny flowers and a small bush. Isolated on a flat solid warm cream background "
    "(#FAF5EA), no people, no text, no watermark."
)
P["room-shell"] = (
    "Empty cozy bakery interior room, cutaway isometric diorama view from the front corner, " + STYLE + ". Two back "
    "walls of warm cream plaster with exposed wooden ceiling beams and baseboards, a large arched window with sheer "
    "white curtain on the left wall letting in warm sunlight, small empty built-in wooden wall shelves on the right "
    "wall, a herringbone oak wood floor, stepped wooden platform trim around the open front edge, soft warm studio "
    "lighting. No furniture, no appliances, no people, no text, clean solid warm cream background (#FAF5EA), entire "
    "room visible with soft shadow."
)

# ── Baker stage ────────────────────────────────────────────────────────
P["baker-bench"] = (
    "Top-down view of a warm oak wooden kitchen workbench surface filling the whole frame, " + STYLE + ". Gentle "
    "morning sunlight from the upper left, subtle wood grain, a few flour dustings and tiny crumbs, the top edge "
    "softly blurred into a cream kitchen background, nothing in the center, wide 16:9 composition, no text, no tool."
)
P["baker-plate"] = (
    "Off-white handmade ceramic plate with a slightly wavy speckled rim, round, " + STYLE + ", viewed from a "
    "45-degree angle from above, isolated on a flat solid warm cream background (#FAF5EA), soft shadow, no food, no text."
)
for key, shape in [
    ("baker-cookie", "round with slightly wavy hand-pressed edges"),
    ("baker-star", "five-pointed star shaped"),
    ("baker-heart", "heart shaped"),
    ("baker-toast", "a thick slice of soft milk bread toast with a rounded top"),
]:
    P[key] = (
        f"A thick soft 3D hand-baked butter cookie, {shape}, golden butter color, matte baked cookie texture with "
        "tiny crumb details, viewed from a 40-degree angle from above, isolated on a flat solid warm cream background "
        "(#FAF5EA), soft shadow, no cream, no toppings, no text."
    )
P["baker-cream"] = (
    "A piped swirl of white whipped cream rosettes forming a round cluster, a ring of small rosettes with one swirl "
    "in the center, glossy " + STYLE + ", viewed from a 35-degree angle from above, isolated on a flat solid warm "
    "cream background (#FAF5EA), no shadow, no text."
)
P["baker-toppings"] = (
    "A sprite sheet of six separate small soft 3D dessert toppings arranged in a 3x2 grid with generous empty space "
    "between them, each item centered in its own cell, " + STYLE + ", flat solid warm cream background (#FAF5EA), no "
    "text, no labels. Top-left: a glossy glazed strawberry. Top-middle: three plump blueberries. Top-right: a small "
    "pink and white striped birthday candle with a little glowing flame. Bottom-left: a glossy chocolate chunk. "
    "Bottom-middle: a shiny yellow star-shaped sugar candy. Bottom-right: a glossy pink heart-shaped candy."
)

# ── Furniture sheets (2x2 grids) ──────────────────────────────────────
SHEET_HEAD = (
    "A clean sprite sheet of four separate soft 3D miniature objects arranged in a 2x2 grid (top-left, top-right, "
    "bottom-left, bottom-right), each object centered in its quadrant with plenty of empty space around it, nothing "
    "overlapping or touching, " + STYLE + ", isolated on a flat solid warm cream background (#FAF5EA), no text, no "
    "labels, no people. "
)
FURNITURE = {
    "sheet-1": [
        "a retro mint green and cream bakery oven with a glass door showing warm glowing bread and brass knobs",
        "a light oak wooden dough preparation table with flour dusting, a rolling pin, a round ball of dough and a small ceramic bowl",
        "a wooden bakery display case with a curved glass front filled with small breads, croissants and pastries",
        "a mint green stand mixer with a stainless mixing bowl",
    ],
    "sheet-2": [
        "a cream wooden bakery counter with a small retro cash register and a tiny potted plant",
        "a white ceramic pedestal cake stand holding a small strawberry cream cake",
        "a small round cream cafe table with a white top and a central pedestal leg",
        "a long light oak dining table with a tiny vase of flowers",
    ],
    "sheet-3": [
        "a small dusty rose upholstered chair with a rounded back and wooden legs",
        "a small sage green upholstered chair with a rounded back and wooden legs",
        "a wooden bench with dusty rose and sage cushions",
        "a light wooden shelf unit with jars, cups and small boxes",
    ],
    "sheet-4": [
        "a warm wooden bookcase filled with pastel books",
        "a cozy dusty rose two-seat sofa with cream cushions",
        "a small round sage green padded stool with wooden legs",
        "a two-tier wooden flower stand filled with small flower pots",
    ],
    "sheet-5": [
        "a bouquet of three pastel balloons in rose, sage and butter yellow tied to a small wooden weight",
        "a soft brown teddy bear with a dusty rose ribbon",
        "a two-tier strawberry cream cake on a white ceramic stand with a small candle",
        "a warm cream floor lamp with a glowing fabric shade",
    ],
    "sheet-6": [
        "a cute star-shaped glowing lamp on a wooden stand",
        "a monstera plant in a dusty rose ceramic pot",
        "a small pot of pink and butter yellow tulips in a sage ceramic pot",
        "a round cactus with a small pink flower in a terracotta pot",
    ],
    "sheet-7": [
        "a tall sunflower in a butter yellow pot",
        "a small wooden picture frame containing a painted croissant illustration",
        "a round wooden-framed window with a blue sky and cloud view and a tiny plant pot on the sill",
        "a round wooden wall clock with a cream face and thin hands",
    ],
    "sheet-8": [
        "a pastel fabric triangle bunting garland in rose, sage, cream and butter yellow",
        "a small wooden floating wall shelf with tiny jars, books and a small plant",
        "a small rectangular rug with a cream base and a dusty rose flower in the center with a sage border",
        "a small rectangular rug with a lavender base and butter yellow stars",
    ],
}
for key, items in FURNITURE.items():
    P[key] = SHEET_HEAD + f"Top-left: {items[0]}. Top-right: {items[1]}. Bottom-left: {items[2]}. Bottom-right: {items[3]}."
P["sheet-rugs"] = (
    "A clean sprite sheet of three separate soft 3D miniature flat rugs arranged side by side in a single horizontal "
    "row, each rug centered in its third of the image with plenty of empty space between them, " + STYLE + ", viewed "
    "from a slight isometric top angle, isolated on a flat solid warm cream background (#FAF5EA), no text, no labels. "
    "Left: a small rectangular rug with a cream base, a dusty rose flower in the center and a sage border. "
    "Middle: a small rectangular rug with a lavender base and butter yellow stars. "
    "Right: a small rectangular rug with a pastel rainbow arch on a cream base."
)

# ── Resident characters (5 hair styles x 4 outfit styles) ──────────────
CHAR_HEAD = (
    "Full body soft 3D doll character, cute 3-head-tall chibi proportions like a handmade vinyl and felt doll, "
    "standing straight facing forward, arms relaxed at sides, gentle warm smile, big dark brown eyes with soft "
    "highlights, rosy cheeks, fair peach skin, smooth matte clay and soft fabric texture, " + STYLE + ", full figure "
    "from head to shoes visible and centered, isolated on a flat solid warm cream background (#FAF5EA), no shadow, "
    "no props, no text, no frame. "
)
HAIR_DESC = {
    "bob": "shoulder-length wavy bob hair with soft bangs in warm chestnut brown",
    "short": "short tousled boyish hair with side-swept bangs in warm chestnut brown",
    "ponytail": "two braided pigtails tied with tiny cream ribbons in warm chestnut brown",
    "bun": "a neat round bun on top of the head with soft bangs in warm chestnut brown",
    "cap": "a soft rounded beret hat over bob hair, both in warm chestnut brown",
}
OUTFIT_DESC = {
    "dress": "wearing a long-sleeve A-line dress in soft sage green (#A8BCA1) with a small cream collar",
    "overalls": "wearing a long-sleeve striped shirt in sage green (#A8BCA1) and cream under bib overalls in soft sage green (#A8BCA1)",
    "tee": "wearing a t-shirt in soft sage green (#A8BCA1) with cream shorts",
    "hoodie": "wearing a cozy hoodie in soft sage green (#A8BCA1) with a front pocket and cream leggings",
}
for hair in HAIR_DESC:
    for outfit in OUTFIT_DESC:
        P[f"char-{hair}-{outfit}"] = CHAR_HEAD + f"The character has {HAIR_DESC[hair]} and is {OUTFIT_DESC[outfit]}, with small tan shoes."

GROUPS = {
    "scenery": ["village-bg", "bakery", "plot", "room-shell"],
    "baker": ["baker-bench", "baker-plate", "baker-cookie", "baker-star", "baker-heart", "baker-toast", "baker-cream", "baker-toppings"],
    "furniture": [k for k in P if k.startswith("sheet-")],
    "chars": [k for k in P if k.startswith("char-")],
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
        t0 = time.time()
        r = subprocess.run(["images", P[k], "--out", out], capture_output=True, text=True)
        print(f"{k}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:120]}")
        if r.returncode != 0:
            print(r.stderr[:300])


if __name__ == "__main__":
    main()
