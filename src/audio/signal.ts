export interface AudioMetrics {
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  beatFlux: number;
  isSilent: boolean;
}

export interface SignalConfig {
  sampleRate: number;
  fftSize: number;
}

const DEFAULT_CONFIG: SignalConfig = {
  sampleRate: 48000,
  fftSize: 1024,
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function freqToBin(freqHz: number, sampleRate: number, fftSize: number): number {
  const maxBin = Math.max(0, Math.floor(fftSize / 2) - 1);
  const raw = Math.round((freqHz * fftSize) / sampleRate);
  return Math.min(maxBin, Math.max(0, raw));
}

function averageRange(bins: Uint8Array, startBin: number, endBin: number): number {
  if (bins.length === 0) return 0;
  const start = Math.max(0, Math.min(bins.length - 1, startBin));
  const end = Math.max(start, Math.min(bins.length - 1, endBin));
  let sum = 0;
  const count = end - start + 1;
  for (let i = start; i <= end; i++) {
    sum += bins[i] / 255;
  }
  return sum / count;
}

export class SignalProcessor {
  private readonly sampleRate: number;
  private readonly fftSize: number;

  private floorBass = 0;
  private floorMid = 0;
  private floorTreble = 0;
  private prevRawBass = 0;
  private prevRawMid = 0;
  private prevRawTreble = 0;

  private agcPeak = 0.55;

  private smoothBass = 0;
  private smoothMid = 0;
  private smoothTreble = 0;
  private smoothEnergy = 0;
  private smoothFlux = 0;
  private prevRawEnergy = 0;

  constructor(config?: Partial<SignalConfig>) {
    this.sampleRate = config?.sampleRate ?? DEFAULT_CONFIG.sampleRate;
    this.fftSize = config?.fftSize ?? DEFAULT_CONFIG.fftSize;
  }

  resetNoiseFloor(): void {
    this.floorBass = 0;
    this.floorMid = 0;
    this.floorTreble = 0;
    this.prevRawBass = 0;
    this.prevRawMid = 0;
    this.prevRawTreble = 0;
    this.agcPeak = 0.55;
  }

  reset(): void {
    this.resetNoiseFloor();
    this.smoothBass = 0;
    this.smoothMid = 0;
    this.smoothTreble = 0;
    this.smoothEnergy = 0;
    this.smoothFlux = 0;
    this.prevRawEnergy = 0;
  }

  updateIdle(dtSeconds: number): AudioMetrics {
    const dt = Math.max(0, Math.min(0.5, Number.isFinite(dtSeconds) ? dtSeconds : 0));
    const decay = Math.exp(-dt / 0.30);
    this.smoothBass *= decay;
    this.smoothMid *= decay;
    this.smoothTreble *= decay;
    this.smoothEnergy *= decay;
    this.smoothFlux *= Math.exp(-dt / 0.12);
    this.prevRawEnergy = 0;

    if (this.smoothEnergy < 0.002) {
      this.smoothBass = 0;
      this.smoothMid = 0;
      this.smoothTreble = 0;
      this.smoothEnergy = 0;
      this.smoothFlux = 0;
    }

    return {
      bass: clamp01(this.smoothBass),
      mid: clamp01(this.smoothMid),
      treble: clamp01(this.smoothTreble),
      energy: clamp01(this.smoothEnergy),
      beatFlux: clamp01(this.smoothFlux),
      isSilent: this.smoothEnergy < 0.03,
    };
  }

  update(bins: Uint8Array, dtSeconds: number, sensitivity: number): AudioMetrics {
    const dt = Math.max(0.001, Math.min(0.5, Number.isFinite(dtSeconds) ? dtSeconds : 1 / 60));
    const sens = Math.min(2.5, Math.max(0.3, Number.isFinite(sensitivity) ? sensitivity : 1.0));

    const bBassStart = Math.max(1, freqToBin(20, this.sampleRate, this.fftSize));
    const bBassEnd = Math.max(bBassStart, freqToBin(160, this.sampleRate, this.fftSize));
    const bMidStart = bBassEnd + 1;
    const bMidEnd = Math.max(bMidStart, freqToBin(2000, this.sampleRate, this.fftSize));
    const bTrebStart = bMidEnd + 1;
    const bTrebEnd = Math.max(bTrebStart, freqToBin(12000, this.sampleRate, this.fftSize));

    const rawBass = averageRange(bins, bBassStart, bBassEnd);
    const rawMid = averageRange(bins, bMidStart, bMidEnd);
    const rawTreble = averageRange(bins, bTrebStart, bTrebEnd);

    // Adaptive noise floor: adapts toward steady low-variance ambient hum (even >= 0.165),
    // drops fast when signal falls below floor, and holds steady during dynamic musical transients
    const floorRise = 1 - Math.exp(-dt / 1.4);
    const floorDrop = 1 - Math.exp(-dt / 0.25);

    const updateFloor = (floor: number, raw: number, prevRaw: number): number => {
      if (raw < floor) return floor + (raw - floor) * floorDrop;
      const isSteady = Math.abs(raw - prevRaw) < 0.04;
      const target = Math.min(raw, 0.45);
      if (isSteady && target > floor) {
        return floor + (target - floor) * floorRise;
      }
      return floor;
    };

    this.floorBass = updateFloor(this.floorBass, rawBass, this.prevRawBass);
    this.floorMid = updateFloor(this.floorMid, rawMid, this.prevRawMid);
    this.floorTreble = updateFloor(this.floorTreble, rawTreble, this.prevRawTreble);
    this.prevRawBass = rawBass;
    this.prevRawMid = rawMid;
    this.prevRawTreble = rawTreble;

    const margin = 0.015;
    const cleanBass = Math.max(0, rawBass - this.floorBass - margin);
    const cleanMid = Math.max(0, rawMid - this.floorMid - margin);
    const cleanTreble = Math.max(0, rawTreble - this.floorTreble - margin);

    const instantPeak = Math.max(cleanBass, cleanMid, cleanTreble);
    // Gentle AGC envelope with floor of 0.35 so tiny noise isn't over-amplified
    const agcAttack = 1 - Math.exp(-dt / 0.12);
    const agcRelease = 1 - Math.exp(-dt / 3.0);
    if (instantPeak > this.agcPeak) {
      this.agcPeak += (instantPeak - this.agcPeak) * agcAttack;
    } else {
      const targetPeak = Math.max(0.35, instantPeak);
      this.agcPeak += (targetPeak - this.agcPeak) * agcRelease;
    }
    const normDiv = Math.max(0.35, this.agcPeak);

    const normBass = clamp01((cleanBass / normDiv) * sens);
    const normMid = clamp01((cleanMid / normDiv) * sens);
    const normTreble = clamp01((cleanTreble / normDiv) * sens);
    const rawEnergy = clamp01(normBass * 0.48 + normMid * 0.34 + normTreble * 0.18);

    const onset = clamp01((rawEnergy - this.prevRawEnergy) * 2.2);
    this.prevRawEnergy = rawEnergy;

    // Fast punchy attack, smooth ~1.2s release (tau = 0.30s -> e^(-1.2/0.30) = 0.018)
    const attackAlpha = 1 - Math.exp(-dt / 0.012);
    const releaseDecay = Math.exp(-dt / 0.30);

    const smoothStep = (current: number, target: number): number =>
      target > current
        ? current + (target - current) * attackAlpha
        : target + (current - target) * releaseDecay;

    this.smoothBass = smoothStep(this.smoothBass, normBass);
    this.smoothMid = smoothStep(this.smoothMid, normMid);
    this.smoothTreble = smoothStep(this.smoothTreble, normTreble);
    this.smoothEnergy = smoothStep(this.smoothEnergy, rawEnergy);

    const fluxDecay = Math.exp(-dt / 0.14);
    this.smoothFlux = onset > this.smoothFlux ? onset : this.smoothFlux * fluxDecay;

    return {
      bass: clamp01(this.smoothBass),
      mid: clamp01(this.smoothMid),
      treble: clamp01(this.smoothTreble),
      energy: clamp01(this.smoothEnergy),
      beatFlux: clamp01(this.smoothFlux),
      isSilent: this.smoothEnergy < 0.03,
    };
  }
}
