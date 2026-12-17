export const LIQUID_VORTEX_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPrevTex;
uniform sampler2D uAudioTex;
uniform vec3 uPalette[4];
uniform vec2 uResolution;
uniform vec2 uSanctuary;
uniform float uTime;
uniform float uFlowTime;
uniform float uSwirlPhase;
uniform float uDt;
uniform float uBass;
uniform float uMid;
uniform float uTreble;
uniform float uEnergy;
uniform float uBeatPulse;
uniform float uBeatCount;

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
  vec2 uv = vUv;
  vec2 centered = (uv - 0.5) * 2.0; // [-1, 1]
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  bool isLand = aspect >= 1.0;

  // MilkDrop-inspired polar outward-zoom + curl-swirl feedback advection (60Hz-normalized for 120Hz OLED)
  float frameScale = clamp(uDt * 60.0, 0.25, 2.5);
  float swirlSign = mod(uBeatCount, 2.0) < 0.5 ? 1.0 : -1.0;
  float zoomRate = (0.008 + uBass * 0.022 + uBeatPulse * 0.028) * frameScale;
  float rotRate = (0.006 + uMid * 0.016 + uBeatPulse * 0.014) * swirlSign * frameScale;

  vec2 rel = uv - 0.5;
  float cr = cos(rotRate);
  float sr = sin(rotRate);
  vec2 rotRel = mat2(cr, -sr, sr, cr) * rel;
  // Subtle liquid curl warp so trails billow organically like MilkDrop ink
  vec2 curl = vec2(
    sin(uv.y * 9.0 + uTime * 1.4),
    cos(uv.x * 9.0 - uTime * 1.2)
  ) * (0.0018 + uMid * 0.0042) * frameScale;
  vec2 prevUv = clamp(0.5 + rotRel * (1.0 - zoomRate) + curl, 0.0, 1.0);

  // Elliptical emitter ring safely outside the C2 Float clock sanctuary
  vec2 orbitRadius = isLand ? vec2(0.60, 0.65) : vec2(0.82, 0.44);
  vec2 p = centered / orbitRadius;
  float r = length(p);
  float ang = atan(p.y, p.x);

  // Symmetric 128-bin log-FFT + live PCM waveform
  float symU = abs(ang) / 3.14159265;
  float spec = texture(uAudioTex, vec2(symU, 0.25)).r;
  float wave = texture(uAudioTex, vec2(symU, 0.75)).r * 2.0 - 1.0;

  float idleDim = mix(0.45, 1.0, smoothstep(0.02, 0.25, uEnergy));
  vec3 fresh = vec3(0.0);

  // Dual-layer audio-warped liquid ink emitter rings
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float baseR = 0.94 + fi * 0.11;
    float harmonic = sin(ang * (4.0 + fi * 2.0) + uSwirlPhase * (1.1 + fi * 0.35))
                   * (0.045 + uBass * 0.12 + uBeatPulse * 0.07);
    float targetR = max(0.86, baseR + spec * (0.26 - fi * 0.05) + wave * (0.14 - fi * 0.03) + harmonic);
    float dist = abs(r - targetR);
    float w = 0.018 + fi * 0.008 + uBeatPulse * 0.012;
    float core = exp(-pow(dist / w, 1.7));
    float halo = exp(-pow(dist / (w * 3.4), 1.4)) * 0.32;

    float colU = symU * 0.65 + uTime * 0.08 + fi * 0.28 + spec * 0.22;
    vec3 col = samplePalette(colU);
    fresh += col * (core + halo) * (0.58 + spec * 0.55 + uBeatPulse * 0.35) * idleDim;
  }

  // Beat-triggered outward plasma filament bursts (explicit square avoids GLSL pow(negative, 2.0))
  if (uBeatPulse > 0.08) {
    float burstR = 1.02 + (1.0 - uBeatPulse) * 0.52;
    float burstD = (r - burstR) / 0.038;
    float burstRing = exp(-(burstD * burstD)) * uBeatPulse;
    float petal = 0.55 + 0.45 * sin(ang * 8.0 + uBeatCount * 1.7);
    fresh += samplePalette(symU + 0.5 + uFlowTime * 0.12) * burstRing * petal * 0.95;
  }

  // Strict pure-black elliptical clock sanctuary
  float sanctDist = length(centered / max(uSanctuary, vec2(0.05)));
  float sanctuaryMask = smoothstep(0.95, 1.30, sanctDist);

  // Refresh-rate-invariant feedback decay & ink injection (60 Hz and 120 Hz OLED identical)
  float decay = pow(0.80, uDt * 60.0);
  float inject = 1.0 - pow(1.0 - 0.78, frameScale);
  vec3 prev = texture(uPrevTex, prevUv).rgb * decay;
  // Keep trails rich and clean, never bleeding behind the clock
  vec3 combined = (prev + fresh * inject) * sanctuaryMask;
  combined *= smoothstep(0.008, 0.025, max(combined.r, max(combined.g, combined.b)));

  fragColor = vec4(clamp(combined, 0.0, 1.0), 1.0);
}
`;

export const FEEDBACK_BLIT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform float uBrightness;
uniform float uOpacity;

void main() {
  vec3 raw = texture(uTex, vUv).rgb;
  vec3 mapped = raw / (0.68 + raw * 0.46);
  vec3 outCol = mapped * uBrightness * uOpacity;
  fragColor = vec4(clamp(outCol, 0.0, 1.0), 1.0);
}
`;
