import { openGamesScreen } from '@core';
import type { Account, GameListEntry, GamesView } from '@core';
import { h } from '../dom.ts';

const TURN_TEXT = { mine: 'Your move', theirs: 'Their move', scoring: 'Scoring' } as const;

/** My active games, the ones waiting on me first. */
export function showGamesPage(root: HTMLElement, account: Account): () => void {
  const screen = openGamesScreen(account);
  const list = h('ul', { class: 'games' });
  const message = h('p', { class: 'status' });
  const refresh = h('button', { type: 'button', onclick: () => screen.dispatch({ type: 'refresh' }) }, 'Refresh');
  root.append(h('header', {}, h('h1', {}, 'Kimyou'), refresh, h('a', { href: '#/settings' }, 'Settings')), message, list);

  const stop = screen.subscribe((view: GamesView) => {
    message.textContent = view.message;
    refresh.disabled = view.loading;
    list.replaceChildren(...view.games.map(gameRow));
  });

  return () => {
    stop();
    screen.close();
  };
}

function gameRow(game: GameListEntry): HTMLLIElement {
  const details = `${game.size}×${game.size}${game.name ? ` · ${game.name}` : ''}`;
  return h(
    'li',
    { class: game.turn === 'mine' ? 'my-turn' : '' },
    h(
      'a',
      { href: `#/game/${game.gameId}` },
      h('span', { class: `stone ${game.myColor}` }),
      h('span', { class: 'who' }, game.opponent, h('small', {}, details)),
      h('span', { class: 'turn' }, TURN_TEXT[game.turn]),
    ),
  );
}
