# Aura AOD V2 — Living Visualizers & Audio Engine Overhaul Spec

## 1. Intent & Why

V1 shipped a clean OLED Always-On Display PWA on Pixel 10, but real-device playback revealed two core issues: both visualizers felt **monotonous** and looked **disconnected ("off") while music played**.

Root causes in V1:
1. Shaders only received 4 scalar averages (`bass`, `mid`, `treble`, `energy`) and drew fixed mathematical sine waves rather than reacting to actual spectral peaks or live waveform transients.
2. Double-smoothing (`AnalyserNode.smoothingTimeConstant = 0.78` stacked with a `1.2s` release decay) smeared 120 BPM kicks into sluggish waves, while bass (`20–160 Hz`) missed the `60–280 Hz` punch actually produced by laptop speakers.
3. Visualizers lacked warped frame-to-frame feedback advection (the signature living motion of projectM/MilkDrop) and were locked to a single static color palette.

V2 overhauls the audio pipeline and ships **4 genuinely alive, beat-locked WebGL2 visualizers** plus **dynamic song-driven color moods** that subtly harmonize the centered **C2 iOS StandBy "Float"** clock.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Real-time GPU Audio Texture (`128×2` `R8`):** Upload 128 logarithmically-spaced (octave/Mel) FFT spectrum bins (`45–14,000 Hz`) on Row 0 and 128 live PCM waveform samples on Row 1 every frame so every shader dances directly to vocals, kicks, snares, and hi-hats.
- **Punchy Laptop-Speaker-Tuned Beat Sync:** Re-tune bass to `60–280 Hz`, lower hardware `AnalyserNode` smear (`fftSize = 2048`, `smoothingTimeConstant = 0.45`), add a discrete onset detector (`beatPulse` with ~5ms attack / ~140ms punchy decay and ~180ms cooldown + monotonic `beatCount`), and keep per-bin noise-floor suppression for steady room/fan hum.
- **4 Switchable WebGL2 Visualizers:**
  1. **V2-1 · Border (`border-grain`):** Overhauled Gemini-style grainy border—calm constant grainy glow at silence; erupts with real 128-bin log-FFT grainy flames wrapping all four edges + a live inner PCM waveform ribbon + beat rim flares when music plays.
  2. **V2-2 · Vortex (`liquid-vortex`):** Overhauled Mode A with true MilkDrop-style polar-swirl + outward-zoom GPU feedback advection; live waveform & FFT ring injects glowing liquid ink that punches outward and alternates swirl on beats.
  3. **V2-3 · Prism (`radial-prism`):** 120 crisp radial log-FFT spectrum rays + live circular oscilloscope trace around the clock sanctuary, launching expanding chromatic beat-shockwave rings into a radial warp starfield.
  4. **V2-4 · Storm (`particle-storm`):** Bioluminescent GPU flow-field particle swarm—swirling curl-advected luminous streaks and comet heads orbiting the clock sanctuary, drifting serenely in verses and accelerating on drops.
- **Dynamic Mood Palettes + Harmonized C2 Clock:** Smoothly evolve across 4 jewel-toned OLED palettes (**Cyber Gemini**, **Solar Ember**, **Aurora Mint**, **Electric Ultraviolet**) driven by spectral centroid and beat drops, subtly tinting the C2 Float clock's duotone gradient to match (with an optional `Auto` / manual palette toggle in the HUD — *our call*).
- **Backward-Compatible Preferences:** Existing V1 `localStorage` `'ferrofluid'` preference migrates cleanly to `'liquid-vortex'`.

### Non-Goals (V2)
- Additional clock faces (strictly keeps **C2 StandBy Float**).
- Built-in audio playback, Spotify/Apple Music API integration, album art, or lyrics.
- Custom shader editor, Butterchurn preset packs, or cloud sync.

### Anti-Goals
- **Clock obscuration:** Every mode—including warped feedback trails in Vortex & Storm and rays/shockwaves in Prism—MUST enforce the pure-black elliptical `uSanctuary` mask behind the clock + date pill.
- **Sluggish or jittery visuals:** Beats must hit crisp and immediately without raw unsmoothed noise flicker.
- **120 Hz drift or ghost frames:** Feedback trails must be refresh-rate independent (`pow(decay, dt * 60.0)`) for Pixel 10's 120 Hz OLED, and ping-pong FBOs must clear cleanly when entering a feedback mode so stale frames never flash.
- **Clock illegibility from dark mood tints:** Clock duotone stops must remain bright pastel-jewel luminance regardless of active mood.

