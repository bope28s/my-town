/**
 * 작은 마을 v2.3 (Phase 2 · 축 3) — 10개 직업 ‘마을 흔적’ 실화면 검증 + 스크린샷 (Playwright)
 *
 * 산출물: screenshots/v2-3/<해상도>/*.png + report-<해상도>.json
 *   01-title / 02-interior-story-offer / 03-village-overview /
 *   04-trace-baker / 05-trace-florist / 06-trace-farmer-stall / 07-trace-vet / 08-trace-artist /
 *   09-trace-composer / 10-trace-teacher-board / 11-story-board-modal / 12-trace-hotelier /
 *   13-trace-fashion-walk / 14-daily-talk / 15-trace-stargazer-evening
 *
 * 실행(빌드 후): TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib \
 *   node scripts/v2-3_verify.mjs            (기본 844×390 · 1280×800 · 667×320)
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'screenshots', 'v2-3');
fs.mkdirSync(OUT_ROOT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4524);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALL_RES = [[844, 390], [1280, 800], [667, 320]];
const RES_FILTER = process.env.RES ? process.env.RES.split(',').map((s) => s.split('x').map(Number)) : null;
const RESLIST = RES_FILTER ?? ALL_RES;
const HEAD = (() => {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
  } catch {
    return '';
  }
})();

const BAKER_OK = {
  kind: 'baker',
  layers: [
    { sponge: 'vanilla', cream: 'strawberry' },
    { sponge: 'vanilla', cream: 'strawberry' },
    { sponge: 'vanilla', cream: 'strawberry' },
  ],
  fillings: ['strawberry'],
  bake: 'perfect',
  bakeMeter: 0.5,
  icing: 'pink',
  icingStyle: 'smooth',
  toppings: [{ id: 'strawberry', x: 0, y: 0, rot: 0 }],
};

const VET_OK = {
  kind: 'vet',
  animal: 'dog',
  clues: ['tummy'],
  formula: { ingredients: ['ginseng', 'honey'], main: 'ginseng', grind: 2, heat: 'low' },
  remedyName: '활력 충전 인삼 시럽',
  form: 'syrup',
  formColor: '#E8B84C',
  matched: true,
  reactionId: 'r1',
  reactionTitle: '활력 충전!',
  reactionLine: '꼬리가 힘차게 흔들려요!',
  card: 'heart',
};

const PAYLOADS = {
  "florist": {
    "kind": "florist",
    "style": "bouquet",
    "flower": "rose",
    "leaf": "green",
    "trimmed": 2,
    "water": 0.55,
    "waterLevel": "perfect",
    "wrap": "none",
    "ribbon": "lavender",
    "card": "heart",
    "rev": 2,
    "vessel": "vase",
    "vesselColor": "cream",
    "stems": [
      {
        "flower": "rose",
        "tint": "pink",
        "slot": 0,
        "bloom": 3
      },
      {
        "flower": "tulip",
        "tint": "butter",
        "slot": 1,
        "bloom": 3
      },
      {
        "flower": "daisy",
        "tint": "white",
        "slot": 2,
        "bloom": 3
      }
    ],
    "leaves": [
      {
        "kind": "green",
        "slot": 0
      }
    ],
    "care": {
      "water": 55,
      "sun": 50,
      "nutrient": 45
    },
    "trimmedLeaves": 2,
    "surpriseId": "vase-rose-tulip-daisy-pink",
    "surpriseTitle": "알록달록 장미·튤립·데이지 꽃꽂이",
    "surpriseLine": "분홍빛이 몽글몽글 번져요. 봄날의 정원이 집으로 들어왔어요! 도자기 꽃병 위로 꽃들이 살랑살랑 고개를 내밀었어요."
  },
  "composer": {
    "kind": "composer",
    "instrument": "musicbox",
    "mood": "cozy",
    "notes": [
      {
        "beat": 0,
        "pitch": 0
      },
      {
        "beat": 1,
        "pitch": 2
      },
      {
        "beat": 2,
        "pitch": 4
      },
      {
        "beat": 3,
        "pitch": 5
      },
      {
        "beat": 4,
        "pitch": 3
      }
    ],
    "cover": "record",
    "sticker": "none",
    "seal": null,
    "sealColor": "#E8B84C"
  },
  "stargazer": {
    "kind": "stargazer",
    "tone": "indigo",
    "constellation": "rabbit",
    "focus": 0.5,
    "clarity": 1,
    "edges": [
      0,
      1,
      2,
      3,
      4
    ],
    "vessel": "jar",
    "bead": "gold",
    "ribbon": "pink",
    "charm": "star"
  },
  "teacher": {
    "kind": "teacher",
    "hero": "rabbit",
    "place": "cabin",
    "event": "lostkey",
    "stickers": [],
    "bubbles": [
      null,
      null,
      null
    ],
    "bubbleSide": [
      "left",
      "left",
      "left"
    ],
    "cover": "linen",
    "ribbon": "red",
    "coverSticker": "none",
    "titleIdx": 1
  },
  "hotelier": {
    "kind": "hotelier",
    "theme": "sunny",
    "bedding": "cream",
    "light": "morning",
    "placements": [],
    "card": "cozy",
    "seal": "mint",
    "gift": "macaron"
  },
  "farmer": {
    "kind": "farmer",
    "layout": "beds4",
    "plants": [
      {
        "crop": "strawberry",
        "growth": 3
      },
      {
        "crop": "strawberry",
        "growth": 3
      },
      {
        "crop": "carrot",
        "growth": 3
      },
      {
        "crop": "tomato",
        "growth": 3
      }
    ],
    "harvested": [
      "strawberry",
      "strawberry",
      "carrot",
      "tomato"
    ],
    "basket": "wicker",
    "ribbon": "pink",
    "tag": "heart"
  },
  "artist": {
    "kind": "artist",
    "topic": "flower",
    "ratio": "square",
    "frame": "wood",
    "seal": "heart",
    "marks": [
      {
        "kind": "bleed",
        "color": "#A9C7E8",
        "x": 0.35,
        "y": 0.4,
        "size": 0.42
      },
      {
        "kind": "bleed",
        "color": "#F4B5C3",
        "x": 0.6,
        "y": 0.52,
        "size": 0.34
      },
      {
        "kind": "stroke",
        "color": "#4F7A45",
        "size": 0.03,
        "pts": [
          [
            0.45,
            0.72
          ],
          [
            0.5,
            0.55
          ],
          [
            0.52,
            0.4
          ]
        ]
      },
      {
        "kind": "stroke",
        "color": "#E8B84C",
        "size": 0.05,
        "pts": [
          [
            0.3,
            0.32
          ],
          [
            0.4,
            0.22
          ],
          [
            0.52,
            0.3
          ]
        ]
      }
    ]
  },
  "fashion": {
    "kind": "fashion",
    "base": "dress",
    "strokes": [],
    "patterns": [],
    "decos": [],
    "rev": 2,
    "fabric": "cotton",
    "dye": {
      "a": "berry",
      "b": "peach",
      "mix": 35
    },
    "dyeStyle": "twotone"
  }
};

const ALL_SHOPS = [
  ['p2', 'florist', '꽃송이 꽃집'],
  ['p3', 'vet', '몽글 동물병원'],
  ['p4', 'fashion', '반짝 부티크'],
  ['p6', 'artist', '알록 화실'],
  ['p5', 'farmer', '햇살 농장'],
  ['p7', 'composer', '별빛 음악실'],
  ['p10', 'stargazer', '별빛 천문대'],
  ['p9', 'teacher', '무지개 학교'],
  ['p8', 'hotelier', '구름 호텔'],
];

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
for (let i = 0; i < 120; i++) {
  try {
    const r = await fetch(URL);
    if (r.ok) break;
  } catch {
    /* retry */
  }
  await sleep(200);
}
const browser = await chromium.launch({ executablePath: CHROME, args: LAUNCH_ARGS });

