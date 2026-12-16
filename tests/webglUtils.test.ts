import { describe, it, expect, vi } from 'vitest';
import {
  computeViewportGeometry,
  advanceCrossFade,
  compileShader,
  attachContextRecovery,
  runContextRestore,
} from '../src/renderer/webglUtils';
import { FERROFLUID_TRAIL_FRAG } from '../src/shaders/ferrofluidFrag';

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

  it('uses uSanctuary in FERROFLUID_TRAIL_FRAG and keeps landscape/portrait sanctuary outside clock', () => {
    expect(FERROFLUID_TRAIL_FRAG).toContain('uniform vec2 uSanctuary;');
    expect(FERROFLUID_TRAIL_FRAG).toMatch(/uSanctuary/);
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
});
