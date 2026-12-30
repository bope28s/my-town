#!/usr/bin/env python3
"""신규 직업 ③ 호텔리어(구름 호텔) 에셋 원본 생성 스크립트 (images CLI).

asset-src/raw/ 아래에 소프트 3D 점토·미니어처 톤 원본을 만든다.
 - building-hotelier : 구름 호텔 건물 외관 (회색 #8E8E8E 균일 배경 → 누끼)
 - shop-iso-hotelier : 호텔 가구 2×2 아이소메트릭 시트 (리셉션 데스크 · 수화물 카트 · 로비 소파 · 객실 열쇠 진열대)
 - room-hotelier     : 호텔 로비 실내 배경 (room-shell.jpg 편집 · 1005×655 구도 유지)
 - stage-hotelier    : 미니게임 무대 배경 (호텔 객실 꾸미기 작업대)
 - theme-sheet       : 1단계 객실 테마 2×2 시트 (포근 햇살 스위트 · 별빛 구름 룸 · 숲속 티룸 · 노을 바다 룸)
 - prop-sheet        : 2단계 기본 호텔 소품 3×2 시트 (미니 케이크 · 웰컴 꽃병 · 찻잔 세트 · 쿠션 · 스탠드 · 웰컴 곰)
 - gift-sheet        : 3단계 웰컴 기프트 2×2 시트 (마카롱 · 허브티 · 별쿠키 · 꽃잎 엽서)

실행: python3 scripts/gen_assets_hotelier.py [building|furniture|room|stage|themes|props|gifts ...]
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
    "sage green #A8BCA1, warm butter yellow #F2B84B, sky blue #9CC4E4, soft teal #5FBFB3, "
    "dusty rose #E8B6B5, cloud white #F6F1E7, warm wood tan #D6B99B and deep brown #554B45, "
    "soft warm studio lighting, matte handmade clay texture, chunky rounded shapes, clean simple forms, no outlines"
)

FLAT_GRAY = (
    "isolated on a perfectly flat solid medium neutral gray background (#8E8E8E) with NO cast shadow, "
    "NO ground shadow, NO reflection, NO floor plate, NO grass lawn, NO grass base, NO bushes, NO flowers "
    "on the ground; the bottom edge of the building meets the flat gray background directly"
)

BUILDING_BASE = (
    "A single charming tiny storybook hotel building, soft 3D clay miniature diorama, warm soft studio "
    "lighting, handmade matte clay texture, chunky rounded shapes, clean simple forms, no outlines. "
    "Front three-quarter view seen slightly from above (same angle as a toy dollhouse shop, we see the "
    "front facade and the right side wall), the entire building fully visible with margin, no people, "
    "no animals, no text, no letters, no numbers, no labels. "
)

SHEET_HEAD = (
    "A clean sprite sheet of four separate soft 3D miniature objects arranged in a 2x2 grid (top-left, top-right, "
    "bottom-left, bottom-right), each object centered in its quadrant with generous empty space around it, nothing "
    "overlapping or touching the middle lines. Every object is drawn in the same exact 2:1 isometric game view, "
    "aligned to a 2:1 isometric floor diamond (camera elevated 30 degrees, we see the front-left and front-right "
    "sides, consistent scale, consistent lighting), no ground shadow, " + STYLE + ", isolated on a flat solid "
    "medium neutral gray background (#8E8E8E), no text, no letters, no labels, no people. "
    "IMPORTANT: absolutely no shadow anywhere — no cast shadow, no contact shadow, no drop shadow, no floor "
    "shading and no reflection under or around any object; every object floats on one perfectly uniform flat solid "
    "medium neutral gray #8E8E8E background right up to its own crisp clay edge. "
)

P = {}
ARGS = {}

# ── 호텔리어: 구름 호텔 (꼭대기에 구름이 얹힌 아담한 호텔 건물) ──────────────
P["building-hotelier"] = (
    BUILDING_BASE
    + "This one is a tiny cloud hotel, completely different silhouette from a bakery, a schoolhouse, an observatory "
    "or a music hall — no dome, no gable schoolhouse, no shop display window. A three-story cream plaster hotel with "
    "a soft teal rounded mansard roof: a big fluffy cloud-white clay cloud rests on top of the roof like a crown, "
    "with a tiny golden star finial; the walls are warm cream with soft teal corner trim and a row of small round "
    "arched windows (each glowing warm yellow from inside) with tiny wooden shutters; a wide rounded TEAL awning "
    "with a scalloped edge covers the main entrance, over a little double door painted warm butter-yellow with brass "
    "handles; on the doorstep a tiny golden room-service counter bell sits on a little mat; a small wooden balcony "
    "on the second floor holds a tiny potted plant and a small rocking chair; a plain BLANK hanging wooden signboard "
    "with no text is mounted nicely on the front wall beside the door (left of the door) on a little brass bracket; "
    "two small cream stone steps at the door; a garland of little cloud-shaped clay puffs strung under the roofline; "
    "a tiny striped hotel valet hat emblem above the door awning (simple shape, no letters). "
    "cream plaster, teal roof, butter yellow trim, cloud white accents. " + FLAT_GRAY + "."
)

# ── 호텔 가구 2×2 아이소메트릭 시트 ──────────────────────────────────────
P["shop-iso-hotelier"] = (
    SHEET_HEAD
    + " Top-left: a chunky hotel reception desk — a curved warm-wood and cream front counter with a small brass "
    "service bell, a little key-card tray and a tiny potted plant on top, rounded corners (2:1 isometric game "
    "object view). "
    " Top-right: a neat hotel luggage cart — a small brass-framed trolley with plump cream cushion pad, stacked "
    "tiny pastel suitcases (dusty rose, mint, butter yellow) and a rolled cream blanket tied with a teal ribbon, "
    "four little round wheels (2:1 isometric game object view). "
    " Bottom-left: a cozy lobby sofa — a plump two-seater velvet sofa in soft dusty rose with two round cushions "
    "in teal and butter yellow and four short rounded wooden legs (2:1 isometric game object view). "
    " Bottom-right: a tall warm-wood room-key cabinet — a standing wooden key rack with a rounded top, little "
    "brass hooks inside holding three dangling golden keys with pastel cloud-shaped key tags, and one small "
    "drawer at the bottom (2:1 isometric game object view)."
)

# ── 호텔 로비 실내 배경 (room-shell.jpg 구도 유지 · --edit) ─────────────────────
ROOM_LOCK = (
    "Keep the room box geometry EXACTLY unchanged: same two back walls meeting at the same top corner, same "
    "wall height, same outer wall edges and wall thickness, same wooden plank floor diamond with the exact "
    "same four corners, same size and position in the frame, same camera angle and framing, same plain warm "
    "cream background and soft shadow under the room box. "
)
P["room-hotelier"] = (
    ROOM_LOCK
    + "Change only the wall surfaces and decoration into a cozy little cloud hotel lobby: on the LEFT wall soft "
    "cream-and-teal vertical striped wallpaper with deep teal wooden wainscot paneling below, a small brass "
    "wall-mounted key rack with three tiny golden keys on a cloud-shaped board and a little round golden wall "
    "clock above it; on the RIGHT wall warm cream plaster with a tall arched window with teal curtains and "
    "fluffy white cloud-shaped scalloped valance, a small wooden shelf with a tiny fluffy cloud ornament and a "
    "row of little cloud-shaped clay puffs along the top of the wall; keep the same warm honey-colored wooden "
    "plank floor unchanged. The room stays completely EMPTY of furniture: no desk, no sofa, no luggage cart, no "
    "chairs, no rug, no plants, no people, no text, no letters, no numbers, no labels. Soft 3D clay miniature "
    "dollhouse style, matte handmade clay texture, warm sunny afternoon light with soft teal accents."
)
ARGS["room-hotelier"] = ["--edit", os.path.join(ROOT, "public", "assets", "room", "room-shell.jpg")]

# ── 미니게임 무대 배경 ────────────────────────────────────────────────
P["stage-hotelier"] = (
    "Wide soft 3D clay miniature hotel-room decorating workshop backdrop: a clean warm honey-wood work table "
    "surface in the center foreground, softly blurred cozy cloud hotel room in the background with a big arched "
    "window with teal curtains, fluffy white clay clouds and tiny golden stars on the wall, a little brass "
    "room-service bell on a side shelf, stacks of folded cream towels and a small key with a cloud tag, "
    "a warm lamp glow from the upper right, empty clean center table space with nothing on the table, " + STYLE
    + ", no people, no text, no letters, no labels, full-bleed, no border."
)

# ── 1단계 객실 테마 2×2 시트 (네 컷 모두 같은 구도 · 흰 이불 침대) ───────────
THEME_SHARED = (
    "Each quadrant holds one complete rounded-corner square miniature clay diorama room card centered in its "
    "quadrant with a clean margin of flat neutral gray (#8E8E8E) all around the card, no shadow, no people, no "
    "characters, no animals, no text, no letters, no labels, slightly elevated front view looking into the room "
    "like a dollhouse cutaway, full scene fills the card. "
    "ALL FOUR ROOMS MUST SHARE THE EXACT SAME LAYOUT AND CAMERA: a plump cozy double bed sits in the lower-left "
    "center of the room with a PLAIN PURE-WHITE smooth duvet and two white pillows (NO color on the duvet, it must "
    "be pure white); a small round wooden NIGHTSTAND stands directly to the left of the bed; a small EMPTY round "
    "side table stands in the lower-right corner; a big round window is on the right back wall with a windowsill; "
    "a small EMPTY floating wall shelf is mounted on the left back wall above the bed headboard; the floor in the "
    "bottom center in front of the bed is empty. No other furniture, no rug, no pictures, no plants on the floor. "
    + STYLE + ". "
)
P["theme-sheet"] = (
    "A clean sprite sheet of four separate soft 3D clay miniature hotel-room scenes arranged in a 2x2 grid "
    "(top-left, top-right, bottom-left, bottom-right). " + THEME_SHARED
    + " Top-left, SUNNY SUITE: warm butter-cream walls with soft golden dots, honey wooden floor, butter-yellow "
    "curtains on the round window with bright sunny sky outside, a tiny smiling clay sun ornament on the wall "
    "shelf, golden afternoon light. "
    " Top-right, STARRY CLOUD ROOM: soft sky-blue walls painted with fluffy white clay clouds, a crescent moon and "
    "tiny golden stars, pale blue-grey floor, deep indigo night sky with stars and a crescent moon outside the "
    "round window, teal curtains. "
    " Bottom-left, FOREST TEA ROOM: sage-green walls with soft birch-tree trunk stripes and little leaf garlands, "
    "warm olive wooden floor, green curtains on the round window with sunlit green forest trees outside, tiny "
    "mushroom ornament on the wall shelf. "
    " Bottom-right, SUNSET SEA ROOM: soft coral and peach walls with little shell shapes, pale sand-colored "
    "floor, rose curtains on the round window with an orange-pink ocean sunset outside, a little sailboat "
    "ornament on the wall shelf."
)

# ── 2단계 기본 호텔 소품 3×2 시트 ─────────────────────────────────────
P["prop-sheet"] = (
    "A clean sprite sheet of six separate tiny soft 3D clay miniature hotel welcome props arranged in a 3x2 grid "
    "(three columns, two rows), each object centered in its cell with generous empty space around it, nothing "
    "overlapping or touching the grid lines, all at the same consistent scale, front view, no ground shadow, no "
    "cast shadow, " + STYLE + ", isolated on a perfectly flat solid medium neutral gray background (#8E8E8E), "
    "no text, no letters, no labels. "
    " Top row: a tiny white iced mini cake with one strawberry and a tiny gold candle on a little cake stand; "
    "a small pastel cream ceramic vase holding a neat bunch of soft pink and butter-yellow flowers with green "
    "leaves; a little glass tea set — a plump teapot and two tiny cups on a small wooden tray. "
    " Bottom row: a plump round teal velvet cushion with a little golden tassel; a cozy little bedside table lamp "
    "with a cream shade and warm glowing bulb and a wooden base; a tiny welcoming plush teddy bear in honey brown "
    "with a teal ribbon bow around its neck."
)

# ── 3단계 웰컴 기프트 2×2 시트 ────────────────────────────────────────
P["gift-sheet"] = (
    "A clean sprite sheet of four separate tiny soft 3D clay miniature hotel welcome gifts arranged in a 2x2 grid "
    "(top-left, top-right, bottom-left, bottom-right), each object centered in its quadrant with generous empty "
    "space around it, nothing overlapping or touching the grid lines, all at the same consistent scale, front "
    "view, no ground shadow, no cast shadow, " + STYLE + ", isolated on a perfectly flat solid medium neutral gray "
    "background (#8E8E8E), no text, no letters, no labels. "
    " Top-left: a little plate of pastel macarons stacked in a tiny tower (dusty rose, mint, butter yellow). "
    " Top-right: a small glass teapot of golden herbal tea with floating green leaves and a tiny cup on a wooden "
    "tray. "
    " Bottom-left: a little cream plate of butter-yellow star-shaped cookies with a dusting of sparkle sugar. "
    " Bottom-right: a cream paper envelope with a pink pressed flower petal and a tiny heart wax seal, with a "
    "couple of soft pink petals beside it."
)

GROUPS = {
    "building": ["building-hotelier"],
    "furniture": ["shop-iso-hotelier"],
    "room": ["room-hotelier"],
    "stage": ["stage-hotelier"],
    "themes": ["theme-sheet"],
    "props": ["prop-sheet"],
    "gifts": ["gift-sheet"],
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
        cmd = ["images", P[k], "--out", out_rel] + ARGS.get(k, [])
        r = subprocess.run(cmd, capture_output=True, text=True)
        print(f"{k}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:400]}", flush=True)
        if r.returncode != 0:
            print(r.stderr[:600], flush=True)


if __name__ == "__main__":
    main()
