# Aura AOD V3 Design Spec — Centered Clocks, 5 Clock Faces & 8 Living Visualizers

## 1. Intent & Why

Aura AOD V2 made the visualizer audio-reactive and lively on Pixel 10, but on-device testing surfaced two clear improvements:
1. **Horizontal Centering Bug:** When rotated horizontally on Pixel 10 (`viewport-fit=cover`), the asymmetric front camera cutout produces unequal `env(safe-area-inset-left)` / `env(safe-area-inset-right)` values. Applying those asymmetrically to `#clock-root` shifts the clock ~20 px off the true OLED geometric center where `#viz-canvas` anchors its sanctuary, making the clock sit noticeably off-center inside circular and elliptical visualizers.
2. **Deeper Creative Variety:** Users want both multiple distinct Always-On Display clock personalities (beyond C2 Float) and 4 more creative, unmistakable WebGL2 visualizers (8 total) that make the docked phone feel like a bespoke ambient instrument.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Dead-Center Clock Alignment:** Symmetric safe-area padding (`max(left, right)` and `max(top, bottom)`) plus optical digit centering so every clock aligns sub-pixel dead-center with `#viz-canvas`'s `(0.5, 0.5)` sanctuary across both landscape orientations, portrait, and desktop.
- **5 Distinct Offline AOD Clock Faces (`ClockStyle`):**
  1. `float` (**Float** — default, existing C2 StandBy Float in `Fredoka` Bold)
  2. `ultra-light` (**Light** — tall hairline geometric numerals in bundled `Outfit` 200 + centered `THU • DEC 17` caption)
  3. `editorial` (**Editorial** — high-contrast luxury display serif numerals in bundled `Playfair Display` 600 + centered `THU 17` pill above)
  4. `swiss-analog` (**Analog** — pure OLED crisp inline SVG minimal dial with 60 ticks, double 12-o'clock marker, mood-tinted hour/minute hands, smooth continuous sweeping accent second hand, and `17` date window at 3 o'clock)
  5. `dot-matrix` (**Matrix** — pure crisp inline SVG 5×7 circular LED pixel-dot numerals + dot-matrix date readout with soft OLED bloom)
- **Clock-Aware Sanctuary Geometry:** `computeViewportGeometry` adapts `sanctuaryRx` / `sanctuaryRy` for wide digital clocks (elliptical) vs `swiss-analog` (true pixel-space circle around the analog dial) so all 8 visualizers frame the active clock cleanly without overlap.
- **4 Creative New WebGL2 Visualizers (8 total):**
  5. `singularity` (**Singularity**) — Relativistic black hole accretion disk, gravitationally lensed photon ring, Doppler beaming, bent starfield, and beat flares.
  6. `tesla-arc` (**Tesla**) — High-voltage branching plasma lightning arcs crackling outward from an ionized containment corona driven by log-FFT bands and live PCM waveform.
  7. `cymatics` (**Cymatics**) — Chladni standing-wave interference lattices & caustic geometric resonance filigree shifting harmonic modes with bass/mid/treble.
  8. `horizon` (**Horizon**) — 3D-projected glowing wireframe audio-reactive ridge topography scrolling smoothly in perspective depth around the floating clock sanctuary.
- **Compact Two-Row Frosted Glass HUD:**
  - Row 1: All 8 visualizer chips (`Border`, `Vortex`, `Prism`, `Storm`, `Singularity`, `Tesla`, `Cymatics`, `Horizon`).
  - Row 2: `Clock` cycle button (`Float` / `Light` / `Editorial` / `Analog` / `Matrix`), audio status dot + `Mic / Tab / Idle`, `GAIN` slider, `Mood` cycle, `Brightness`, `24h`/`12h`, `Full`.
  - Keyboard shortcuts: `1`–`8` visualizers, `C` clock style, `M` mood, `H`/`Space` HUD toggle, `F` fullscreen.
- **Backward-Compatible Preferences Persistence:** `clockStyle` defaults to `'float'` and persists in `aura-aod.preferences.v1` without breaking V1/V2 saved preferences (preserving `'ferrofluid'` → `'liquid-vortex'` migration).

### Non-Goals
- No third-party runtime UI frameworks, no Butterchurn/MilkDrop preset loader, no network font fetches (100% offline PWA precached).
- No additional ping-pong FBO pairs (the 4 new shaders are all direct shaders; only `liquid-vortex` and `particle-storm` share the existing 2-texture ping-pong FBO pair).

### Anti-Goals
- Never allow any visualizer to bleed brightness over any of the 5 clock faces (including the round `swiss-analog` dial).
- Never regress GLSL ES 3.00 safety (`pow(negative, 2.0)` forbidden; integrated `uFlowTime` / `uSwirlPhase` required instead of multiplying unbounded `uTime` by live audio metrics).
- Never clip or wrap the HUD off-screen on narrow portrait phones (`360px` wide) or `915×412` Pixel 10 landscape.

## 3. Global Constraints

- **Node / Tooling:** Node `v26.15.0` (`/home/sk-32/.nvm/versions/node/v26.15.0/bin`), TypeScript strict mode, Vitest + `jsdom`, Vite + `vite-plugin-pwa`.
- **Fonts & Offline PWA:** Bundle `@fontsource/outfit` (200) and `@fontsource/playfair-display` (600) alongside `@fontsource/fredoka` (700); `workbox.globPatterns` continues precaching all `woff2,woff`.
- **Centering:** `#clock-root` MUST use symmetric `padding-inline: max(env(safe-area-inset-left), env(safe-area-inset-right))` and `padding-block: max(env(safe-area-inset-top), env(safe-area-inset-bottom))`.
- **Visualizers & OLED Safety:** Pure `#000000` background; DPR `<= 2`; soft tonemapping + OLED black floor cutoff; ALL 8 shaders MUST enforce `uSanctuary`, use `uAudioTex` (`128×2` `R8`), `uPalette[4]`, `uBeatPulse`, `uFlowTime`, and avoid `pow(negative, ...)`.
- **Clock Harmony & Burn-In Safety:** All 5 clock styles MUST harmonize live with `MoodClockColors`, preserve `±5px / ±4px` burn-in drift, respect `100% / 65% / 35%` brightness dimming, and display `24h`/`12h` (for digital styles).

## 4. Approaches Considered

1. **Direct WebGL2 shaders for the 4 new visualizers + modular DOM/SVG ClockView (Selected):** Keeps single shared 2-texture ping-pong FBO pair for `liquid-vortex`/`particle-storm`, zero extra GPU memory for the 4 new visualizers, crisp sub-pixel SVG for `swiss-analog` and `dot-matrix`, and tiny bundled WOFF2 fonts for `ultra-light` and `editorial`. Fast, low-power, 100% offline.
2. **Canvas 2D overlay for clocks + feedback FBOs for every new shader (Rejected):** Higher GPU memory bandwidth and battery/thermal cost on docked OLED phones, plus blurrier text compared to native CSS typography and vector SVG.

## 5. What's Left to the Builder

- Exact harmonic coefficients, starfield density, and filament thickness tuning in the 4 new GLSL shaders (verified via headless Chromium WebGL2 screenshots at `915×412 @ 2x DPR` and `412×915 @ 2x DPR` with `0` console errors).
- Exact 5×7 dot-matrix glyph bitmaps for digits `0–9`, `:`, `A–Z`, and space in `src/clock/dotMatrix.ts`.