let results = [];
let OUT = OUT_ROOT;
const errorsByStage = {};
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail: String(detail ?? '') });
  console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function openCtx(width, height) {
  const isMobile = width <= 900;
  // 데스크톱(1280×800)은 실제 PC 처럼 DPR 1, 모바일 가로(844·667)는 고밀도 화면처럼 DPR 2
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width >= 1000 ? 1 : 2, isMobile, hasTouch: isMobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  let stage = 'boot';
  const setStage = (s) => {
    stage = s;
  };
  page.on('console', (m) => {
    if (m.type() === 'error') (errorsByStage[stage] ??= []).push(m.text().slice(0, 240));
  });
  page.on('pageerror', (e) => (errorsByStage[stage] ??= []).push(`pageerror: ${String(e).slice(0, 240)}`));
  return { ctx, page, setStage };
}

const shot = async (page, name) => {
  // 소프트웨어 GPU(SwiftShader)에서 스크린샷 캡처가 한 번씩 실패할 수 있어 잠시 뒤 다시 시도한다
  for (let i = 0; i < 4; i++) {
    try {
      await page.screenshot({ path: path.join(OUT, name) });
      return;
    } catch (e) {
      if (i === 3) throw e;
      await sleep(700 * (i + 1));
    }
  }
};
const rectOf = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return null;
    const b = el.getBoundingClientRect();
    if (b.width < 2 || b.height < 2) return null;
    return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
  }, sel);
const overlaps = (a, b) => !!a && !!b && !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t);
const inViewport = (r, W, H) => !!r && r.l >= -1 && r.t >= -1 && r.r <= W + 1 && r.b <= H + 1;
const viewportOverlap = (r, W, H) => !!r && r.r > 0 && r.l < W && r.b > 0 && r.t < H;

