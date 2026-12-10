// The line a screen shows over data it saved earlier, rather than had from OGS just now.
import type { Account } from '../account.ts';
import { dateText } from './results.ts';

/** Where a screen's data stands. */
export interface Freshness {
  /** What's shown came from OGS in this run, and it's still connected. */
  readonly live: boolean;
  /** Asking OGS now. */
  readonly loading: boolean;
  /** When what's shown was saved (or last came from OGS); null if there's nothing. */
  readonly savedAt: number | null;
}

/**
 * "Offline · updated 10:42", or "Can't reach OGS · updated 3 Dec" when there's a network but OGS
 * didn't answer; '' while what's shown is live or being checked. With nothing saved it's '' too:
 * the screen's message says what went wrong.
 */
export function offlineNote(account: Account, freshness: Freshness, now: number): string {
  if (freshness.savedAt === null || (account.online() && (freshness.live || freshness.loading))) {
    return '';
  }
  const why = account.online() ? "Can't reach OGS" : 'Offline';
  return `${why} · updated ${whenText(freshness.savedAt, now)}`;
}

/** The time, as "10:42", if it was today; else the day, as "3 Dec". In the device's time zone. */
export function whenText(when: number, now: number): string {
  const date = new Date(when);
  if (date.toDateString() !== new Date(now).toDateString()) {
    return dateText(when, now);
  }
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}
