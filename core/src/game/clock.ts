// Game clocks: how much time each player has, and how it reads as text. Times are in seconds;
// moments are server time in milliseconds.
import type { Color } from './game-record.ts';

/** A player's time, in whichever system the game uses. */
export type PlayerTime =
  /** Absolute and Fischer: one bank of time (Fischer adds to it after each move, on the server). */
  | { readonly system: 'main'; readonly seconds: number }
  /** Byo-yomi: main time, then periods of fixed length; overrunning a period uses it up. */
  | { readonly system: 'byo-yomi'; readonly seconds: number; readonly periods: number; readonly periodSeconds: number }
  /** Canadian: main time, then blocks of time for a number of moves. */
  | { readonly system: 'canadian'; readonly seconds: number; readonly blockSeconds: number; readonly blockMoves: number }
  /** Simple: a fixed time for every move. */
  | { readonly system: 'per-move'; readonly seconds: number };

export interface GameClock {
  /** Whose clock is running; null while paused. */
  readonly running: Color | null;
  /** When the running clock started: the time of the last move. */
  readonly startedAt: number;
  readonly times: Readonly<Record<Color, PlayerTime | null>>;
}

/** The time left after `elapsed` seconds on the clock. Time never goes below zero. */
export function timeLeft(time: PlayerTime, elapsed: number): PlayerTime {
  const seconds = time.seconds - elapsed;
  if (seconds >= 0 || time.system === 'main' || time.system === 'per-move') {
    return { ...time, seconds: Math.max(0, seconds) };
  }
  const over = -seconds;
  if (time.system === 'byo-yomi') {
    if (time.periodSeconds <= 0) {
      return { ...time, seconds: 0, periods: 0 };
    }
    const periodsUsed = Math.floor(over / time.periodSeconds);
    const periods = Math.max(0, time.periods - periodsUsed);
    // The period in progress shows what's left of it; with none left, nothing is.
    return { ...time, seconds: 0, periods, periodSeconds: periods === 0 ? 0 : time.periodSeconds - (over % time.periodSeconds) };
  }
  return { ...time, seconds: 0, blockSeconds: Math.max(0, time.blockSeconds - over) };
}

/** A player's clock at the moment `now`, as text: "4:05", "2h 05m", "3d 4h", "2×0:30"… */
export function clockText(clock: GameClock, color: Color, now: number): string {
  const time = clock.times[color];
  if (!time) {
    return '';
  }
  const elapsed = clock.running === color ? Math.max(0, (now - clock.startedAt) / 1000) : 0;
  return describeTime(timeLeft(time, elapsed));
}

export function describeTime(time: PlayerTime): string {
  switch (time.system) {
    case 'main':
    case 'per-move':
      return durationText(time.seconds);
    case 'byo-yomi':
      return time.seconds > 0
        ? `${durationText(time.seconds)} + ${time.periods}×${durationText(time.periodSeconds)}`
        : `${time.periods}×${durationText(time.periodSeconds)}`;
    case 'canadian':
      return time.seconds > 0 ? durationText(time.seconds) : `${durationText(time.blockSeconds)} / ${time.blockMoves}`;
  }
}

/** Seconds as "4:05" under an hour, "2h 05m" under a day, then "3d 4h". */
export function durationText(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}