---

## 3. Constraints

- **Builds directly on existing V1 codebase** (`/home/sk-32/.gemini/antigravity-cli/scratch/aura-aod`, Vite + TypeScript + WebGL2 + Vitest + PWA + GitHub Pages auto-deploy on `main`).
- **Mobile GPU budget (Pixel 10):** Zero runtime UI frameworks; keep `uAudioTex` tiny (`128×2` `R8` = 256 bytes/frame), DPR capped at `min(devicePixelRatio, 2)`, and shader loops bounded for cool 60–120fps docked operation.
- **Existing V1 guarantees preserved:** Mic DSP disabled (`echoCancellation/noiseSuppression/autoGainControl: false`), desktop Tab audio feature-detected & hidden on mobile, offline `Fredoka` WOFF2 precaching, Screen Wake Lock with `visibilitychange` re-acquire, OLED burn-in Lissajous drift, pure `#000000` background, soft tonemapping (no solid white clipping), WebGL2 context-loss recovery & graceful fallback.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **1. Unified WebGL2 Multi-Shader Pipeline + `128×2` `R8` Audio Texture + Shared Ping-Pong FBOs** | All 4 modes run as GLSL ES 300 es fragment shaders sampling live log-FFT + PCM `uAudioTex`; Vortex & Storm share a 2-texture ping-pong FBO pair; C2 clock tints via CSS custom properties. | Lean ~18–20 kB bundle, 60–120fps on Pixel 10, zero mobile driver transform-feedback quirks; Storm uses curl-advected feedback streaks rather than discrete particle buffers. | **Selected** (user approved) |
| **2. Hybrid Shaders + WebGL2 Transform-Feedback Particles (V2-4)** | Adds separate GPU particle VBO/transform-feedback buffers specifically for V2-4. | Discrete per-particle physics, but high context-restore complexity and occasional mobile driver issues for similar visual payoff. | Rejected |
| **3. Embed Butterchurn (Web MilkDrop Engine)** | Bundles `butterchurn` + MilkDrop presets alongside custom Border mode. | Huge preset library, but +400 KB bundle, breaks pure-black center clock sanctuary, and cannot unify mood-synced clock tinting. | Rejected |

---

## 5. Detailed Design

![V2 Living Visualizer Directions](/home/sk-32/.gemini/antigravity-cli/brain/7e29b11c-27f7-42a6-a688-c0f8a4690701/v2-visualizer-mockups.png)

### 5.1 V2 Audio & Mood Engine (`src/audio/signal.ts`, `src/audio/audioEngine.ts`, `src/audio/mood.ts`)

- **Analyser Setup:** `fftSize = 2048` (1024 linear bins, ~23.4 Hz resolution at 48 kHz so low laptop-speaker bass `60–280 Hz` spans ~10 distinct bins instead of 3), `smoothingTimeConstant = 0.45`.
- **Logarithmic Spectrum Mapping (`128` bins):** Maps `45 Hz → 14,000 Hz` exponentially (`f(i) = 45 * (14000 / 45)^(i / 127)`). Each bin tracks its own steadiness-aware adaptive noise floor (suppressing steady ambient room/fan hum up to `0.45`), normalized by gentle AGC + user sensitivity (`0.3×–2.5×`), with snappy per-bin attack (`tau = 0.008s`) and punchy musical decay (`tau = 0.16s`).
- **Live PCM Waveform (`128` samples):** Downsamples `getByteTimeDomainData` into 128 points centered around `128` (`0.5` normalized), gated smoothly by active energy so silence renders a calm flat line while music draws crisp oscillating waves.
- **Expanded `AudioMetrics`:**
  - `bass` (`60–280 Hz`), `mid` (`280–2500 Hz`), `treble` (`2500–14000 Hz`), `energy` (weighted band energy with ~0.9s silence decay to idle).
  - `beatPulse` (`[0, 1]`): Fires to `1.0` when instant bass+low-mid energy exceeds rolling short-term average by `> 1.32×` and `> 0.12` absolute outside a `180ms` refractory cooldown; decays exponentially with `tau = 0.13s`.
  - `beatCount` (monotonic integer): Increments on each detected beat; drives alternating swirl directions, shockwave spawns, and subtle mood nudges.
  - `spectralCentroid` (`[0, 1]`): Weighted mean log-bin position of active energy (`0` = warm bass-heavy, `1` = bright vocal/synth/hi-hat).
  - `spectrum128`: `Uint8Array(128)` (Row 0 of `uAudioTex`).
  - `waveform128`: `Uint8Array(128)` (Row 1 of `uAudioTex`).
