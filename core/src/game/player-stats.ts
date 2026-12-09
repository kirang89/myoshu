// A player's record on OGS: who they are, their rating, and every rated game as OGS's rating
// history lists it. Nothing here knows OGS's formats; src/ogs/wire-format.ts translates them.

/** A player as their profile shows them. */
export interface PlayerDetails {
  readonly id: number;
  readonly name: string;
  /** OGS's country code, lower case ("in", "us"), or '' when they gave none. */
  readonly country: string;
  /** An image URL for their avatar, or null if they have none. */
  readonly avatar: string | null;
  /** As OGS numbers ranks (see rankText). */
  readonly ranking: number;
  readonly professional: boolean;
  /** Their overall Glicko-2 rating and its deviation. */
  readonly rating: number;
  readonly deviation: number;
}

/** How a game ended: by resignation, by counting after both passed, on time, or otherwise (a moderator's decision, a disqualification…). */
export type Ending = 'resign' | 'points' | 'time' | 'other';

/** One rated game, as it moved the player's rating. */
export interface RatedGame {
  readonly gameId: number;
  /** When it ended, in ms. */
  readonly ended: number;
  readonly playedBlack: boolean;
  /** The player's rating and deviation after this game. */
  readonly rating: number;
  readonly deviation: number;
  readonly opponentRating: number;
  readonly outcome: 'won' | 'lost' | 'drawn';
  readonly ending: Ending;
}

/** A player's rated games, newest first. */
export interface RatingHistory {
  readonly games: ReadonlyArray<RatedGame>;
  /**
   * The list reaches back to the player's first game. OGS sends at most 5,000 games, so a very
   * active player's history stops short of the start.
   */
  readonly complete: boolean;
  /** Where the rating started, before any game (1500 ± 350), when the history reaches back that far. */
  readonly start: { readonly time: number; readonly rating: number; readonly deviation: number } | null;
}

/** How many finished games a player has (annulled ones left out), and the newest of them: enough to tell whether anything has changed. */
export interface FinishedTally {
  readonly count: number;
  readonly newestGameId: number | null;
}

/**
 * At this deviation or more OGS calls a rating provisional and doesn't trust the rank
 * (PROVISIONAL_RATING_CUTOFF in online-go.com's src/lib/rank_utils.ts; Goban has no rank utilities).
 */
export const PROVISIONAL_DEVIATION = 160;

/** OGS's rank number for a Glicko-2 rating (rating_to_rank in online-go.com's rank_utils.ts). */
export function rankOfRating(rating: number): number {
  return Math.log(Math.min(6000, Math.max(100, rating)) / 525) * 23.15;
}
