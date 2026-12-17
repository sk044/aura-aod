import { describe, it, expect, vi } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_STORAGE_KEY,
  sanitizePreferences,
  loadPreferences,
  savePreferences,
  nextBrightness,
  nextMoodMode,
  nextClockStyle,
} from '../src/state/preferences';

describe('preferences', () => {
  it('returns defaults when storage is empty or JSON is corrupted', () => {
    const empty = { getItem: () => null };
    const broken = { getItem: () => '{not-json' };
    expect(loadPreferences(empty)).toEqual(DEFAULT_PREFERENCES);
    expect(loadPreferences(broken)).toEqual(DEFAULT_PREFERENCES);
  });

  it('sanitizes unknown values and clamps out-of-range sensitivity and brightness', () => {
    expect(
      sanitizePreferences({
        visualizer: 'milkdrop',
        clockStyle: 'sundial',
        sensitivity: 99,
        brightness: 0,
        clockFormat: 'military',
      }),
    ).toEqual({
      visualizer: 'border-grain',
      clockStyle: 'float',
      mood: 'auto',
      sensitivity: 2.5,
      brightness: 1,
      clockFormat: '24h',
    });

    expect(sanitizePreferences({ sensitivity: 0.01, brightness: Number.NaN })).toEqual({
      ...DEFAULT_PREFERENCES,
      sensitivity: 0.3,
    });
  });

  it('migrates legacy V1 ferrofluid preference to liquid-vortex and validates mood', () => {
    expect(
      sanitizePreferences({
        visualizer: 'ferrofluid',
        sensitivity: 1.4,
        brightness: 0.65,
        clockFormat: '12h',
      }),
    ).toEqual({
      visualizer: 'liquid-vortex',
      clockStyle: 'float',
      mood: 'auto',
      sensitivity: 1.4,
      brightness: 0.65,
      clockFormat: '12h',
    });

    expect(
      sanitizePreferences({
        visualizer: 'singularity',
        clockStyle: 'swiss-analog',
        mood: 'solar',
      }),
    ).toMatchObject({
      visualizer: 'singularity',
      clockStyle: 'swiss-analog',
      mood: 'solar',
    });
    for (const v of ['singularity', 'tesla-arc', 'cymatics', 'horizon'] as const) {
      expect(sanitizePreferences({ visualizer: v }).visualizer).toBe(v);
    }
    for (const c of ['float', 'ultra-light', 'editorial', 'swiss-analog', 'dot-matrix'] as const) {
      expect(sanitizePreferences({ clockStyle: c }).clockStyle).toBe(c);
    }

    expect(sanitizePreferences({ visualizer: 'radial-prism', mood: 'solar' })).toMatchObject({
      visualizer: 'radial-prism',
      mood: 'solar',
    });
    expect(sanitizePreferences({ visualizer: 'particle-storm', mood: 'neon-garbage' })).toMatchObject({
      visualizer: 'particle-storm',
      mood: 'auto',
    });
  });

  it('round-trips valid preferences through storage and ignores quota errors on save', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => map.set(k, v),
    };
    const custom = {
      visualizer: 'cymatics' as const,
      clockStyle: 'dot-matrix' as const,
      mood: 'aurora' as const,
      sensitivity: 1.6,
      brightness: 0.65 as const,
      clockFormat: '12h' as const,
    };
    savePreferences(custom, storage);
    expect(map.has(PREFERENCES_STORAGE_KEY)).toBe(true);
    expect(loadPreferences(storage)).toEqual(custom);

    const throwing = {
      setItem: vi.fn(() => {
        throw new Error('QuotaExceededError');
      }),
    };
    expect(() => savePreferences(custom, throwing)).not.toThrow();
  });

  it('cycles brightness through 1 -> 0.65 -> 0.35 -> 1', () => {
    expect(nextBrightness(1)).toBe(0.65);
    expect(nextBrightness(0.65)).toBe(0.35);
    expect(nextBrightness(0.35)).toBe(1);
  });

  it('cycles mood through auto -> cyber -> solar -> aurora -> ultraviolet -> auto', () => {
    expect(nextMoodMode('auto')).toBe('cyber');
    expect(nextMoodMode('cyber')).toBe('solar');
    expect(nextMoodMode('solar')).toBe('aurora');
    expect(nextMoodMode('aurora')).toBe('ultraviolet');
    expect(nextMoodMode('ultraviolet')).toBe('auto');
  });

  it('cycles clockStyle through float -> ultra-light -> editorial -> swiss-analog -> dot-matrix -> float', () => {
    expect(nextClockStyle('float')).toBe('ultra-light');
    expect(nextClockStyle('ultra-light')).toBe('editorial');
    expect(nextClockStyle('editorial')).toBe('swiss-analog');
    expect(nextClockStyle('swiss-analog')).toBe('dot-matrix');
    expect(nextClockStyle('dot-matrix')).toBe('float');
  });
});
