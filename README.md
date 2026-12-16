# Aura AOD

An installable OLED Always-On Display web app pairing a centered **iOS StandBy "Float"** clock with two custom WebGL2 music visualizers:

- **Border (E1):** Gemini-style constant grainy border aura hugging all four rounded OLED edges during silence and swelling organically inward on music beats.
- **Ferrofluid (A):** Iridescent liquid-plasma contours orbiting the clock sanctuary with smooth motion trails and treble embers.

## Quick Start

```bash
npm install
npm run dev
```

## Testing on Pixel 10 over Wi-Fi (HTTPS)

Browser Microphone capture (`getUserMedia`) and Screen Wake Lock require HTTPS on non-localhost origins. Start Vite with local TLS and LAN binding:

```bash
HTTPS=1 npm run dev -- --host
```

Open the printed `https://<your-laptop-ip>:5173` URL on your Pixel 10, accept the local dev certificate, then tap Chrome's menu → **Add to Home screen** to launch true edge-to-edge fullscreen without a URL bar.

## Controls

- **Tap anywhere** (or press `Space` / `H` on desktop) to reveal the frosted control pill for 4 seconds.
- Switch between **Border** and **Ferrofluid**, pick **Mic** / **Tab** *(desktop Chrome/Edge)* / **Idle**, tune **Gain** (`0.3×–2.5×`), cycle **Brightness** (`100% / 65% / 35%`), toggle **24h / 12h**, or enter **Fullscreen**.

## Build & Verify

```bash
npm test
npm run typecheck
npm run build
```

Deploy the static `dist/` folder to any HTTPS static host (Cloudflare Pages, Netlify, GitHub Pages, Vercel) for instant PWA installability.
