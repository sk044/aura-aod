import { SignalProcessor, type AudioMetrics } from './signal';

export type AudioSourceMode = 'idle' | 'mic' | 'tab';

export interface AudioEngineEvents {
  onModeChange?: (mode: AudioSourceMode) => void;
  onError?: (message: string) => void;
}

export interface AudioEngineDeps {
  mediaDevices?: Pick<MediaDevices, 'getUserMedia' | 'getDisplayMedia'>;
  createAudioContext?: () => AudioContext;
}

const FFT_SIZE = 2048;
const SMOOTHING_TIME_CONSTANT = 0.45;
const MOBILE_UA_RE = /Android|iPhone|iPad|iPod/i;

export function supportsTabAudioCapture(nav?: Partial<Navigator>): boolean {
  const n = nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  if (!n?.mediaDevices || typeof n.mediaDevices.getDisplayMedia !== 'function') {
    return false;
  }
  const ua = typeof n.userAgent === 'string' ? n.userAgent : '';
  if (MOBILE_UA_RE.test(ua)) {
    return false;
  }
  return true;
}

function getDefaultAudioContext(): AudioContext {
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) {
    throw new Error('Web Audio API is not available in this browser.');
  }
  return new Ctor();
}

function stopStreamTracks(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore
    }
  }
}

export class AudioEngine {
  private readonly events: AudioEngineEvents;
  private readonly deps: AudioEngineDeps;

  private _mode: AudioSourceMode = 'idle';
  private disposed = false;
  private captureSeq = 0;

  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private silentGain: GainNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private activeStream: MediaStream | null = null;
  private trackedAudioTrack: MediaStreamTrack | null = null;
  private readonly onTrackEnded = (): void => {
    this.stop();
  };

