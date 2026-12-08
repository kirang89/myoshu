import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openGameScreen } from '../src/screens/game-screen.ts';
import { dateText } from '../src/screens/results.ts';
import type { GameView } from '../src/screens/views.ts';
import { fakeServer, recordOf, settle, THEM } from './support/fake-ogs.ts';

async function openGame(record = recordOf([])) {
  const server = fakeServer(record);
  const screen = openGameScreen(server.account, record.id, { clockTick: 0, now: () => 0 });
  let view: GameView | null = null;
  screen.subscribe(v => {
    view = v;
  });
  await settle();
  return { server, screen, view: (): GameView => view ?? assert.fail('no view yet') };
}

const actionsOf = (view: GameView): Array<string> => view.actions.map(a => a.action);

test('a tap previews the stone; Submit sends it; the server echo clears the preview', async () => {
  const { server, screen, view } = await openGame();
  assert.equal(view().message, '', 'the player line shows whose move it is');
  assert.equal(view().players.black.toMove, true);
  assert.deepEqual(actionsOf(view()), ['pass', 'resign']);

  screen.dispatch({ type: 'tap', point: { x: 4, y: 4 } });
  assert.deepEqual(view().board?.preview, { x: 4, y: 4, color: 'black' });
  assert.deepEqual(actionsOf(view()), ['submit', 'cancel', 'resign']);
  assert.equal(view().message, '', 'Submit and Cancel say what a preview needs');

  screen.dispatch({ type: 'submit' });
  assert.equal(server.record().moves.length, 1);
  assert.equal(view().board?.preview, null);
  assert.equal(view().message, '', 'the player line shows it is their move');
  assert.equal(view().players.white.toMove, true);
  screen.close();
});

test("a tap on the opponent's turn previews nothing", async () => {
  const { screen, view } = await openGame(recordOf([{ color: 'black', point: { x: 0, y: 0 } }]));
  screen.dispatch({ type: 'tap', point: { x: 4, y: 4 } });
  assert.equal(view().board?.preview, null);
  assert.equal(view().message, 'Not your move.');
  screen.close();
});

test('an illegal tap says why and keeps the board as it was', async () => {
  const { screen, view } = await openGame(recordOf([{ color: 'black', point: { x: 4, y: 4 } }, { color: 'white', point: { x: 0, y: 0 } }]));
  screen.dispatch({ type: 'tap', point: { x: 4, y: 4 } });
  assert.equal(view().board?.preview, null);
  assert.notEqual(view().message, '', 'the message says why');
  screen.close();
});

test('while scoring, a tap marks the whole group dead, and a second tap brings it back', async () => {
  const scoring = recordOf(
    [
      { color: 'black', point: { x: 0, y: 0 } },
      { color: 'white', point: { x: 1, y: 0 } },
      { color: 'black', point: null },
      { color: 'white', point: null },
    ],
    { phase: 'scoring' },
  );
  const { server, screen, view } = await openGame(scoring);
  assert.deepEqual(actionsOf(view()), ['accept-score', 'resume-play']);
  screen.dispatch({ type: 'tap', point: { x: 1, y: 0 } });
  assert.deepEqual(server.record().deadStones, [{ x: 1, y: 0 }]);
  screen.dispatch({ type: 'tap', point: { x: 1, y: 0 } });
  assert.deepEqual(server.record().deadStones, []);
  screen.close();
});

test('resigning finishes the game, and the result says who won', async () => {
  const { screen, view } = await openGame();
  assert.equal(view().result, null);
  screen.dispatch({ type: 'resign' });
  assert.deepEqual(view().result, { text: 'Lost by resignation', outcome: 'lost', date: dateText(0, 0) }, 'it ended now');
  assert.equal(view().message, '', 'the result says it');
  assert.deepEqual(view().actions, []);
  screen.close();
});

