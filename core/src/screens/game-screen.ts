// One game as a screen. It owns the rules of interaction: a tap previews a stone only on my turn
// and only where it's legal, Submit sends the previewed stone, a tap while scoring marks a whole
// group, and the board always shows the server's record plus at most one previewed stone.
import type { Account } from '../account.ts';
import { clockText } from '../game/clock.ts';
import type { GameClock } from '../game/clock.ts';
import { colorOfPlayer, opponentOf, samePoint } from '../game/game-record.ts';
import type { Color, GameRecord, Player, Point } from '../game/game-record.ts';
import { groupAt, isSupportedSize, legalityOf, positionOf } from '../game/rules.ts';
import type { GameChannel, GameUpdate, OgsConnection } from '../ogs/connection.ts';
import type { ActionButton, BoardView, GameIntent, GameView, PlayerLine, Screen } from './views.ts';

export type GameScreen = Screen<GameView, GameIntent>;

export interface GameScreenOptions {
  /** Server time in ms. Defaults to the connection's measure of it. */
  readonly now?: () => number;
  /** How often to redraw a running clock, in ms. Defaults to every second; 0 turns it off (for tests). */
  readonly clockTick?: number;
}

const BUTTONS = {
  submit: { action: 'submit', label: 'Submit', confirmLabel: null, primary: true },
  cancel: { action: 'cancel', label: 'Cancel', confirmLabel: null, primary: false },
  pass: { action: 'pass', label: 'Pass', confirmLabel: 'Tap again to pass', primary: false },
  resign: { action: 'resign', label: 'Resign', confirmLabel: 'Tap again to resign', primary: false },
  acceptScore: { action: 'accept-score', label: 'Accept score', confirmLabel: null, primary: true },
  resumePlay: { action: 'resume-play', label: 'Resume play', confirmLabel: null, primary: false },
} as const satisfies Record<string, ActionButton>;

