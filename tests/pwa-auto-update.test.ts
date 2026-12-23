import { describe, expect, it, vi } from 'vitest';
import {
  SW_RELOAD_FLAG,
  clearAutoReloadFlag,
  installAutoReloadOnControllerChange,
  scheduleAutoReloadFlagClear,
  watchServiceWorkerUpdates,
} from '../src/pwa/autoUpdate';

type Listener = () => void;

function fakeSW(controller: unknown = { id: 'old' }) {
  const listeners = new Map<string, Set<Listener>>();
  return {
    controller,
    addEventListener(type: string, fn: Listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: Listener) {
      listeners.get(type)?.delete(fn);
    },
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0;
    },
    fire(type: string) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn();
    },
  };
}

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, String(v));
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}

describe('PWA 자동 새로고침 (controllerchange)', () => {
  it('이미 컨트롤러가 있던 페이지에서 새 서비스워커가 넘겨받으면 딱 한 번 새로고침한다', () => {
    const sw = fakeSW({ id: 'old' });
    const storage = fakeStorage();
    const reload = vi.fn();
    installAutoReloadOnControllerChange({ serviceWorker: sw, storage, reload });

    sw.fire('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem(SW_RELOAD_FLAG)).toBe('1');

    // 같은 페이지에서 이벤트가 다시 와도 두 번 새로고침하지 않는다
    sw.fire('controllerchange');
    sw.fire('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('첫 방문(컨트롤러 없음)의 clientsClaim 에서는 새로고침하지 않고, 그 뒤 업데이트에서만 새로고침한다', () => {
    const sw = fakeSW(null);
    const storage = fakeStorage();
    const reload = vi.fn();
    installAutoReloadOnControllerChange({ serviceWorker: sw, storage, reload });

    // 첫 설치: clientsClaim 으로 컨트롤러가 생긴 것뿐
    sw.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();
    expect(storage.getItem(SW_RELOAD_FLAG)).toBeNull();

    // 그 뒤 새 버전으로 교체되면 이제는 새로고침한다
    sw.controller = { id: 'new' };
    sw.fire('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem(SW_RELOAD_FLAG)).toBe('1');
  });

  it('이미 자동 새로고침한 세션(플래그=1)에서는 다시 불러도 새로고침하지 않아 무한 루프를 막는다', () => {
    const sw = fakeSW({ id: 'new' });
    const storage = fakeStorage({ [SW_RELOAD_FLAG]: '1' });
    const reload = vi.fn();
    installAutoReloadOnControllerChange({ serviceWorker: sw, storage, reload });

    sw.fire('controllerchange');
    sw.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();
  });

  it('sessionStorage 를 못 써도(예외·없음) 페이지당 한 번만 새로고침한다', () => {
    const sw = fakeSW({ id: 'old' });
    const reload = vi.fn();
    const throwingStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    installAutoReloadOnControllerChange({ serviceWorker: sw, storage: throwingStorage, reload });
    sw.fire('controllerchange');
    sw.fire('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);

    const sw2 = fakeSW({ id: 'old' });
    const reload2 = vi.fn();
    installAutoReloadOnControllerChange({ serviceWorker: sw2, storage: null, reload: reload2 });
    sw2.fire('controllerchange');
    sw2.fire('controllerchange');
    expect(reload2).toHaveBeenCalledTimes(1);
  });

  it('서비스워커가 없는 환경에서는 아무 일도 하지 않고 해제 함수만 돌려준다', () => {
    const cleanup = installAutoReloadOnControllerChange({ serviceWorker: null, storage: fakeStorage(), reload: vi.fn() });
    expect(typeof cleanup).toBe('function');
    expect(() => cleanup()).not.toThrow();
  });

  it('해제 함수를 부르면 controllerchange 리스너가 제거된다', () => {
    const sw = fakeSW({ id: 'old' });
    const reload = vi.fn();
    const cleanup = installAutoReloadOnControllerChange({ serviceWorker: sw, storage: fakeStorage(), reload });
    expect(sw.listenerCount('controllerchange')).toBe(1);
    cleanup();
    expect(sw.listenerCount('controllerchange')).toBe(0);
    sw.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('PWA 자동 새로고침 가드 플래그 해제', () => {
  it('자동 새로고침으로 들어온 페이지면 부팅 뒤 delayMs 후 플래그를 푼다', () => {
    const storage = fakeStorage({ [SW_RELOAD_FLAG]: '1' });
    let scheduled: { fn: () => void; ms: number } | null = null;
    scheduleAutoReloadFlagClear(10_000, {
      storage,
      schedule: (fn, ms) => {
        scheduled = { fn, ms };
      },
    });
    expect(scheduled).not.toBeNull();
    expect(scheduled!.ms).toBe(10_000);
    expect(storage.getItem(SW_RELOAD_FLAG)).toBe('1'); // 예약 시점에는 아직 유지
    scheduled!.fn();
    expect(storage.getItem(SW_RELOAD_FLAG)).toBeNull();
    // 플래그가 풀린 뒤 다음 업데이트는 다시 자동 새로고침된다
    const sw = fakeSW({ id: 'new-2' });
    const reload = vi.fn();
    installAutoReloadOnControllerChange({ serviceWorker: sw, storage, reload });
    sw.fire('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('자동 새로고침으로 들어온 페이지가 아니면 아무것도 예약하지 않는다', () => {
    const storage = fakeStorage();
    const schedule = vi.fn();
    scheduleAutoReloadFlagClear(10_000, { storage, schedule });
    expect(schedule).not.toHaveBeenCalled();
  });

  it('clearAutoReloadFlag 는 예외 없이 플래그만 지운다', () => {
    const storage = fakeStorage({ [SW_RELOAD_FLAG]: '1', other: 'x' });
    clearAutoReloadFlag(storage);
    expect(storage.getItem(SW_RELOAD_FLAG)).toBeNull();
    expect(storage.getItem('other')).toBe('x');
    expect(() => clearAutoReloadFlag(null)).not.toThrow();
  });
});

describe('서비스워커 업데이트 확인 감시', () => {
  function fakeDoc(visibilityState = 'visible') {
    const listeners = new Map<string, Set<Listener>>();
    return {
      visibilityState,
      addEventListener(type: string, fn: Listener) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener(type: string, fn: Listener) {
        listeners.get(type)?.delete(fn);
      },
      listenerCount(type: string) {
        return listeners.get(type)?.size ?? 0;
      },
      fire(type: string) {
        for (const fn of [...(listeners.get(type) ?? [])]) fn();
      },
    };
  }

  it('화면이 다시 보일 때(visible)와 온라인 복귀 시 registration.update() 를 부른다', () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const doc = fakeDoc('hidden');
    const win = fakeDoc();
    const stop = watchServiceWorkerUpdates({ update }, { document: doc, window: win });

    // 숨겨질 때는 확인하지 않는다
    doc.fire('visibilitychange');
    expect(update).not.toHaveBeenCalled();

    doc.visibilityState = 'visible';
    doc.fire('visibilitychange');
    expect(update).toHaveBeenCalledTimes(1);

    win.fire('online');
    expect(update).toHaveBeenCalledTimes(2);

    stop();
    doc.fire('visibilitychange');
    win.fire('online');
    expect(update).toHaveBeenCalledTimes(2);
    expect(doc.listenerCount('visibilitychange')).toBe(0);
    expect(win.listenerCount('online')).toBe(0);
  });

  it('update() 가 거부되거나 예외를 던져도 조용히 넘어간다', async () => {
    const rejecting = { update: vi.fn().mockRejectedValue(new Error('offline')) };
    const doc = fakeDoc('visible');
    const win = fakeDoc();
    const stop = watchServiceWorkerUpdates(rejecting, { document: doc, window: win });
    doc.fire('visibilitychange');
    win.fire('online');
    await Promise.resolve();
    expect(rejecting.update).toHaveBeenCalledTimes(2);
    stop();

    const throwing = {
      update: () => {
        throw new Error('boom');
      },
    };
    const stop2 = watchServiceWorkerUpdates(throwing, { document: fakeDoc('visible'), window: fakeDoc() });
    expect(() => stop2()).not.toThrow();
  });

  it('등록 정보가 없거나 update 가 없으면 감시하지 않는다', () => {
    expect(typeof watchServiceWorkerUpdates(null)).toBe('function');
    expect(typeof watchServiceWorkerUpdates(undefined)).toBe('function');
    const stop = watchServiceWorkerUpdates({ update: undefined } as unknown as { update(): Promise<unknown> });
    expect(() => stop()).not.toThrow();
  });
});
