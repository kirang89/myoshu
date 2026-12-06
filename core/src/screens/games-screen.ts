// My active games as a screen: loaded from OGS, kept current by the socket, the ones waiting on
// me first.
import type { Account } from '../account.ts';
import type { GameSummary, Player } from '../game/game-record.ts';
import type { GameListEntry, GamesIntent, GamesView, Screen } from './views.ts';

export type GamesScreen = Screen<GamesView, GamesIntent>;

export function openGamesScreen(account: Account): GamesScreen {
  const listeners = new Set<(view: GamesView) => void>();
  const games = new Map<number, GameSummary>();
  let me: Player | null = null;
  let loading = true;
  let problem = '';
  let stopWatching: (() => void) | null = null;
  let closed = false;

  function emit(): void {
    const view = viewOf();
    for (const listener of listeners) {
      listener(view);
    }
  }

  function viewOf(): GamesView {
    const entries = me ? listEntries([...games.values()], me) : [];
    const message = problem || (loading ? 'Loading…' : entries.length === 0 ? 'No active games.' : '');
    return { loading, message, games: entries };
  }

  async function load(): Promise<void> {
    loading = true;
    problem = '';
    emit();
    try {
      const connection = await account.connection();
      const active = await connection.activeGames();
      if (closed) {
        return;
      }
      me = connection.me;
      games.clear();
      for (const game of active) {
        games.set(game.id, game);
      }
      stopWatching ??= connection.watchActiveGames(game => {
        if (game.phase === 'finished') {
          games.delete(game.id);
        } else {
          games.set(game.id, game);
        }
        emit();
      });
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
    loading = false;
    emit();
  }

  void load();

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(viewOf());
      return () => listeners.delete(listener);
    },
    dispatch(intent) {
      if (intent.type === 'refresh') {
        void load();
      }
    },
    close() {
      closed = true;
      listeners.clear();
      stopWatching?.();
    },
  };
}

/** Games as list entries: mine to play first, then those being scored, then the rest, newest first within each. */
export function listEntries(games: ReadonlyArray<GameSummary>, me: Player): Array<GameListEntry> {
  const order = { mine: 0, scoring: 1, theirs: 2 } as const;
  return games
    .flatMap(game => (game.phase === 'finished' ? [] : [entryFor(game, me)]))
    .toSorted((a, b) => order[a.turn] - order[b.turn] || b.gameId - a.gameId);
}

function entryFor(game: GameSummary, me: Player): GameListEntry {
  const myColor = game.players.black.id === me.id ? 'black' : 'white';
  const opponent = myColor === 'black' ? game.players.white : game.players.black;
  const turn = game.phase === 'scoring' ? 'scoring' : game.playerToMove === me.id ? 'mine' : 'theirs';
  return { gameId: game.id, name: nameOf(game), opponent: opponent.name, myColor, size: game.size, turn };
}

/** A game's own name. OGS names an unnamed game "Black vs. White", which the entry already says. */
function nameOf(game: GameSummary): string {
  const { black, white } = game.players;
  return game.name === `${black.name} vs. ${white.name}` ? '' : game.name;
}
