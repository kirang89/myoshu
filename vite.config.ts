import { defineConfig } from 'vite';

// The web app lives in web/ and builds into dist/. The Android build runs it again with --outDir
// pointing into its generated assets, which the WebView loads through WebViewAssetLoader at
// https://appassets.androidplatform.net/assets/web/.
export default defineConfig({
  root: 'web',
  base: './',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2024',
  },
});
