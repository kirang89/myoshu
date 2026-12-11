import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goToMove, openSgf } from '@kiranpg/goban';
import type { Game } from '@kiranpg/goban';
import type { Move } from '../src/game/game-record.ts';
import { reviewOf } from '../src/game/review.ts';
import { reviewSgf } from '../src/game/sgf.ts';
import { openGameScreen } from '../src/screens/game-screen.ts';
import type { GameIntent, GameView, ReviewView } from '../src/screens/views.ts';
import { fakeServer, memoryPlatform, recordOf, settle } from './support/fake-ogs.ts';

/** Twelve moves on a 9×9 board, none capturing: Black along row 2, White along row 6. */
const MOVES: ReadonlyArray<Move> = Array.from({ length: 12 }, (_, i) => ({
  color: i % 2 === 0 ? 'black' : 'white',
  point: { x: Math.floor(i / 2), y: i % 2 === 0 ? 2 : 6 },
}));

const ENDED = Date.UTC(2026, 11, 3, 12);
const finished = recordOf(MOVES, { phase: 'finished', result: { winner: 'black', reason: 'Resignation', ended: ENDED } });

async function openReview(platform = memoryPlatform(), record = finished) {
  const server = fakeServer(record, { platform });
  const screen = openGameScreen(server.account, record.id, { clockTick: 0, now: () => 0 });
  let latest: GameView | null = null;
  screen.subscribe(v => {
    latest = v;
  });
  await settle();
  const view = (): GameView => latest ?? assert.fail('no view yet');
  const review = (): ReviewView => view().review ?? assert.fail('no review');
  const send = (intent: GameIntent): void => screen.dispatch(intent);
  return { server, screen, view, review, send, platform };
}

const at = (x: number, y: number) => ({ x, y });

test('a finished game opens in review at its final position, and stepping follows the game', async () => {
  const { screen, view, review, send } = await openReview();
  assert.deepEqual(view().navigation, { shown: 12, latest: 12, slider: true });
  assert.equal(review().label, 'Move 12/12');
  assert.equal(review().sublabel, '');
  assert.equal(review().canGoForward, false);
  assert.equal(review().hint, 'Tap a point to try a move · hold to mark', 'an empty review says what to do');
  assert.equal(review().hasTree, false);

  send({ type: 'step', by: -10 });
  assert.equal(review().label, 'Move 2/12');
  send({ type: 'step', by: -10 });
  assert.equal(review().label, 'Move 0/12', 'stops at the start');
  assert.equal(review().canGoBack, false);
  assert.equal(view().board?.stones.length, 0);
  send({ type: 'step', by: 1 });
  assert.equal(review().label, 'Move 1/12');
  send({ type: 'show-move', move: 7 });
  assert.equal(view().board?.stones.length, 7);
  assert.equal(view().record?.moves.length, 7);
  screen.close();
});

test('tapping an empty point starts a variation numbered from where it left the game; the game’s own move just steps on', async () => {
  const { screen, view, review, send } = await openReview();
  send({ type: 'show-move', move: 4 });
  // The game's move 5 is Black at (2, 2): playing it steps forward instead of branching.
  send({ type: 'tap', point: at(2, 2) });
  assert.equal(review().label, 'Move 5/12');
  assert.equal(review().hasTree, false);

  send({ type: 'show-move', move: 4 });
  send({ type: 'tap', point: at(4, 4) });
  assert.equal(review().label, '4 + 1');
  assert.equal(review().sublabel, 'variation');
  assert.deepEqual(view().navigation, { shown: 4, latest: 12, slider: true }, 'the slider stays at the move it left from');
  send({ type: 'tap', point: at(5, 5) });
  assert.equal(review().label, '4 + 2');
  assert.deepEqual(
    view().board?.marks.toSorted((a, b) => a.x - b.x),
    [
      { x: 4, y: 4, kind: 'label', text: '1' },
      { x: 5, y: 5, kind: 'label', text: '2' },
    ],
  );
  assert.equal(review().hasTree, true);
  assert.equal(review().canUndo, true);
  assert.equal(review().hint, '', 'the review has something in it');

  // Back at the branch: both continuations on the board, A (the game's) ringed.
  send({ type: 'show-move', move: 4 });
  assert.deepEqual(view().board?.next, [
    { x: 2, y: 2, color: 'black', letter: 'A', main: true },
    { x: 4, y: 4, color: 'black', letter: 'B', main: false },
  ]);
  assert.deepEqual(
    review().lines?.lines.map(l => [l.letter, l.label, l.selected]),
    [
      ['A', 'Game', true],
      ['B', 'E5', false],
    ],
  );
  // › follows the game, not the variation.
  send({ type: 'step', by: 1 });
  assert.equal(review().label, 'Move 5/12');
  // Tapping where a variation already goes follows it.
  send({ type: 'show-move', move: 4 });
  send({ type: 'tap', point: at(4, 4) });
  assert.equal(review().label, '4 + 1');
  send({ type: 'step', by: 1 });
  assert.equal(review().label, '4 + 2', 'inside a variation, › follows it');
  screen.close();
});

