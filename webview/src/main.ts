// The WebView renderer's entry point. Pages, by URL hash: #/ (my games), #/game/<id>, #/settings.
// Each page returns a function that tears it down. The Android app opens #/game/<id> when a
// notification is tapped.
import { createAccount } from '@core';
import { showGamePage } from './pages/game-page.ts';
import { showGamesPage } from './pages/games-page.ts';
import { showSettingsPage } from './pages/settings-page.ts';
import { webPlatform } from './platform.ts';

const root = document.querySelector<HTMLElement>('#app');
if (!root) {
  throw new Error('index.html needs a #app element.');
}
const app = root;
const account = createAccount(webPlatform());
let teardown: (() => void) | null = null;

function showPage(): void {
  teardown?.();
  app.replaceChildren();
  const path = location.hash.replace(/^#/, '') || '/';
  const gameId = /^\/game\/(\d+)$/.exec(path)?.[1];
  if (!account.hasToken() || path === '/settings') {
    teardown = showSettingsPage(app, account);
  } else if (gameId) {
    teardown = showGamePage(app, account, Number(gameId));
  } else {
    teardown = showGamesPage(app, account);
  }
}

addEventListener('hashchange', showPage);
showPage();
