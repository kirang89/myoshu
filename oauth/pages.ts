// Build only the public files. Android needs the dot directory and OGS redirects to /oauth.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { sample } from './sample.ts';
import { redirectPage } from './server.ts';

const site = new URL('../dist/pages/', import.meta.url);
const root = new URL('../landing/', import.meta.url);
await build({
  configFile: false,
  root: fileURLToPath(root),
  base: './',
  define: { 'import.meta.env.DEMO': JSON.stringify(sample(Date.now())) },
  build: { outDir: fileURLToPath(site), emptyOutDir: true },
});
for (const file of ['OFL.txt', 'caveat.txt']) {
  copyFileSync(new URL(file, root), new URL(file, site));
}
copyFileSync(new URL('../node_modules/@kiranpg/goban/LICENSE', import.meta.url), new URL('goban-license.txt', site));
mkdirSync(new URL('.well-known/', site));
copyFileSync(new URL('assetlinks.json', import.meta.url), new URL('.well-known/assetlinks.json', site));
// GitHub Pages serves an .html file at its extensionless URL without a trailing slash.
writeFileSync(new URL('oauth.html', site), redirectPage);
