import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openGamesScreen } from '../src/screens/games-screen.ts';
import { openPastGamesScreen, PAGE_SIZE } from '../src/screens/past-games-screen.ts';
import { dateText, monthText, resultLine } from '../src/screens/results.ts';
import type { FinishedGame, GameResult } from '../src/game/game-record.ts';
import type { GamesView, PastGamesView } from '../src/screens/views.ts';
import { fakeServer, finishedGame, ME, recordOf, settle, THEM } from './support/fake-ogs.ts';

/** Midday on 15 December 2026, in the device's time zone. */
const NOW = new Date(2026, 11, 15, 12).getTime();

const result = (reason: string, winner: 'black' | 'white' | null = 'black'): GameResult => ({ winner, reason, ended: null });

test('results are worded from my side, or from both when I only watched', () => {
  assert.deepEqual(resultLine(result('6.5 points'), 'black'), { text: 'Won by 6.5', outcome: 'won' });
  assert.deepEqual(resultLine(result('Resignation'), 'white'), { text: 'Lost by resignation', outcome: 'lost' });
  assert.deepEqual(resultLine(result('Timeout'), 'black'), { text: 'Won on time', outcome: 'won' });
  assert.deepEqual(resultLine(result('1 point'), 'black'), { text: 'Won by 1', outcome: 'won' });
  assert.deepEqual(resultLine(result(''), 'black'), { text: 'Won', outcome: 'won' });
  assert.deepEqual(resultLine(result('Resignation'), null), { text: 'Black won by resignation', outcome: 'none' });
  assert.deepEqual(resultLine(result('', null), 'black'), { text: 'No result', outcome: 'none' });
  assert.deepEqual(resultLine(result('Cancellation'), 'black', true), { text: 'Cancelled', outcome: 'none' }, 'OGS names a winner, but it counts for no one');
  assert.deepEqual(resultLine(result('Resignation'), 'black', true), { text: 'Annulled', outcome: 'none' });
});

test('dates leave out the year when it is this one', () => {
  assert.equal(dateText(new Date(2026, 11, 3, 12).getTime(), NOW), '3 Dec');
  assert.equal(dateText(new Date(2025, 5, 30, 12).getTime(), NOW), '30 Jun 2025');
  assert.equal(monthText(new Date(2026, 10, 2, 12).getTime(), NOW), 'November');
  assert.equal(monthText(new Date(2025, 0, 2, 12).getTime(), NOW), 'January 2025');
});

/** Ended `day` days into December 2026, at midday. */
const inDecember = (day: number): number => new Date(2026, 11, day, 12).getTime();

test('the games list shows the three most recent finished games, from my side', async () => {
  const server = fakeServer(recordOf([]), {
    finished: [
      finishedGame(9, inDecember(10), 0, { result: { winner: 'white', reason: '6.5 points', ended: inDecember(10) } }),
      finishedGame(8, inDecember(10), 1, { players: { black: THEM, white: ME } }),
      finishedGame(7, inDecember(10), 2),
      finishedGame(6, inDecember(10), 3),
    ],
  });
  const screen = openGamesScreen(server.account, { now: () => NOW });
  let view = null as GamesView | null;
  screen.subscribe(v => {
    view = v;
  });
  await settle();
  const finished = (view ?? assert.fail('no view')).finished;
  assert.deepEqual(finished[0], {
    gameId: 9,
    opponent: THEM.name,
    myColor: 'black',
    width: 19,
    height: 19,
    details: '19×19 · 10 Dec',
    result: 'Lost by 6.5',
    outcome: 'lost',
  });
  assert.deepEqual(
    finished.map(f => [f.gameId, f.myColor, f.result]),
    [
      [9, 'black', 'Lost by 6.5'],
      [8, 'white', 'Lost by resignation'],
      [7, 'black', 'Won by resignation'],
    ],
  );
  screen.close();
});

async function openPast(finished: ReadonlyArray<FinishedGame>) {
  const server = fakeServer(recordOf([]), { finished });
  const screen = openPastGamesScreen(server.account, { now: () => NOW });
  let view: PastGamesView | null = null;
  screen.subscribe(v => {
    view = v;
  });
  await settle();
  return { screen, view: (): PastGamesView => view ?? assert.fail('no view yet') };
}

const idsByMonth = (view: PastGamesView): Array<[string, Array<number>]> => view.months.map(m => [m.title, m.games.map(g => g.gameId)]);

test('past games are grouped by the month they ended in, with the year for other years', async () => {
  const { screen, view } = await openPast([
    finishedGame(3, NOW, 1),
    finishedGame(2, NOW, 30),
    finishedGame(1, NOW, 400),
  ]);
  assert.deepEqual(idsByMonth(view()), [
    ['December', [3]],
    ['November', [2]],
    ['November 2025', [1]],
  ]);
  assert.equal(view().message, '');
  assert.equal(view().more, false);
  screen.close();
});

test('the filters show the games I won or lost, and say so when there are none', async () => {
  const lost = { result: { winner: 'white' as const, reason: 'Resignation', ended: inDecember(1) } };
  const { screen, view } = await openPast([finishedGame(2, NOW, 1), finishedGame(1, NOW, 2, lost)]);
  assert.deepEqual(
    view().filters.map(f => [f.id, f.on]),
    [
      ['all', true],
      ['won', false],
      ['lost', false],
    ],
  );
  screen.dispatch({ type: 'filter', filter: 'lost' });
  assert.deepEqual(idsByMonth(view()), [['December', [1]]]);
  assert.equal(view().filters.find(f => f.on)?.id, 'lost');
  screen.dispatch({ type: 'filter', filter: 'won' });
  assert.deepEqual(idsByMonth(view()), [['December', [2]]]);
  screen.close();

  const none = await openPast([finishedGame(1, NOW, 1)]);
  none.screen.dispatch({ type: 'filter', filter: 'lost' });
  assert.deepEqual(none.view().months, []);
  assert.equal(none.view().message, 'No games lost yet.');
  none.screen.close();
});

test('older games load a page at a time when asked', async () => {
  const games = Array.from({ length: PAGE_SIZE + 5 }, (_, i) => finishedGame(1000 - i, NOW, 1 + i / 10));
  const { screen, view } = await openPast(games);
  const shown = (): number => view().months.reduce((n, m) => n + m.games.length, 0);
  assert.equal(shown(), PAGE_SIZE);
  assert.equal(view().more, true);

  screen.dispatch({ type: 'load-more' });
  assert.equal(view().loadingMore, true);
  await settle();
  assert.equal(shown(), PAGE_SIZE + 5);
  assert.equal(view().more, false);
  assert.equal(view().loadingMore, false);

  screen.dispatch({ type: 'refresh' });
  await settle();
  assert.equal(shown(), PAGE_SIZE, 'a refresh starts again from the newest');
  screen.close();
});

test('with no finished games, the list says so', async () => {
  const { screen, view } = await openPast([]);
  assert.equal(view().loading, false);
  assert.equal(view().message, 'No finished games yet.');
  screen.close();
});
