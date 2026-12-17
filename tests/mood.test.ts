import { describe, it, expect } from 'vitest';
import { MoodEngine, sampleMoodPalette } from '../src/audio/mood';

describe('MoodEngine', () => {
  it('interpolates smoothly and wraps cleanly across position 3.9 -> 0.1 without NaN or out-of-range RGB', () => {
    for (const pos of [-0.5, 0, 1.5, 3.9, 4.1, 100]) {
      const m = sampleMoodPalette(pos);
      expect(m.position).toBeGreaterThanOrEqual(0);
      expect(m.position).toBeLessThan(4);
      for (const rgb of m.shaderStops) {
        for (const c of rgb) {
          expect(Number.isFinite(c)).toBe(true);
          expect(c).toBeGreaterThanOrEqual(0);
          expect(c).toBeLessThanOrEqual(1);
        }
      }
      expect(m.clock.hours).toHaveLength(3);
      expect(m.clock.minutes).toHaveLength(3);
    }
  });

  it('evolves mood during active music and drifts smoothly back toward Cyber Gemini (0) at silence', () => {
    const engine = new MoodEngine('auto');
    let last = engine.update(
      { energy: 0.85, beatPulse: 1, beatCount: 1, spectralCentroid: 0.15, isSilent: false },
      0.5,
    );
    for (let i = 2; i <= 16; i++) {
      last = engine.update(
        {
          energy: 0.85,
          beatPulse: i % 2 === 0 ? 1 : 0.1,
          beatCount: i,
          spectralCentroid: 0.15,
          isSilent: false,
        },
        0.5,
      );
    }
    expect(last.position).toBeGreaterThan(0.25);

    for (let i = 0; i < 40; i++) {
      last = engine.update(
        { energy: 0, beatPulse: 0, beatCount: 16, spectralCentroid: 0.5, isSilent: true },
        0.5,
      );
    }
    const distToZero = Math.min(last.position, 4 - last.position);
    expect(distToZero).toBeLessThan(0.12);
  });

  it('locks onto the selected fixed palette when mood mode is not auto', () => {
    const engine = new MoodEngine('solar');
    let res = engine.update(
      { energy: 0, beatPulse: 0, beatCount: 0, spectralCentroid: 0.5, isSilent: true },
      0.5,
    );
    for (let i = 0; i < 20; i++) {
      res = engine.update(
        { energy: 0, beatPulse: 0, beatCount: 0, spectralCentroid: 0.5, isSilent: true },
        0.5,
      );
    }
    expect(res.position).toBeCloseTo(1.0, 1);
  });
});
