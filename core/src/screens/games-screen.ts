// My active games as a screen: loaded from OGS, kept current by the socket, the ones waiting on
// me first; my open challenges, waiting for an opponent; and my last few finished games.
import type { Account } from '../account.ts';
import type { OpenChallenge } from '../game/challenge.ts';
import type { GameSummary, Player } from '../game/game-record.ts';
import type { Session } from '../ogs/connection.ts';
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
  let session: Session | null = null;
  let challenges: ReadonlyArray<OpenChallenge> = [];
  let finished: ReadonlyArray<FinishedGameEntry> = [];
  let finishedTotal = 0;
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
    const me = session?.me;
    const entries = me ? listEntries([...games.values()], me, options.now?.() ?? Date.now()) : [];
    const myId = me?.id;
    const waiting = challenges
      .filter(c => c.creator.id === myId && !withdrawn.has(c.id))
      .toSorted((a, b) => b.id - a.id)
      .map(waitingChallenge);
    const message = problem || (loading ? 'Loading…' : entries.length === 0 && waiting.length === 0 ? 'No active games.' : '');
    const account = me ? { name: me.name, avatar: me.avatar } : null;
    return { loading, message, games: entries, waiting, finished, finishedTotal, account };
  }

  async function load(): Promise<void> {
    loading = true;
    problem = '';
    emit();
    try {
      const signedIn = await account.session();
      const { connection } = signedIn;
      const [active, recent] = await Promise.all([connection.activeGames(), recentFinished(signedIn)]);
      if (closed) {
        return;
      }
      session = signedIn;
      ({ finished, finishedTotal } = recent);
      games.clear();
      stopWatchingChallenges ??= connection.watchOpenChallenges(list => {
        challenges = list;
        emit();
      });
      for (const game of active) {
        games.set(game.id, game);
      }
      stopWatching ??= connection.watchActiveGames(game => {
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

  async function recentFinished(signedIn: Session): Promise<{ finished: ReadonlyArray<FinishedGameEntry>; finishedTotal: number }> {
    const page = await signedIn.connection.finishedGames(signedIn.me.id, 1, RECENT_FINISHED);
    const now = options.now?.() ?? Date.now();
    const recent = page.games.flatMap(game => finishedEntry(game, signedIn.me, now) ?? []);
    return { finished: recent, finishedTotal: Math.max(page.total ?? 0, recent.length) };
  }

  /** A game just ended: it joins the finished games. A failure leaves them as they were. */
  async function refreshFinished(): Promise<void> {
    if (!session) {
      return;
    }
    try {
      ({ finished, finishedTotal } = await recentFinished(session));
    } catch {
      return;
    }
    if (!closed) {
      emit();
    }
  }

  async function withdraw(challengeId: number): Promise<void> {
    if (!session || withdrawn.has(challengeId)) {
      return;
    }
    withdrawn.add(challengeId);
    problem = '';
    emit();
    try {
      await session.connection.withdrawChallenge(challengeId);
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

/** Under this much time left on my move, the list makes the game stand out. */
const URGENT_MS = 24 * 3600 * 1000;

/**
 * Games as list entries: mine to play first, the least time left at the top; then those being
 * scored; then the rest. Otherwise newest first. `now`, in ms, is for the clocks.
 */
export function listEntries(games: ReadonlyArray<GameSummary>, me: Player, now: number): Array<GameListEntry> {
  const order = { mine: 0, scoring: 1, theirs: 2 } as const;
  return games
    .flatMap(game => (game.phase === 'finished' ? [] : [{ game, entry: entryFor(game, me, now) }]))
    .toSorted(
      (a, b) =>
        order[a.entry.turn] - order[b.entry.turn] ||
        (a.entry.turn === 'mine' ? compareDeadlines(deadline(a.game), deadline(b.game)) : 0) ||
        b.game.id - a.game.id,
    )
    .map(({ entry }) => entry);
}

/** When my time runs out. A paused clock, or one the server didn't send, sorts after the running ones. */
function deadline(game: GameSummary): number {
  return game.paused ? Infinity : (game.clockExpiration ?? Infinity);
}

function compareDeadlines(a: number, b: number): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

function entryFor(game: GameSummary, me: Player, now: number): GameListEntry {
  const myColor = game.players.black.id === me.id ? 'black' : 'white';
  const opponent = myColor === 'black' ? game.players.white : game.players.black;
  const turn = game.phase === 'scoring' ? 'scoring' : game.playerToMove === me.id ? 'mine' : 'theirs';
  const mine = turn === 'mine';
  const left = mine && !game.paused && game.clockExpiration !== null ? game.clockExpiration - now : null;
  return {
    gameId: game.id,
    name: nameOf(game),
    opponent: opponent.name,
    myColor,
    size: game.size,
    turn,
    moveNumber: game.moveNumber,
    clock: !mine ? '' : game.paused ? 'Paused' : left === null ? '' : timeLeftText(left),
    urgent: left !== null && left < URGENT_MS,
  };
}

/** Time left on a correspondence clock, roughly: "45 min left", "9 h left", "1 day left", "3 days left". */
export function timeLeftText(ms: number): string {
  if (ms <= 0) {
    return 'Out of time';
  }
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) {
    return `${minutes} min left`;
  }
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 24) {
    return `${hours} h left`;
  }
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day left' : `${days} days left`;
}

/** A game's own name. OGS names an unnamed game "Black vs. White", which the entry already says. */
function nameOf(game: GameSummary): string {
  const { black, white } = game.players;
  return game.name === `${black.name} vs. ${white.name}` ? '' : game.name;
}
