import { openNewGameScreen } from '@core';
import type { Account, NewGameView, OpenChallengeEntry } from '@core';
import { confirmButton, h } from '../dom.ts';

/** Open challenges I can accept. Accepting opens the game in place of this page. */
export function showNewGamePage(root: HTMLElement, account: Account): () => void {
  const screen = openNewGameScreen(account);
  const filters = h('p', { class: 'filters' });
  const message = h('p', { class: 'status' });
  const list = h('ul', { class: 'games' });
  root.append(
    h('header', {}, h('a', { href: '#/' }, '‹ Games'), h('h1', {}, 'New game'), h('a', { href: '#/new/create' }, 'Create challenge')),
    filters,
    message,
    list,
  );

  const stop = screen.subscribe((view: NewGameView) => {
    if (view.started !== null) {
      // Replaces this page in the history, so back returns to the games list.
      location.replace(`#/game/${view.started}`);
      return;
    }
    filters.replaceChildren(
      ...view.filters.map(filter => {
        const chip = h('button', { type: 'button', class: filter.on ? 'primary' : '' }, filter.label);
        chip.addEventListener('click', () => screen.dispatch({ type: 'toggle-filter', filter: filter.id }));
        return chip;
      }),
    );
    message.textContent = view.loading ? 'Loading…' : view.message;
    list.replaceChildren(...view.challenges.map(c => challengeRow(c, view.accepting, () => screen.dispatch({ type: 'accept', challengeId: c.challengeId }))));
  });

  return () => {
    stop();
    screen.close();
  };
}

function challengeRow(challenge: OpenChallengeEntry, accepting: number | null, accept: () => void): HTMLLIElement {
  const play = confirmButton(accepting === challenge.challengeId ? 'Starting…' : 'Play', challenge.confirm, accept, true);
  play.disabled = accepting !== null;
  return h(
    'li',
    {},
    h(
      'span',
      { class: 'row' },
      h('span', { class: `stone ${challenge.myColor ?? 'either'}` }),
      h('span', { class: 'who' }, `${challenge.opponent} ${challenge.rank}`, h('small', {}, challenge.details)),
      play,
    ),
  );
}
