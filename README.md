# Aura AOD

An installable OLED Always-On Display web app pairing **5 mood-harmonized AOD clock faces** with **8 live WebGL2 music visualizers** driven by a real-time 128-bin log-FFT + PCM waveform engine, snappy beat-onset sync, and dynamic song-driven color moods.

### 5 Offline Clock Faces
- **Float:** Bold rounded iOS StandBy-style numerals (`Fredoka`) with floating date pill.
- **Light:** Hairline tall geometric minimalism (`Outfit 200`) with centered `THU • DEC 17` caption.
- **Editorial:** High-contrast luxury display serif (`Playfair Display 600`) with centered date pill above.
- **Analog:** Pure-black minimalist Swiss SVG dial with mood-tinted hands, smooth sweeping second hand, and `17` date window (automatically switches visualizers to a true circular sanctuary).
- **Matrix:** Crisp 5×7 circular LED dot-matrix SVG display with soft OLED bloom.

### 8 Live WebGL2 Visualizers
- **Border:** Gemini-style constant grainy border aura at silence; erupts with real log-FFT grainy flames and a glowing inner PCM waveform ribbon during music.
- **Vortex:** MilkDrop-inspired polar-swirl + outward beat-zoom GPU feedback advection emitting glowing liquid ink around the clock sanctuary.
- **Prism:** 120 crisp radial log-FFT prism rays + circular oscilloscope trace launching expanding chromatic beat shockwaves into a radial warp starfield.
- **Storm:** Bioluminescent curl-advected orbital comet streams accelerating into luminous plasma trails on drops and vocal swells.
- **Singularity:** Interstellar-style relativistic black hole accretion disk, gravitationally lensed photon ring, Doppler beaming, and beat flares.
- **Tesla:** High-voltage branching plasma lightning bolts arcing outward from an ionized corona driven by live FFT bands and PCM waveform current.
- **Cymatics:** Standing-wave Chladni interference lattices and luminous caustic geometric filigree shifting harmonic modes with the music.
- **Horizon:** 3D-projected glowing wireframe audio-reactive mountain topography scrolling smoothly in perspective depth around the floating clock.

## Quick Start

```bash
npm install
npm run dev
```

## Testing on Pixel 10 over Wi-Fi (HTTPS)

Browser Microphone capture (`getUserMedia`) and Screen Wake Lock require HTTPS on non-localhost origins:

```bash
HTTPS=1 npm run dev -- --host
```

Open the printed `https://<your-laptop-ip>:5173` URL on your Pixel 10 (or use the hosted GitHub Pages PWA), then tap Chrome's menu → **Add to Home screen** for true edge-to-edge fullscreen without a browser bar.

## Controls

- **Tap anywhere** (or press `Space` / `H` on desktop) to reveal the compact two-row frosted control pill for 4 seconds.
- **Row 1:** Switch between **Border / Vortex / Prism / Storm / Singularity / Tesla / Cymatics / Horizon** (desktop keys `1`–`8`).
- **Row 2:** Cycle **Clock** (`Float / Light / Editorial / Analog / Matrix`, key `C`), pick **Mic / Tab** *(desktop Chrome/Edge)* **/ Idle**, tune **Gain** (`0.3×–2.5×`), cycle **Color Mood** (`Auto / Cyber / Solar / Aurora / UV`, key `M`), cycle **Brightness** (`100% / 65% / 35%`), toggle **24h / 12h**, or enter **Fullscreen** (key `F`).

## Build & Verify

```bash
npm test
npm run typecheck
npm run build
```
