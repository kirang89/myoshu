// Clock text from OGS's game/:id/clock. Times in black_time/white_time are seconds; timestamps
// (last_move, expiration) are server milliseconds.

type ClockTime =
  | number
  | {
      thinking_time?: number;
      periods?: number;
      period_time?: number;
      period_time_left?: number;
      moves_left?: number;
      block_time?: number;
    };

export interface OgsClock {
  current_player: number;
  black_player_id: number;
  white_player_id: number;
  last_move: number;
  expiration: number;
  paused_since?: number;
  pause?: { paused?: boolean };
  black_time?: ClockTime;
  white_time?: ClockTime;
}

export function formatSeconds(total: number): string {
  const seconds = Math.max(0, Math.floor(total));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

/**
 * One player's clock as text. Only the player to move has time running: for them, the time since
 * the last move comes off main time first, then off byo-yomi periods.
 */
export function clockText(clock: OgsClock, playerId: number, now: number): string {
  const time = playerId === clock.black_player_id ? clock.black_time : clock.white_time;
  const running = clock.current_player === playerId && !clock.pause?.paused && clock.paused_since === undefined;
  const elapsed = running ? (now - clock.last_move) / 1000 : 0;

  if (time === undefined) {
    return '';
  }
  if (typeof time === 'number') {
    // Simple time: a fixed time per move, so the expiration says how long is left.
    return running ? formatSeconds((clock.expiration - now) / 1000) : formatSeconds(time);
  }

  let main = (time.thinking_time ?? 0) - elapsed;
  if (time.periods !== undefined && time.period_time !== undefined) {
    let periods = time.periods;
    let period = time.period_time;
    if (main < 0 && period > 0) {
      // Each period used up in full is lost; the one in progress shows what is left of it.
      const over = -main;
      main = 0;
      periods = Math.max(0, periods - Math.floor(over / period));
      period -= over % period;
    }
    return main > 0 ? `${formatSeconds(main)} + ${periods}×${formatSeconds(time.period_time)}` : `${periods}×${formatSeconds(period)}`;
  }
  if (time.block_time !== undefined && main <= 0) {
    return `${formatSeconds(time.block_time + main)} / ${time.moves_left ?? 0}`;
  }
  return formatSeconds(main);
}
