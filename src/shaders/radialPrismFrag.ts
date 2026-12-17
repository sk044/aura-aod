export const RADIAL_PRISM_FRAG = `#version 300 es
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
  // Work directly in elliptical sanctuary coordinates (r = 1.0 sits cleanly outside clock + date pill)
  vec2 p = centered / (sanct * 1.12);
  float r = length(p);
  float ang = atan(p.y, p.x); // -PI..PI

  float sanctDist = length(centered / sanct);
  float sanctuaryMask = smoothstep(0.94, 1.14, sanctDist);
  if (sanctuaryMask <= 0.001) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float normAng = fract((ang / 6.2831853) + 0.75); // 0 at top, symmetric left/right
  float symU = 1.0 - abs(normAng * 2.0 - 1.0);     // 0..1 symmetric around clock
  float spec = texture(uAudioTex, vec2(symU, 0.25)).r;
  float wave = texture(uAudioTex, vec2(symU, 0.75)).r * 2.0 - 1.0;

  vec3 col = vec3(0.0);

  // 1. 120 crisp radial log-FFT prism rays erupting outward from r = 1.0
  float rayCount = 120.0;
  float sector = normAng * rayCount;
  float sectorId = floor(sector);
  float sectorFrac = abs(fract(sector) - 0.5) * 2.0; // 0 at ray spine, 1 at gap
  float binU = 1.0 - abs(((sectorId + 0.5) / rayCount) * 2.0 - 1.0);
  float raySpec = texture(uAudioTex, vec2(binU, 0.25)).r;

  float idleRay = 0.07 + 0.03 * sin(uTime * 1.4 + sectorId * 0.25);
  float rayLen = idleRay + pow(raySpec, 1.12) * (0.72 + uBeatPulse * 0.16);
  float rayMask = smoothstep(0.68, 0.14, sectorFrac);
  float along = (r - 1.02) / max(0.05, rayLen);
  float radialEnv = smoothstep(-0.04, 0.06, along) * (1.0 - smoothstep(0.68, 1.05, along));
  vec3 rayCol = samplePalette(binU * 0.85 + uTime * 0.05 + raySpec * 0.22);
  col += rayCol * rayMask * radialEnv * (0.48 + raySpec * 0.92 + uBeatPulse * 0.28);

  // 2. Crisp glowing circular live PCM oscilloscope rim hugging inside the ray base
  float oscR = 0.98 + wave * 0.075;
  float oscDist = abs(r - oscR);
  float oscGlow = exp(-pow(oscDist / 0.014, 1.7)) * (0.38 + uEnergy * 0.85);
  vec3 oscCol = mix(samplePalette(symU + 0.25 + uTime * 0.06), vec3(0.92, 0.97, 1.0), 0.45);
  col += oscCol * oscGlow;

  // 3. Expanding chromatic beat-shockwave rings (up to 4 simultaneous hits)
  float ages[4] = float[4](uShockwaves.x, uShockwaves.y, uShockwaves.z, uShockwaves.w);
  for (int i = 0; i < 4; i++) {
    float age = ages[i];
    if (age < 0.99) {
      float ringR = 1.04 + age * 1.45;
      float fade = (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.06, age);
      float w = 0.022 + age * 0.025;
      float dr = (r - (ringR + 0.014)) / w;
      float dg = (r - ringR) / w;
      float db = (r - (ringR - 0.014)) / w;
      float rCh = exp(-(dr * dr));
      float gCh = exp(-(dg * dg));
      float bCh = exp(-(db * db));
      vec3 ringBase = samplePalette(0.15 + float(i) * 0.25 + uTime * 0.08);
      col += vec3(rCh * (0.7 + ringBase.r * 0.5), gCh * (0.6 + ringBase.g * 0.6), bCh * (0.7 + ringBase.b * 0.6)) * fade * 0.72;
    }
  }

  // 4. Deep warp starfield streaks streaming smoothly outward via integrated uFlowTime
  float starLane = floor(normAng * 72.0);
  float laneFrac = abs(fract(normAng * 72.0) - 0.5) * 2.0;
  float seed = hash11(starLane * 13.37 + 4.1);
  float travel = fract(seed + uFlowTime * 0.24 * (0.6 + seed * 0.8));
  float starR = 1.06 + travel * 1.55;
  float streakLen = 0.06 + uEnergy * 0.14 + uBeatPulse * 0.08;
  float starMask = smoothstep(0.32, 0.0, laneFrac)
                 * smoothstep(starR - streakLen, starR, r)
                 * (1.0 - smoothstep(starR, starR + 0.025, r));
  float starFade = smoothstep(0.0, 0.18, travel) * (1.0 - travel);
  col += mix(samplePalette(seed + uTime * 0.04), vec3(1.0), 0.45) * starMask * starFade * (0.35 + uTreble * 0.95);

  col *= sanctuaryMask;
  // Soft tonemap + OLED pure black floor
  vec3 mapped = col / (0.66 + col * 0.52);
  float floorMask = smoothstep(0.014, 0.034, max(mapped.r, max(mapped.g, mapped.b)));
  mapped *= floorMask * uBrightness * uOpacity;

  fragColor = vec4(clamp(mapped, 0.0, 1.0), 1.0);
}
`;
