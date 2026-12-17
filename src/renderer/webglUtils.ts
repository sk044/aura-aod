import { AUDIO_TEXTURE_WIDTH } from '../audio/signal';
import type { ClockStyle, VisualizerMode } from '../state/preferences';

export interface ViewportGeometry {
  pixelWidth: number;
  pixelHeight: number;
  dpr: number;
  cornerRadiusPx: number;
  sanctuaryRx: number;
  sanctuaryRy: number;
}

export function computeViewportGeometry(
  cssWidth: number,
  cssHeight: number,
  rawDpr: number,
  clockStyle: ClockStyle = 'float',
): ViewportGeometry {
  const safeW = Math.max(1, Number.isFinite(cssWidth) ? cssWidth : 1);
  const safeH = Math.max(1, Number.isFinite(cssHeight) ? cssHeight : 1);
  const dpr = Math.min(2, Math.max(1, Number.isFinite(rawDpr) ? rawDpr : 1));

  const pixelWidth = Math.max(1, Math.round(safeW * dpr));
  const pixelHeight = Math.max(1, Math.round(safeH * dpr));
  const minCss = Math.min(safeW, safeH);
  const isLandscape = safeW >= safeH;
  const isPhoneSized = minCss <= 540;

  // Pixel 10 rounded OLED corners vs. subtler desktop rounding
  const cornerCss = isPhoneSized ? Math.round(minCss * 0.115) : Math.round(minCss * 0.025);
  const cornerRadiusPx = Math.max(12, Math.round(cornerCss * dpr));

  let sanctuaryRx = isLandscape ? 0.45 : 0.68;
  let sanctuaryRy = isLandscape ? 0.46 : 0.26;

  if (clockStyle === 'swiss-analog') {
    // True pixel-space circle framing the round analog dial (matches CSS min(52dvh, 64vw, 320px) + breathing rim)
    const dialDiameterCss = Math.min(safeH * 0.52, safeW * 0.64, 320);
    const radiusCss = dialDiameterCss * 0.5 * 1.12;
    sanctuaryRx = Math.min(0.86, radiusCss / (safeW * 0.5));
    sanctuaryRy = Math.min(0.86, radiusCss / (safeH * 0.5));
  }

  return {
    pixelWidth,
    pixelHeight,
    dpr,
    cornerRadiusPx,
    sanctuaryRx,
    sanctuaryRy,
  };
}

export function advanceCrossFade(
  currentMix: number,
  targetMix: number,
  dtSeconds: number,
  durationSeconds = 0.35,
): number {
  const dt = Math.max(0, Number.isFinite(dtSeconds) ? dtSeconds : 0);
  const dur = Math.max(0.001, durationSeconds);
  const step = dt / dur;
  if (currentMix < targetMix) {
    return Math.min(targetMix, currentMix + step);
  }
  if (currentMix > targetMix) {
    return Math.max(targetMix, currentMix - step);
  }
  return targetMix;
}

export function isFeedbackMode(mode: VisualizerMode): boolean {
  return mode === 'liquid-vortex' || mode === 'particle-storm';
}

export interface ModeTransitionState {
  activeMode: VisualizerMode;
  outgoingMode: VisualizerMode | null;
  pendingMode: VisualizerMode | null;
  progress: number;
  fadeThroughBlack: boolean;
  fboClearedForTransition: boolean;
}

export interface ModeTransitionOutput {
  state: ModeTransitionState;
  weights: Partial<Record<VisualizerMode, number>>;
  shouldClearFbo: boolean;
}

export function createTransitionState(initial: VisualizerMode): ModeTransitionState {
  return {
    activeMode: initial,
    outgoingMode: null,
    pendingMode: null,
    progress: 1,
    fadeThroughBlack: false,
    fboClearedForTransition: true,
  };
}

