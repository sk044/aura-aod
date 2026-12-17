export const AUDIO_TEXTURE_WIDTH = 128;

export interface AudioMetrics {
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  beatFlux: number;
  beatPulse: number;
  beatCount: number;
  spectralCentroid: number;
  isSilent: boolean;
  spectrum128: Uint8Array;
  waveform128: Uint8Array;
}

export interface SignalConfig {
  sampleRate: number;
  fftSize: number;
}

const DEFAULT_CONFIG: SignalConfig = {
  sampleRate: 48000,
  fftSize: 2048,
};

const LOG_MIN_HZ = 45;
const LOG_MAX_HZ = 14000;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function freqToBin(freqHz: number, sampleRate: number, fftSize: number): number {
  const maxBin = Math.max(0, Math.floor(fftSize / 2) - 1);
  const raw = Math.round((freqHz * fftSize) / sampleRate);
  return Math.min(maxBin, Math.max(0, raw));
}

export function logBinToFreq(
  index: number,
  count = AUDIO_TEXTURE_WIDTH,
  minHz = LOG_MIN_HZ,
  maxHz = LOG_MAX_HZ,
): number {
  if (count <= 1) return minHz;
  const u = Math.min(1, Math.max(0, index / (count - 1)));
  return minHz * Math.pow(maxHz / minHz, u);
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
  private readonly logStartBins: Int32Array;
  private readonly logEndBins: Int32Array;

  private readonly binFloors = new Float32Array(AUDIO_TEXTURE_WIDTH);
  private readonly binPrevRaw = new Float32Array(AUDIO_TEXTURE_WIDTH);
  private readonly binSmooth = new Float32Array(AUDIO_TEXTURE_WIDTH);
  private readonly waveSmooth = new Float32Array(AUDIO_TEXTURE_WIDTH);
  private readonly spectrumOut = new Uint8Array(AUDIO_TEXTURE_WIDTH);
  private readonly waveformOut = new Uint8Array(AUDIO_TEXTURE_WIDTH);

  private floorBass = 0;
  private floorMid = 0;
  private floorTreble = 0;
  private prevRawBass = 0;
  private prevRawMid = 0;
  private prevRawTreble = 0;

  private agcPeak = 0.50;

  private smoothBass = 0;
  private smoothMid = 0;
  private smoothTreble = 0;
  private smoothEnergy = 0;
  private smoothFlux = 0;
  private prevRawEnergy = 0;

  private rollingLowAvg = 0;
  private onsetBaseline = 0;
  private beatPulse = 0;
  private beatCount = 0;
  private beatCooldown = 0;
  private smoothCentroid = 0.5;
  private hasCentroid = false;

  constructor(config?: Partial<SignalConfig>) {
    this.sampleRate = config?.sampleRate ?? DEFAULT_CONFIG.sampleRate;
    this.fftSize = config?.fftSize ?? DEFAULT_CONFIG.fftSize;
    this.logStartBins = new Int32Array(AUDIO_TEXTURE_WIDTH);
    this.logEndBins = new Int32Array(AUDIO_TEXTURE_WIDTH);

    for (let i = 0; i < AUDIO_TEXTURE_WIDTH; i++) {
      const f0 = logBinToFreq(Math.max(0, i - 0.5), AUDIO_TEXTURE_WIDTH);
      const f1 = logBinToFreq(Math.min(AUDIO_TEXTURE_WIDTH - 1, i + 0.5), AUDIO_TEXTURE_WIDTH);
      const b0 = freqToBin(f0, this.sampleRate, this.fftSize);
      const b1 = Math.max(b0, freqToBin(f1, this.sampleRate, this.fftSize));
      this.logStartBins[i] = b0;
      this.logEndBins[i] = b1;
    }

    this.waveformOut.fill(128);
  }

  resetNoiseFloor(): void {
    this.floorBass = 0;
    this.floorMid = 0;
    this.floorTreble = 0;
    this.prevRawBass = 0;
    this.prevRawMid = 0;
    this.prevRawTreble = 0;
    this.binFloors.fill(0);
    this.binPrevRaw.fill(0);
    this.agcPeak = 0.50;
    this.rollingLowAvg = 0;
    this.onsetBaseline = 0;
  }

  reset(): void {
    this.resetNoiseFloor();
    this.smoothBass = 0;
    this.smoothMid = 0;
    this.smoothTreble = 0;
    this.smoothEnergy = 0;
    this.smoothFlux = 0;
    this.prevRawEnergy = 0;
    this.beatPulse = 0;
    this.beatCount = 0;
    this.beatCooldown = 0;
    this.smoothCentroid = 0.5;
    this.hasCentroid = false;
    this.binSmooth.fill(0);
    this.waveSmooth.fill(0);
    this.spectrumOut.fill(0);
    this.waveformOut.fill(128);
  }

  updateIdle(dtSeconds: number): AudioMetrics {
    const dt = Math.max(0, Math.min(0.5, Number.isFinite(dtSeconds) ? dtSeconds : 0));
    const decay = Math.exp(-dt / 0.28);
    const binDecay = Math.exp(-dt / 0.16);
    this.smoothBass *= decay;
    this.smoothMid *= decay;
    this.smoothTreble *= decay;
    this.smoothEnergy *= decay;
    this.smoothFlux *= Math.exp(-dt / 0.12);
    this.beatPulse *= Math.exp(-dt / 0.13);
    this.onsetBaseline *= Math.exp(-dt / 0.10);
    this.beatCooldown = Math.max(0, this.beatCooldown - dt);
    this.prevRawEnergy = 0;

    for (let i = 0; i < AUDIO_TEXTURE_WIDTH; i++) {
      this.binSmooth[i] *= binDecay;
      this.spectrumOut[i] = Math.round(clamp01(this.binSmooth[i]) * 255);
      // Ease waveform smoothly back to flat center (128) in float space to avoid Uint8 quantization lock
      const nextWave = this.waveSmooth[i] * binDecay;
      this.waveSmooth[i] = Math.abs(nextWave) < 0.25 ? 0 : nextWave;
      this.waveformOut[i] = Math.max(0, Math.min(255, Math.round(128 + this.waveSmooth[i])));
    }

    if (this.smoothEnergy < 0.002) {
      this.smoothBass = 0;
      this.smoothMid = 0;
      this.smoothTreble = 0;
      this.smoothEnergy = 0;
      this.smoothFlux = 0;
      this.beatPulse = 0;
      this.onsetBaseline = 0;
      this.hasCentroid = false;
      this.binSmooth.fill(0);
      this.waveSmooth.fill(0);
      this.spectrumOut.fill(0);
      this.waveformOut.fill(128);
    }

    return {
      bass: clamp01(this.smoothBass),
      mid: clamp01(this.smoothMid),
      treble: clamp01(this.smoothTreble),
      energy: clamp01(this.smoothEnergy),
      beatFlux: clamp01(this.smoothFlux),
      beatPulse: clamp01(this.beatPulse),
      beatCount: this.beatCount,
      spectralCentroid: clamp01(this.smoothCentroid),
      isSilent: this.smoothEnergy < 0.03,
      spectrum128: this.spectrumOut,
      waveform128: this.waveformOut,
    };
  }

  update(
    freqBins: Uint8Array,
    dtSeconds: number,
    sensitivity: number,
    timeBins?: Uint8Array,
  ): AudioMetrics {
    const dt = Math.max(0.001, Math.min(0.5, Number.isFinite(dtSeconds) ? dtSeconds : 1 / 60));
    const sens = Math.min(2.5, Math.max(0.3, Number.isFinite(sensitivity) ? sensitivity : 1.0));

    // Laptop-speaker-tuned bands: bass 60-280 Hz, mid 280-2500 Hz, treble 2500-14000 Hz
    const bBassStart = Math.max(1, freqToBin(60, this.sampleRate, this.fftSize));
    const bBassEnd = Math.max(bBassStart, freqToBin(280, this.sampleRate, this.fftSize));
    const bMidStart = bBassEnd + 1;
    const bMidEnd = Math.max(bMidStart, freqToBin(2500, this.sampleRate, this.fftSize));
    const bTrebStart = bMidEnd + 1;
    const bTrebEnd = Math.max(bTrebStart, freqToBin(14000, this.sampleRate, this.fftSize));

    const rawBass = averageRange(freqBins, bBassStart, bBassEnd);
    const rawMid = averageRange(freqBins, bMidStart, bMidEnd);
    const rawTreble = averageRange(freqBins, bTrebStart, bTrebEnd);

    const floorRise = 1 - Math.exp(-dt / 1.4);
    const floorDrop = 1 - Math.exp(-dt / 0.25);
    // Refresh-rate-invariant 80ms short-window steadiness reference (immune to 120 Hz Uint8 step aliasing)
    const refAlpha = 1 - Math.exp(-dt / 0.08);

    const updateFloor = (floor: number, raw: number, shortRef: number): number => {
      if (raw < floor) return floor + (raw - floor) * floorDrop;
      const isSteady = Math.abs(raw - shortRef) < 0.015;
      const target = Math.min(raw, 0.45);
      if (isSteady && target > floor) {
        return floor + (target - floor) * floorRise;
      }
      return floor;
    };

    this.floorBass = updateFloor(this.floorBass, rawBass, this.prevRawBass);
    this.floorMid = updateFloor(this.floorMid, rawMid, this.prevRawMid);
    this.floorTreble = updateFloor(this.floorTreble, rawTreble, this.prevRawTreble);
    this.prevRawBass += (rawBass - this.prevRawBass) * refAlpha;
    this.prevRawMid += (rawMid - this.prevRawMid) * refAlpha;
    this.prevRawTreble += (rawTreble - this.prevRawTreble) * refAlpha;

    const margin = 0.015;
    const cleanBass = Math.max(0, rawBass - this.floorBass - margin);
    const cleanMid = Math.max(0, rawMid - this.floorMid - margin);
    const cleanTreble = Math.max(0, rawTreble - this.floorTreble - margin);

    const instantPeak = Math.max(cleanBass, cleanMid, cleanTreble);
    const agcAttack = 1 - Math.exp(-dt / 0.10);
    const agcRelease = 1 - Math.exp(-dt / 2.6);
    if (instantPeak > this.agcPeak) {
      this.agcPeak += (instantPeak - this.agcPeak) * agcAttack;
    } else {
      const targetPeak = Math.max(0.32, instantPeak);
      this.agcPeak += (targetPeak - this.agcPeak) * agcRelease;
    }
    const normDiv = Math.max(0.32, this.agcPeak);

    const normBass = clamp01((cleanBass / normDiv) * sens);
    const normMid = clamp01((cleanMid / normDiv) * sens);
    const normTreble = clamp01((cleanTreble / normDiv) * sens);
    const rawEnergy = clamp01(normBass * 0.48 + normMid * 0.34 + normTreble * 0.18);

    // Snappy onset beat detection with 180ms refractory cooldown + fast onset baseline (prevents held-bass re-triggers)
    this.beatCooldown = Math.max(0, this.beatCooldown - dt);
    const lowPunch = clamp01(normBass * 0.78 + normMid * 0.22);
    const beatThreshold = Math.max(0.12, this.rollingLowAvg * 1.32);
    const risingOnset = lowPunch > Math.max(0.12, this.onsetBaseline * 1.12);
    if (lowPunch > beatThreshold && risingOnset && this.beatCooldown <= 0) {
      this.beatPulse = 1.0;
      this.beatCount += 1;
      this.beatCooldown = 0.18;
    } else {
      this.beatPulse *= Math.exp(-dt / 0.13);
    }
    const onsetAlpha =
      lowPunch > this.onsetBaseline ? 1 - Math.exp(-dt / 0.05) : 1 - Math.exp(-dt / 0.10);
    this.onsetBaseline += (lowPunch - this.onsetBaseline) * onsetAlpha;
    const lowAvgAlpha = 1 - Math.exp(-dt / 0.38);
    this.rollingLowAvg += (lowPunch - this.rollingLowAvg) * lowAvgAlpha;

    const onset = clamp01((rawEnergy - this.prevRawEnergy) * 2.2);
    this.prevRawEnergy = rawEnergy;

    // Punchy band attack (~6ms) + responsive release (~0.24s -> ~0.95s full silence return)
    const attackAlpha = 1 - Math.exp(-dt / 0.008);
    const releaseDecay = Math.exp(-dt / 0.24);
    const smoothStep = (current: number, target: number): number =>
      target > current
        ? current + (target - current) * attackAlpha
        : target + (current - target) * releaseDecay;

    this.smoothBass = smoothStep(this.smoothBass, normBass);
    this.smoothMid = smoothStep(this.smoothMid, normMid);
    this.smoothTreble = smoothStep(this.smoothTreble, normTreble);
    this.smoothEnergy = smoothStep(this.smoothEnergy, rawEnergy);

    const fluxDecay = Math.exp(-dt / 0.12);
    this.smoothFlux = onset > this.smoothFlux ? onset : this.smoothFlux * fluxDecay;

    // Populate 128 exponential log-FFT bins + compute spectral centroid
    const binAttack = 1 - Math.exp(-dt / 0.008);
    const binRelease = Math.exp(-dt / 0.16);
    let centroidNum = 0;
    let centroidDen = 0;

    for (let i = 0; i < AUDIO_TEXTURE_WIDTH; i++) {
      const rawBin = averageRange(freqBins, this.logStartBins[i], this.logEndBins[i]);
      const nextFloor = updateFloor(this.binFloors[i], rawBin, this.binPrevRaw[i]);
      this.binFloors[i] = nextFloor;
      this.binPrevRaw[i] += (rawBin - this.binPrevRaw[i]) * refAlpha;

      const clean = Math.max(0, rawBin - nextFloor - margin);
      const norm = clamp01((clean / normDiv) * sens);
      const cur = this.binSmooth[i];
      const next = norm > cur ? cur + (norm - cur) * binAttack : norm + (cur - norm) * binRelease;
      this.binSmooth[i] = next;
      this.spectrumOut[i] = Math.round(clamp01(next) * 255);

      centroidNum += next * (i / (AUDIO_TEXTURE_WIDTH - 1));
      centroidDen += next;
    }

    if (centroidDen > 0.2) {
      const targetCentroid = centroidNum / centroidDen;
      if (!this.hasCentroid) {
        this.smoothCentroid = targetCentroid;
        this.hasCentroid = true;
      } else {
        this.smoothCentroid += (targetCentroid - this.smoothCentroid) * (1 - Math.exp(-dt / 0.45));
      }
    }

    // Populate 128 energy-gated centered PCM waveform samples using peak-excursion downsampling (prevents aliasing)
    const waveGate = clamp01((this.smoothEnergy - 0.02) / 0.10);
    if (timeBins && timeBins.length > 0 && waveGate > 0.001) {
      const step = timeBins.length / AUDIO_TEXTURE_WIDTH;
      const gain = Math.min(1.8, sens * 1.15) * waveGate;
      for (let i = 0; i < AUDIO_TEXTURE_WIDTH; i++) {
        const s0 = Math.min(timeBins.length - 1, Math.floor(i * step));
        const s1 = Math.min(timeBins.length, Math.max(s0 + 1, Math.floor((i + 1) * step)));
        let maxPos = 0;
        let maxNeg = 0;
        for (let k = s0; k < s1; k++) {
          const d = timeBins[k] - 128;
          if (d > maxPos) maxPos = d;
          if (d < maxNeg) maxNeg = d;
        }
        const chosen =
          Math.abs(maxPos) > Math.abs(maxNeg)
            ? maxPos
            : Math.abs(maxNeg) > Math.abs(maxPos)
              ? maxNeg
              : i % 2 === 0
                ? maxPos
                : maxNeg;
        const targetOffset = chosen * gain;
        this.waveSmooth[i] = targetOffset;
        this.waveformOut[i] = Math.max(0, Math.min(255, Math.round(128 + targetOffset)));
      }
    } else {
      for (let i = 0; i < AUDIO_TEXTURE_WIDTH; i++) {
        const nextWave = this.waveSmooth[i] * binRelease;
        this.waveSmooth[i] = Math.abs(nextWave) < 0.25 ? 0 : nextWave;
        this.waveformOut[i] = Math.max(0, Math.min(255, Math.round(128 + this.waveSmooth[i])));
      }
    }

    return {
      bass: clamp01(this.smoothBass),
      mid: clamp01(this.smoothMid),
      treble: clamp01(this.smoothTreble),
      energy: clamp01(this.smoothEnergy),
      beatFlux: clamp01(this.smoothFlux),
      beatPulse: clamp01(this.beatPulse),
      beatCount: this.beatCount,
      spectralCentroid: clamp01(this.smoothCentroid),
      isSilent: this.smoothEnergy < 0.03,
      spectrum128: this.spectrumOut,
      waveform128: this.waveformOut,
    };
  }
}
