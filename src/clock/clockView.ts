import type { MoodClockColors } from '../audio/mood';
import type { BrightnessLevel, ClockFormat, ClockStyle } from '../state/preferences';
import {
  computeAnalogAngles,
  computeBurnInOffset,
  computeColonOpacity,
  formatClockDisplay,
  formatLongDate,
} from './clockMath';
import { renderDotMatrixSvg } from './dotMatrix';

function mapClockOpacity(brightness: BrightnessLevel): number {
  if (brightness === 1) return 1.0;
  if (brightness === 0.65) return 0.78;
  return 0.54;
}

function buildAnalogDialMarkup(): string {
  let ticks = '';
  for (let i = 0; i < 60; i++) {
    const angle = i * 6;
    if (i === 0) {
      // Double 12-o'clock marker (iconic Swiss minimalist dial)
      ticks += `<line x1="117" y1="16" x2="117" y2="32" stroke="rgba(255,255,255,0.92)" stroke-width="2.2" stroke-linecap="round"/>`;
      ticks += `<line x1="123" y1="16" x2="123" y2="32" stroke="rgba(255,255,255,0.92)" stroke-width="2.2" stroke-linecap="round"/>`;
    } else if (i % 5 === 0) {
      const len = i % 15 === 0 ? 15 : 12;
      ticks += `<line x1="120" y1="16" x2="120" y2="${16 + len}" stroke="rgba(255,255,255,0.88)" stroke-width="2.2" stroke-linecap="round" transform="rotate(${angle} 120 120)"/>`;
    } else {
      ticks += `<line x1="120" y1="18" x2="120" y2="23" stroke="rgba(255,255,255,0.34)" stroke-width="1.15" stroke-linecap="round" transform="rotate(${angle} 120 120)"/>`;
    }
  }

  return `<svg class="analog-dial" viewBox="0 0 240 240" role="img" aria-label="Analog clock">
    <defs>
      <linearGradient id="analog-hr-grad" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" style="stop-color: var(--clock-hr-1, #e0f4ff)"/>
        <stop offset="100%" style="stop-color: var(--clock-hr-2, #7dd3fc)"/>
      </linearGradient>
      <linearGradient id="analog-min-grad" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" style="stop-color: var(--clock-min-1, #f3e8ff)"/>
        <stop offset="100%" style="stop-color: var(--clock-min-2, #c084fc)"/>
      </linearGradient>
    </defs>
    <circle cx="120" cy="120" r="114" fill="rgba(0,0,0,0.58)" stroke="rgba(255,255,255,0.12)" stroke-width="1.2"/>
    <g class="analog-ticks">${ticks}</g>
    <g class="analog-date-box">
      <rect x="160" y="110" width="24" height="20" rx="4" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
      <text class="analog-date-text" x="172" y="124" text-anchor="middle" fill="rgba(255,255,255,0.9)" font-size="11" font-weight="600" font-family="system-ui, -apple-system, sans-serif">17</text>
    </g>
    <g class="analog-hand-hour" transform="rotate(0 120 120)">
      <line x1="120" y1="126" x2="120" y2="66" stroke="url(#analog-hr-grad)" stroke-width="5.6" stroke-linecap="round"/>
    </g>
    <g class="analog-hand-minute" transform="rotate(0 120 120)">
      <line x1="120" y1="128" x2="120" y2="38" stroke="url(#analog-min-grad)" stroke-width="4.0" stroke-linecap="round"/>
    </g>
    <g class="analog-hand-second" transform="rotate(0 120 120)">
      <line x1="120" y1="142" x2="120" y2="28" stroke="#fb7185" stroke-width="1.6" stroke-linecap="round"/>
    </g>
    <circle cx="120" cy="120" r="4.5" fill="#f8fafc"/>
    <circle cx="120" cy="120" r="2.0" fill="#fb7185"/>
  </svg>`;
}

export class ClockView {
  private readonly container: HTMLElement;
  private readonly shell: HTMLDivElement;

  // Digital face elements (shared by float, ultra-light, editorial)
  private hoursEl: HTMLSpanElement | null = null;
  private colonEl: HTMLSpanElement | null = null;
  private minutesEl: HTMLSpanElement | null = null;
  private datePillEl: HTMLDivElement | null = null;

  // Swiss Analog elements
  private analogHourHand: SVGGElement | null = null;
  private analogMinuteHand: SVGGElement | null = null;
  private analogSecondHand: SVGGElement | null = null;
  private analogDateText: SVGTextElement | null = null;

  // Dot Matrix elements
  private dotMatrixWrap: HTMLDivElement | null = null;
  private dotMatrixColon: SVGGElement | null = null;

  private format: ClockFormat;
  private style: ClockStyle;
  private lastHours = '';
  private lastMinutes = '';
  private lastDateText = '';
  private lastMoodKey = '';
  private lastDate = new Date();
  private lastElapsed = 0;

  constructor(
    container: HTMLElement,
    initialFormat: ClockFormat,
    initialBrightness: BrightnessLevel,
    initialStyle: ClockStyle = 'float',
  ) {
    this.container = container;
    this.format = initialFormat;
    this.style = initialStyle;

    this.shell = document.createElement('div');
    this.shell.className = 'clock-shell';
    this.container.appendChild(this.shell);

    this.mountStyle(initialStyle);
    this.setBrightness(initialBrightness);
    this.update(new Date(), 0);
  }

