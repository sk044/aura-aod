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
      onCycleMood: vi.fn(),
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

  it('routes all 4 visualizer buttons, mood cycle, Space/H toggle, and toast auto-dismiss', () => {
    const { container, callbacks, hud } = setup(true, true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' }));
    expect(container.querySelector('.hud-pill')?.classList.contains('is-visible')).toBe(true);

    for (const mode of ['border-grain', 'liquid-vortex', 'radial-prism', 'particle-storm']) {
      const btn = container.querySelector(`[data-viz="${mode}"]`) as HTMLButtonElement | null;
      expect(btn).not.toBeNull();
      btn!.click();
      expect(callbacks.onSelectVisualizer).toHaveBeenCalledWith(mode);
    }

    const moodBtn = container.querySelector('[data-action="mood"]') as HTMLButtonElement | null;
    expect(moodBtn?.textContent).toBe('Auto');
    moodBtn!.click();
    expect(callbacks.onCycleMood).toHaveBeenCalledTimes(1);

    hud.setPreferences({ ...DEFAULT_PREFERENCES, mood: 'ultraviolet' });
    expect(moodBtn?.textContent).toBe('UV');

    hud.showToast('Microphone permission denied');
    const toast = container.querySelector('.hud-toast')!;
    expect(toast.textContent).toBe('Microphone permission denied');
    expect(toast.classList.contains('is-visible')).toBe(true);
    vi.advanceTimersByTime(4000);
    expect(toast.classList.contains('is-visible')).toBe(false);
    hud.dispose();
  });

  it('no-ops when clicking the already-active audio source button', () => {
    const { container, callbacks, hud } = setup(true, true);
    hud.setAudioMode('mic');

    (container.querySelector('[data-audio="mic"]') as HTMLButtonElement).click();
    expect(callbacks.onSelectAudio).not.toHaveBeenCalled();

    (container.querySelector('[data-audio="tab"]') as HTMLButtonElement).click();
    expect(callbacks.onSelectAudio).toHaveBeenCalledWith('tab');
    hud.dispose();
  });
});
