import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OpenChallenge } from '../src/game/challenge.ts';
import { openNewGameScreen } from '../src/screens/new-game-screen.ts';
import type { NewGameView } from '../src/screens/views.ts';
import { fakeServer, ME, openChallenge, recordOf, settle } from './support/fake-ogs.ts';

async function open(challenges: ReadonlyArray<OpenChallenge>) {
  const server = fakeServer(recordOf([]), { challenges });
  const screen = openNewGameScreen(server.account);
  let view: NewGameView | null = null;
  screen.subscribe(v => {
    view = v;
  });
  await settle();
  return { server, screen, view: (): NewGameView => view ?? assert.fail('no view yet') };
}

const ids = (view: NewGameView): Array<number> => view.challenges.map(c => c.challengeId);

test('lists the challenges I can accept, newest first, and hides the rest', async () => {
  const { screen, view } = await open([
    openChallenge(1),
    openChallenge(3),
    openChallenge(2, { correspondence: false }),
    openChallenge(4, { creator: ME }),
    openChallenge(5, { minRank: 30 }),
  ]);
  assert.equal(view().loading, false);
  assert.deepEqual(ids(view()), [3, 1]);
  assert.equal(view().message, '');
  screen.close();
});

test('the list follows the seek graph as challenges come and go', async () => {
  const { server, screen, view } = await open([openChallenge(1)]);
  server.setOpenChallenges([openChallenge(1), openChallenge(2)]);
  assert.deepEqual(ids(view()), [2, 1]);
  server.setOpenChallenges([openChallenge(2)]);
  assert.deepEqual(ids(view()), [2]);
  screen.close();
});

test('filters narrow the list by board size and ranked', async () => {
  const { screen, view } = await open([openChallenge(1, { width: 9, height: 9 }), openChallenge(2, { ranked: false }), openChallenge(3)]);
  screen.dispatch({ type: 'toggle-filter', filter: 'size-9' });
  assert.deepEqual(ids(view()), [3, 2]);
  assert.equal(view().filters.find(f => f.id === 'size-9')?.on, false);
  screen.dispatch({ type: 'toggle-filter', filter: 'ranked' });
  assert.deepEqual(ids(view()), [3]);
  screen.dispatch({ type: 'toggle-filter', filter: 'size-19' });
  assert.deepEqual(ids(view()), []);
  assert.equal(view().message, 'No open challenges match these filters.');
  screen.close();
});

test('with nothing to accept, the message says to create one', async () => {
  const { screen, view } = await open([openChallenge(1, { creator: ME })]);
  assert.match(view().message, /^No open correspondence challenges right now/);
  screen.close();
});

test('accepting a challenge starts its game', async () => {
  const { server, screen, view } = await open([openChallenge(1)]);
  screen.dispatch({ type: 'accept', challengeId: 1 });
  assert.equal(view().accepting, 1);
  await settle();
  assert.deepEqual(server.requests, ['accept 1']);
  assert.equal(view().accepting, null);
  assert.equal(view().started, 1001);
  screen.close();
});

test("when OGS won't start the game, the message says why and nothing starts", async () => {
  const { server, screen, view } = await open([openChallenge(1)]);
  server.refuseNext('Challenge already accepted');
  screen.dispatch({ type: 'accept', challengeId: 1 });
  await settle();
  assert.equal(view().started, null);
  assert.equal(view().accepting, null);
  assert.equal(view().message, "Couldn't start that game. Challenge already accepted");
  screen.close();
});

test('a second accept while the first is under way sends nothing', async () => {
  const { server, screen } = await open([openChallenge(1), openChallenge(2)]);
  screen.dispatch({ type: 'accept', challengeId: 1 });
  screen.dispatch({ type: 'accept', challengeId: 2 });
  await settle();
  assert.deepEqual(server.requests, ['accept 1']);
  screen.close();
});
