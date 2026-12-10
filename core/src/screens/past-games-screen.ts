// Every finished game of mine, newest first, grouped by month: loaded from OGS a page at a time as
// the list is scrolled, and narrowed to the games I won or lost. What's loaded is saved (up to
// MAX_SAVED), so it shows at once, and offline, while OGS is asked for the first page again.
import type { Account } from '../account.ts';
import type { FinishedGame } from '../game/game-record.ts';
import type { Me, Session } from '../ogs/connection.ts';
import { offlineNote } from './offline.ts';
import { finishedEntry, monthText } from './results.ts';
import type { FilterChip, FinishedGameEntry, PastGamesIntent, PastGamesMonth, PastGamesView, Screen } from './views.ts';

export type PastGamesScreen = Screen<PastGamesView, PastGamesIntent>;

export const PAGE_SIZE = 25;

/** How many games the list saves; more can be scrolled to online. */
export const MAX_SAVED = 200;

/** What the list saves of what it loaded. */
interface SavedList {
  readonly games: ReadonlyArray<FinishedGame>;
  readonly more: boolean;
}

const SAVED_LIST = 'past-games';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'won', label: 'Won' },
  { id: 'lost', label: 'Lost' },
] as const;

type Filter = (typeof FILTERS)[number]['id'];

export interface PastGamesScreenOptions {
  /** Now, in ms, for dates. Defaults to the device's clock. */
  readonly now?: () => number;
}

export function openPastGamesScreen(account: Account, options: PastGamesScreenOptions = {}): PastGamesScreen {
  const listeners = new Set<(view: PastGamesView) => void>();
  let session: Session | null = null;
  /** Who the list is for: the signed-in player, or until then whoever signed in last. */
  let me: Me | null = account.lastMe();
  let games: Array<FinishedGame> = [];
  let pagesLoaded = 0;
  let more = false;
  let loading = true;
  let loadingMore = false;
  let problem = '';
  let filter: Filter = 'all';
  /** Bumped by a refresh, so a page that arrives after it is dropped. */
  let generation = 0;
  /** The games shown came from OGS in this run. */
  let live = false;
  let savedAt: number | null = null;
  let starting = false;
  /** A page is being asked for. */
  let fetching = false;
  let closed = false;

  const kept = me ? account.saved()?.read<SavedList>(SAVED_LIST) : null;
  if (kept) {
    games = [...kept.value.games];
    more = kept.value.more;
    savedAt = kept.savedAt;
    loading = false;
  }

  const now = (): number => options.now?.() ?? Date.now();

  function emit(): void {
    const view = viewOf();
    for (const listener of listeners) {
      listener(view);
    }
  }

  function viewOf(): PastGamesView {
    const time = now();
    const months: Array<{ title: string; games: Array<FinishedGameEntry> }> = [];
    const who = me;
    if (who) {
      for (const game of games) {
        const entry = finishedEntry(game, who, time);
        if (!entry || (filter !== 'all' && entry.outcome !== filter)) {
          continue;
        }
        const ended = game.result.ended;
        const title = ended === null ? 'Earlier' : monthText(ended, time);
        const month = months.at(-1);
        if (month?.title === title) {
          month.games.push(entry);
        } else {
          months.push({ title, games: [entry] });
        }
      }
    }
    return {
      loading,
      message: problem || (loading || more || months.length > 0 ? '' : emptyText()),
      offline: offlineNote(account, { live, loading: starting || fetching, savedAt }, time),
      filters: FILTERS.map((f): FilterChip => ({ id: f.id, label: f.label, on: f.id === filter })),
      months: months satisfies ReadonlyArray<PastGamesMonth>,
      // Older games come from OGS: none while what's shown is saved and OGS isn't answering.
      more: more && !problem && live && account.online(),
      loadingMore,
    };
  }

  function emptyText(): string {
    return filter === 'won' ? 'No games won yet.' : filter === 'lost' ? 'No games lost yet.' : 'No finished games yet.';
  }

  /** The next page; the first one after a refresh. */
  async function loadPage(): Promise<void> {
    const signedIn = session;
    if (!signedIn || loadingMore) {
      return;
    }
    const started = generation;
    loadingMore = pagesLoaded > 0;
    fetching = true;
    problem = '';
    emit();
    try {
      const page = await signedIn.connection.finishedGames(signedIn.me.id, pagesLoaded + 1, PAGE_SIZE);
      if (closed || started !== generation) {
        return;
      }
      // The first page live replaces whatever was saved; later ones add to it. A game that ended
      // while scrolling pushes the rest down a place, so a page can repeat one.
      const before = live ? games : [];
      const known = new Set(before.map(g => g.id));
      games = [...before, ...page.games.filter(g => !known.has(g.id))];
      pagesLoaded += 1;
      more = page.more;
      live = true;
      account.saved()?.write(SAVED_LIST, { games: games.slice(0, MAX_SAVED), more: more || games.length > MAX_SAVED } satisfies SavedList);
      savedAt = now();
    } catch (error) {
      if (closed || started !== generation) {
        return;
      }
      // With saved games to show, the offline line says they're not current; else, say why.
      problem = live || savedAt === null ? (error instanceof Error ? error.message : String(error)) : '';
    }
    loading = false;
    loadingMore = false;
    fetching = false;
    emit();
  }

  async function start(): Promise<void> {
    starting = true;
    try {
      session = await account.session();
      me = session.me;
    } catch (error) {
      starting = false;
      problem = savedAt === null ? (error instanceof Error ? error.message : String(error)) : '';
      loading = false;
      emit();
      return;
    }
    starting = false;
    if (!closed) {
      await loadPage();
    }
  }

  function refresh(): void {
    if (!session) {
      // Signing in failed: try again.
      problem = '';
      loading = savedAt === null;
      emit();
      void start();
      return;
    }
    generation += 1;
    games = [];
    live = false;
    pagesLoaded = 0;
    more = false;
    loading = true;
    loadingMore = false;
    void loadPage();
  }

  // The network back: sign in if that failed before; going: no more pages are offered.
  const stopNetwork = account.watchNetwork(online => {
    if (online && !session && !starting) {
      void start();
    }
    emit();
  });

  void start();

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(viewOf());
      return () => listeners.delete(listener);
    },
    dispatch(intent) {
      if (intent.type === 'filter') {
        const chosen = FILTERS.find(f => f.id === intent.filter);
        if (chosen && chosen.id !== filter) {
          filter = chosen.id;
          emit();
        }
      } else if (intent.type === 'load-more') {
        if (more && !loading) {
          void loadPage();
        }
      } else {
        refresh();
      }
    },
    close() {
      closed = true;
      listeners.clear();
      stopNetwork();
    },
  };
}