  private mountStyle(style: ClockStyle): void {
    this.style = style;
    this.shell.dataset.style = style;
    this.shell.innerHTML = '';

    this.hoursEl = null;
    this.colonEl = null;
    this.minutesEl = null;
    this.datePillEl = null;
    this.analogHourHand = null;
    this.analogMinuteHand = null;
    this.analogSecondHand = null;
    this.analogDateText = null;
    this.dotMatrixWrap = null;
    this.dotMatrixColon = null;

    // Force fresh repaint of time/date strings for the newly mounted DOM
    this.lastHours = '';
    this.lastMinutes = '';
    this.lastDateText = '';

    if (style === 'swiss-analog') {
      this.shell.innerHTML = buildAnalogDialMarkup();
      this.analogHourHand = this.shell.querySelector('.analog-hand-hour');
      this.analogMinuteHand = this.shell.querySelector('.analog-hand-minute');
      this.analogSecondHand = this.shell.querySelector('.analog-hand-second');
      this.analogDateText = this.shell.querySelector('.analog-date-text');
      return;
    }

    if (style === 'dot-matrix') {
      const wrap = document.createElement('div');
      wrap.className = 'dot-matrix-wrap';
      this.shell.appendChild(wrap);
      this.dotMatrixWrap = wrap;
      return;
    }

    // Digital typographic styles: float, ultra-light, editorial
    const timeRow = document.createElement('div');
    timeRow.className = 'clock-time';

    this.hoursEl = document.createElement('span');
    this.hoursEl.className = 'clock-hours';

    this.colonEl = document.createElement('span');
    this.colonEl.className = 'clock-colon';
    this.colonEl.textContent = ':';

    this.minutesEl = document.createElement('span');
    this.minutesEl.className = 'clock-minutes';

    this.datePillEl = document.createElement('div');
    this.datePillEl.className = 'clock-date-pill';

    timeRow.append(this.hoursEl, this.colonEl, this.minutesEl);
    this.shell.append(timeRow, this.datePillEl);
  }

  setStyle(style: ClockStyle): void {
    if (style === this.style) return;
    this.mountStyle(style);
    this.update(this.lastDate, this.lastElapsed);
  }

  setFormat(format: ClockFormat): void {
    this.format = format;
  }

  setBrightness(brightness: BrightnessLevel): void {
    this.shell.style.opacity = String(mapClockOpacity(brightness));
  }

  setMoodPalette(colors: MoodClockColors): void {
    const key = `${colors.hours.join('|')}#${colors.minutes.join('|')}`;
    if (key === this.lastMoodKey) return;
    this.lastMoodKey = key;
    this.shell.style.setProperty('--clock-hr-1', colors.hours[0]);
    this.shell.style.setProperty('--clock-hr-2', colors.hours[1]);
    this.shell.style.setProperty('--clock-hr-3', colors.hours[2]);
    this.shell.style.setProperty('--clock-min-1', colors.minutes[0]);
    this.shell.style.setProperty('--clock-min-2', colors.minutes[1]);
    this.shell.style.setProperty('--clock-min-3', colors.minutes[2]);
  }

  update(now: Date, elapsedSeconds: number): void {
    this.lastDate = now;
    this.lastElapsed = elapsedSeconds;

    const { x, y } = computeBurnInOffset(elapsedSeconds);
    this.shell.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;

    if (this.style === 'swiss-analog') {
      const { hourDeg, minuteDeg, secondDeg, dayOfMonth } = computeAnalogAngles(now);
      this.analogHourHand?.setAttribute('transform', `rotate(${hourDeg.toFixed(2)} 120 120)`);
      this.analogMinuteHand?.setAttribute('transform', `rotate(${minuteDeg.toFixed(2)} 120 120)`);
      this.analogSecondHand?.setAttribute('transform', `rotate(${secondDeg.toFixed(2)} 120 120)`);
      if (this.analogDateText && dayOfMonth !== this.lastDateText) {
        this.analogDateText.textContent = dayOfMonth;
        this.lastDateText = dayOfMonth;
      }
      return;
    }

    const { hours, minutes, datePill } = formatClockDisplay(now, this.format);
    const colonOpacity = computeColonOpacity(elapsedSeconds).toFixed(3);

    if (this.style === 'dot-matrix') {
      if (
        this.dotMatrixWrap &&
        (hours !== this.lastHours || minutes !== this.lastMinutes || datePill !== this.lastDateText)
      ) {
        this.dotMatrixWrap.innerHTML = renderDotMatrixSvg(hours, minutes, datePill);
        this.dotMatrixColon = this.dotMatrixWrap.querySelector('.dot-matrix-colon');
        this.lastHours = hours;
        this.lastMinutes = minutes;
        this.lastDateText = datePill;
      }
      if (this.dotMatrixColon) {
        this.dotMatrixColon.style.opacity = colonOpacity;
      }
      return;
    }

    const dateText = this.style === 'ultra-light' ? formatLongDate(now) : datePill;
    if (this.hoursEl && hours !== this.lastHours) {
      this.hoursEl.textContent = hours;
      this.lastHours = hours;
    }
    if (this.minutesEl && minutes !== this.lastMinutes) {
      this.minutesEl.textContent = minutes;
      this.lastMinutes = minutes;
    }
    if (this.datePillEl && dateText !== this.lastDateText) {
      this.datePillEl.textContent = dateText;
      this.lastDateText = dateText;
    }
    if (this.colonEl) {
      this.colonEl.style.opacity = colonOpacity;
    }
  }

  dispose(): void {
    this.shell.remove();
  }
}
