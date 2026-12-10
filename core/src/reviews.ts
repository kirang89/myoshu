// Reviews of finished games (game/review.ts), kept on this phone. Unlike saved.ts, these are
// records, not a cache: nothing else has them (nothing is sent to OGS), so losing one loses the
// person's work. So they're kept with Platform.saveRecord, which the host writes to disk before it
// answers, apart from the cache and untouched by signing out; per OGS server and per player, so
// they're there again on signing back in. A review is saved after every change.
//
// Reviews made before saveRecord existed are in the host's other storage (Platform.loadStored);
// they're read from there until the first change saves them as records.
import type { GameRecord } from './game/game-record.ts';
import { fitsRecord, reviewFromSaved, savedReview } from './game/review.ts';
import type { Review, SavedReview } from './game/review.ts';
import type { Platform } from './platform.ts';

export interface ReviewStore {
  /**
   * The game's review as last saved, if it fits the record (the same moves); else null. A saved
   * review that doesn't fit, or can't be read, is first copied aside under a key of its own, so
   * the next save can't lose it.
   */
  open(record: GameRecord): Review | null;
  /** Saves the review; false if the host couldn't (its storage is full or failing). */
  save(gameId: number, review: Review): boolean;
}

/** How many copies set aside one game can have; past that, the oldest is kept. */
const MAX_ASIDE = 20;

export function reviewsFor(platform: Platform, playerId: number): ReviewStore {
  const keyOf = (gameId: number): string => `review|${platform.ogsServer()}|${playerId}|${gameId}`;
  const legacyKeyOf = (gameId: number): string => `kimyou.review.1|${platform.ogsServer()}|${playerId}|${gameId}`;
  const setAside = (gameId: number, text: string): void => {
    for (let n = 1; n <= MAX_ASIDE; n += 1) {
      const key = `${keyOf(gameId)}|aside.${n}`;
      const there = platform.loadRecord(key);
      if (there === text) {
        return;
      }
      if (there === null) {
        platform.saveRecord(key, text);
        return;
      }
    }
  };
  return {
    open(record) {
      const text = platform.loadRecord(keyOf(record.id)) ?? platform.loadStored(legacyKeyOf(record.id));
      if (!text) {
        return null;
      }
      const review = read(text);
      if (review && fitsRecord(review, record)) {
        return review;
      }
      setAside(record.id, text);
      return null;
    },
    save(gameId, review) {
      try {
        return platform.saveRecord(keyOf(gameId), JSON.stringify(savedReview(review)));
      } catch {
        return false;
      }
    },
  };
}

/** A saved review's text back as a review, or null if it can't be read. */
function read(text: string): Review | null {
  try {
    return reviewFromSaved(JSON.parse(text) as SavedReview);
  } catch {
    return null;
  }
}
