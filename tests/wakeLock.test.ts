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
});
