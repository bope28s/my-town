/**
 * PWA 자동 새로고침 도우미.
 *
 * 새 서비스워커가 배포되어 페이지를 넘겨받으면(`controllerchange`) 새 번들을 받기 위해
 * 페이지를 딱 한 번 새로고침한다.
 * - 첫 방문(이전 컨트롤러 없음)에서 `clientsClaim` 으로 컨트롤러가 생긴 것은 새로고침하지 않는다.
 * - sessionStorage 플래그로 같은 세션에서 반복 새로고침(무한 루프)을 막는다.
 * - 앱이 안정적으로 뜬 뒤 일정 시간이 지나면 플래그를 풀어, 같은 세션에서 다음 배포도 반영된다.
 */

export const SW_RELOAD_FLAG = 'my-town:sw-reloaded';
/** 자동 새로고침으로 들어온 페이지가 안정적으로 뜬 뒤 플래그를 풀기까지의 시간 */
export const SW_RELOAD_FLAG_CLEAR_DELAY_MS = 10_000;

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface ServiceWorkerContainerLike {
  controller: unknown;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

export interface ServiceWorkerRegistrationLike {
  update(): Promise<unknown>;
}

export interface VisibilityDocumentLike {
  visibilityState?: string;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

export interface OnlineWindowLike {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

export interface AutoReloadContext {
  serviceWorker?: ServiceWorkerContainerLike | null;
  storage?: StorageLike | null;
  reload?: () => void;
}

export interface UpdateWatchContext {
  document?: VisibilityDocumentLike | null;
  window?: OnlineWindowLike | null;
}

export interface FlagClearContext {
  storage?: StorageLike | null;
  schedule?: (fn: () => void, delayMs: number) => unknown;
}

function defaultServiceWorker(): ServiceWorkerContainerLike | null {
  try {
    if (typeof navigator === 'undefined') return null;
    if (!('serviceWorker' in navigator)) return null;
    return navigator.serviceWorker as unknown as ServiceWorkerContainerLike;
  } catch {
    return null;
  }
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

function defaultReload(): void {
  window.location.reload();
}

function readReloadFlag(storage: StorageLike | null): boolean {
  try {
    return storage?.getItem(SW_RELOAD_FLAG) === '1';
  } catch {
    return false;
  }
}

function writeReloadFlag(storage: StorageLike | null): void {
  try {
    storage?.setItem(SW_RELOAD_FLAG, '1');
  } catch {
    /* 저장소를 못 쓰면 메모리 플래그만으로 반복 새로고침을 막는다 */
  }
}

/**
 * 새 서비스워커가 페이지를 제어하기 시작할 때 한 번만 새로고침하도록 리스너를 설치한다.
 * @returns 리스너 해제 함수
 */
export function installAutoReloadOnControllerChange(ctx: AutoReloadContext = {}): () => void {
  const sw = ctx.serviceWorker !== undefined ? ctx.serviceWorker : defaultServiceWorker();
  if (!sw || typeof sw.addEventListener !== 'function') return () => {};
  const storage = ctx.storage !== undefined ? ctx.storage : defaultStorage();
  const reload = ctx.reload ?? defaultReload;

  // 등록 시점에 이미 컨트롤러가 있었는지 기억한다. 없었다면 첫 설치의 clientsClaim 이므로
  // 단지 컨트롤러 생김만 기록하고 새로고침하지 않는다.
  let hadController = Boolean(sw.controller);
  let reloading = false;

  const onControllerChange = (): void => {
    if (!hadController) {
      hadController = true;
      return;
    }
    if (reloading || readReloadFlag(storage)) return; // 같은 페이지·같은 세션에서 한 번만
    reloading = true;
    writeReloadFlag(storage);
    try {
      reload();
    } catch {
      /* 새로고침을 못 해도 게임은 계속 동작 */
    }
  };

  try {
    sw.addEventListener('controllerchange', onControllerChange);
  } catch {
    return () => {};
  }

  return () => {
    try {
      sw.removeEventListener?.('controllerchange', onControllerChange);
    } catch {
      /* ignore */
    }
  };
}

/**
 * 앱이 안정적으로 뜬 뒤(부팅 완료 후) 자동 새로고침 가드 플래그를 푼다.
 * 자동 새로고침으로 들어온 페이지가 아니면 아무것도 하지 않는다.
 */
export function scheduleAutoReloadFlagClear(
  delayMs: number = SW_RELOAD_FLAG_CLEAR_DELAY_MS,
  ctx: FlagClearContext = {},
): void {
  const storage = ctx.storage !== undefined ? ctx.storage : defaultStorage();
  if (!readReloadFlag(storage)) return;
  const schedule = ctx.schedule ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  try {
    schedule(() => {
      try {
        storage?.removeItem(SW_RELOAD_FLAG);
      } catch {
        /* ignore */
      }
    }, delayMs);
  } catch {
    /* ignore */
  }
}

/** 자동 새로고침 가드 플래그를 즉시 지운다. */
export function clearAutoReloadFlag(storage?: StorageLike | null): void {
  const s = storage !== undefined ? storage : defaultStorage();
  try {
    s?.removeItem(SW_RELOAD_FLAG);
  } catch {
    /* ignore */
  }
}

/**
 * 서비스워커 업데이트 확인을 촉진한다.
 * 앱이 다시 화면에 보이거나(visibilitychange) 네트워크가 돌아올 때(online)
 * `registration.update()` 를 호출해 새 배포를 빨리 발견하게 한다.
 * @returns 감시 해제 함수
 */
export function watchServiceWorkerUpdates(
  registration: ServiceWorkerRegistrationLike | null | undefined,
  ctx: UpdateWatchContext = {},
): () => void {
  if (!registration || typeof registration.update !== 'function') return () => {};
  const doc =
    ctx.document !== undefined
      ? ctx.document
      : typeof document !== 'undefined'
        ? (document as unknown as VisibilityDocumentLike)
        : null;
  const win =
    ctx.window !== undefined
      ? ctx.window
      : typeof window !== 'undefined'
        ? (window as unknown as OnlineWindowLike)
        : null;

  let watching = true;
  const checkForUpdate = (): void => {
    if (!watching) return;
    try {
      const result = registration.update();
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(() => {
          /* 오프라인 등 확인 실패는 다음 기회에 다시 */
        });
      }
    } catch {
      /* ignore */
    }
  };
  const onVisibilityChange = (): void => {
    if (doc?.visibilityState === 'visible') checkForUpdate();
  };
  const onOnline = (): void => checkForUpdate();

  try {
    doc?.addEventListener('visibilitychange', onVisibilityChange);
    win?.addEventListener('online', onOnline);
  } catch {
    /* ignore */
  }

  return () => {
    watching = false;
    try {
      doc?.removeEventListener?.('visibilitychange', onVisibilityChange);
      win?.removeEventListener?.('online', onOnline);
    } catch {
      /* ignore */
    }
  };
}
