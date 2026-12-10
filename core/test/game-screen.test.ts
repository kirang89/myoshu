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

test('a finished game is for review: a slider, captures and the winner at each move, and taps send nothing', async () => {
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

  // A tap tries a move in the review (review.test.ts); nothing goes to OGS.
  screen.dispatch({ type: 'tap', point: { x: 4, y: 4 } });
  assert.equal(view().message, '');
  assert.equal(view().board?.preview, null);
  assert.equal(view().review?.label, '2 + 1');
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

test("chat: my opponent's messages count as new until the chat is opened, and while it's open they're read at once", async () => {
  const { server, screen, view } = await openGame();
  assert.deepEqual(
    { unread: view().chat?.unread, open: view().chat?.open, empty: view().chat?.empty, title: view().chat?.title },
    { unread: 0, open: false, empty: 'No messages yet.', title: 'Chat with them' },
  );
  server.opponentSays('Have a good game');
  server.opponentSays('🙂');
  assert.equal(view().chat?.unread, 2);

  screen.dispatch({ type: 'open-chat' });
  assert.equal(view().chat?.open, true);
  assert.equal(view().chat?.unread, 0);
  server.opponentSays('Ready?');
  assert.equal(view().chat?.unread, 0, 'read as it came');

  screen.dispatch({ type: 'close-chat' });
  server.opponentSays('Your move');
  assert.equal(view().chat?.unread, 1);
  screen.close();
});

test('a message goes out about the move the board shows, and comes back under that move', async () => {
  const moves = [
    { color: 'black', point: { x: 2, y: 2 } },
    { color: 'white', point: { x: 6, y: 6 } },
  ] as const;
  const { server, screen, view } = await openGame(recordOf([...moves]));
  assert.equal(view().chat?.canSend, true);
  assert.equal(view().chat?.placeholder, 'Message them');
  assert.equal(view().chat?.about, '', 'at the latest move, nothing to say');

  screen.dispatch({ type: 'send-chat', text: '  Hello  ' });
  screen.dispatch({ type: 'show-move', move: 1 });
  assert.equal(view().chat?.about, 'About move 1');
  screen.dispatch({ type: 'send-chat', text: 'Was this too slow?' });
  screen.dispatch({ type: 'send-chat', text: '   ' });
  server.opponentSays('Maybe a little', 1);
  assert.deepEqual(server.said, [
    { text: 'Hello', move: 2 },
    { text: 'Was this too slow?', move: 1 },
  ]);
  assert.deepEqual(server.refused, []);

  const chat = view().chat;
  assert.deepEqual(
    chat?.moves.map(m => ({ move: m.move, shown: m.shown, lines: m.messages.map(l => `${l.mine ? 'me' : 'them'}: ${l.text}`) })),
    [
      { move: 2, shown: false, lines: ['me: Hello'] },
      { move: 1, shown: true, lines: ['me: Was this too slow?', 'them: Maybe a little'] },
    ],
  );
  assert.match(chat?.moves[0]?.label ?? '', /^Move 2 · 1 Jan 2026$/);
  assert.equal(chat?.moves[1]?.label, 'Move 1', 'the date only when it changes');
  assert.equal(chat?.empty, '');

  screen.dispatch({ type: 'show-move', move: 0 });
  assert.equal(view().chat?.about, 'About the empty board');
  screen.close();
});

test('chat lines sent again appear once; removed lines go; a reset starts the log again', async () => {
  const { server, screen, view } = await openGame();
  server.opponentSays('one');
  server.opponentSays('two');
  const first = { id: 'chat-1', playerId: THEM.id, name: THEM.name, text: 'one', move: 0, time: Date.UTC(2026, 0, 1) };
  server.sendChat({ kind: 'chat', message: first });
  assert.deepEqual(view().chat?.moves.flatMap(m => m.messages.map(l => l.text)), ['one', 'two']);

  server.sendChat({ kind: 'chat-removed', ids: ['chat-2'] });
  assert.deepEqual(view().chat?.moves.flatMap(m => m.messages.map(l => l.text)), ['one']);

  server.sendChat({ kind: 'chat-reset' });
  assert.deepEqual(view().chat?.moves, []);
  server.sendChat({ kind: 'chat', message: first });
  assert.deepEqual(view().chat?.moves.flatMap(m => m.messages.map(l => l.text)), ['one']);
  screen.close();
});

test('what was read is kept with the game: opened again, only newer messages are new, and offline it can only be read', async () => {
  const server = fakeServer(recordOf([]));
  const open = async (account = server.account) => {
    const screen = openGameScreen(account, 100, { clockTick: 0, now: () => 0 });
    let view: GameView | null = null;
    screen.subscribe(v => {
      view = v;
    });
    await settle();
    return { screen, view: (): GameView => view ?? assert.fail('no view yet') };
  };
  const first = await open();
  server.opponentSays('Hello');
  first.screen.dispatch({ type: 'open-chat' });
  first.screen.close();

  server.opponentSays('Still there?');
  const second = await open();
  assert.equal(second.view().chat?.unread, 1);
  second.screen.close();

  // The app started again, over the same storage, with no network.
  const later = fakeServer(recordOf([]), { platform: server.platform, reachable: false });
  const offline = await open(later.account);
  assert.deepEqual(offline.view().chat?.moves.flatMap(m => m.messages.map(l => l.text)), ['Hello', 'Still there?']);
  assert.equal(offline.view().chat?.canSend, false);
  offline.screen.dispatch({ type: 'send-chat', text: 'Back soon' });
  assert.deepEqual(later.said, []);
  offline.screen.close();
});

test('when watching, there is no chat', async () => {
  const watched = recordOf([], { players: { black: THEM, white: { id: 3, name: 'other' } } });
  const { screen, view } = await openGame(watched);
  assert.equal(view().chat, null);
  screen.close();
});
