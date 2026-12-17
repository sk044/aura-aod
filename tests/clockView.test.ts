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

  it('switches cleanly across all 5 clock styles without leaving orphan DOM nodes and animates Swiss Analog hands', () => {
    const root = document.createElement('div');
    const view = new ClockView(root, '24h', 1, 'float');
    const sampleDate = new Date(2026, 11, 17, 9, 41, 15, 0);
    const shell = root.querySelector('.clock-shell') as HTMLElement;

    view.setStyle('ultra-light');
    view.update(sampleDate, 10);
    expect(shell.dataset.style).toBe('ultra-light');
    expect(root.querySelector('.clock-date-pill')?.textContent).toBe('THU • DEC 17');

    view.setStyle('editorial');
    view.update(sampleDate, 11);
    expect(shell.dataset.style).toBe('editorial');
    expect(root.querySelector('.clock-date-pill')?.textContent).toBe('THU 17');

    view.setStyle('swiss-analog');
    view.update(sampleDate, 12);
    expect(shell.dataset.style).toBe('swiss-analog');
    expect(root.querySelector('.analog-dial')).not.toBeNull();
    const secHand = root.querySelector('.analog-hand-second') as SVGElement | null;
    expect(secHand?.getAttribute('transform')).toContain('rotate(90');
    expect(root.querySelector('.analog-date-text')?.textContent).toBe('17');

    view.setStyle('dot-matrix');
    view.update(sampleDate, 13);
    expect(shell.dataset.style).toBe('dot-matrix');
    expect(root.querySelector('.dot-matrix-svg')).not.toBeNull();
    expect(root.querySelector('.analog-dial')).toBeNull();

    // Switching back to float leaves only one clock-shell
    view.setStyle('float');
    view.update(sampleDate, 14);
    expect(root.querySelectorAll('.clock-shell').length).toBe(1);
    expect(root.querySelector('.dot-matrix-svg')).toBeNull();

    view.dispose();
  });

  it('uses symmetric safe-area insets on #clock-root so horizontal camera cutouts never push the clock off-center', async () => {
    const fsMod = (await import('node:' + 'fs')) as {
      readFileSync: (path: string, encoding: string) => string;
    };
    const baseCss = fsMod.readFileSync('src/styles/base.css', 'utf8');
    expect(baseCss).toMatch(/padding-inline:\s*max\(env\(safe-area-inset-left\),\s*env\(safe-area-inset-right\)\)/);
    expect(baseCss).toMatch(/padding-block:\s*max\(env\(safe-area-inset-top\),\s*env\(safe-area-inset-bottom\)\)/);

    const clockCss = fsMod.readFileSync('src/styles/clock.css', 'utf8');
    // Portrait Dot Matrix width must stay <= 62vw so outer LEDs never graze the 0.68 sanctuary ring
    expect(clockCss).toMatch(/clamp\(12\.5rem,\s*60vw,\s*20rem\)/);
  });
});
