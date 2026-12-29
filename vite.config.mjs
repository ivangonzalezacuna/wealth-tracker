import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

function buildCommit() {
  const ref = process.env.COMMIT_REF;
  if (ref) return ref.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: 'pipe' }).toString().trim();
  } catch {
    return 'unknown';
  }
}

export default defineConfig({
  define: {
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    __BUILD_COMMIT__: JSON.stringify(buildCommit()),
  },
  build: {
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
      manifest: false,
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
    // Otherwise Vitest blanks the stylesheets the token tests read.
    css: { include: [/\.css(\?raw)?$/] },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.d.ts', 'src/test-support/**'],
    },
  },
});
