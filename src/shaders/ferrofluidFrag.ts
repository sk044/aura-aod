export const FERROFLUID_TRAIL_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPrevTex;
uniform vec2 uResolution;
uniform vec2 uSanctuary;
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uTreble;
uniform float uEnergy;
uniform float uBeatFlux;

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

void main() {
  vec2 uv = vUv;
  vec2 centered = (uv - 0.5) * 2.0; // [-1, 1]
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  bool isLand = aspect >= 1.0;

  // Elliptical orbit kept cleanly outside the C2 Float clock + date pill in both orientations
  vec2 orbitRadius = isLand ? vec2(0.64, 0.68) : vec2(0.84, 0.48);
  vec2 p = centered / orbitRadius;
  float r = length(p);
  float ang = atan(p.y, p.x);

  // Subtle ambient outer magnetic glow
  float auraBand = exp(-pow((r - 1.08) * 2.4, 2.0));
  vec3 fresh = vec3(0.24, 0.12, 0.65) * auraBand * (0.045 + uBass * 0.09);

  // Serene idle floor so Ferrofluid breathes softly even during silence
  float idleAmp = 0.040 + 0.014 * sin(uTime * 0.9);
  float bassAmp = idleAmp + uBass * 0.19 + uBeatFlux * 0.05;
  float midAmp = 0.022 + uMid * 0.10;
  float trebAmp = 0.008 + uTreble * 0.05;

  // 5 layered iridescent liquid-plasma contours
  float scales[5] = float[5](1.24, 1.14, 1.05, 0.97, 0.91);
  float lobes[5]  = float[5](5.0, 6.0, 8.0, 11.0, 7.0);
  float phases[5] = float[5](0.0, 1.25, 2.35, 3.60, 4.85);
  float hues[5]   = float[5](0.58, 0.72, 0.85, 0.53, 0.91);
  float widths[5] = float[5](0.052, 0.034, 0.021, 0.014, 0.009);
  float alphas[5] = float[5](0.28, 0.42, 0.60, 0.78, 0.88);

  float hueShift = fract(uTime * 0.028 + uMid * 0.08);
  float idleDim = mix(0.52, 1.0, smoothstep(0.02, 0.35, uEnergy));

  for (int i = 0; i < 5; i++) {
    float spd = 0.85 + float(i) * 0.18 + uMid * 0.55;
    float w1 = sin(ang * lobes[i] + uTime * spd + phases[i]) * bassAmp;
    float w2 = cos(ang * (lobes[i] - 2.0) - uTime * (spd * 1.15)) * midAmp;
    float w3 = sin(ang * 15.0 + uTime * 3.4 + phases[i]) * trebAmp;
    // Clamp inward contraction so contours expand outward on beats without stabbing into the clock
    float targetR = max(0.88, scales[i] + w1 + w2 + w3);

    float dist = abs(r - targetR);
    float core = exp(-pow(dist / widths[i], 1.75));
    float halo = exp(-pow(dist / (widths[i] * 3.2), 1.4)) * 0.34;

    vec3 col = hsv2rgb(vec3(fract(hues[i] + hueShift), 0.88, 0.98));
    fresh += col * (core + halo) * alphas[i] * idleDim;
  }

  // Radial glowing treble sparks shedding outward into OLED black
  for (int s = 0; s < 16; s++) {
    float fs = float(s);
    float sAng = fract(fs * 0.6180339) * 6.2831853 + uTime * (0.14 + mod(fs, 5.0) * 0.045);
    float cycle = fract(fs * 0.273 + uTime * (0.16 + mod(fs, 3.0) * 0.05));
    float sRad = 0.98 + cycle * (0.55 + uBass * 0.26);
    vec2 sp = vec2(cos(sAng), sin(sAng)) * sRad;
    float dSpark = length(p - sp);
    float glow = exp(-dSpark * dSpark * 2600.0);
    float fade = (1.0 - cycle) * smoothstep(0.0, 0.15, cycle);
    vec3 sCol = hsv2rgb(vec3(fract(0.55 + fs * 0.05 + hueShift), 0.82, 1.0));
    fresh += sCol * glow * fade * (0.28 + uTreble * 0.95) * idleDim;
  }

  // Explicit pure-black elliptical clock sanctuary matching uSanctuary
  float sanctDist = length(centered / max(uSanctuary, vec2(0.05)));
  float sanctuaryMask = smoothstep(0.95, 1.32, sanctDist);
  fresh *= sanctuaryMask;

  // Buttery liquid motion trails via decayed previous framebuffer (also masked out of clock sanctuary)
  vec3 prev = texture(uPrevTex, uv).rgb * 0.82 * sanctuaryMask;
  vec3 combined = max(prev, fresh) + fresh * 0.24;
  // Clean OLED black floor
  combined *= smoothstep(0.008, 0.025, max(combined.r, max(combined.g, combined.b)));

  fragColor = vec4(clamp(combined, 0.0, 1.5), 1.0);
}
`;

export const FERROFLUID_BLIT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform float uBrightness;
uniform float uOpacity;

void main() {
  vec3 raw = texture(uTex, vUv).rgb;
  // Soft tonemap keeps neon plasma lush without clipping to flat white
  vec3 mapped = raw / (0.72 + raw * 0.52);
  vec3 outCol = mapped * uBrightness * uOpacity;
  fragColor = vec4(clamp(outCol, 0.0, 1.0), 1.0);
}
`;