export function requestModeChange(
  state: ModeTransitionState,
  next: VisualizerMode,
): ModeTransitionState {
  if (next === state.activeMode && state.outgoingMode === null && state.pendingMode === null) {
    return state;
  }

  // Determine the currently visible dominant mode so we transition smoothly from it
  const currentVisible: VisualizerMode =
    state.outgoingMode !== null && state.fadeThroughBlack && state.progress < 0.5
      ? state.outgoingMode
      : state.activeMode;

  if (next === currentVisible) {
    return {
      activeMode: currentVisible,
      outgoingMode: null,
      pendingMode: null,
      progress: 1,
      fadeThroughBlack: false,
      fboClearedForTransition: true,
    };
  }

  const bothFeedback = isFeedbackMode(currentVisible) && isFeedbackMode(next);
  return {
    activeMode: next,
    outgoingMode: currentVisible,
    pendingMode: null,
    progress: 0,
    fadeThroughBlack: bothFeedback,
    fboClearedForTransition: !isFeedbackMode(next),
  };
}

export function stepModeTransition(
  state: ModeTransitionState,
  dtSeconds: number,
  durationSeconds = 0.35,
): ModeTransitionOutput {
  if (state.outgoingMode === null || state.progress >= 1) {
    const settled: ModeTransitionState = {
      activeMode: state.activeMode,
      outgoingMode: null,
      pendingMode: null,
      progress: 1,
      fadeThroughBlack: false,
      fboClearedForTransition: true,
    };
    return {
      state: settled,
      weights: { [settled.activeMode]: 1 },
      shouldClearFbo: false,
    };
  }

  const dt = Math.max(0, Number.isFinite(dtSeconds) ? dtSeconds : 0);
  const dur = Math.max(0.001, durationSeconds);
  const nextProgress = Math.min(1, state.progress + dt / dur);

  let shouldClearFbo = false;
  let fboCleared = state.fboClearedForTransition;
  const weights: Partial<Record<VisualizerMode, number>> = {};

  if (state.fadeThroughBlack) {
    // First half [0, 0.5): fade out outgoing feedback mode ONLY
    // Midpoint (>= 0.5): clear shared FBO once, then fade in incoming feedback mode ONLY
    if (nextProgress < 0.5) {
      const outW = 1 - nextProgress * 2;
      if (outW > 0.001) weights[state.outgoingMode] = outW;
    } else {
      if (!fboCleared) {
        shouldClearFbo = true;
        fboCleared = true;
      }
      const inW = Math.min(1, (nextProgress - 0.5) * 2);
      weights[state.activeMode] = Math.max(0.001, inW);
    }
  } else {
    // Direct overlap cross-fade: if incoming is a feedback mode, clear FBO on its first frame
    if (!fboCleared && isFeedbackMode(state.activeMode)) {
      shouldClearFbo = true;
      fboCleared = true;
    }
    const outW = 1 - nextProgress;
    if (outW > 0.001) weights[state.outgoingMode] = outW;
    if (nextProgress > 0.001) weights[state.activeMode] = nextProgress;
  }

  if (nextProgress >= 1) {
    return {
      state: {
        activeMode: state.activeMode,
        outgoingMode: null,
        pendingMode: null,
        progress: 1,
        fadeThroughBlack: false,
        fboClearedForTransition: true,
      },
      weights: { [state.activeMode]: 1 },
      shouldClearFbo,
    };
  }

  return {
    state: {
      activeMode: state.activeMode,
      outgoingMode: state.outgoingMode,
      pendingMode: state.pendingMode,
      progress: nextProgress,
      fadeThroughBlack: state.fadeThroughBlack,
      fboClearedForTransition: fboCleared,
    },
    weights,
    shouldClearFbo,
  };
}

export interface AnimationPhases {
  flowTime: number;
  swirlPhase: number;
}

export function createAnimationPhases(): AnimationPhases {
  return { flowTime: 0, swirlPhase: 0 };
}

