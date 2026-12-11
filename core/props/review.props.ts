// Properties of a finished game's review, driven by random sessions: trying moves, stepping,
// switching lines, marking, noting, deleting and undoing, over random games of every size.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openSgf } from '@kiranpg/goban';
import { samePoint } from '../src/game/game-record.ts';
import type { GameRecord } from '../src/game/game-record.ts';
import { MARK_KINDS, RATINGS } from '../src/game/review.ts';
import { positionOf } from '../src/game/rules.ts';
import { openGameScreen } from '../src/screens/game-screen.ts';
import type { GameIntent, GameView, ReviewView, TreeView } from '../src/screens/views.ts';
import { fakeServer, memoryPlatform, recordOf, settle } from '../test/support/fake-ogs.ts';
import { fc, legalGame, pointOn } from './support.ts';

type Step = { readonly kind: 'intent'; readonly intent: GameIntent } | { readonly kind: 'delete-some'; readonly pick: number } | { readonly kind: 'reopen' };

function intent(arbitrary: fc.Arbitrary<GameIntent>, weight: number): fc.WeightedArbitrary<Step> {
  return { weight, arbitrary: arbitrary.map(i => ({ kind: 'intent' as const, intent: i })) };
}

function stepOn(size: number): fc.Arbitrary<Step> {
  return fc.oneof(
    // Mostly trying moves, so the tree grows and branches.
    intent(pointOn(size).map(point => ({ type: 'tap', point })), 60),
    intent(fc.constantFrom(-10, -1, 1, 10).map(by => ({ type: 'step', by })), 25),
    intent(fc.integer({ min: -2, max: 130 }).map(move => ({ type: 'show-move', move })), 10),
    intent(fc.integer({ min: 0, max: 3 }).map(line => ({ type: 'switch-line', line })), 10),
    intent(fc.constant({ type: 'leave-variation' }), 3),
    intent(pointOn(size).map(point => ({ type: 'hold', point })), 3),
    intent(fc.tuple(pointOn(size), fc.option(fc.constantFrom(...MARK_KINDS))).map(([point, kind]) => ({ type: 'mark', point, kind })), 8),
    intent(fc.tuple(fc.constantFrom('', 'a note', ' spaced '), fc.option(fc.constantFrom(...RATINGS))).map(([text, rating]) => ({ type: 'save-note', text, rating })), 6),
    intent(fc.constant({ type: 'undo' }), 6),
    intent(fc.constantFrom<GameIntent>({ type: 'open-tree' }, { type: 'close-tree' }), 4),
    { weight: 4, arbitrary: fc.nat().map(pick => ({ kind: 'delete-some' as const, pick })) },
    { weight: 1, arbitrary: fc.constant({ kind: 'reopen' as const }) },
  );
}

const session = legalGame.chain(game =>
  fc.tuple(fc.constant(game), fc.array(stepOn(game.size), { minLength: 5, maxLength: 120, size: 'max' })),
);

