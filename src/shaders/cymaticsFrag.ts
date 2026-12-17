export const CYMATICS_FRAG = `#version 300 es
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

vec3 samplePalette(float u) {
  float s = fract(u) * 4.0;
  int idx = int(floor(s));
  float t = smoothstep(0.0, 1.0, fract(s));
  if (idx == 0) return mix(uPalette[0], uPalette[1], t);
  if (idx == 1) return mix(uPalette[1], uPalette[2], t);
  if (idx == 2) return mix(uPalette[2], uPalette[3], t);
  return mix(uPalette[3], uPalette[0], t);
}

// Standing-wave Chladni plate eigenfunction
float chladniField(vec2 q, float n, float m) {
  const float PI = 3.14159265;
  return cos(n * PI * q.x) * cos(m * PI * q.y) - cos(m * PI * q.x) * cos(n * PI * q.y);
}

void main() {
  vec2 centered = (vUv - 0.5) * 2.0; // [-1, 1]
  vec2 sanct = max(uSanctuary, vec2(0.05));
  vec2 p = centered / sanct;
  float r = length(p);
  float ang = atan(p.y, p.x);

  float sanctuaryMask = smoothstep(0.95, 1.12, r);
  if (sanctuaryMask <= 0.001) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float symU = abs(ang) / 3.14159265;
  float spec = texture(uAudioTex, vec2(symU, 0.25)).r;
  float wave = texture(uAudioTex, vec2(symU, 0.75)).r * 2.0 - 1.0;

  // Aspect-normalized coordinates for crisp symmetric standing-wave geometry
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 q = vec2(centered.x * aspect, centered.y);

  // Smooth slow rotation via integrated uFlowTime so patterns breathe without teleporting
  float rotA = uFlowTime * 0.14;
  float cr = cos(rotA);
  float sr = sin(rotA);
  vec2 qr = mat2(cr, -sr, sr, cr) * q;

  // Radial-polar warp bends the lattice around the clock sanctuary like acoustic nodal filigree
  float radialWave = 1.0 + 0.08 * sin(r * 4.5 - uFlowTime * 1.2 + wave * 1.4);
  vec2 plateCoord = qr * (0.62 + uBass * 0.14) * radialWave;

  // Blend two harmonic Chladni modes modulated smoothly by bass, mid, treble & uFlowTime
  // Keep m >= 6.0 strictly above max(n)=5.0 so n==m==5 degeneracy never washes out the screen
  float morph = 0.5 + 0.5 * sin(uFlowTime * 0.28);
  float f1 = chladniField(plateCoord, 3.0 + floor(mod(uBeatCount * 0.25, 3.0)), 6.0 + uMid * 1.4);
  float f2 = chladniField(plateCoord * 1.18, 4.0 + uTreble * 1.6, 7.0);
  float chladni = mix(f1, f2, morph);

  // Concentric polar mandala resonance rings modulated by 128-bin log-FFT
  float petals = 8.0 + 4.0 * floor(mod(uBeatCount * 0.125, 2.0));
  float mandala = sin(r * (7.2 + uBass * 2.4) - uFlowTime * 1.1 + spec * 1.8)
                + 0.45 * cos(ang * petals + uFlowTime * 0.65)
                + 0.28 * sin(ang * (petals * 0.5) - r * 3.8 + wave * 2.0);

  // Crisp glowing nodal contours (explicit squares avoid any negative pow)
  float lineW1 = 0.14 + uEnergy * 0.09 + spec * 0.08;
  float nodalA = exp(-(chladni * chladni) / (lineW1 * lineW1));
  float lineW2 = 0.24 + uMid * 0.12;
  float nodalB = exp(-(mandala * mandala) / (lineW2 * lineW2));

  // Fine secondary caustic harmonics for stained-glass richness
  float cSin = sin(chladni * 5.0 + mandala * 2.0);
  float caustic = exp(-(cSin * cSin) * 14.0) * (0.28 + spec * 0.55);

  // Crisp inner sanctuary resonance rim
  float dRim = (r - (1.03 + wave * 0.035)) / 0.032;
  float rimGlow = exp(-(dRim * dRim)) * (0.52 + uEnergy * 0.65 + uBeatPulse * 0.45);

  // Soft outer radial vignette so filigree melts cleanly into OLED edges
  float outerEnv = exp(-max(0.0, r - 1.05) * 0.46) * (0.62 + spec * 0.58 + uEnergy * 0.35);

  // Expanding beat shockwave resonance ripples
  float shockGlow = 0.0;
  float ages[4] = float[4](uShockwaves.x, uShockwaves.y, uShockwaves.z, uShockwaves.w);
  for (int i = 0; i < 4; i++) {
    float age = ages[i];
    if (age < 0.99) {
      float ringR = 1.04 + age * 1.60;
      float dr = (r - ringR) / (0.045 + age * 0.035);
      float fade = (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.06, age);
      shockGlow += exp(-(dr * dr)) * fade * (0.65 + 0.35 * cos(ang * petals));
    }
  }

  float palU = symU * 0.6 + r * 0.22 + uTime * 0.035 + chladni * 0.18;
  vec3 colA = samplePalette(palU);
  vec3 colB = samplePalette(palU + 0.34);

  vec3 col = vec3(0.0);
  col += colA * nodalA * (0.68 + spec * 0.62 + uBeatPulse * 0.35) * outerEnv;
  col += colB * nodalB * (0.58 + uMid * 0.55 + uTreble * 0.35) * outerEnv;
  col += mix(colA, vec3(0.95, 0.99, 1.0), 0.52) * caustic * outerEnv;
  col += mix(colA, vec3(0.94, 0.98, 1.0), 0.42) * rimGlow;
  col += mix(colB, vec3(1.0), 0.38) * shockGlow * 0.72;

  col *= sanctuaryMask;
  vec3 mapped = col / (0.66 + col * 0.54);
  float floorMask = smoothstep(0.012, 0.032, max(mapped.r, max(mapped.g, mapped.b)));
  mapped *= floorMask * uBrightness * uOpacity;

  fragColor = vec4(clamp(mapped, 0.0, 1.0), 1.0);
}
`;
