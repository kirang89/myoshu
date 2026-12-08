// My active games as a screen: loaded from OGS, kept current by the socket, the ones waiting on
// me first; my open challenges, waiting for an opponent; and my last few finished games.
import type { Account } from '../account.ts';
import type { OpenChallenge } from '../game/challenge.ts';
import type { GameSummary, Player } from '../game/game-record.ts';
import type { OgsConnection } from '../ogs/connection.ts';
import { waitingChallenge } from './challenge-entries.ts';
import { finishedEntry } from './results.ts';
import type { FinishedGameEntry, GameListEntry, GamesIntent, GamesView, Screen } from './views.ts';

export type GamesScreen = Screen<GamesView, GamesIntent>;

/** How many finished games the list shows; Past games has the rest. */
export const RECENT_FINISHED = 3;

export interface GamesScreenOptions {
  /** Now, in ms, for dates. Defaults to the device's clock. */
  readonly now?: () => number;
}

export function openGamesScreen(account: Account, options: GamesScreenOptions = {}): GamesScreen {
  const listeners = new Set<(view: GamesView) => void>();
  const games = new Map<number, GameSummary>();
  let me: Player | null = null;
  let connection: OgsConnection | null = null;
  let challenges: ReadonlyArray<OpenChallenge> = [];
  let finished: ReadonlyArray<FinishedGameEntry> = [];
  /** Challenges withdrawn here, hidden before OGS confirms. */
  const withdrawn = new Set<number>();
  let loading = true;
  let problem = '';
  let stopWatching: (() => void) | null = null;
  let stopWatchingChallenges: (() => void) | null = null;
  let closed = false;

  function emit(): void {
    const view = viewOf();
    for (const listener of listeners) {
      listener(view);
    }
  }

  function viewOf(): GamesView {
    const entries = me ? listEntries([...games.values()], me) : [];
    const myId = me?.id;
    const waiting = challenges
      .filter(c => c.creator.id === myId && !withdrawn.has(c.id))
      .toSorted((a, b) => b.id - a.id)
      .map(waitingChallenge);
    const message = problem || (loading ? 'Loading…' : entries.length === 0 && waiting.length === 0 ? 'No active games.' : '');
    return { loading, message, games: entries, waiting, finished };
  }

  async function load(): Promise<void> {
    loading = true;
    problem = '';
    emit();
    try {
      const signedIn = await account.connection();
      connection = signedIn;
      const [active, recent] = await Promise.all([signedIn.activeGames(), recentFinished(signedIn)]);
      if (closed) {
        return;
      }
      me = signedIn.me;
      finished = recent;
      games.clear();
      stopWatchingChallenges ??= signedIn.watchOpenChallenges(list => {
        challenges = list;
        emit();
      });
      for (const game of active) {
        games.set(game.id, game);
      }
      stopWatching ??= signedIn.watchActiveGames(game => {
        if (game.phase === 'finished') {
          games.delete(game.id);
          void refreshFinished();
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

  async function recentFinished(signedIn: OgsConnection): Promise<ReadonlyArray<FinishedGameEntry>> {
    const page = await signedIn.finishedGames(1, RECENT_FINISHED);
    const now = options.now?.() ?? Date.now();
    return page.games.flatMap(game => finishedEntry(game, signedIn.me, now) ?? []);
  }

  /** A game just ended: it joins the finished games. A failure leaves them as they were. */
  async function refreshFinished(): Promise<void> {
    if (!connection) {
      return;
    }
    try {
      finished = await recentFinished(connection);
    } catch {
      return;
    }
    if (!closed) {
      emit();
    }
  }

  async function withdraw(challengeId: number): Promise<void> {
    if (!connection || withdrawn.has(challengeId)) {
      return;
    }
    withdrawn.add(challengeId);
    problem = '';
    emit();
    try {
      await connection.withdrawChallenge(challengeId);
    } catch (error) {
      withdrawn.delete(challengeId);
      problem = `Couldn't withdraw the challenge. ${error instanceof Error ? error.message : String(error)}`;
      if (!closed) {
        emit();
      }
    }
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
      } else {
        void withdraw(intent.challengeId);
      }
    },
    close() {
      closed = true;
      listeners.clear();
      stopWatching?.();
      stopWatchingChallenges?.();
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
