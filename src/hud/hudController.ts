import type { AudioSourceMode } from '../audio/audioEngine';
import type {
  AppPreferences,
  ClockStyle,
  MoodMode,
  VisualizerMode,
} from '../state/preferences';

export interface HudCallbacks {
  onSelectVisualizer: (mode: VisualizerMode) => void;
  onCycleClockStyle: () => void;
  onSelectAudio: (mode: AudioSourceMode) => void;
  onChangeSensitivity: (value: number) => void;
  onCycleMood: () => void;
  onCycleBrightness: () => void;
  onToggleClockFormat: () => void;
  onToggleFullscreen: () => void;
}

export interface HudOptions {
  container: HTMLElement;
  tapTarget: HTMLElement;
  initialPrefs: AppPreferences;
  canTabAudio: boolean;
  canFullscreen: boolean;
  callbacks: HudCallbacks;
}

const AUTO_HIDE_MS = 4000;
const TOAST_MS = 4000;

const VISUALIZER_ORDER: readonly VisualizerMode[] = [
  'border-grain',
  'liquid-vortex',
  'radial-prism',
  'particle-storm',
  'singularity',
  'tesla-arc',
  'cymatics',
  'horizon',
];

const CLOCK_STYLE_LABELS: Record<ClockStyle, string> = {
  float: 'Float',
  'ultra-light': 'Light',
  editorial: 'Editorial',
  'swiss-analog': 'Analog',
  'dot-matrix': 'Matrix',
};

const MOOD_LABELS: Record<MoodMode, string> = {
  auto: 'Auto',
  cyber: 'Cyber',
  solar: 'Solar',
  aurora: 'Aurora',
  ultraviolet: 'UV',
};

export class HudController {
  private readonly container: HTMLElement;
  private readonly tapTarget: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private readonly canFullscreen: boolean;

  private readonly rootEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly onboardingEl: HTMLDivElement;
  private readonly pillEl: HTMLDivElement;
  private readonly sensInput: HTMLInputElement;
  private readonly clockStyleBtn: HTMLButtonElement;
  private readonly moodBtn: HTMLButtonElement;
  private readonly brightBtn: HTMLButtonElement;
  private readonly clockBtn: HTMLButtonElement;
  private readonly liveDot: HTMLSpanElement;

