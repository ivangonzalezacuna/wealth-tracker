import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: {
    // echarts (about 730 kB) is the deliberate large chunk; the app chunk stays below this.
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: ['index.html', 'privacy.html'],
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/echarts') || id.includes('node_modules/zrender')) {
            return 'echarts';
          }
          if (id.includes('node_modules/idb-keyval') || id.includes('node_modules/sql.js')) {
            return 'vendor';
          }
        },
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: false, // public/manifest.json already exists
      workbox: {
        globPatterns: ['**/*.{js,mjs,wasm,css,html,svg,png,ico,woff2}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
    exclude: ['tests/e2e/**'],
    // The token tests read the real stylesheets as text; Vitest would otherwise blank them.
    css: { include: [/\.css(\?raw)?$/] },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.d.ts', 'src/test-support/**'],
    },
  },
});
