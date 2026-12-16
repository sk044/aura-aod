import type { AudioMetrics } from '../audio/signal';
import type { BrightnessLevel, VisualizerMode } from '../state/preferences';
import { BORDER_GRAIN_FRAG } from '../shaders/borderGrainFrag';
import { FERROFLUID_BLIT_FRAG, FERROFLUID_TRAIL_FRAG } from '../shaders/ferrofluidFrag';
import { FULLSCREEN_VERT } from '../shaders/fullscreenVert';
import {
  advanceCrossFade,
  attachContextRecovery,
  computeViewportGeometry,
  linkProgram,
  runContextRestore,
  type ViewportGeometry,
} from './webglUtils';

export interface VisualizerRendererOptions {
  canvas: HTMLCanvasElement;
  initialMode: VisualizerMode;
  initialBrightness: BrightnessLevel;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

interface PingPongFbo {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
}

interface BorderUniforms {
  uResolution: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uBass: WebGLUniformLocation | null;
  uMid: WebGLUniformLocation | null;
  uTreble: WebGLUniformLocation | null;
  uEnergy: WebGLUniformLocation | null;
  uCornerRadius: WebGLUniformLocation | null;
  uSanctuary: WebGLUniformLocation | null;
  uBrightness: WebGLUniformLocation | null;
  uOpacity: WebGLUniformLocation | null;
}

interface FerroUniforms {
  uPrevTex: WebGLUniformLocation | null;
  uResolution: WebGLUniformLocation | null;
  uSanctuary: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uBass: WebGLUniformLocation | null;
  uMid: WebGLUniformLocation | null;
  uTreble: WebGLUniformLocation | null;
  uEnergy: WebGLUniformLocation | null;
  uBeatFlux: WebGLUniformLocation | null;
}

interface BlitUniforms {
  uTex: WebGLUniformLocation | null;
  uBrightness: WebGLUniformLocation | null;
  uOpacity: WebGLUniformLocation | null;
}

const CROSSFADE_SECONDS = 0.35;

export class VisualizerRenderer {
  private readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject | null = null;
  private borderProg: WebGLProgram | null = null;
  private ferroProg: WebGLProgram | null = null;
  private blitProg: WebGLProgram | null = null;
  private borderLocs!: BorderUniforms;
  private ferroLocs!: FerroUniforms;
  private blitLocs!: BlitUniforms;

  private pingPong: [PingPongFbo, PingPongFbo] | null = null;
  private readIdx = 0;

