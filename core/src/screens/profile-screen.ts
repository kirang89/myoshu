// A player's profile (for now, mine): a screen over a store that keeps profiles fresh without
// asking OGS much.
//
// The store keeps each player's summary (profile-summary.ts) in memory and in the host's storage,
// so the profile shows at once, even after the app restarts, and is checked behind it
// (stale-while-revalidate):
// - A check is one small request: how many finished games the player has, and the newest. If that
//   hasn't changed, neither has anything shown (ratings move only when rated games end), so
//   nothing more is fetched, however old the summary is. Checks happen at most every CHECK_MS.
// - Only when the check finds a new finished game are the player and their rating history fetched
//   (in parallel) and summed up again. Pulling down checks at once rather than waiting CHECK_MS,
//   and likewise fetches only if the check finds a new game.
// - When one of my games ends (the socket says so), my profile is marked stale, saved so, and
//   checked a little later (GAME_END_DELAY_MS) whatever CHECK_MS says. A cancelled game ends
//   without counting, so the check finds nothing new and nothing more is fetched.
// - warm() fetches my profile in the background after the games list has loaded, so the first
//   open is instant too.
// A check that fails keeps what's shown, and says nothing unless there's nothing to show.
import type { Account } from '../account.ts';
import type { GameSummary } from '../game/game-record.ts';
import type { OgsConnection } from '../ogs/connection.ts';
import type { Platform } from '../platform.ts';
import { offlineNote } from './offline.ts';
import { summarize } from './profile-summary.ts';
import type { ProfileSummary } from './profile-summary.ts';
import type { ProfileIntent, ProfileView, Screen } from './views.ts';

export type ProfileScreen = Screen<ProfileView, ProfileIntent>;

/** Between checks that nothing has changed. */
export const CHECK_MS = 10 * 60_000;
/** After one of my games ends, before fetching: OGS takes a moment to rate it, and several games can end together. */
export const GAME_END_DELAY_MS = 20_000;
/** After the games list loads, before warming my profile: the list's own requests go first. */
export const WARM_DELAY_MS = 3000;

/** Where a player's profile is saved. */
function key(playerId: number): string {
  return `kimyou.profile.${playerId}`;
}

/** Bump when ProfileSummary changes shape or how it is worked out, so old saved summaries are ignored. */
const STORED_VERSION = 2;

/** What the store knows of one player's profile. */
export interface ProfileState {
  readonly summary: ProfileSummary | null;
  /** Fetching or checking. */
  readonly loading: boolean;
  /** Why the last fetch failed, when there's no summary to show; '' otherwise. */
  readonly problem: string;
  /** When the summary shown was last found current; null with no summary. */
  readonly checkedAt: number | null;
  /** The last check failed (OGS unreachable): the summary shown may be out of date. */
  readonly checkFailed: boolean;
}

export interface Profiles {
  /** Fetches my profile in the background, soon, if it isn't fresh (once; later calls do nothing); and starts watching my games for ones that end. */
  warm(): void;
  /** Calls the listener with what's known of a player's profile at once, then on every change, and checks it's current. Returns a function that stops it. */
  follow(playerId: number, listener: (state: ProfileState) => void): () => void;
  /** Checks a player's profile now rather than waiting CHECK_MS, fetching it only if the check finds a new game. */
  refresh(playerId: number): void;
  close(): void;
}

export interface ProfilesOptions {
  /** Now, in ms. Defaults to the device's clock. */
  readonly now?: () => number;
  /** Runs `run` after `ms`; returns a function that cancels it. Defaults to setTimeout. */
  readonly later?: (run: () => void, ms: number) => () => void;
}

/** What's saved for a player, as JSON. */
interface Stored {
  readonly version: number;
  readonly summary: ProfileSummary;
  readonly fetchedAt: number;
  readonly checkedAt: number;
  readonly stale: boolean;
}

interface Entry {
  readonly playerId: number;
  summary: ProfileSummary | null;
  fetchedAt: number;
  checkedAt: number;
  /** A game of theirs ended since the summary was made. */
  stale: boolean;
  /** Bumped whenever the entry goes stale, so a fetch that started before still leaves it stale. */
  staleness: number;
  loading: boolean;
  problem: string;
  fetching: Promise<void> | null;
  cancelRefetch: (() => void) | null;
  readonly listeners: Set<(state: ProfileState) => void>;
}

