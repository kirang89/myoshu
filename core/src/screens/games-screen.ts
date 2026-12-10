// My active games as a screen: loaded from OGS, kept current by the socket, the ones waiting on
// me first; my open challenges, waiting for an opponent; and my last few finished games. What it
// last loaded is saved, so it shows at once, and offline, while OGS is asked behind it.
import type { Account } from '../account.ts';
import type { OpenChallenge } from '../game/challenge.ts';
import type { FinishedGame, GameSummary, Player } from '../game/game-record.ts';
import type { Me, Session } from '../ogs/connection.ts';
import { waitingChallenge } from './challenge-entries.ts';
import { RECENT_SAVED, saveFinishedRecords } from './finished-records.ts';
import { offlineNote } from './offline.ts';
import { finishedEntry } from './results.ts';
import type { GameListEntry, GamesIntent, GamesView, Screen } from './views.ts';

export type GamesScreen = Screen<GamesView, GamesIntent>;

/** How many finished games the list shows; Past games has the rest. */
export const RECENT_FINISHED = 3;

export interface GamesScreenOptions {
  /** Now, in ms, for dates. Defaults to the device's clock. */
  readonly now?: () => number;
}

/** What the list saves of what it loaded. */
interface SavedList {
  readonly active: ReadonlyArray<GameSummary>;
  /** My most recently finished games, newest first: RECENT_SAVED of them. */
  readonly finished: ReadonlyArray<FinishedGame>;
  readonly finishedTotal: number;
  /** My open challenges. */
  readonly waiting: ReadonlyArray<OpenChallenge>;
}

const SAVED_LIST = 'games';

export function openGamesScreen(account: Account, options: GamesScreenOptions = {}): GamesScreen {
  const listeners = new Set<(view: GamesView) => void>();
  const games = new Map<number, GameSummary>();
  const now = (): number => options.now?.() ?? Date.now();
  let session: Session | null = null;
  /** Who the list is for: the signed-in player, or until then whoever signed in last. */
  let me: Me | null = account.lastMe();
  let challenges: ReadonlyArray<OpenChallenge> = [];
  let finished: ReadonlyArray<FinishedGame> = [];
  let finishedTotal = 0;
  /** Challenges withdrawn here, hidden before OGS confirms. */
  const withdrawn = new Set<number>();
  /** Nothing to show yet, and OGS is being asked. */
  let loading = true;
  /** OGS is being asked, whether or not something is shown meanwhile. */
  let fetching = false;
  /** What's shown came from OGS in this run. */
  let live = false;
  let savedAt: number | null = null;
  let problem = '';
  let stopWatching: (() => void) | null = null;
  let stopWatchingChallenges: (() => void) | null = null;
  let closed = false;

  const kept = me ? account.saved()?.read<SavedList>(SAVED_LIST) : null;
  if (kept) {
    for (const game of kept.value.active) {
      games.set(game.id, game);
    }
    ({ finished, finishedTotal } = kept.value);
    challenges = kept.value.waiting;
    savedAt = kept.savedAt;
    loading = false;
  }

  function emit(): void {
    const view = viewOf();
    for (const listener of listeners) {
      listener(view);
    }
  }

  function mine(list: ReadonlyArray<OpenChallenge>): Array<OpenChallenge> {
    const myId = me?.id;
    return list.filter(c => c.creator.id === myId);
  }

  function viewOf(): GamesView {
    const time = now();
    const who = me;
    const entries = who ? listEntries([...games.values()], who, time) : [];
    const waiting = mine(challenges)
      .filter(c => !withdrawn.has(c.id))
      .toSorted((a, b) => b.id - a.id)
      .map(waitingChallenge);
    const recent = who ? finished.slice(0, RECENT_FINISHED).flatMap(game => finishedEntry(game, who, time) ?? []) : [];
    const message = problem || (loading ? 'Loading…' : entries.length === 0 && waiting.length === 0 ? 'No active games.' : '');
    const line = who ? { name: who.name, avatar: who.avatar } : null;
    return {
      loading,
      message,
      offline: offlineNote(account, { live, loading: fetching, savedAt }, time),
      games: entries,
      waiting,
      finished: recent,
      finishedTotal: Math.max(finishedTotal, recent.length),
      account: line,
    };
  }

  /** Saves what's shown, if it came from OGS. */
  function save(): void {
    const saved = account.saved();
    if (!live || !saved) {
      return;
    }
    saved.write(SAVED_LIST, { active: [...games.values()], finished, finishedTotal, waiting: mine(challenges) } satisfies SavedList);
    savedAt = now();
  }

  /** Asks OGS. Quietly, the list shown stays without a spinner while it does (opening, the network coming back). */
  async function load({ quiet = false } = {}): Promise<void> {
    fetching = true;
    loading = !quiet || (games.size === 0 && savedAt === null);
    problem = '';
    emit();
    try {
      const signedIn = await account.session();
      const { connection } = signedIn;
      const [active, page] = await Promise.all([connection.activeGames(), connection.finishedGames(signedIn.me.id, 1, RECENT_SAVED)]);
      if (closed) {
        return;
      }
      session = signedIn;
      me = signedIn.me;
      live = true;
      finished = page.games;
      finishedTotal = page.total ?? 0;
      games.clear();
      for (const game of active) {
        games.set(game.id, game);
      }
      stopWatchingChallenges ??= connection.watchOpenChallenges(list => {
        const before = JSON.stringify(mine(challenges));
        challenges = list;
        if (JSON.stringify(mine(list)) !== before) {
          save();
        }
        emit();
      });
      stopWatching ??= connection.watchActiveGames(game => {
        if (game.phase === 'finished') {
          games.delete(game.id);
          void refreshFinished();
        } else {
          games.set(game.id, game);
        }
        save();
        emit();
      });
      save();
      void saveRecords(signedIn);
    } catch (error) {
      if (closed) {
        return;
      }
      live = false;
      // With something saved to show, the offline line says it's not current; else, say why.
      problem = savedAt === null ? (error instanceof Error ? error.message : String(error)) : '';
    }
    loading = false;
    fetching = false;
    emit();
  }

  let savingRecords = false;
  /** Saves the latest finished games' records, so they can be looked back at offline. */
  async function saveRecords(signedIn: Session): Promise<void> {
    const saved = account.saved();
    if (savingRecords || !saved) {
      return;
    }
    savingRecords = true;
    await saveFinishedRecords(signedIn.connection, saved, finished);
    savingRecords = false;
  }

  /** A game just ended: it joins the finished games. A failure leaves them as they were. */
  async function refreshFinished(): Promise<void> {
    if (!session) {
      return;
    }
    try {
      const page = await session.connection.finishedGames(session.me.id, 1, RECENT_SAVED);
      finished = page.games;
      finishedTotal = page.total ?? 0;
    } catch {
      return;
    }
    if (!closed) {
      save();
      emit();
      void saveRecords(session);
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

  // The network back: ask OGS again, quietly; going: the offline line shows.
  const stopNetwork = account.watchNetwork(online => {
    if (online && !fetching) {
      void load({ quiet: true });
    } else {
      emit();
    }
  });

  void load({ quiet: true });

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
      stopNetwork();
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