  private geometry: ViewportGeometry;
  private targetMix: number;
  private currentMix: number;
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
    this.targetMix = options.initialMode === 'ferrofluid' ? 1 : 0;
    this.currentMix = this.targetMix;
    this.brightness = options.initialBrightness;
    this.geometry = computeViewportGeometry(
      this.canvas.clientWidth || window.innerWidth || 915,
      this.canvas.clientHeight || window.innerHeight || 412,
      window.devicePixelRatio || 1,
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

  private initResources(): void {
    const gl = this.gl;
    this.vao = gl.createVertexArray();
    this.borderProg = linkProgram(gl, FULLSCREEN_VERT, BORDER_GRAIN_FRAG);
    this.ferroProg = linkProgram(gl, FULLSCREEN_VERT, FERROFLUID_TRAIL_FRAG);
    this.blitProg = linkProgram(gl, FULLSCREEN_VERT, FERROFLUID_BLIT_FRAG);

    this.borderLocs = {
      uResolution: gl.getUniformLocation(this.borderProg, 'uResolution'),
      uTime: gl.getUniformLocation(this.borderProg, 'uTime'),
      uBass: gl.getUniformLocation(this.borderProg, 'uBass'),
      uMid: gl.getUniformLocation(this.borderProg, 'uMid'),
      uTreble: gl.getUniformLocation(this.borderProg, 'uTreble'),
      uEnergy: gl.getUniformLocation(this.borderProg, 'uEnergy'),
      uCornerRadius: gl.getUniformLocation(this.borderProg, 'uCornerRadius'),
      uSanctuary: gl.getUniformLocation(this.borderProg, 'uSanctuary'),
      uBrightness: gl.getUniformLocation(this.borderProg, 'uBrightness'),
      uOpacity: gl.getUniformLocation(this.borderProg, 'uOpacity'),
    };

    this.ferroLocs = {
      uPrevTex: gl.getUniformLocation(this.ferroProg, 'uPrevTex'),
      uResolution: gl.getUniformLocation(this.ferroProg, 'uResolution'),
      uSanctuary: gl.getUniformLocation(this.ferroProg, 'uSanctuary'),
      uTime: gl.getUniformLocation(this.ferroProg, 'uTime'),
      uBass: gl.getUniformLocation(this.ferroProg, 'uBass'),
      uMid: gl.getUniformLocation(this.ferroProg, 'uMid'),
      uTreble: gl.getUniformLocation(this.ferroProg, 'uTreble'),
      uEnergy: gl.getUniformLocation(this.ferroProg, 'uEnergy'),
      uBeatFlux: gl.getUniformLocation(this.ferroProg, 'uBeatFlux'),
    };

    this.blitLocs = {
      uTex: gl.getUniformLocation(this.blitProg, 'uTex'),
      uBrightness: gl.getUniformLocation(this.blitProg, 'uBrightness'),
      uOpacity: gl.getUniformLocation(this.blitProg, 'uOpacity'),
    };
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
      throw new Error('Failed to allocate Ferrofluid ping-pong FBO.');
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

  setMode(mode: VisualizerMode): void {
    this.targetMix = mode === 'ferrofluid' ? 1 : 0;
  }

  setBrightness(brightness: BrightnessLevel): void {
    this.brightness = brightness;
  }

  resize(cssWidth: number, cssHeight: number, rawDpr = window.devicePixelRatio || 1): void {
    const next = computeViewportGeometry(cssWidth, cssHeight, rawDpr);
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

  render(timeSeconds: number, dtSeconds: number, audio: AudioMetrics): void {
    if (this.contextLost || !this.borderProg || !this.ferroProg || !this.blitProg || !this.pingPong) {
      return;
    }

    this.currentMix = advanceCrossFade(this.currentMix, this.targetMix, dtSeconds, CROSSFADE_SECONDS);
    const borderOpacity = 1 - this.currentMix;
    const ferroOpacity = this.currentMix;

    const gl = this.gl;
    const { pixelWidth, pixelHeight, cornerRadiusPx, sanctuaryRx, sanctuaryRy } = this.geometry;
    gl.bindVertexArray(this.vao);

    // Step 1: Update Ferrofluid trail FBO whenever Ferrofluid is visible
    if (ferroOpacity > 0.001) {
      const writeIdx = 1 - this.readIdx;
      const readFbo = this.pingPong[this.readIdx];
      const writeFbo = this.pingPong[writeIdx];

      gl.bindFramebuffer(gl.FRAMEBUFFER, writeFbo.fb);
      gl.viewport(0, 0, pixelWidth, pixelHeight);
      gl.disable(gl.BLEND);

      gl.useProgram(this.ferroProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, readFbo.tex);
      gl.uniform1i(this.ferroLocs.uPrevTex, 0);
      gl.uniform2f(this.ferroLocs.uResolution, pixelWidth, pixelHeight);
      gl.uniform2f(this.ferroLocs.uSanctuary, sanctuaryRx, sanctuaryRy);
      gl.uniform1f(this.ferroLocs.uTime, timeSeconds);
      gl.uniform1f(this.ferroLocs.uBass, audio.bass);
      gl.uniform1f(this.ferroLocs.uMid, audio.mid);
      gl.uniform1f(this.ferroLocs.uTreble, audio.treble);
      gl.uniform1f(this.ferroLocs.uEnergy, audio.energy);
      gl.uniform1f(this.ferroLocs.uBeatFlux, audio.beatFlux);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.readIdx = writeIdx;
    }

    // Step 2: Render active visualizer(s) to screen with pure #000000 clear
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, pixelWidth, pixelHeight);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const blending = borderOpacity > 0.001 && ferroOpacity > 0.001;
    if (blending) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
    } else {
      gl.disable(gl.BLEND);
    }

    if (borderOpacity > 0.001) {
      gl.useProgram(this.borderProg);
      gl.uniform2f(this.borderLocs.uResolution, pixelWidth, pixelHeight);
      gl.uniform1f(this.borderLocs.uTime, timeSeconds);
      gl.uniform1f(this.borderLocs.uBass, audio.bass);
      gl.uniform1f(this.borderLocs.uMid, audio.mid);
      gl.uniform1f(this.borderLocs.uTreble, audio.treble);
      gl.uniform1f(this.borderLocs.uEnergy, audio.energy);
      gl.uniform1f(this.borderLocs.uCornerRadius, cornerRadiusPx);
      gl.uniform2f(this.borderLocs.uSanctuary, sanctuaryRx, sanctuaryRy);
      gl.uniform1f(this.borderLocs.uBrightness, this.brightness);
      gl.uniform1f(this.borderLocs.uOpacity, borderOpacity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    if (ferroOpacity > 0.001) {
      const latest = this.pingPong[this.readIdx];
      gl.useProgram(this.blitProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, latest.tex);
      gl.uniform1i(this.blitLocs.uTex, 0);
      gl.uniform1f(this.blitLocs.uBrightness, this.brightness);
      gl.uniform1f(this.blitLocs.uOpacity, ferroOpacity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindVertexArray(null);
  }

  dispose(): void {
    this.detachRecovery();
    this.destroyPingPong();
    const gl = this.gl;
    if (this.borderProg) gl.deleteProgram(this.borderProg);
    if (this.ferroProg) gl.deleteProgram(this.ferroProg);
    if (this.blitProg) gl.deleteProgram(this.blitProg);
    if (this.vao) gl.deleteVertexArray(this.vao);
    this.borderProg = null;
    this.ferroProg = null;
    this.blitProg = null;
    this.vao = null;
  }
}
