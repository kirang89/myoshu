// The board, drawn by Goban. It shows each view's record and preview, and reports taps as intents;
// Goban runs controlled, so it never changes the game itself.
import { createBoard } from '@kiranpg/goban';
import type { Board, Style } from '@kiranpg/goban';
import { gobanGameOf } from '@core';
import type { GameIntent, GameView, Point } from '@core';

export interface GobanBoard {
  show(view: GameView): void;
  destroy(): void;
}

export function gobanBoard(container: HTMLElement, style: Style, label: string, onIntent: (intent: GameIntent) => void): GobanBoard {
  let board: Board | null = null;
  let creating = false;
  let destroyed = false;
  let latest: GameView | null = null;
  // What the board shows, to skip redrawing when only the clocks changed.
  let shown: { record: GameView['record']; preview: Point | null } | null = null;

  function draw(): void {
    const view = latest;
    if (!board || !view?.record) {
      return;
    }
    const preview = view.board?.preview ?? null;
    if (shown?.record === view.record && samePreview(shown.preview, preview)) {
      return;
    }
    shown = { record: view.record, preview };
    board.show(gobanGameOf(view.record, preview));
  }

  async function create(view: GameView): Promise<void> {
    if (!view.record) {
      return;
    }
    creating = true;
    const created = await createBoard(container, { game: gobanGameOf(view.record, null), label, style, navigation: false, sound: true });
    if (destroyed) {
      created.destroy();
      return;
    }
    // Goban reports a tap as a play, or while scoring as a group status; either way it's a tap here.
    created.onIntent(action => {
      if (action.type === 'play' || action.type === 'markGroup') {
        onIntent({ type: 'tap', point: { x: action.point.x, y: action.point.y } });
      }
    });
    board = created;
    draw();
  }

  return {
    show(view) {
      latest = view;
      if (board) {
        draw();
      } else if (!creating) {
        void create(view);
      }
    },
    destroy() {
      destroyed = true;
      board?.destroy();
    },
  };
}

function samePreview(a: Point | null, b: Point | null): boolean {
  return a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y);
}
