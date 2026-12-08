// Every finished game of mine, newest first, grouped by month: loaded from OGS a page at a time as
// the list is scrolled, and narrowed to the games I won or lost.
import type { Account } from '../account.ts';
import type { FinishedGame } from '../game/game-record.ts';
import type { OgsConnection } from '../ogs/connection.ts';
import { finishedEntry, monthText } from './results.ts';
import type { FilterChip, FinishedGameEntry, PastGamesIntent, PastGamesMonth, PastGamesView, Screen } from './views.ts';

export type PastGamesScreen = Screen<PastGamesView, PastGamesIntent>;

export const PAGE_SIZE = 25;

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
  let connection: OgsConnection | null = null;
  let games: Array<FinishedGame> = [];
  let pagesLoaded = 0;
  let more = false;
  let loading = true;
  let loadingMore = false;
  let problem = '';
  let filter: Filter = 'all';
  /** Bumped by a refresh, so a page that arrives after it is dropped. */
  let generation = 0;
  let closed = false;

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
    if (connection) {
      for (const game of games) {
        const entry = finishedEntry(game, connection.me, time);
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
      filters: FILTERS.map((f): FilterChip => ({ id: f.id, label: f.label, on: f.id === filter })),
      months: months satisfies ReadonlyArray<PastGamesMonth>,
      more: more && !problem,
      loadingMore,
    };
  }

  function emptyText(): string {
    return filter === 'won' ? 'No games won yet.' : filter === 'lost' ? 'No games lost yet.' : 'No finished games yet.';
  }

  /** The next page; the first one after a refresh. */
  async function loadPage(): Promise<void> {
    const signedIn = connection;
    if (!signedIn || loadingMore) {
      return;
    }
    const started = generation;
    loadingMore = pagesLoaded > 0;
    problem = '';
    emit();
    try {
      const page = await signedIn.finishedGames(pagesLoaded + 1, PAGE_SIZE);
      if (closed || started !== generation) {
        return;
      }
      // A game that ended while scrolling pushes the rest down a place, so a page can repeat one.
      const known = new Set(games.map(g => g.id));
      games = [...games, ...page.games.filter(g => !known.has(g.id))];
      pagesLoaded += 1;
      more = page.more;
    } catch (error) {
      if (closed || started !== generation) {
        return;
      }
      problem = error instanceof Error ? error.message : String(error);
    }
    loading = false;
    loadingMore = false;
    emit();
  }

  async function start(): Promise<void> {
    try {
      connection = await account.connection();
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
      loading = false;
      emit();
      return;
    }
    if (!closed) {
      await loadPage();
    }
  }

  function refresh(): void {
    generation += 1;
    games = [];
    pagesLoaded = 0;
    more = false;
    loading = true;
    loadingMore = false;
    void loadPage();
  }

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
    },
  };
}
