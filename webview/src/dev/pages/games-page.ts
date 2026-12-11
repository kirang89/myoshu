import { openGamesScreen } from '@core';
import type { Account, GameListEntry, GamesView, WaitingChallenge } from '@core';
import { confirmButton, h } from '../dom.ts';

const TURN_TEXT = { mine: 'Your move', theirs: 'Their move', scoring: 'Scoring' } as const;

/** My active games, the ones waiting on me first, then my open challenges. */
export function showGamesPage(root: HTMLElement, account: Account): () => void {
  const screen = openGamesScreen(account);
  const list = h('ul', { class: 'games' });
  const waiting = h('ul', { class: 'games' });
  const waitingTitle = h('h2', { class: 'muted' }, 'Waiting for an opponent');
  const message = h('p', { class: 'status' });
  const refresh = h('button', { type: 'button', onclick: () => screen.dispatch({ type: 'refresh' }) }, 'Refresh');
  root.append(
    h('header', {}, h('h1', {}, 'Myoshu'), h('a', { href: '#/new' }, 'New game'), refresh, h('a', { href: '#/profile' }, 'Profile'), h('a', { href: '#/settings' }, 'Settings')),
    message,
    list,
    waitingTitle,
    waiting,
  );

  const stop = screen.subscribe((view: GamesView) => {
    message.textContent = view.message;
    refresh.disabled = view.loading;
    list.replaceChildren(...view.games.map(gameRow));
    waitingTitle.hidden = view.waiting.length === 0;
    waiting.replaceChildren(...view.waiting.map(challenge => waitingRow(challenge, () => screen.dispatch({ type: 'withdraw', challengeId: challenge.challengeId }))));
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

function waitingRow(challenge: WaitingChallenge, withdraw: () => void): HTMLLIElement {
  return h(
    'li',
    {},
    h('span', { class: 'row' }, h('span', { class: 'who' }, challenge.title, h('small', {}, challenge.details)), confirmButton('Withdraw', challenge.withdraw, withdraw)),
  );
}
