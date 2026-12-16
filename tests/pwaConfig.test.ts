// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { PWA_WORKBOX_GLOB_PATTERNS } from '../vite.config';

describe('PWA offline font precaching config', () => {
  it('includes woff2 fonts in VitePWA workbox.globPatterns', () => {
    expect(PWA_WORKBOX_GLOB_PATTERNS.some((p) => p.includes('woff2'))).toBe(true);
  });
});
