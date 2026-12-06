import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodePoints, encodePoints, rulesFor, toGame, withRemoved } from '../src/convert.ts';
import type { OgsGameData } from '../src/convert.ts';
import { clockText, formatSeconds } from '../src/clock.ts';

function gamedata(overrides: Partial<OgsGameData>): OgsGameData {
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

function stoneAt(data: OgsGameData, x: number, y: number): string | undefined {
  const result = toGame(data);
  assert.ok(result.ok, result.ok ? '' : result.reason);
  return result.game.stones.find(s => s.x === x && s.y === y)?.color;
}

test('letter pairs round-trip, and passes are skipped', () => {
  const points = [{ x: 3, y: 3 }, { x: 18, y: 0 }];
  assert.deepEqual(decodePoints(encodePoints(points)), points);
  assert.deepEqual(decodePoints('..dd'), [{ x: 3, y: 3 }]);
});

test('rules map to territory or area counting', () => {
  assert.equal(rulesFor('Korean'), 'japanese');
  assert.equal(rulesFor('aga'), 'chinese');
});

test('moves alternate from Black, and passes are kept', () => {
  const data = gamedata({ moves: [[2, 2, 0], [-1, -1, 0], [3, 3, 0]] });
  const result = toGame(data);
  assert.ok(result.ok);
  assert.equal(result.game.toPlay, 'white');
  assert.equal(stoneAt(data, 2, 2), 'black');
  assert.equal(stoneAt(data, 3, 3), 'black');
});

test('fixed handicap comes as setup stones, and White moves first', () => {
  const data = gamedata({ handicap: 2, initial_state: { black: 'ccgg', white: '' }, initial_player: 'white', moves: [[4, 4, 0]] });
  assert.equal(stoneAt(data, 2, 2), 'black');
  assert.equal(stoneAt(data, 6, 6), 'black');
  assert.equal(stoneAt(data, 4, 4), 'white');
});

test('free handicap: Black plays the first moves, skipping old placement passes', () => {
  const data = gamedata({
    rules: 'chinese',
    handicap: 2,
    free_handicap_placement: true,
    moves: [[2, 2, 0], [-1, -1, 0], [6, 6, 0], [4, 4, 0]],
  });
  assert.equal(stoneAt(data, 2, 2), 'black');
  assert.equal(stoneAt(data, 6, 6), 'black');
  assert.equal(stoneAt(data, 4, 4), 'white');
});

test('two passes start scoring, and removed stones mark their group dead', () => {
  const data = gamedata({ moves: [[2, 2, 0], [-1, -1, 0], [-1, -1, 0]], phase: 'stone removal' });
  const result = toGame(data);
  assert.ok(result.ok);
  assert.equal(result.game.phase, 'scoring');
  const dead = withRemoved(result.game, 'cc');
  assert.equal(dead.score?.groups.find(g => g.color === 'black')?.status, 'dead');
});

test('sizes Goban cannot show are refused with a reason', () => {
  const result = toGame(gamedata({ width: 7, height: 7 }));
  assert.equal(result.ok, false);
});

test('clocks: main time, then byo-yomi periods', () => {
  assert.equal(formatSeconds(3 * 86_400 + 4 * 3600), '3d 4h');
  assert.equal(formatSeconds(125), '2:05');
  const clock = {
    current_player: 10,
    black_player_id: 10,
    white_player_id: 20,
    last_move: 0,
    expiration: 0,
    black_time: { thinking_time: 10, periods: 3, period_time: 30 },
    white_time: { thinking_time: 60, periods: 3, period_time: 30 },
  };
  assert.equal(clockText(clock, 10, 5000), '0:05 + 3×0:30');
  assert.equal(clockText(clock, 10, 45_000), '2×0:25');
  assert.equal(clockText(clock, 20, 45_000), '1:00 + 3×0:30');
});