test('an illegal move is refused with a short notice, and a stone tapped shows the move that placed it', async () => {
  const { screen, review, send } = await openReview();
  const before = review().noticeId;
  send({ type: 'tap', point: at(0, 2) });
  assert.equal(review().label, 'Move 1/12', 'the stone at (0, 2) is move 1');
  assert.equal(review().noticeId, before);

  send({ type: 'show-move', move: 12 });
  send({ type: 'tap', point: at(8, 8) });
  send({ type: 'tap', point: at(8, 8) });
  assert.equal(review().label, '12 + 1', 'the stone tapped was the variation’s move');
  send({ type: 'show-move', move: 12 });
  // Black's next move into a lone corner surrounded by white is suicide.
  send({ type: 'tap', point: at(8, 7) });
  send({ type: 'tap', point: at(0, 8) });
  send({ type: 'tap', point: at(7, 8) });
  const label = review().label;
  const id = review().noticeId;
  send({ type: 'tap', point: at(8, 8) });
  assert.equal(review().noticeId, id + 1);
  assert.match(review().notice, /liberties/);
  assert.equal(review().label, label);
  screen.close();
});

test('nested variations, and the switcher keeps the same number of moves in', async () => {
  const { screen, view, review, send } = await openReview();
  send({ type: 'show-move', move: 4 });
  send({ type: 'tap', point: at(4, 4) }); // B: 4 + 1
  send({ type: 'tap', point: at(5, 5) }); // 4 + 2
  send({ type: 'tap', point: at(6, 4) }); // 4 + 3
  send({ type: 'show-move', move: 4 });
  send({ type: 'tap', point: at(3, 4) }); // C: 4 + 1
  // A branch inside B, at 4 + 1.
  send({ type: 'show-move', move: 4 });
  send({ type: 'switch-line', line: 1 });
  assert.equal(review().label, '4 + 1');
  send({ type: 'tap', point: at(7, 7) }); // 4 + 2, B's second line
  assert.equal(review().label, '4 + 2');
  assert.deepEqual(
    review().lines?.lines.map(l => [l.letter, l.label, l.selected]),
    [
      ['A', 'F4', false],
      ['B', 'H2', true],
    ],
    'a branch inside a variation switches between its own lines',
  );
  assert.equal(review().lines?.from, '4 + 1');

  // Switching keeps the depth: from 4 + 3 on B's first line to the game, three moves in.
  send({ type: 'switch-line', line: 0 });
  assert.equal(review().label, '4 + 2');
  send({ type: 'step', by: 1 });
  assert.equal(review().label, '4 + 3');
  send({ type: 'step', by: -2 });
  send({ type: 'step', by: -1 });
  assert.equal(review().label, 'Move 4/12');
  send({ type: 'tap', point: at(4, 4) });
  send({ type: 'step', by: 2 });
  assert.equal(review().label, '4 + 3');
  // The switcher is about the nearest branch above: 4 + 1, where B's lines part.
  assert.equal(review().lines?.from, '4 + 1');
  send({ type: 'show-move', move: 4 });
  send({ type: 'switch-line', line: 2 });
  assert.equal(review().label, '4 + 1');
  send({ type: 'switch-line', line: 0 });
  assert.equal(review().label, 'Move 5/12', 'to the game, one move in');

  // From C's end (one move in), B two moves in is that line's end only if shorter.
  send({ type: 'leave-variation' });
  assert.equal(review().label, 'Move 5/12', 'already in the game');
  send({ type: 'show-move', move: 4 });
  send({ type: 'switch-line', line: 2 });
  send({ type: 'leave-variation' });
  assert.equal(review().label, 'Move 4/12', 'back to where the variation left the game');
  assert.equal(view().navigation?.shown, 4);
  screen.close();
});