test('a finished game is for review: a slider, captures and the winner at each move, and taps do nothing', async () => {
  // Black captures White's corner stone with its third move.
  const moves = [
    { color: 'black', point: { x: 1, y: 0 } },
    { color: 'white', point: { x: 0, y: 0 } },
    { color: 'black', point: { x: 0, y: 1 } },
  ] as const;
  const ended = Date.UTC(2026, 11, 3, 12);
  const { server, screen, view } = await openGame(
    recordOf([...moves], { phase: 'finished', result: { winner: 'black', reason: 'Resignation', ended } }),
  );
  assert.deepEqual(view().result, { text: 'Won by resignation', outcome: 'won', date: dateText(ended, 0) });
  assert.deepEqual(view().navigation, { shown: 3, latest: 3, slider: true });
  assert.deepEqual(view().players.black, { name: 'me', clock: '', toMove: false, captures: '1 captured', winner: true });
  assert.deepEqual(view().players.white, { name: 'them', clock: '', toMove: false, captures: '', winner: false });
  assert.deepEqual(view().actions, []);

  screen.dispatch({ type: 'show-move', move: 2 });
  assert.equal(view().players.black.captures, '', 'not captured yet at move 2');
  assert.equal(view().result?.text, 'Won by resignation', 'the result stays while looking back');

  screen.dispatch({ type: 'tap', point: { x: 4, y: 4 } });
  assert.equal(view().message, '');
  assert.equal(view().board?.preview, null);
  assert.equal(server.record().moves.length, 3);
  screen.close();
});

test('when watching, there are no buttons and taps do nothing', async () => {
  const watched = recordOf([], { players: { black: THEM, white: { id: 3, name: 'other' } } });
  const { server, screen, view } = await openGame(watched);
  screen.dispatch({ type: 'tap', point: { x: 4, y: 4 } });
  assert.deepEqual(view().actions, []);
  assert.equal(view().myColor, null);
  assert.equal(server.record().moves.length, 0);
  screen.close();
});

test('clocks show while playing', async () => {
  const { server, screen, view } = await openGame();
  server.sendClock({ running: 'black', startedAt: 0, times: { black: { system: 'main', seconds: 300 }, white: { system: 'main', seconds: 300 } } });
  assert.equal(view().players.black.clock, '5:00');
  assert.equal(view().players.black.toMove, true);
  screen.close();
});

test('stepping back shows an earlier position, refuses taps there, and the latest move follows the game again', async () => {
  const moves = [
    { color: 'black', point: { x: 2, y: 2 } },
    { color: 'white', point: { x: 6, y: 6 } },
  ] as const;
  const { server, screen, view } = await openGame(recordOf([...moves]));
  assert.deepEqual(view().navigation, { shown: 2, latest: 2, slider: false });

  screen.dispatch({ type: 'show-move', move: 1 });
  assert.deepEqual(view().navigation, { shown: 1, latest: 2, slider: false });
  assert.equal(view().board?.stones.length, 1);
  assert.equal(view().message, '', 'the navigation shows which move this is');

  screen.dispatch({ type: 'tap', point: { x: 4, y: 4 } });
  assert.equal(view().board?.preview, null);
  assert.match(view().message, /earlier move/);

  // The opponent's next move doesn't pull the board forward while looking back.
  server.opponentMoves({ x: 0, y: 0 });
  screen.dispatch({ type: 'show-move', move: 99 });
  assert.deepEqual(view().navigation, { shown: 2, latest: 2, slider: false });
  assert.equal(view().record, server.record());
  screen.close();
});

test('while scoring, the message gives the count', async () => {
  const { server, screen, view } = await openGame(recordOf([{ color: 'black', point: { x: 2, y: 2 } }, { color: 'white', point: { x: 6, y: 6 } }]));
  screen.dispatch({ type: 'pass' });
  server.opponentPasses();
  assert.equal(view().record?.phase, 'scoring');
  assert.match(view().message, /^Black [\d.]+ · White [\d.]+\. Tap groups/);
  screen.close();
});

test('Pass and Resign say what they will do before they do it', async () => {
  const { view } = await openGame();
  const pass = view().actions.find(a => a.action === 'pass');
  const resign = view().actions.find(a => a.action === 'resign');
  assert.equal(pass?.confirm?.confirmLabel, 'Pass');
  assert.equal(resign?.destructive, true);
  assert.equal(resign?.confirm?.confirmLabel, 'Resign');
});

test('a cancelled game names no winner, though OGS does', async () => {
  const { screen, view } = await openGame(
    recordOf([{ color: 'black', point: { x: 2, y: 2 } }], { phase: 'finished', result: { winner: 'black', reason: 'Cancellation', ended: 0 } }),
  );
  assert.deepEqual(view().result, { text: 'Cancelled', outcome: 'none', date: dateText(0, 0) });
  assert.equal(view().players.black.winner, false);
  screen.close();
});
