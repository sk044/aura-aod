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
});