  private bins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(FFT_SIZE / 2));
  private timeBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(FFT_SIZE));
  private signal: SignalProcessor = new SignalProcessor({ sampleRate: 48000, fftSize: FFT_SIZE });

  constructor(events: AudioEngineEvents = {}, deps: AudioEngineDeps = {}) {
    this.events = events;
    this.deps = deps;
  }

  get mode(): AudioSourceMode {
    return this._mode;
  }

  private getMediaDevices(): Pick<MediaDevices, 'getUserMedia' | 'getDisplayMedia'> | undefined {
    return (
      this.deps.mediaDevices ??
      (typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined)
    );
  }

  private setMode(next: AudioSourceMode): void {
    if (this._mode !== next) {
      this._mode = next;
      this.events.onModeChange?.(next);
    }
  }

  private ensureContextSync(): AudioContext {
    if (!this.audioCtx) {
      this.audioCtx = this.deps.createAudioContext
        ? this.deps.createAudioContext()
        : getDefaultAudioContext();
      this.signal = new SignalProcessor({
        sampleRate: this.audioCtx.sampleRate || 48000,
        fftSize: FFT_SIZE,
      });
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private cleanupStream(): void {
    if (this.trackedAudioTrack) {
      this.trackedAudioTrack.removeEventListener('ended', this.onTrackEnded);
      this.trackedAudioTrack = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore disconnect error on closed context
      }
      this.sourceNode = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // Ignore
      }
      this.analyser = null;
    }
    if (this.silentGain) {
      try {
        this.silentGain.disconnect();
      } catch {
        // Ignore
      }
      this.silentGain = null;
    }
    if (this.activeStream) {
      stopStreamTracks(this.activeStream);
      this.activeStream = null;
    }
  }

  private attachStream(ctx: AudioContext, stream: MediaStream, nextMode: AudioSourceMode): void {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    analyser.smoothingTimeConstant = SMOOTHING_TIME_CONSTANT;

    const source = ctx.createMediaStreamSource(stream);
    source.connect(analyser);

    // Keep graph active on WebKit/Safari without audible feedback via zero-gain termination
    let silentGain: GainNode | null = null;
    if (typeof ctx.createGain === 'function' && ctx.destination) {
      silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      analyser.connect(silentGain);
      silentGain.connect(ctx.destination);
    }

    this.activeStream = stream;
    this.analyser = analyser;
    this.silentGain = silentGain;
    this.sourceNode = source;
    this.bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.timeBins = new Uint8Array(new ArrayBuffer(analyser.fftSize || FFT_SIZE));
    this.signal.resetNoiseFloor();

    const audioTrack = stream.getAudioTracks()[0] ?? null;
    if (audioTrack) {
      this.trackedAudioTrack = audioTrack;
      audioTrack.addEventListener('ended', this.onTrackEnded);
    }

    this.setMode(nextMode);
  }

  async startMic(): Promise<boolean> {
    if (this.disposed) return false;
    const md = this.getMediaDevices();
    if (!md || typeof md.getUserMedia !== 'function') {
      this.events.onError?.('Microphone capture requires HTTPS and a supported browser.');
      return false;
    }

    const seq = ++this.captureSeq;
    let ctx: AudioContext;
    try {
      ctx = this.ensureContextSync();
    } catch {
      this.events.onError?.('Could not initialize Web Audio.');
      return false;
    }

    let acquiredStream: MediaStream | null = null;
    try {
      acquiredStream = await md.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      if (this.disposed || seq !== this.captureSeq) {
        stopStreamTracks(acquiredStream);
        return false;
      }
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      this.cleanupStream();
      this.attachStream(ctx, acquiredStream, 'mic');
      acquiredStream = null;
      return true;
    } catch (err) {
      stopStreamTracks(acquiredStream);
      const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.events.onError?.('Microphone permission denied — allow mic access to visualize audio.');
      } else if (name === 'NotFoundError') {
        this.events.onError?.('No microphone found on this device.');
      } else {
        this.events.onError?.('Could not start microphone capture.');
      }
      return false;
    }
  }

  async startTabAudio(): Promise<boolean> {
    if (this.disposed) return false;
    const md = this.getMediaDevices();
    if (!md || typeof md.getDisplayMedia !== 'function') {
      this.events.onError?.('Tab audio capture is only supported on desktop Chrome/Edge.');
      return false;
    }

    const seq = ++this.captureSeq;
    let ctx: AudioContext;
    try {
      ctx = this.ensureContextSync();
    } catch {
      this.events.onError?.('Could not initialize Web Audio.');
      return false;
    }

    let acquiredStream: MediaStream | null = null;
    try {
      acquiredStream = await md.getDisplayMedia({ video: true, audio: true });
      if (this.disposed || seq !== this.captureSeq) {
        stopStreamTracks(acquiredStream);
        return false;
      }

      const audioTracks = acquiredStream.getAudioTracks();
      const videoTracks = acquiredStream.getVideoTracks();

      if (audioTracks.length === 0) {
        stopStreamTracks(acquiredStream);
        acquiredStream = null;
        this.events.onError?.('No audio track detected — check "Share audio" in the picker.');
        return false;
      }

      // Immediately release video track; we only analyze audio
      for (const vt of videoTracks) {
        try {
          vt.stop();
        } catch {
          // Ignore
        }
      }

      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const audioOnlyStream =
        typeof MediaStream !== 'undefined' ? new MediaStream(audioTracks) : acquiredStream;
      this.cleanupStream();
      this.attachStream(ctx, audioOnlyStream, 'tab');
      acquiredStream = null;
      return true;
    } catch (err) {
      stopStreamTracks(acquiredStream);
      const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
      if (name !== 'NotAllowedError' && name !== 'AbortError') {
        this.events.onError?.('Could not start tab/system audio capture.');
      }
      return false;
    }
  }

  stop(): void {
    this.captureSeq++;
    this.cleanupStream();
    this.setMode('idle');
  }

  sample(dtSeconds: number, sensitivity: number): AudioMetrics {
    if (this._mode === 'idle' || !this.analyser) {
      return this.signal.updateIdle(dtSeconds);
    }
    this.analyser.getByteFrequencyData(this.bins);
    if (typeof this.analyser.getByteTimeDomainData === 'function') {
      this.analyser.getByteTimeDomainData(this.timeBins);
      return this.signal.update(this.bins, dtSeconds, sensitivity, this.timeBins);
    }
    return this.signal.update(this.bins, dtSeconds, sensitivity);
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      void ctx.close().catch(() => {});
    }
  }
}
