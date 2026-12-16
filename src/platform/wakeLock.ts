export interface WakeLockDeps {
  wakeLock?: WakeLock;
  doc?: Document;
}

export class WakeLockManager {
  private readonly wakeLockApi: WakeLock | undefined;
  private readonly doc: Document | undefined;

  private sentinel: WakeLockSentinel | null = null;
  private inFlight: Promise<boolean> | null = null;
  private desired = false;

  private readonly handleVisibilityChange = (): void => {
    if (this.desired && this.doc?.visibilityState === 'visible') {
      if (!this.active) {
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

  acquire(): Promise<boolean> {
    this.desired = true;
    if (this.active) {
      return Promise.resolve(true);
    }
    if (this.inFlight) {
      return this.inFlight;
    }
    if (!this.wakeLockApi || typeof this.wakeLockApi.request !== 'function') {
      return Promise.resolve(false);
    }

    let req!: Promise<boolean>;
    req = (async (): Promise<boolean> => {
      try {
        const sentinel = await this.wakeLockApi!.request('screen');
        if (!this.desired) {
          try {
            await sentinel.release();
          } catch {
            // Ignore
          }
          return false;
        }
        this.sentinel = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (this.sentinel === sentinel) {
            this.sentinel = null;
          }
        });
        return true;
      } catch {
        return false;
      } finally {
        if (this.inFlight === req) {
          this.inFlight = null;
        }
      }
    })();

    this.inFlight = req;
    return req;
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
