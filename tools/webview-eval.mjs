// Evaluates JavaScript in the app's WebView over the DevTools protocol and prints the result as
// JSON. tools/device.sh finds the WebView and forwards its socket first: `just device eval '<js>'`.
//
// Usage: node tools/webview-eval.mjs <port> <expression>

import process from 'node:process';

const [port, expression] = process.argv.slice(2);
if (!port || !expression) {
  console.error('Usage: node tools/webview-eval.mjs <port> <expression>');
  process.exit(2);
}

const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
// The app's own page; the WebView has no others, but DevTools can list blank ones.
const page = pages.find(p => p.url.startsWith('https://appassets.androidplatform.net/')) ?? pages[0];
if (!page) {
  console.error('No WebView page to evaluate in. Is a game or the games list open?');
  process.exit(1);
}

const socket = new WebSocket(page.webSocketDebuggerUrl);
const timer = setTimeout(() => {
  console.error('The WebView did not answer within 10 seconds.');
  process.exit(1);
}, 10_000);
socket.onopen = () => {
  socket.send(JSON.stringify({
    id: 1,
    method: 'Runtime.evaluate',
    params: { expression, returnByValue: true, awaitPromise: true },
  }));
};
socket.onmessage = message => {
  const reply = JSON.parse(String(message.data));
  if (reply.id !== 1) {
    return;
  }
  clearTimeout(timer);
  socket.close();
  const { result, exceptionDetails } = reply.result;
  if (exceptionDetails) {
    console.error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    process.exit(1);
  }
  console.log(JSON.stringify(result.value ?? result.description ?? null, null, 1));
};