- **Dynamic Mood Engine (`src/audio/mood.ts`):**
  - 4 curated OLED palettes (`0: Cyber Gemini`, `1: Solar Ember`, `2: Aurora Mint`, `3: Electric Ultraviolet`), each supplying 4 shader RGB stops (`c0..c3`) and 2 bright pastel-jewel clock gradient triplets (`hours[3]`, `minutes[3]`).
  - In **`auto`** mode *(default)*: at silence (`isSilent`), smoothly relaxes toward **Cyber Gemini** over ~4s. During music, smoothly evolves `moodPosition` (`[0, 4)` wrapping) using gentle drift + spectral-centroid attraction + small nudges on strong beats.
  - In locked palette mode (`cyber` / `solar` / `aurora` / `ultraviolet` — *our call*, optional HUD cycle): smoothly pins `moodPosition` to that palette.

### 5.2 Four WebGL2 Visualizers (`src/shaders/*`, `src/renderer/*`)

All 4 modes receive:
- `uAudioTex` (`sampler2D`, `128×2` `R8` with `LINEAR` filtering, `CLAMP_TO_EDGE`, updated every frame via `texSubImage2D`).
- `uPalette[4]` (`vec3[4]`, smoothly interpolated live mood RGB stops).
- `uResolution`, `uSanctuary`, `uCornerRadius`, `uTime`, `uDt`, `uBass`, `uMid`, `uTreble`, `uEnergy`, `uBeatPulse`, `uBeatCount`, `uBrightness`, `uOpacity`.
- `uShockwaves` (`vec4` holding normalized ages `0..1` of up to 4 most-recent beat shockwave rings managed by `VisualizerRenderer` whenever `beatCount` increments).

1. **V2-1 · Border (`border-grain`)** — `src/shaders/borderGrainFrag.ts`
   - Preserves V1's rounded-rectangle interior SDF, center sanctuary mask, soft tonemapping, and calm Gemini-Live constant grainy border at silence.
   - Maps symmetric perimeter angle into `uAudioTex` Row 0 (log-FFT) so bass peaks erupt as billowing grainy plumes from bottom/corners, mids ripple along sides, and treble excites bright inward grain sparks.
   - Overlays a glowing live PCM waveform ribbon (`uAudioTex` Row 1) tracing the inner perimeter edge (fading out cleanly during silence) + beat-synced rim flares (`uBeatPulse`).
2. **V2-2 · Vortex (`liquid-vortex`)** — `src/shaders/liquidVortexFrag.ts`
   - Uses the shared ping-pong feedback FBO with **MilkDrop-style warped UV advection**: samples `uPrevTex` at polar-zoomed (`1.0 - (0.012 + uBass * 0.024 + uBeatPulse * 0.025)` outward pull) + curl-swirled coordinates (swirl sign alternates with `uBeatCount`), decayed refresh-rate independently via `pow(0.87, uDt * 60.0)`.
   - Injects a live dual-layer audio waveform + log-FFT ink ring outside `uSanctuary` colored by `uPalette[0..3]`. Enforces `uSanctuary` pure-black mask on both fresh ink and decayed feedback.
