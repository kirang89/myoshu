// Shared generators for the property tests. Run them with `just props` (200 runs per property) or
// `just props 5000`; MYOSHU_PROPERTY_RUNS sets the count, and a failure prints the seed and path
// that reproduce it.
import fc from 'fast-check';
import { newGame, pass, play } from '@kiranpg/goban';
import type { Game } from '@kiranpg/goban';
import type { Color, Move, Point } from '../src/game/game-record.ts';

fc.configureGlobal({ numRuns: Number(process.env.MYOSHU_PROPERTY_RUNS ?? 200) });

export { fc };

export type BoardSize = 9 | 13 | 19;

export const boardSize = fc.constantFrom<BoardSize>(9, 13, 19);

export function pointOn(size: number): fc.Arbitrary<Point> {
  return fc.record({ x: fc.integer({ min: 0, max: size - 1 }), y: fc.integer({ min: 0, max: size - 1 }) }, { noNullPrototype: true });
}

/** A try at a move: a point (which may turn out illegal) or, sometimes, a pass. */
function attemptOn(size: number): fc.Arbitrary<Point | null> {
  return fc.oneof({ weight: 12, arbitrary: pointOn(size) }, { weight: 1, arbitrary: fc.constant(null) });
}

export interface LegalGame {
  readonly size: BoardSize;
  readonly moves: ReadonlyArray<Move>;
  /** The same game played directly with Goban, to compare against. */
  readonly game: Game;
}

/**
 * A game of legal moves: random tries, each played if Goban allows it and skipped if not. It
 * stops before a second pass in a row, so the game is still in play.
 */
export const legalGame: fc.Arbitrary<LegalGame> = boardSize.chain(size =>
  fc.array(attemptOn(size), { maxLength: 120 }).map(attempts => {
    let game = newGame({ size, rules: 'japanese' });
    const moves: Array<Move> = [];
    for (const attempt of attempts) {
      const color: Color = game.toPlay;
      if (attempt === null) {
        if (moves.at(-1)?.point === null) {
          continue;
        }
        const result = pass(game);
        if (result.ok) {
          game = result.game;
          moves.push({ color, point: null });
        }
      } else {
        const result = play(game, attempt);
        if (result.ok) {
          game = result.game;
          moves.push({ color, point: attempt });
        }
      }
    }
    return { size, moves, game };
  }),
);

export function sortedStones(stones: ReadonlyArray<{ x: number; y: number; color: string }>): Array<string> {
  return stones.map(s => `${s.color}@${s.x},${s.y}`).toSorted();
}
