import type { MoodClockColors } from '../audio/mood';
import type { BrightnessLevel, ClockFormat } from '../state/preferences';
import {
  computeBurnInOffset,
  computeColonOpacity,
  formatClockDisplay,
} from './clockMath';

function mapClockOpacity(brightness: BrightnessLevel): number {
  if (brightness === 1) return 1.0;
  if (brightness === 0.65) return 0.78;
  return 0.54;
}

export class ClockView {
  private readonly container: HTMLElement;
  private readonly shell: HTMLDivElement;
  private readonly hoursEl: HTMLSpanElement;
  private readonly colonEl: HTMLSpanElement;
  private readonly minutesEl: HTMLSpanElement;
  private readonly datePillEl: HTMLDivElement;

  private format: ClockFormat;
  private lastHours = '';
  private lastMinutes = '';
  private lastDatePill = '';
  private lastMoodKey = '';

  constructor(
    container: HTMLElement,
    initialFormat: ClockFormat,
    initialBrightness: BrightnessLevel,
  ) {
    this.container = container;
    this.format = initialFormat;

    this.shell = document.createElement('div');
    this.shell.className = 'clock-shell';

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
    this.container.appendChild(this.shell);

    this.setBrightness(initialBrightness);
    this.update(new Date(), 0);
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
    const { hours, minutes, datePill } = formatClockDisplay(now, this.format);
    if (hours !== this.lastHours) {
      this.hoursEl.textContent = hours;
      this.lastHours = hours;
    }
    if (minutes !== this.lastMinutes) {
      this.minutesEl.textContent = minutes;
      this.lastMinutes = minutes;
    }
    if (datePill !== this.lastDatePill) {
      this.datePillEl.textContent = datePill;
      this.lastDatePill = datePill;
    }

    const { x, y } = computeBurnInOffset(elapsedSeconds);
    this.shell.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    this.colonEl.style.opacity = computeColonOpacity(elapsedSeconds).toFixed(3);
  }

  dispose(): void {
    this.shell.remove();
  }
}
