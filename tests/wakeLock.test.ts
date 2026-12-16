import { describe, it, expect, vi } from 'vitest';
import { WakeLockManager } from '../src/platform/wakeLock';

describe('WakeLockManager', () => {
  it('no-ops cleanly when Wake Lock API is unsupported', async () => {
    const mgr = new WakeLockManager({ wakeLock: undefined, doc: document });
    expect(await mgr.acquire()).toBe(false);
    expect(mgr.active).toBe(false);
    await expect(mgr.release()).resolves.toBeUndefined();
  });

  it('acquires wake lock and automatically re-acquires on visibilitychange to visible', async () => {
    const sentinel = {
      released: false,
      release: vi.fn(async () => {
        sentinel.released = true;
      }),
      addEventListener: vi.fn(),
    };
    const request = vi.fn(async () => sentinel as unknown as WakeLockSentinel);
    const mgr = new WakeLockManager({
      wakeLock: { request } as unknown as WakeLock,
      doc: document,
    });

    expect(await mgr.acquire()).toBe(true);
    expect(request).toHaveBeenCalledWith('screen');
    expect(mgr.active).toBe(true);

    sentinel.released = true;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(2);
    mgr.dispose();
  });

  it('deduplicates concurrent and redundant acquire() calls without leaking sentinels', async () => {
    const sentinel = { released: false, release: vi.fn(async () => {}), addEventListener: vi.fn() };
    const request = vi.fn(async () => sentinel as unknown as WakeLockSentinel);
    const mgr = new WakeLockManager({
      wakeLock: { request } as unknown as WakeLock,
      doc: document,
    });

    const [a, b] = await Promise.all([mgr.acquire(), mgr.acquire()]);
    const c = await mgr.acquire();
    expect([a, b, c]).toEqual([true, true, true]);
    expect(request).toHaveBeenCalledTimes(1);
    mgr.dispose();
  });

  it('immediately releases sentinel if release() is called while acquire() is in flight', async () => {
    let resolveReq!: (s: WakeLockSentinel) => void;
    const sentinel = {
      released: false,
      release: vi.fn(async () => {
        sentinel.released = true;
      }),
      addEventListener: vi.fn(),
    };
    const request = vi.fn(
      () =>
        new Promise<WakeLockSentinel>((res) => {
          resolveReq = res;
        }),
    );
    const mgr = new WakeLockManager({
      wakeLock: { request } as unknown as WakeLock,
      doc: document,
    });

    const pending = mgr.acquire();
    await mgr.release();
    resolveReq(sentinel as unknown as WakeLockSentinel);
    expect(await pending).toBe(false);
    expect(sentinel.release).toHaveBeenCalledTimes(1);
    expect(mgr.active).toBe(false);
  });
});
