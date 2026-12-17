import { describe, it, expect } from 'vitest';
import {
  formatClockDisplay,
  formatLongDate,
  computeAnalogAngles,
  computeBurnInOffset,
  computeColonOpacity,
} from '../src/clock/clockMath';
import { renderDotMatrixSvg } from '../src/clock/dotMatrix';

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

  it('computes continuous Swiss Analog hand angles and long date strings', () => {
    const sample = new Date(2026, 11, 17, 3, 15, 30, 500); // Thu Dec 17, 03:15:30.500
    const angles = computeAnalogAngles(sample);
    expect(angles.secondDeg).toBeCloseTo(183, 1);
    expect(angles.minuteDeg).toBeCloseTo(93.05, 1);
    expect(angles.hourDeg).toBeCloseTo(97.75, 1);
    expect(angles.dayOfMonth).toBe('17');
    expect(formatLongDate(sample)).toBe('THU • DEC 17');
  });

  it('renders crisp 5x7 dot-matrix SVG with illuminated circular LEDs and constant viewBox width across 1-digit and 2-digit hours', () => {
    const svgTwo = renderDotMatrixSvg('09', '41', 'THU 17');
    const svgOne = renderDotMatrixSvg('9', '41', 'THU 17');
    expect(svgTwo).toContain('<svg');
    expect(svgTwo).toContain('<circle');
    expect(svgTwo).toContain('data-group="hours"');
    expect(svgTwo).toContain('data-group="minutes"');
    expect(svgTwo).toContain('data-group="colon"');
    expect(svgTwo).toContain('data-group="date"');

    // 1-digit 12h hours ("9:41") must share the exact same viewBox width as 2-digit hours ("09:41") so LEDs never balloon 1.27x
    const vbTwo = svgTwo.match(/viewBox="([^"]+)"/)?.[1];
    const vbOne = svgOne.match(/viewBox="([^"]+)"/)?.[1];
    expect(vbTwo).toBeDefined();
    expect(vbOne).toBe(vbTwo);
  });
});
