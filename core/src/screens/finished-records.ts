// Saving finished games' records in the background, so the latest can be looked back at offline
// even if they were never opened. A finished game doesn't change, so each is fetched once.
import type { FinishedGame } from '../game/game-record.ts';
import type { OgsConnection } from '../ogs/connection.ts';
import type { Saved } from '../saved.ts';

/** How many of my most recently finished games have their records saved. */
export const RECENT_SAVED = 20;

/** Saves whichever of these games' records aren't saved yet, one request at a time. A failure stops it; the rest wait for next time. */
export async function saveFinishedRecords(connection: OgsConnection, saved: Saved, games: ReadonlyArray<FinishedGame>): Promise<void> {
  for (const game of games.slice(0, RECENT_SAVED)) {
    if (saved.hasFinishedGame(game.id)) {
      continue;
    }
    try {
      const record = await connection.gameRecord(game.id);
      if (record.phase === 'finished') {
        saved.writeGame({ record, clock: null });
      }
    } catch {
      return;
    }
  }
}
