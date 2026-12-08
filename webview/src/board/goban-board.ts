// The board, drawn by Goban. It shows each view's record and preview, and reports taps as intents;
// Goban runs controlled, so it never changes the game itself. Only the board is drawn here: move
// navigation and every button belong to the renderer around it.
import { createBoard } from '@kiranpg/goban';
import type { Board, Style } from '@kiranpg/goban';
import { gobanGameOf } from '@core';
import type { GameIntent, GameView, Point } from '@core';

/** How the board looks: Goban's style, what's drawn around it, and whether it has coordinates. */
export interface BoardLook {
  readonly style: Style;
  /** 'transparent' lets the app's own surface show around the board. */
  readonly background: 'dark' | 'light' | 'transparent';
  readonly coordinates: boolean;
}

export interface GobanBoard {
  /** Settles once the first position is on screen, so the board can be revealed then. */
  readonly drawn: Promise<void>;
  show(view: GameView): void;
  restyle(look: BoardLook): void;
  destroy(): void;
}

export function gobanBoard(container: HTMLElement, look: BoardLook, label: string, onIntent: (intent: GameIntent) => void): GobanBoard {
  let board: Board | null = null;
  let creating = false;
  let destroyed = false;
  let latest: GameView | null = null;
  let wanted = look;
  // What the board shows, to skip redrawing when only the clocks changed.
  let shown: { record: GameView['record']; preview: Point | null } | null = null;
  let markDrawn: (() => void) | undefined;
  const drawn = new Promise<void>(resolve => {
    markDrawn = resolve;
  });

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
    const created = await createBoard(container, {
      game: gobanGameOf(view.record, null),
      label,
      style: wanted.style,
      background: wanted.background,
      coordinates: wanted.coordinates,
      navigation: false,
      sound: true,
    });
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
    // Goban paints on the next animation frame; the one after that is on screen.
    requestAnimationFrame(() => requestAnimationFrame(() => markDrawn?.()));
  }

  return {
    drawn,
    show(view) {
      latest = view;
      if (board) {
        draw();
      } else if (!creating) {
        void create(view);
      }
    },
    restyle(next) {
      wanted = next;
      void board?.configure({ style: next.style, background: next.background, coordinates: next.coordinates });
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
