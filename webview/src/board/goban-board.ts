// The board, drawn by Goban. It shows each view's record, preview and marks, and reports taps as
// intents; Goban runs controlled, so it never changes the game itself. In a review it also draws
// the lettered next moves at a branch over Goban's board, and reports a long press as a hold. Only
// the board is drawn here: move navigation and every button belong to the renderer around it.
import { createBoard } from '@kiranpg/goban';
import type { Board, Style } from '@kiranpg/goban';
import { gobanGameOf } from '@core';
import type { GameIntent, GameView, NextMove, Point } from '@core';
import { FRAME, gridOffset, gridStep, pointNear } from './frame.ts';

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

/** How long a press lasts before it's a hold, in ms, and how far it can wander, in CSS pixels. */
const HOLD_MS = 450;
const HOLD_SLOP = 10;

/**
 * `framed`: the container is exactly Goban's frame (FRAME), as the native page sizes it, so the
 * board knows where each point is: it draws the next moves at a branch and reports long presses.
 */
export function gobanBoard(
  container: HTMLElement,
  look: BoardLook,
  label: string,
  onIntent: (intent: GameIntent) => void,
  options: { readonly framed?: boolean } = {},
): GobanBoard {
  let board: Board | null = null;
  let creating = false;
  let destroyed = false;
  let latest: GameView | null = null;
  let wanted = look;
  // What the board shows, to skip redrawing when only the clocks changed.
  let shown: { record: GameView['record']; preview: Point | null; marks: string } | null = null;
  let markDrawn: (() => void) | undefined;
  const drawn = new Promise<void>(resolve => {
    markDrawn = resolve;
  });
  const overlay = options.framed ? nextMovesOverlay(container) : null;
  // Holding a point marks it, in a review only: a live game is as it was, every press a tap.
  const stopHolds = options.framed ? watchHolds(container, (x, y) => (latest?.review ? pointAtFraction(x, y) : null), onIntent) : null;

  /** The point at a place in the container, given as fractions of its width and height. */
  function pointAtFraction(x: number, y: number): Point | null {
    const size = latest?.record?.size;
    if (!size) {
      return null;
    }
    return pointNear(drawnStyle(), size, x * FRAME.width - FRAME.gridCenterX, y * FRAME.height - FRAME.gridCenterY);
  }

  /** The style Goban draws in: realistic falls back to classic where there's no WebGL2. */
  function drawnStyle(): Style {
    return board?.style ?? wanted.style;
  }

  function draw(): void {
    const view = latest;
    if (!board || !view?.record) {
      return;
    }
    overlay?.show(view.board?.next ?? [], drawnStyle(), view.record.size);
    const preview = view.board?.preview ?? null;
    const marks = view.board?.marks ?? [];
    const marksKey = JSON.stringify(marks);
    if (shown?.record === view.record && samePreview(shown.preview, preview) && shown.marks === marksKey) {
      return;
    }
    shown = { record: view.record, preview, marks: marksKey };
    board.show(gobanGameOf(view.record, preview, marks));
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
      void board?.configure({ style: next.style, background: next.background, coordinates: next.coordinates }).then(draw);
    },
    destroy() {
      destroyed = true;
      stopHolds?.();
      overlay?.remove();
      board?.destroy();
    },
  };
}

const SVG = 'http://www.w3.org/2000/svg';

/** The ring on the line › takes, in the app's orange, which reads on both woods. */
const MAIN_RING = '#e8590c';

/**
 * Faint stones lettered A, B, C over Goban's board, where the lines from a branch go next. Goban
 * has no ghost stones, so they're an SVG over the frame, in the frame's own units.
 */
interface NextMovesOverlay {
  show(next: ReadonlyArray<NextMove>, style: Style, size: number): void;
  remove(): void;
}

