import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatFrom, clockFrom, decodePoints, encodePoints, finishedFrom, finishedPageFrom, recordFromGameData, scoringFor, summaryFrom } from '../src/ogs/wire-format.ts';
import type { WireGameData } from '../src/ogs/wire-format.ts';

function gameData(overrides: Partial<WireGameData>): WireGameData {
  return {
    game_id: 1,
    width: 9,
    height: 9,
    rules: 'japanese',
    komi: 6.5,
    moves: [],
    phase: 'play',
    black_player_id: 10,
    white_player_id: 20,
    players: { black: { id: 10, username: 'b' }, white: { id: 20, username: 'w' } },
    ...overrides,
  };
}

test('points are letter pairs, and passes decode to nothing', () => {
  assert.equal(encodePoints([{ x: 3, y: 3 }, { x: 18, y: 0 }]), 'ddsa');
  assert.deepEqual(decodePoints('..dd'), [{ x: 3, y: 3 }]);
});

test('Japanese and Korean rules count territory; the others count area', () => {
  assert.equal(scoringFor('Korean'), 'territory');
  assert.equal(scoringFor('aga'), 'area');
});

test('moves alternate from Black, and a pass is a move with no point', () => {
  const record = recordFromGameData(gameData({ moves: [[2, 2, 0], [-1, -1, 0], [3, 3, 0]] }));
  assert.deepEqual(
    record.moves.map(m => m.color),
    ['black', 'white', 'black'],
  );
  assert.equal(record.moves[1]?.point, null);
  assert.equal(record.nextColor, 'white');
});

test('a fixed handicap arrives as setup stones, and White moves first', () => {
  const record = recordFromGameData(gameData({ handicap: 2, initial_state: { black: 'ccgg' }, initial_player: 'white', moves: [[4, 4, 0]] }));
  assert.equal(record.setupMoves, 2);
  assert.deepEqual(
    record.moves.map(m => m.color),
    ['black', 'black', 'white'],
  );
  assert.equal(record.nextColor, 'black');
});

test('with free handicap placement Black places the stones, skipping old placement passes', () => {
  const record = recordFromGameData(
    gameData({ rules: 'chinese', handicap: 2, free_handicap_placement: true, moves: [[2, 2, 0], [-1, -1, 0], [6, 6, 0], [4, 4, 0]] }),
  );
  assert.deepEqual(
    record.moves.map(m => m.color),
    ['black', 'black', 'white'],
  );
});

test('a finished game says who won and how', () => {
  const record = recordFromGameData(gameData({ phase: 'finished', winner: 20, outcome: 'Resignation', end_time: 1_796_732_412 }));
  assert.deepEqual(record.result, { winner: 'white', reason: 'Resignation', ended: 1_796_732_412_000 });
});

test('clocks: byo-yomi, a paused clock, and simple time from the expiration', () => {
  const clock = clockFrom({
    current_player: 10,
    black_player_id: 10,
    white_player_id: 20,
    last_move: 1000,
    black_time: { thinking_time: 30, periods: 5, period_time: 10 },
    white_time: { thinking_time: 60 },
  });
  assert.equal(clock.running, 'black');
  assert.deepEqual(clock.times.black, { system: 'byo-yomi', seconds: 30, periods: 5, periodSeconds: 10 });
  assert.deepEqual(clock.times.white, { system: 'main', seconds: 60 });
  assert.equal(clockFrom({ current_player: 10, black_player_id: 10, white_player_id: 20, last_move: 0, pause: { paused: true } }).running, null);
  const simple = clockFrom({ current_player: 20, black_player_id: 10, white_player_id: 20, last_move: 1000, expiration: 31_000, white_time: 99 });
  assert.deepEqual(simple.times.white, { system: 'per-move', seconds: 30 });
});

test('a game summary finds whose move it is in either shape OGS sends', () => {
  const players = { black: { id: 1, username: 'a' }, white: { id: 2, username: 'b' } };
  assert.equal(summaryFrom({ id: 5, width: 19, height: 19, ...players, player_to_move: 2 }).playerToMove, 2);
  assert.equal(summaryFrom({ id: 5, width: 19, height: 19, ...players, json: { clock: { current_player: 1 } } }).playerToMove, 1);
});

