export const BORDER_GRAIN_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uTreble;
uniform float uEnergy;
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

vec3 geminiPalette(float u, float energy) {
  vec3 c0 = vec3(0.165, 0.541, 1.000); // Gemini cobalt #2a8aff
  vec3 c1 = vec3(0.094, 0.776, 0.910); // Luminous cyan #18c6e8
  vec3 c2 = vec3(0.267, 0.384, 0.973); // Electric indigo #4462f8
  vec3 c3 = vec3(0.541, 0.298, 0.961); // Neural violet #8a4cf5
  vec3 c4 = vec3(0.776, 0.282, 0.769); // Subtle magenta #c648c4

  float s = fract(u) * 5.0;
  int idx = int(floor(s));
  float t = smoothstep(0.0, 1.0, fract(s));

  vec3 col;
  if (idx == 0) col = mix(c0, c1, t);
  else if (idx == 1) col = mix(c1, c2, t);
  else if (idx == 2) col = mix(c2, c3, t);
  else if (idx == 3) col = mix(c3, c4, t);
  else col = mix(c4, c0, t);

  // Calm cooler cobalt-cyan-indigo palette at idle; fuller spectral depth with music
  float activeBlend = smoothstep(0.05, 0.55, energy);
  vec3 idleCol = mix(vec3(0.12, 0.48, 0.95), col, 0.72);
  return mix(idleCol, col, activeBlend);
}

void main() {
  vec2 fragCoord = gl_FragCoord.xy;
  float minDim = min(uResolution.x, uResolution.y);
  vec2 center = uResolution * 0.5;

  float d = distToRoundedBorder(fragCoord, uResolution, uCornerRadius);
  vec2 nPos = (fragCoord - center) / max(center, vec2(1.0));
  float ang = atan(nPos.y, nPos.x);

  // Center sanctuary mask guarantees pure #000000 behind C2 Float clock
  float sanctDist = length(nPos / max(uSanctuary, vec2(0.05)));
  float smoothSanct = smoothstep(0.80, 1.48, sanctDist);

  float flowPhase = uTime * (0.42 + uMid * 0.75);
  float idleBreath = 0.08 * sin(ang * 2.0 + uTime * 0.55) + 0.05 * cos(ang * 4.0 - uTime * 0.38);

  // Organic music-reactive undulating plumes pushing inward from all four borders
  float wave1 = sin(ang * 3.0 + flowPhase) * 0.28 + cos(ang * 5.0 - flowPhase * 1.15) * 0.18;
  float wave2 = sin(ang * 8.0 + flowPhase * 1.65) * 0.14 + cos(ang * 13.0 - flowPhase * 0.85) * 0.08;
  float bassEnergy = clamp(uBass * 0.85 + uEnergy * 0.35, 0.0, 1.0);
  float waveBoost = bassEnergy * (0.28 + wave1 * 0.85 + wave2 * 0.65);

  float baseReach = minDim * (0.112 + bassEnergy * 0.115);
  float localReach = max(minDim * 0.072, baseReach * (1.0 + idleBreath + waveBoost));
  float nd = d / localReach;

  if (nd > 1.90 || smoothSanct <= 0.001) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  // Smooth velvety rim + broader gauzy falloff carrying the tactile grain
  float rimGlow = exp(-pow(nd * 2.0, 1.55));
  float mist = exp(-pow(nd * 1.06, 1.42));

  // Slowly shimmering multi-scale stochastic film/sand grain
  float grainTick = floor(uTime * (14.0 + uTreble * 22.0));
  vec2 jitter = vec2(fract(grainTick * 0.7548), fract(grainTick * 0.5698)) * 97.0;
  float gFine = hash12(floor(fragCoord) + jitter);
  float gMed = hash12(floor(fragCoord * 0.5) + jitter * 0.5);
  float grain = gFine * 0.62 + gMed * 0.38;

  // Dithered stipple threshold: dense velvety rim -> sparkling grains dissolving into #000
  float stippleProb = pow(mist, 1.12) * (0.78 + uEnergy * 0.28 + uTreble * 0.14);
  float grainDot = grain < stippleProb ? (0.36 + 0.72 * pow(gFine, 0.75)) : 0.0;

  float smoothPart = rimGlow * (0.42 + uEnergy * 0.18);
  float grainyPart = mist * (0.16 + grain * 0.34) + grainDot * mist * (0.48 + uEnergy * 0.26);
  float razorRim = exp(-d / (minDim * 0.012)) * (0.34 + uEnergy * 0.18);

  // Soft asymptotic tonemap keeps jewel-toned saturation and prevents white clipping
  float rawI = (smoothPart + grainyPart * 0.92 + razorRim) * smoothSanct;
  float intensity = rawI / (0.65 + rawI * 0.62);

  float colorU = (ang / 6.2831853 + 0.5) + uTime * 0.045 + 0.10 * sin(flowPhase + nd * 1.8) + 0.035 * grain;
  vec3 col = geminiPalette(colorU, uEnergy);

  // Tiny crisp treble-excited grain sparks near the luminous falloff
  float sparkLift = (grainDot > 0.88 && rimGlow > 0.30) ? (0.22 + uTreble * 0.24) * rimGlow : 0.0;
  vec3 rgb = col * intensity + vec3(0.88, 0.94, 1.0) * sparkLift;

  // Clean pure #000000 OLED floor cutoff
  float floorMask = smoothstep(0.018, 0.038, intensity);
  rgb *= floorMask * uBrightness * uOpacity;

  fragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}
`;
