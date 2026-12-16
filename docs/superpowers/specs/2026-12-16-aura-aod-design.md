# Always-On Display Music Visualizer — Design Specification

## 1. Intent & Why

Turn a docked smartphone (primary target: **Google Pixel 10 OLED**, docked horizontally on a desk while music plays from a laptop) — as well as portrait phones, tablets, and desktop monitors — into a calm, distinctive **Always-On Display (AOD) web app**.

The user currently uses **projectM Pro** (MilkDrop-style psychedelic presets) and wants to replace it with a bespoke web experience where:
- A single, unmistakable **center clock** stays effortlessly legible from across the desk or room at all times.
- A **unique, living music visualizer** fills the space around the clock—starting constantly alive even during silence, then swelling and reacting organically when music plays.
- The display looks native on a true-black OLED screen with zero visual clutter while docked.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **One iconic center clock (v1):** **C2 — iOS StandBy "Float"** style (oversized, chunky, soft-rounded duotone numerals with a subtle floating date pill).
- **Two switchable GPU visualizers (v1):**
  - **E1 — Gemini-Style Grainy Border Aura:** Constant, tactile grainy luminous glow hugging all four rounded OLED edges during silence; swells inward in undulating colored grainy plumes when music plays while keeping the center pure black.
  - **A — Gravitational Ferrofluid:** Iridescent multi-layered liquid-plasma contours orbiting the clock in pure black space, stretching on bass kicks and shedding fine glowing sparks on treble hits.
- **Dual audio capture:** Support both **Microphone input** (primary use case: docked Pixel 10 listening to laptop speakers) and **Tab / System Audio capture** (desktop/laptop Chrome/Edge sessions), with graceful fallback to a living idle animation when stopped or silent.
- **Dynamic responsive layout:** Adapts seamlessly across Pixel 10 docked landscape (~20:9), portrait phone, tablet, and desktop 16:9 / ultrawide screens, including live orientation rotation.
- **True AOD & OLED ergonomics:** Pure `#000000` background, Screen Wake Lock, subtle OLED burn-in drift on the clock, tap-to-reveal auto-hiding HUD, and installable PWA for edge-to-edge fullscreen without browser chrome.

### Non-Goals (v1)
- Multiple clock faces or clock font pickers (strictly one clock: C2 StandBy Float).
- Built-in audio player, local MP3 upload, Spotify/Apple Music API integration, album art, or lyrics.
- Discarded visualizer concepts (Chladni, Aurora, MilkDrop Nebula, Border+Ferrofluid Hybrid).
- User accounts, cloud sync, backend servers, or preset sharing.
- Native Android/iOS wrapper apps (web app / PWA only).

### Anti-Goals
- **Unreadable clock:** Visualizer flashes, trails, or glows must never obscure or wash out the centered clock digits.
- **Harsh OLED glare:** Outer edges must stay rich and jewel-toned via soft tonemapping—never clipping to blinding solid white.
- **Jittery raw FFT noise:** Visuals must feel smooth, musical, and fluid—never twitchy or fatiguing over multi-hour desk sessions.
- **Thermal/battery drain:** Must run on GPU shaders at smooth frame rates without pegging the Pixel 10 CPU.
- **Persistent UI chrome:** No permanent buttons, banners, or browser bars visible during docked playback.

---

## 3. Constraints

