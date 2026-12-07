// The dev renderer: plain HTML pages over the core, for working in a desktop browser (just dev).
// Pages, by URL hash: #/ (my games), #/game/<id>, #/new (open challenges), #/new/create, #/settings. Each returns a function that tears it
// down. The Android app doesn't use any of this.
import { createAccount } from '@core';
import { devPlatform } from './dev-platform.ts';
import { showGamePage } from './pages/game-page.ts';
import { showCreateChallengePage } from './pages/create-challenge-page.ts';
import { showGamesPage } from './pages/games-page.ts';
import { showNewGamePage } from './pages/new-game-page.ts';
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
    } else if (path === '/new') {
      teardown = showNewGamePage(root, account);
    } else if (path === '/new/create') {
      teardown = showCreateChallengePage(root, account);
    } else {
      teardown = showGamesPage(root, account);
    }
  }

  addEventListener('hashchange', showPage);
  showPage();
}