export function openGameScreen(account: Account, gameId: number, options: GameScreenOptions = {}): GameScreen {
  const listeners = new Set<(view: GameView) => void>();
  let connection: OgsConnection | null = null;
  let channel: GameChannel | null = null;
  let me: Player | null = null;
  let record: GameRecord | null = null;
  let clock: GameClock | null = null;
  let preview: Point | null = null;
  /** Something to say that overrides the usual line: a refusal, "Sending…". Cleared by the next record. */
  let notice = 'Connecting…';
  let closed = false;

  const now = (): number => options.now?.() ?? connection?.serverNow() ?? Date.now();

  function emit(): void {
    const view = viewOf();
    for (const listener of listeners) {
      listener(view);
    }
  }

  function myColor(): Color | null {
    return record && me ? colorOfPlayer(record, me.id) : null;
  }

  function isMyTurn(): boolean {
    return record?.phase === 'playing' && record.nextColor === myColor();
  }

  function receive(update: GameUpdate): void {
    switch (update.kind) {
      case 'record':
        preview = null;
        notice = problemWith(update.record);
        record = notice ? null : update.record;
        break;
      case 'unsupported':
        record = null;
        notice = update.reason;
        break;
      case 'clock':
        clock = update.clock;
        break;
      case 'refused':
        preview = null;
        notice = `OGS: ${update.reason}`;
        break;
    }
    emit();
  }

  function dispatch(intent: GameIntent): void {
    if (!record || !channel) {
      return;
    }
    const mine = myColor();
    if (intent.type === 'tap') {
      tap(record, channel, mine, intent.point);
    } else if (record.phase === 'playing' && mine) {
      // The notice is set before sending: the server's answer may arrive at once and replace it.
      if (intent.type === 'submit' && preview && isMyTurn()) {
        notice = 'Sending…';
        channel.play(preview);
      } else if (intent.type === 'cancel') {
        preview = null;
        notice = '';
      } else if (intent.type === 'pass' && isMyTurn()) {
        preview = null;
        notice = 'Sending…';
        channel.pass();
      } else if (intent.type === 'resign') {
        notice = 'Sending…';
        channel.resign();
      }
    } else if (record.phase === 'scoring' && mine) {
      if (intent.type === 'accept-score') {
        notice = 'Waiting for your opponent to accept.';
        channel.acceptScore();
      } else if (intent.type === 'resume-play') {
        channel.resumePlay();
      }
    }
    emit();
  }

  function tap(current: GameRecord, live: GameChannel, mine: Color | null, point: Point): void {
    if (!mine) {
      notice = 'You are watching this game.';
    } else if (current.phase === 'playing') {
      if (!isMyTurn()) {
        notice = 'Not your move.';
        return;
      }
      const legality = legalityOf(current, point);
      if (legality.legal) {
        preview = point;
        notice = '';
      } else {
        notice = legality.reason;
      }
    } else if (current.phase === 'scoring') {
      // A tap marks the whole group: dead if it was alive, alive again if it was marked dead.
      const group = groupAt(current, point);
      if (group.length > 0) {
        const markedDead = group.some(stone => current.deadStones.some(dead => samePoint(dead, stone)));
        live.markStones(group, !markedDead);
      }
    }
  }

  function viewOf(): GameView {
    const mine = myColor();
    return {
      gameId,
      players: { black: playerLine('black'), white: playerLine('white') },
      myColor: mine,
      board: boardOf(),
      record,
      message: notice || defaultMessage(mine),
      actions: actionsFor(mine),
    };
  }

  function playerLine(color: Color): PlayerLine {
    const playing = record?.phase === 'playing';
    return {
      name: record?.players[color].name ?? '',
      clock: playing && clock ? clockText(clock, color, now()) : '',
      toMove: playing && record?.nextColor === color,
    };
  }

  function boardOf(): BoardView | null {
    if (!record) {
      return null;
    }
    return { ...positionOf(record, preview), preview: preview ? { ...preview, color: record.nextColor } : null };
  }

  function defaultMessage(mine: Color | null): string {
    if (!record) {
      return '';
    }
    switch (record.phase) {
      case 'playing':
        if (!mine) {
          return `${record.players[record.nextColor].name} to move.`;
        }
        if (isMyTurn()) {
          return preview ? 'Submit to play there, or tap somewhere else.' : 'Your move.';
        }
        return `Waiting for ${record.players[opponentOf(mine)].name}.`;
      case 'scoring':
        return 'Tap groups to mark them dead or alive, then accept the score.';
      case 'finished':
        return resultText(record, mine);
    }
  }

  function actionsFor(mine: Color | null): ReadonlyArray<ActionButton> {
    if (!record || !mine) {
      return [];
    }
    if (record.phase === 'playing') {
      if (!isMyTurn()) {
        return [BUTTONS.resign];
      }
      return preview ? [BUTTONS.submit, BUTTONS.cancel, BUTTONS.resign] : [BUTTONS.pass, BUTTONS.resign];
    }
    return record.phase === 'scoring' ? [BUTTONS.acceptScore, BUTTONS.resumePlay] : [];
  }

  account
    .connection()
    .then(opened => {
      if (closed) {
        return;
      }
      connection = opened;
      me = opened.me;
      notice = 'Loading the game…';
      channel = opened.openGame(gameId, receive);
      emit();
    })
    .catch((error: unknown) => {
      notice = error instanceof Error ? error.message : String(error);
      emit();
    });

  const tick = options.clockTick ?? 1000;
  const ticker = tick > 0 ? setInterval(() => clock?.running && emit(), tick) : undefined;

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(viewOf());
      return () => listeners.delete(listener);
    },
    dispatch,
    close() {
      closed = true;
      clearInterval(ticker);
      listeners.clear();
      channel?.close();
    },
  };
}

/** Why a record from the server can't be shown, or '' if it can. Checked once, so views never fail. */
function problemWith(record: GameRecord): string {
  if (!isSupportedSize(record.size)) {
    return `This app shows 9×9, 13×13 and 19×19 boards; this game is ${record.size}×${record.size}.`;
  }
  try {
    positionOf(record);
    return '';
  } catch (error) {
    return `This game could not be replayed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function resultText(record: GameRecord, mine: Color | null): string {
  const winner = record.result?.winner;
  if (!winner) {
    return 'Game over.';
  }
  const reason = record.result?.reason ? ` by ${record.result.reason}` : '';
  const outcome = mine ? (winner === mine ? ' You won.' : ' You lost.') : '';
  return `${winner === 'black' ? 'Black' : 'White'} won${reason}.${outcome}`;
}
