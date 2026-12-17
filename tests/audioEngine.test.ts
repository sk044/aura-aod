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
    frequencyBinCount: 1024,
    getByteFrequencyData: vi.fn((arr: Uint8Array): void => {
      arr.fill(0);
    }),
    getByteTimeDomainData: vi.fn((arr: Uint8Array): void => {
      arr.fill(128);
    }),
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const gainNode = {
    gain: { value: 1 },
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const sourceNode = { connect: vi.fn(), disconnect: vi.fn() };
  const audioCtx = {
    sampleRate: 48000,
    state: 'running',
    destination: { kind: 'destination' },
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    createAnalyser: vi.fn(() => analyser),
    createGain: vi.fn(() => gainNode),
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
    gainNode,
    audioCtx,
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

  it('requests mic with voice DSP disabled and configures analyser 2048 / 0.45', async () => {
    const env = createMockAudioEnv();
    const onModeChange = vi.fn();
    const engine = new AudioEngine({ onModeChange }, env.deps as never);

    expect(await engine.startMic()).toBe(true);
    expect(env.getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    expect(env.analyser.fftSize).toBe(2048);
    expect(env.analyser.smoothingTimeConstant).toBe(0.45);
    expect(engine.mode).toBe('mic');
    expect(onModeChange).toHaveBeenCalledWith('mic');

    engine.sample(1 / 60, 1.0);
    expect(env.analyser.getByteFrequencyData).toHaveBeenCalled();
    expect(env.analyser.getByteTimeDomainData).toHaveBeenCalled();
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

  it('creates AudioContext before awaiting media prompt and connects analyser via zero-gain node to destination', async () => {
    const order: string[] = [];
    const env = createMockAudioEnv();
    const deps = {
      mediaDevices: {
        getUserMedia: vi.fn(async () => {
          order.push('getUserMedia');
          return env.getUserMedia();
        }),
        getDisplayMedia: env.getDisplayMedia,
      },
      createAudioContext: () => {
        order.push('createAudioContext');
        return env.audioCtx;
      },
    };
    const engine = new AudioEngine({}, deps as never);
    expect(await engine.startMic()).toBe(true);
    expect(order[0]).toBe('createAudioContext');
    expect(env.gainNode.gain.value).toBe(0);
    expect(env.analyser.connect).toHaveBeenCalledWith(env.gainNode);
    expect(env.gainNode.connect).toHaveBeenCalledWith(env.audioCtx.destination);
  });

  it('preserves active mic stream when user cancels Tab picker and stops newly acquired tracks on error', async () => {
    const env = createMockAudioEnv();
    const cancelErr = Object.assign(new Error('Cancelled'), { name: 'AbortError' });
    env.getDisplayMedia.mockRejectedValueOnce(cancelErr);
    const engine = new AudioEngine({}, env.deps as never);

    expect(await engine.startMic()).toBe(true);
    expect(await engine.startTabAudio()).toBe(false);
    expect(engine.mode).toBe('mic');
    expect(env.stopAudio).not.toHaveBeenCalled();

    // If attachStream/createMediaStreamSource throws after acquiring a new stream, stop its tracks!
    env.audioCtx.createMediaStreamSource.mockImplementationOnce(() => {
      throw new Error('Context failed');
    });
    expect(await engine.startTabAudio()).toBe(false);
    expect(env.stopAudio).toHaveBeenCalled();
    expect(env.stopVideo).toHaveBeenCalled();
  });

  it('stops stale stream if dispose() is called while getUserMedia is pending', async () => {
    const env = createMockAudioEnv();
    let resolveStream!: (s: unknown) => void;
    env.getUserMedia.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveStream = res;
        }) as never,
    );
    const engine = new AudioEngine({}, env.deps as never);
    const pending = engine.startMic();
    engine.dispose();
    const stream = await createMockAudioEnv().getUserMedia();
    const stopSpy = stream.getTracks()[0].stop;
    resolveStream(stream);
    expect(await pending).toBe(false);
    expect(stopSpy).toHaveBeenCalledTimes(1);
    expect(engine.mode).toBe('idle');
  });

  it('resets learned noise floor when switching from noisy mic to clean tab audio', async () => {
    const env = createMockAudioEnv();
    env.analyser.getByteFrequencyData.mockImplementation((arr: Uint8Array): void => {
      arr.fill(60);
    });
    const engine = new AudioEngine({}, env.deps as never);
    expect(await engine.startMic()).toBe(true);
    let lastHum = engine.sample(0.1, 1.0);
    for (let i = 0; i < 80; i++) lastHum = engine.sample(0.1, 1.0);
    expect(lastHum.isSilent).toBe(true);

    // Switch to clean tab audio with quiet 55/255 music (would be muted if old 60/255 floor persisted)
    env.analyser.getByteFrequencyData.mockImplementation((arr: Uint8Array) => {
      arr.fill(0);
      for (let b = 1; b <= 30; b++) arr[b] = 55;
    });
    expect(await engine.startTabAudio()).toBe(true);
    const m = engine.sample(1 / 60, 1.0);
    expect(m.energy).toBeGreaterThan(0.15);
  });
});
