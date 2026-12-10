// The signed-in account: one shared session with OGS, made with the host's token. Screens ask it
// for the session; it signs in the first time, and again after reconnect(). It also remembers who
// signed in last and keeps their saved data (saved.ts), so screens can show what they last loaded
// before signing in, or without it; and it carries the host's word on whether there's a network.
import { signIn, SignInError } from './ogs/connection.ts';
import type { Me, Session } from './ogs/connection.ts';
import type { Platform } from './platform.ts';
import { reviewsFor } from './reviews.ts';
import type { ReviewStore } from './reviews.ts';
import { forgetLastMe, loadLastMe, saveLastMe, savedFor } from './saved.ts';
import type { Saved } from './saved.ts';

export interface Account {
  hasToken(): boolean;
  /** Who is signed in and the connection, signing in first if needed. Rejects with a SignInError saying what went wrong. */
  session(): Promise<Session>;
  /**
   * Drops the connection, so the next one signs in with the host's current token (after signing
   * in or out). Signed out, what was saved for the last player is forgotten.
   */
  reconnect(): void;
  /** Who signed in last on this server, from the saved copy; null if no one has. */
  lastMe(): Me | null;
  /** The saved data of whoever signed in last; null if no one has. */
  saved(): Saved | null;
  /** The reviews of whoever signed in last, which signing out keeps; null if no one has signed in. */
  reviews(): ReviewStore | null;
  /** Where OGS is (Platform.ogsServer). */
  server(): string;
  /** Whether the device has a network, as the host last said; true until it says otherwise. */
  online(): boolean;
  /** The host says the network went, or came back. */
  setOnline(online: boolean): void;
  /** Calls the listener when the network goes or comes back. Returns a function that stops it. */
  watchNetwork(listener: (online: boolean) => void): () => void;
}

export type SignIn = (platform: Platform) => Promise<Session>;

export function createAccount(platform: Platform, connect: SignIn = signIn, now: () => number = Date.now): Account {
  let current: Promise<Session> | null = null;
  let last: Me | null | undefined;
  let saved: { playerId: number; store: Saved } | null = null;
  let isOnline = true;
  const networkListeners = new Set<(online: boolean) => void>();

  function lastMe(): Me | null {
    last ??= loadLastMe(platform);
    return last;
  }

  function session(): Promise<Session> {
    current ??= connect(platform).then(
      opened => {
        last = opened.me;
        saveLastMe(platform, opened.me, now());
        return opened;
      },
      (error: unknown) => {
        // A failed sign-in isn't kept, so the next screen tries again.
        current = null;
        if (error instanceof SignInError && error.problem === 'token-refused') {
          platform.tokenRefused();
        }
        throw error;
      },
    );
    return current;
  }

  return {
    hasToken: () => platform.readToken() !== '',
    session,
    reconnect() {
      const previous = current;
      current = null;
      void previous?.then(s => s.connection.close()).catch(() => {});
      if (platform.readToken() === '') {
        const me = lastMe();
        if (me) {
          savedFor(platform, me.id, now).clear();
        }
        forgetLastMe(platform);
        last = null;
        saved = null;
      }
    },
    lastMe,
    saved() {
      const me = lastMe();
      if (!me) {
        return null;
      }
      if (saved?.playerId !== me.id) {
        saved = { playerId: me.id, store: savedFor(platform, me.id, now) };
      }
      return saved.store;
    },
    reviews() {
      const me = lastMe();
      return me ? reviewsFor(platform, me.id) : null;
    },
    server: () => platform.ogsServer(),
    online: () => isOnline,
    setOnline(online) {
      if (online === isOnline) {
        return;
      }
      isOnline = online;
      if (online) {
        // Signing in failed (current is null) or the connection is open: wake its socket.
        void current?.then(s => s.connection.networkBack()).catch(() => {});
      }
      for (const listener of networkListeners) {
        listener(online);
      }
    },
    watchNetwork(listener) {
      networkListeners.add(listener);
      return () => networkListeners.delete(listener);
    },
  };
}