async function createVillage(page) {
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(500);
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(250);
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(250);
  await page.locator('[data-testid=village-name-input]').fill('흔적 마을');
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(250);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.evaluate(() => document.querySelector('[data-testid=enter-village-btn]')?.click());
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
  await sleep(1600);
  const okBtn = page.locator('[data-testid=village-opening-ok]');
  if (await okBtn.count()) {
    await okBtn.click();
    await sleep(400);
  }
}
const dismissConfirm = async (page) => {
  const btn = page.locator('[data-testid=village-enter-no]');
  if ((await btn.count()) > 0) {
    await btn.click().catch(() => {});
    await sleep(250);
  }
};
const goVillage = async (page) => {
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(1100);
};
const snap = (page) => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot?.() ?? null);
const centerOn = async (page, x, y, z) => {
  await page.evaluate((o) => window.__MT_VILLAGE__?.centerOn?.(o.x, o.y, o.z), { x, y, z });
  // 카메라가 날아가는 중이면 좌표가 움직인다 — 멈출 때까지 기다린다
  const t0 = Date.now();
  while (Date.now() - t0 < 4000) {
    const flying = await page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot?.()?.view?.flying ?? false);
    if (!flying) break;
    await sleep(120);
  }
  await sleep(320);
};

async function buildAll(page, list) {
  return page.evaluate(async (shops) => {
    const st0 = window.__MY_TOWN__.getState();
    await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 12000 } });
    for (const [plotId, jobId, shopName] of shops) {
      const s = window.__MY_TOWN__.getState();
      s.dismissGrowthCelebration();
      s.openBuildShop(plotId);
      await new Promise((r) => setTimeout(r, 60));
      const ok = await window.__MY_TOWN__.getState().buildShopWithPreset(jobId, shopName);
      if (!ok) return { ok: false, at: jobId };
      window.__MY_TOWN__.getState().dismissGrowthCelebration();
      await new Promise((r) => setTimeout(r, 60));
    }
    window.__MY_TOWN__.getState().dismissGrowthCelebration();
    await window.__MY_TOWN__.getState()._saveNow(null);
    return { ok: true, buildings: window.__MY_TOWN__.getState().data.buildings.length };
  }, list);
}

async function seedWorks(page, payloads) {
  return page.evaluate(async (p) => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    const now = Date.now();
    const mk = (id, jobId, title, payload, t) => ({ id, villageId: d.village.id, jobId, type: 'free', title, payload, createdAt: t, updatedAt: t, version: 1 });
    const works = [
      mk('w-tr-baker', 'baker', '딸기 케이크', p.baker, now - 9000),
      mk('w-tr-florist', 'florist', '봄날 꽃다발', p.florist, now - 8000),
      mk('w-tr-vet', 'vet', '활력 충전 인삼 시럽', p.vet, now - 7000),
      mk('w-tr-fashion', 'fashion', '별빛 드레스', p.fashion, now - 6000),
      mk('w-tr-artist', 'artist', '봄꽃 정원', p.artist, now - 5000),
      mk('w-tr-farmer', 'farmer', '햇살 수확 바구니', p.farmer, now - 4000),
      mk('w-tr-composer', 'composer', '별빛 자장가', p.composer, now - 3000),
      mk('w-tr-stargazer', 'stargazer', '토끼 별자리 그릇', p.stargazer, now - 2000),
      mk('w-tr-teacher', 'teacher', '토끼의 반짝 열쇠', p.teacher, now - 1000),
      mk('w-tr-hotelier', 'hotelier', '포근한 햇살 스위트', p.hotelier, now - 500),
    ];
    const curedVisitors = [
      { id: 'cured-dog', animal: 'dog', animalName: '강아지', remedyName: '활력 충전 시럽', workTitle: '활력 충전!', form: 'syrup', color: '#E8B84C', curedAt: now - 1000, day: 1 },
      { id: 'cured-cat', animal: 'cat', animalName: '고양이', remedyName: '포근 시럽', workTitle: '포근 충전!', form: 'syrup', color: '#E8B6B5', curedAt: now - 900, day: 1 },
    ];
    const existingIds = new Set(d.works.map((w) => w.id));
    const add = works.filter((w) => !existingIds.has(w.id));
    await st._saveNow({ ...d, works: [...d.works, ...add], village: { ...d.village, day: 1, curedVisitors, dayActions: 0, dayPhase: 'morning' } });
    return { works: window.__MY_TOWN__.getState().data.works.length };
  }, payloads);
}

