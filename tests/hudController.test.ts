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
      onCycleClockStyle: vi.fn(),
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

  it('routes all 8 visualizer buttons, clock style cycle, mood cycle, 1-8/C/M/H shortcuts, and toast auto-dismiss', () => {
    const { container, callbacks, hud } = setup(true, true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' }));
    expect(container.querySelector('.hud-pill')?.classList.contains('is-visible')).toBe(true);

    for (const mode of [
      'border-grain',
      'liquid-vortex',
      'radial-prism',
      'particle-storm',
      'singularity',
      'tesla-arc',
      'cymatics',
      'horizon',
    ]) {
      const btn = container.querySelector(`[data-viz="${mode}"]`) as HTMLButtonElement | null;
      expect(btn).not.toBeNull();
      btn!.click();
      expect(callbacks.onSelectVisualizer).toHaveBeenCalledWith(mode);
    }

    const clockStyleBtn = container.querySelector('[data-action="clock-style"]') as HTMLButtonElement | null;
    expect(clockStyleBtn?.textContent).toBe('Float');
    clockStyleBtn!.click();
    expect(callbacks.onCycleClockStyle).toHaveBeenCalledTimes(1);

    hud.setPreferences({ ...DEFAULT_PREFERENCES, clockStyle: 'swiss-analog' });
    expect(clockStyleBtn?.textContent).toBe('Analog');
    hud.setPreferences({ ...DEFAULT_PREFERENCES, clockStyle: 'dot-matrix' });
    expect(clockStyleBtn?.textContent).toBe('Matrix');

    // Keyboard shortcuts 1-8 select all visualizers, C cycles clock style, M cycles mood, F toggles fullscreen, Space toggles HUD
    const expectedKeys: Array<[string, string]> = [
      ['1', 'border-grain'],
      ['2', 'liquid-vortex'],
      ['3', 'radial-prism'],
      ['4', 'particle-storm'],
      ['5', 'singularity'],
      ['6', 'tesla-arc'],
      ['7', 'cymatics'],
      ['8', 'horizon'],
    ];
    for (const [key, mode] of expectedKeys) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key }));
      expect(callbacks.onSelectVisualizer).toHaveBeenLastCalledWith(mode);
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c' }));
    expect(callbacks.onCycleClockStyle).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }));
    expect(callbacks.onCycleMood).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }));
    expect(callbacks.onToggleFullscreen).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(container.querySelector('.hud-pill')?.classList.contains('is-visible')).toBe(false);

    // Shortcuts must be ignored when focus/event target is a button or input slider
    clockStyleBtn!.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    expect(callbacks.onCycleClockStyle).toHaveBeenCalledTimes(2);
    const slider = container.querySelector('.hud-slider') as HTMLInputElement;
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    expect(callbacks.onCycleClockStyle).toHaveBeenCalledTimes(2);

    const moodBtn = container.querySelector('[data-action="mood"]') as HTMLButtonElement | null;
    expect(moodBtn?.textContent).toBe('Auto');
    moodBtn!.click();
    expect(callbacks.onCycleMood).toHaveBeenCalledTimes(2);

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
