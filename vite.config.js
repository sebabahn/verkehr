import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    proxy: {
      '/proxy.php': 'http://127.0.0.1:4173',
      '/tile.php': 'http://127.0.0.1:4173'
    }
  },
  build: {
    outDir: 'dist',
    target: 'es2020'
  }
});
