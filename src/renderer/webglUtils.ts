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

  const sanctuaryRx = isLandscape ? 0.45 : 0.68;
  const sanctuaryRy = isLandscape ? 0.46 : 0.26;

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
