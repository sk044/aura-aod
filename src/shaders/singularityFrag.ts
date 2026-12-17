export const SINGULARITY_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uAudioTex;
uniform vec3 uPalette[4];
uniform vec2 uResolution;
uniform vec2 uSanctuary;
uniform vec4 uShockwaves;
uniform float uTime;
uniform float uFlowTime;
uniform float uBass;
uniform float uMid;
uniform float uTreble;
uniform float uEnergy;
uniform float uBeatPulse;
uniform float uBeatCount;
uniform float uBrightness;
uniform float uOpacity;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.04;
    a *= 0.5;
  }
  return v;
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
  vec2 centered = (vUv - 0.5) * 2.0; // [-1, 1]
  vec2 sanct = max(uSanctuary, vec2(0.05));
  vec2 p = centered / sanct;
  float r = length(p);
  float ang = atan(p.y, p.x);

  // Event horizon: strict pure #000000 inside clock sanctuary
  float horizonMask = smoothstep(0.95, 1.08, r);
  if (horizonMask <= 0.001) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float symU = abs(ang) / 3.14159265;
  float spec = texture(uAudioTex, vec2(symU, 0.25)).r;
  float wave = texture(uAudioTex, vec2(symU, 0.75)).r * 2.0 - 1.0;

  // Gravitational-lensing coordinate warp curving space around the event horizon
  float invR = 1.0 / max(r, 0.85);
  float swirl = uFlowTime * 0.55 + invR * 2.6;

  // 1. Razor-bright gravitationally lensed photon ring hugging the event horizon
  float photonR = 1.055 + wave * 0.032 + uBass * 0.045 + uBeatPulse * 0.035;
  float dPhoton = (r - photonR) / (0.048 + uEnergy * 0.024);
  float photonCore = exp(-(dPhoton * dPhoton));
  float dOuterRing = (r - (photonR + 0.095)) / 0.075;
  float photonHalo = exp(-(dOuterRing * dOuterRing)) * (0.45 + spec * 0.55);

  // 2. Relativistic tilted accretion disk spanning wide flanks + lensed upper/lower arches
  float tilt = 0.12 * sin(uTime * 0.18);
  float ct = cos(tilt);
  float st = sin(tilt);
  vec2 dp = mat2(ct, -st, st, ct) * centered;

  // Elliptical disk band stretched across width, squeezed vertically
  float diskScaleY = mix(4.2, 2.7, step(uResolution.x, uResolution.y));
  float diskBand = abs(dp.y * diskScaleY + sin(dp.x * 3.8 - uFlowTime * 0.7) * (0.14 + uMid * 0.16));
  float diskRadial = smoothstep(0.92, 1.18, r) * exp(-max(0.0, r - 1.25) * 0.55);
  float diskEnv = exp(-(diskBand * diskBand) / (0.38 + uBass * 0.34 + spec * 0.38)) * diskRadial;

  // Lensed top/bottom Einstein halo arching cleanly over the black hole shadow
  float archD = (r - (1.16 + spec * 0.14 + uBeatPulse * 0.08)) / (0.20 + uEnergy * 0.12);
  float lensedArch = exp(-(archD * archD)) * (0.45 + 0.55 * abs(sin(ang)));

  // Swirling plasma streaks inside disk & lensed arch driven by log-FFT
  float diskBinU = clamp(abs(dp.x) * 0.85, 0.0, 1.0);
  float diskSpec = texture(uAudioTex, vec2(diskBinU, 0.25)).r;
  vec2 streakUv = vec2(cos(ang - swirl * 0.65) * 2.2 + sin(ang - swirl * 0.65) * 1.4, log(max(r, 0.5)) * 4.2);
  float plasmaA = fbm(streakUv);
  float plasmaB = fbm(vec2(dp.x * 3.4 - uFlowTime * 0.75, dp.y * 9.0 + plasmaA * 1.6));
  float filaments = smoothstep(0.24, 0.84, plasmaA * 0.55 + plasmaB * 0.65);

  // Relativistic Doppler beaming (one approaching limb glows warmer & brighter)
  float doppler = 0.72 + 0.42 * smoothstep(-0.75, 0.75, -dp.x);

  // 3. Expanding relativistic lensing ripples on kick beats
  float rippleGlow = 0.0;
  float ages[4] = float[4](uShockwaves.x, uShockwaves.y, uShockwaves.z, uShockwaves.w);
  for (int i = 0; i < 4; i++) {
    float age = ages[i];
    if (age < 0.99) {
      float ringR = 1.05 + age * 1.65;
      float dr = (r - ringR) / (0.045 + age * 0.04);
      float fade = (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.06, age);
      rippleGlow += exp(-(dr * dr)) * fade * 0.48;
    }
  }

  // 4. Subtle gravitationally bent background starfield
  vec2 starCell = floor((centered * (1.0 + 0.25 * invR)) * 26.0);
  vec2 starFrac = fract((centered * (1.0 + 0.25 * invR)) * 26.0) - 0.5;
  float starRnd = hash21(starCell);
  float starSpark = step(0.955, starRnd)
    * exp(-dot(starFrac, starFrac) * 68.0)
    * (0.45 + 0.55 * sin(uTime * 1.8 + starRnd * 40.0))
    * (0.45 + uTreble * 0.75);

  // Compose relativistic color: hot incandescent core + mood palette outer plasma
  float palU = symU * 0.55 + r * 0.18 + uTime * 0.03 + diskSpec * 0.22;
  vec3 outerCol = samplePalette(palU);
  vec3 innerCol = mix(samplePalette(palU + 0.22), vec3(1.0, 0.94, 0.84), 0.62);

  vec3 col = vec3(0.0);
  col += innerCol * photonCore * (0.95 + uBass * 0.65 + uBeatPulse * 0.75);
  col += outerCol * photonHalo * (0.55 + spec * 0.55);
  col += mix(outerCol, innerCol, filaments * 0.65)
       * (diskEnv * (0.68 + filaments * 1.15 + diskSpec * 0.85) + lensedArch * (0.34 + filaments * 0.65))
       * doppler;
  col += mix(outerCol, vec3(1.0, 0.95, 0.9), 0.45) * rippleGlow;
  col += mix(outerCol, vec3(1.0), 0.65) * starSpark * smoothstep(1.15, 1.75, r);

  col *= horizonMask;
  vec3 mapped = col / (0.68 + col * 0.54);
  float floorMask = smoothstep(0.012, 0.032, max(mapped.r, max(mapped.g, mapped.b)));
  mapped *= floorMask * uBrightness * uOpacity;

  fragColor = vec4(clamp(mapped, 0.0, 1.0), 1.0);
}
`;