3. **V2-3 · Prism (`radial-prism`)** — `src/shaders/radialPrismFrag.ts`
   - Direct fullscreen fragment shader rendering 120 crisp radial log-FFT prism rays (`uAudioTex` Row 0) erupting outward from the elliptical clock sanctuary border across `uPalette[0..3]`.
   - Draws a glowing live circular PCM waveform trace (`uAudioTex` Row 1) hugging inside the ray base (outside `uSanctuary`).
   - Renders expanding chromatic beat-shockwave rings from `uShockwaves` flying outward over a subtle depth-warped starfield accelerated by `uEnergy` & `uBeatPulse`.
4. **V2-4 · Storm (`particle-storm`)** — `src/shaders/particleStormFrag.ts`
   - Uses the shared ping-pong feedback FBO with **curl-noise orbital advection** (rotates and curves previous trails smoothly around the elliptical clock sanctuary, refresh-rate-independent decay `pow(0.90, uDt * 60.0)`).
   - Evaluates layered GPU luminous comet heads orbiting across multi-radius lanes whose orbital speed, radial bloom, and brightness pulse directly with corresponding log-FFT bins (`uAudioTex` Row 0) and `uBeatPulse`, while drifting serenely at idle. Enforces `uSanctuary` pure-black mask.

- **Switching & FBO Hygiene *(our call resolved from builder review)*:**
  - Keeps a **single shared 2-texture ping-pong FBO pair** (minimal VRAM on Pixel 10 at 2× DPR).
  - Switching between a direct mode (`border-grain` / `radial-prism`) and any other mode performs a smooth **350ms overlapping cross-fade**, clearing the ping-pong FBOs to `#000000` right before an incoming feedback mode starts rendering.
  - Switching directly between the two feedback modes (`liquid-vortex` ↔ `particle-storm`) performs a smooth **350ms fade-through-black** (`175ms` fade out → clear shared FBOs to `#000000` → `175ms` fade in) so neither feedback loop corrupts the other and zero ghost frames flash.

### 5.3 Harmonized C2 StandBy Float Clock (`src/clock/clockView.ts`, `src/styles/clock.css`)

- Preserves exact V1 C2 Float layout, self-hosted `Fredoka` Bold, `WED 16` pill, breathing colon, `24h`/`12h`, and `±5px / ±4px` Lissajous burn-in drift.
- Adds `setMoodPalette(clockColors: MoodClockColors)` updating CSS custom properties (`--clock-hr-1/2/3`, `--clock-min-1/2/3`) on `.clock-shell` so the duotone numerals smoothly harmonize with the live music mood while remaining high-luminance pastel-jewel for effortless readability.

### 5.4 Tap-to-Reveal HUD & Preferences (`src/state/preferences.ts`, `src/hud/hudController.ts`, `src/styles/hud.css`)

- `VisualizerMode`: `'border-grain' | 'liquid-vortex' | 'radial-prism' | 'particle-storm'` (legacy `'ferrofluid'` migrates cleanly to `'liquid-vortex'`).
- `MoodMode`: `'auto' | 'cyber' | 'solar' | 'aurora' | 'ultraviolet'` (default `'auto'`, persisted in `localStorage`).
- Compact frosted HUD pill:
  - 4 mode buttons: `Border` | `Vortex` | `Prism` | `Storm`
  - Audio source: `Mic` | `Tab` *(desktop only)* | `Idle` (clicking the already-active source no-ops cleanly)
  - Gain slider (`0.3×–2.5×`)
  - Mood cycle button: `Auto` → `Cyber` → `Solar` → `Aurora` → `UV` → `Auto`
  - Brightness (`100%` / `65%` / `35%`), Clock format (`24h` / `12h`), Fullscreen (`Full`, hidden in standalone PWA)
  - Hidden HUD & onboarding use `visibility: hidden` when closed so hidden buttons aren't tabbable.

---

## 6. What's Left to the Builder

- Exact GLSL noise/curl math constants, shockwave ring thickness/chromatic split tuning, and log-FFT bin smoothing weights.
- Vitest unit/integration tests covering log-FFT mapping, beat-onset detection + cooldown, mood palette interpolation, V1 `'ferrofluid'` preference migration, `uAudioTex` packing, shockwave ring lifecycle, feedback fade-through-black state machine, clock mood CSS variable updates, and 4-mode HUD controls.
- Live headless Chromium WebGL2 verification of all 4 modes before merging to `main` and deploying to GitHub Pages.
