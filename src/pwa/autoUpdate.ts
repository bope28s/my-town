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

/** 새 버전으로 새로고침을 기다리는 중인 작업(tick)과 구독자 */
let pendingUpdateApply: (() => void) | null = null;
const pendingUpdateListeners = new Set<(pending: boolean) => void>();
/** 자동 새로고침으로 들어온 페이지가 안정적으로 뜬 뒤 플래그를 풀기까지의 시간 */
export const SW_RELOAD_FLAG_CLEAR_DELAY_MS = 10_000;

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface ServiceWorkerContainerLike {
  controller: unknown;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

export interface WorkerLike {
  postMessage(message: unknown): void;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
  state?: string;
}

export interface ServiceWorkerRegistrationLike {
  update(): Promise<unknown>;
  /** skipWaiting:false 서비스워커에서는 새 버전이 waiting 상태로 대기한다 */
  waiting?: WorkerLike | null;
  installing?: WorkerLike | null;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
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
  /** 지금 바로 새로고침해도 되는지(저장 안 한 작업이 없는 안전한 화면인지) 판정한다. 없으면 항상 안전으로 본다. */
  canReload?: () => boolean;
}

/** 새 서비스워커에게 지금 교체(skipWaiting)하라고 보내는 메시지 */
export const SKIP_WAITING_MESSAGE = { type: 'SKIP_WAITING' } as const;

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
  let ownPending: (() => void) | null = null;

  const doReload = (): void => {
    if (reloading || readReloadFlag(storage)) return; // 같은 페이지·같은 세션에서 한 번만
    reloading = true;
    writeReloadFlag(storage);
    try {
      reload();
    } catch {
      /* 새로고침을 못 해도 게임은 계속 동작 */
    }
  };

  const onControllerChange = (): void => {
    if (!hadController) {
      hadController = true;
      return;
    }
    if (reloading || readReloadFlag(storage) || pendingUpdateApply) return;
    let safe = true;
    try {
      safe = ctx.canReload ? ctx.canReload() : true;
    } catch {
      safe = true;
    }
    if (!safe) {
      // 제작 중·저장 안 한 초안이 있으면 바로 새로고침하지 않고 미뤄 둔다.
      // 안전한 화면(마을·로비 등)으로 넘어갈 때 applyPendingUpdate() 로 적용한다.
      const defer = (): void => {
        if (pendingUpdateApply === defer) {
          pendingUpdateApply = null;
          emitPendingUpdate();
        }
        doReload();
      };
      ownPending = defer;
      pendingUpdateApply = defer;
      emitPendingUpdate();
      return;
    }
    doReload();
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
    if (ownPending && pendingUpdateApply === ownPending) {
      pendingUpdateApply = null;
      ownPending = null;
      emitPendingUpdate();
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

/** 지금 저장 안 된 작업이 있어 자동 새로고침을 미뤄야 하는지 판정한다. */
export const BUSY_CREATION_SCREENS = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier', 'create-village', 'create-resident'] as const;

/** 열려 있으면 새로고침을 미루는 편집 모달/입력 상태 */
export const BUSY_EDIT_MODALS = ['settings', 'build', 'shop', 'today', 'help'] as const;

export interface ReloadSafetyOptions {
  /** 열려 있는 모달 (설정·가게 짓기 등) */
  modal?: string | null;
  /** 화면 안의 편집 입력(가게 이름 바꾸기 등)이 열려 있는지 */
  editing?: boolean;
}

/**
 * 자동 새로고침해도 안전한 화면 상태인지.
 * - 제작·활동 화면(제빵사·꽃집·수의사·부티크)과 마을/주민 만들기 입력 화면에서는 미룬다.
 * - 메모리 초안(activityDrafts)이 하나라도 남아 있으면(앨범 잠깐 다녀오기 등) 미룬다.
 * - 편집 모달이 열려 있거나 가게 이름 편집 중이면 미룬다.
 */
export function isReloadSafeState(screen: string, draftCount: number, opts?: ReloadSafetyOptions): boolean {
  if ((BUSY_CREATION_SCREENS as readonly string[]).includes(screen)) return false;
  if (draftCount > 0) return false;
  if (opts?.editing) return false;
  if (opts?.modal && opts.modal !== null) return false;
  return true;
}

/**
 * 대기 중인 새 서비스워커(waiting)가 있으면 "새 버전 준비" 상태로 표시하고,
 * 안전해졌을 때 SKIP_WAITING 을 보내도록 예약한다.
 * skipWaiting:false 로 만든 서비스워커는 이 메시지를 받기 전까지 교체되지 않는다.
 */
export function markUpdateWaiting(registration: ServiceWorkerRegistrationLike | null | undefined): boolean {
  const waiting = registration?.waiting;
  if (!waiting || typeof waiting.postMessage !== 'function') return false;
  if (pendingUpdateApply) return true;
  const apply = (): void => {
    try {
      waiting.postMessage(SKIP_WAITING_MESSAGE);
    } catch {
      /* 메시지를 못 보내도 다음 기회에 다시 */
    }
  };
  pendingUpdateApply = apply;
  emitPendingUpdate();
  return true;
}

function emitPendingUpdate(): void {
  const pending = pendingUpdateApply !== null;
  for (const fn of [...pendingUpdateListeners]) {
    try {
      fn(pending);
    } catch {
      /* ignore */
    }
  }
}

/** 새 버전 준비 배너 표시 상태 구독 (React useSyncExternalStore 용) */
export function subscribeUpdatePending(listener: (pending: boolean) => void): () => void {
  pendingUpdateListeners.add(listener);
  return () => {
    pendingUpdateListeners.delete(listener);
  };
}

/** 새 버전이 준비되어 저장 후 새로고침을 기다리는 중인지 */
export function isUpdatePending(): boolean {
  return pendingUpdateApply !== null;
}

/**
 * 미뤄 둔 새 버전 새로고침을 지금 적용한다.
 * @returns 실제로 새로고침을 시작했으면 true
 */
export function applyPendingUpdate(): boolean {
  const fn = pendingUpdateApply;
  if (!fn) return false;
  pendingUpdateApply = null;
  emitPendingUpdate();
  fn();
  return true;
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
  const checkWaiting = (): boolean => markUpdateWaiting(registration);
  const checkForUpdate = (): void => {
    if (!watching) return;
    if (checkWaiting()) return;
    try {
      const result = registration.update();
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        (result as Promise<unknown>)
          .then(() => {
            if (watching) checkWaiting();
          })
          .catch(() => {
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
  const onUpdateFound = (): void => {
    // 새 워커 설치가 끝나 waiting 상태가 되면 바로 알린다
    const installing = registration.installing;
    if (installing && typeof installing.addEventListener === 'function') {
      installing.addEventListener('statechange', () => {
        if (watching) checkWaiting();
      });
    }
    setTimeout(() => {
      if (watching) checkWaiting();
    }, 0);
  };

  try {
    doc?.addEventListener('visibilitychange', onVisibilityChange);
    win?.addEventListener('online', onOnline);
    registration.addEventListener?.('updatefound', onUpdateFound);
  } catch {
    /* ignore */
  }
  // 등록 직후 이미 waiting 워커가 있을 수도 있다
  checkWaiting();

  return () => {
    watching = false;
    try {
      doc?.removeEventListener?.('visibilitychange', onVisibilityChange);
      win?.removeEventListener?.('online', onOnline);
      registration.removeEventListener?.('updatefound', onUpdateFound);
    } catch {
      /* ignore */
    }
  };
}
