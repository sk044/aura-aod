export const PARTICLE_STORM_FRAG = `#version 300 es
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
uniform float uDt;
uniform float uBass;
uniform float uMid;
uniform float uTreble;
uniform float uEnergy;
uniform float uBeatPulse;
uniform float uBeatCount;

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
  vec2 uv = vUv;
  vec2 centered = (uv - 0.5) * 2.0; // [-1, 1]
  vec2 sanct = max(uSanctuary, vec2(0.05));
  vec2 p = centered / (sanct * 1.15);

  // Curl-noise orbital advection of previous comet trails around the elliptical clock sanctuary
  float frameScale = clamp(uDt * 60.0, 0.25, 2.5);
  float orbitSpeed = (0.012 + uEnergy * 0.020 + uBeatPulse * 0.016) * frameScale;
  float ca = cos(-orbitSpeed);
  float sa = sin(-orbitSpeed);
  vec2 advP = mat2(ca, -sa, sa, ca) * p;
  // Gentle curl turbulence so streams weave organically like bioluminescent currents
  float ang = atan(p.y, p.x);
  float rad = length(p);
  advP += vec2(
    cos(ang * 3.0 + rad * 2.8 - uTime * 0.9),
    sin(ang * 3.0 - rad * 2.4 + uTime * 0.8)
  ) * (0.0042 + uMid * 0.0075) * frameScale;
  // Subtle outward expansion on kick beats
  advP *= 1.0 - (0.0025 + uBeatPulse * 0.011) * frameScale;

  vec2 prevUv = clamp((advP * (sanct * 1.15)) * 0.5 + 0.5, 0.0, 1.0);

  // Evaluate 36 multi-lane bioluminescent comet heads driven by live log-FFT bins
  vec3 fresh = vec3(0.0);
  float idleDim = mix(0.76, 1.12, smoothstep(0.02, 0.25, uEnergy));

  for (int i = 0; i < 36; i++) {
    float fi = float(i);
    float seedA = hash11(fi * 17.31 + 1.7);
    float seedR = hash11(fi * 31.73 + 5.3);
    float binU = fract(fi / 36.0);
    float sp = texture(uAudioTex, vec2(binU, 0.25)).r;

    float laneDir = mod(fi, 2.0) < 0.5 ? 1.0 : -0.82;
    float baseSpeed = (0.42 + seedA * 0.65) * laneDir;
    float theta = seedA * 6.2831853 + uFlowTime * baseSpeed + sp * 0.32 * laneDir + uBeatCount * 0.08 * laneDir;

    // Elliptical orbital lanes outside sanctuary, breathing outward with frequency energy
    float orbitR = 1.05 + seedR * 0.92 + sp * 0.28 + sin(uTime * 1.3 + fi) * 0.09 + uBeatPulse * 0.10;
    vec2 cometPos = vec2(cos(theta), sin(theta)) * orbitR;

    // Stretched comet head + short trailing ribbon along orbital tangent
    vec2 tangent = normalize(vec2(-sin(theta), cos(theta)) * laneDir);
    vec2 delta = p - cometPos;
    float along = dot(delta, tangent);
    float across = length(delta - tangent * along);
    float tailLen = 0.14 + sp * 0.18 + uEnergy * 0.10;
    float tailT = clamp(-along / tailLen, 0.0, 1.0);
    float inTail = step(along, 0.015) * (1.0 - tailT);

    float d = length(delta);
    float coreSize = 0.020 + sp * 0.024 + uBeatPulse * 0.012;
    float core = exp(-pow(d / coreSize, 2.0));
    float halo = exp(-pow(d / (coreSize * 3.6), 1.5)) * 0.45;
    float tail = exp(-pow(across / (coreSize * (1.15 - tailT * 0.65)), 2.0)) * inTail * inTail * 0.72;

    vec3 cCol = samplePalette(binU + seedR * 0.35 + uTime * 0.04);
    vec3 headCol = mix(cCol, vec3(0.96, 0.98, 1.0), core * 0.62);
    fresh += (headCol * (core + halo) + cCol * tail) * (0.75 + sp * 0.95 + uTreble * 0.28) * idleDim;
  }

  // Strict pure-black elliptical clock sanctuary
  float sanctDist = length(centered / sanct);
  float sanctuaryMask = smoothstep(0.95, 1.28, sanctDist);

  float decay = pow(0.945, uDt * 60.0);
  float inject = 1.0 - pow(1.0 - 0.88, frameScale);
  vec3 prev = texture(uPrevTex, prevUv).rgb * decay;
  vec3 combined = (prev + fresh * inject) * sanctuaryMask;
  combined *= smoothstep(0.004, 0.016, max(combined.r, max(combined.g, combined.b)));

  fragColor = vec4(clamp(combined, 0.0, 1.0), 1.0);
}
`;