/** Every rule a review's view must follow. */
function checkView(view: GameView): void {
  // oxlint-disable-next-line unicorn/prefer-structured-clone -- The point is the JSON round trip, which structuredClone doesn't make.
  assert.deepEqual(JSON.parse(JSON.stringify(view)), view);
  if (!view.record) {
    assert.equal(view.review, null, 'no review before the game is in');
    return;
  }
  const review = view.review ?? assert.fail('a finished game is a review');
  const record = view.record ?? assert.fail('a review has a record');
  const board = view.board ?? assert.fail('a review has a board');
  const navigation = view.navigation ?? assert.fail('a review has navigation');
  assert.equal(navigation.slider, true);
  assert.ok(navigation.shown >= 0 && navigation.shown <= navigation.latest);
  const played = record.moves.length - record.setupMoves;
  assert.ok(played >= navigation.shown, 'the board shows the game, or a variation from the slider’s move');
  assert.equal(review.label.includes('+'), played > navigation.shown || review.sublabel === 'variation');
  if (review.sublabel === 'variation') {
    assert.equal(review.label, `${navigation.shown} + ${played - navigation.shown}`);
  } else {
    assert.equal(review.label, `Move ${played}/${navigation.latest}`);
    assert.equal(navigation.shown, played);
  }
  // The board is the record's position.
  assert.deepEqual(
    board.stones.map(s => `${s.color}${s.x},${s.y}`).toSorted(),
    positionOf(record).stones.map(s => `${s.color}${s.x},${s.y}`).toSorted(),
  );
  assert.equal(board.preview, null);
  const at = (p: { x: number; y: number }) => board.stones.find(s => samePoint(s, p));
  for (const mark of board.marks) {
    assert.ok(mark.x >= 0 && mark.x < record.size && mark.y >= 0 && mark.y < record.size);
  }
  assert.equal(new Set(board.marks.map(m => `${m.x},${m.y}`)).size, board.marks.length, 'one mark per point');
  for (const next of board.next) {
    assert.equal(at(next), undefined, 'a next move goes on an empty point');
  }
  // A pass has no point, so a branch can show a single letter.
  assert.equal(new Set(board.next.map(n => n.letter)).size, board.next.length);
  // The ringed letter is the line › takes: the first, except after the game's last move, where › stops.
  assert.ok(board.next.filter(n => n.main).length <= 1);
  for (const next of board.next) {
    assert.ok(!next.main || next.letter === 'A', 'A is the line › takes');
  }
  if (review.sublabel !== 'variation' && navigation.shown === navigation.latest) {
    assert.equal(review.canGoForward, false, '› stops at the end of the game');
    assert.ok(board.next.every(n => !n.main));
  }
  if (review.lines) {
    assert.ok(review.lines.lines.filter(l => l.selected).length <= 1, 'one line selected, or none at the end of the game');
    assert.ok(review.lines.lines.length >= 1);
  }
  assert.equal(review.variation !== null && review.lines !== null, false, 'the switcher or the chip, not both');
  if (review.hint) {
    assert.equal(review.hasTree, false);
    assert.equal(review.download.enabled, false, 'the hint shows only while the review is empty');
  }
  for (const marker of review.markers) {
    assert.ok(marker.move >= 0 && marker.move <= navigation.latest);
    assert.ok(marker.summary.length > 0);
  }
  assert.ok(review.markers.filter(m => m.shown).length <= 1);
  if (review.tree) {
    checkTree(review.tree, review, navigation.latest);
  }
}

function checkTree(tree: TreeView, review: ReviewView, latest: number): void {
  const byId = new Map(tree.nodes.map(n => [n.id, n]));
  assert.equal(byId.size, tree.nodes.length);
  assert.equal(new Set(tree.nodes.map(n => `${n.row},${n.column}`)).size, tree.nodes.length, 'no two moves in one place');
  assert.equal(tree.nodes.filter(n => n.current).length, 1);
  assert.equal(tree.nodes.filter(n => n.trunk).length, latest + 1, 'every move of the game');
  // The tree names a game move "Move 5" (or "Start") where the toolbar says "Move 5/12".
  const inGame = /^Move (\d+)\/\d+$/.exec(review.label);
  const treeLabel = inGame ? (inGame[1] === '0' ? 'Start' : `Move ${inGame[1]}`) : review.label;
  assert.equal(tree.nodes.find(n => n.current)?.label, treeLabel);
  for (const node of tree.nodes) {
    assert.ok(node.row < tree.rows && node.column < tree.columns);
    if (node.parent === null) {
      assert.equal(node.row, 0);
      continue;
    }
    const parent = byId.get(node.parent) ?? assert.fail('a parent in the tree');
    assert.equal(node.row, parent.row + 1);
    assert.ok(node.column >= parent.column, 'variations go to the right');
    assert.equal(node.column === 0, node.trunk, 'the game runs down the first column, and only the game');
    if (node.onPath) {
      assert.ok(parent.onPath, 'the path runs from the start');
    }
  }
}

