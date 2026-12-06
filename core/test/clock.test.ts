import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockText, durationText, timeLeft } from '../src/game/clock.ts';
import type { GameClock } from '../src/game/clock.ts';

test('durations read as minutes, hours or days', () => {
  assert.equal(durationText(125), '2:05');
  assert.equal(durationText(2 * 3600 + 5 * 60), '2h 05m');
  assert.equal(durationText(3 * 86_400 + 4 * 3600), '3d 4h');
});

test('byo-yomi: main time first, then whole periods are used up', () => {
  const time = { system: 'byo-yomi', seconds: 10, periods: 3, periodSeconds: 30 } as const;
  assert.deepEqual(timeLeft(time, 5), { ...time, seconds: 5 });
  assert.deepEqual(timeLeft(time, 45), { ...time, seconds: 0, periods: 2, periodSeconds: 25 });
  assert.deepEqual(timeLeft(time, 1000), { ...time, seconds: 0, periods: 0, periodSeconds: 0 });
});

test('only the running clock counts down', () => {
  const clock: GameClock = {
    running: 'black',
    startedAt: 0,
    times: { black: { system: 'main', seconds: 60 }, white: { system: 'main', seconds: 60 } },
  };
  assert.equal(clockText(clock, 'black', 15_000), '0:45');
  assert.equal(clockText(clock, 'white', 15_000), '1:00');
});
