// Challenges: games offered on OGS that anyone eligible can accept, and the words and numbers that
// describe them. Nothing here knows OGS's formats; src/ogs/wire-format.ts translates to and from
// these types.
import type { Color, Player } from './game-record.ts';

/** A game's time control. Times are in seconds. */
export type TimeControl =
  /** A bank of time that grows by `increment` after each move, up to `maxTime`. */
  | { readonly system: 'fischer'; readonly initialTime: number; readonly increment: number; readonly maxTime: number }
  /** Main time, then `periods` periods of `periodTime`; overrunning a period uses it up. */
  | { readonly system: 'byo-yomi'; readonly mainTime: number; readonly periodTime: number; readonly periods: number }
  /** A fixed time for every move. */
  | { readonly system: 'per-move'; readonly perMove: number }
  /** Main time, then `periodTime` for every `stonesPerPeriod` moves. */
  | { readonly system: 'canadian'; readonly mainTime: number; readonly periodTime: number; readonly stonesPerPeriod: number }
  /** One bank of time for the whole game. */
  | { readonly system: 'absolute'; readonly totalTime: number }
  | { readonly system: 'none' };

/** The colour the challenge's creator plays: OGS picks by rank ('automatic') or at random, or the creator chose. */
export type CreatorColor = Color | 'automatic' | 'random';

/** OGS's rule sets. */
export type Rules = 'japanese' | 'chinese' | 'aga' | 'korean' | 'nz' | 'ing';

export const RULES_NAMES: Readonly<Record<Rules, string>> = {
  japanese: 'Japanese',
  chinese: 'Chinese',
  aga: 'AGA',
  korean: 'Korean',
  nz: 'New Zealand',
  ing: 'Ing',
};

/** A handicap of AUTOMATIC_HANDICAP lets OGS choose it from the players' ranks. */
export const AUTOMATIC_HANDICAP = -1;

/** A challenge waiting on OGS for someone to accept it. */
export interface OpenChallenge {
  readonly id: number;
  /** The game OGS made for the challenge, which starts when someone accepts. */
  readonly gameId: number;
  readonly name: string;
  readonly creator: Player;
  /** OGS's rank number: below 30 is kyu (29 is 1k), 30 and up is dan (30 is 1d). */
  readonly creatorRank: number;
  readonly creatorPro: boolean;
  /** Who can accept: ranks from minRank to maxRank. */
  readonly minRank: number;
  readonly maxRank: number;
  readonly width: number;
  readonly height: number;
  readonly ranked: boolean;
  /** Stones, or AUTOMATIC_HANDICAP. */
  readonly handicap: number;
  /** Null when OGS sets komi itself. */
  readonly komi: number | null;
  readonly rules: string;
  readonly creatorColor: CreatorColor;
  readonly time: TimeControl;
  /** Days per move rather than minutes: the game can wait between moves. */
  readonly correspondence: boolean;
  /** A team (rengo) game. */
  readonly teams: boolean;
  /** Only people with the invitation link can accept. */
  readonly inviteOnly: boolean;
}

/** A challenge to post, for anyone in the rank range to accept. Correspondence only. */
export interface NewChallenge {
  /** '' lets OGS name it. */
  readonly name: string;
  readonly size: number;
  readonly rules: Rules;
  readonly ranked: boolean;
  /** Stones, or AUTOMATIC_HANDICAP. */
  readonly handicap: number;
  /** Null lets OGS set it. */
  readonly komi: number | null;
  readonly creatorColor: CreatorColor;
  readonly minRank: number;
  readonly maxRank: number;
  readonly time: TimeControl;
  readonly pauseOnWeekends: boolean;
}

/** A challenge just posted: its id, and the game that starts when someone accepts it. */
export interface CreatedChallenge {
  readonly challengeId: number;
  readonly gameId: number;
}

/** Rank numbers that stand for "anyone": OGS's own form posts these when ranks aren't limited. */
export const ANY_RANK = { min: -1000, max: 1000 } as const;

/** An OGS rank number as people write it: "5k", "2d", "3p". */
export function rankText(rank: number, pro = false): string {
  if (pro) {
    return `${Math.max(1, Math.floor(rank - 36))}p`;
  }
  return rank < 30 ? `${Math.ceil(30 - rank)}k` : `${Math.floor(rank - 29)}d`;
}

/** Who can accept, as text: "Any rank" or "12k–4k". */
export function rankRangeText(minRank: number, maxRank: number): string {
  // OGS keeps ranks between 30k and 9d, so a range past both ends is anyone.
  if (minRank <= 0 && maxRank >= 38) {
    return 'Any rank';
  }
  return minRank === maxRank ? rankText(minRank) : `${rankText(minRank)}–${rankText(maxRank)}`;
}

const DAY = 86_400;
const HOUR = 3600;

const WEEK = 7 * DAY;

/** A length of time in words, as OGS writes it but in full: "1 week 1 day", "3 days", "1½ days", "12 hours". */
export function durationWords(seconds: number): string {
  if (seconds >= WEEK && seconds % DAY === 0) {
    const days = (seconds % WEEK) / DAY;
    return `${counted(Math.floor(seconds / WEEK), 'week')}${days > 0 ? ` ${counted(days, 'day')}` : ''}`;
  }
  if (seconds >= DAY && seconds % (DAY / 2) === 0) {
    return counted(seconds / DAY, 'day');
  }
  if (seconds >= HOUR && seconds % (HOUR / 2) === 0) {
    return counted(seconds / HOUR, 'hour');
  }
  return counted(Math.round(seconds / 60), 'minute');
}

function counted(amount: number, unit: string): string {
  const whole = Math.floor(amount);
  const half = amount - whole >= 0.5 ? '½' : '';
  return `${whole === 0 && half ? '' : whole}${half} ${unit}${amount === 1 ? '' : 's'}`;
}

/** A time control in a few words, for a list: "3 days + 1 day", "1 day per move". */
export function timeSummary(time: TimeControl): string {
  switch (time.system) {
    case 'fischer':
      return `${durationWords(time.initialTime)} + ${durationWords(time.increment)}`;
    case 'byo-yomi':
      return time.mainTime > 0
        ? `${durationWords(time.mainTime)} + ${time.periods}×${durationWords(time.periodTime)}`
        : `${time.periods}×${durationWords(time.periodTime)}`;
    case 'per-move':
      return `${durationWords(time.perMove)} per move`;
    case 'canadian':
      return `${durationWords(time.mainTime)} + ${durationWords(time.periodTime)} per ${time.stonesPerPeriod} moves`;
    case 'absolute':
      return `${durationWords(time.totalTime)} in total`;
    case 'none':
      return 'No time limit';
  }
}

/** A time control in full, for a confirmation: "3 days, plus 1 day per move, up to 1 week". */
export function timeDescription(time: TimeControl): string {
  switch (time.system) {
    case 'fischer':
      return `${durationWords(time.initialTime)}, plus ${durationWords(time.increment)} per move, up to ${durationWords(time.maxTime)}`;
    case 'byo-yomi': {
      const periods = `${time.periods} period${time.periods === 1 ? '' : 's'} of ${durationWords(time.periodTime)}`;
      return time.mainTime > 0 ? `${durationWords(time.mainTime)}, then ${periods}` : periods;
    }
    case 'canadian':
      return `${durationWords(time.mainTime)}, then ${durationWords(time.periodTime)} for every ${time.stonesPerPeriod} moves`;
    default:
      return timeSummary(time);
  }
}
