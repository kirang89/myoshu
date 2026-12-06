import { openGameScreen } from '@core';
import type { Account, Color, GameView, MoveNavigation, PlayerLine } from '@core';
import { boardStyle } from '../board-style.ts';
import { actionButton, h } from '../dom.ts';
import { gobanBoard } from '../../board/goban-board.ts';

/** One game: White's line, the board, Black's line, the message and the screen's buttons. */
export function showGamePage(root: HTMLElement, account: Account, gameId: number): () => void {
  const screen = openGameScreen(account, gameId);
  const rows = { black: playerRow(), white: playerRow() };
  const boardBox = h('div', { class: 'board' });
  const message = h('p', { class: 'status' });
  const actions = h('div', { class: 'actions' });
  const moves = moveNavigation(move => screen.dispatch({ type: 'show-move', move }));
  root.append(h('header', {}, h('a', { href: '#/' }, '‹ Games'), h('h1', {}, `Game ${gameId}`)), rows.white.element, boardBox, rows.black.element, moves.element, message, actions);

  const board = gobanBoard(boardBox, { style: boardStyle(), background: 'dark', coordinates: true }, `Game ${gameId}`, intent => screen.dispatch(intent));
  let shownActions = '';

  const stop = screen.subscribe((view: GameView) => {
    for (const color of ['black', 'white'] as const) {
      rows[color].show(view.players[color], color);
    }
    board.show(view);
    moves.show(view.navigation);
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

/** First, previous, the move shown, next, last. */
interface MoveNavigationRow {
  readonly element: HTMLElement;
  show(navigation: MoveNavigation | null): void;
}

function moveNavigation(showMove: (move: number) => void): MoveNavigationRow {
  let current: MoveNavigation | null = null;
  const go = (pick: (n: MoveNavigation) => number) => () => current && showMove(pick(current));
  const first = h('button', { type: 'button', onclick: go(() => 0) }, '⏮');
  const previous = h('button', { type: 'button', onclick: go(n => n.shown - 1) }, '◀');
  const position = h('span', { class: 'position' });
  const next = h('button', { type: 'button', onclick: go(n => n.shown + 1) }, '▶');
  const last = h('button', { type: 'button', onclick: go(n => n.latest) }, '⏭');
  const element = h('div', { class: 'moves' }, first, previous, position, next, last);
  return {
    element,
    show(navigation) {
      current = navigation;
      element.hidden = navigation === null;
      position.textContent = navigation ? `${navigation.shown} / ${navigation.latest}` : '';
      first.disabled = previous.disabled = !navigation || navigation.shown === 0;
      next.disabled = last.disabled = !navigation || navigation.shown === navigation.latest;
    },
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
