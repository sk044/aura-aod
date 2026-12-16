import type { ClockFormat } from '../state/preferences';

export interface ClockDisplay {
  hours: string;
  minutes: string;
  datePill: string;
}

export interface BurnInOffset {
  x: number;
  y: number;
}

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

export function formatClockDisplay(date: Date, format: ClockFormat): ClockDisplay {
  const rawHour = date.getHours();
  const hours =
    format === '12h'
      ? String(rawHour % 12 === 0 ? 12 : rawHour % 12)
      : String(rawHour).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const datePill = `${DAYS[date.getDay()]} ${date.getDate()}`;
  return { hours, minutes, datePill };
}

export function computeBurnInOffset(elapsedSeconds: number): BurnInOffset {
  const t = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
  // ~10-minute gentle Lissajous drift bounded strictly to ±5px X, ±4px Y
  const x = Math.max(-5, Math.min(5, 5 * Math.sin((2 * Math.PI * t) / 600)));
  const y = Math.max(-4, Math.min(4, 4 * Math.sin((2 * Math.PI * t) / 420 + 0.7)));
  return { x, y };
}

export function computeColonOpacity(elapsedSeconds: number): number {
  const t = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
  return 0.35 + 0.37 * (0.5 + 0.5 * Math.cos(Math.PI * t));
}
