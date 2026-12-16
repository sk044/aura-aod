import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HudController } from '../src/hud/hudController';
import { DEFAULT_PREFERENCES } from '../src/state/preferences';

describe('HudController', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  function setup(canTabAudio = true, canFullscreen = true) {
    const container = document.createElement('div');
    const tapTarget = document.createElement('div');
    document.body.append(tapTarget, container);
    const callbacks = {
      onSelectVisualizer: vi.fn(),
      onSelectAudio: vi.fn(),
      onChangeSensitivity: vi.fn(),
      onCycleBrightness: vi.fn(),
      onToggleClockFormat: vi.fn(),
      onToggleFullscreen: vi.fn(),
    };
    const hud = new HudController({
      container,
      tapTarget,
      initialPrefs: { ...DEFAULT_PREFERENCES },
      canTabAudio,
      canFullscreen,
      callbacks,
    });
    return { container, tapTarget, callbacks, hud };
  }

  it('shows first-visit prompt, hides Tab button when unsupported, and auto-hides HUD after 4s', () => {
    const { container, tapTarget, hud } = setup(false, false);
    expect(container.querySelector('.hud-onboarding')?.classList.contains('is-visible')).toBe(true);
    expect(container.querySelector('[data-audio="tab"]')).toBeNull();
    expect(container.querySelector('[data-action="fullscreen"]')).toBeNull();

    tapTarget.click();
    const pill = container.querySelector('.hud-pill')!;
    expect(pill.classList.contains('is-visible')).toBe(true);

    vi.advanceTimersByTime(4000);
    expect(pill.classList.contains('is-visible')).toBe(false);
    hud.dispose();
  });

  it('routes button interactions, toggles HUD on Space/H, and auto-dismisses toast after 4s', () => {
    const { container, callbacks, hud } = setup(true, true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' }));
    expect(container.querySelector('.hud-pill')?.classList.contains('is-visible')).toBe(true);

    (container.querySelector('[data-viz="ferrofluid"]') as HTMLButtonElement).click();
    expect(callbacks.onSelectVisualizer).toHaveBeenCalledWith('ferrofluid');

    (container.querySelector('[data-audio="mic"]') as HTMLButtonElement).click();
    expect(callbacks.onSelectAudio).toHaveBeenCalledWith('mic');

    hud.showToast('Microphone permission denied');
    const toast = container.querySelector('.hud-toast')!;
    expect(toast.textContent).toBe('Microphone permission denied');
    expect(toast.classList.contains('is-visible')).toBe(true);
    vi.advanceTimersByTime(4000);
    expect(toast.classList.contains('is-visible')).toBe(false);
    hud.dispose();
  });
});
