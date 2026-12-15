// Build only the public files. Android needs the dot directory and OGS redirects to /oauth.
import { copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { redirectPage } from './server.ts';

const site = new URL('../dist/pages/', import.meta.url);
rmSync(site, { recursive: true, force: true });
cpSync(new URL('../landing/', import.meta.url), site, { recursive: true });
mkdirSync(new URL('.well-known/', site));
copyFileSync(new URL('assetlinks.json', import.meta.url), new URL('.well-known/assetlinks.json', site));
// GitHub Pages serves an .html file at its extensionless URL without a trailing slash.
writeFileSync(new URL('oauth.html', site), redirectPage);
