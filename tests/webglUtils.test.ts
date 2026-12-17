import { describe, it, expect, vi } from 'vitest';
import {
  computeViewportGeometry,
  advanceCrossFade,
  compileShader,
  attachContextRecovery,
  runContextRestore,
  createTransitionState,
  requestModeChange,
  stepModeTransition,
  ShockwaveTracker,
  packAudioTextureData,
} from '../src/renderer/webglUtils';
import { BORDER_GRAIN_FRAG } from '../src/shaders/borderGrainFrag';
import { LIQUID_VORTEX_FRAG, FEEDBACK_BLIT_FRAG } from '../src/shaders/liquidVortexFrag';
import { RADIAL_PRISM_FRAG } from '../src/shaders/radialPrismFrag';
import { PARTICLE_STORM_FRAG } from '../src/shaders/particleStormFrag';

describe('webglUtils', () => {
  it('caps DPR at 2 and computes rounded corners + sanctuary radii for landscape phone, portrait phone, and desktop', () => {
    const pixelLand = computeViewportGeometry(915, 412, 3.0);
    expect(pixelLand.dpr).toBe(2);
    expect(pixelLand.pixelWidth).toBe(1830);
    expect(pixelLand.pixelHeight).toBe(824);
    expect(pixelLand.cornerRadiusPx).toBeGreaterThan(40);
    expect(pixelLand.sanctuaryRx).toBeGreaterThan(0.3);
    expect(pixelLand.sanctuaryRy).toBeGreaterThan(0.35);

    const pixelPort = computeViewportGeometry(412, 915, 3.0);
    expect(pixelPort.sanctuaryRx).toBeGreaterThan(pixelLand.sanctuaryRx);
    expect(pixelPort.sanctuaryRy).toBeLessThan(pixelLand.sanctuaryRy);

    const desktop = computeViewportGeometry(1920, 1080, 1.0);
    expect(desktop.dpr).toBe(1);
    expect(desktop.cornerRadiusPx).toBeLessThan(pixelLand.cornerRadiusPx);
  });

  it('advances 350ms cross-fade smoothly and clamps cleanly at 0 and 1', () => {
    expect(advanceCrossFade(0, 1, 0.175, 0.35)).toBeCloseTo(0.5, 4);
    expect(advanceCrossFade(0.8, 1, 0.2, 0.35)).toBe(1);
    expect(advanceCrossFade(0.1, 0, 0.2, 0.35)).toBe(0);
  });

  it('throws a descriptive error when GLSL shader compilation fails', () => {
    const gl = {
      createShader: vi.fn(() => ({})),
      shaderSource: vi.fn(),
      compileShader: vi.fn(),
      getShaderParameter: vi.fn(() => false),
      getShaderInfoLog: vi.fn(() => 'ERROR: 0:12: undeclared identifier'),
      deleteShader: vi.fn(),
      COMPILE_STATUS: 0x8b81,
    } as unknown as WebGL2RenderingContext;

    expect(() => compileShader(gl, 0x8b30, 'bad glsl')).toThrow(/undeclared identifier/);
    expect(gl.deleteShader).toHaveBeenCalled();
  });

  it('prevents default on webglcontextlost and invokes lost/restored callbacks via attachContextRecovery', () => {
    const canvas = document.createElement('canvas');
    const onLost = vi.fn();
    const onRestored = vi.fn();
    const detach = attachContextRecovery(canvas, onLost, onRestored);

    const lostEv = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lostEv);
    expect(lostEv.defaultPrevented).toBe(true);
    expect(onLost).toHaveBeenCalledTimes(1);

    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(onRestored).toHaveBeenCalledTimes(1);

    detach();
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(onRestored).toHaveBeenCalledTimes(1);
  });

  it('enforces V2 shader contracts (uAudioTex, uPalette[4], uSanctuary, uBeatPulse, and 120Hz-safe uDt decay)', () => {
    for (const frag of [BORDER_GRAIN_FRAG, LIQUID_VORTEX_FRAG, RADIAL_PRISM_FRAG, PARTICLE_STORM_FRAG]) {
      expect(frag).toContain('uniform sampler2D uAudioTex;');
      expect(frag).toContain('uniform vec3 uPalette[4];');
      expect(frag).toContain('uniform vec2 uSanctuary;');
      expect(frag).toContain('uniform float uBeatPulse;');
    }
    for (const fbFrag of [LIQUID_VORTEX_FRAG, PARTICLE_STORM_FRAG]) {
      expect(fbFrag).toContain('uniform float uDt;');
      expect(fbFrag).toMatch(/pow\([^)]*uDt\s*\*\s*60\.0/);
    }
    expect(FEEDBACK_BLIT_FRAG).toContain('uniform float uBrightness;');
    const port = computeViewportGeometry(412, 915, 3);
    expect(port.sanctuaryRx).toBeGreaterThanOrEqual(0.68);
  });

  it('swallows restore throw if WebGL context drops again mid-restore via runContextRestore', () => {
    const gl = { isContextLost: vi.fn(() => true) } as unknown as WebGL2RenderingContext;
    const onRestored = vi.fn();
    const ok = runContextRestore(
      gl,
      () => {
        throw new Error('Shader compilation failed during lost context');
      },
      onRestored,
    );
    expect(ok).toBe(false);
    expect(onRestored).not.toHaveBeenCalled();
  });

  it('uses 350ms direct overlap for direct<->feedback, 350ms fade-through-black + FBO clear for vortex<->storm, and handles rapid mode mashing', () => {
    let st = createTransitionState('border-grain');
    st = requestModeChange(st, 'liquid-vortex');
    const step1 = stepModeTransition(st, 0.175, 0.35);
    expect(step1.shouldClearFbo).toBe(true);
    expect(step1.weights['border-grain']).toBeCloseTo(0.5, 2);
    expect(step1.weights['liquid-vortex']).toBeCloseTo(0.5, 2);

    const settled = stepModeTransition(step1.state, 0.2, 0.35);
    expect(settled.weights).toEqual({ 'liquid-vortex': 1 });

    // Direct feedback <-> feedback switch: first half fades out vortex ONLY, midpoint clears FBO, second half fades in storm ONLY
    const fbReq = requestModeChange(settled.state, 'particle-storm');
    const halfOut = stepModeTransition(fbReq, 0.0875, 0.35);
    expect(halfOut.weights['liquid-vortex']).toBeCloseTo(0.5, 2);
    expect(halfOut.weights['particle-storm']).toBeUndefined();
    expect(halfOut.shouldClearFbo).toBe(false);

    const crossMid = stepModeTransition(halfOut.state, 0.10, 0.35);
    expect(crossMid.shouldClearFbo).toBe(true);
    expect(crossMid.weights['liquid-vortex']).toBeUndefined();
    expect(crossMid.weights['particle-storm']).toBeGreaterThan(0);

    // Mash to border-grain mid-transition -> finishes cleanly at border-grain = 1 without both feedback modes ever active
    const mashed = requestModeChange(crossMid.state, 'border-grain');
    const afterMash = stepModeTransition(mashed, 0.4, 0.35);
    expect(afterMash.weights).toEqual({ 'border-grain': 1 });
  });

  it('tracks up to 4 expanding beat shockwaves and packs 128x2 audio texture rows', () => {
    const sw = new ShockwaveTracker();
    expect(sw.update(0, 0.016)).toEqual([1, 1, 1, 1]);
    const afterBeat = sw.update(1, 0.1);
    expect(afterBeat[0]).toBeGreaterThan(0);
    expect(afterBeat[0]).toBeLessThan(0.5);

    const spec = new Uint8Array(128).fill(200);
    const wave = new Uint8Array(128).fill(90);
    const packed = packAudioTextureData(spec, wave);
    expect(packed.length).toBe(256);
    expect(packed[0]).toBe(200);
    expect(packed[128]).toBe(90);
  });
});
