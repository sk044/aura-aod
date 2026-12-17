import { describe, it, expect } from 'vitest';
import { SignalProcessor, freqToBin, logBinToFreq } from '../src/audio/signal';

function makeBins(length: number, fillFn: (bin: number) => number): Uint8Array {
  const arr = new Uint8Array(length);
  for (let i = 0; i < length; i++) arr[i] = Math.max(0, Math.min(255, Math.round(fillFn(i))));
  return arr;
}

describe('SignalProcessor', () => {
  it('maps frequencies to expected FFT bins for 48kHz / 1024 FFT', () => {
    expect(freqToBin(20, 48000, 1024)).toBe(0);
    expect(freqToBin(160, 48000, 1024)).toBe(3);
    expect(freqToBin(2000, 48000, 1024)).toBe(43);
    expect(freqToBin(12000, 48000, 1024)).toBe(256);
  });

  it('isolates bass, mid, and treble bands and computes positive beatFlux on onset', () => {
    const proc = new SignalProcessor({ sampleRate: 48000, fftSize: 1024 });
    const silent = new Uint8Array(512);
    for (let i = 0; i < 10; i++) proc.update(silent, 1 / 60, 1.0);

    const bassHit = makeBins(512, (b) => (b >= 1 && b <= 3 ? 230 : 0));
    const m = proc.update(bassHit, 1 / 60, 1.0);
    expect(m.bass).toBeGreaterThan(0.5);
    expect(m.mid).toBeLessThan(0.1);
    expect(m.treble).toBeLessThan(0.1);
    expect(m.beatFlux).toBeGreaterThan(0.1);
    expect(m.isSilent).toBe(false);
  });

  it('learns and suppresses steady room hum while still reacting to music above the floor', () => {
    const proc = new SignalProcessor({ sampleRate: 48000, fftSize: 1024 });
    const hum = makeBins(512, () => 28);
    let last = proc.update(hum, 0.1, 1.0);
    for (let i = 0; i < 60; i++) last = proc.update(hum, 0.1, 1.0);
    expect(last.energy).toBeLessThan(0.08);
    expect(last.isSilent).toBe(true);

    const musicOverHum = makeBins(512, (b) => (b >= 1 && b <= 40 ? 190 : 28));
    const active = proc.update(musicOverHum, 1 / 60, 1.0);
    expect(active.energy).toBeGreaterThan(0.4);
    expect(active.isSilent).toBe(false);
  });

  it('suppresses louder steady fan hum (>= 70/255) without deadlocking the noise floor', () => {
    const proc = new SignalProcessor({ sampleRate: 48000, fftSize: 1024 });
    const loudHum = makeBins(512, () => 70);
    let last = proc.update(loudHum, 0.1, 1.0);
    for (let i = 0; i < 80; i++) last = proc.update(loudHum, 0.1, 1.0);
    expect(last.energy).toBeLessThan(0.08);
    expect(last.isSilent).toBe(true);

    const musicOverLoudHum = makeBins(512, (b) => (b >= 1 && b <= 40 ? 220 : 70));
    const active = proc.update(musicOverLoudHum, 1 / 60, 1.0);
    expect(active.energy).toBeGreaterThan(0.35);
    expect(active.isSilent).toBe(false);
  });

  it('decays smoothly back to zero energy over ~1.2s when music stops', () => {
    const proc = new SignalProcessor({ sampleRate: 48000, fftSize: 1024 });
    const loud = makeBins(512, (b) => (b <= 120 ? 220 : 80));
    for (let i = 0; i < 20; i++) proc.update(loud, 1 / 60, 1.0);

    const silent = new Uint8Array(512);
    const mid = proc.update(silent, 0.3, 1.0);
    expect(mid.energy).toBeGreaterThan(0.05);

    let end = mid;
    for (let i = 0; i < 24; i++) end = proc.update(silent, 0.05, 1.0);
    expect(end.energy).toBeLessThan(0.02);
    expect(end.isSilent).toBe(true);
  });

  it('scales output with sensitivity and keeps all outputs clamped to [0, 1]', () => {
    const low = new SignalProcessor();
    const high = new SignalProcessor();
    const gentle = makeBins(512, (b) => (b <= 50 ? 60 : 10));
    const mLow = low.update(gentle, 1 / 60, 0.3);
    const mHigh = high.update(gentle, 1 / 60, 2.5);
    expect(mHigh.energy).toBeGreaterThan(mLow.energy);
    for (const v of [mHigh.bass, mHigh.mid, mHigh.treble, mHigh.energy, mHigh.beatFlux]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('maps 128 exponential log bins from 45Hz to 14000Hz and populates spectrum128 + centered waveform128', () => {
    expect(logBinToFreq(0, 128)).toBeCloseTo(45, 0);
    expect(logBinToFreq(127, 128)).toBeCloseTo(14000, -1);

    const proc = new SignalProcessor({ sampleRate: 48000, fftSize: 2048 });
    const freq = makeBins(1024, (b) => (b >= 3 && b <= 12 ? 220 : 0)); // ~70-280 Hz laptop bass
    const wave = new Uint8Array(2048).map((_, i) => (i % 2 === 0 ? 220 : 36));
    const m = proc.update(freq, 1 / 60, 1.0, wave);

    expect(m.bass).toBeGreaterThan(0.5);
    expect(m.spectrum128.length).toBe(128);
    expect(m.waveform128.length).toBe(128);
    expect(m.spectrum128[12]).toBeGreaterThan(100);
    expect(m.spectrum128[110]).toBeLessThan(20);
    expect(m.spectralCentroid).toBeLessThan(0.35);
    expect(Math.max(...m.waveform128) - Math.min(...m.waveform128)).toBeGreaterThan(60);

    // Idle settles waveform flat to 128
    let idle = m;
    for (let i = 0; i < 40; i++) idle = proc.updateIdle(0.05);
    expect(idle.isSilent).toBe(true);
    expect(Math.max(...idle.waveform128) - Math.min(...idle.waveform128)).toBeLessThanOrEqual(4);
  });

  it('triggers beatPulse and increments beatCount once per kick with 180ms refractory cooldown', () => {
    const proc = new SignalProcessor({ sampleRate: 48000, fftSize: 2048 });
    const quiet = new Uint8Array(1024);
    for (let i = 0; i < 15; i++) proc.update(quiet, 1 / 60, 1.0);

    const kick = makeBins(1024, (b) => (b >= 3 && b <= 12 ? 235 : 20));
    const hit1 = proc.update(kick, 1 / 60, 1.0);
    expect(hit1.beatPulse).toBeGreaterThan(0.8);
    expect(hit1.beatCount).toBe(1);

    // Immediate next frame (16ms later, inside 180ms cooldown) must NOT double-increment beatCount
    const tail = proc.update(kick, 1 / 60, 1.0);
    expect(tail.beatCount).toBe(1);

    // After 250ms quiet + second kick, beatCount increments to 2
    for (let i = 0; i < 15; i++) proc.update(quiet, 1 / 60, 1.0);
    const hit2 = proc.update(kick, 1 / 60, 1.0);
    expect(hit2.beatCount).toBe(2);
  });
});