test('marks belong to the move shown, letters and numbers count up, and holding a point offers them', async () => {
  const { screen, view, review, send } = await openReview();
  send({ type: 'show-move', move: 6 });
  send({ type: 'hold', point: at(0, 0) });
  assert.deepEqual(review().marking?.point, at(0, 0));
  assert.equal(review().marking?.canRemove, false);
  assert.deepEqual(
    review().marking?.options.map(o => o.kind),
    ['triangle', 'square', 'circle', 'cross', 'letter', 'number'],
  );
  send({ type: 'mark', point: at(0, 0), kind: 'triangle' });
  assert.equal(review().marking, null);
  send({ type: 'mark', point: at(1, 0), kind: 'letter' });
  send({ type: 'mark', point: at(2, 0), kind: 'letter' });
  send({ type: 'mark', point: at(3, 0), kind: 'number' });
  assert.deepEqual(view().board?.marks, [
    { x: 0, y: 0, kind: 'triangle', text: '' },
    { x: 1, y: 0, kind: 'label', text: 'A' },
    { x: 2, y: 0, kind: 'label', text: 'B' },
    { x: 3, y: 0, kind: 'label', text: '1' },
  ]);
  send({ type: 'hold', point: at(0, 0) });
  assert.equal(review().marking?.canRemove, true);
  assert.equal(review().marking?.options.find(o => o.on)?.kind, 'triangle');
  send({ type: 'mark', point: at(1, 0), kind: null });
  send({ type: 'mark', point: at(4, 0), kind: 'letter' });
  assert.deepEqual(view().board?.marks.at(-1), { x: 4, y: 0, kind: 'label', text: 'A' }, 'A is free again');

  send({ type: 'step', by: 1 });
  assert.deepEqual(view().board?.marks, [], 'the next move has none');
  assert.deepEqual(
    review().markers.map(m => [m.move, m.tooltip, m.shown]),
    [[6, 'Move 6: marks', false]],
  );
  send({ type: 'step', by: -1 });
  assert.equal(view().board?.marks.length, 4);
  assert.equal(review().markers[0]?.shown, true);
  screen.close();
});

test('notes and ratings: on any move, one or both, and the slider dot spells them out', async () => {
  const { screen, review, send } = await openReview();
  send({ type: 'show-move', move: 3 });
  assert.equal(review().note.title, 'Note on move 3');
  assert.equal(review().note.text, '');
  send({ type: 'save-note', text: '  Too slow.  ', rating: 'doubtful' });
  assert.equal(review().note.text, 'Too slow.');
  assert.deepEqual(review().note.rating, { rating: 'doubtful', glyph: '?!', label: 'Doubtful' });
  send({ type: 'tap', point: at(8, 8) });
  send({ type: 'save-note', text: '', rating: 'good' });
  assert.equal(review().note.title, 'Note on variation 3 + 1');
  assert.equal(review().note.rating?.glyph, '!');
  assert.deepEqual(
    review().markers.map(m => m.tooltip),
    ['Move 3: 1 variation, doubtful, a note'],
    'the variation’s own rating is inside it',
  );
  send({ type: 'save-note', text: '', rating: null });
  assert.equal(review().note.rating, null);
  assert.equal(review().download.summary, '1 variation, 1 note, 0 marks');
  screen.close();
});

