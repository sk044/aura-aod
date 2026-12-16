import { describe, it, expect } from 'vitest';
import { SignalProcessor, freqToBin } from '../src/audio/signal';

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
});
