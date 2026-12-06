import { createBoard, play } from '@kiranpg/goban';
import type { Action, Board, Game, Point, Result } from '@kiranpg/goban';
import type { GobanSocket } from 'goban-engine';
import { clockText } from '../clock.ts';
import type { OgsClock } from '../clock.ts';
import { colorOf, encodePoint, encodePoints, groupAt, PASS, toGame } from '../convert.ts';
import type { OgsGameData, OgsMove, OgsPhase } from '../convert.ts';
import { confirmButton, h } from '../dom.ts';
import { connect, serverNow } from '../ogs.ts';
import type { Player } from '../ogs.ts';
import { boardStyle } from '../prefs.ts';

/**
 * One game. OGS is the authority: the board is controlled, so a tap only previews a stone, Submit
 * sends it, and the board changes when the server sends the move back. Every update replays the
 * game from OGS's data (toGame), so what's shown is always what the server says.
 */
export function showGame(root: HTMLElement, gameId: number): () => void {
  const blackRow = playerRow();
  const whiteRow = playerRow();
  const boardBox = h('div', { class: 'board' });
  const status = h('p', { class: 'status' }, 'Connecting…');
  const actions = h('div', { class: 'actions' });
  root.append(h('header', {}, h('a', { href: '#/' }, '‹ Games'), h('h1', {}, `Game ${gameId}`)), whiteRow.element, boardBox, blackRow.element, status, actions);

  let socket: GobanSocket | null = null;
  let me: Player | null = null;
  let data: OgsGameData | null = null;
  let clock: OgsClock | null = null;
  /** The game as the server has it; the board shows this, or a preview of `pending` on top of it. */
  let confirmed: Game | null = null;
  let pending: Point | null = null;
  let board: Board | null = null;
  let stopped = false;

  function myColor(): 'black' | 'white' | null {
    return data && me ? colorOf(data, me.id) : null;
  }

  function myTurn(): boolean {
    return confirmed !== null && data?.phase === 'play' && confirmed.toPlay === myColor();
  }

  function onIntent(action: Action): Result | void {
    if (!data || !confirmed) {
      return;
    }
    if (data.phase === 'play' && action.type === 'play') {
      if (!myTurn()) {
        status.textContent = myColor() ? 'Not your move.' : 'You are watching this game.';
        return;
      }
      const result = play(confirmed, action.point);
      if (result.ok) {
        pending = action.point;
        renderActions();
      }
      // An ok result shows the preview; a refusal (ko, occupied…) shows its reason under the board.
      return result;
    }
    if (data.phase === 'stone removal' && action.type === 'markGroup') {
      const group = groupAt(confirmed, action.point);
      if (group) {
        socket?.send('game/removed_stones/set', { game_id: gameId, removed: group.status !== 'dead', stones: encodePoints(group.stones) });
      }
    }
  }

  function submit(move: string): void {
    socket?.send('game/move', { game_id: gameId, move });
    status.textContent = 'Sending…';
  }

  function cancelPending(): void {
    pending = null;
    if (board && confirmed) {
      board.show(confirmed);
    }
    renderActions();
  }

  /** Replays the game from OGS's data and shows it. */
  async function rebuild(): Promise<void> {
    if (!data) {
      return;
    }
    const converted = toGame(data);
    if (!converted.ok) {
      status.textContent = converted.reason;
      return;
    }
    confirmed = converted.game;
    pending = null;
    if (board) {
      board.show(confirmed);
    } else {
      board = await createBoard(boardBox, {
        game: confirmed,
        label: `Game ${gameId}`,
        style: boardStyle(),
        navigation: false,
        sound: true,
      });
      if (stopped) {
        board.destroy();
        return;
      }
      board.onIntent(onIntent);
    }
    renderPlayers();
    renderActions();
  }

  function renderPlayers(): void {
    if (!data) {
      return;
    }
    const toPlay = data.phase === 'play' ? confirmed?.toPlay : null;
    blackRow.set(data.players.black.username, 'black', toPlay === 'black', clockFor(data.black_player_id));
    whiteRow.set(data.players.white.username, 'white', toPlay === 'white', clockFor(data.white_player_id));
  }

  function clockFor(playerId: number): string {
    return clock && socket && data?.phase === 'play' ? clockText(clock, playerId, serverNow(socket)) : '';
  }

  function renderActions(): void {
    if (!data) {
      return;
    }
    const buttons: Array<HTMLElement> = [];
    if (data.phase === 'play' && myColor()) {
      if (pending) {
        const point = pending;
        buttons.push(
          h('button', { type: 'button', class: 'primary', onclick: () => submit(encodePoint(point)) }, 'Submit'),
          h('button', { type: 'button', onclick: cancelPending }, 'Cancel'),
        );
        status.textContent = 'Preview: Submit to play it.';
      } else {
        status.textContent = myTurn() ? 'Your move.' : 'Waiting for your opponent.';
      }
      if (myTurn() && !pending) {
        buttons.push(confirmButton('Pass', 'Tap again to pass', () => submit(PASS)));
      }
      buttons.push(confirmButton('Resign', 'Tap again to resign', () => socket?.send('game/resign', { game_id: gameId })));
    } else if (data.phase === 'stone removal') {
      status.textContent = 'Scoring: tap a group to mark it dead or alive, then accept.';
      if (myColor()) {
        buttons.push(
          h('button', { type: 'button', class: 'primary', onclick: () => socket?.send('game/removed_stones/accept', { game_id: gameId, stones: data?.removed ?? '', strict_seki_mode: false }) }, 'Accept'),
          h('button', { type: 'button', onclick: () => socket?.send('game/removed_stones/reject', { game_id: gameId }) }, 'Resume play'),
        );
      }
    } else if (data.phase === 'finished') {
      status.textContent = finishedText(data, me);
    }
    actions.replaceChildren(...buttons);
  }

  // Server events for this game.
  const events = {
    gamedata: (gamedata: OgsGameData): void => {
      data = gamedata;
      void rebuild();
    },
    move: (message: { move: OgsMove }): void => {
      if (!data) {
        return;
      }
      // Every move comes from the server, our own included (it echoes them), so each is appended
      // as it arrives, as OGS's own client does. A reconnect sends the whole gamedata again.
      data.moves = [...data.moves, message.move];
      void rebuild();
    },
    clock: (message: OgsClock): void => {
      clock = message;
      renderPlayers();
    },
    phase: (phase: OgsPhase): void => {
      if (data) {
        data.phase = phase;
        void rebuild();
      }
    },
    removed: (message: { all_removed?: string } | { strict_seki_mode: boolean }): void => {
      if (data && 'all_removed' in message && message.all_removed !== undefined) {
        data.removed = message.all_removed;
        void rebuild();
      }
    },
    accepted: (message: { phase: OgsPhase; stones: string; winner: number; outcome: string }): void => {
      if (data) {
        Object.assign(data, { phase: message.phase, removed: message.stones, winner: message.winner, outcome: message.outcome });
        void rebuild();
      }
    },
    error: (message: string): void => {
      status.textContent = `OGS: ${message}`;
      cancelPending();
    },
  };
  const subscriptions: Array<[string, (...args: Array<never>) => void]> = [
    [`game/${gameId}/gamedata`, events.gamedata],
    [`game/${gameId}/move`, events.move],
    [`game/${gameId}/clock`, events.clock],
    [`game/${gameId}/phase`, events.phase],
    [`game/${gameId}/removed_stones`, events.removed],
    [`game/${gameId}/removed_stones_accepted`, events.accepted],
    [`game/${gameId}/error`, events.error],
  ];
  const join = (): void => socket?.send('game/connect', { game_id: gameId, chat: false });

  void connect()
    .then(session => {
      if (stopped) {
        return;
      }
      socket = session.socket;
      me = session.me;
      for (const [event, handler] of subscriptions) {
        // oxlint-disable-next-line typescript/no-explicit-any -- The event names are built from the game id, which GobanSocket's typed keys can't express here.
        session.socket.on(event as any, handler as any);
      }
      // Join now, and again after every reconnect, which makes the server send gamedata afresh.
      session.socket.on('connect', join);
      if (session.socket.connected) {
        join();
      }
    })
    .catch((error: unknown) => {
      status.textContent = error instanceof Error ? error.message : String(error);
    });

  const ticker = setInterval(renderPlayers, 1000);

  return () => {
    stopped = true;
    clearInterval(ticker);
    board?.destroy();
    if (socket) {
      for (const [event, handler] of subscriptions) {
        // oxlint-disable-next-line typescript/no-explicit-any -- As in subscribe, above.
        socket.off(event as any, handler as any);
      }
      socket.off('connect', join);
      socket.send('game/disconnect', { game_id: gameId });
    }
  };
}

/** A player's name, stone and clock above or below the board. */
interface PlayerRow {
  readonly element: HTMLElement;
  set(name: string, color: 'black' | 'white', toMove: boolean, clock: string): void;
}

function playerRow(): PlayerRow {
  const stone = h('span', { class: 'stone' });
  const name = h('span', { class: 'who' });
  const clock = h('span', { class: 'clock' });
  const element = h('div', { class: 'player' }, stone, name, clock);
  return {
    element,
    set(text: string, color: 'black' | 'white', toMove: boolean, time: string) {
      stone.className = `stone ${color}`;
      name.textContent = text;
      clock.textContent = time;
      element.classList.toggle('to-move', toMove);
    },
  };
}

function finishedText(data: OgsGameData, me: Player | null): string {
  const winner = data.winner === data.black_player_id || data.winner === 'black' ? 'Black' : data.winner === data.white_player_id || data.winner === 'white' ? 'White' : null;
  const mine = me && data.winner === me.id ? ' You won.' : me && winner ? ' You lost.' : '';
  return winner ? `${winner} won${data.outcome ? ` by ${data.outcome}` : ''}.${colorOf(data, me?.id ?? -1) ? mine : ''}` : 'Game over.';
}
