#!/usr/bin/env python3
"""v0.3.2 통짜 v2 인형 원본 생성기 (`images` CLI 사용).

새로 추가한 원본(asset-src/raw/char-{hair}-{outfit}.png):
  - 긴 웨이브 헤어(long) × 일반 의상 4종
  - 제빵사 앞치마(baker_apron) · 제빵사 조리복(baker_chef) × 헤어 5종
  - 깨끗한 정면 둥근 안경(cp-acc-glasses) — 접히거나 어긋난 다리 없음

기존 20종(bob/short/ponytail/bun/cap × dress/overalls/tee/hoodie)은
scripts/gen_assets.py 의 CHAR_HEAD 프롬프트 그대로 생성된 원본을 그대로 쓴다.
(cap 은 헤어가 아니라 소품 '베레모'로 옮겨졌고, 기준 헤어는 bob·short·ponytail·bun·long 5종)

이후 `scripts/build_char_v2.py` 가 투명 프레임·분리 마스크·표정 패치·소품 스프라이트를
public/assets/char-v032/ 에 만든다.

사용: python3 scripts/gen_char_v2.py [long|apron|chef|glasses|all]
  환경변수 FORCE=1 이면 기존 파일도 다시 생성.
"""
import os
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
RAW = os.path.join(ROOT, "asset-src", "raw")

STYLE = (
    "soft 3D clay and felt miniature diorama style, cozy storybook palette of cream #FAF5EA, "
    "sage green #A8BCA1, wood tan #D6B99B, dusty rose #E8B6B5, deep brown #554B45, "
    "soft warm studio lighting, matte handmade texture"
)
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
    "long": "long soft wavy flowing hair falling past the shoulders with soft center-parted bangs in warm chestnut brown",
    # 라운드10-2차 — 남자아이 헤어 3종
    "buzz": "very short cropped boyish hair, closely trimmed on the sides with a short fuzzy top in warm chestnut brown",
    "side": "neat side-parted short boyish hair combed smoothly to one side with a clean forehead-revealing fringe in warm chestnut brown",
    "curly": "fluffy short curly hair with soft bouncy ringlets in warm chestnut brown",
}
# 라운드10-2차 — 남자아이 복장 3종 (기존 복장처럼 주 색은 세이지 그린)
BOY_OUTFITS = {
    "shirt": "wearing a long-sleeve collared button-up shirt in soft sage green (#A8BCA1) with a cream collar, cream cuffs and small cream buttons, and warm taupe-brown trousers",
    "vest": "wearing a cozy knitted sweater vest in soft sage green (#A8BCA1) over a cream long-sleeve shirt, and warm taupe-brown trousers",
    "sweater": "wearing a cozy crew-neck knit sweater in soft sage green (#A8BCA1) with ribbed cuffs and hem, and warm taupe-brown trousers",
}
ALL_HAIRS = ["bob", "short", "ponytail", "bun", "long", "buzz", "side", "curly"]
ALL_OUTFITS = ["dress", "overalls", "tee", "hoodie", "baker_apron", "baker_chef", "vet_coat", "shirt", "vest", "sweater"]
GENERAL_OUTFITS = {
    "dress": "wearing a long-sleeve A-line dress in soft sage green (#A8BCA1) with a small cream collar",
    "overalls": "wearing a long-sleeve striped shirt in sage green (#A8BCA1) and cream under bib overalls in soft sage green (#A8BCA1)",
    "tee": "wearing a t-shirt in soft sage green (#A8BCA1) with cream shorts",
    "hoodie": "wearing a cozy hoodie in soft sage green (#A8BCA1) with a front pocket and cream leggings",
}
BAKER_OUTFITS = {
    "baker_apron": "wearing a cream long-sleeve baker shirt under a soft sage green (#A8BCA1) bib apron tied at the waist with a front pocket and a small wooden spoon tucked in the pocket, and warm taupe-brown trousers",
    "baker_chef": "wearing a soft sage green (#A8BCA1) double-breasted chef coat with two rows of small cream buttons and a cream neckerchief scarf, and warm taupe-brown trousers",
}
GLASSES_PROMPT = (
    "A single pair of cute round soft 3D clay eyeglasses, clean front view: two perfectly round warm-brown clay round "
    "frames (chunky rounded rims) joined by a short soft curved bridge in the middle, small rounded hinge nubs on the "
    "outer left and outer right edges, the folded temple arms are tucked straight behind the rims and NOT visible "
    "through the lenses (no arms, no bars, no diagonal sticks crossing behind or through the lenses), clean clear "
    "lenses with a soft pale blue glassy tint and gentle glossy sheen, symmetric, glasses only, no face, no head, "
    "no eyes, soft 3D miniature clay toy style, matte handmade clay texture, chunky rounded shapes, soft warm studio "
    "lighting, no outlines, isolated and centered on a flat solid warm cream background (#FAF5EA), no ground shadow, "
    "no text, no labels."
)