/** Plays a review session through the screen, checking every view; returns the tree it ends with. */
async function reviewSession(game: { size: number; moves: GameRecord['moves'] }, steps: ReadonlyArray<Step>): Promise<TreeView> {
  const platform = memoryPlatform();
  const record = recordOf(game.moves, { size: game.size, phase: 'finished', result: { winner: 'white', reason: 'Resignation', ended: 0 } });
  const open = async () => {
    const server = fakeServer(record, { platform });
    const screen = openGameScreen(server.account, record.id, { clockTick: 0, now: () => 0 });
    let latest: GameView | null = null;
    screen.subscribe(view => {
      checkView(view);
      latest = view;
    });
    await settle();
    return { screen, view: () => latest ?? assert.fail('no view') };
  };
  let opened = await open();
  // The review's SGF before each change, to check undo puts back exactly what was there.
  let history: Array<string | null> = [];
  for (const step of steps) {
    const before = opened.screen.reviewSgf();
    if (step.kind === 'intent') {
      const inGame = opened.view().review?.sublabel !== 'variation';
      opened.screen.dispatch(step.intent);
      if (step.intent.type === 'step' && step.intent.by > 0 && inGame) {
        assert.notEqual(opened.view().review?.sublabel, 'variation', 'stepping on from the game stays in the game');
      }
      if (step.intent.type === 'undo') {
        const previous = history.pop();
        assert.equal(opened.screen.reviewSgf(), previous === undefined ? before : previous, 'undo puts the review back as it was');
        continue;
      }
    } else if (step.kind === 'reopen') {
      const before = opened.screen.reviewSgf();
      opened.screen.close();
      opened = await open();
      assert.equal(opened.screen.reviewSgf(), before, 'the review is saved as it was');
      assert.equal(opened.view().review?.label, `Move ${game.moves.length}/${game.moves.length}`, 'it opens at the final position');
      history = [];
      continue;
    } else {
      // Delete one of the tried moves, if there are any.
      opened.screen.dispatch({ type: 'open-tree' });
      const tried = opened.view().review?.tree?.nodes.filter(n => !n.trunk) ?? [];
      const node = tried[step.pick % Math.max(1, tried.length)];
      if (node) {
        opened.screen.dispatch({ type: 'delete-node', node: node.id });
      }
    }
    const after = opened.screen.reviewSgf();
    if (after !== before) {
      history.push(before);
    }
  }
  // The SGF holds every move of the tree, and Goban can read it.
  opened.screen.dispatch({ type: 'open-tree' });
  const tree = opened.view().review?.tree ?? assert.fail('the tree');
  const sgf = opened.screen.reviewSgf() ?? assert.fail('an SGF');
  const read = openSgf(sgf);
  assert.ok(read.ok, read.ok ? '' : read.error.message);
  assert.equal(read.game.moves.length, tree.nodes.length, 'every move of the review is in the SGF');
  // And every note, rating and mark, one SGF node per line.
  const lines = sgf.split('\n');
  const count = (pattern: RegExp): number => lines.filter(line => pattern.test(line)).length;
  assert.equal(count(/(?<![A-Z])C\[/), tree.nodes.filter(n => n.hasNote).length, 'notes');
  assert.equal(count(/TE\[1\]|BM\[1\]|IT\[\]|DO\[\]/), tree.nodes.filter(n => n.rating).length, 'ratings');
  assert.equal(count(/(?:TR|SQ|CR|MA|LB)\[/), tree.nodes.filter(n => n.hasMarks).length, 'marks');
  opened.screen.close();
  return tree;
}

test('in any review session, every view follows the rules, the review saves as it is, and its SGF holds it all', async () => {
  await fc.assert(fc.asyncProperty(session, async ([game, steps]) => void (await reviewSession(game, steps))));
});

// A guard on the generator: if sessions stopped making variations, or variations in variations,
// the property above would pass without testing them.
test('random review sessions try moves, branch inside variations, and annotate', async () => {
  const trees = await Promise.all(fc.sample(session, 200).map(([game, steps]) => reviewSession(game, steps)));
  const share = (keep: (tree: TreeView) => boolean): number => trees.filter(keep).length / trees.length;
  assert.ok(share(t => t.nodes.some(n => !n.trunk)) > 0.5, 'sessions try moves');
  assert.ok(share(t => t.columns > 2) > 0.1, 'sessions branch inside variations');
  assert.ok(share(t => t.nodes.some(n => n.hasNote || n.rating || n.hasMarks)) > 0.3, 'sessions annotate');
});
