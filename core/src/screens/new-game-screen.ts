// Starting a game by accepting someone's open challenge: the correspondence challenges I can
// accept, live from OGS's seek graph, narrowed by board size and ranked. The last list is saved, so
// it shows at once, and offline (where accepting waits for OGS).
import type { Account } from '../account.ts';
import type { OpenChallenge } from '../game/challenge.ts';
import type { Me, Session } from '../ogs/connection.ts';
import { canAccept, openChallengeEntry, PLAYABLE_SIZES } from './challenge-entries.ts';
import { offlineNote } from './offline.ts';
import type { FilterChip, NewGameIntent, NewGameView, Screen } from './views.ts';

export type NewGameScreen = Screen<NewGameView, NewGameIntent>;

const RANKED_ONLY = 'ranked';
const SAVED_LIST = 'open-challenges';
const sizeFilter = (size: number): string => `size-${size}`;

export function openNewGameScreen(account: Account): NewGameScreen {
  const listeners = new Set<(view: NewGameView) => void>();
  let session: Session | null = null;
  /** Who the list is for: the signed-in player, or until then whoever signed in last. */
  let me: Me | null = account.lastMe();
  let challenges: ReadonlyArray<OpenChallenge> = [];
  let loading = true;
  let connecting = false;
  /** The list shown came from OGS in this run. */
  let live = false;
  let savedAt: number | null = null;
  let problem = '';
  let accepting: number | null = null;
  let started: number | null = null;
  let stopWatching: (() => void) | null = null;
  let closed = false;
  const filters = new Map<string, boolean>([...PLAYABLE_SIZES.map(size => [sizeFilter(size), true] as const), [RANKED_ONLY, false]]);

  const kept = me ? account.saved()?.read<ReadonlyArray<OpenChallenge>>(SAVED_LIST) : null;
  if (kept) {
    challenges = kept.value;
    savedAt = kept.savedAt;
    loading = false;
  }

  function emit(): void {
    const view = viewOf();
    for (const listener of listeners) {
      listener(view);
    }
  }

  function eligible(): Array<OpenChallenge> {
    const who = me;
    return who ? challenges.filter(c => canAccept(c, who, who.rank)) : [];
  }

  function viewOf(): NewGameView {
    const acceptable = eligible();
    const shown = acceptable
      .filter(c => filters.get(sizeFilter(c.width)) === true && (!filters.get(RANKED_ONLY) || c.ranked))
      .toSorted((a, b) => b.id - a.id);
    const empty =
      acceptable.length === 0
        ? 'No open correspondence challenges right now.'
        : 'No open challenges match these filters.';
    return {
      loading,
      message: problem || (loading || shown.length > 0 ? '' : empty),
      offline: offlineNote(account, { live: live && session !== null, loading: connecting, savedAt }, Date.now()),
      filters: filterChips(),
      challenges: shown.map(openChallengeEntry),
      accepting,
      started,
    };
  }

  function filterChips(): Array<FilterChip> {
    return [
      ...PLAYABLE_SIZES.map(size => ({ id: sizeFilter(size), label: `${size}×${size}`, on: filters.get(sizeFilter(size)) === true })),
      { id: RANKED_ONLY, label: 'Ranked', on: filters.get(RANKED_ONLY) === true },
    ];
  }

  async function load(): Promise<void> {
    connecting = true;
    try {
      const signedIn = await account.session();
      if (closed) {
        return;
      }
      session = signedIn;
      me = signedIn.me;
      connecting = false;
      let saved = '';
      stopWatching = signedIn.connection.watchOpenChallenges(list => {
        challenges = list;
        loading = false;
        live = true;
        // The seek graph changes often; the list is saved only when what I could accept does.
        const mine = eligible();
        const ids = mine.map(c => c.id).join();
        if (ids !== saved) {
          saved = ids;
          account.saved()?.write(SAVED_LIST, mine);
          savedAt = Date.now();
        }
        emit();
      });
    } catch (error) {
      connecting = false;
      // With a saved list to show, the offline line says it's not current; else, say why.
      problem = savedAt === null ? messageOf(error) : '';
      loading = false;
      emit();
    }
  }

  async function accept(challengeId: number): Promise<void> {
    const challenge = challenges.find(c => c.id === challengeId);
    if (!session || !live || !account.online()) {
      problem = account.online() ? 'You can accept a challenge once OGS answers.' : 'You can accept a challenge once you’re back online.';
      emit();
      return;
    }
    if (!challenge || accepting !== null || started !== null) {
      return;
    }
    accepting = challengeId;
    problem = '';
    emit();
    try {
      await session.connection.acceptChallenge(challengeId);
      started = challenge.gameId;
    } catch (error) {
      problem = `Couldn't start that game. ${messageOf(error)}`;
    }
    accepting = null;
    if (!closed) {
      emit();
    }
  }

  // The network back: sign in if that failed before (an open seek graph reconnects by itself).
  const stopNetwork = account.watchNetwork(online => {
    if (online && !session && !connecting) {
      problem = '';
      void load();
    }
    emit();
  });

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
      stopNetwork();
    },
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
