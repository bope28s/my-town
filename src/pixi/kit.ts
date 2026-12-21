import { useEffect, type RefObject } from 'react';
import { Application, Container, Sprite, Texture, Graphics, type Ticker } from 'pixi.js';

const texCache = new WeakMap<HTMLCanvasElement, Texture>();
const imgTexCache = new WeakMap<HTMLImageElement, Texture>();

/** Canvas2D로 그린 그림을 PixiJS 텍스처로 (같은 캔버스는 한 번만) */
export function texFromCanvas(c: HTMLCanvasElement): Texture {
  let t = texCache.get(c);
  if (!t) {
    t = Texture.from(c);
    texCache.set(c, t);
  }
  return t;
}

/** HTMLImageElement를 PixiJS 텍스처로 (같은 이미지는 한 번만) */
export function texFromImage(img: HTMLImageElement): Texture {
  let t = imgTexCache.get(img);
  if (!t) {
    t = Texture.from(img);
    imgTexCache.set(img, t);
  }
  return t;
}

export function canvasSprite(c: HTMLCanvasElement, dpr = 2): Sprite {
  const sp = new Sprite(texFromCanvas(c));
  sp.scale.set(1 / dpr);
  return sp;
}

export interface PixiHandle {
  app: Application;
  destroyed: boolean;
}

/** PixiJS Application을 만들고 호스트에 붙인다. onReady에서 반환한 정리 함수는 언마운트 때 실행. */
/** 화면을 떠날 때 WebGL 컨텍스트를 바로 반납해, 여러 화면을 오가도 컨텍스트 한도에 걸리지 않게 한다 */
function forceLoseWebgl(app: Application): void {
  try {
    const cv = app.canvas as HTMLCanvasElement | undefined;
    if (!cv) return;
    const gl = (cv.getContext('webgl2') || cv.getContext('webgl')) as WebGLRenderingContext | null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    /* noop */
  }
}

export function usePixiApp(
  hostRef: RefObject<HTMLDivElement | null>,
  onReady: (app: Application, host: HTMLDivElement) => void | (() => void),
): void {
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let destroyed = false;
    let app: Application | null = null;
    let cleanup: void | (() => void);
    let ro: ResizeObserver | null = null;
    let onReadyRef = onReady;

    (async () => {
      let a: Application | null = null;
      for (let attempt = 0; attempt < 6 && !destroyed; attempt++) {
        const cand = new Application();
        try {
          await cand.init({
            backgroundAlpha: 0,
            antialias: true,
            resolution: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.25),
            autoDensity: true,
            width: Math.max(1, host.clientWidth),
            height: Math.max(1, host.clientHeight),
            preference: 'webgl',
          });
          a = cand;
          break;
        } catch {
          // WebGL 컨텍스트가 잠시 정리 중일 수 있어 잠깐 기다렸다 다시 시도한다
          forceLoseWebgl(cand);
          try {
            cand.destroy(true, { children: true });
          } catch {
            /* noop */
          }
          // 느린 기기·소프트웨어 렌더러에서는 이전 컨텍스트가 정리될 시간을 잠깐 준다
          await new Promise((r) => setTimeout(r, 320 * (attempt + 1)));
        }
      }
      if (destroyed || !a) {
        if (a) {
          forceLoseWebgl(a);
          try {
            a.destroy(true, { children: true });
          } catch {
            /* noop */
          }
        }
        return;
      }
      app = a;
      const canvas = a.canvas as HTMLCanvasElement;
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.touchAction = 'none';
      canvas.setAttribute('aria-label', '나만의 마을 그림');
      host.appendChild(canvas);
      const resize = () => {
        if (!app || destroyed) return;
        const w = Math.max(1, host.clientWidth);
        const h = Math.max(1, host.clientHeight);
        if (app.renderer.width !== w * app.renderer.resolution || app.renderer.height !== h * app.renderer.resolution) {
          app.renderer.resize(w, h);
        }
      };
      ro = new ResizeObserver(resize);
      ro.observe(host);
      cleanup = onReadyRef(a, host);
      onReadyRef = () => undefined;
    })();

    return () => {
      destroyed = true;
      ro?.disconnect();
      if (typeof cleanup === 'function') {
        try {
          cleanup();
        } catch {
          /* noop */
        }
      }
      if (app) {
        const cv = app.canvas as HTMLCanvasElement | undefined;
        forceLoseWebgl(app);
        try {
          app.destroy(true, { children: true });
        } catch {
          /* noop */
        }
        if (cv && cv.parentElement === host) host.removeChild(cv);
      }
    };
  }, [hostRef]);
}

export function addTickerFn(app: Application, fn: (dt: number, elapsed: number) => void): () => void {
  const ticker: Ticker = app.ticker;
  const listener = () => {
    fn(Math.min(0.05, ticker.deltaMS / 1000), ticker.lastTime / 1000);
  };
  ticker.add(listener);
  return () => ticker.remove(listener);
}

export function makeLayer(name: string): Container {
  const c = new Container();
  c.label = name;
  return c;
}

export { Container, Sprite, Texture, Graphics };
