#!/usr/bin/env python3
"""Stage 2 asset generator (florist / vet / fashion) using the `images` CLI.

Generates soft 3D miniature clay raw images under asset-src/raw/ :
 - 3 shop buildings (flower shop, animal clinic, boutique)
 - 3 shop furniture sprite sheets (2x2 each, exact 2:1 isometric)
 - florist: flowers / leaves / wrapping paper cones / ribbons / gift cards
 - vet: animals / treatment tools / picture clues / care cards
 - fashion: outfit bases / 3D decorations
 - 3 minigame studio backdrops

Note: florist-cards / fashion-bases raws were regenerated (edit) on a flat solid medium gray
background (#8E8E8E) and florist-wraps on a flat solid dark charcoal background (#3A3A3A), with
no ground shadow, because the pale cream paper/tags/dress were being eaten by the cream studio
backdrop cutout. See process_assets_stage2.py (remove_bg / remove_bg_flat).

Run: python3 scripts/gen_assets_stage2.py [group|key ...]
Groups: buildings furniture florist vet fashion stages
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
    "dusty rose #E8B6B5 palette, soft warm studio lighting, no outlines"
)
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

P = {}

# ── Buildings (same 3/4 miniature view as the bakery) ──────────────────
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
P["building-florist"] = (
    BUILDING_HEAD + " This one is a flower shop: a sage-green tiled roof, a cream and dusty-rose striped awning, "
    "wooden flower boxes under the display window overflowing with pastel pink roses, yellow tulips, white daisies "
    "and sunflowers, terracotta flower pots and little flower baskets beside the door, a tiny flower wreath on the "
    "door, climbing green vines on the wall."
)
P["building-vet"] = (
    BUILDING_HEAD + " This one is a small animal clinic: a soft sky-blue tiled roof, a cream and sky-blue striped "
    "awning, a big display window showing a cozy pet bed and a little paw print decal, a wide horizontal BLANK "
    "rectangular wooden signboard (plain wood plank with no emblem and no text) hanging from a small iron bracket "
    "above the front door, small sky-blue paw prints on the wall, potted plants beside the door."
)
P["building-fashion"] = (
    BUILDING_HEAD + " This one is a little fashion boutique: a dusty-rose and soft lavender tiled roof, a cream and "
    "dusty-rose striped awning, a large display window with a pastel dress on a small dress form mannequin and "
    "colorful ribbon spools, a round bullseye window on the wall, ribbon banners by the door, potted pastel flowers "
    "beside the step."
)

# ── Shop furniture (2x2 exact 2:1 isometric sheets) ───────────────────
P["shop-iso-florist"] = SHEET_HEAD + (
    "Top-left: a wooden florist work table with a small bouquet of pastel flowers, spools of ribbon, scissors and "
    "rolls of wrapping paper" + ISO + ". "
    "Top-right: a wooden flower display stand filled with buckets of pastel flowers and wrapped bouquets, with a tiny "
    "blank wooden sign on top" + ISO + ". "
    "Bottom-left: a cute pastel mint watering can with a soft dusty-rose rose bloom lying beside it" + ISO + ". "
    "Bottom-right: a tall round wooden flower bucket stand holding a big butter-yellow sunflower and pastel tulips" + ISO + "."
)
P["shop-iso-vet"] = SHEET_HEAD + (
    "Top-left: a soft mint-green veterinary examination table with a cream cushion and a folded dusty-rose blanket" + ISO + ". "
    "Top-right: a cream wooden medical cabinet shelf with tiny pastel medicine bottles, bandage rolls and a jar with a "
    "paw print" + ISO + ". "
    "Bottom-left: a cozy round sage-green pet bed with a soft cream cushion and a tiny bone toy" + ISO + ". "
    "Bottom-right: a small wooden cat tree tower with rope-wrapped post, a dangling ball toy and a tiny top perch" + ISO + "."
)
P["shop-iso-fashion"] = SHEET_HEAD + (
    "Top-left: a wooden tailor sewing table with a pastel mint sewing machine, rolled fabric bolts, a measuring tape and "
    "scissors" + ISO + ". "
    "Top-right: a wooden clothing rack with pastel dresses and shirts on tiny hangers" + ISO + ". "
    "Bottom-left: a cream dressmaker mannequin wearing a pastel dusty-rose dress with a ribbon sash" + ISO + ". "
    "Bottom-right: a tall oval wooden-framed wall mirror with a soft cream reflection and a tiny ribbon bow on top" + FLAT + "."
)

# ── Florist minigame sheets ───────────────────────────────────────────
P["florist-flowers"] = (
    "A clean sprite sheet of four separate soft 3D clay miniature single flowers arranged in a 2x2 grid, each flower "
    "centered in its quadrant with generous empty space, nothing overlapping, each flower has a short green stem with "
    "two small leaves and one bloom facing the viewer, " + TOY + ", isolated on a flat solid warm cream background "
    "(#FAF5EA), no text, no labels. "
    "Top-left: a dusty-pink layered rose bloom. Top-right: a rose-red and butter-yellow tulip bloom. "
    "Bottom-left: a butter-yellow sunflower with a cocoa round center. Bottom-right: a white daisy with a butter-yellow center."
)
P["florist-leaves"] = (
    "A clean sprite sheet of four separate soft 3D clay miniature leaf sprigs arranged in a 2x2 grid, each centered in "
    "its quadrant with generous empty space, nothing overlapping, " + TOY + ", isolated on a flat solid warm cream "
    "background (#FAF5EA), no text, no labels. "
    "Top-left: a fresh round eucalyptus leaf sprig in sage green. Top-right: a silver-grey dusty eucalyptus leaf sprig. "
    "Bottom-left: a fresh heart-shaped green leaf sprig with a small bloom. Bottom-right: a droopy wilted pale yellow-brown "
    "leaf sprig with curled edges."
)
P["florist-wraps"] = (
    "A clean sprite sheet of four separate soft 3D clay miniature bouquet wrapping paper cones arranged in a 2x2 grid, "
    "each centered in its quadrant with generous empty space, nothing overlapping, each is an empty cone-shaped bouquet "
    "sleeve (open top, pointed bottom, soft folded matte paper), flat front view facing the viewer, " + TOY + ", "
    "isolated on a flat solid dark charcoal gray background (#3A3A3A), no ground shadow, no flowers inside, no text, no labels. "
    "Top-left: warm cream paper. Top-right: dusty pink paper. Bottom-left: sage mint paper. Bottom-right: soft sky blue paper."
)
P["florist-ribbons"] = (
    "A clean sprite sheet of four separate soft 3D clay miniature ribbon bows arranged in a 2x2 grid, each centered in "
    "its quadrant with generous empty space, nothing overlapping, each bow has two loops and two short tails, flat "
    "front view facing the viewer, " + TOY + ", isolated on a flat solid warm cream background (#FAF5EA), no text, no labels. "
    "Top-left: dusty pink ribbon bow. Top-right: sage green ribbon bow. Bottom-left: butter yellow ribbon bow. "
    "Bottom-right: soft lavender ribbon bow."
)
P["florist-cards"] = (
    "A clean sprite sheet of three separate soft 3D clay miniature gift tags arranged side by side in a single "
    "horizontal row, each tag centered in its third of the image with generous empty space, nothing overlapping, each "
    "tag is a small rounded cream cardboard tag with a tiny hole and string, flat front view, " + TOY + ", isolated on "
    "a flat solid medium neutral gray background (#8E8E8E), no ground shadow, no text, no labels. "
    "Left: a tag with a raised dusty-rose heart. Middle: a tag with a raised butter-yellow star. "
    "Right: a tag with a raised pastel pink flower."
)

P["florist-pots"] = (
    "A clean sprite sheet of two separate soft 3D clay miniature empty flower pots arranged side by side in a single "
    "horizontal row, each pot centered in its half of the image with generous empty space, nothing overlapping, each "
    "pot is a round chubby ceramic flower pot with a thick rim and a small saucer, empty with no plants, front view "
    "seen slightly from above, " + TOY + ", isolated on a flat solid warm cream background (#FAF5EA), no text, no labels. "
    "Left: a warm terracotta clay pot. Right: a soft sage-green glazed ceramic pot."
)

# ── Vet minigame sheets ───────────────────────────────────────────────
P["vet-animals"] = (
    "A clean sprite sheet of three separate soft 3D clay miniature baby pets arranged side by side in a single "
    "horizontal row, each pet centered in its third of the image with generous empty space, nothing overlapping, "
    "sitting nicely and facing the viewer, cute big rounded eyes, " + TOY + ", isolated on a flat solid warm cream "
    "background (#FAF5EA), no text, no labels. "
    "Left: a cute cream-and-honey puppy with floppy ears and a tiny mint neckerchief. "
    "Middle: a fluffy pale grey-cream kitten with a pink nose and dusty-rose collar. "
    "Right: a soft cream-white bunny with long upright ears and a pastel yellow bow."
)
P["vet-tools"] = (
    "A clean sprite sheet of six separate soft 3D clay miniature pet-care tools arranged in a 3x2 grid (three across, "
    "two rows), each item centered in its cell with generous empty space, nothing overlapping, " + TOY + ", isolated "
    "on a flat solid warm cream background (#FAF5EA), no text, no labels. "
    "Top-left: a rounded pastel cream digital thermometer with a mint tip. "
    "Top-middle: a white bandage roll with a dusty-rose heart print. "
    "Top-right: a little cream bowl full of bone-shaped biscuits. "
    "Bottom-left: a small pastel sky-blue ointment jar with a cream lid and a star emblem. "
    "Bottom-middle: a little cream ceramic water bowl with blue water and a tiny paw emblem. "
    "Bottom-right: a round dusty-rose heat pack with a raised cream heart and soft steam curls."
)
P["vet-clues"] = (
    "A clean sprite sheet of six separate soft 3D clay miniature picture clue tokens arranged in a 3x2 grid (three "
    "across, two rows), each token is a small rounded cream clay tile with a raised pastel clay icon in the center, "
    "centered in its cell with generous empty space, nothing overlapping, " + TOY + ", isolated on a flat solid warm "
    "cream background (#FAF5EA), no text, no labels. "
    "Top-left: a warm red-orange flushed thermometer icon with tiny heat waves. "
    "Top-middle: a dusty-rose paw print icon with a small sparkle. "
    "Top-right: a round tummy icon with a gentle swirl. "
    "Bottom-left: a cute ear icon with a little zigzag itch mark. "
    "Bottom-middle: a blue water drop above a small empty bowl. "
    "Bottom-right: a sleepy cloud with a tiny crescent moon."
)
P["vet-cards"] = (
    "A clean sprite sheet of four separate soft 3D clay miniature care cards arranged in a 2x2 grid, each card is a "
    "rounded rectangular pastel card lying flat facing the viewer, centered in its quadrant with generous empty space, "
    "nothing overlapping, " + TOY + ", isolated on a flat solid warm cream background (#FAF5EA), no text, no labels. "
    "Top-left: a cream card with a raised dusty-rose heart and a sage border. "
    "Top-right: a cream card with a raised butter-yellow star and a dusty-rose border. "
    "Bottom-left: a cream card with a raised sky-blue paw print and a mint border. "
    "Bottom-right: a cream card with a raised soft pastel rainbow arc and a lavender border."
)

# ── Fashion minigame sheets ───────────────────────────────────────────
P["fashion-bases"] = (
    "A clean sprite sheet of four separate soft 3D clay miniature garments arranged in a 2x2 grid, each garment "
    "centered in its quadrant with generous empty space, nothing overlapping, garment only with no person and no "
    "mannequin, displayed flat facing the viewer, symmetrical, clean simple silhouette, " + TOY + ", isolated on a "
    "flat solid medium neutral gray background (#8E8E8E), no ground shadow, no text, no labels. "
    "Top-left: a cute cream-and-dusty-rose short-sleeve dress with a rounded collar and sash. "
    "Top-right: a pastel mint short-sleeve t-shirt. "
    "Bottom-left: a pastel butter-yellow buttoned jacket with a rounded collar. "
    "Bottom-right: a pastel lavender sun hat with a wide brim and dusty-rose ribbon band."
)
P["fashion-decos"] = (
    "A clean sprite sheet of six separate soft 3D clay miniature decorative patches and trinkets arranged in a 3x2 "
    "grid (three across, two rows), each item centered in its cell with generous empty space, nothing overlapping, "
    "flat front view, " + TOY + ", isolated on a flat solid warm cream background (#FAF5EA), no text, no labels. "
    "Top-left: a dusty-rose ribbon bow. Top-middle: a cream four-hole button with a sage rim. "
    "Top-right: a butter-yellow star patch with stitched edge. Bottom-left: a pastel pink flower patch with a yellow center. "
    "Bottom-middle: a soft lavender heart patch. Bottom-right: a little cluster of three cream pearl beads."
)

# ── Minigame studio backdrops ─────────────────────────────────────────
P["stage-florist"] = (
    "Wide soft 3D clay miniature studio backdrop for a flower shop craft table: a light wooden workbench surface in "
    "the center foreground, softly blurred cream and sage flower-shop interior with tiny potted plants and hanging "
    "leaves in the background, warm golden studio light from the upper left, empty clean center space with nothing on "
    "the table, " + STYLE + ", no people, no animals, no text, no labels, full-bleed, no border."
)
P["stage-vet"] = (
    "Wide soft 3D clay miniature studio backdrop for an animal clinic care room: a clean pastel mint and cream "
    "examination counter surface in the center foreground, softly blurred cozy clinic interior with a round window "
    "and tiny shelf in the background, warm soft studio light from the upper left, empty clean center space with "
    "nothing on the counter, " + STYLE + ", no people, no animals, no text, no labels, full-bleed, no border."
)
P["stage-fashion"] = (
    "Wide soft 3D clay miniature studio backdrop for a fashion boutique atelier: a clean cream wooden atelier table "
    "surface in the center foreground, softly blurred pastel boutique interior with a round mirror and hanging "
    "ribbons in the background, warm soft studio light from the upper left, empty clean center space with nothing on "
    "the table, " + STYLE + ", no people, no mannequins, no text, no labels, full-bleed, no border."
)

GROUPS = {
    "buildings": ["building-florist", "building-vet", "building-fashion"],
    "furniture": ["shop-iso-florist", "shop-iso-vet", "shop-iso-fashion"],
    "florist": ["florist-flowers", "florist-leaves", "florist-wraps", "florist-ribbons", "florist-cards", "florist-pots"],
    "vet": ["vet-animals", "vet-tools", "vet-clues", "vet-cards"],
    "fashion": ["fashion-bases", "fashion-decos"],
    "stages": ["stage-florist", "stage-vet", "stage-fashion"],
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
        print(f"{k}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:160]}", flush=True)
        if r.returncode != 0:
            print(r.stderr[:300], flush=True)


if __name__ == "__main__":
    main()
