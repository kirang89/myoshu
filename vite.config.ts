import { defineConfig } from 'vite';

// The WebView renderer lives in webview/ and builds into dist/. The Android build runs it again
// with --outDir pointing into its generated assets, which the WebView loads through
// WebViewAssetLoader at https://appassets.androidplatform.net/assets/web/.
export default defineConfig({
  root: 'webview',
  base: './',
  resolve: {
    alias: { '@core': new URL('core/src/index.ts', import.meta.url).pathname },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2024',
  },
});