- **Browser audio permissions & gesture gate:** Web Audio `AudioContext`, `getUserMedia` (mic), and `getDisplayMedia` (tab/system audio) all require an explicit user gesture. Android Chrome does not support `getDisplayMedia` audio sharing; the app must feature-detect support and gracefully hide/disable the Tab Audio button on unsupported mobile browsers while defaulting cleanly to Mic.
- **Mobile microphone audio processing:** Android/Chrome applies aggressive voice DSP (`echoCancellation`, `noiseSuppression`, `autoGainControl`) by default, which actively suppresses music. The mic stream MUST explicitly request `{ echoCancellation: false, noiseSuppression: false, autoGainControl: false }`.
- **Secure Context (HTTPS / localhost):** `getUserMedia` and `navigator.wakeLock` only work in secure contexts. Static deployment over HTTPS (or local HTTPS dev server for testing on the Pixel 10 over LAN) is required.
- **Screen Wake Lock lifecycle:** Wake Lock automatically releases when the tab is backgrounded or locked; the app must listen for `visibilitychange` and automatically re-acquire the lock whenever the tab returns to foreground while active.
- **WebGL2 resilience:** Mobile browsers can reclaim WebGL contexts when backgrounded. The renderer must handle `webglcontextlost` and `webglcontextrestored` cleanly, and fall back gracefully with a clear message if WebGL2 is unavailable.
- **Mobile viewport & safe areas:** Must use `100dvh` / `100vw`, respect `viewport-fit=cover` and `env(safe-area-inset-*)`, and dynamically recompute canvas DPR and border aspect geometry on resize/orientation changes.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **1. Vite + TypeScript + Custom WebGL2 Shaders (GLSL) + Native DOM Clock/HUD + PWA** | GPU fragment shaders power both E1 and A; crisp HTML/CSS renders the C2 Float clock and hidden HUD; installable PWA gives true edge-to-edge fullscreen on Pixel 10. | Requires careful GLSL shader authoring and context-loss handling, but runs E1's per-pixel tactile grain at 60–120fps with minimal CPU heat and tiny bundle size. | **Selected** (user approved) |
| **2. Vite + React + Three.js** | React manages HUD/clock state; Three.js manages shader quads and post-processing. | Good for large multi-screen apps, but adds ~200 KB runtime overhead for a single-screen AOD that still needs custom 2D shaders underneath. | Rejected |
| **3. Pure HTML5 Canvas 2D (No WebGL)** | 2D canvas strokes/gradients with tiled noise overlays. | Simplest to write for Ferrofluid, but cannot render E1's crisp non-repeating per-pixel grainy border at full Pixel 10 resolution without visibly tiled static grain or high CPU heat. | Rejected |

---

## 5. Detailed Design

### 5.1 Visualizer Engine (WebGL2)

Both visualizers render onto a single fullscreen `<canvas>` backed by WebGL2, capped at `min(window.devicePixelRatio, 2)` for sharpness without wasted fill-rate, with pure `#000000` OLED clear color.

#### Mode 1 (Default — *our call*): **E1 — Gemini-Style Grainy Border Aura** *(user selected)*
![E1 Gemini-Style Grainy Border Aura reference](/home/sk-32/.gemini/antigravity-cli/brain/7e29b11c-27f7-42a6-a688-c0f8a4690701/mockup-e1-border-grain.png)

- **Geometry:** Computes exact signed distance inward from a rounded-rectangle screen perimeter SDF whose corner radius scales dynamically with the screen shape (more rounded on phone portrait/landscape viewports, subtler on desktop).
- **Center Sanctuary Mask:** Smooth elliptical dark mask guaranteeing pure `#000000` behind the C2 Float clock regardless of beat intensity or aspect ratio.
- **Idle / Silence State *(user decided)*:** Constantly alive—renders a calm, slowly breathing cool cobalt/cyan/indigo grainy glow hugging ~10–13% inward from all four borders.
- **Music-Reactive State:**
  - **Bass (20–160 Hz):** Pushes organic multi-harmonic plumes smoothly inward from all four edges (up to ~26–30% inward outside the center sanctuary).
  - **Mids (160–2000 Hz):** Drives perimeter color flow speed and spectral richness across the Gemini palette (cobalt `#2a8aff` → cyan `#18c6e8` → electric indigo `#4462f8` → neural violet `#8a4cf5` → magenta accents `#c648c4`).
  - **Treble (2–12 kHz):** Excites sparkling animated micro-grain shimmer along the falloff transition into pure black.
