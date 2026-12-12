import { defineConfig, fontProviders } from 'astro/config';

import react from '@astrojs/react';
import AstroPWA from '@vite-pwa/astro';

// Served from a sub-path on GitHub Pages (e.g. /moodmaster/); '/' everywhere else.
const base = (process.env.BASE_PATH || '/').replace(/\/?$/, '/');
const site = process.env.SITE_URL || undefined;
// Native Android build (Capacitor): assets ship inside the app, so the
// offline service worker is not needed.
const isNative = process.env.CAPACITOR === '1';

export default defineConfig({
  base,
  site,
  fonts: [
    {
      cssVariable: '--font-inter',
      name: 'Inter',
      provider: fontProviders.google(),
      styles: ['normal'],
      subsets: ['latin'],
      weights: [400, 500],
    },
    {
      cssVariable: '--font-inter-tight',
      name: 'Inter Tight',
      provider: fontProviders.google(),
      styles: ['normal'],
      subsets: ['latin'],
      weights: [600, 700],
    },
    {
      cssVariable: '--font-fraunces',
      name: 'Fraunces',
      provider: fontProviders.google(),
      styles: ['normal'],
      subsets: ['latin'],
      weights: [400, 500, 600],
    },
  ],
  integrations: [
    react(),
    AstroPWA({
      disable: isNative,
      manifest: {
        background_color: '#09090b',
        description: 'Ambient sounds for focus and calm.',
        display: 'standalone',
        icons: [
          ...[72, 128, 144, 152, 192, 256, 512].map(size => ({
            sizes: `${size}x${size}`,
            src: `${base}assets/pwa/${size}.png`,
            type: 'image/png',
          })),
        ],
        name: 'Moodmaster',
        orientation: 'any',
        scope: base,
        short_name: 'Moodmaster',
        start_url: base,
        theme_color: '#09090b',
      },
      registerType: 'prompt',
      workbox: {
        globPatterns: ['**/*'],
        maximumFileSizeToCacheInBytes: Number.MAX_SAFE_INTEGER,
        navigateFallback: base,
      },
    }),
  ],
});
