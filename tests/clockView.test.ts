import { describe, it, expect } from 'vitest';
import { sampleMoodPalette } from '../src/audio/mood';
import { ClockView } from '../src/clock/clockView';

describe('ClockView', () => {
  it('renders C2 StandBy Float digits, date pill, burn-in transform, and updates format/brightness', () => {
    const root = document.createElement('div');
    const view = new ClockView(root, '24h', 1);
    const sampleDate = new Date(2026, 11, 16, 18, 35);

    view.update(sampleDate, 120);
    expect(root.querySelector('.clock-hours')?.textContent).toBe('18');
    expect(root.querySelector('.clock-minutes')?.textContent).toBe('35');
    expect(root.querySelector('.clock-date-pill')?.textContent).toBe('WED 16');
    const shell = root.querySelector('.clock-shell') as HTMLElement;
    expect(shell.style.transform).toMatch(/^translate3d\(/);

    view.setFormat('12h');
    view.update(sampleDate, 121);
    expect(root.querySelector('.clock-hours')?.textContent).toBe('6');

    view.setBrightness(0.35);
    expect(parseFloat(shell.style.opacity)).toBeLessThan(0.7);

    const solarClock = sampleMoodPalette(1).clock;
    view.setMoodPalette(solarClock);
    expect(shell.style.getPropertyValue('--clock-hr-1')).toBe(solarClock.hours[0]);
    expect(shell.style.getPropertyValue('--clock-min-1')).toBe(solarClock.minutes[0]);

    view.dispose();
  });
});