- **Tactile Grain & Tonemapping:** Multi-scale animated stochastic grain/dither dissolves the inner edge of the glow into fine sparkling colored grains against `#000000`. Soft asymptotic tonemapping prevents outer borders from ever blowing out to harsh white.

#### Mode 2: **A — Gravitational Ferrofluid** *(user selected)*
![A Gravitational Ferrofluid reference](/home/sk-32/.gemini/antigravity-cli/brain/7e29b11c-27f7-42a6-a688-c0f8a4690701/mockup-a-ferrofluid.png)

- **Geometry:** Multi-layered iridescent liquid-plasma closed contours orbiting the center clock sanctuary on `#000000`, using a ping-pong framebuffer (or multi-layer additive shader evaluation) for buttery organic motion trails.
- **Idle / Silence State *(our call)*:** Slow, serene breathing orbit of deep sapphire/violet contours at reduced amplitude so it still feels alive when music pauses.
- **Music-Reactive State:**
  - **Bass:** Expands contour radii and drives primary organic magnetic lobes outward.
  - **Mids:** Animates secondary harmonic counter-waves and shifts iridescent cyan/violet/magenta hues.
  - **Treble:** Sheds fine luminous micro-sparks/embers radially outward into the black surround.

#### Mode Switching & Global Dimming *(our call)*
- Switching between **E1** and **A** performs a smooth ~350ms cross-fade so there is no abrupt jump.
- Global brightness/dim multiplier (`uBrightness` uniform + subtle clock opacity scaling) supports **100% (Day)**, **65% (Desk)**, and **35% (Night)** presets for dark-room comfort.

---

### 5.2 Center Clock: **C2 — iOS StandBy "Float"** *(user selected)*
*(Top-right C2 style from the iOS clock sheet)*
![C2 iOS StandBy Float clock reference](/home/sk-32/.gemini/antigravity-cli/brain/7e29b11c-27f7-42a6-a688-c0f8a4690701/mockup-clocks-ios.png)

- **Typography:** Chunky, soft-rounded geometric numerals (self-hosted `Fredoka` Bold WOFF2 bundled locally so the PWA works 100% offline with zero web-font flash; `font-variant-numeric: tabular-nums`).
- **Color & Depth:** Soft duotone gradient numerals—cool icy sky-blue gradient on hours (`#e0f4ff → #7dd3fc → #60a5fa`), warm lavender-violet gradient on minutes (`#f3e8ff → #c084fc → #e879f9`), and a muted translucent colon (`:`) that softly breathes in opacity with each passing second (never a harsh hard blink).
- **Date Pill:** Compact frosted-glass pill (`WED 16`) anchored cleanly at the top-right shoulder of the clock digits; adapts gracefully in narrow portrait viewports so it never overlaps the border glow.
- **Dynamic Scaling:** Fluidly scales with viewport dimensions so it fills the center sanctuary generously in Pixel 10 docked landscape, portrait, and laptop 16:9 without colliding with the E1 border glow or A ferrofluid ring.
- **Time Format *(our call)*:** Defaults to 24-hour format with a `12h / 24h` toggle inside the tap-to-reveal HUD. In 12h mode, AM/PM is omitted (matching iOS StandBy Float).
- **OLED Burn-In Protection *(user approved)*:** Continuously shifts the clock container along a slow, smooth Lissajous path (±5px horizontal, ±4px vertical over ~10 minutes) using GPU `transform: translate3d(...)`.

---

### 5.3 Audio Engine (`AudioEngine`) *(user selected both sources)*

- **Pipeline:** `MediaStreamAudioSourceNode` → `AnalyserNode` (`fftSize = 1024`, `smoothingTimeConstant = 0.78`) → per-frame frequency band extractor feeding normalized smoothed values (`bass`, `mid`, `treble`, `energy`, `beatFlux`) to the active shader.
- **Source 1 — Microphone:**
  - `navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })`.
  - Primary path for docked Pixel 10 listening to laptop speakers.