test('deleting a variation takes everything after it; undo brings it back, and the review is saved after each change', async () => {
  const { screen, view, review, send, platform } = await openReview();
  send({ type: 'show-move', move: 2 });
  send({ type: 'tap', point: at(4, 4) });
  send({ type: 'tap', point: at(5, 5) });
  send({ type: 'save-note', text: 'deep', rating: null });
  send({ type: 'open-tree' });
  const tree = review().tree ?? assert.fail('the tree is open');
  const first = tree.nodes.find(n => n.label === '2 + 1') ?? assert.fail('2 + 1 in the tree');
  assert.equal(first.column, 1);
  assert.equal(first.number, '1');
  assert.equal(tree.nodes.find(n => n.current)?.label, '2 + 2');
  assert.equal(tree.subtitle, '1 variation · you’re at 2 + 2');

  send({ type: 'delete-node', node: first.id });
  assert.equal(review().label, 'Move 2/12', 'showing a deleted move goes back to where it left from');
  assert.equal(review().hasTree, false);
  assert.equal(review().hint, '', 'no hint beside Undo');
  assert.equal(review().tree?.nodes.length, 13);
  assert.equal(review().download.enabled, false);

  send({ type: 'undo' });
  assert.equal(review().label, '2 + 2');
  assert.equal(review().note.text, 'deep');
  send({ type: 'delete-node', node: 0 });
  assert.equal(review().tree?.nodes.length, 15, 'the game’s own moves stay');
  send({ type: 'close-tree' });
  assert.equal(review().tree, null);
  assert.equal(view().board?.marks.length, 2);
  screen.close();

  // Opened again (as after a restart), the review is there, and it opens at the final position.
  const again = await openReview(platform);
  assert.equal(again.review().label, 'Move 12/12');
  assert.equal(again.review().canUndo, false);
  assert.equal(again.review().hasTree, true);
  again.send({ type: 'show-move', move: 2 });
  again.send({ type: 'tap', point: at(4, 4) });
  again.send({ type: 'step', by: 1 });
  assert.equal(again.review().note.text, 'deep');
  again.screen.close();
});

test('a review survives signing out and back in', async () => {
  const { screen, server, send, platform } = await openReview();
  send({ type: 'show-move', move: 1 });
  send({ type: 'save-note', text: 'kept', rating: null });
  screen.close();
  server.account.saved()?.write('anything', 1);
  // Signing out: the host's token goes, and the account forgets what it saved.
  const token = platform.readToken;
  platform.readToken = () => '';
  server.account.reconnect();
  assert.equal(server.account.reviews(), null);
  platform.readToken = token;

  const again = await openReview(platform);
  assert.equal(again.server.account.saved()?.read('anything'), null, 'signing out did clear what was saved');
  again.send({ type: 'show-move', move: 1 });
  assert.equal(again.review().note.text, 'kept');
  again.screen.close();
});

test('a review is saved sparsely, as a record, and one saved before records existed still opens', async () => {
  const { screen, send, platform } = await openReview();
  send({ type: 'show-move', move: 3 });
  send({ type: 'save-note', text: 'here', rating: null });
  send({ type: 'tap', point: at(8, 8) });
  screen.close();
  const [key, text] = [...platform.records.entries()].find(([k]) => k.startsWith('review|')) ?? assert.fail('saved as a record');
  assert.equal(key, `review|${platform.ogsServer()}|1|100`);
  const saved = JSON.parse(text) as { version: number; game: string; nodes: Array<{ id: number }> };
  assert.equal(saved.version, 2);
  assert.equal(saved.game.split(',').length, 12);
  assert.deepEqual(saved.nodes.map(n => n.id).toSorted((a, b) => a - b), [3, 13], 'only the noted move and the tried one');
  assert.equal([...platform.saved.keys()].some(k => k.includes('review')), false, 'not in the cache’s storage');

  // A review from before: every node, in the cache's storage, under the old key.
  const old = memoryPlatform();
  const nodes = Array.from({ length: 13 }, (_, depth) => ({
    id: depth,
    parent: depth === 0 ? null : depth - 1,
    move: depth === 0 ? null : MOVES[depth - 1],
    children: depth < 12 ? [depth + 1] : [],
    depth,
    trunk: true,
    note: depth === 5 ? 'old note' : '',
    rating: null,
    marks: [],
  }));
  old.saved.set(`kimyou.review.1|${old.ogsServer()}|1|100`, JSON.stringify({ latest: 12, nextId: 13, nodes }));
  const opened = await openReview(old);
  opened.send({ type: 'show-move', move: 5 });
  assert.equal(opened.review().note.text, 'old note');
  opened.screen.close();
});

