import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { startSite } from './server.ts';

let base = '';
let close: () => void = () => {};

before(async () => {
  const server = await startSite(0);
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
  close = () => server.close();
});
after(() => close());

test('assetlinks.json lets the app handle the site’s links', async () => {
  const response = await fetch(`${base}/.well-known/assetlinks.json`, { redirect: 'manual' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/json');
  const [statement] = (await response.json()) as [{ relation: Array<string>; target: { package_name: string; sha256_cert_fingerprints: Array<string> } }];
  assert.deepEqual(statement.relation, ['delegate_permission/common.handle_all_urls']);
  assert.equal(statement.target.package_name, 'in.kirang.myoshu');
  for (const fingerprint of statement.target.sha256_cert_fingerprints) {
    assert.match(fingerprint, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  }
});

test('the redirect page passes the query on to the app’s scheme, and keeps it to itself', async () => {
  const response = await fetch(`${base}/oauth?code=abc&state=xyz`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  const html = await response.text();
  assert.match(html, /"in\.kirang\.myoshu:\/oauth" \+ location\.search/);
  // The query is read in the browser, never written into the page.
  assert.doesNotMatch(html, /abc|xyz/);
  // The script runs only if the policy's hash is of exactly what's in the page.
  const script = /<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? '';
  const hash = createHash('sha256').update(script).digest('base64');
  assert.ok(response.headers.get('content-security-policy')?.includes(`script-src 'sha256-${hash}'`));
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${response.headers.get('content-security-policy')}">`));
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
});

test('anything else is not found', async () => {
  assert.equal((await fetch(`${base}/`)).status, 404);
  assert.equal((await fetch(`${base}/oauth/extra`)).status, 404);
  assert.equal((await fetch(`${base}/oauth`, { method: 'POST' })).status, 405);
});
