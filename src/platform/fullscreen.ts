export function isStandalonePwa(win?: Window): boolean {
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!w) return false;
  const mq = typeof w.matchMedia === 'function' ? w.matchMedia.bind(w) : null;
  if (mq && (mq('(display-mode: fullscreen)').matches || mq('(display-mode: standalone)').matches)) {
    return true;
  }
  const nav = w.navigator as Navigator & { standalone?: boolean };
  return nav?.standalone === true;
}

export function supportsFullscreen(doc?: Document): boolean {
  const d = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!d) return false;
  return Boolean(d.fullscreenEnabled && d.documentElement?.requestFullscreen);
}

export async function toggleFullscreen(doc?: Document): Promise<boolean> {
  const d = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!d) return false;
  try {
    if (d.fullscreenElement) {
      await d.exitFullscreen();
      return false;
    }
    if (d.documentElement?.requestFullscreen) {
      await d.documentElement.requestFullscreen();
      return true;
    }
  } catch {
    // Fullscreen can be blocked by browser policy
  }
  return Boolean(d.fullscreenElement);
}