export function createProfiles(account: Account, platform: Platform, options: ProfilesOptions = {}): Profiles {
  const now = (): number => options.now?.() ?? Date.now();
  const later =
    options.later ??
    ((run: () => void, ms: number): (() => void) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    });
  const entries = new Map<number, Entry>();
  let stopWatching: (() => void) | null = null;
  let watching = false;
  let cancelWarm: (() => void) | null = null;
  /** Warming happens once; after that, games ending and opening the profile keep it fresh. */
  let warmed = false;
  let closed = false;

  function entryFor(playerId: number): Entry {
    let entry = entries.get(playerId);
    if (!entry) {
      const stored = load(playerId);
      entry = {
        playerId,
        summary: stored?.summary ?? null,
        fetchedAt: stored?.fetchedAt ?? 0,
        checkedAt: stored?.checkedAt ?? 0,
        stale: stored?.stale ?? false,
        staleness: 0,
        loading: false,
        problem: '',
        fetching: null,
        cancelRefetch: null,
        listeners: new Set(),
      };
      entries.set(playerId, entry);
    }
    return entry;
  }

  function load(playerId: number): Stored | null {
    try {
      const text = platform.loadStored(key(playerId));
      const stored = text ? (JSON.parse(text) as Stored) : null;
      return stored?.version === STORED_VERSION && stored.summary ? stored : null;
    } catch {
      return null;
    }
  }

  function save(entry: Entry): void {
    if (!entry.summary) {
      return;
    }
    const stored: Stored = { version: STORED_VERSION, summary: entry.summary, fetchedAt: entry.fetchedAt, checkedAt: entry.checkedAt, stale: entry.stale };
    try {
      platform.saveStored(key(entry.playerId), JSON.stringify(stored));
    } catch {
      // A cache that can't be saved costs a request next time, nothing more.
    }
  }

  function stateOf(entry: Entry): ProfileState {
    return {
      summary: entry.summary,
      loading: entry.loading,
      problem: entry.summary ? '' : entry.problem,
      checkedAt: entry.summary ? entry.checkedAt : null,
      checkFailed: entry.problem !== '',
    };
  }

  function emit(entry: Entry): void {
    if (closed) {
      return;
    }
    const state = stateOf(entry);
    for (const listener of entry.listeners) {
      listener(state);
    }
  }

  /** Brings the entry up to date: nothing if it was checked lately, else a check, and a fetch only if the check finds a new game. */
  function revalidate(entry: Entry, { now: checkNow = false } = {}): Promise<void> {
    if (entry.fetching) {
      return entry.fetching;
    }
    if (!checkNow && entry.summary && !entry.stale && now() - entry.checkedAt < CHECK_MS) {
      return Promise.resolve();
    }
    const staleness = entry.staleness;
    entry.loading = true;
    emit(entry);
    entry.fetching = (async () => {
      try {
        const { connection } = await account.session();
        await update(entry, connection);
        entry.stale = entry.staleness !== staleness;
        entry.problem = '';
        save(entry);
      } catch (error) {
        entry.problem = error instanceof Error ? error.message : String(error);
      } finally {
        entry.loading = false;
        entry.fetching = null;
        emit(entry);
      }
    })();
    return entry.fetching;
  }

  async function update(entry: Entry, connection: OgsConnection): Promise<void> {
    const { playerId } = entry;
    const old = entry.summary;
    // The cheap check first: fetch the rest only if a finished game has come since.
    let checked: Awaited<ReturnType<OgsConnection['finishedTally']>> | null = null;
    if (old !== null) {
      checked = await connection.finishedTally(playerId);
      if (checked.count === old.tally.count && checked.newestGameId === old.tally.newestGameId) {
        entry.checkedAt = now();
        return;
      }
    }
    const [player, history, tally] = await Promise.all([
      connection.player(playerId),
      connection.ratingHistory(playerId),
      checked ?? connection.finishedTally(playerId)
    ]);
    // OGS sends at most 5,000 rated games; past that, it's asked how many there are.
    const rankedCount = history.complete ? undefined : (await connection.finishedTally(playerId, true)).count;
    const fetchedAt = now();
    entry.summary = summarize({ player, history, tally, rankedCount }, fetchedAt);
    entry.fetchedAt = fetchedAt;
    entry.checkedAt = fetchedAt;
  }

  /** One of the players' games ended: their profile is out of date, and is fetched again shortly. */
  function gameEnded(game: GameSummary): void {
    for (const playerId of [game.players.black.id, game.players.white.id]) {
      const entry = entries.get(playerId);
      if (!entry) {
        continue;
      }
      entry.stale = true;
      entry.staleness++;
      save(entry);
      entry.cancelRefetch?.();
      entry.cancelRefetch = later(() => {
        entry.cancelRefetch = null;
        void revalidate(entry);
      }, GAME_END_DELAY_MS);
    }
  }

  /** Watches my games for ones that end, once signed in. */
  function watchMyGames(): void {
    if (watching) {
      return;
    }
    watching = true;
    account
      .session()
      .then(({ me, connection }) => {
        if (closed) {
          return;
        }
        // My own entry, from storage if need be, so a game that ends marks it stale.
        entryFor(me.id);
        stopWatching = connection.watchActiveGames(game => {
          if (game.phase === 'finished') {
            gameEnded(game);
          }
        });
      })
      .catch(() => {
        watching = false;
      });
  }

  return {
    warm() {
      watchMyGames();
      if (warmed) {
        return;
      }
      warmed = true;
      cancelWarm = later(() => {
        cancelWarm = null;
        account
          .session()
          .then(({ me }) => {
            if (!closed) {
              void revalidate(entryFor(me.id));
            }
          })
          .catch(() => {});
      }, WARM_DELAY_MS);
    },
    follow(playerId, listener) {
      watchMyGames();
      const entry = entryFor(playerId);
      entry.listeners.add(listener);
      listener(stateOf(entry));
      void revalidate(entry);
      return () => entry.listeners.delete(listener);
    },
    refresh(playerId) {
      void revalidate(entryFor(playerId), { now: true });
    },
    close() {
      closed = true;
      stopWatching?.();
      cancelWarm?.();
      for (const entry of entries.values()) {
        entry.cancelRefetch?.();
        entry.listeners.clear();
      }
    },
  };
}