OUTFIT_DESC_ALL = {
    "dress": "wearing a long-sleeve A-line dress in soft sage green (#A8BCA1) with a small cream collar",
    "overalls": "wearing a long-sleeve striped shirt in sage green (#A8BCA1) and cream under bib overalls in soft sage green (#A8BCA1)",
    "tee": "wearing a t-shirt in soft sage green (#A8BCA1) with cream shorts",
    "hoodie": "wearing a cozy hoodie in soft sage green (#A8BCA1) with a front pocket and cream leggings",
    "baker_apron": BAKER_OUTFITS["baker_apron"],
    "baker_chef": BAKER_OUTFITS["baker_chef"],
    "vet_coat": "wearing a white doctor's lab coat over a mint green shirt, and cream trousers",
    "shirt": BOY_OUTFITS["shirt"],
    "vest": BOY_OUTFITS["vest"],
    "sweater": BOY_OUTFITS["sweater"],
}


def jobs_for(group):
    jobs = []
    if group in ("long", "all"):
        for o, desc in GENERAL_OUTFITS.items():
            jobs.append((f"char-long-{o}", CHAR_HEAD + f"The character has {HAIR_DESC['long']} and is {desc}, with small tan shoes."))
    if group in ("apron", "all"):
        for h, hd in HAIR_DESC.items():
            jobs.append((f"char-{h}-baker_apron", CHAR_HEAD + f"The character has {hd} and is {BAKER_OUTFITS['baker_apron']}, with small tan shoes."))
    if group in ("chef", "all"):
        for h, hd in HAIR_DESC.items():
            jobs.append((f"char-{h}-baker_chef", CHAR_HEAD + f"The character has {hd} and is {BAKER_OUTFITS['baker_chef']}, with small tan shoes."))
    if group in ("glasses", "all"):
        jobs.append(("cp-acc-glasses", GLASSES_PROMPT))
    if group in ("boyhairs", "boyall"):
        # 새 남자아이 헤어 3종 × 전체 복장 10종 (30장)
        for h in ("buzz", "side", "curly"):
            for o in ALL_OUTFITS:
                desc = OUTFIT_DESC_ALL[o]
                jobs.append((f"char-{h}-{o}", CHAR_HEAD + f"The character has {HAIR_DESC[h]} and is {desc}, with small tan shoes."))
    if group in ("boyoutfits", "boyall"):
        # 기존 헤어 5종 × 새 남자아이 복장 3종 (15장)
        for h in ("bob", "short", "ponytail", "bun", "long"):
            for o in ("shirt", "vest", "sweater"):
                jobs.append((f"char-{h}-{o}", CHAR_HEAD + f"The character has {HAIR_DESC[h]} and is {BOY_OUTFITS[o]}, with small tan shoes."))
    return jobs


def main():
    groups = sys.argv[1:] or ["all"]
    for g in groups:
        for key, prompt in jobs_for(g):
            out = os.path.join(RAW, f"{key}.png")
            if os.path.exists(out) and os.environ.get("FORCE") != "1":
                print("skip (exists)", key)
                continue
            out_rel = os.path.relpath(out, WS)
            t0 = time.time()
            r = subprocess.run(["images", prompt, "--out", out_rel], capture_output=True, text=True)
            print(f"{key}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:110]}")
            if r.returncode != 0:
                print(r.stderr[:300])


if __name__ == "__main__":
    main()