async function runFlow(W, H) {
  OUT = path.join(OUT_ROOT, `${W}x${H}`);
  fs.mkdirSync(OUT, { recursive: true });
  results = [];
  console.log(`\n══════ ${W}×${H} ══════`);
  const { ctx, page, setStage } = await openCtx(W, H);
  const t0 = Date.now();
  const Z = W <= 700 ? 1.35 : 0.95;

  // 1) 타이틀 · 버전 v2.3
  setStage('title');
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(900);
  await shot(page, '01-title.png');
  const build = await page.evaluate(() => document.querySelector('[data-testid=title-build]')?.textContent?.trim() ?? '');
  check(`${W}×${H} 타이틀 — 버전 표기 v2.3 · <short-sha>`, /^v2\.3 · [0-9a-f]{7}$/.test(build) && build.endsWith(HEAD), `${build} (HEAD ${HEAD})`);

  // 2) 새 마을 → 첫 가게(빵집) → 실내 이야기 카드(v2.2 회귀: 패널·버튼 비겹침)
  setStage('opening');
  await createVillage(page);
  setStage('interior-offer');
  await page.evaluate(async () => {
    window.__MY_TOWN__.getState().openBuildShop('p1');
    await new Promise((r) => setTimeout(r, 80));
    await window.__MY_TOWN__.getState().buildShopWithPreset('baker', '달콤 베이커리');
    window.__MY_TOWN__.getState().dismissGrowthCelebration();
    await new Promise((r) => setTimeout(r, 120));
    await window.__MY_TOWN__.getState()._saveNow(null);
  });
  await sleep(1400);
  await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('baker'));
  await sleep(1800);
  const offerRect = await rectOf(page, '[data-testid=story-talk-card][data-phase=offer]');
  const panelRect = await rectOf(page, '[data-testid=interior-play-panel]');
  const makeRect = await rectOf(page, '[data-testid=make-free-btn]');
  const orderRect = await rectOf(page, '[data-testid=bake-start-btn]');
  check(`${W}×${H} v2.2 회귀 — 실내 이야기 카드 표시·화면 안`, !!offerRect && inViewport(offerRect, W, H), JSON.stringify(offerRect));
  check(`${W}×${H} v2.2 회귀 — 이야기 카드 ↔ [만들기]/[주문 받기] 버튼·패널 겹침 없음`, !overlaps(offerRect, makeRect) && !overlaps(offerRect, orderRect) && !overlaps(offerRect, panelRect), `card=${JSON.stringify(offerRect)} make=${JSON.stringify(makeRect)}`);
  const hitMake = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=make-free-btn]');
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return !!top && (top === el || el.contains(top) || top.contains(el));
  });
  check(`${W}×${H} v2.2 회귀 — [만들기] 버튼이 실제로 눌리는 자리`, hitMake === true);
  await shot(page, '02-interior-story-offer.png');
  if (await page.locator('[data-testid=story-talk-accept]').count()) {
    await page.locator('[data-testid=story-talk-accept]').click();
    await sleep(600);
  }

  // 3) 10개 가게 마을 + 10개 직업 대표 작품 시드 → 마을 흔적
  setStage('build-all');
  await goVillage(page);
  await sleep(400);
  await dismissConfirm(page);
  const built = await buildAll(page, ALL_SHOPS);
  check(`${W}×${H} 10개 가게 마을 준비`, built.ok && built.buildings === 10, JSON.stringify(built));
  await goVillage(page);
  await sleep(1400);
  await dismissConfirm(page);

  setStage('seed-works');
  const seeded = await seedWorks(page, { ...PAYLOADS, baker: BAKER_OK, vet: VET_OK });
  check(`${W}×${H} 10개 직업 대표 작품 10개 + 완치 동물 2마리 시드`, seeded.works === 10, JSON.stringify(seeded));
  await goVillage(page);
  await sleep(1400);
  await dismissConfirm(page);

  // 흔적 10개 + 작품 그림 에셋 + 호텔 웰컴 손님이 모두 그려질 때까지 기다린다
  let s0 = null;
  let traceWaitDetail = '';
  const waitT0 = Date.now();
  while (Date.now() - waitT0 < 45000) {
    const s = await snap(page);
    const tr = s?.traces ?? [];
    const needReady = ['baker', 'florist', 'vet', 'farmer', 'artist', 'teacher'];
    const notReady = needReady.filter((k) => tr.find((x) => x.kind === k)?.extra?.artReady !== true);
    const hotel = tr.find((x) => x.kind === 'hotelier');
    traceWaitDetail = `traces=${tr.length} notReady=${notReady.join(',')} guestDrawn=${hotel?.extra?.guestDrawn}`;
    if (tr.length === 10 && notReady.length === 0 && hotel?.extra?.guestDrawn === true) {
      s0 = s;
      break;
    }
    await sleep(450);
  }
  check(`${W}×${H} 마을 흔적 10개 표시(작품 그림·호텔 손님까지 준비)`, !!s0, traceWaitDetail);
  if (!s0) s0 = await snap(page);
  const byKind = Object.fromEntries((s0?.traces ?? []).map((t) => [t.kind, t]));
  check(`${W}×${H} 흔적 — 10개 직업 모두(제빵·꽃집·수의·패션·예술·농부·작곡·별지기·교사·호텔)`, ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'].every((k) => !!byKind[k]), Object.keys(byKind).join(','));
  check(`${W}×${H} 흔적 — 작품 제목이 그 직업의 대표 작품(최신)이다`, byKind.baker?.title === '딸기 케이크' && byKind.florist?.title === '봄날 꽃다발' && byKind.farmer?.title === '햇살 수확 바구니' && byKind.teacher?.title === '토끼의 반짝 열쇠', `${byKind.baker?.title} / ${byKind.florist?.title} / ${byKind.farmer?.title} / ${byKind.teacher?.title}`);
  check(`${W}×${H} 흔적 — 꽃집은 화단 두 곳 곁(2자리)에 선다`, (byKind.florist?.extra?.spots ?? []).length === 2, JSON.stringify(byKind.florist?.extra?.spots));
  check(`${W}×${H} 흔적 — 농부 바구니는 장터 노점 위(onStall)`, byKind.farmer?.extra?.onStall === true, String(byKind.farmer?.extra?.onStall));
  check(`${W}×${H} 흔적 — 수의사 완치 동물 리본·돌봄 선반(완치 2마리)`, byKind.vet?.extra?.ribbon === true && byKind.vet?.extra?.curedCount === 2, JSON.stringify(byKind.vet?.extra));
  check(`${W}×${H} 흔적 — 패션 대표 옷은 부티크 크루가 입는다(파생 대표 착용)`, byKind.fashion?.extra?.derived === true && !!byKind.fashion?.extra?.wearerId, JSON.stringify(byKind.fashion?.extra));
  check(`${W}×${H} 흔적 — 호텔 웰컴 입간판 곁에 손님 1명`, !!byKind.hotelier?.extra?.guest && byKind.hotelier?.extra?.guestDrawn === true, JSON.stringify(byKind.hotelier?.extra));
  check(`${W}×${H} 흔적 — 아침에는 별지기 별자리가 하늘에 뜨지 않는다(저녁 전용)`, byKind.stargazer?.visible === false && s0?.tracesSky?.visible === false, JSON.stringify(s0?.tracesSky));
  check(`${W}×${H} 흔적 — 아침 별점 계산(별자리 이름·이은 선 5개)`, s0?.tracesSky?.constellation?.includes('별자리') && (s0?.tracesSky?.edges ?? []).length === 5, JSON.stringify(s0?.tracesSky));

  // 4) 마을 전체 컷
  setStage('overview');
  await page.evaluate(() => window.__MT_VILLAGE__?.resetView?.());
  await sleep(1100);
  await shot(page, '03-village-overview.png');
  await page.evaluate(() => window.__MT_VILLAGE__?.focusView?.());
  await sleep(800);

  // 스포트라이트 전에는 안내 바를 닫아 화면을 가리지 않게 한다
  const closeHint = async () => {
    for (let i = 0; i < 8; i++) {
      const r = await rectOf(page, '[data-testid=village-hint-wrap]');
      if (!r) return;
      await page.evaluate(() => document.querySelector('[data-testid=village-hint-close]')?.click?.());
      await sleep(350);
    }
  };
  await closeHint();
  // 5) 흔적 스포트라이트 컷 — 최대 배율로 당겨 흔적이 화면 안에 들어오는지 검사 + 가까운 크롭 컷
  const spot = async (kind, cx, cy, file) => {
    await centerOn(page, cx, cy, Z); // 날아가는 카메라가 멈출 때까지 기다린다 (z=2.4 상한)
    await page.evaluate(() => window.__MT_VILLAGE__?.zoomBy?.(1.334)); // 최대 배율 z=3.2 로 한 단계 더 당긴다
    await sleep(500);
    const s = await snap(page);
    const t = (s?.traces ?? []).find((x) => x.kind === kind);
    check(`${W}×${H} 흔적 컷 — ${kind} 화면 안`, !!t && viewportOverlap(t.client, W, H), JSON.stringify(t?.client ?? null));
    await shot(page, file);
    if (t && t.client && W < 1000) {
      // 데스크톱(1280)은 화면 자체가 커서 크롭을 따로 만들지 않는다(캡처 횟수를 줄여 소프트웨어 GPU 부담을 덜기)
      const cxm = (t.client.l + t.client.r) / 2;
      const cym = (t.client.t + t.client.b) / 2;
      const cw = Math.min(W, 360);
      const ch = Math.min(H, 260);
      const cl = Math.max(0, Math.min(W - cw, Math.round(cxm - cw / 2)));
      const ct = Math.max(0, Math.min(H - ch, Math.round(cym - ch / 2)));
      await page.screenshot({ path: path.join(OUT, `crop-${file}`), clip: { x: cl, y: ct, width: cw, height: ch } });
    }
    return s;
  };
  setStage('trace-spots');
  await spot('baker', 1150, 985, '04-trace-baker.png');
  await spot('florist', 938, 700, '05-trace-florist.png');
  const sFarmer = await spot('farmer', 1245, 955, '06-trace-farmer-stall.png');
  const sVet = await spot('vet', 1717, 245, '07-trace-vet.png');
  check(`${W}×${H} 완치 동물 2마리가 동물병원 앞마당에 보인다`, (sVet?.curedVisitors ?? []).length === 2, JSON.stringify((sVet?.curedVisitors ?? []).map((c) => c.animal)));
  await spot('artist', 403, 655, '08-trace-artist.png');
  await spot('composer', 1583, 860, '09-trace-composer.png');
  const sTeacher = await spot('teacher', 523, 1155, '10-trace-teacher-board.png');
  await spot('hotelier', 2480, 1170, '12-trace-hotelier.png');

  // 6) 오후 — 패션 흔적(D-4 옷 산책) · D-3 음악 감상 · 주민 이동 (v2.2 회귀 겸 v2.3 연동)
  setStage('afternoon');
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    await st._saveNow({ ...d, village: { ...d.village, day: 1, dayActions: 2, dayPhase: 'afternoon' } });
  });
  await goVillage(page);
  await sleep(1500);
  await dismissConfirm(page);
  await closeHint();
  const a0 = await snap(page);
  check(`${W}×${H} 활동 2회 오후 전환 — 동선 phase afternoon`, a0?.schedulePhase === 'afternoon', String(a0?.schedulePhase));
  let sawWalk = false;
  let sawMusic = false;
  let walkerWorn = '';
  let sawFashionBubble = '';
  let shotWalk = false;
  let shotMusic = false;
  const tA = Date.now();
  while (Date.now() - tA < 32000) {
    const s = await snap(page);
    const res = s?.residents ?? [];
    const walker = res.find((r) => r.scene === 'D-4');
    const music = res.find((r) => r.scene === 'D-3');
    if (walker) {
      sawWalk = true;
      if (walker.wornTitle) walkerWorn = walker.wornTitle;
      const bub = res.find((r) => r.scene === 'D-4' && r.bubble)?.bubble ?? '';
      if (bub) sawFashionBubble = bub;
      if (!shotWalk) {
        await dismissConfirm(page);
        await centerOn(page, walker.x, walker.y, Z);
        await shot(page, '13-trace-fashion-walk.png');
        shotWalk = true;
      }
    }
    if (music) {
      sawMusic = true;
      if (!shotMusic && music.bubble) {
        await dismissConfirm(page);
        await centerOn(page, music.anchor?.x ?? music.x, music.anchor?.y ?? music.y, Z);
        await shot(page, '14-afternoon-music.png');
        shotMusic = true;
      }
    }
    if (shotWalk && shotMusic && walkerWorn) break;
    await sleep(450);
  }
  check(`${W}×${H} 오후 — 패션 흔적 D-4 옷 산책 크루가 광장을 걷는다`, sawWalk, `walker=${sawWalk}`);
  check(`${W}×${H} 오후 — D-4 크루가 대표 옷(별빛 드레스)을 실제로 입고 걷는다`, walkerWorn === '별빛 드레스', `wornTitle=${walkerWorn}; bubble=${sawFashionBubble.slice(0, 40)}`);
  check(`${W}×${H} 오후 — 작곡가 흔적 D-3 음악실 앞 감상 장면`, sawMusic, `music=${sawMusic}`);
  const aSnap = await snap(page);
  const outCount = (aSnap?.residents ?? []).filter((r) => r.zone && r.zone !== 'shop').length;
  check(`${W}×${H} v2.2 회귀 — 오후 주민 이동(나온 크루 ≤ 4명)`, outCount >= 1 && outCount <= 4, `out=${outCount}: ${(aSnap?.residents ?? []).filter((r) => r.zone && r.zone !== 'shop').map((r) => `${r.jobId}:${r.zone}/${r.scene}`).join(' ')}`);

  // 7) 크루 클릭 → 일상 대화 카드(반말 통일 · 기억 대사에 마을 흔적 언급)
  setStage('daily-talk');
  let talkRes = null;
  for (let attempt = 0; attempt < 10 && !talkRes; attempt++) {
    const s = await snap(page);
    const cands = (s?.residents ?? []).filter((r) => r.alpha > 0.9);
    if (cands.length === 0) break;
    const cand = cands[attempt % cands.length];
    await centerOn(page, cand.x, cand.y - 20, Z);
    const now = await snap(page);
    const cur = (now?.residents ?? []).find((r) => r.id === cand.id) ?? cand;
    const pt = await page.evaluate((o) => window.__MT_VILLAGE__?.logicalToClient?.(o.x, o.y - 50), { x: cur.x, y: cur.y });
    if (pt && pt.x > 24 && pt.x < W - 24 && pt.y > 96 && pt.y < H - 60) {
      await page.mouse.click(pt.x, pt.y);
      await sleep(700);
      const card = await rectOf(page, '[data-testid=daily-talk-card]');
      if (card) talkRes = { card, cand: cur };
      else {
        // 이야기 카드가 먼저 열렸으면 닫고 다시
        const st = await rectOf(page, '[data-testid=story-talk-card]');
        if (st) {
          const closeBtn = page.locator('[data-testid=story-talk-close], [data-testid=story-talk-later]').first();
          if (await closeBtn.count()) await closeBtn.click().catch(() => {});
          await sleep(300);
        }
        await dismissConfirm(page);
      }
    }
  }
  check(`${W}×${H} v2.2 회귀 — 크루 클릭 → 일상 대화 카드 열림`, !!talkRes && inViewport(talkRes.card, W, H), JSON.stringify(talkRes?.card ?? null));
  if (talkRes) {
    const info = await page.evaluate(() => {
      const card = document.querySelector('[data-testid=daily-talk-card]');
      const lines = Array.from(card?.querySelectorAll('.daily-talk-line') ?? []).map((e) => e.textContent ?? '');
      const memory = card?.querySelector('[data-testid=daily-talk-memory]')?.textContent ?? '';
      return { lines, memory };
    });
    const polite = /(?:요|습니다|니다|니까|세요|어요|아요|해요|예요|이에요|까요|지요|네요|군요|나요)(?=[\s.,!?…~]|$)/;
    const bare = info.lines.map((l) => l.replace(/“[^”]*”|「[^」]*」|‘[^’]*’/g, ' '));
    check(`${W}×${H} v2.2 회귀 — 일상 대화 반말 통일(해요체 없음)`, info.lines.length >= 2 && bare.every((l) => !polite.test(l)), info.lines.join(' / ').slice(0, 120));
    check(`${W}×${H} 마을 흔적 기억 대사 — 크루가 자기 가게 흔적을 반말로 언급`, /네가 만든/.test(info.memory) && /「/.test(info.memory) && !polite.test(info.memory.replace(/「[^」]*」/g, ' ')), info.memory.slice(0, 100));
    await shot(page, '14-daily-talk.png');
    await page.locator('[data-testid=daily-talk-close]').click();
    await sleep(350);
  }

  // 8) 저녁 — 별지기 별자리가 하늘 띠에 뜬다 (dayPhase evening)
  setStage('evening');
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    await st._saveNow({ ...d, village: { ...d.village, dayPhase: 'evening', dayActions: 4 } });
  });
  await goVillage(page);
  await sleep(1400);
  await dismissConfirm(page);
  await closeHint();
  let skySnap = null;
  const tE = Date.now();
  while (Date.now() - tE < 12000) {
    const s = await snap(page);
    if (s?.tracesSky?.visible === true && (s?.traces ?? []).find((x) => x.kind === 'stargazer')?.visible === true) {
      skySnap = s;
      break;
    }
    await sleep(350);
  }
  check(`${W}×${H} 저녁 — 별지기 별자리가 하늘에 뜬다(dayPhase evening)`, !!skySnap, JSON.stringify((await snap(page))?.tracesSky ?? null));
  await centerOn(page, 1520, -150, Z);
  await page.evaluate(() => window.__MT_VILLAGE__?.zoomBy?.(1.334));
  await sleep(500);
  await shot(page, '15-trace-stargazer-evening.png');
  const skyNow = await snap(page);
  check(`${W}×${H} 저녁 — 하늘 별자리 띠 이름·이은 선·별자리 작품 제목`, skyNow?.tracesSky?.constellation?.includes('별자리') && (skyNow?.tracesSky?.edges ?? []).length === 5 && (skyNow?.traces ?? []).find((x) => x.kind === 'stargazer')?.title === '토끼 별자리 그릇', JSON.stringify(skyNow?.tracesSky));
  const evRes = (skyNow?.residents ?? []).filter((r) => r.state === 'home' || r.alpha < 0.75).length;
  check(`${W}×${H} v2.2 회귀 — 저녁 귀가(D-5)가 이어진다(문 안으로 사라지는 크루 ≥ 1)`, evRes >= 1, `homeorsfaded=${evRes}`);
  // 저녁 마을에도 다른 흔적들은 그대로
  check(`${W}×${H} 저녁에도 나머지 흔적 9개는 그대로(화면 안 별도)`, ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'teacher', 'hotelier'].every((k) => !!skyNow?.traces?.find((t) => t.kind === k && t.visible)), (skyNow?.traces ?? []).filter((t) => t.visible).length + ' visible');

  // 교사 이야기 게시판 탭 → 3컷 동화 미리보기 모달 (다른 컷들을 다 찍은 뒤 마지막에 연다)
  setStage('story-board');
  await centerOn(page, 523, 1155, Z);
  await page.evaluate(() => window.__MT_VILLAGE__?.zoomBy?.(1.334));
  await sleep(500);
  const boardPt = await page.evaluate(() => {
    const tr = (window.__MT_VILLAGE__?.getSnapshot?.()?.traces ?? []).find((t) => t.kind === 'teacher');
    if (!tr) return null;
    const cands = [62, 84, 44, 100, 30];
    for (const dy of cands) {
      const pt = window.__MT_VILLAGE__.logicalToClient(tr.x, tr.y - dy);
      if (!pt) continue;
      const el = document.elementFromPoint(pt.x, pt.y);
      if (el && el.tagName === 'CANVAS') return pt;
    }
    return window.__MT_VILLAGE__.logicalToClient(tr.x, tr.y - 62);
  });
  if (boardPt) {
    await page.mouse.click(boardPt.x, boardPt.y);
    await sleep(900);
  }
  const boardModal = await rectOf(page, '[data-testid=story-board-modal]');
  const cutInfo = await page.evaluate(() => {
    const root = document.querySelector('[data-testid=story-board-modal]');
    if (!root) return null;
    const cuts = Array.from(root.querySelectorAll('.story-board-cut-canvas'));
    return {
      title: root.querySelector('.modal-title')?.textContent ?? '',
      cuts: cuts.map((c) => ({ w: c.width, h: c.height, attrs: !!c.getAttribute('aria-label') })),
      lead: root.querySelector('.story-board-lead')?.textContent ?? '',
    };
  });
  check(`${W}×${H} 교사 이야기 게시판 탭 → 3컷 동화 모달 열림`, !!boardModal && inViewport(boardModal, W, H), JSON.stringify(boardModal));
  check(`${W}×${H} 동화 모달 — 제목·3컷 캔버스(240×240@1.5x)·3컷 문장`, !!cutInfo && cutInfo.title.includes('토끼의 반짝 열쇠') && cutInfo.cuts.length === 3 && cutInfo.cuts.every((c) => c.w === 360 && c.h === 360 && c.attrs), JSON.stringify(cutInfo?.cuts));
  await shot(page, '11-story-board-modal.png');
  if (await page.locator('[data-testid=story-board-close]').count()) {
    await page.locator('[data-testid=story-board-close]').click();
    await sleep(400);
  }
  check(`${W}×${H} 동화 모달 [다 읽었어요] → 닫힘`, (await rectOf(page, '[data-testid=story-board-modal]')) === null);
  const glInfo = await page.evaluate(() => {
    const cv = document.querySelector('.pixi-host canvas, .village-stage canvas, canvas');
    let lost = null;
    try {
      const gl = cv && (cv.getContext('webgl2') || cv.getContext('webgl'));
      lost = gl ? gl.isContextLost() : null;
    } catch {
      lost = null;
    }
    return { w: cv?.width ?? 0, h: cv?.height ?? 0, lost };
  });
  console.log('    (village canvas after story-board modal:', JSON.stringify(glInfo), ')');

  // 9) 가로 넘침 없음 + 콘솔·페이지 오류 0
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`${W}×${H} 가로 넘침 없음`, !overflow);
  const errs = Object.entries(errorsByStage).filter(([, v]) => v.length > 0);
  check(`${W}×${H} 콘솔·페이지 오류 0`, errs.length === 0, JSON.stringify(errs).slice(0, 300));

  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, `report-${W}x${H}.json`), JSON.stringify({ size: `${W}x${H}`, passed: results.length - failed.length, failed: failed.length, results, errorsByStage, seconds: Math.round((Date.now() - t0) / 1000) }, null, 2));
  await ctx.close();
  return { passed: results.length - failed.length, failed: failed.length };
}

let totalPass = 0;
let totalFail = 0;
for (const [W, H] of RESLIST) {
  try {
    const r = await runFlow(W, H);
    totalPass += r.passed;
    totalFail += r.failed;
  } catch (e) {
    totalFail += 1;
    console.log(`  ✗ FAIL ${W}×${H} 흐름 예외: ${String(e && e.stack ? e.stack : e).slice(0, 500)}`);
  }
}
fs.writeFileSync(path.join(OUT_ROOT, 'report.json'), JSON.stringify({ head: HEAD, passed: totalPass, failed: totalFail, resolutions: RESLIST.map(([w, h]) => `${w}x${h}`) }, null, 2));
await browser.close();
server.kill();
console.log(`\n═══ v2.3 실화면 검증: 통과 ${totalPass} · 실패 ${totalFail} ═══`);
process.exit(totalFail > 0 ? 1 : 0);
