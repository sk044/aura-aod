import type { RgbTuple } from '../audio/mood';
import { AUDIO_TEXTURE_WIDTH, type AudioMetrics } from '../audio/signal';
import type { BrightnessLevel, ClockStyle, VisualizerMode } from '../state/preferences';
import { BORDER_GRAIN_FRAG } from '../shaders/borderGrainFrag';
import { CYMATICS_FRAG } from '../shaders/cymaticsFrag';
import { FULLSCREEN_VERT } from '../shaders/fullscreenVert';
import { HORIZON_FRAG } from '../shaders/horizonFrag';
import { FEEDBACK_BLIT_FRAG, LIQUID_VORTEX_FRAG } from '../shaders/liquidVortexFrag';
import { PARTICLE_STORM_FRAG } from '../shaders/particleStormFrag';
import { RADIAL_PRISM_FRAG } from '../shaders/radialPrismFrag';
import { SINGULARITY_FRAG } from '../shaders/singularityFrag';
import { TESLA_ARC_FRAG } from '../shaders/teslaArcFrag';
import {
  attachContextRecovery,
  computeViewportGeometry,
  createAnimationPhases,
  createTransitionState,
  isFeedbackMode,
  linkProgram,
  packAudioTextureData,
  requestModeChange,
  runContextRestore,
  ShockwaveTracker,
  stepAnimationPhases,
  stepModeTransition,
  type AnimationPhases,
  type ModeTransitionState,
  type ViewportGeometry,
} from './webglUtils';

export interface VisualizerRendererOptions {
  canvas: HTMLCanvasElement;
  initialMode: VisualizerMode;
  initialBrightness: BrightnessLevel;
  initialClockStyle?: ClockStyle;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

interface PingPongFbo {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
}

interface CommonLocs {
  uAudioTex: WebGLUniformLocation | null;
  uPalette: WebGLUniformLocation | null;
  uResolution: WebGLUniformLocation | null;
  uSanctuary: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uFlowTime: WebGLUniformLocation | null;
  uSwirlPhase: WebGLUniformLocation | null;
  uDt: WebGLUniformLocation | null;
  uBass: WebGLUniformLocation | null;
  uMid: WebGLUniformLocation | null;
  uTreble: WebGLUniformLocation | null;
  uEnergy: WebGLUniformLocation | null;
  uBeatPulse: WebGLUniformLocation | null;
  uBeatCount: WebGLUniformLocation | null;
  uCornerRadius: WebGLUniformLocation | null;
  uShockwaves: WebGLUniformLocation | null;
  uPrevTex: WebGLUniformLocation | null;
  uBrightness: WebGLUniformLocation | null;
  uOpacity: WebGLUniformLocation | null;
}

interface BlitLocs {
  uTex: WebGLUniformLocation | null;
  uBrightness: WebGLUniformLocation | null;
  uOpacity: WebGLUniformLocation | null;
}

const CROSSFADE_SECONDS = 0.35;

export class VisualizerRenderer {
  private readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject | null = null;
  private audioTex: WebGLTexture | null = null;
  private readonly audioTexData = new Uint8Array(AUDIO_TEXTURE_WIDTH * 2);
  private readonly paletteFlat = new Float32Array(12);

  private programs: Record<VisualizerMode, WebGLProgram | null> = {
    'border-grain': null,
    'liquid-vortex': null,
    'radial-prism': null,
    'particle-storm': null,
    singularity: null,
    'tesla-arc': null,
    cymatics: null,
    horizon: null,
  };
  private locs: Partial<Record<VisualizerMode, CommonLocs>> = {};
  private blitProg: WebGLProgram | null = null;
  private blitLocs!: BlitLocs;

  private pingPong: [PingPongFbo, PingPongFbo] | null = null;
  private readIdx = 0;

  private cssWidth: number;
  private cssHeight: number;
  private rawDpr: number;
  private clockStyle: ClockStyle;
  private geometry: ViewportGeometry;
  private transition: ModeTransitionState;
  private phases: AnimationPhases = createAnimationPhases();
  private readonly shockwaves = new ShockwaveTracker();
  private brightness: BrightnessLevel;
  private contextLost = false;
  private detachRecovery: () => void;

