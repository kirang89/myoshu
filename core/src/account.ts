// The signed-in account: the saved token and one shared connection to OGS. Screens ask it for the
// connection; it signs in the first time and again after the token changes.
import { signIn } from './ogs/connection.ts';
import type { OgsConnection } from './ogs/connection.ts';
import type { Platform } from './platform.ts';
import type { Player } from './game/game-record.ts';

export interface Account {
  hasToken(): boolean;
  /** The connection, signing in first if needed. Rejects with a SignInError saying what to do. */
  connection(): Promise<OgsConnection>;
  /** Saves a new token and signs in with it, resolving to who it belongs to. */
  useToken(token: string): Promise<Player>;
}

export type SignIn = (platform: Platform) => Promise<OgsConnection>;

export function createAccount(platform: Platform, connect: SignIn = signIn): Account {
  let current: Promise<OgsConnection> | null = null;

  function connection(): Promise<OgsConnection> {
    current ??= connect(platform).catch((error: unknown) => {
      // A failed sign-in isn't kept, so the next screen tries again.
      current = null;
      throw error;
    });
    return current;
  }

  return {
    hasToken: () => platform.readToken() !== '',
    connection,
    async useToken(token) {
      const previous = current;
      current = null;
      void previous?.then(c => c.close()).catch(() => {});
      platform.saveToken(token.trim());
      return (await connection()).me;
    },
  };
}
