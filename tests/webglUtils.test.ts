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
  createAnimationPhases,
  stepAnimationPhases,
  ShockwaveTracker,
  packAudioTextureData,
} from '../src/renderer/webglUtils';
import { BORDER_GRAIN_FRAG } from '../src/shaders/borderGrainFrag';
import { LIQUID_VORTEX_FRAG, FEEDBACK_BLIT_FRAG } from '../src/shaders/liquidVortexFrag';
import { RADIAL_PRISM_FRAG } from '../src/shaders/radialPrismFrag';
import { PARTICLE_STORM_FRAG } from '../src/shaders/particleStormFrag';
import { SINGULARITY_FRAG } from '../src/shaders/singularityFrag';
import { TESLA_ARC_FRAG } from '../src/shaders/teslaArcFrag';
import { CYMATICS_FRAG } from '../src/shaders/cymaticsFrag';
import { HORIZON_FRAG } from '../src/shaders/horizonFrag';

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

    // Swiss Analog dial requires a pixel-space circle sanctuary in both landscape and portrait
    const analogLand = computeViewportGeometry(915, 412, 3.0, 'swiss-analog');
    const rxPxLand = analogLand.sanctuaryRx * analogLand.pixelWidth;
    const ryPxLand = analogLand.sanctuaryRy * analogLand.pixelHeight;
    expect(Math.abs(rxPxLand - ryPxLand) / ryPxLand).toBeLessThan(0.05);
    expect(analogLand.sanctuaryRx).toBeLessThan(pixelLand.sanctuaryRx);

    const analogPort = computeViewportGeometry(412, 915, 3.0, 'swiss-analog');
    const rxPxPort = analogPort.sanctuaryRx * analogPort.pixelWidth;
    const ryPxPort = analogPort.sanctuaryRy * analogPort.pixelHeight;
    expect(Math.abs(rxPxPort - ryPxPort) / ryPxPort).toBeLessThan(0.05);
    expect(analogPort.sanctuaryRx).toBeGreaterThanOrEqual(0.66);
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

  it('enforces V3 shader contracts across all 8 shaders (uAudioTex, uPalette[4], uSanctuary, uBeatPulse, 120Hz-safe decay, safe pow, and integrated flow phases)', () => {
    const allDirectAndFb = [
      BORDER_GRAIN_FRAG,
      LIQUID_VORTEX_FRAG,
      RADIAL_PRISM_FRAG,
      PARTICLE_STORM_FRAG,
      SINGULARITY_FRAG,
      TESLA_ARC_FRAG,
      CYMATICS_FRAG,
      HORIZON_FRAG,
    ];
    for (const frag of allDirectAndFb) {
      expect(frag).toContain('#version 300 es');
      expect(frag).toContain('uniform sampler2D uAudioTex;');
      expect(frag).toContain('uniform vec3 uPalette[4];');
      expect(frag).toContain('uniform vec2 uSanctuary;');
      expect(frag).toContain('uniform float uBeatPulse;');
      expect(frag).toContain('uniform float uFlowTime;');
      // Never multiply unbounded uTime directly by live audio metrics or alternating signs
      expect(frag).not.toMatch(/uTime\s*\*\s*\([^)]*(?:uEnergy|uMid|uBass|uBeatPulse|uTreble)/);
      expect(frag).not.toMatch(/uTime\s*\*\s*laneVel/);
      expect(frag).not.toMatch(/uTime\s*\*\s*\([^)]*\)\s*\*\s*swirlSign/);
      // Never pass signed/potentially negative radial delta into GLSL pow(x, 2.0)
      expect(frag).not.toMatch(/pow\(\s*\(r\s*-/);
    }
    for (const directFrag of [
      BORDER_GRAIN_FRAG,
      RADIAL_PRISM_FRAG,
      SINGULARITY_FRAG,
      TESLA_ARC_FRAG,
      CYMATICS_FRAG,
      HORIZON_FRAG,
    ]) {
      expect(directFrag).toContain('uniform float uBrightness;');
      expect(directFrag).toContain('uniform float uOpacity;');
    }

    // Feedback shaders must not stack an unscaled per-frame decay factor on top of pow(..., uDt * 60.0)
    expect(LIQUID_VORTEX_FRAG).not.toContain('prev * 0.92');
    expect(LIQUID_VORTEX_FRAG).toContain('uniform float uSwirlPhase;');
    // Cymatics Chladni f1 must keep m strictly above max(n)=5 so n==m==5 degeneracy never washes out the screen
    expect(CYMATICS_FRAG).not.toContain('5.0 + uMid * 1.4');
    expect(CYMATICS_FRAG).toContain('6.0 + uMid * 1.4');
    for (const fbFrag of [LIQUID_VORTEX_FRAG, PARTICLE_STORM_FRAG]) {
      expect(fbFrag).toContain('uniform float uDt;');
      expect(fbFrag).toMatch(/pow\([^)]*uDt\s*\*\s*60\.0/);
      expect(fbFrag).toMatch(/1\.0\s*-\s*pow\(1\.0\s*-/);
    }
    expect(FEEDBACK_BLIT_FRAG).toContain('uniform float uBrightness;');
    const port = computeViewportGeometry(412, 915, 3);
    expect(port.sanctuaryRx).toBeGreaterThanOrEqual(0.68);
  });

  it('integrates smooth animation phases continuously without teleporting when audio energy or beat parity changes', () => {
    let phases = createAnimationPhases();
    // Simulate 10 minutes (36,000 frames) at 60 Hz
    for (let i = 0; i < 3600; i++) {
      phases = stepAnimationPhases(phases, 1 / 60, 0.2, 0.2, 0, 0);
    }
    const beforeDrop = phases;
    // Sudden huge drop + beat parity flip must advance smoothly by O(dt), never jump by hundreds of radians
    const afterDrop = stepAnimationPhases(beforeDrop, 1 / 60, 1.0, 1.0, 1.0, 1);
    expect(afterDrop.flowTime - beforeDrop.flowTime).toBeGreaterThan(0);
    expect(afterDrop.flowTime - beforeDrop.flowTime).toBeLessThan(0.1);
    expect(afterDrop.swirlPhase - beforeDrop.swirlPhase).toBeLessThan(0); // flipped direction cleanly
    expect(Math.abs(afterDrop.swirlPhase - beforeDrop.swirlPhase)).toBeLessThan(0.1);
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

    // Exact midpoint (nextProgress === 0.5) clears FBO once and never runs both feedback modes
    const exactMid = stepModeTransition(requestModeChange(settled.state, 'particle-storm'), 0.175, 0.35);
    expect(exactMid.shouldClearFbo).toBe(true);
    expect(exactMid.weights['liquid-vortex']).toBeUndefined();
    expect(exactMid.weights['particle-storm']).toBeGreaterThan(0);

    // Reversing vortex -> storm -> vortex before midpoint returns cleanly to vortex without stalling
    const revStart = requestModeChange(settled.state, 'particle-storm');
    const revBeforeMid = stepModeTransition(revStart, 0.0875, 0.35);
    const revBack = requestModeChange(revBeforeMid.state, 'liquid-vortex');
    const revStep = stepModeTransition(revBack, 0.016, 0.35);
    expect(revStep.weights).toEqual({ 'liquid-vortex': 1 });

    // Mash to border-grain mid-transition -> finishes cleanly at border-grain = 1 without both feedback modes ever active
    const mashed = requestModeChange(crossMid.state, 'border-grain');
    const afterMash = stepModeTransition(mashed, 0.4, 0.35);
    expect(afterMash.weights).toEqual({ 'border-grain': 1 });

    // Direct transitions across all 4 new V3 direct modes never trigger FBO clear; entering feedback from V3 direct clears FBO once
    let v3st = createTransitionState('singularity');
    for (const nextMode of ['tesla-arc', 'cymatics', 'horizon'] as const) {
      v3st = requestModeChange(v3st, nextMode);
      const mid = stepModeTransition(v3st, 0.175, 0.35);
      expect(mid.shouldClearFbo).toBe(false);
      expect(mid.weights[nextMode]).toBeCloseTo(0.5, 2);
      v3st = stepModeTransition(mid.state, 0.2, 0.35).state;
    }
    const toStorm = stepModeTransition(requestModeChange(v3st, 'particle-storm'), 0.1, 0.35);
    expect(toStorm.shouldClearFbo).toBe(true);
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
