// The dev renderer: plain HTML pages over the core, for working in a desktop browser (just dev).
// Pages, by URL hash: #/ (my games), #/game/<id>, #/new (open challenges), #/new/create, #/profile, #/settings. Each returns a function that tears it
// down. The Android app doesn't use any of this.
import { createAccount } from '@core';
import { devPlatform } from './dev-platform.ts';
import { showGamePage } from './pages/game-page.ts';
import { showCreateChallengePage } from './pages/create-challenge-page.ts';
import { showGamesPage } from './pages/games-page.ts';
import { showNewGamePage } from './pages/new-game-page.ts';
import { showProfilePage } from './pages/profile-page.ts';
import { showSettingsPage } from './pages/settings-page.ts';
import './styles.css';

/**
 * OGS's termination API (the rating history) sends no CORS headers, so in a desktop browser its
 * requests go through the Vite dev server's proxy (vite.config.ts), as the Android app's WebView
 * fetches them itself (CoreHost.kt).
 */
function proxyTerminationApi(): void {
  const direct = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : 'href' in input ? input.href : input.url;
    const prefix = 'https://online-go.com/termination-api/';
    return direct(url.startsWith(prefix) ? `/termination-api/${url.slice(prefix.length)}` : input, init);
  };
}

export function startDevApp(root: HTMLElement): void {
  proxyTerminationApi();
  const platform = devPlatform();
  const account = createAccount(platform);
  // The browser says when the network goes and comes back, as Android tells the native host.
  account.setOnline(navigator.onLine);
  addEventListener('online', () => account.setOnline(true));
  addEventListener('offline', () => account.setOnline(false));
  let teardown: (() => void) | null = null;

  function showPage(): void {
    teardown?.();
    root.replaceChildren();
    const path = location.hash.replace(/^#/, '') || '/';
    const gameId = /^\/game\/(\d+)$/.exec(path)?.[1];
    if (!account.hasToken() || path === '/settings') {
      teardown = showSettingsPage(root, account, platform);
    } else if (gameId) {
      teardown = showGamePage(root, account, Number(gameId));
    } else if (path === '/new') {
      teardown = showNewGamePage(root, account);
    } else if (path === '/profile') {
      teardown = showProfilePage(root, account, platform);
    } else if (path === '/new/create') {
      teardown = showCreateChallengePage(root, account);
    } else {
      teardown = showGamesPage(root, account);
    }
  }

  addEventListener('hashchange', showPage);
  showPage();
}