  static isSupported(canvas: HTMLCanvasElement): boolean {
    try {
      const ctx = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        powerPreference: 'default',
        preserveDrawingBuffer: false,
      });
      return ctx !== null;
    } catch {
      return false;
    }
  }

  constructor(options: VisualizerRendererOptions) {
    this.canvas = options.canvas;
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'default',
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL2 context is unavailable.');
    }
    this.gl = gl;
    this.transition = createTransitionState(options.initialMode);
    this.brightness = options.initialBrightness;
    this.clockStyle = options.initialClockStyle ?? 'float';
    this.cssWidth = this.canvas.clientWidth || window.innerWidth || 915;
    this.cssHeight = this.canvas.clientHeight || window.innerHeight || 412;
    this.rawDpr = window.devicePixelRatio || 1;
    this.geometry = computeViewportGeometry(
      this.cssWidth,
      this.cssHeight,
      this.rawDpr,
      this.clockStyle,
    );

    this.initResources();
    this.applyCanvasSize();
    this.rebuildPingPong();

    this.detachRecovery = attachContextRecovery(
      this.canvas,
      () => {
        this.contextLost = true;
        options.onContextLost?.();
      },
      () => {
        const restored = this.canvas.getContext('webgl2', {
          alpha: false,
          antialias: false,
          powerPreference: 'default',
          preserveDrawingBuffer: false,
        });
        if (!restored) return;
        this.gl = restored;
        runContextRestore(
          restored,
          () => {
            this.initResources();
            this.applyCanvasSize();
            this.rebuildPingPong();
            this.contextLost = false;
          },
          options.onContextRestored,
        );
      },
    );
  }

  private collectLocs(program: WebGLProgram): CommonLocs {
    const gl = this.gl;
    return {
      uAudioTex: gl.getUniformLocation(program, 'uAudioTex'),
      uPalette: gl.getUniformLocation(program, 'uPalette'),
      uResolution: gl.getUniformLocation(program, 'uResolution'),
      uSanctuary: gl.getUniformLocation(program, 'uSanctuary'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uFlowTime: gl.getUniformLocation(program, 'uFlowTime'),
      uSwirlPhase: gl.getUniformLocation(program, 'uSwirlPhase'),
      uDt: gl.getUniformLocation(program, 'uDt'),
      uBass: gl.getUniformLocation(program, 'uBass'),
      uMid: gl.getUniformLocation(program, 'uMid'),
      uTreble: gl.getUniformLocation(program, 'uTreble'),
      uEnergy: gl.getUniformLocation(program, 'uEnergy'),
      uBeatPulse: gl.getUniformLocation(program, 'uBeatPulse'),
      uBeatCount: gl.getUniformLocation(program, 'uBeatCount'),
      uCornerRadius: gl.getUniformLocation(program, 'uCornerRadius'),
      uShockwaves: gl.getUniformLocation(program, 'uShockwaves'),
      uPrevTex: gl.getUniformLocation(program, 'uPrevTex'),
      uBrightness: gl.getUniformLocation(program, 'uBrightness'),
      uOpacity: gl.getUniformLocation(program, 'uOpacity'),
    };
  }

  private initResources(): void {
    const gl = this.gl;
    this.vao = gl.createVertexArray();

    this.programs['border-grain'] = linkProgram(gl, FULLSCREEN_VERT, BORDER_GRAIN_FRAG);
    this.programs['liquid-vortex'] = linkProgram(gl, FULLSCREEN_VERT, LIQUID_VORTEX_FRAG);
    this.programs['radial-prism'] = linkProgram(gl, FULLSCREEN_VERT, RADIAL_PRISM_FRAG);
    this.programs['particle-storm'] = linkProgram(gl, FULLSCREEN_VERT, PARTICLE_STORM_FRAG);
    this.programs.singularity = linkProgram(gl, FULLSCREEN_VERT, SINGULARITY_FRAG);
    this.programs['tesla-arc'] = linkProgram(gl, FULLSCREEN_VERT, TESLA_ARC_FRAG);
    this.programs.cymatics = linkProgram(gl, FULLSCREEN_VERT, CYMATICS_FRAG);
    this.programs.horizon = linkProgram(gl, FULLSCREEN_VERT, HORIZON_FRAG);
    this.blitProg = linkProgram(gl, FULLSCREEN_VERT, FEEDBACK_BLIT_FRAG);

    for (const mode of Object.keys(this.programs) as VisualizerMode[]) {
      const prog = this.programs[mode];
      if (prog) {
        this.locs[mode] = this.collectLocs(prog);
      }
    }

    this.blitLocs = {
      uTex: gl.getUniformLocation(this.blitProg, 'uTex'),
      uBrightness: gl.getUniformLocation(this.blitProg, 'uBrightness'),
      uOpacity: gl.getUniformLocation(this.blitProg, 'uOpacity'),
    };

    // Allocate 128x2 R8 audio texture (Row 0 = log-FFT, Row 1 = PCM waveform)
    this.audioTex = gl.createTexture();
    if (!this.audioTex) {
      throw new Error('Failed to allocate audio texture.');
    }
    this.audioTexData.fill(0, 0, AUDIO_TEXTURE_WIDTH);
    this.audioTexData.fill(128, AUDIO_TEXTURE_WIDTH, AUDIO_TEXTURE_WIDTH * 2);

    gl.bindTexture(gl.TEXTURE_2D, this.audioTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      AUDIO_TEXTURE_WIDTH,
      2,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      this.audioTexData,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private destroyPingPong(): void {
    if (!this.pingPong) return;
    const gl = this.gl;
    for (const pair of this.pingPong) {
      gl.deleteFramebuffer(pair.fb);
      gl.deleteTexture(pair.tex);
    }
    this.pingPong = null;
  }

  private createFbo(width: number, height: number): PingPongFbo {
    const gl = this.gl;
    const tex = gl.createTexture();
    const fb = gl.createFramebuffer();
    if (!tex || !fb) {
      throw new Error('Failed to allocate ping-pong FBO.');
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { fb, tex };
  }

  private clearPingPong(): void {
    if (!this.pingPong) return;
    const gl = this.gl;
    const { pixelWidth, pixelHeight } = this.geometry;
    gl.viewport(0, 0, pixelWidth, pixelHeight);
    gl.clearColor(0, 0, 0, 1);
    for (const pair of this.pingPong) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, pair.fb);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private rebuildPingPong(): void {
    this.destroyPingPong();
    const { pixelWidth, pixelHeight } = this.geometry;
    this.pingPong = [
      this.createFbo(pixelWidth, pixelHeight),
      this.createFbo(pixelWidth, pixelHeight),
    ];
    this.readIdx = 0;
  }

  private applyCanvasSize(): void {
    this.canvas.width = this.geometry.pixelWidth;
    this.canvas.height = this.geometry.pixelHeight;
  }

  private bindCommonUniforms(
    loc: CommonLocs,
    timeSeconds: number,
    dtSeconds: number,
    audio: AudioMetrics,
    shockwaves: [number, number, number, number],
    opacity: number,
  ): void {
    const gl = this.gl;
    const { pixelWidth, pixelHeight, cornerRadiusPx, sanctuaryRx, sanctuaryRy } = this.geometry;
    if (loc.uAudioTex) gl.uniform1i(loc.uAudioTex, 1);
    if (loc.uPalette) gl.uniform3fv(loc.uPalette, this.paletteFlat);
    if (loc.uResolution) gl.uniform2f(loc.uResolution, pixelWidth, pixelHeight);
    if (loc.uSanctuary) gl.uniform2f(loc.uSanctuary, sanctuaryRx, sanctuaryRy);
    if (loc.uTime) gl.uniform1f(loc.uTime, timeSeconds);
    if (loc.uFlowTime) gl.uniform1f(loc.uFlowTime, this.phases.flowTime);
    if (loc.uSwirlPhase) gl.uniform1f(loc.uSwirlPhase, this.phases.swirlPhase);
    if (loc.uDt) gl.uniform1f(loc.uDt, dtSeconds);
    if (loc.uBass) gl.uniform1f(loc.uBass, audio.bass);
    if (loc.uMid) gl.uniform1f(loc.uMid, audio.mid);
    if (loc.uTreble) gl.uniform1f(loc.uTreble, audio.treble);
    if (loc.uEnergy) gl.uniform1f(loc.uEnergy, audio.energy);
    if (loc.uBeatPulse) gl.uniform1f(loc.uBeatPulse, audio.beatPulse);
    if (loc.uBeatCount) gl.uniform1f(loc.uBeatCount, audio.beatCount);
    if (loc.uCornerRadius) gl.uniform1f(loc.uCornerRadius, cornerRadiusPx);
    if (loc.uShockwaves) {
      gl.uniform4f(loc.uShockwaves, shockwaves[0], shockwaves[1], shockwaves[2], shockwaves[3]);
    }
    if (loc.uBrightness) gl.uniform1f(loc.uBrightness, this.brightness);
    if (loc.uOpacity) gl.uniform1f(loc.uOpacity, opacity);
  }

  setMode(mode: VisualizerMode): void {
    this.transition = requestModeChange(this.transition, mode);
  }

  setBrightness(brightness: BrightnessLevel): void {
    this.brightness = brightness;
  }

  setClockStyle(clockStyle: ClockStyle): void {
    if (clockStyle === this.clockStyle) return;
    this.clockStyle = clockStyle;
    this.geometry = computeViewportGeometry(
      this.cssWidth,
      this.cssHeight,
      this.rawDpr,
      this.clockStyle,
    );
  }

  resize(cssWidth: number, cssHeight: number, rawDpr = window.devicePixelRatio || 1): void {
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.rawDpr = rawDpr;
    const next = computeViewportGeometry(cssWidth, cssHeight, rawDpr, this.clockStyle);
    const sizeChanged =
      next.pixelWidth !== this.geometry.pixelWidth ||
      next.pixelHeight !== this.geometry.pixelHeight;
    this.geometry = next;
    if (this.contextLost) return;
    if (sizeChanged) {
      this.applyCanvasSize();
      this.rebuildPingPong();
    }
  }

  render(
    timeSeconds: number,
    dtSeconds: number,
    audio: AudioMetrics,
    palette: [RgbTuple, RgbTuple, RgbTuple, RgbTuple],
  ): void {
    if (this.contextLost || !this.blitProg || !this.pingPong || !this.audioTex) {
      return;
    }

    const gl = this.gl;
    const { pixelWidth, pixelHeight } = this.geometry;

    // Upload live 128x2 log-FFT + PCM waveform texture to TEXTURE1
    packAudioTextureData(audio.spectrum128, audio.waveform128, this.audioTexData);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.audioTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      AUDIO_TEXTURE_WIDTH,
      2,
      gl.RED,
      gl.UNSIGNED_BYTE,
      this.audioTexData,
    );

    // Flatten 4-stop mood palette
    for (let i = 0; i < 4; i++) {
      this.paletteFlat[i * 3] = palette[i][0];
      this.paletteFlat[i * 3 + 1] = palette[i][1];
      this.paletteFlat[i * 3 + 2] = palette[i][2];
    }

    this.phases = stepAnimationPhases(
      this.phases,
      dtSeconds,
      audio.energy,
      audio.bass,
      audio.beatPulse,
      audio.beatCount,
    );
    const shock = this.shockwaves.update(audio.beatCount, dtSeconds);
    const step = stepModeTransition(this.transition, dtSeconds, CROSSFADE_SECONDS);
    this.transition = step.state;

    if (step.shouldClearFbo) {
      this.clearPingPong();
    }

    gl.bindVertexArray(this.vao);

    // Step 1: Run at most ONE active feedback mode into shared ping-pong FBO
    const activeModes = (Object.keys(step.weights) as VisualizerMode[]).filter(
      (m) => (step.weights[m] ?? 0) > 0.001,
    );
    let feedbackModeRendered: VisualizerMode | null = null;
    for (const mode of activeModes) {
      if (isFeedbackMode(mode)) {
        const prog = this.programs[mode];
        const loc = this.locs[mode];
        if (prog && loc) {
          const writeIdx = 1 - this.readIdx;
          const readFbo = this.pingPong[this.readIdx];
          const writeFbo = this.pingPong[writeIdx];

          gl.bindFramebuffer(gl.FRAMEBUFFER, writeFbo.fb);
          gl.viewport(0, 0, pixelWidth, pixelHeight);
          gl.disable(gl.BLEND);

          gl.useProgram(prog);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, readFbo.tex);
          if (loc.uPrevTex) gl.uniform1i(loc.uPrevTex, 0);
          this.bindCommonUniforms(loc, timeSeconds, dtSeconds, audio, shock, 1);

          gl.drawArrays(gl.TRIANGLES, 0, 3);
          this.readIdx = writeIdx;
          feedbackModeRendered = mode;
        }
        break;
      }
    }

    // Step 2: Render active visualizers to screen on pure #000000 OLED clear
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, pixelWidth, pixelHeight);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (activeModes.length > 1) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
    } else {
      gl.disable(gl.BLEND);
    }

    for (const mode of activeModes) {
      const weight = step.weights[mode] ?? 0;
      if (weight <= 0.001) continue;

      if (mode === feedbackModeRendered) {
        const latest = this.pingPong[this.readIdx];
        gl.useProgram(this.blitProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, latest.tex);
        gl.uniform1i(this.blitLocs.uTex, 0);
        gl.uniform1f(this.blitLocs.uBrightness, this.brightness);
        gl.uniform1f(this.blitLocs.uOpacity, weight);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else if (!isFeedbackMode(mode)) {
        const prog = this.programs[mode];
        const loc = this.locs[mode];
        if (prog && loc) {
          gl.useProgram(prog);
          this.bindCommonUniforms(loc, timeSeconds, dtSeconds, audio, shock, weight);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
      }
    }

    gl.bindVertexArray(null);
  }

  dispose(): void {
    this.detachRecovery();
    this.destroyPingPong();
    const gl = this.gl;
    for (const mode of Object.keys(this.programs) as VisualizerMode[]) {
      const prog = this.programs[mode];
      if (prog) gl.deleteProgram(prog);
      this.programs[mode] = null;
    }
    if (this.blitProg) gl.deleteProgram(this.blitProg);
    if (this.audioTex) gl.deleteTexture(this.audioTex);
    if (this.vao) gl.deleteVertexArray(this.vao);
    this.blitProg = null;
    this.audioTex = null;
    this.vao = null;
  }
}
