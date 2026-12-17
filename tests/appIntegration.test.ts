import { describe, it, expect, vi, afterEach } from 'vitest';
import { bootstrapApp } from '../src/main';

describe('bootstrapApp', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('renders a graceful WebGL2 fallback notice without throwing when WebGL2 is unavailable', () => {
    document.body.innerHTML = `
      <canvas id="viz-canvas"></canvas>
      <div id="clock-root"></div>
      <div id="hud-root"></div>
      <div id="fallback-root"></div>
    `;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    const app = bootstrapApp(document);
    expect(document.getElementById('fallback-root')?.textContent).toMatch(/webgl2/i);
    expect(document.querySelector('.clock-hours')?.textContent).toMatch(/^\d{1,2}$/);
    app.dispose();
  });

  it('requests Screen Wake Lock on startup for zero-tap docked AOD use', () => {
    document.body.innerHTML = `
      <canvas id="viz-canvas"></canvas>
      <div id="clock-root"></div>
      <div id="hud-root"></div>
      <div id="fallback-root"></div>
    `;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const request = vi.fn(async () => ({ released: false, release: vi.fn(), addEventListener: vi.fn() }));
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request },
      configurable: true,
    });

    const app = bootstrapApp(document);
    expect(request).toHaveBeenCalledWith('screen');
    app.dispose();
  });

  it('migrates legacy V1 ferrofluid preference, cycles mood in HUD, persists it, and harmonizes C2 clock CSS variables', () => {
    const store = new Map<string, string>();
    store.set(
      'aura-aod.preferences.v1',
      JSON.stringify({ visualizer: 'ferrofluid', sensitivity: 1.2, brightness: 1, clockFormat: '24h' }),
    );
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
    };
    const origDesc = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', { value: mockStorage, configurable: true });

    try {
      document.body.innerHTML = `
        <canvas id="viz-canvas"></canvas>
        <div id="clock-root"></div>
        <div id="hud-root"></div>
        <div id="fallback-root"></div>
      `;
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

      const app = bootstrapApp(document);
      const vortexBtn = document.querySelector('[data-viz="liquid-vortex"]') as HTMLButtonElement | null;
      expect(vortexBtn?.classList.contains('is-active')).toBe(true);

      const moodBtn = document.querySelector('[data-action="mood"]') as HTMLButtonElement | null;
      expect(moodBtn?.textContent).toBe('Auto');
      // Auto -> Cyber -> Solar
      moodBtn?.click();
      moodBtn?.click();
      expect(moodBtn?.textContent).toBe('Solar');

      const saved = JSON.parse(store.get('aura-aod.preferences.v1') || '{}');
      expect(saved.mood).toBe('solar');
      expect(saved.visualizer).toBe('liquid-vortex');

      const clockWrap = document.querySelector('.clock-shell') as HTMLElement | null;
      expect(clockWrap?.dataset.style).toBe('float');

      // Cycle clock style: float -> ultra-light -> editorial -> swiss-analog
      const clockStyleBtn = document.querySelector('[data-action="clock-style"]') as HTMLButtonElement | null;
      expect(clockStyleBtn?.textContent).toBe('Float');
      clockStyleBtn?.click();
      clockStyleBtn?.click();
      clockStyleBtn?.click();
      expect(clockStyleBtn?.textContent).toBe('Analog');
      expect(clockWrap?.dataset.style).toBe('swiss-analog');
      expect(document.querySelector('.analog-dial')).not.toBeNull();

      const savedAfterClock = JSON.parse(store.get('aura-aod.preferences.v1') || '{}');
      expect(savedAfterClock.clockStyle).toBe('swiss-analog');
      expect(savedAfterClock.mood).toBe('solar');
      expect(savedAfterClock.visualizer).toBe('liquid-vortex');
      app.dispose();
    } finally {
      if (origDesc) {
        Object.defineProperty(window, 'localStorage', origDesc);
      }
    }
  });
});
