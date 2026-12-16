import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';
import basicSsl from '@vitejs/plugin-basic-ssl';

const nodeProcess = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
const useHttps = nodeProcess?.env?.HTTPS === '1';

export const PWA_WORKBOX_GLOB_PATTERNS = ['**/*.{js,css,html,svg,png,woff2,woff}'];

export default defineConfig({
  base: './',
  plugins: [
    ...(useHttps ? [basicSsl()] : []),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon-192.svg', 'icons/icon-512.svg'],
      workbox: {
        globPatterns: PWA_WORKBOX_GLOB_PATTERNS,
      },
      manifest: {
        name: 'Aura AOD',
        short_name: 'Aura',
        description: 'Always-On Display clock with live OLED music visualizers',
        display: 'fullscreen',
        orientation: 'any',
        background_color: '#000000',
        theme_color: '#000000',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'icons/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
          {
            src: 'icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: false,
  },
});