test('a game from the overview carries its move number, clock and pause; one from the socket too', () => {
  const players = { black: { id: 1, username: 'a' }, white: { id: 2, username: 'b' } };
  const overview = summaryFrom({
    id: 5,
    width: 19,
    height: 19,
    ...players,
    json: { moves: [[3, 3], [15, 15]], clock: { expiration: 1_797_325_791_007 }, pause_control: {} },
  });
  assert.equal(overview.moveNumber, 2);
  assert.equal(overview.clockExpiration, 1_797_325_791_007);
  assert.equal(overview.paused, false);
  assert.equal(summaryFrom({ id: 5, width: 19, height: 19, ...players, json: { pause_control: { weekend: true } } }).paused, true);

  const socket = summaryFrom({ id: 5, width: 19, height: 19, ...players, move_number: 40, clock_expiration: 1_797_325_791, paused: true });
  assert.equal(socket.moveNumber, 40);
  // Seconds become ms.
  assert.equal(socket.clockExpiration, 1_797_325_791_000);
  assert.equal(socket.paused, true);

  const bare = summaryFrom({ id: 5, width: 19, height: 19, ...players });
  assert.deepEqual([bare.moveNumber, bare.clockExpiration, bare.paused], [0, null, false]);
});

test("a finished game from the players' game list: who lost decides the winner, and an annulled game has none", () => {
  const game = {
    id: 7,
    width: 13,
    height: 13,
    players: { black: { id: 10, username: 'b' }, white: { id: 20, username: 'w' } },
    outcome: '1.5 points',
    black_lost: false,
    white_lost: true,
    annulled: false,
    ended: '2026-12-08T12:20:12.986Z',
  };
  assert.deepEqual(finishedFrom(game), {
    id: 7,
    width: 13,
    height: 13,
    players: { black: { id: 10, name: 'b' }, white: { id: 20, name: 'w' } },
    result: { winner: 'black', reason: '1.5 points', ended: Date.UTC(2026, 11, 8, 12, 20, 12, 986) },
    annulled: false,
  });
  assert.equal(finishedFrom({ ...game, annulled: true }).result.winner, null);
  assert.equal(finishedFrom({ ...game, black_lost: true }).result.winner, null, 'both lost: a cancelled game');
  assert.equal(finishedFrom({ ...game, ended: null }).result.ended, null);
  assert.equal(finishedPageFrom({ results: [game], next: 'https://online-go.com/api/v1/players/1/games/?page=2' }).more, true);
  assert.equal(finishedPageFrom({ results: [], next: null }).more, false);
  assert.equal(finishedPageFrom({ results: [], next: null, count: 20 }).total, 20);
  assert.equal(finishedPageFrom({ results: [] }).total, null);
});

test("chat lines: the players' channel only, in ms, with shared variations said in words", () => {
  // As OGS sent it for an ongoing public game (other fields left out).
  const line = { chat_id: 'ad0af30', body: 'Hello Dok 😄', date: 1_795_898_312, move_number: 0, player_id: 52, username: 'trohde' };
  assert.deepEqual(chatFrom({ channel: 'main', line }), { id: 'ad0af30', playerId: 52, name: 'trohde', text: 'Hello Dok 😄', move: 0, time: 1_795_898_312_000 });
  assert.equal(chatFrom({ channel: 'spectator', line }), null);
  assert.equal(chatFrom({ channel: 'main', line: { ...line, body: { type: 'translated', en: 'Good game', ja: 'いい対局' } } })?.text, 'Good game');
  assert.equal(chatFrom({ channel: 'main', line: { ...line, body: { type: 'analysis', name: 'Ladder?', from: 3, moves: 'ddcc' } } })?.text, 'Shared a variation, “Ladder?”, on OGS.');
  assert.equal(chatFrom({ channel: 'main', line: { ...line, body: { type: 'something-new' } } }), null);
});
