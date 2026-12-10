// Properties of the game screen, driven by random sessions: a person tapping and pressing buttons
// while the opponent plays, against a fake server that refuses anything OGS would.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { samePoint } from '../src/game/game-record.ts';
import type { GameRecord } from '../src/game/game-record.ts';
import { positionOf } from '../src/game/rules.ts';
import { openGameScreen } from '../src/screens/game-screen.ts';
import type { GameAction, GameView } from '../src/screens/views.ts';
import { fakeServer, recordOf, settle } from '../test/support/fake-ogs.ts';
import { fc, pointOn } from './support.ts';

type Step =
  | { readonly kind: 'tap'; readonly x: number; readonly y: number }
  | { readonly kind: 'tap-and-submit'; readonly x: number; readonly y: number }
  | { readonly kind: 'press'; readonly action: GameAction }
  | { readonly kind: 'opponent-moves'; readonly x: number; readonly y: number }
  | { readonly kind: 'opponent-passes' }
  | { readonly kind: 'show-move'; readonly move: number };

const press = (action: GameAction, weight: number): fc.WeightedArbitrary<Step> => ({ weight, arbitrary: fc.constant({ kind: 'press' as const, action }) });

// Weighted so that sessions get somewhere: games are mostly played out, reach scoring often, and
// end by resignation only now and then.
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 30, arbitrary: pointOn(9).map(p => ({ kind: 'tap' as const, ...p })) },
  { weight: 100, arbitrary: pointOn(9).map(p => ({ kind: 'tap-and-submit' as const, ...p })) },
  { weight: 100, arbitrary: pointOn(9).map(p => ({ kind: 'opponent-moves' as const, ...p })) },
  { weight: 12, arbitrary: fc.constant({ kind: 'opponent-passes' as const }) },
  press('pass', 12),
  press('cancel', 8),
  press('submit', 8),
  press('accept-score', 6),
  press('resume-play', 6),
  press('resign', 1),
  // Stepping back through the game, now and then past either end.
  { weight: 10, arbitrary: fc.integer({ min: -2, max: 80 }).map(move => ({ kind: 'show-move' as const, move })) },
);

/** Every rule a view must follow, whatever happened before it. */
function checkView(view: GameView): void {
  // A renderer across a bridge gets the view as JSON, so it must survive the trip unchanged.
  // oxlint-disable-next-line unicorn/prefer-structured-clone -- The point is the JSON round trip, which structuredClone doesn't make.
  assert.deepEqual(JSON.parse(JSON.stringify(view)), view);

  const record = view.record;
  const actions = view.actions.map(a => a.action);
  const preview = view.board?.preview ?? null;
  if (preview) {
    assert.ok(record, 'a preview needs a game');
    assert.equal(record.phase, 'playing');
    assert.equal(record.nextColor, view.myColor, 'a preview only on my turn');
    assert.equal(preview.color, view.myColor);
    assert.ok(!positionOf(record).stones.some(s => samePoint(s, preview)), 'a preview only on an empty point');
  }
  assert.equal(actions.includes('submit'), preview !== null, 'Submit exactly when there is a preview');
  assert.equal(new Set(actions).size, actions.length, 'no button twice');
  if (record?.phase === 'finished') {
    assert.deepEqual(actions, [], 'no buttons once the game is over');
  }
  assert.equal(
    view.players.black.toMove && view.players.white.toMove,
    false,
    'only one player to move',
  );
  assert.ok(view.actions.filter(a => a.primary).length <= 1, 'at most one primary button');
  for (const button of view.actions) {
    assert.equal(button.confirm !== null, button.action === 'pass' || button.action === 'resign', 'Pass and Resign ask first');
  }
  const navigation = view.navigation;
  assert.equal(navigation === null, record === null, 'navigation exactly when there is a game');
  if (navigation && record) {
    assert.ok(navigation.shown >= 0 && navigation.shown <= navigation.latest, 'the shown move is in the game');
    if (view.review) {
      // A finished game's taps try moves: a variation goes on from the shown move of the game.
      assert.ok(record.moves.length - record.setupMoves >= navigation.shown, 'a variation goes on from the shown move');
      assert.equal(preview, null, 'no preview in a review');
    } else {
      assert.equal(record.moves.length - record.setupMoves, navigation.shown, 'the record is cut at the shown move');
    }
    if (navigation.shown < navigation.latest) {
      assert.equal(preview, null, 'no preview on an earlier move');
    }
  }
}

/** Plays a session through the screen, checking every view, and returns the server's final record. */
async function playSession(iAmBlack: boolean, steps: ReadonlyArray<Step>): Promise<GameRecord> {
  const me = { id: 1, name: 'me' };
  const them = { id: 2, name: 'them' };
  const server = fakeServer(recordOf([], { players: iAmBlack ? { black: me, white: them } : { black: them, white: me } }));
  const screen = openGameScreen(server.account, 100, { clockTick: 0, now: () => 0 });
  let latest: GameView | null = null;
  screen.subscribe(view => {
    checkView(view);
    latest = view;
  });
  await settle();

  for (const next of steps) {
    switch (next.kind) {
      case 'tap':
        screen.dispatch({ type: 'tap', point: { x: next.x, y: next.y } });
        break;
      case 'tap-and-submit':
        screen.dispatch({ type: 'tap', point: { x: next.x, y: next.y } });
        screen.dispatch({ type: 'submit' });
        break;
      case 'press':
        screen.dispatch({ type: next.action });
        break;
      case 'opponent-moves':
        server.opponentMoves({ x: next.x, y: next.y });
        break;
      case 'opponent-passes':
        server.opponentPasses();
        break;
      case 'show-move':
        screen.dispatch({ type: 'show-move', move: next.move });
        break;
    }
  }
  // Back to the latest move, where the board shows the whole game.
  screen.dispatch({ type: 'show-move', move: Number.MAX_SAFE_INTEGER });

  assert.deepEqual(server.refused, []);
  // The screen ends showing the server's latest record.
  assert.equal((latest as GameView | null)?.record, server.record());
  screen.close();
  return server.record();
}

const session = fc.tuple(fc.boolean(), fc.array(step, { minLength: 10, maxLength: 200, size: 'max' }));

test('in any session, every view follows the rules and the client never sends what OGS would refuse', async () => {
  await fc.assert(fc.asyncProperty(session, async ([iAmBlack, steps]) => void (await playSession(iAmBlack, steps))));
});

// A guard on the generator: if sessions stopped reaching scoring or the end, the property above
// would pass without testing those phases.
test('random sessions reach scoring, mark dead stones, and finish', async () => {
  const finals = await Promise.all(fc.sample(session, 300).map(([iAmBlack, steps]) => playSession(iAmBlack, steps)));
  const share = (keep: (record: GameRecord) => boolean): number => finals.filter(keep).length / finals.length;
  assert.ok(share(r => r.moves.length >= 20) > 0.3, 'sessions play out games');
  assert.ok(share(r => r.phase === 'scoring' || r.result?.reason === '0.5 points') > 0.1, 'sessions reach scoring');
  assert.ok(share(r => r.deadStones.length > 0) > 0.02, 'sessions mark dead stones');
  assert.ok(share(r => r.phase === 'finished') > 0.1, 'sessions finish');
});
