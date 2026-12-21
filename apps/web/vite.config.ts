import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: { enabled: true, type: 'module' },
      manifest: {
        id: '/',
        name: 'SproutScout Home Garden Planner',
        short_name: 'SproutScout',
        description: 'Design, plan, and care for your home garden.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#0e1310',
        background_color: '#0e1310',
        icons: [
          { src: '/icons/sprout-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/sprout-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/sprout-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        importScripts: ['/push-worker.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api(?:\/|$)/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              ['/api/catalog/full', '/api/catalog/index'].includes(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'sproutscout-catalog',
              expiration: { maxEntries: 8, maxAgeSeconds: 604800 },
            },
          },
          {
            urlPattern: ({ request, url }) =>
              request.destination === 'image' && !url.pathname.startsWith('/api/photos/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'sproutscout-images',
              expiration: { maxEntries: 60, maxAgeSeconds: 2592000 },
            },
          },
        ],
      },
    }),
  ],
  root: '../..',
  publicDir: 'apps/web/public',
  server: {
    host: '0.0.0.0',
    proxy: { '/api': 'http://127.0.0.1:3001', '/healthz': 'http://127.0.0.1:3001' },
  },
  build: { manifest: true, outDir: 'apps/web/dist', emptyOutDir: true },
});
