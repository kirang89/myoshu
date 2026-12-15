// myoshu.kirang.in: what the in-app sign-in needs from the web, since OGS redirects only to https.
//
// - /.well-known/assetlinks.json says the app may open this site's links (an Android App Link).
//   That lets Chrome's Auth Tab hand OGS's redirect to the app, and Android open it in the app.
// - /oauth is the redirect URI registered with OGS. The app normally catches the redirect before
//   this page loads. When it can't (a browser without Auth Tab, or a link Android hasn't verified),
//   the page passes the code on to the app through its own scheme, in.kirang.myoshu:/oauth.
//
// The code in the query is useless without the verifier the app kept (PKCE), but the server still
// logs nothing and the page sends no Referer.
//
// Usage: node oauth/server.ts (PORT defaults to 8080). Deployed to Fly: just deploy-oauth.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import process from 'node:process';

// The app's own scheme (OgsOAuth.REDIRECT_SCHEME), which the activity's intent filter takes.
const APP_REDIRECT = 'in.kirang.myoshu:/oauth';

const assetLinks = JSON.stringify(JSON.parse(readFileSync(new URL('assetlinks.json', import.meta.url), 'utf8')));

const forward = `const target = ${JSON.stringify(APP_REDIRECT)} + location.search;
document.getElementById('back').href = target;
if (location.search) location.replace(target);`;

const policy = `default-src 'none'; script-src 'sha256-${createHash('sha256').update(forward).digest('base64')}'; style-src 'unsafe-inline'`;

// Pages can't set custom response headers. Keep the script policy and referrer policy in the HTML too.
export const redirectPage = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Myoshu</title>
<style>body { font: 18px/1.5 system-ui, sans-serif; margin: 3rem 1.5rem; } a { font-weight: 600; }</style>
<p>Signing in to Myoshu…</p>
<p><a id="back" href="${APP_REDIRECT}">Return to Myoshu</a></p>
<script>${forward}</script>
</html>
`;

const pageHeaders = {
  'cache-control': 'no-store',
  'content-security-policy': policy,
  'content-type': 'text/html; charset=utf-8',
  'referrer-policy': 'no-referrer',
};

/** Starts the server on the port (0 for any free one). */
export function startSite(port: number): Promise<Server> {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { allow: 'GET, HEAD' }).end();
    } else if (pathname === '/.well-known/assetlinks.json') {
      // Android's check wants exactly this: 200, application/json, no redirect.
      response.writeHead(200, { 'cache-control': 'max-age=300', 'content-type': 'application/json' }).end(assetLinks);
    } else if (pathname === '/oauth') {
      response.writeHead(200, pageHeaders).end(redirectPage);
    } else {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
    }
  });
  const { promise, resolve } = Promise.withResolvers<Server>();
  server.listen(port, () => resolve(server));
  return promise;
}

if (import.meta.main) {
  const port = Number(process.env['PORT'] ?? 8080);
  await startSite(port);
  console.log(`myoshu.kirang.in's sign-in server on port ${port}`);
  process.on('SIGTERM', () => process.exit(0));
}
