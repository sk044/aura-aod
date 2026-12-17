export const TESLA_ARC_FRAG = `#version 300 es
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

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.12);
  return fract(p.x * p.y);
}

float noise1d(float x) {
  float i = floor(x);
  float f = fract(x);
  float u = f * f * (3.0 - 2.0 * f);
  return mix(hash11(i), hash11(i + 1.0), u);
}

float electricFbm(float x, float seed) {
  float v = 0.0;
  float amp = 0.55;
  float freq = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = noise1d(x * freq + seed * 19.7 + float(i) * 7.3) * 2.0 - 1.0;
    v += n * amp;
    freq *= 2.15;
    amp *= 0.48;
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
  float ang = atan(p.y, p.x); // -PI..PI

  float sanctuaryMask = smoothstep(0.95, 1.08, r);
  if (sanctuaryMask <= 0.001) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float symU = abs(ang) / 3.14159265;
  float spec = texture(uAudioTex, vec2(symU, 0.25)).r;
  float wave = texture(uAudioTex, vec2(symU, 0.75)).r * 2.0 - 1.0;

  vec3 col = vec3(0.0);

  // 1. High-voltage ionized containment corona hugging the sanctuary perimeter (periodic across ±PI)
  float coronaJitter = (
    sin(ang * 7.0 + uFlowTime * 4.2) * 0.45 +
    sin(ang * 13.0 - uFlowTime * 6.5) * 0.35 +
    cos(ang * 23.0 + uFlowTime * 9.0) * 0.20
  ) * (0.018 + uTreble * 0.036 + uBeatPulse * 0.014);
  float coronaR = 1.035 + wave * 0.055 + coronaJitter;
  float dCorona = (r - coronaR) / (0.022 + uBeatPulse * 0.014);
  float coronaCore = exp(-(dCorona * dCorona));
  float dCoronaHalo = (r - coronaR) / 0.095;
  float coronaHalo = exp(-(dCoronaHalo * dCoronaHalo));

  vec3 coronaCol = samplePalette(symU * 0.65 + uTime * 0.05);
  col += mix(coronaCol, vec3(0.92, 0.97, 1.0), coronaCore * 0.75)
       * (coronaCore * (0.95 + uEnergy * 0.75 + uBeatPulse * 0.65) + coronaHalo * (0.32 + spec * 0.45));

  // 2. 10 radial branching Tesla lightning bolts leaping outward from the corona
  float boltTime = floor(uFlowTime * 14.0) * 0.37 + uFlowTime * 0.9;
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float binU = fract((fi + 0.5) / 10.0);
    float bSpec = texture(uAudioTex, vec2(binU, 0.25)).r;

    // Distribute anchor angles evenly around the clock with subtle organic drift
    float baseAng = -3.14159265 + (fi + 0.5) * (6.2831853 / 10.0)
                  + sin(uFlowTime * 0.42 + fi * 2.17) * 0.16;

    // Shortest signed angular distance to bolt axis
    float dAng = atan(sin(ang - baseAng), cos(ang - baseAng));
    float radialOut = max(0.0, r - 1.02);

    // Jagged multi-octave lightning path displacement along radius
    float zig = electricFbm(radialOut * 4.4 - uFlowTime * 2.4, fi * 3.1 + floor(boltTime) * 0.23);
    float targetOffset = zig * (0.24 + bSpec * 0.22 + uBeatPulse * 0.10) * smoothstep(0.0, 0.35, radialOut);
    float distMain = abs(dAng - targetOffset) * r;

    // Secondary forked branch splitting off partway out
    float forkSign = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    float forkStart = 0.48 + hash11(fi * 9.13) * 0.35;
    float forkDelta = max(0.0, radialOut - forkStart);
    float forkOffset = targetOffset + forkSign * forkDelta * 0.34
                     + electricFbm(forkDelta * 6.5, fi * 5.7 + 11.2) * 0.12;
    float distFork = abs(dAng - forkOffset) * r;

    float maxReach = 0.95 + bSpec * 1.45 + uEnergy * 0.45 + uBeatPulse * 0.42;
    float reachEnv = smoothstep(0.0, 0.08, radialOut) * (1.0 - smoothstep(maxReach * 0.65, maxReach + 0.25, radialOut));

    // Flicker intensity so bolts crackle organically even in calm passages, roaring during music
    float crackle = 0.55 + 0.45 * noise1d(uFlowTime * 11.0 + fi * 4.7);
    float power = (0.38 + bSpec * 1.15 + uBeatPulse * 0.55) * crackle * reachEnv;

    float coreW = 0.011 + bSpec * 0.012 + uBeatPulse * 0.008;
    float boltCore = exp(-(distMain * distMain) / (coreW * coreW));
    float boltGlow = exp(-distMain / (coreW * 5.5)) * 0.48;

    float forkEnv = smoothstep(forkStart, forkStart + 0.14, radialOut) * (1.0 - smoothstep(maxReach * 0.55, maxReach + 0.1, radialOut));
    float forkCore = exp(-(distFork * distFork) / ((coreW * 0.72) * (coreW * 0.72))) * forkEnv * 0.72;
    float forkGlow = exp(-distFork / (coreW * 3.8)) * forkEnv * 0.28;

    vec3 boltCol = samplePalette(binU * 0.85 + uTime * 0.04 + bSpec * 0.18);
    vec3 whiteCore = vec3(0.94, 0.98, 1.0);
    col += (mix(boltCol, whiteCore, 0.75) * (boltCore + forkCore) + boltCol * (boltGlow + forkGlow)) * power;
  }

  // 3. Ionized beat shock arcs sweeping across the outer field
  float ages[4] = float[4](uShockwaves.x, uShockwaves.y, uShockwaves.z, uShockwaves.w);
  for (int i = 0; i < 4; i++) {
    float age = ages[i];
    if (age < 0.99) {
      float shockWobble = (sin(ang * 5.0 + float(i) * 3.1 + uFlowTime * 3.0) * 0.6 + cos(ang * 11.0 - age * 8.0) * 0.4) * 0.05;
      float ringR = 1.06 + age * 1.55 + shockWobble;
      float dr = (r - ringR) / (0.025 + age * 0.022);
      float fade = (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.05, age);
      col += mix(samplePalette(0.2 + float(i) * 0.25), vec3(0.92, 0.97, 1.0), 0.5)
           * exp(-(dr * dr)) * fade * 0.65;
    }
  }

  // Faint ionized static mist near outer field
  float mist = hash21(floor(gl_FragCoord.xy * 0.5) + floor(uFlowTime * 18.0)) * 0.03 * uTreble;
  col += coronaCol * mist * smoothstep(1.0, 1.5, r);

  col *= sanctuaryMask;
  vec3 mapped = col / (0.64 + col * 0.52);
  float floorMask = smoothstep(0.012, 0.032, max(mapped.r, max(mapped.g, mapped.b)));
  mapped *= floorMask * uBrightness * uOpacity;

  fragColor = vec4(clamp(mapped, 0.0, 1.0), 1.0);
}
`;
