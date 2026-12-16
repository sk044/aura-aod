import { describe, it, expect } from 'vitest';
import {
  formatClockDisplay,
  computeBurnInOffset,
  computeColonOpacity,
} from '../src/clock/clockMath';

describe('clockMath', () => {
  it('formats 24h and 12h across midnight, noon, and afternoon without AM/PM', () => {
    const midnight = new Date(2026, 11, 16, 0, 5); // Wed Dec 16, 00:05
    const noon = new Date(2026, 11, 16, 12, 0);
    const afternoon = new Date(2026, 11, 5, 13, 5); // Sat Dec 5, 13:05

    expect(formatClockDisplay(midnight, '24h')).toEqual({
      hours: '00',
      minutes: '05',
      datePill: 'WED 16',
    });
    expect(formatClockDisplay(midnight, '12h')).toEqual({
      hours: '12',
      minutes: '05',
      datePill: 'WED 16',
    });
    expect(formatClockDisplay(noon, '12h')).toEqual({
      hours: '12',
      minutes: '00',
      datePill: 'WED 16',
    });
    expect(formatClockDisplay(afternoon, '12h')).toEqual({
      hours: '1',
      minutes: '05',
      datePill: 'SAT 5',
    });
  });

  it('bounds Lissajous burn-in drift strictly within ±5px X and ±4px Y across timestamps', () => {
    for (const t of [-1000, 0, 17, 150, 300, 600, 999999]) {
      const { x, y } = computeBurnInOffset(t);
      expect(x).toBeGreaterThanOrEqual(-5);
      expect(x).toBeLessThanOrEqual(5);
      expect(y).toBeGreaterThanOrEqual(-4);
      expect(y).toBeLessThanOrEqual(4);
    }
    expect(computeBurnInOffset(0)).not.toEqual(computeBurnInOffset(180));
  });

  it('computes smooth breathing colon opacity in [0.35, 0.72]', () => {
    for (const t of [0, 0.25, 0.5, 0.75, 1.0]) {
      const op = computeColonOpacity(t);
      expect(op).toBeGreaterThanOrEqual(0.35);
      expect(op).toBeLessThanOrEqual(0.72);
    }
  });
});
