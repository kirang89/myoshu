import { h } from '../dom.ts';
import { connect, fetchActiveGames, phaseOf, playerToMove } from '../ogs.ts';
import type { ActiveGame, Player } from '../ogs.ts';

/** My active games, the ones waiting on me first. The socket's active_game events keep it current. */
export function showGames(root: HTMLElement): () => void {
  const list = h('ul', { class: 'games' });
  const status = h('p', { class: 'status' }, 'Loading…');
  const refresh = h('button', { type: 'button' }, 'Refresh');
  root.append(h('header', {}, h('h1', {}, 'Kimyou'), refresh, h('a', { href: '#/settings' }, 'Settings')), status, list);

  const games = new Map<number, ActiveGame>();
  let me: Player | null = null;
  let stopped = false;

  function render(): void {
    if (!me) {
      return;
    }
    const myId = me.id;
    const sorted = [...games.values()].toSorted((a, b) => Number(playerToMove(b) === myId) - Number(playerToMove(a) === myId));
    list.replaceChildren(...sorted.map(game => row(game, myId)));
    status.textContent = sorted.length === 0 ? 'No active games.' : '';
  }

  async function load(): Promise<void> {
    status.textContent = 'Loading…';
    try {
      const session = await connect();
      me = session.me;
      const active = await fetchActiveGames();
      if (stopped) {
        return;
      }
      games.clear();
      for (const game of active) {
        games.set(game.id, game);
      }
      render();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    }
  }

  const onActiveGame = (game: ActiveGame): void => {
    if (phaseOf(game) === 'finished') {
      games.delete(game.id);
    } else {
      games.set(game.id, { ...games.get(game.id), ...game });
    }
    render();
  };

  refresh.addEventListener('click', () => void load());
  void load();
  // A failed connect is already reported by load(), so it's settled quietly here.
  const socket = connect()
    .then(s => {
      s.socket.on('active_game', onActiveGame);
      return s.socket;
    })
    .catch(() => null);

  return () => {
    stopped = true;
    void socket.then(s => s?.off('active_game', onActiveGame));
  };
}

function row(game: ActiveGame, myId: number): HTMLLIElement {
  const opponent = game.black.id === myId ? game.white : game.black;
  const myColor = game.black.id === myId ? 'black' : 'white';
  const myTurn = playerToMove(game) === myId;
  const phase = phaseOf(game);
  const state = phase === 'stone removal' ? 'Scoring' : myTurn ? 'Your move' : 'Their move';
  return h(
    'li',
    { class: myTurn ? 'my-turn' : '' },
    h(
      'a',
      { href: `#/game/${game.id}` },
      h('span', { class: `stone ${myColor}` }),
      h('span', { class: 'who' }, opponent.username, h('small', {}, `${game.width}×${game.height}${game.name ? ` · ${game.name}` : ''}`)),
      h('span', { class: 'turn' }, state),
    ),
  );
}