test('a saved review that no longer fits the game is set aside, not saved over', async () => {
  const platform = memoryPlatform();
  const first = await openReview(platform);
  first.send({ type: 'show-move', move: 3 });
  first.send({ type: 'save-note', text: 'my work', rating: null });
  first.screen.close();
  const key = `review|${platform.ogsServer()}|1|100`;
  const before = platform.records.get(key) ?? assert.fail('saved');

  // OGS now sends the game with a 13th move (or the save no longer reads back the same).
  const longer = recordOf([...MOVES, { color: 'black', point: at(8, 0) }], { phase: 'finished', result: { winner: 'black', reason: 'Resignation', ended: ENDED } });
  const second = await openReview(platform, longer);
  assert.equal(second.review().hasTree, false);
  second.send({ type: 'save-note', text: 'new', rating: null });
  second.screen.close();
  assert.equal(platform.records.get(`${key}|aside.1`), before, 'the old review is kept aside');
  assert.notEqual(platform.records.get(key), before);
});

test('a review that can’t be saved says so', async () => {
  const platform = memoryPlatform();
  platform.saveRecord = () => false;
  const { screen, review, send } = await openReview(platform);
  const id = review().noticeId;
  send({ type: 'save-note', text: 'lost?', rating: null });
  assert.equal(review().notice, 'Couldn’t save the review on this phone.');
  assert.equal(review().noticeId, id + 1);
  assert.equal(review().note.text, 'lost?', 'the review itself goes on');
  screen.close();
});

