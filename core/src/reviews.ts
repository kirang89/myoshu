// Reviews of finished games (game/review.ts), kept on this phone. Unlike saved.ts, these are
// records, not a cache: nothing else has them (nothing is sent to OGS), so losing one loses the
// person's work. They live in the host's storage (Platform.loadStored) under keys of their own,
// per OGS server and per player, which saved.ts's indexes never list, so signing out (Saved.clear)
// leaves them be and they are there again on signing back in. A review is saved whole after every
// change.
import { reviewFromSaved, savedReview } from './game/review.ts';
import type { Review, SavedReview } from './game/review.ts';
import type { Platform } from './platform.ts';

/** Bump when a saved review changes shape; older ones are then read by a migration, never dropped. */
const VERSION = 1;

export interface ReviewStore {
  /** The game's review as last saved, or null if there is none (or it can't be read). */
  load(gameId: number): Review | null;
  /** Saves the review; false if the host's storage refused it (full). */
  save(gameId: number, review: Review): boolean;
}

export function reviewsFor(platform: Platform, playerId: number): ReviewStore {
  const keyOf = (gameId: number): string => `kimyou.review.${VERSION}|${platform.ogsServer()}|${playerId}|${gameId}`;
  return {
    load(gameId) {
      const text = platform.loadStored(keyOf(gameId));
      if (!text) {
        return null;
      }
      try {
        return reviewFromSaved(JSON.parse(text) as SavedReview);
      } catch {
        return null;
      }
    },
    save(gameId, review) {
      try {
        platform.saveStored(keyOf(gameId), JSON.stringify(savedReview(review)));
        return true;
      } catch {
        return false;
      }
    },
  };
}
