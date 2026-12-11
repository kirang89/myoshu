// Signs in to OGS in this computer's browser and hands the tokens to the debug app over adb:
// `just login`. The app can sign itself in (an Auth Tab, redirecting to myoshu.kirang.in); this
// does it from the computer, without touching the phone, through a redirect to this computer.
//
// Usage: node tools/ogs-login.ts <client id> <adb>

import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import process from 'node:process';

const PORT = 8765;
// Registered with the OAuth application on OGS; it must match exactly.
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const OGS = 'https://online-go.com';
const ACTIVITY = 'in.kirang.myoshu/myoshu.app.MainActivity';
const TIMEOUT_MS = 5 * 60 * 1000;

const [clientId, adb] = process.argv.slice(2);
if (!clientId || !adb) {
  console.error('Set myoshu.ogsClientId in ~/.gradle/gradle.properties first (see CONTRIBUTING.md, OGS sign-in).');
  process.exit(1);
}

const verifier = randomBytes(32).toString('base64url');
const state = randomBytes(16).toString('base64url');
const authorize = new URL(`${OGS}/oauth2/authorize/`);
authorize.search = new URLSearchParams({
  client_id: clientId,
  code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  code_challenge_method: 'S256',
  redirect_uri: REDIRECT_URI,
  response_type: 'code',
  scope: 'read write',
  state,
}).toString();

const code = await waitForCode();
const tokens = await exchange(code);

// The debug app takes these extras (myoshu.app.MainActivity); release builds ignore them.
execFileSync(adb, [
  'shell',
  'am',
  'start',
  '-n',
  ACTIVITY,
  '--es',
  'myoshu.debug.access',
  tokens.access_token,
  '--es',
  'myoshu.debug.refresh',
  tokens.refresh_token,
  '--el',
  'myoshu.debug.expires_in',
  String(tokens.expires_in),
]);
console.log('Signed in. The tokens went to the app on the connected device.');

/** Opens OGS's sign-in page and waits for it to redirect back here with a code. */
function waitForCode(): Promise<string> {
  const { promise, reject, resolve } = Promise.withResolvers<string>();
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', REDIRECT_URI);
    if (url.pathname !== '/callback') {
      response.writeHead(404).end();
      return;
    }
    const error = url.searchParams.get('error');
    const received = url.searchParams.get('code');
    const ok = !error && received && url.searchParams.get('state') === state;
    response
      .writeHead(ok ? 200 : 400, { 'content-type': 'text/plain; charset=utf-8' })
      .end(ok ? 'Signed in to Myoshu. You can close this tab.' : `Sign-in failed: ${error ?? 'unexpected answer'}.`);
    server.close();
    if (ok) {
      resolve(received);
    } else {
      reject(new Error(`OGS didn't sign in: ${error ?? 'the answer was missing the code or state'}`));
    }
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log('Opening OGS in the browser. If it does not open, visit:\n' + authorize.toString());
    execFileSync('open', [authorize.toString()]);
  });
  setTimeout(() => {
    server.close();
    reject(new Error('Gave up waiting for OGS after 5 minutes.'));
  }, TIMEOUT_MS).unref();
  return promise;
}

type TokenAnswer = { access_token: string; expires_in: number; refresh_token: string };

async function exchange(received: string): Promise<TokenAnswer> {
  const response = await fetch(`${OGS}/oauth2/token/`, {
    body: new URLSearchParams({
      client_id: clientId,
      code: received,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: REDIRECT_URI,
    }),
    method: 'POST',
  });
  if (!response.ok) {
    throw new Error(`OGS refused the code (${response.status}): ${await response.text()}`);
  }
  return (await response.json()) as TokenAnswer;
}
