// Where Goban draws the board inside its frame, so the page can crop Goban's margin (native/host.ts)
// and place things on the grid: the lettered next moves, and the point a long press is on.
//
// Goban 0.1.1's board frame, in its own units (classic.mjs and plate-layout.mjs; the realistic top
// view frames the board the same way, its grid's top and bottom lines where classic's are). Goban
// leaves a margin around the wood for coordinates and the shadow. Not Goban's public API: check
// these after upgrading Goban.
import type { Style } from '@kiranpg/goban';
import type { Point } from '@core';

export const FRAME = { width: 1432, height: 1448, gridCenterX: 716, gridCenterY: 714.67 };

/** Where the grid's outer lines and the wood's edges are, in frame units from the grid's centre. */
interface BoardGeometry {
  readonly grid: { readonly halfWidth: number; readonly halfHeight: number };
  readonly wood: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
}

const GRID_HALF = 604.48; // classic.mjs: 9 grid steps of 67.16
const GEOMETRY: Record<Style, BoardGeometry> = {
  // The photographed slab, 56 units inside the frame; its front edge makes the bottom deeper.
  classic: { grid: { halfWidth: GRID_HALF, halfHeight: GRID_HALF }, wood: { left: 660, right: 660, top: 658.67, bottom: 677.33 } },
  // A real board's proportions (realistic.mjs, realistic-shaders.mjs): grid steps of 2.2 cm
  // across and 2.37 cm down, wood 21.2 cm across and 22.75 cm down from the centre.
  realistic: {
    grid: { halfWidth: GRID_HALF * (2.2 / 2.37), halfHeight: GRID_HALF },
    wood: { left: 600.8, right: 600.8, top: 644.7, bottom: 644.7 },
  },
};

/** How far the part worth showing reaches from the grid's centre, in frame units. */
export interface Extent {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The wood, or, where stones on the edge lines reach further (9×9), the stones. */
export function shownExtent(style: Style, size: number): Extent {
  const { grid, wood } = GEOMETRY[style];
  // A stone on an edge line reaches half a grid step past it.
  const stoneX = grid.halfWidth * (1 + 1 / (size - 1));
  const stoneY = grid.halfHeight * (1 + 1 / (size - 1));
  return {
    left: Math.max(wood.left, stoneX),
    right: Math.max(wood.right, stoneX),
    top: Math.max(wood.top, stoneY),
    bottom: Math.max(wood.bottom, stoneY),
  };
}

/** A distance or place in frame units: across, then down. */
export interface FrameVector {
  readonly x: number;
  readonly y: number;
}

/** The distance between lines, across and down, in frame units. */
export function gridStep(style: Style, size: number): FrameVector {
  const { grid } = GEOMETRY[style];
  return { x: (2 * grid.halfWidth) / (size - 1), y: (2 * grid.halfHeight) / (size - 1) };
}

/** A point's place, in frame units from the grid's centre. */
export function gridOffset(style: Style, size: number, point: Point): FrameVector {
  const step = gridStep(style, size);
  const middle = (size - 1) / 2;
  return { x: (point.x - middle) * step.x, y: (point.y - middle) * step.y };
}

/** The point nearest a place given in frame units from the grid's centre, or null off the grid. */
export function pointNear(style: Style, size: number, x: number, y: number): Point | null {
  const step = gridStep(style, size);
  const middle = (size - 1) / 2;
  const column = Math.round(x / step.x + middle);
  const row = Math.round(y / step.y + middle);
  return column >= 0 && column < size && row >= 0 && row < size ? { x: column, y: row } : null;
}
