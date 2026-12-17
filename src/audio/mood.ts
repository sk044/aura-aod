import type { MoodMode } from '../state/preferences';
import type { AudioMetrics } from './signal';

export type RgbTuple = [number, number, number];

export interface MoodClockColors {
  hours: [string, string, string];
  minutes: [string, string, string];
}

export interface ResolvedMood {
  position: number;
  shaderStops: [RgbTuple, RgbTuple, RgbTuple, RgbTuple];
  clock: MoodClockColors;
}

interface PaletteDef {
  shader: [RgbTuple, RgbTuple, RgbTuple, RgbTuple];
  clockHours: [RgbTuple, RgbTuple, RgbTuple];
  clockMinutes: [RgbTuple, RgbTuple, RgbTuple];
}

function hex(h: string): RgbTuple {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function toCssRgb(c: RgbTuple): string {
  const r = Math.round(Math.min(1, Math.max(0, c[0])) * 255);
  const g = Math.round(Math.min(1, Math.max(0, c[1])) * 255);
  const b = Math.round(Math.min(1, Math.max(0, c[2])) * 255);
  return `rgb(${r}, ${g}, ${b})`;
}

function mixRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

const PALETTES: readonly PaletteDef[] = [
  // 0: Cyber Gemini (default & calm idle home)
  {
    shader: [hex('#18c6e8'), hex('#2a8aff'), hex('#8a4cf5'), hex('#c648c4')],
    clockHours: [hex('#e0f4ff'), hex('#7dd3fc'), hex('#60a5fa')],
    clockMinutes: [hex('#f3e8ff'), hex('#c084fc'), hex('#e879f9')],
  },
  // 1: Solar Ember (warm bass/acoustic/sunset energy)
  {
    shader: [hex('#fbbf24'), hex('#fb7185'), hex('#f43f5e'), hex('#d946ef')],
    clockHours: [hex('#fff7ed'), hex('#fdba74'), hex('#fb923c')],
    clockMinutes: [hex('#fdf2f8'), hex('#f472b6'), hex('#e879f9')],
  },
  // 2: Aurora Mint (emerald/teal atmospheric synth glow)
  {
    shader: [hex('#10b981'), hex('#14b8a6'), hex('#38bdf8'), hex('#6366f1')],
    clockHours: [hex('#ecfdf5'), hex('#6ee7b7'), hex('#34d399')],
    clockMinutes: [hex('#e0f2fe'), hex('#7dd3fc'), hex('#818cf8')],
  },
  // 3: Electric Ultraviolet (high-energy pink/violet/ice)
  {
    shader: [hex('#ec4899'), hex('#8b5cf6'), hex('#3b82f6'), hex('#22d3ee')],
    clockHours: [hex('#fdf2f8'), hex('#f9a8d4'), hex('#f472b6')],
    clockMinutes: [hex('#ecfeff'), hex('#67e8f9'), hex('#818cf8')],
  },
];

const PALETTE_COUNT = PALETTES.length;

function wrapPosition(pos: number): number {
  if (!Number.isFinite(pos)) return 0;
  const m = ((pos % PALETTE_COUNT) + PALETTE_COUNT) % PALETTE_COUNT;
  return m >= PALETTE_COUNT ? 0 : m;
}

function shortestSignedDelta(from: number, to: number): number {
  let d = wrapPosition(to) - wrapPosition(from);
  if (d > PALETTE_COUNT * 0.5) d -= PALETTE_COUNT;
  if (d < -PALETTE_COUNT * 0.5) d += PALETTE_COUNT;
  return d;
}

export function sampleMoodPalette(position: number): ResolvedMood {
  const p = wrapPosition(position);
  const idx0 = Math.floor(p) % PALETTE_COUNT;
  const idx1 = (idx0 + 1) % PALETTE_COUNT;
  const frac = p - Math.floor(p);
  const smooth = frac * frac * (3 - 2 * frac);

  const a = PALETTES[idx0];
  const b = PALETTES[idx1];

  const shaderStops: [RgbTuple, RgbTuple, RgbTuple, RgbTuple] = [
    mixRgb(a.shader[0], b.shader[0], smooth),
    mixRgb(a.shader[1], b.shader[1], smooth),
    mixRgb(a.shader[2], b.shader[2], smooth),
    mixRgb(a.shader[3], b.shader[3], smooth),
  ];

  const clock: MoodClockColors = {
    hours: [
      toCssRgb(mixRgb(a.clockHours[0], b.clockHours[0], smooth)),
      toCssRgb(mixRgb(a.clockHours[1], b.clockHours[1], smooth)),
      toCssRgb(mixRgb(a.clockHours[2], b.clockHours[2], smooth)),
    ],
    minutes: [
      toCssRgb(mixRgb(a.clockMinutes[0], b.clockMinutes[0], smooth)),
      toCssRgb(mixRgb(a.clockMinutes[1], b.clockMinutes[1], smooth)),
      toCssRgb(mixRgb(a.clockMinutes[2], b.clockMinutes[2], smooth)),
    ],
  };

  return { position: p, shaderStops, clock };
}

const FIXED_TARGETS: Record<Exclude<MoodMode, 'auto'>, number> = {
  cyber: 0,
  solar: 1,
  aurora: 2,
  ultraviolet: 3,
};

export class MoodEngine {
  private mode: MoodMode;
  private position = 0;
  private lastBeatCount = 0;

  constructor(initialMode: MoodMode = 'auto') {
    this.mode = initialMode;
    if (initialMode !== 'auto') {
      this.position = FIXED_TARGETS[initialMode];
    }
  }

  setMode(mode: MoodMode): void {
    this.mode = mode;
  }

  update(
    metrics: Pick<AudioMetrics, 'energy' | 'beatPulse' | 'beatCount' | 'spectralCentroid' | 'isSilent'>,
    dtSeconds: number,
  ): ResolvedMood {
    const dt = Math.max(0, Math.min(0.5, Number.isFinite(dtSeconds) ? dtSeconds : 0));

    if (this.mode !== 'auto') {
      const target = FIXED_TARGETS[this.mode];
      const delta = shortestSignedDelta(this.position, target);
      this.position = wrapPosition(this.position + delta * (1 - Math.exp(-dt / 0.45)));
      this.lastBeatCount = metrics.beatCount;
      return sampleMoodPalette(this.position);
    }

    if (metrics.isSilent) {
      const delta = shortestSignedDelta(this.position, 0);
      this.position = wrapPosition(this.position + delta * (1 - Math.exp(-dt / 3.5)));
      this.lastBeatCount = metrics.beatCount;
      return sampleMoodPalette(this.position);
    }

    // Active song evolution: gentle continuous drift + spectral warmth/brightness pull + beat drop nudges
    const driftSpeed = 0.045 + metrics.energy * 0.065;
    let nextPos = this.position + driftSpeed * dt;

    // Pull subtly toward warm Solar (1) on deep bass tracks, Aurora/UV (2-3) on bright tracks
    const centroidTarget =
      metrics.spectralCentroid < 0.34
        ? 1.0
        : metrics.spectralCentroid < 0.62
          ? 2.0
          : 3.0;
    const pull = shortestSignedDelta(nextPos, centroidTarget);
    nextPos += pull * (1 - Math.exp(-dt / 12.0)) * metrics.energy;

    if (metrics.beatCount > this.lastBeatCount && metrics.energy > 0.45) {
      nextPos += 0.065 * metrics.beatPulse;
    }
    this.lastBeatCount = metrics.beatCount;

    this.position = wrapPosition(nextPos);
    return sampleMoodPalette(this.position);
  }
}
