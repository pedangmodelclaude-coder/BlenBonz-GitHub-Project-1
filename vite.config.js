import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: { outDir: 'dist', target: 'es2019', chunkSizeWarningLimit: 2000, assetsInlineLimit: 0 }
});
