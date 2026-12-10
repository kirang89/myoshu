// What the app keeps of what it has loaded, so a screen can show it at once, and offline: the
// games list, past games, open challenges, and the records of games opened (or recently finished).
// It lives in the host's storage (Platform.loadStored), per OGS server and per player, so the fake
// OGS and another account never see it. It's a cache, not a record: losing it costs requests.
import type { ChatMessage } from './game/chat.ts';
import type { GameClock } from './game/clock.ts';
import type { GameRecord } from './game/game-record.ts';
import type { Me } from './ogs/connection.ts';
import type { Platform } from './platform.ts';

/** Bump when anything saved changes shape, so older saves are ignored. */
const VERSION = 1;

/** How many games' records are kept; the oldest saved go first. */
export const MAX_SAVED_GAMES = 200;

/** A saved value, and when it was saved (ms since the epoch). */
export interface SavedValue<T> {
  readonly value: T;
  readonly savedAt: number;
}

/**
 * A game as last seen: its record and, for a game in play, its clock; and its chat, with when the
 * newest message read was said. The chat is missing from games saved before there was one.
 */
export interface SavedGame {
  readonly record: GameRecord;
  readonly clock: GameClock | null;
  readonly chat?: ReadonlyArray<ChatMessage>;
  /** ms since the epoch; messages said after it are new. */
  readonly chatRead?: number;
}

/** One player's saved data on one server. */
export interface Saved {
  read<T>(name: string): SavedValue<T> | null;
  write(name: string, value: unknown): void;
  readGame(gameId: number): SavedValue<SavedGame> | null;
  writeGame(game: SavedGame): void;
  /** Whether a finished game's record is saved; a finished game doesn't change, so it needn't be fetched again. */
  hasFinishedGame(gameId: number): boolean;
  /** Forgets everything saved for this player (signing out). */
  clear(): void;
}

interface GameIndexEntry {
  readonly id: number;
  readonly finished: boolean;
  readonly savedAt: number;
}

/** The prefix of every key saved for this server. */
function serverPrefix(platform: Platform): string {
  return `kimyou.saved.${VERSION}|${platform.ogsServer()}|`;
}

/** Who last signed in on this server, as saved when they did. */
export function loadLastMe(platform: Platform): Me | null {
  return parse<Me>(platform.loadStored(`${serverPrefix(platform)}me`))?.value ?? null;
}

export function saveLastMe(platform: Platform, me: Me, now: number): void {
  store(platform, `${serverPrefix(platform)}me`, { value: me, savedAt: now });
}

export function forgetLastMe(platform: Platform): void {
  remove(platform, `${serverPrefix(platform)}me`);
}

export function savedFor(platform: Platform, playerId: number, now: () => number = Date.now): Saved {
  const prefix = `${serverPrefix(platform)}${playerId}|`;
  // Values, games and the two indexes each have their own part of the key, so no name collides.
  const keyOf = (name: string): string => `${prefix}value.${name}`;
  const gameKey = (gameId: number): string => `${prefix}game.${gameId}`;
  /** Every name written, so clear() can find them: the host's storage can't list its keys. */
  const NAMES = `${prefix}index.names`;
  const GAMES = `${prefix}index.games`;

  function names(): Array<string> {
    return parse<Array<string>>(platform.loadStored(NAMES))?.value ?? [];
  }

  function remember(name: string): void {
    const known = names();
    if (!known.includes(name)) {
      store(platform, NAMES, { value: [...known, name], savedAt: now() });
    }
  }

  function index(): Array<GameIndexEntry> {
    return parse<Array<GameIndexEntry>>(platform.loadStored(GAMES))?.value ?? [];
  }

  return {
    read: <T>(name: string) => parse<T>(platform.loadStored(keyOf(name))),
    write(name, value) {
      if (store(platform, keyOf(name), { value, savedAt: now() })) {
        remember(name);
      }
    },
    readGame: gameId => parse<SavedGame>(platform.loadStored(gameKey(gameId))),
    writeGame(game) {
      const savedAt = now();
      if (!store(platform, gameKey(game.record.id), { value: game, savedAt })) {
        return;
      }
      const entry = { id: game.record.id, finished: game.record.phase === 'finished', savedAt };
      const kept = [...index().filter(e => e.id !== entry.id), entry];
      // Over the limit, the games saved longest ago go.
      const dropped = kept.length > MAX_SAVED_GAMES ? kept.toSorted((a, b) => a.savedAt - b.savedAt).slice(0, kept.length - MAX_SAVED_GAMES) : [];
      for (const old of dropped) {
        remove(platform, gameKey(old.id));
      }
      const gone = new Set(dropped.map(e => e.id));
      store(platform, GAMES, { value: kept.filter(e => !gone.has(e.id)), savedAt });
    },
    hasFinishedGame: gameId => index().some(e => e.id === gameId && e.finished),
    clear() {
      for (const entry of index()) {
        remove(platform, gameKey(entry.id));
      }
      for (const name of names()) {
        remove(platform, keyOf(name));
      }
      remove(platform, GAMES);
      remove(platform, NAMES);
    },
  };
}

function parse<T>(text: string | null): SavedValue<T> | null {
  if (!text) {
    return null;
  }
  try {
    const saved = JSON.parse(text) as Partial<SavedValue<T>>;
    return saved.value !== undefined && typeof saved.savedAt === 'number' ? (saved as SavedValue<T>) : null;
  } catch {
    return null;
  }
}

/** Saves a value; false if the host's storage refused it (full), which costs only a request later. */
function store(platform: Platform, key: string, saved: SavedValue<unknown>): boolean {
  try {
    platform.saveStored(key, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}

function remove(platform: Platform, key: string): void {
  try {
    platform.removeStored(key);
  } catch {
    // Nothing more to do: a value that can't be removed is ignored by the next VERSION anyway.
  }
}