function nextMovesOverlay(container: HTMLElement): NextMovesOverlay {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${FRAME.width} ${FRAME.height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1';
  container.style.position = 'relative';
  container.append(svg);
  let drawnKey = '';
  return {
    show(next, style, size) {
      const key = `${style}|${size}|${JSON.stringify(next)}`;
      if (key === drawnKey) {
        return;
      }
      drawnKey = key;
      // Goban may have put its board in after the overlay: keep the overlay on top.
      if (container.lastElementChild !== svg) {
        container.append(svg);
      }
      const step = gridStep(style, size);
      const radius = Math.min(step.x, step.y) * 0.44;
      svg.replaceChildren(
        ...next.map(move => {
          const offset = gridOffset(style, size, move);
          const x = FRAME.gridCenterX + offset.x;
          const y = FRAME.gridCenterY + offset.y;
          const group = document.createElementNS(SVG, 'g');
          const stone = document.createElementNS(SVG, 'circle');
          stone.setAttribute('cx', String(x));
          stone.setAttribute('cy', String(y));
          stone.setAttribute('r', String(radius));
          stone.setAttribute('fill', move.color === 'black' ? '#141414' : '#f2ede6');
          stone.setAttribute('fill-opacity', '0.55');
          if (move.main) {
            stone.setAttribute('stroke', MAIN_RING);
            stone.setAttribute('stroke-width', String(radius * 0.18));
          }
          const letter = document.createElementNS(SVG, 'text');
          letter.setAttribute('x', String(x));
          letter.setAttribute('y', String(y));
          letter.setAttribute('text-anchor', 'middle');
          letter.setAttribute('dominant-baseline', 'central');
          letter.setAttribute('font-size', String(radius * 1.1));
          letter.setAttribute('font-weight', '700');
          letter.setAttribute('font-family', 'system-ui, sans-serif');
          letter.setAttribute('fill', move.color === 'black' ? '#f2ede6' : '#1a1510');
          letter.textContent = move.letter;
          group.append(stone, letter);
          return group;
        }),
      );
    },
    remove() {
      svg.remove();
    },
  };
}

/**
 * Reports a press held on a point as a hold intent, and keeps the click that ends it from also
 * being a tap. Returns a function that stops watching.
 */
function watchHolds(container: HTMLElement, pointAt: (x: number, y: number) => Point | null, onIntent: (intent: GameIntent) => void): () => void {
  const events = new AbortController();
  const listen = <K extends keyof HTMLElementEventMap>(name: K, listener: (event: HTMLElementEventMap[K]) => void, capture = false): void =>
    container.addEventListener(name, listener, { signal: events.signal, capture });
  let press: { readonly x: number; readonly y: number; readonly timer: ReturnType<typeof setTimeout> } | null = null;
  let held = false;
  const cancel = (): void => {
    if (press) {
      clearTimeout(press.timer);
      press = null;
    }
  };
  listen('pointerdown', event => {
    cancel();
    held = false;
    if (!event.isPrimary || event.button !== 0) {
      return;
    }
    const { clientX, clientY } = event;
    press = {
      x: clientX,
      y: clientY,
      timer: setTimeout(() => {
        press = null;
        const rect = container.getBoundingClientRect();
        const point = rect.width > 0 && rect.height > 0 ? pointAt((clientX - rect.left) / rect.width, (clientY - rect.top) / rect.height) : null;
        if (point) {
          held = true;
          onIntent({ type: 'hold', point });
        }
      }, HOLD_MS),
    };
  });
  listen('pointermove', event => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > HOLD_SLOP) {
      cancel();
    }
  });
  listen('pointerup', cancel);
  listen('pointercancel', cancel);
  // The click after a hold isn't a tap. Caught on the way down, before Goban's board sees it.
  listen(
    'click',
    event => {
      if (held) {
        held = false;
        event.stopPropagation();
        event.preventDefault();
      }
    },
    true,
  );
  // A long press would open the page's context menu.
  listen('contextmenu', event => event.preventDefault());
  return () => {
    cancel();
    events.abort();
  };
}

function samePreview(a: Point | null, b: Point | null): boolean {
  return a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y);
}
