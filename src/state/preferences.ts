export type VisualizerMode = 'border-grain' | 'ferrofluid';
export type BrightnessLevel = 1 | 0.65 | 0.35;
export type ClockFormat = '24h' | '12h';

export interface AppPreferences {
  visualizer: VisualizerMode;
  sensitivity: number;
  brightness: BrightnessLevel;
  clockFormat: ClockFormat;
}

export const PREFERENCES_STORAGE_KEY = 'aura-aod.preferences.v1';

export const MIN_SENSITIVITY = 0.3;
export const MAX_SENSITIVITY = 2.5;

export const DEFAULT_PREFERENCES: Readonly<AppPreferences> = Object.freeze({
  visualizer: 'border-grain',
  sensitivity: 1.0,
  brightness: 1,
  clockFormat: '24h',
});

const VALID_VISUALIZERS: ReadonlySet<string> = new Set(['border-grain', 'ferrofluid']);
const VALID_BRIGHTNESS: ReadonlySet<number> = new Set([1, 0.65, 0.35]);
const VALID_CLOCK_FORMATS: ReadonlySet<string> = new Set(['24h', '12h']);

export function sanitizePreferences(raw: unknown): AppPreferences {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;

  const visualizer: VisualizerMode =
    typeof obj.visualizer === 'string' && VALID_VISUALIZERS.has(obj.visualizer)
      ? (obj.visualizer as VisualizerMode)
      : DEFAULT_PREFERENCES.visualizer;

  const rawSens = obj.sensitivity;
  const sensitivity =
    typeof rawSens === 'number' && Number.isFinite(rawSens)
      ? Math.min(MAX_SENSITIVITY, Math.max(MIN_SENSITIVITY, rawSens))
      : DEFAULT_PREFERENCES.sensitivity;

  const rawBright = obj.brightness;
  const brightness: BrightnessLevel =
    typeof rawBright === 'number' && VALID_BRIGHTNESS.has(rawBright)
      ? (rawBright as BrightnessLevel)
      : DEFAULT_PREFERENCES.brightness;

  const clockFormat: ClockFormat =
    typeof obj.clockFormat === 'string' && VALID_CLOCK_FORMATS.has(obj.clockFormat)
      ? (obj.clockFormat as ClockFormat)
      : DEFAULT_PREFERENCES.clockFormat;

  return { visualizer, sensitivity, brightness, clockFormat };
}

function getDefaultStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function loadPreferences(storage?: Pick<Storage, 'getItem'>): AppPreferences {
  const store = storage ?? getDefaultStorage();
  if (!store) return { ...DEFAULT_PREFERENCES };
  try {
    const raw = store.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(
  prefs: AppPreferences,
  storage?: Pick<Storage, 'setItem'>,
): void {
  const store = storage ?? getDefaultStorage();
  if (!store) return;
  try {
    store.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(sanitizePreferences(prefs)));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function nextBrightness(current: BrightnessLevel): BrightnessLevel {
  if (current === 1) return 0.65;
  if (current === 0.65) return 0.35;
  return 1;
}
