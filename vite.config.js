import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2020'
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      workbox: {
        navigateFallback: 'index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,ico,mp3,json,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /\/proxy\.php(?:\?.*)?$/,
            handler: 'NetworkOnly'
          }
        ]
      }
    })
  ]
});