test('the review as SGF: the game, its chat, variations, notes, ratings and marks', async () => {
  const { screen, server, review, send } = await openReview();
  server.opponentSays('good game', 12);
  send({ type: 'show-move', move: 4 });
  send({ type: 'save-note', text: String.raw`Here [it] went wrong \ badly`, rating: 'bad' });
  send({ type: 'mark', point: at(0, 0), kind: 'triangle' });
  send({ type: 'mark', point: at(1, 0), kind: 'letter' });
  send({ type: 'tap', point: at(4, 4) });
  send({ type: 'tap', point: at(5, 5) });
  send({ type: 'save-note', text: 'better', rating: 'interesting' });
  send({ type: 'show-move', move: 4 });
  send({ type: 'tap', point: at(3, 4) });
  assert.equal(review().download.fileName, '100-12-them-me-review.sgf');

  const sgf = screen.reviewSgf() ?? assert.fail('a finished game has an SGF');
  assert.match(sgf, /^\(;FF\[4\]CA\[UTF-8\]GM\[1\]SZ\[9\]/);
  assert.match(sgf, /PB\[me\]PW\[them\]KM\[6\.5\]RU\[Japanese\]RE\[B\+R\]/);
  assert.match(sgf, /DT\[2026-12-03\]/);
  assert.match(sgf, /BM\[1\]/);
  assert.match(sgf, /IT\[\]/);
  assert.match(sgf, /TR\[aa\]LB\[ba:A\]/);
  assert.match(sgf, /C\[them: good game\]/);

  // Goban reads it back: three lines from move 4, the notes and marks where they were put.
  const opened = openSgf(sgf);
  assert.ok(opened.ok, 'Goban opens it');
  const game = opened.game;
  const byNumber = (n: number) => game.moves.filter(m => m.moveNumber === n);
  assert.equal(byNumber(5).length, 3);
  assert.equal(byNumber(6).length, 2, 'the game’s move 6 and the variation’s second move');
  assert.equal(byNumber(12).length, 1);
  const move4 = byNumber(4)[0] ?? assert.fail('move 4');
  const at4 = goneTo(game, move4.id);
  assert.equal(at4.current.comment, String.raw`Here [it] went wrong \ badly`);
  assert.deepEqual(at4.current.marks, [
    { at: { x: 0, y: 0 }, kind: 'triangle' },
    { at: { x: 1, y: 0 }, kind: 'label', text: 'A' },
  ]);
  assert.equal(at4.current.children.length, 3);
  const deep = game.moves.find(m => m.moveNumber === 6 && m.move?.kind === 'play' && m.move.point.x === 5) ?? assert.fail('4 + 2');
  assert.equal(goneTo(game, deep.id).current.comment, 'better');
  screen.close();
});

test('moves tried after the game’s last move are a variation, not more of the game', async () => {
  const { screen, review, view, send } = await openReview();
  send({ type: 'tap', point: at(8, 8) });
  send({ type: 'tap', point: at(7, 7) });
  assert.equal(review().label, '12 + 2');
  assert.equal(review().hasTree, true);
  assert.deepEqual(review().download, { enabled: true, summary: '1 variation, 0 notes, 0 marks', fileName: '100-12-them-me-review.sgf' });
  assert.deepEqual(
    review().markers.map(m => [m.move, m.summary]),
    [[12, '1 variation']],
  );

  send({ type: 'show-move', move: 12 });
  assert.equal(review().label, 'Move 12/12');
  assert.equal(review().canGoForward, false, '› stays at the end of the game');
  send({ type: 'step', by: 1 });
  assert.equal(review().label, 'Move 12/12');
  assert.deepEqual(
    review().lines?.lines.map(line => [line.letter, line.label, line.selected]),
    [['A', 'J1', false]],
    'the tried line is offered, and isn’t called the game',
  );
  assert.deepEqual(view().board?.next, [{ x: 8, y: 8, color: 'black', letter: 'A', main: false }]);

  send({ type: 'open-tree' });
  const tree = review().tree ?? assert.fail('the tree is open');
  const tried = tree.nodes.filter(node => !node.trunk);
  assert.equal(tried.length, 2);
  assert.ok(tried.every(node => node.column > 0), 'beside the game, not under it');
  assert.match(tree.subtitle, /^1 variation/);

  // In the SGF it's a variation of its own after the game's last move. (SGF readers take a
  // file's first variation as its main line, so Goban shows it carrying the game on.)
  const sgf = screen.reviewSgf() ?? assert.fail('an SGF');
  assert.match(sgf, /;W\[fg\]\n\(;B\[ii\]\n;W\[hh\]\)\)\n$/);
  assert.ok(openSgf(sgf).ok);
  screen.close();
});

/** The RE the review's SGF writes for a game won this way, or undefined if none. */
function resultIn(winner: 'black' | 'white', reason: string): string | undefined {
  const record = recordOf(MOVES, { phase: 'finished', result: { winner, reason, ended: ENDED } });
  return /RE\[([^\]]*)\]/.exec(reviewSgf(record, reviewOf(record), [], 'https://online-go.com'))?.[1];
}

test('the SGF’s result: forfeits as F, and none for a cancelled game', () => {
  assert.equal(resultIn('black', 'Resignation'), 'B+R');
  assert.equal(resultIn('white', 'Timeout'), 'W+T');
  assert.equal(resultIn('white', '6.5 points'), 'W+6.5');
  assert.equal(resultIn('black', 'Disqualification'), 'B+F');
  assert.equal(resultIn('white', 'Abandonment'), 'W+F');
  assert.equal(resultIn('black', 'Moderator Decision'), 'B+');
  assert.equal(resultIn('black', 'Cancellation'), undefined);
});

test('a game still in play has no review', async () => {
  const server = fakeServer(recordOf(MOVES));
  const screen = openGameScreen(server.account, 100, { clockTick: 0, now: () => 0 });
  let view: GameView | null = null;
  screen.subscribe(v => {
    view = v;
  });
  await settle();
  assert.equal((view as GameView | null)?.review, null);
  assert.equal(screen.reviewSgf(), null);
  assert.deepEqual((view as GameView | null)?.board?.marks, []);
  screen.close();
});

function goneTo(game: Game, id: string): Game {
  const result = goToMove(game, id);
  return result.ok ? result.game : assert.fail(result.error.message);
}
