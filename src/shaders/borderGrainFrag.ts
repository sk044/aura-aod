export const BORDER_GRAIN_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uAudioTex;
uniform vec3 uPalette[4];
uniform vec2 uResolution;
uniform float uTime;
uniform float uFlowTime;
uniform float uBass;
uniform float uMid;
uniform float uTreble;
uniform float uEnergy;
uniform float uBeatPulse;
uniform float uBeatCount;
uniform float uCornerRadius;
uniform vec2 uSanctuary;
uniform float uBrightness;
uniform float uOpacity;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float distToRoundedBorder(vec2 pos, vec2 size, float radius) {
  vec2 halfSize = size * 0.5;
  float r = min(radius, min(halfSize.x, halfSize.y) * 0.45);
  vec2 q = abs(pos - halfSize) - (halfSize - vec2(r));
  float sdf = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  return max(0.0, -sdf);
}

vec3 samplePalette(float u) {
  float s = fract(u) * 4.0;
  int idx = int(floor(s));
  float t = smoothstep(0.0, 1.0, fract(s));
  if (idx == 0) return mix(uPalette[0], uPalette[1], t);
  if (idx == 1) return mix(uPalette[1], uPalette[2], t);
  if (idx == 2) return mix(uPalette[2], uPalette[3], t);
  return mix(uPalette[3], uPalette[0], t);
}

void main() {
  vec2 fragCoord = gl_FragCoord.xy;
  float minDim = min(uResolution.x, uResolution.y);
  vec2 center = uResolution * 0.5;

  float d = distToRoundedBorder(fragCoord, uResolution, uCornerRadius);
  vec2 nPos = (fragCoord - center) / max(center, vec2(1.0));
  float ang = atan(nPos.y, nPos.x); // -PI..PI

  // Center sanctuary mask guarantees pure #000000 behind C2 Float clock
  float sanctDist = length(nPos / max(uSanctuary, vec2(0.05)));
  float smoothSanct = smoothstep(0.84, 1.46, sanctDist);

  // Map symmetric perimeter coordinate into live 128-bin log-FFT (bottom=bass, sides=mids, top=treble)
  float symU = clamp((nPos.y * 0.5 + 0.5) * 0.68 + abs(nPos.x) * 0.32, 0.0, 1.0);
  float specLocal = texture(uAudioTex, vec2(symU, 0.25)).r;
  float specNeighbor = 0.5 * (
    texture(uAudioTex, vec2(clamp(symU - 0.025, 0.0, 1.0), 0.25)).r +
    texture(uAudioTex, vec2(clamp(symU + 0.025, 0.0, 1.0), 0.25)).r
  );
  float spec = mix(specLocal, specNeighbor, 0.35);

  // Live energy-gated PCM waveform sample along horizontal/perimeter flow
  float waveU = clamp(abs(ang) / 3.14159265, 0.0, 1.0);
  float waveSample = texture(uAudioTex, vec2(waveU, 0.75)).r * 2.0 - 1.0;

  float flowPhase = uFlowTime * 0.82 + uMid * 0.35 + uBeatCount * 0.22;
  float idleBreath = 0.075 * sin(ang * 2.0 + uTime * 0.55) + 0.045 * cos(ang * 4.0 - uTime * 0.38);

  // Real frequency-driven grainy plumes + beat shock surge
  float organicRipple = sin(ang * 7.0 + flowPhase) * 0.14 * (0.3 + spec)
                      + cos(ang * 13.0 - flowPhase * 1.4) * 0.08 * spec;
  float baseReach = minDim * (0.108 + uEnergy * 0.065 + uBeatPulse * 0.055);
  float specPlume = minDim * (spec * 0.24 + pow(spec, 2.0) * 0.10);
  float localReach = max(minDim * 0.075, (baseReach + specPlume) * (1.0 + idleBreath + organicRipple));
  float nd = d / localReach;

  if (nd > 2.0 || smoothSanct <= 0.001) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float rimGlow = exp(-pow(nd * 2.05, 1.55));
  float mist = exp(-pow(nd * 1.02, 1.38));

  // Crisp animated multi-scale tactile grain accelerated smoothly via integrated uFlowTime
  float grainTick = floor(uFlowTime * 22.0 + uTime * 8.0);
  vec2 jitter = vec2(fract(grainTick * 0.7548), fract(grainTick * 0.5698)) * 97.0;
  float gFine = hash12(floor(fragCoord) + jitter);
  float gMed = hash12(floor(fragCoord * 0.5) + jitter * 0.5);
  float grain = gFine * 0.62 + gMed * 0.38;

  float stippleProb = pow(mist, 1.08) * (0.76 + spec * 0.36 + uTreble * 0.16);
  float grainDot = grain < stippleProb ? (0.38 + 0.74 * pow(gFine, 0.72)) : 0.0;

  float smoothPart = rimGlow * (0.40 + spec * 0.28 + uBeatPulse * 0.18);
  float grainyPart = mist * (0.16 + grain * 0.32) + grainDot * mist * (0.50 + spec * 0.38);
  float razorRim = exp(-d / (minDim * 0.011)) * (0.32 + uBeatPulse * 0.38 + spec * 0.22);

  // Glowing live PCM waveform ribbon tracing inside the perimeter during active music
  float waveActive = smoothstep(0.03, 0.16, uEnergy);
  float targetWaveD = minDim * (0.078 + spec * 0.115 + waveSample * 0.055);
  float waveDist = abs(d - targetWaveD);
  float waveRibbon = exp(-pow(waveDist / max(2.2, minDim * 0.0065), 1.6)) * waveActive * (0.55 + spec * 0.65);

  float rawI = (smoothPart + grainyPart * 0.92 + razorRim + waveRibbon * 0.95) * smoothSanct;
  float intensity = rawI / (0.64 + rawI * 0.60);

  float colorU = (ang / 6.2831853 + 0.5) + uTime * 0.05 + spec * 0.24 + 0.08 * sin(flowPhase + nd * 2.0);
  vec3 col = samplePalette(colorU);
  vec3 waveCol = mix(samplePalette(colorU + 0.32), vec3(0.95, 0.98, 1.0), 0.38);

  float sparkLift = (grainDot > 0.86 && rimGlow > 0.25)
    ? (0.20 + uTreble * 0.32 + uBeatPulse * 0.22) * rimGlow * smoothSanct
    : 0.0;

  vec3 rgb = col * intensity + waveCol * (waveRibbon * 0.45 * smoothSanct) + vec3(0.92, 0.96, 1.0) * sparkLift;

  float floorMask = smoothstep(0.016, 0.036, max(rgb.r, max(rgb.g, rgb.b)));
  rgb *= floorMask * uBrightness * uOpacity;

  fragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}
`;