  private hudVisible = false;
  private currentAudioMode: AudioSourceMode = 'idle';
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly onTapTargetClick = (): void => {
    if (this.hudVisible) {
      this.hideHud();
    } else {
      this.showHud();
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;

    if (e.key === 'h' || e.key === 'H' || e.key === ' ') {
      if (e.key === ' ') e.preventDefault();
      if (this.hudVisible) {
        this.hideHud();
      } else {
        this.showHud();
      }
      return;
    }

    if (e.key >= '1' && e.key <= '8') {
      const idx = Number(e.key) - 1;
      const mode = VISUALIZER_ORDER[idx];
      if (mode) {
        this.callbacks.onSelectVisualizer(mode);
      }
      return;
    }

    if (e.key === 'c' || e.key === 'C') {
      this.callbacks.onCycleClockStyle();
      return;
    }

    if (e.key === 'm' || e.key === 'M') {
      this.callbacks.onCycleMood();
      return;
    }

    if ((e.key === 'f' || e.key === 'F') && this.canFullscreen) {
      this.callbacks.onToggleFullscreen();
    }
  };

  constructor(options: HudOptions) {
    this.container = options.container;
    this.tapTarget = options.tapTarget;
    this.callbacks = options.callbacks;
    this.canFullscreen = options.canFullscreen;

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'hud-layer';

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-toast';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');

    this.onboardingEl = document.createElement('div');
    this.onboardingEl.className = 'hud-onboarding is-visible';
    this.onboardingEl.innerHTML = `
      <span class="hud-onboarding-label">Tap to listen</span>
      <button type="button" class="hud-btn hud-btn-accent" data-onboard-audio="mic">Mic</button>
      ${options.canTabAudio ? '<button type="button" class="hud-btn" data-onboard-audio="tab">Tab</button>' : ''}
      <button type="button" class="hud-icon-dismiss" data-onboard-dismiss aria-label="Dismiss">&times;</button>
    `;

    this.pillEl = document.createElement('div');
    this.pillEl.className = 'hud-pill';
    this.pillEl.innerHTML = `
      <div class="hud-row hud-row-viz" role="group" aria-label="Visualizer">
        <button type="button" class="hud-btn" data-viz="border-grain">Border</button>
        <button type="button" class="hud-btn" data-viz="liquid-vortex">Vortex</button>
        <button type="button" class="hud-btn" data-viz="radial-prism">Prism</button>
        <button type="button" class="hud-btn" data-viz="particle-storm">Storm</button>
        <button type="button" class="hud-btn" data-viz="singularity">Singularity</button>
        <button type="button" class="hud-btn" data-viz="tesla-arc">Tesla</button>
        <button type="button" class="hud-btn" data-viz="cymatics">Cymatics</button>
        <button type="button" class="hud-btn" data-viz="horizon">Horizon</button>
      </div>
      <div class="hud-row hud-row-controls">
        <div class="hud-group" role="group" aria-label="Clock Style">
          <span class="hud-mini-label">Clock</span>
          <button type="button" class="hud-btn hud-btn-chip" data-action="clock-style" title="Clock style"></button>
        </div>
        <div class="hud-divider"></div>
        <div class="hud-group" role="group" aria-label="Audio Source">
          <span class="hud-live-dot" aria-hidden="true"></span>
          <button type="button" class="hud-btn" data-audio="mic">Mic</button>
          ${options.canTabAudio ? '<button type="button" class="hud-btn" data-audio="tab">Tab</button>' : ''}
          <button type="button" class="hud-btn" data-audio="idle">Idle</button>
        </div>
        <div class="hud-divider"></div>
        <label class="hud-slider-wrap" title="Audio Sensitivity">
          <span class="hud-mini-label">Gain</span>
          <input type="range" class="hud-slider" min="0.3" max="2.5" step="0.05" value="${options.initialPrefs.sensitivity}" aria-label="Audio sensitivity" />
        </label>
        <div class="hud-divider"></div>
        <div class="hud-group">
          <button type="button" class="hud-btn" data-action="mood" title="Color mood"></button>
          <button type="button" class="hud-btn" data-action="brightness" title="Brightness"></button>
          <button type="button" class="hud-btn" data-action="clock-format" title="Clock format"></button>
          ${options.canFullscreen ? '<button type="button" class="hud-btn" data-action="fullscreen" title="Fullscreen">Full</button>' : ''}
        </div>
      </div>
    `;

    this.sensInput = this.pillEl.querySelector('.hud-slider') as HTMLInputElement;
    this.clockStyleBtn = this.pillEl.querySelector('[data-action="clock-style"]') as HTMLButtonElement;
    this.moodBtn = this.pillEl.querySelector('[data-action="mood"]') as HTMLButtonElement;
    this.brightBtn = this.pillEl.querySelector('[data-action="brightness"]') as HTMLButtonElement;
    this.clockBtn = this.pillEl.querySelector('[data-action="clock-format"]') as HTMLButtonElement;
    this.liveDot = this.pillEl.querySelector('.hud-live-dot') as HTMLSpanElement;

    this.rootEl.append(this.toastEl, this.onboardingEl, this.pillEl);
    this.container.appendChild(this.rootEl);

    this.bindControls();
    this.setPreferences(options.initialPrefs);
    this.setAudioMode('idle');

    this.tapTarget.addEventListener('click', this.onTapTargetClick);
    window.addEventListener('keydown', this.onKeyDown);
  }

