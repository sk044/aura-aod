import '@fontsource/fredoka/700.css';
import '@fontsource/outfit/200.css';
import '@fontsource/playfair-display/600.css';
import './styles/base.css';
import './styles/clock.css';
import './styles/hud.css';

import { AudioEngine, supportsTabAudioCapture } from './audio/audioEngine';
import { MoodEngine } from './audio/mood';
import { ClockView } from './clock/clockView';
import { HudController } from './hud/hudController';
import { isStandalonePwa, supportsFullscreen, toggleFullscreen } from './platform/fullscreen';
import { WakeLockManager } from './platform/wakeLock';
import { VisualizerRenderer } from './renderer/visualizerRenderer';
import {
  loadPreferences,
  nextBrightness,
  nextClockStyle,
  nextMoodMode,
  sanitizePreferences,
  savePreferences,
  type AppPreferences,
} from './state/preferences';

export interface AppController {
  dispose(): void;
}

export function bootstrapApp(rootDoc: Document = document): AppController {
  const canvas = rootDoc.getElementById('viz-canvas') as HTMLCanvasElement | null;
  const clockRoot = rootDoc.getElementById('clock-root');
  const hudRoot = rootDoc.getElementById('hud-root');
  const fallbackRoot = rootDoc.getElementById('fallback-root');

  if (!canvas || !clockRoot || !hudRoot) {
    throw new Error('Aura AOD root elements are missing from the document.');
  }

  let prefs: AppPreferences = loadPreferences();
  const clock = new ClockView(clockRoot, prefs.clockFormat, prefs.brightness, prefs.clockStyle);
  const moodEngine = new MoodEngine(prefs.mood);
  const wakeLock = new WakeLockManager({ doc: rootDoc });

  let renderer: VisualizerRenderer | null = null;
  let pausedForContextLoss = false;

  if (VisualizerRenderer.isSupported(canvas)) {
    try {
      renderer = new VisualizerRenderer({
        canvas,
        initialMode: prefs.visualizer,
        initialBrightness: prefs.brightness,
        initialClockStyle: prefs.clockStyle,
        onContextLost: () => {
          pausedForContextLoss = true;
        },
        onContextRestored: () => {
          pausedForContextLoss = false;
          handleResize();
        },
      });
    } catch {
      renderer = null;
    }
  }

  if (!renderer && fallbackRoot) {
    const notice = rootDoc.createElement('div');
    notice.className = 'fallback-notice';
    notice.textContent = 'WebGL2 unavailable — running OLED clock-only mode.';
    fallbackRoot.replaceChildren(notice);
  }

  let hud: HudController;
  const audio = new AudioEngine({
    onModeChange: (mode) => {
      hud.setAudioMode(mode);
      if (mode !== 'idle') {
        void wakeLock.acquire();
      }
    },
    onError: (msg) => {
      hud.showToast(msg);
    },
  });

  const persist = (): void => {
    savePreferences(prefs);
    hud.setPreferences(prefs);
  };

  hud = new HudController({
    container: hudRoot,
    tapTarget: canvas,
    initialPrefs: prefs,
    canTabAudio: supportsTabAudioCapture(),
    canFullscreen: supportsFullscreen(rootDoc) && !isStandalonePwa(),
    callbacks: {
      onSelectVisualizer: (mode) => {
        prefs = sanitizePreferences({ ...prefs, visualizer: mode });
        renderer?.setMode(prefs.visualizer);
        persist();
      },
      onCycleClockStyle: () => {
        prefs = sanitizePreferences({ ...prefs, clockStyle: nextClockStyle(prefs.clockStyle) });
        clock.setStyle(prefs.clockStyle);
        renderer?.setClockStyle(prefs.clockStyle);
        persist();
      },
      onSelectAudio: (mode) => {
        void wakeLock.acquire();
        if (mode === 'mic') {
          void audio.startMic();
        } else if (mode === 'tab') {
          void audio.startTabAudio();
        } else {
          audio.stop();
        }
      },
      onChangeSensitivity: (value) => {
        prefs = sanitizePreferences({ ...prefs, sensitivity: value });
        persist();
      },
      onCycleMood: () => {
        prefs = sanitizePreferences({ ...prefs, mood: nextMoodMode(prefs.mood) });
        moodEngine.setMode(prefs.mood);
        persist();
      },
      onCycleBrightness: () => {
        prefs = sanitizePreferences({ ...prefs, brightness: nextBrightness(prefs.brightness) });
        renderer?.setBrightness(prefs.brightness);
        clock.setBrightness(prefs.brightness);
        persist();
      },
      onToggleClockFormat: () => {
        const nextFormat = prefs.clockFormat === '24h' ? '12h' : '24h';
        prefs = sanitizePreferences({ ...prefs, clockFormat: nextFormat });
        clock.setFormat(prefs.clockFormat);
        persist();
      },
      onToggleFullscreen: () => {
        void toggleFullscreen(rootDoc);
      },
    },
  });

  const handleResize = (): void => {
    if (!renderer) return;
    const w = window.innerWidth || canvas.clientWidth || 915;
    const h = window.innerHeight || canvas.clientHeight || 412;
    renderer.resize(w, h, window.devicePixelRatio || 1);
  };

  const handleFirstGesture = (): void => {
    if (!wakeLock.active) {
      void wakeLock.acquire();
    }
  };

  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);
  rootDoc.addEventListener('pointerdown', handleFirstGesture, { once: true });
  void wakeLock.acquire();
  handleResize();

  let disposed = false;
  let rafId = 0;
  const startMs = performance.now();
  let lastMs = startMs;

  const tick = (nowMs: number): void => {
    if (disposed) return;
    const dt = Math.min(0.1, Math.max(0.001, (nowMs - lastMs) / 1000));
    lastMs = nowMs;
    const elapsed = (nowMs - startMs) / 1000;

    const metrics = audio.sample(dt, prefs.sensitivity);
    const mood = moodEngine.update(metrics, dt);

    clock.setMoodPalette(mood.clock);
    clock.update(new Date(), elapsed);

    if (renderer && !pausedForContextLoss) {
      renderer.render(elapsed, dt, metrics, mood.shaderStops);
    }

    rafId = window.requestAnimationFrame(tick);
  };

  rafId = window.requestAnimationFrame(tick);

  return {
    dispose(): void {
      if (disposed) return;
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      rootDoc.removeEventListener('pointerdown', handleFirstGesture);
      hud.dispose();
      audio.dispose();
      renderer?.dispose();
      clock.dispose();
      wakeLock.dispose();
    },
  };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const hasMount = document.getElementById('viz-canvas') !== null;
  const isVitest = Boolean((globalThis as { __vitest_worker__?: unknown }).__vitest_worker__);
  if (hasMount && !isVitest) {
    bootstrapApp(document);
  }
}