export function stepAnimationPhases(
  phases: AnimationPhases,
  dtSeconds: number,
  energy: number,
  bass: number,
  beatPulse: number,
  beatCount: number,
): AnimationPhases {
  const dt = Math.max(0, Math.min(0.25, Number.isFinite(dtSeconds) ? dtSeconds : 0));
  const safeEnergy = Math.max(0, Math.min(1, Number.isFinite(energy) ? energy : 0));
  const safeBass = Math.max(0, Math.min(1, Number.isFinite(bass) ? bass : 0));
  const safePulse = Math.max(0, Math.min(1, Number.isFinite(beatPulse) ? beatPulse : 0));
  const swirlDir = Math.floor(beatCount) % 2 === 0 ? 1 : -1;

  return {
    flowTime: phases.flowTime + dt * (0.65 + safeEnergy * 1.15 + safePulse * 0.55),
    swirlPhase: phases.swirlPhase + dt * (0.95 + safeBass * 0.70 + safePulse * 0.45) * swirlDir,
  };
}

export class ShockwaveTracker {
  private ages: [number, number, number, number] = [1, 1, 1, 1];
  private cursor = 0;
  private lastBeatCount = 0;
  private readonly lifetimeSeconds: number;

  constructor(lifetimeSeconds = 0.85) {
    this.lifetimeSeconds = Math.max(0.1, lifetimeSeconds);
  }

  reset(): void {
    this.ages = [1, 1, 1, 1];
    this.cursor = 0;
    this.lastBeatCount = 0;
  }

  update(beatCount: number, dtSeconds: number): [number, number, number, number] {
    const dt = Math.max(0, Number.isFinite(dtSeconds) ? dtSeconds : 0);
    const step = dt / this.lifetimeSeconds;

    if (beatCount > this.lastBeatCount) {
      this.ages[this.cursor] = 0;
      this.cursor = (this.cursor + 1) % 4;
      this.lastBeatCount = beatCount;
    }

    for (let i = 0; i < 4; i++) {
      this.ages[i] = Math.min(1, this.ages[i] + step);
    }

    return [this.ages[0], this.ages[1], this.ages[2], this.ages[3]];
  }
}

export function packAudioTextureData(
  spectrum128: Uint8Array,
  waveform128: Uint8Array,
  out?: Uint8Array,
): Uint8Array {
  const buf = out && out.length >= AUDIO_TEXTURE_WIDTH * 2 ? out : new Uint8Array(AUDIO_TEXTURE_WIDTH * 2);
  const specLen = Math.min(AUDIO_TEXTURE_WIDTH, spectrum128.length);
  const waveLen = Math.min(AUDIO_TEXTURE_WIDTH, waveform128.length);
  for (let i = 0; i < AUDIO_TEXTURE_WIDTH; i++) {
    buf[i] = i < specLen ? spectrum128[i] : 0;
    buf[AUDIO_TEXTURE_WIDTH + i] = i < waveLen ? waveform128[i] : 128;
  }
  return buf;
}

export function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error('Failed to allocate WebGL shader.');
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown GLSL compile error';
    gl.deleteShader(shader);
    throw new Error(`Shader compilation failed: ${info}`);
  }
  return shader;
}

export function linkProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error('Failed to allocate WebGL program.');
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'Unknown GLSL link error';
    gl.deleteProgram(program);
    throw new Error(`Program link failed: ${info}`);
  }
  return program;
}

export function attachContextRecovery(
  canvas: HTMLCanvasElement,
  onLost: () => void,
  onRestored: () => void,
): () => void {
  const handleLost = (e: Event): void => {
    e.preventDefault();
    onLost();
  };
  const handleRestored = (): void => {
    onRestored();
  };
  canvas.addEventListener('webglcontextlost', handleLost);
  canvas.addEventListener('webglcontextrestored', handleRestored);
  return () => {
    canvas.removeEventListener('webglcontextlost', handleLost);
    canvas.removeEventListener('webglcontextrestored', handleRestored);
  };
}

export function runContextRestore(
  gl: Pick<WebGL2RenderingContext, 'isContextLost'>,
  rebuild: () => void,
  onRestored?: () => void,
): boolean {
  if (gl.isContextLost()) {
    return false;
  }
  try {
    rebuild();
  } catch (err) {
    if (gl.isContextLost()) {
      return false;
    }
    throw err;
  }
  if (gl.isContextLost()) {
    return false;
  }
  onRestored?.();
  return true;
}
