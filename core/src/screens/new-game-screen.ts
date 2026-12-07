// Starting a game by accepting someone's open challenge: the correspondence challenges I can
// accept, live from OGS's seek graph, narrowed by board size and ranked.
import type { Account } from '../account.ts';
import type { OpenChallenge } from '../game/challenge.ts';
import type { OgsConnection } from '../ogs/connection.ts';
import { canAccept, openChallengeEntry, PLAYABLE_SIZES } from './challenge-entries.ts';
import type { FilterChip, NewGameIntent, NewGameView, Screen } from './views.ts';

export type NewGameScreen = Screen<NewGameView, NewGameIntent>;

const RANKED_ONLY = 'ranked';
const sizeFilter = (size: number): string => `size-${size}`;

export function openNewGameScreen(account: Account): NewGameScreen {
  const listeners = new Set<(view: NewGameView) => void>();
  let connection: OgsConnection | null = null;
  let challenges: ReadonlyArray<OpenChallenge> = [];
  let loading = true;
  let problem = '';
  let accepting: number | null = null;
  let started: number | null = null;
  let stopWatching: (() => void) | null = null;
  let closed = false;
  const filters = new Map<string, boolean>([...PLAYABLE_SIZES.map(size => [sizeFilter(size), true] as const), [RANKED_ONLY, false]]);

  function emit(): void {
    const view = viewOf();
    for (const listener of listeners) {
      listener(view);
    }
  }

  function viewOf(): NewGameView {
    const signedIn = connection;
    const eligible = signedIn ? challenges.filter(c => canAccept(c, signedIn.me, signedIn.myRank)) : [];
    const shown = eligible
      .filter(c => filters.get(sizeFilter(c.width)) === true && (!filters.get(RANKED_ONLY) || c.ranked))
      .toSorted((a, b) => b.id - a.id);
    const empty =
      eligible.length === 0
        ? 'No open correspondence challenges right now. Create one and it will wait here for an opponent.'
        : 'No open challenges match these filters.';
    return {
      loading,
      message: problem || (loading || shown.length > 0 ? '' : empty),
      filters: filterChips(),
      challenges: shown.map(openChallengeEntry),
      accepting,
      started,
    };
  }

  function filterChips(): Array<FilterChip> {
    return [
      ...PLAYABLE_SIZES.map(size => ({ id: sizeFilter(size), label: `${size}×${size}`, on: filters.get(sizeFilter(size)) === true })),
      { id: RANKED_ONLY, label: 'Ranked only', on: filters.get(RANKED_ONLY) === true },
    ];
  }

  async function load(): Promise<void> {
    try {
      const signedIn = await account.connection();
      if (closed) {
        return;
      }
      connection = signedIn;
      stopWatching = signedIn.watchOpenChallenges(list => {
        challenges = list;
        loading = false;
        emit();
      });
    } catch (error) {
      problem = messageOf(error);
      loading = false;
      emit();
    }
  }

  async function accept(challengeId: number): Promise<void> {
    const challenge = challenges.find(c => c.id === challengeId);
    if (!connection || !challenge || accepting !== null || started !== null) {
      return;
    }
    accepting = challengeId;
    problem = '';
    emit();
    try {
      await connection.acceptChallenge(challengeId);
      started = challenge.gameId;
    } catch (error) {
      problem = `Couldn't start that game. ${messageOf(error)}`;
    }
    accepting = null;
    if (!closed) {
      emit();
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
      if (intent.type === 'toggle-filter') {
        const on = filters.get(intent.filter);
        if (on !== undefined) {
          filters.set(intent.filter, !on);
          emit();
        }
      } else {
        void accept(intent.challengeId);
      }
    },
    close() {
      closed = true;
      listeners.clear();
      stopWatching?.();
    },
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
