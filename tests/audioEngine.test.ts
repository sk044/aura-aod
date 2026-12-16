import { describe, it, expect, vi } from 'vitest';
import { AudioEngine, supportsTabAudioCapture } from '../src/audio/audioEngine';

function createMockAudioEnv(opts?: { displayAudioTracks?: number; rejectMic?: Error }) {
  const stopAudio = vi.fn();
  const stopVideo = vi.fn();
  let endedHandler: (() => void) | null = null;
  const audioTrack = {
    kind: 'audio',
    stop: stopAudio,
    addEventListener: (ev: string, cb: () => void) => {
      if (ev === 'ended') endedHandler = cb;
    },
    removeEventListener: vi.fn(),
  };
  const videoTrack = { kind: 'video', stop: stopVideo };

  const getUserMedia = vi.fn(async () => {
    if (opts?.rejectMic) throw opts.rejectMic;
    return {
      getTracks: () => [audioTrack],
      getAudioTracks: () => [audioTrack],
      getVideoTracks: () => [],
    };
  });
  const getDisplayMedia = vi.fn(async () => {
    const aTracks = Array.from({ length: opts?.displayAudioTracks ?? 1 }, () => audioTrack);
    return {
      getTracks: () => [videoTrack, ...aTracks],
      getAudioTracks: () => aTracks,
      getVideoTracks: () => [videoTrack],
    };
  });

  const analyser = {
    fftSize: 0,
    smoothingTimeConstant: 0,
    frequencyBinCount: 512,
    getByteFrequencyData: vi.fn((arr: Uint8Array) => arr.fill(0)),
    disconnect: vi.fn(),
  };
  const sourceNode = { connect: vi.fn(), disconnect: vi.fn() };
  const audioCtx = {
    sampleRate: 48000,
    state: 'running',
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    createAnalyser: vi.fn(() => analyser),
    createMediaStreamSource: vi.fn(() => sourceNode),
  };

  return {
    deps: {
      mediaDevices: { getUserMedia, getDisplayMedia },
      createAudioContext: () => audioCtx,
    },
    getUserMedia,
    getDisplayMedia,
    stopAudio,
    stopVideo,
    analyser,
    triggerTrackEnded: () => endedHandler?.(),
  };
}

describe('AudioEngine', () => {
  it('detects getDisplayMedia support cleanly', () => {
    expect(supportsTabAudioCapture({ mediaDevices: {} as MediaDevices })).toBe(false);
    expect(
      supportsTabAudioCapture({
        mediaDevices: { getDisplayMedia: vi.fn() } as unknown as MediaDevices,
      }),
    ).toBe(true);
  });

  it('requests mic with voice DSP disabled and configures analyser 1024 / 0.78', async () => {
    const env = createMockAudioEnv();
    const onModeChange = vi.fn();
    const engine = new AudioEngine({ onModeChange }, env.deps as never);

    expect(await engine.startMic()).toBe(true);
    expect(env.getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    expect(env.analyser.fftSize).toBe(1024);
    expect(env.analyser.smoothingTimeConstant).toBe(0.78);
    expect(engine.mode).toBe('mic');
    expect(onModeChange).toHaveBeenCalledWith('mic');
  });

  it('stops all tracks and reports an error when Tab capture has no audio track', async () => {
    const env = createMockAudioEnv({ displayAudioTracks: 0 });
    const onError = vi.fn();
    const engine = new AudioEngine({ onError }, env.deps as never);

    expect(await engine.startTabAudio()).toBe(false);
    expect(env.stopVideo).toHaveBeenCalled();
    expect(engine.mode).toBe('idle');
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/share audio/i));
  });

  it('drops video track on Tab capture and returns to idle when browser ends the audio track', async () => {
    const env = createMockAudioEnv({ displayAudioTracks: 1 });
    const onModeChange = vi.fn();
    const engine = new AudioEngine({ onModeChange }, env.deps as never);

    expect(await engine.startTabAudio()).toBe(true);
    expect(env.stopVideo).toHaveBeenCalled();
    expect(engine.mode).toBe('tab');

    env.triggerTrackEnded();
    expect(engine.mode).toBe('idle');
    expect(onModeChange).toHaveBeenLastCalledWith('idle');
  });

  it('handles mic permission denial without throwing and stays idle', async () => {
    const err = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
    const env = createMockAudioEnv({ rejectMic: err });
    const onError = vi.fn();
    const engine = new AudioEngine({ onError }, env.deps as never);

    expect(await engine.startMic()).toBe(false);
    expect(engine.mode).toBe('idle');
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/microphone/i));
  });
});
