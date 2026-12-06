import { showGame } from './views/game.ts';
import { showGames } from './views/games.ts';
import { showSettings } from './views/settings.ts';
import { getToken } from './native.ts';

// Screens, by URL hash: #/ (my games), #/game/<id>, #/settings. Each screen returns a function
// that tears it down. The Android app opens #/game/<id> when a notification is tapped.

type Teardown = () => void;

const root = document.querySelector<HTMLElement>('#app');
if (!root) {
  throw new Error('index.html needs a #app element.');
}
const app = root;
let teardown: Teardown | null = null;

function route(): void {
  teardown?.();
  teardown = null;
  app.replaceChildren();

  const hash = location.hash.replace(/^#/, '') || '/';
  const game = /^\/game\/(\d+)$/.exec(hash);
  if (!getToken() || hash === '/settings') {
    teardown = showSettings(app);
  } else if (game?.[1]) {
    teardown = showGame(app, Number(game[1]));
  } else {
    teardown = showGames(app);
  }
}

addEventListener('hashchange', route);
route();