/** The ranges to choose from, and the one shown until another is chosen. */
const RANGE_IDS = new Set(['1m', '3m', '1y', 'all']);

/** My profile, from the store. */
export function openProfileScreen(account: Account, profiles: Profiles): ProfileScreen {
  const listeners = new Set<(view: ProfileView) => void>();
  let state: ProfileState = { summary: null, loading: true, problem: '', checkedAt: null, checkFailed: false };
  let me: { id: number; name: string; avatar: string | null } | null = null;
  let chosen: string | null = null;
  let stop: (() => void) | null = null;
  let closed = false;

  function emit(): void {
    const view = viewOf();
    for (const listener of listeners) {
      listener(view);
    }
  }

  function viewOf(): ProfileView {
    const summary = state.summary;
    const offline = offlineNote(account, { live: !state.checkFailed, loading: state.loading, savedAt: state.checkedAt }, Date.now());
    if (!summary) {
      return {
        loading: state.loading,
        message: state.problem,
        offline,
        // Who I am is known before the profile is: the header shows at once.
        header: me ? { name: me.name, flag: '', avatar: me.avatar } : null,
        rating: null,
        results: null,
        opponents: null,
        calendar: null,
      };
    }
    const range = summary.ranges.find(r => r.id === chosen) ?? summary.ranges.find(r => r.id === summary.defaultRange) ?? summary.ranges[0];
    return {
      loading: state.loading,
      message: '',
      offline,
      header: summary.header,
      rating: {
        title: summary.ratingTitle,
        change: range?.change ?? '',
        trend: range?.trend ?? 'flat',
        ranges: summary.ranges.map(r => ({ id: r.id, label: r.label, on: r.id === range?.id })),
        points: range?.points ?? [],
      },
      results: summary.results,
      opponents: summary.opponents,
      calendar: summary.calendar,
    };
  }

  function follow(who: { id: number; name: string; avatar: string | null }): void {
    me = { id: who.id, name: who.name, avatar: who.avatar };
    stop = profiles.follow(me.id, next => {
      state = next;
      emit();
    });
  }

  function start(): void {
    // Whoever signed in last is who this is: their saved profile shows at once, even offline.
    const known = account.lastMe();
    if (known) {
      follow(known);
      return;
    }
    state = { summary: null, loading: true, problem: '', checkedAt: null, checkFailed: false };
    emit();
    account
      .session()
      .then(session => {
        if (!closed) {
          follow(session.me);
        }
      })
      .catch((error: unknown) => {
        state = { summary: null, loading: false, problem: error instanceof Error ? error.message : String(error), checkedAt: null, checkFailed: true };
        emit();
      });
  }

  // The network back: check again if the last check failed; going: the offline line shows.
  const stopNetwork = account.watchNetwork(online => {
    if (online && state.checkFailed && !state.loading) {
      if (me) {
        profiles.refresh(me.id);
      } else {
        start();
      }
    }
    emit();
  });

  start();

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(viewOf());
      return () => listeners.delete(listener);
    },
    dispatch(intent) {
      if (intent.type === 'range') {
        if (RANGE_IDS.has(intent.range)) {
          chosen = intent.range;
          emit();
        }
      } else if (me) {
        profiles.refresh(me.id);
      } else if (!state.loading) {
        // Signing in failed: try again.
        start();
      }
    },
    close() {
      closed = true;
      listeners.clear();
      stop?.();
      stopNetwork();
    },
  };
}
