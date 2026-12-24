import { useEffect, useRef } from 'react';
import type { Application, Sprite as SpriteType } from 'pixi.js';
import { usePixiApp, addTickerFn, Graphics, makeLayer, texFromCanvas, texFromImage, Sprite } from './kit';
import type { BakerWorkPayload, BakerToppingPlacement, BakeLevel } from '../domain/types';
import { TOPPING_BY_ID, bakeLevelFromMeter } from '../data/baker';
import { getCookieCanvas, getCreamCanvas, getToppingCanvas, getDishCanvas, creamPlacement, getCookieShadowCanvas } from '../render/pastry';
import { getImage } from '../assets';
import { normalizeDish } from '../data/baker';

/** 제빵 무대 — 16:9 (720×405) 논리 좌표계 */
export const STAGE_W = 720;
export const STAGE_H = 405;
export const PASTRY_CX = 360;
export const PASTRY_CY = 196;
export const PASTRY_R = 108;
const TOPPING_FACTOR = 0.64;

export interface BakerApi {
  toPastryNorm(clientX: number, clientY: number): { x: number; y: number; inside: boolean; len: number } | null;
  getPastryClient(): { x: number; y: number; r: number } | null;
  getView(): { scale: number; ox: number; oy: number };
}

interface Props {
  step: 'dough' | 'bake' | 'decorate';
  payload: BakerWorkPayload;
  ovenRunning: boolean;
  ovenMeter: number;
  bakeLocked: boolean;
  celebrate: boolean;
  reducedMotion: boolean;
  tapToppingId: string | null;
  /** 꾸미기 보드에서 선택한(크기·각도를 조절할) 토핑 인덱스 — 없으면 null */
  selectedTopping?: number | null;
  rollProgress?: number;
  onRoll?: (delta: number) => void;
  /** 놓인 토핑을 누르면 바로 삭제하지 않고 선택한다 — 크기·각도 조절 뒤 별도 버튼으로 뺀다 */
  onSelectTopping: (index: number) => void;
  onPlaceTopping: (nx: number, ny: number) => void;
  bindApi?: (api: BakerApi | null) => void;
}

function getRollingPinCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 280;
  c.height = 96;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  // 손잡이
  ctx.fillStyle = '#C99A6A';
  ctx.beginPath();
  ctx.roundRect(6, 36, 48, 24, 12);
  ctx.roundRect(226, 36, 48, 24, 12);
  ctx.fill();
  // 통 실린더
  const g = ctx.createLinearGradient(0, 20, 0, 76);
  g.addColorStop(0, '#F2D9B4');
  g.addColorStop(0.45, '#E2BD8E');
  g.addColorStop(1, '#C69B6C');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(48, 18, 184, 60, 18);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.roundRect(64, 26, 152, 12, 6);
  ctx.fill();
  return c;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function getSteamCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.55, 'rgba(255,248,238,0.42)');
  g.addColorStop(1, 'rgba(255,248,238,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(32, 32, 28, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

export default function BakerStage({
  step,
  payload,
  ovenRunning,
  ovenMeter,
  bakeLocked,
  celebrate,
  reducedMotion,
  tapToppingId,
  selectedTopping = null,
  rollProgress = 0,
  onRoll,
  onSelectTopping,
  onPlaceTopping,
  bindApi,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ step, payload, ovenRunning, ovenMeter, bakeLocked, celebrate, reducedMotion, tapToppingId, selectedTopping, rollProgress, onRoll, onSelectTopping, onPlaceTopping });
  latest.current = { step, payload, ovenRunning, ovenMeter, bakeLocked, celebrate, reducedMotion, tapToppingId, selectedTopping, rollProgress, onRoll, onSelectTopping, onPlaceTopping };

  const syncBaseRef = useRef<((force?: boolean) => void) | null>(null);
  const syncToppingsRef = useRef<(() => void) | null>(null);
  const syncCelebrateRef = useRef<((on: boolean) => void) | null>(null);
  const bindApiRef = useRef(bindApi);
  bindApiRef.current = bindApi;

  const baseKey = `${step}|${payload.shape}|${payload.doughColor}|${payload.bake}|${payload.cream ?? ''}|${payload.dish?.shape ?? 'round'}|${payload.dish?.color ?? 'cream'}`;
  useEffect(() => {
    syncBaseRef.current?.();
  }, [baseKey]);
  const toppingsKey = payload.toppings.map((t) => `${t.id}:${t.x.toFixed(2)},${t.y.toFixed(2)},${(t.rot || 0).toFixed(2)},${(t.scale ?? 1).toFixed(2)}`).join('|');
  useEffect(() => {
    syncToppingsRef.current?.();
  }, [toppingsKey, step, selectedTopping]);
  useEffect(() => {
    syncCelebrateRef.current?.(celebrate);
  }, [celebrate]);
  useEffect(() => {
    return () => bindApiRef.current?.(null);
  }, []);

  usePixiApp(hostRef, (app: Application, host: HTMLDivElement) => {
    let hostRect = host.getBoundingClientRect();
    const view = { vw: app.screen.width, vh: app.screen.height, scale: 1, ox: 0, oy: 0 };
    const root = makeLayer('stage-root');
    app.stage.addChild(root);

    // 배경: 따뜻한 나무 작업대
    const bg = new Sprite(texFromImage(getImage('baker/bench-bg.jpg') as HTMLImageElement));
    bg.width = STAGE_W;
    bg.height = STAGE_H;
    root.addChild(bg);

    // 오븐 단계의 따뜻한 빛
    const glow = new Graphics();
    glow.roundRect(0, 0, STAGE_W, STAGE_H, 0).fill({ color: 0xf2a65a, alpha: 1 });
    glow.alpha = 0;
    root.addChild(glow);

    // 선택한 그릇 (v0.3: 모양 4종 × 파스텔 색상 5종)
    const plate = new Sprite(texFromCanvas(getDishCanvas('round', 'cream')));
    const plateW = PASTRY_R * 3.55;
    plate.anchor.set(0.5, 0.5);
    plate.width = plateW;
    plate.height = plateW;
    plate.position.set(PASTRY_CX, PASTRY_CY + 44);
    root.addChild(plate);
    let lastDishKey = '';
    const syncDish = () => {
      const dish = normalizeDish(latest.current.payload.dish);
      const key = `${dish.shape}|${dish.color}`;
      if (key === lastDishKey) return;
      lastDishKey = key;
      plate.texture = texFromCanvas(getDishCanvas(dish.shape, dish.color));
      plate.scale.set(1);
      plate.width = plateW;
      plate.height = plateW;
    };
    syncDish();

    // 밀대 (반죽 펴기 직접 조작)
    const rollingPin = new Sprite(texFromCanvas(getRollingPinCanvas()));
    rollingPin.anchor.set(0.5, 0.5);
    rollingPin.width = 240;
    rollingPin.height = 82;
    rollingPin.position.set(PASTRY_CX, PASTRY_CY - 12);
    rollingPin.visible = false;
    root.addChild(rollingPin);

    // 작품 레이어
    const pastryLayer = makeLayer('pastry');
    pastryLayer.position.set(PASTRY_CX, PASTRY_CY);
    root.addChild(pastryLayer);

    // 쿠키 접지 그림자 — 접시 위 쿠키가 뜨지 않고 단단히 앉아 보이게
    const cookieShadowSprite = new Sprite(texFromCanvas(getCookieShadowCanvas()));
    cookieShadowSprite.anchor.set(0.5, 0.5);
    cookieShadowSprite.width = PASTRY_R * 2.62;
    cookieShadowSprite.height = PASTRY_R * 1.95;
    cookieShadowSprite.position.set(0, PASTRY_R * 0.24);
    cookieShadowSprite.alpha = 0.82;
    pastryLayer.addChild(cookieShadowSprite);

    const cookieSprite = new Sprite();
    cookieSprite.anchor.set(0.5, 0.5);
    pastryLayer.addChild(cookieSprite);

    const creamSprite = new Sprite();
    creamSprite.anchor.set(0.5, 0.5);
    creamSprite.position.set(0, -12);
    creamSprite.visible = false;
    pastryLayer.addChild(creamSprite);

    const toppingsLayer = makeLayer('toppings');
    pastryLayer.addChild(toppingsLayer);

    // 김 모락모락
    const steamLayer = makeLayer('steam');
    root.addChild(steamLayer);
    const steamSprites: Array<{ sp: SpriteType; phase: number; off: number }> = [];
    const steamCanvas = getSteamCanvas();
    for (let i = 0; i < 7; i++) {
      const sp = new Sprite(texFromCanvas(steamCanvas));
      sp.anchor.set(0.5, 0.5);
      sp.visible = false;
      steamLayer.addChild(sp);
      steamSprites.push({ sp, phase: i / 7, off: (i % 3) * 16 - 16 });
    }

    // 축하 반짝이
    const confettiLayer = makeLayer('confetti');
    root.addChild(confettiLayer);    let confetti: Array<{ g: Graphics; vx: number; vy: number; rot: number; vr: number; x: number; y: number; life: number }> = [];
    let confettiOn = false;

    const syncView = () => {
      view.vw = app.screen.width;
      view.vh = app.screen.height;
      view.scale = Math.min(view.vw / STAGE_W, view.vh / STAGE_H);
      view.ox = (view.vw - STAGE_W * view.scale) / 2;
      view.oy = (view.vh - STAGE_H * view.scale) / 2;
      root.scale.set(view.scale);
      root.position.set(view.ox, view.oy);
    };
    syncView();

    const logicalFromClient = (clientX: number, clientY: number) => {
      hostRect = host.getBoundingClientRect();
      return { lx: (clientX - hostRect.left - view.ox) / view.scale, ly: (clientY - hostRect.top - view.oy) / view.scale };
    };
    const logicalToClient = (lx: number, ly: number) => {
      hostRect = host.getBoundingClientRect();
      return { x: hostRect.left + view.ox + lx * view.scale, y: hostRect.top + view.oy + ly * view.scale };
    };

    // ── 무대 갱신 ──
    let lastShape = payload.shape;
    let lastDough = payload.doughColor;
    let lastBake = payload.bake;
    let lastCream: string | null = payload.cream;
    let wobbleT = 0;
    let creamAnimT = 1;
    let creamAnimating = false;

    let creamBaseX = 0;
    let creamBaseY = -12;
    const setCreamSize = (factor: number) => {
      const p = latest.current.payload;
      if (!p.cream) {
        creamSprite.visible = false;
        return;
      }
      const cc = getCreamCanvas(p.cream);
      creamSprite.texture = texFromCanvas(cc);
      creamSprite.visible = true;
      const cookieW = PASTRY_R * 2.14;
      const cp = creamPlacement(p.shape, 0, 0, cookieW);
      creamBaseX = cp.cx;
      creamBaseY = cp.cy;
      const kr = cp.w * Math.max(0.02, factor);
      creamSprite.width = kr;
      creamSprite.height = kr * (cc.height / cc.width);
      creamSprite.position.set(creamBaseX, creamBaseY);
    };

    const applyBase = () => {
      const p = latest.current.payload;
      const cookie = getCookieCanvas(p.shape, p.doughColor, p.bake);
      cookieSprite.texture = texFromCanvas(cookie);
      const cw = PASTRY_R * 2.14;
      cookieSprite.width = cw;
      cookieSprite.height = cw * (cookie.height / cookie.width);
      setCreamSize(creamAnimating ? 0.02 : 1);
      toppingsLayer.visible = latest.current.step === 'decorate';
      syncDish();
    };

    const syncBase = (initial = false) => {
      const p = latest.current.payload;
      const shapeChanged = p.shape !== lastShape || p.doughColor !== lastDough || p.bake !== lastBake;
      if (shapeChanged && !initial && !latest.current.reducedMotion) wobbleT = 1;
      const prevCream = lastCream;
      lastShape = p.shape;
      lastDough = p.doughColor;
      lastBake = p.bake;
      lastCream = p.cream;
      if (p.cream && p.cream !== prevCream) {
        if (!latest.current.reducedMotion && !initial) {
          creamAnimT = 0.01;
          creamAnimating = true;
        } else {
          creamAnimT = 1;
          creamAnimating = false;
        }
      } else if (!p.cream) {
        creamAnimT = 1;
        creamAnimating = false;
      }
      applyBase();
    };
    syncBaseRef.current = () => syncBase(false);

    // ── 토핑 ──
    interface ToppingSprite {
      sp: SpriteType;
      id: string;
      nx: number;
      ny: number;
      pop: number;
      baseSX: number;
      baseSY: number;
    }
    let toppingSprites: ToppingSprite[] = [];
    const syncToppings = () => {
      const p = latest.current.payload;
      const prevIds = toppingSprites.map((t) => t.id + t.nx + t.ny);
      toppingsLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      const base = PASTRY_R * 0.58;
      toppingSprites = p.toppings.map((t: BakerToppingPlacement) => {
        const tc = getToppingCanvas(t.id);
        const def = TOPPING_BY_ID[t.id];
        const sp = new Sprite(texFromCanvas(tc));
        sp.anchor.set(0.5, 0.56);
        const size = base * (def?.size ?? 1) * (t.scale ?? 1);
        const aspect = tc.width / Math.max(1, tc.height);
        sp.height = size;
        sp.width = size * aspect;
        sp.position.set(t.x * PASTRY_R * TOPPING_FACTOR, t.y * PASTRY_R * TOPPING_FACTOR);
        sp.rotation = t.rot || 0;
        const baseSX = sp.scale.x;
        const baseSY = sp.scale.y;
        const key = t.id + t.x + t.y;
        const isNew = !prevIds.includes(key);
        if (isNew) sp.scale.set(baseSX * 0.05, baseSY * 0.05);
        toppingsLayer.addChild(sp);
        return { sp, id: t.id, nx: t.x, ny: t.y, pop: isNew ? 0 : 1, baseSX, baseSY };
      });
      // 선택한 토핑에 초록 링 — 크기·각도 조절 대상이 한눈에 보이게
      const sel = latest.current.selectedTopping;
      if (sel !== null && sel >= 0 && sel < toppingSprites.length) {
        const ts = toppingSprites[sel];
        const rr = Math.max(ts.sp.width, ts.sp.height) * 0.55 + 8;
        const ring = new Graphics();
        ring.circle(ts.sp.position.x, ts.sp.position.y, rr).fill({ color: 0xa8bca1, alpha: 0.2 });
        ring.circle(ts.sp.position.x, ts.sp.position.y, rr).stroke({ width: 3, color: 0x6f9d67, alpha: 0.95 });
        ring.label = 'topping-selection-ring';
        toppingsLayer.addChild(ring);
      }
      toppingsLayer.visible = latest.current.step === 'decorate';
    };
    syncToppingsRef.current = syncToppings;
    syncToppings();
    syncBase(true);

    // ── 축하 반짝이 ──
    const syncCelebrate = (on: boolean) => {
      confettiOn = on;
      confettiLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      confetti = [];
      if (!on) return;
      const colors = [0xe8b6b5, 0xd6b99b, 0xa8bca1, 0x7598b2, 0xfaf5ea, 0xe3cb97];
      let seed = 4242;
      const rnd = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 40; i++) {
        const g = new Graphics();
        const kind = i % 3;
        if (kind === 0) g.circle(0, 0, 3.5 + rnd() * 2.5).fill({ color: colors[i % colors.length] });
        else if (kind === 1) g.roundRect(-4, -2.5, 8, 5, 2).fill({ color: colors[i % colors.length] });
        else g.moveTo(0, -6).lineTo(5, 4).lineTo(-5, 4).closePath().fill({ color: colors[i % colors.length] });
        const x = 70 + rnd() * (STAGE_W - 140);
        const y = -20 - rnd() * 160;
        g.position.set(x, y);
        confettiLayer.addChild(g);
        confetti.push({ g, vx: (rnd() - 0.5) * 40, vy: 70 + rnd() * 90, rot: rnd() * 6, vr: (rnd() - 0.5) * 6, x, y, life: 0 });
      }
    };
    syncCelebrateRef.current = syncCelebrate;

    // ── 포인터: 반죽 단계 밀대질 / 꾸미기 단계 토핑 빼기·올리기 ──
    let tap: { x: number; y: number; id: number } | null = null;
    let rollDrag: { id: number; lastX: number; active: boolean } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (latest.current.step === 'dough') {
        hostRect = host.getBoundingClientRect();
        const { lx, ly } = logicalFromClient(e.clientX, e.clientY);
        if (Math.abs(lx - PASTRY_CX) < 190 && Math.abs(ly - PASTRY_CY) < 150) {
          rollDrag = { id: e.pointerId, lastX: lx, active: true };
          rollingPin.visible = true;
          rollingPin.position.set(Math.max(PASTRY_CX - 120, Math.min(PASTRY_CX + 120, lx)), ly - 10);
          try {
            host.setPointerCapture(e.pointerId);
          } catch {
            /* noop */
          }
          return;
        }
      }
      tap = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!rollDrag || rollDrag.id !== e.pointerId) return;
      hostRect = host.getBoundingClientRect();
      const { lx, ly } = logicalFromClient(e.clientX, e.clientY);
      const dx = lx - rollDrag.lastX;
      rollDrag.lastX = lx;
      if (Math.abs(dx) > 0.5) {
        rollingPin.position.set(Math.max(PASTRY_CX - 120, Math.min(PASTRY_CX + 120, lx)), Math.max(PASTRY_CY - 60, Math.min(PASTRY_CY + 50, ly - 10)));
        rollingPin.rotation = Math.max(-0.18, Math.min(0.18, dx * 0.02));
        // 3단계 진행: 한 번에 끝나지 않고 좌우로 왕복 문지르며 조금씩 넓어진다(방향과 무관하게 누적)
        latest.current.onRoll?.(Math.abs(dx) * 0.0016);
      }
    };
    const endRoll = (e: PointerEvent) => {
      if (rollDrag && rollDrag.id === e.pointerId) {
        rollDrag = null;
        try {
          host.releasePointerCapture(e.pointerId);
        } catch {
          /* noop */
        }
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (rollDrag && rollDrag.id === e.pointerId) {
        endRoll(e);
        return;
      }
      if (!tap || tap.id !== e.pointerId) return;
      const moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y);
      tap = null;
      if (moved > 10) return;
      if (latest.current.step !== 'decorate') return;
      hostRect = host.getBoundingClientRect();
      const { lx, ly } = logicalFromClient(e.clientX, e.clientY);
      const dx = lx - PASTRY_CX;
      const dy = ly - PASTRY_CY;
      const tsp = latest.current.payload.toppings;
      for (let i = tsp.length - 1; i >= 0; i--) {
        const tx = tsp[i].x * PASTRY_R * TOPPING_FACTOR;
        const ty = tsp[i].y * PASTRY_R * TOPPING_FACTOR;
        const rad = 26 * Math.min(1.6, Math.max(0.7, tsp[i].scale ?? 1));
        if (Math.hypot(dx - tx, dy - ty) < rad) {
          // 바로 삭제하지 않고 선택만 한다 — 크기·회전을 고친 뒤 별도 [빼기] 버튼으로 뺀다
          latest.current.onSelectTopping(i);
          return;
        }
      }
      const tid = latest.current.tapToppingId;
      if (tid) {
        const nx = dx / (PASTRY_R * TOPPING_FACTOR);
        const ny = dy / (PASTRY_R * TOPPING_FACTOR);
        const len = Math.hypot(nx, ny);
        if (len <= 1.1) {
          let fx = nx;
          let fy = ny;
          if (len > 0.95) {
            fx = (nx / len) * 0.95;
            fy = (ny / len) * 0.95;
          }
          latest.current.onPlaceTopping(fx, fy);
        }
      }
    };
    host.addEventListener('pointerdown', onPointerDown);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', onPointerUp);
    host.addEventListener('pointercancel', endRoll);

    // ── API ──
    const api: BakerApi = {
      toPastryNorm(clientX: number, clientY: number) {
        hostRect = host.getBoundingClientRect();
        const { lx, ly } = logicalFromClient(clientX, clientY);
        const nx = (lx - PASTRY_CX) / (PASTRY_R * TOPPING_FACTOR);
        const ny = (ly - PASTRY_CY) / (PASTRY_R * TOPPING_FACTOR);
        const len = Math.hypot(nx, ny);
        return { x: nx, y: ny, inside: len <= 1.1, len };
      },
      getPastryClient() {
        hostRect = host.getBoundingClientRect();
        const c = logicalToClient(PASTRY_CX, PASTRY_CY);
        return { x: c.x, y: c.y, r: PASTRY_R * TOPPING_FACTOR * view.scale };
      },
      getView() {
        return { ...view };
      },
    };
    bindApiRef.current?.(api);
    (window as unknown as { __MT_BAKER_STAGE__?: BakerApi }).__MT_BAKER_STAGE__ = api;

    // 굽기 완료 반짝임 — 쿠키 둘레에 네 갈래 별이 잠깐 반짝인다
    const sparkleLayer = makeLayer('bake-sparkles');
    root.addChild(sparkleLayer);
    const bakeSparkles: Array<{ g: Graphics; ang: number; rad: number; phase: number }> = [];
    for (let i = 0; i < 9; i++) {
      const g = new Graphics();
      g.moveTo(0, -10)
        .quadraticCurveTo(1.8, -1.8, 10, 0)
        .quadraticCurveTo(1.8, 1.8, 0, 10)
        .quadraticCurveTo(-1.8, 1.8, -10, 0)
        .quadraticCurveTo(-1.8, -1.8, 0, -10)
        .closePath()
        .fill({ color: 0xfff4c8 });
      g.visible = false;
      sparkleLayer.addChild(g);
      bakeSparkles.push({ g, ang: (i / 9) * Math.PI * 2 + 0.35, rad: 122 + (i % 3) * 16, phase: i * 0.8 });
    }
    let bakeDoneT = 0;
    let prevBakeLocked = latest.current.bakeLocked;
    let lastLiveBake: BakeLevel | null = null;

    let elapsed = 0;
    const stopTick = addTickerFn(app, (dt) => {
      elapsed += dt;
      syncView();
      const L = latest.current;
      const calm = L.reducedMotion;

      if (wobbleT > 0) {
        wobbleT = Math.max(0, wobbleT - dt * 2.4);
        const k = wobbleT;
        pastryLayer.scale.set(1 + Math.sin(k * Math.PI * 3) * 0.04 * k, 1 - Math.sin(k * Math.PI * 3) * 0.028 * k);
        pastryLayer.rotation = Math.sin(k * Math.PI * 4) * 0.025 * k;
        if (wobbleT === 0) {
          pastryLayer.scale.set(1);
          pastryLayer.rotation = 0;
        }
      }
      if (creamAnimating) {
        creamAnimT = Math.min(1, creamAnimT + dt / 0.32);
        setCreamSize(easeOutBack(creamAnimT));
        if (creamAnimT >= 1) {
          creamAnimating = false;
          creamAnimT = 1;
          setCreamSize(1);
        }
      }
      // 토핑 팝
      for (const t of toppingSprites) {
        if (t.pop < 1) {
          t.pop = Math.min(1, t.pop + dt * 4.5);
          const sc = easeOutBack(t.pop);
          t.sp.scale.set(t.baseSX * sc, t.baseSY * sc);
        }
      }

      // 반죽 펴기: 밀대를 좌우로 문지르면 3단계에 걸쳐 점점 넓고 납작해진다
      if (L.step === 'dough') {
        const prog = Math.max(0, Math.min(1, L.rollProgress));
        const st = Math.min(2.999, prog * 3);
        const stage = Math.floor(st);
        const sub = st - stage;
        pastryLayer.scale.set(1 + stage * 0.062 + sub * 0.03, 1 + stage * 0.03 + sub * 0.012);
        if (rollDrag) {
          rollingPin.visible = true;
          rollingPin.alpha = 1;
          rollingPin.width = 200;
          rollingPin.height = 68;
        } else if (prog < 1) {
          // 시작 시 보드 옆 밀대 힌트 — 가벼운 흔들림 애니메이션
          rollingPin.visible = true;
          rollingPin.alpha = 0.96;
          rollingPin.width = 164;
          rollingPin.height = 56;
          const sway = calm ? 0 : Math.sin(elapsed * 2.6);
          rollingPin.position.set(PASTRY_CX + 236, 118 + (calm ? 0 : sway * 5));
          rollingPin.rotation = -0.45 + sway * 0.13;
        } else {
          rollingPin.visible = false;
          rollingPin.rotation = 0;
        }
      } else if (L.step === 'bake' && L.bakeLocked) {
        // 완료: 살짝 커지며 반짝임
        if (bakeDoneT > 0) {
          bakeDoneT = Math.max(0, bakeDoneT - dt);
          const t = Math.min(1, (1.5 - bakeDoneT) / 1.5);
          const sc = 1 + 0.06 * easeOutBack(t);
          pastryLayer.scale.set(sc, sc);
        } else {
          pastryLayer.scale.set(1.06, 1.06);
        }
        rollingPin.visible = false;
      } else {
        pastryLayer.scale.set(1, 1);
        rollingPin.visible = false;
      }

      // 굽기 중: 게이지 위치에 맞춰 쿠키 색이 실시간으로 변한다 (밝은 반죽 → 노릇노릇 → 진한 갈색)
      if (L.step === 'bake') {
        if (!L.bakeLocked) {
          const live = bakeLevelFromMeter(L.ovenMeter);
          if (live !== lastLiveBake) {
            lastLiveBake = live;
            cookieSprite.texture = texFromCanvas(getCookieCanvas(L.payload.shape, L.payload.doughColor, live));
          }
        } else {
          lastLiveBake = null;
        }
        if (L.bakeLocked && !prevBakeLocked) bakeDoneT = calm ? 0 : 1.5;
        prevBakeLocked = L.bakeLocked;
      } else {
        lastLiveBake = null;
        prevBakeLocked = L.bakeLocked;
      }
      // 굽기 완료 반짝임
      const sparkleOn = L.step === 'bake' && L.bakeLocked && bakeDoneT > 0 && !calm;
      for (const s of bakeSparkles) {
        s.g.visible = sparkleOn;
        if (!sparkleOn) continue;
        const p = (1.5 - bakeDoneT) / 1.5;
        const tw = Math.max(0, Math.sin(p * Math.PI * 2.4 + s.phase));
        const rr = s.rad + p * 24;
        s.g.position.set(PASTRY_CX + Math.cos(s.ang) * rr, PASTRY_CY + Math.sin(s.ang) * rr * 0.72);
        s.g.rotation = p * 1.4 + s.phase;
        s.g.scale.set(0.45 + tw * 0.9, 0.45 + tw * 0.9);
        s.g.alpha = tw * 0.95;
      }
      // 크림 짜기: 짤주머니가 살짝 흔들리며 크림을 짜 올린다
      if (creamAnimating) {
        creamSprite.position.set(creamBaseX + Math.sin(elapsed * 26) * 4, creamBaseY);
      } else {
        creamSprite.position.set(creamBaseX, creamBaseY);
      }

      // 오븐 빛
      if (L.step === 'bake') {
        const base = L.bakeLocked ? 0.16 : 0.06 + L.ovenMeter * 0.34;
        const pulse = calm || L.bakeLocked ? 1 : 0.92 + Math.sin(elapsed * 9) * 0.08;
        glow.alpha = base * pulse;
      } else {
        glow.alpha = 0;
      }

      // 김
      const showSteam = L.step === 'bake' && L.bakeLocked;
      for (const s of steamSprites) {
        s.sp.visible = showSteam;
        if (!showSteam) continue;
        const p = (elapsed * 0.35 + s.phase) % 1;
        s.sp.position.set(PASTRY_CX + s.off + Math.sin((elapsed + s.phase * 3) * 2) * 10, PASTRY_CY - 24 - p * 104);
        s.sp.alpha = Math.sin(p * Math.PI) * 0.55;
        const sc = 0.4 + p * 0.8;
        s.sp.width = 64 * sc;
        s.sp.height = 64 * sc;
      }

      // 축하 반짝이
      if (confettiOn) {
        for (const c of confetti) {
          c.life += dt;
          c.x += c.vx * dt + Math.sin(c.life * 2 + c.rot) * 18 * dt;
          c.y += c.vy * dt;
          c.rot += c.vr * dt;
          if (c.y > STAGE_H + 20) {
            c.y = -20;
            c.x = 70 + ((c.x * 13 + 97) % (STAGE_W - 140));
          }
          c.g.position.set(c.x, c.y);
          c.g.rotation = c.rot;
        }
      }
    });

    const onResize = () => {
      hostRect = host.getBoundingClientRect();
      syncView();
    };
    window.addEventListener('resize', onResize);

    return () => {
      stopTick();
      window.removeEventListener('resize', onResize);
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', endRoll);
      bindApiRef.current?.(null);
      if ((window as unknown as { __MT_BAKER_STAGE__?: BakerApi }).__MT_BAKER_STAGE__ === api) {
        delete (window as unknown as { __MT_BAKER_STAGE__?: BakerApi }).__MT_BAKER_STAGE__;
      }
    };
  });

  return <div ref={hostRef} className="pixi-host baker-canvas" data-testid="baker-canvas" />;
}