- **Source 2 — Tab / System Audio Capture:**
  - `navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })` (desktop Chrome/Edge).
  - Extracts only the audio track; if the user forgets to check "Share audio" in the picker, displays a clear inline toast and stops cleanly.
  - Listens for `track.onended` (when clicking Chrome's "Stop sharing" bar) to transition smoothly back to Idle state.
- **Signal Conditioning *(our call)*:**
  - **Adaptive Gain & Noise Floor:** Tracks a slow rolling noise floor (so room hum or laptop fans don't trigger false pulses) and gentle auto-leveling so both quiet late-night speakers and loud volume look expressive.
  - **User Sensitivity Multiplier:** `0.3×` to `2.5×` slider in HUD (default `1.0×`).
  - **Graceful Silence Decay:** When signal stays below noise floor for ~1.2s, energy smoothly decays to `0.0` so the visualizer settles into its calm constant idle state.

---

### 5.4 Controls, Tap-to-Reveal HUD & AOD Behavior *(user approved)*

- **Running Screen:** Completely clean—zero persistent UI chrome.
- **First-Visit Prompt *(our call)*:** On initial load before audio starts in a session, shows a quiet translucent pill near the bottom (`Tap to listen · Mic`, plus `Tab` on desktop) that activates or dismisses with one tap.
- **Tap-to-Reveal HUD:**
  - Tapping/clicking anywhere on the canvas fades in a compact frosted-dark floating pill at the bottom for **4 seconds** (resets while interacting; tapping outside hides immediately; `Space` or `H` also toggles on desktop).
  - **Controls inside the pill:**
    1. **Visualizer Toggle:** `Border` (E1) | `Ferrofluid` (A)
    2. **Audio Source:** `Mic` | `Tab` *(desktop only)* | `Idle` (with live status dot when actively listening)
    3. **Sensitivity Slider:** Compact range control (`0.3×–2.5×`)
    4. **Brightness Cycle:** `100%` / `65%` / `35%`
    5. **Clock Format:** `24h` / `12h`
    6. **Fullscreen Button:** Toggles browser Fullscreen API (auto-hidden when already running as an installed standalone PWA)
- **Error Handling *(our call)*:** Permission denials, missing mic, or unshared tab audio show a brief non-blocking dark toast for 4 seconds while keeping the display smoothly running in Idle mode.
- **Persistence *(our call)*:** Saves visualizer mode, sensitivity, brightness preset, and 12h/24h preference to `localStorage`.
- **PWA Packaging *(our call)*:** Includes `manifest.webmanifest` (`display: "fullscreen"`, `theme_color: "#000000"`, `background_color: "#000000"`, `orientation: "any"`), crisp icons, and an offline Service Worker so the user can tap **"Add to Home Screen"** on Pixel 10 for true edge-to-edge AOD launch.

---

## 6. What's Left to the Builder

- Exact project directory layout (new Vite + TypeScript project under `/home/sk-32/.gemini/antigravity-cli/scratch/aura-aod`) and module boundaries (`audio/`, `renderer/`, `shaders/`, `clock/`, `hud/`, `platform/`).
- Exact GLSL noise/hash implementations, ping-pong FBO setup for Ferrofluid trails, and FFT frequency cutoffs / attack-release smoothing constants.
- Automated test suite setup (Vitest unit tests for audio math, adaptive noise-floor/AGC, silence decay, clock formatting, burn-in Lissajous math, preferences persistence, and browser capability detection) plus headless visual verification.
- Exact HUD SVG icons, CSS micro-transitions, and PWA icon artwork.
- Local HTTPS dev setup (so Mic + Wake Lock can be tested over Wi-Fi on Pixel 10) alongside clean static build output for deployment.
