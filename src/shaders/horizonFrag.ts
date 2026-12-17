export const HORIZON_FRAG = `#version 300 es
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

// Smooth audio-sculpted mountain elevation at horizontal x and scrolling depth z
float ridgeHeight(float x, float z, float bass, float mid, float beatPulse) {
  // Symmetric log-FFT spectrum lookup across left and right flanks
  float flank = clamp(abs(x) * 0.82, 0.0, 1.0);
  float spec = texture(uAudioTex, vec2(flank, 0.25)).r;
  float wave = texture(uAudioTex, vec2(flank, 0.75)).r * 2.0 - 1.0;

  // Natural valley dip directly behind center clock so peaks rise dramatically on both flanks
  float valley = smoothstep(0.08, 0.62, abs(x));
  float macro = 0.5 + 0.5 * sin(x * 3.1 + z * 1.45) * cos(x * 1.7 - z * 0.95);
  float detail = 0.5 + 0.5 * sin(x * 7.5 - z * 2.4 + 1.3);
  float peaks = (0.14 + valley * (0.28 + spec * 0.56 + bass * 0.22 + beatPulse * 0.14))
              * (0.45 + 0.55 * macro + 0.22 * detail * (0.4 + mid));
  return peaks + wave * 0.045 * valley;
}

void main() {
  vec2 uv = vUv;
  vec2 centered = (uv - 0.5) * 2.0; // [-1, 1]
  vec2 sanct = max(uSanctuary, vec2(0.05));
  vec2 sp = centered / sanct;
  float r = length(sp);
  float ang = atan(sp.y, sp.x);

  float sanctuaryMask = smoothstep(0.95, 1.08, r);
  if (sanctuaryMask <= 0.001) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float symU = abs(ang) / 3.14159265;
  float specEdge = texture(uAudioTex, vec2(symU, 0.25)).r;

  vec3 col = vec3(0.0);

  // 1. Soft luminous neon horizon glow behind the wireframe peaks
  float horizonY = 0.56;
  float dHorizon = (uv.y - horizonY) / (0.18 + uEnergy * 0.08);
  float horizonGlow = exp(-(dHorizon * dHorizon)) * (0.18 + uBass * 0.26 + uBeatPulse * 0.20);
  col += samplePalette(0.28 + uv.x * 0.35 + uTime * 0.025) * horizonGlow;

  // 2. 14 perspective-projected scrolling audio wireframe mountain ridges (strict front-to-back order)
  const int LAYERS = 14;
  float scroll = uFlowTime * 0.95;
  float scrollIdx = floor(scroll);
  float fracScroll = fract(scroll);
  float occ = 1.0;

  for (int k = 0; k < LAYERS; k++) {
    float fk = float(k);
    // Monotonic front-to-back depth slot in (0, 1] with stable worldZ per ridge
    float slot = (fk + (1.0 - fracScroll)) / float(LAYERS);
    float depth = 0.08 + slot * 0.92;
    float persp = 1.0 / (0.42 + depth * 2.25);

    // Project horizontal coordinate with perspective widening toward viewer
    float wx = centered.x / (0.55 + persp * 0.55);
    float worldZ = (scrollIdx + fk) * 0.68;

    float h = ridgeHeight(wx, worldZ, uBass, uMid, uBeatPulse);
    // Baseline rises smoothly from bottom (0.04) toward horizon (0.56) with depth
    float baseY = mix(0.02, horizonY, pow(depth, 0.62));
    float ridgeY = baseY + h * (0.42 * persp);

    float dy = uv.y - ridgeY;
    float lineW = mix(0.0062, 0.0028, depth);
    float line = exp(-(dy * dy) / (lineW * lineW));
    float underGlow = smoothstep(-0.045 * persp, 0.0, dy) * step(dy, 0.0) * 0.22;

    // Cross-grid vertical perspective meridian ribs along each ridge face
    float ribPhase = abs(fract(wx * 5.0) - 0.5) * 2.0;
    float rib = smoothstep(0.14, 0.0, ribPhase) * smoothstep(-0.075 * persp, 0.0, dy) * step(dy, 0.004) * 0.36;

    float depthFade = smoothstep(0.0, 0.14, slot) * (1.0 - smoothstep(0.78, 1.0, slot));
    vec3 ridgeCol = samplePalette(0.12 + abs(centered.x) * 0.55 + depth * 0.35 + uTime * 0.03);
    vec3 brightRidge = mix(ridgeCol, vec3(0.95, 0.98, 1.0), line * 0.32 * (0.4 + uBeatPulse * 0.6));

    col += brightRidge * (line * (0.85 + uEnergy * 0.55 + uBeatPulse * 0.35) + underGlow + rib) * depthFade * occ;

    // Softly occlude distant ridges behind taller foreground mountains
    if (uv.y < ridgeY) {
      occ *= 0.84;
    }
  }

  // 3. Subtle beat-triggered horizon pulse waves sweeping up the sky/grid
  float ages[4] = float[4](uShockwaves.x, uShockwaves.y, uShockwaves.z, uShockwaves.w);
  for (int i = 0; i < 4; i++) {
    float age = ages[i];
    if (age < 0.99) {
      float ringR = 1.04 + age * 1.45;
      float dr = (r - ringR) / (0.032 + age * 0.025);
      float fade = (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.06, age);
      col += samplePalette(0.45 + float(i) * 0.22 + uTime * 0.04) * exp(-(dr * dr)) * fade * 0.42;
    }
  }

  // 4. Crisp luminous ring cleanly framing the floating pure-black clock sanctuary
  float dHalo = (r - 1.035) / (0.024 + uBeatPulse * 0.012);
  float haloRing = exp(-(dHalo * dHalo)) * (0.72 + specEdge * 0.55 + uBeatPulse * 0.45);
  float dHaloSoft = (r - 1.04) / 0.11;
  float haloMist = exp(-(dHaloSoft * dHaloSoft)) * (0.24 + uEnergy * 0.32);
  vec3 haloCol = samplePalette(symU * 0.75 + uTime * 0.05);
  col += mix(haloCol, vec3(0.96, 0.99, 1.0), haloRing * 0.48) * haloRing + haloCol * haloMist;

  col *= sanctuaryMask;
  vec3 mapped = col / (0.68 + col * 0.52);
  float floorMask = smoothstep(0.012, 0.032, max(mapped.r, max(mapped.g, mapped.b)));
  mapped *= floorMask * uBrightness * uOpacity;

  fragColor = vec4(clamp(mapped, 0.0, 1.0), 1.0);
}
`;
