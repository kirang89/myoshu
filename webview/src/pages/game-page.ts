import { openGameScreen } from '@core';
import type { Account, Color, GameView, PlayerLine } from '@core';
import { boardStyle } from '../board-style.ts';
import { actionButton, h } from '../dom.ts';
import { gobanBoard } from '../goban-board.ts';

/** One game: White's line, the board, Black's line, the message and the screen's buttons. */
export function showGamePage(root: HTMLElement, account: Account, gameId: number): () => void {
  const screen = openGameScreen(account, gameId);
  const rows = { black: playerRow(), white: playerRow() };
  const boardBox = h('div', { class: 'board' });
  const message = h('p', { class: 'status' });
  const actions = h('div', { class: 'actions' });
  root.append(h('header', {}, h('a', { href: '#/' }, '‹ Games'), h('h1', {}, `Game ${gameId}`)), rows.white.element, boardBox, rows.black.element, message, actions);

  const board = gobanBoard(boardBox, boardStyle(), `Game ${gameId}`, intent => screen.dispatch(intent));
  let shownActions = '';

  const stop = screen.subscribe((view: GameView) => {
    for (const color of ['black', 'white'] as const) {
      rows[color].show(view.players[color], color);
    }
    board.show(view);
    message.textContent = view.message;
    // Rebuilt only when the buttons change, so a button waiting for its second tap stays armed
    // while the clocks tick.
    const key = view.actions.map(a => a.action).join();
    if (key !== shownActions) {
      shownActions = key;
      actions.replaceChildren(...view.actions.map(button => actionButton(button, () => screen.dispatch({ type: button.action }))));
    }
  });

  return () => {
    stop();
    screen.close();
    board.destroy();
  };
}

/** A player's stone, name and clock, above or below the board. */
interface PlayerRow {
  readonly element: HTMLElement;
  show(line: PlayerLine, color: Color): void;
}

function playerRow(): PlayerRow {
  const stone = h('span', { class: 'stone' });
  const name = h('span', { class: 'who' });
  const clock = h('span', { class: 'clock' });
  const element = h('div', { class: 'player' }, stone, name, clock);
  return {
    element,
    show(line: PlayerLine, color: Color) {
      stone.className = `stone ${color}`;
      name.textContent = line.name;
      clock.textContent = line.clock;
      element.classList.toggle('to-move', line.toMove);
    },
  };
}
