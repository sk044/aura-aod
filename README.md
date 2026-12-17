# Aura AOD

An installable OLED Always-On Display web app pairing a centered **iOS StandBy "Float"** clock with **4 live WebGL2 music visualizers** driven by a real-time 128-bin log-FFT + PCM waveform engine, snappy beat-onset sync, and dynamic song-driven color moods:

- **Border:** Gemini-style constant grainy border aura at silence; erupts with real log-FFT grainy flames and a glowing live inner PCM waveform ribbon when music plays.
- **Vortex:** MilkDrop-inspired polar-swirl + outward beat-zoom GPU feedback advection emitting glowing liquid ink around the clock sanctuary.
- **Prism:** 120 crisp radial log-FFT prism rays + circular oscilloscope trace launching expanding chromatic beat shockwaves into a radial warp starfield.
- **Storm:** Bioluminescent curl-advected orbital particle streams accelerating into luminous plasma trails on drops and vocal swells.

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

- **Tap anywhere** (or press `Space` / `H` on desktop) to reveal the frosted control pill for 4 seconds.
- Switch between **Border / Vortex / Prism / Storm**, pick **Mic / Tab** *(desktop Chrome/Edge)* **/ Idle**, tune **Gain** (`0.3×–2.5×`), cycle **Color Mood** (`Auto / Cyber / Solar / Aurora / UV`), cycle **Brightness** (`100% / 65% / 35%`), toggle **24h / 12h**, or enter **Fullscreen**.

## Build & Verify

```bash
npm test
npm run typecheck
npm run build
```
