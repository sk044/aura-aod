export interface WakeLockDeps {
  wakeLock?: WakeLock;
  doc?: Document;
}

export class WakeLockManager {
  private readonly wakeLockApi: WakeLock | undefined;
  private readonly doc: Document | undefined;

  private sentinel: WakeLockSentinel | null = null;
  private desired = false;

  private readonly handleVisibilityChange = (): void => {
    if (this.desired && this.doc?.visibilityState === 'visible') {
      if (!this.sentinel || this.sentinel.released) {
        void this.acquire();
      }
    }
  };

  constructor(deps?: WakeLockDeps) {
    this.wakeLockApi =
      deps && 'wakeLock' in deps
        ? deps.wakeLock
        : typeof navigator !== 'undefined'
          ? navigator.wakeLock
          : undefined;
    this.doc = deps?.doc ?? (typeof document !== 'undefined' ? document : undefined);
    this.doc?.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  get active(): boolean {
    return this.sentinel !== null && !this.sentinel.released;
  }

  async acquire(): Promise<boolean> {
    this.desired = true;
    if (!this.wakeLockApi || typeof this.wakeLockApi.request !== 'function') {
      return false;
    }
    try {
      const sentinel = await this.wakeLockApi.request('screen');
      this.sentinel = sentinel;
      sentinel.addEventListener?.('release', () => {
        if (this.sentinel === sentinel) {
          this.sentinel = null;
        }
      });
      return true;
    } catch {
      return false;
    }
  }

  async release(): Promise<void> {
    this.desired = false;
    const current = this.sentinel;
    this.sentinel = null;
    if (current && !current.released) {
      try {
        await current.release();
      } catch {
        // Ignore release errors
      }
    }
  }

  dispose(): void {
    this.doc?.removeEventListener('visibilitychange', this.handleVisibilityChange);
    void this.release();
  }
}
