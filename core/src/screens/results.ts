// How a finished game is put into words, for the lists and the review: "Won by 6.5", "Lost on
// time", "White won by resignation", and when it ended: "3 Dec", "December".
import type { Color, FinishedGame, GameResult, Player } from '../game/game-record.ts';
import type { FinishedGameEntry, Outcome } from './views.ts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A result in words, and whether I won. */
export interface ResultWords {
  readonly text: string;
  readonly outcome: Outcome;
}

/**
 * The result from my side ("Won by 6.5", "Lost by resignation"), or from both when I didn't play
 * ("Black won by 6.5"), and whether I won.
 */
export function resultLine(result: GameResult, mine: Color | null, annulled = false): ResultWords {
  if (isCancelled(result)) {
    return { text: 'Cancelled', outcome: 'none' };
  }
  if (annulled || result.winner === null) {
    return { text: annulled ? 'Annulled' : 'No result', outcome: 'none' };
  }
  const how = howText(result.reason);
  if (mine === null) {
    return { text: `${result.winner === 'black' ? 'Black' : 'White'} won${how}`, outcome: 'none' };
  }
  const won = result.winner === mine;
  return { text: `${won ? 'Won' : 'Lost'}${how}`, outcome: won ? 'won' : 'lost' };
}

/**
 * A game called off near its start. OGS names a winner for it, but it counts for no one (and OGS
 * annuls it), so nobody is said to have won.
 */
export function isCancelled(result: GameResult): boolean {
  return /^cancel/i.test(result.reason.trim());
}

/** OGS's outcome as the end of a sentence: ' by resignation', ' on time', ' by 6.5'; '' if there's none. */
function howText(reason: string): string {
  const points = /^(\d+(?:\.\d+)?) points?$/i.exec(reason.trim());
  if (points) {
    return ` by ${points[1]}`;
  }
  const lower = reason.trim().toLowerCase();
  if (lower === 'timeout') {
    return ' on time';
  }
  return lower ? ` by ${lower}` : '';
}

/** A day, as "3 Dec", with the year when it isn't this one: "3 Dec 2025". In the device's time zone. */
export function dateText(when: number, now: number): string {
  const date = new Date(when);
  const year = date.getFullYear() === new Date(now).getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${date.getDate()} ${MONTHS[date.getMonth()]?.slice(0, 3)}${year}`;
}

/** A month, as "December", with the year when it isn't this one: "December 2025". */
export function monthText(when: number, now: number): string {
  const date = new Date(when);
  const year = date.getFullYear() === new Date(now).getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${MONTHS[date.getMonth()]}${year}`;
}

/** One of my finished games as a list entry; null for a game I didn't play in. */
export function finishedEntry(game: FinishedGame, me: Player, now: number): FinishedGameEntry | null {
  const myColor: Color | null = game.players.black.id === me.id ? 'black' : game.players.white.id === me.id ? 'white' : null;
  if (!myColor) {
    return null;
  }
  const { text, outcome } = resultLine(game.result, myColor, game.annulled);
  const ended = game.result.ended;
  const size = `${game.width}×${game.height}`;
  return {
    gameId: game.id,
    opponent: game.players[myColor === 'black' ? 'white' : 'black'].name,
    myColor,
    width: game.width,
    height: game.height,
    details: ended === null ? size : `${size} · ${dateText(ended, now)}`,
    result: text,
    outcome,
  };
}
