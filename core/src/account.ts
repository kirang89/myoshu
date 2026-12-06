// The signed-in account: one shared connection to OGS, made with the host's token. Screens ask it
// for the connection; it signs in the first time, and again after reconnect().
import { signIn, SignInError } from './ogs/connection.ts';
import type { OgsConnection } from './ogs/connection.ts';
import type { Platform } from './platform.ts';

export interface Account {
  hasToken(): boolean;
  /** The connection, signing in first if needed. Rejects with a SignInError saying what went wrong. */
  connection(): Promise<OgsConnection>;
  /** Drops the connection, so the next one signs in with the host's current token (after signing in or out). */
  reconnect(): void;
}

export type SignIn = (platform: Platform) => Promise<OgsConnection>;

export function createAccount(platform: Platform, connect: SignIn = signIn): Account {
  let current: Promise<OgsConnection> | null = null;

  function connection(): Promise<OgsConnection> {
    current ??= connect(platform).catch((error: unknown) => {
      // A failed sign-in isn't kept, so the next screen tries again.
      current = null;
      if (error instanceof SignInError && error.problem === 'token-refused') {
        platform.tokenRefused();
      }
      throw error;
    });
    return current;
  }

  return {
    hasToken: () => platform.readToken() !== '',
    connection,
    reconnect() {
      const previous = current;
      current = null;
      void previous?.then(c => c.close()).catch(() => {});
    },
  };
}