  private bindControls(): void {
    this.pillEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.resetAutoHide();
    });
    this.pillEl.addEventListener('pointerdown', () => this.resetAutoHide());

    this.onboardingEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = e.target as HTMLElement;
      const audioBtn = target.closest('[data-onboard-audio]') as HTMLElement | null;
      if (audioBtn) {
        const mode = audioBtn.dataset.onboardAudio as AudioSourceMode;
        this.dismissOnboarding();
        if (mode !== this.currentAudioMode) {
          this.callbacks.onSelectAudio(mode);
        }
        return;
      }
      if (target.closest('[data-onboard-dismiss]')) {
        this.dismissOnboarding();
      }
    });

    this.pillEl.querySelectorAll<HTMLButtonElement>('[data-viz]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSelectVisualizer(btn.dataset.viz as VisualizerMode);
      });
    });

    this.pillEl.querySelectorAll<HTMLButtonElement>('[data-audio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.dismissOnboarding();
        const mode = btn.dataset.audio as AudioSourceMode;
        if (mode === this.currentAudioMode) return;
        this.callbacks.onSelectAudio(mode);
      });
    });

    this.sensInput.addEventListener('input', () => {
      this.resetAutoHide();
      const val = parseFloat(this.sensInput.value);
      if (Number.isFinite(val)) {
        this.callbacks.onChangeSensitivity(val);
      }
    });

    this.clockStyleBtn.addEventListener('click', () => this.callbacks.onCycleClockStyle());
    this.moodBtn.addEventListener('click', () => this.callbacks.onCycleMood());
    this.brightBtn.addEventListener('click', () => this.callbacks.onCycleBrightness());
    this.clockBtn.addEventListener('click', () => this.callbacks.onToggleClockFormat());

    const fsBtn = this.pillEl.querySelector<HTMLButtonElement>('[data-action="fullscreen"]');
    fsBtn?.addEventListener('click', () => this.callbacks.onToggleFullscreen());
  }

  private clearHideTimer(): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private resetAutoHide(): void {
    this.clearHideTimer();
    if (!this.hudVisible) return;
    this.hideTimer = setTimeout(() => this.hideHud(), AUTO_HIDE_MS);
  }

  setPreferences(prefs: AppPreferences): void {
    this.pillEl.querySelectorAll<HTMLButtonElement>('[data-viz]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.viz === prefs.visualizer);
    });
    this.sensInput.value = String(prefs.sensitivity);

    const styleLabel = CLOCK_STYLE_LABELS[prefs.clockStyle] ?? 'Float';
    this.clockStyleBtn.textContent = styleLabel;
    this.clockStyleBtn.setAttribute('aria-label', `Clock style: ${styleLabel}`);

    const moodLabel = MOOD_LABELS[prefs.mood] ?? 'Auto';
    this.moodBtn.textContent = moodLabel;
    this.moodBtn.setAttribute('aria-label', `Color mood: ${moodLabel}`);

    const brightLabel = `${Math.round(prefs.brightness * 100)}%`;
    this.brightBtn.textContent = brightLabel;
    this.brightBtn.setAttribute('aria-label', `Brightness: ${brightLabel}`);

    this.clockBtn.textContent = prefs.clockFormat;
    this.clockBtn.setAttribute('aria-label', `Clock format: ${prefs.clockFormat}`);
  }

  setAudioMode(mode: AudioSourceMode): void {
    this.currentAudioMode = mode;
    this.pillEl.querySelectorAll<HTMLButtonElement>('[data-audio]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.audio === mode);
    });
    this.liveDot.classList.toggle('is-live', mode !== 'idle');
    if (mode !== 'idle') {
      this.dismissOnboarding();
    }
  }

  showHud(): void {
    this.hudVisible = true;
    this.pillEl.classList.add('is-visible');
    this.resetAutoHide();
  }

  hideHud(): void {
    this.hudVisible = false;
    this.pillEl.classList.remove('is-visible');
    this.clearHideTimer();
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastTimer = null;
    }, TOAST_MS);
  }

  dismissOnboarding(): void {
    this.onboardingEl.classList.remove('is-visible');
  }

  dispose(): void {
    this.clearHideTimer();
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.tapTarget.removeEventListener('click', this.onTapTargetClick);
    window.removeEventListener('keydown', this.onKeyDown);
    this.rootEl.remove();
  }
}
