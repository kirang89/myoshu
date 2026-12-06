// The dev renderer: plain HTML pages over the core, for working in a desktop browser (just dev).
// Pages, by URL hash: #/ (my games), #/game/<id>, #/settings. Each returns a function that tears it
// down. The Android app doesn't use any of this.
import { createAccount } from '@core';
import { devPlatform } from './dev-platform.ts';
import { showGamePage } from './pages/game-page.ts';
import { showGamesPage } from './pages/games-page.ts';
import { showSettingsPage } from './pages/settings-page.ts';
import './styles.css';

export function startDevApp(root: HTMLElement): void {
  const platform = devPlatform();
  const account = createAccount(platform);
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
    } else {
      teardown = showGamesPage(root, account);
    }
  }

  addEventListener('hashchange', showPage);
  showPage();
}
