import assert from 'node:assert/strict';
import { test } from 'node:test';
import { durationWords, rankRangeText, rankText, timeDescription, timeSummary } from '../src/game/challenge.ts';
import { refusalText } from '../src/ogs/connection.ts';
import { challengeBody, seekEntryChange } from '../src/ogs/wire-format.ts';
import type { WireSeekChallenge } from '../src/ogs/wire-format.ts';
import { canAccept, openChallengeEntry } from '../src/screens/challenge-entries.ts';
import { ME, MY_RANK, openChallenge } from './support/fake-ogs.ts';

const DAY = 86_400;

function seekChallenge(overrides: Partial<WireSeekChallenge> = {}): WireSeekChallenge {
  return {
    challenge_id: 7,
    game_id: 70,
    user_id: 2,
    username: 'sabaki_san',
    rank: 26.4,
    pro: 0,
    min_rank: 10,
    max_rank: 30,
    name: 'Friendly Match',
    ranked: true,
    handicap: 0,
    komi: null,
    rules: 'japanese',
    width: 19,
    height: 19,
    challenger_color: 'white',
    time_control: 'fischer',
    time_control_parameters: { initial_time: 3 * DAY, time_increment: DAY, max_time: 7 * DAY },
    time_per_move: 89_280,
    ...overrides,
  };
}

test('ranks read as OGS writes them', () => {
  assert.equal(rankText(29), '1k');
  assert.equal(rankText(25.4), '5k');
  assert.equal(rankText(30), '1d');
  assert.equal(rankText(31.7), '2d');
  assert.equal(rankText(38, true), '2p');
  assert.equal(rankRangeText(-1000, 1000), 'Any rank');
  assert.equal(rankRangeText(22, 28), '8k–2k');
});

test('times read in days and hours', () => {
  assert.equal(durationWords(DAY), '1 day');
  assert.equal(durationWords(1.5 * DAY), '1½ days');
  assert.equal(durationWords(12 * 3600), '12 hours');
  assert.equal(durationWords(6 * DAY), '6 days');
  assert.equal(durationWords(7 * DAY), '1 week', 'a week and over reads in weeks, as OGS writes it');
  assert.equal(durationWords(8 * DAY), '1 week 1 day');
  assert.equal(durationWords(28 * DAY), '4 weeks');
  assert.equal(durationWords(10.5 * DAY), '10½ days', 'half days stay in days');
  assert.equal(timeSummary({ system: 'byo-yomi', mainTime: 28 * DAY, periodTime: 8 * DAY, periods: 5 }), '4 weeks + 5×1 week 1 day');
  assert.equal(timeSummary({ system: 'fischer', initialTime: 3 * DAY, increment: DAY, maxTime: 7 * DAY }), '3 days + 1 day');
  assert.equal(timeSummary({ system: 'per-move', perMove: DAY }), '1 day per move');
  assert.equal(timeDescription({ system: 'fischer', initialTime: 3 * DAY, increment: DAY, maxTime: 7 * DAY }), '3 days, plus 1 day per move, up to 1 week');
  assert.equal(timeDescription({ system: 'byo-yomi', mainTime: 7 * DAY, periodTime: DAY, periods: 5 }), '1 week, then 5 periods of 1 day');
});

test('a seek graph entry becomes an open challenge; deleted and started ones come off the list', () => {
  const change = seekEntryChange(seekChallenge());
  assert.ok('add' in change);
  assert.deepEqual(change.add.time, { system: 'fischer', initialTime: 3 * DAY, increment: DAY, maxTime: 7 * DAY });
  assert.equal(change.add.creatorColor, 'white');
  assert.equal(change.add.correspondence, true);
  assert.equal(change.add.creator.name, 'sabaki_san');
  assert.equal(change.add.creatorRank, 26.4, 'as OGS sends it: rank, not ranking');
  assert.equal(change.add.creatorPro, false);
  assert.deepEqual(seekEntryChange({ challenge_id: 7, delete: true }), { remove: 7 });
  assert.deepEqual(seekEntryChange({ challenge_id: 7, game_started: true }), { remove: 7 });
});

test('time parameters sent as JSON text are read too, and a live game is not correspondence', () => {
  const change = seekEntryChange(seekChallenge({ time_control: 'simple', time_control_parameters: '{"per_move": 30}', time_per_move: 30 }));
  assert.ok('add' in change);
  assert.deepEqual(change.add.time, { system: 'per-move', perMove: 30 });
  assert.equal(change.add.correspondence, false);
});

test('the challenge body is what OGS\'s own form posts', () => {
  const body = challengeBody({
    name: '',
    size: 13,
    rules: 'chinese',
    ranked: false,
    handicap: 2,
    komi: 0.5,
    creatorColor: 'black',
    minRank: 22,
    maxRank: 28,
    time: { system: 'byo-yomi', mainTime: 7 * DAY, periodTime: DAY, periods: 5 },
    pauseOnWeekends: true,
  });
  assert.equal(body.challenger_color, 'black');
  assert.equal(body.min_ranking, 22);
  const { game } = body;
  assert.equal(game.name, 'Friendly Match');
  assert.equal(game.width, 13);
  assert.equal(game.komi_auto, 'custom');
  assert.equal(game.komi, 0.5);
  assert.equal(game.time_control, 'byoyomi');
  assert.deepEqual(game.time_control_parameters, {
    system: 'byoyomi',
    time_control: 'byoyomi',
    speed: 'correspondence',
    pause_on_weekends: true,
    main_time: 7 * DAY,
    period_time: DAY,
    periods: 5,
  });
});

test('automatic komi is posted without a komi', () => {
  const body = challengeBody({
    name: 'Mine',
    size: 19,
    rules: 'japanese',
    ranked: true,
    handicap: -1,
    komi: null,
    creatorColor: 'automatic',
    minRank: 16,
    maxRank: 34,
    time: { system: 'per-move', perMove: DAY },
    pauseOnWeekends: false,
  });
  const { game } = body;
  assert.equal(game.komi_auto, 'automatic');
  assert.equal('komi' in game, false);
  assert.equal(game.name, 'Mine');
});

test("OGS's refusals read as its own words", () => {
  assert.equal(refusalText('{"error": "Challenge already accepted"}'), 'Challenge already accepted');
  assert.equal(refusalText('{"detail": "Not found."}'), 'Not found.');
  assert.equal(refusalText('{"min_ranking": ["Out of range"]}'), 'Out of range');
  assert.equal(refusalText('<html>'), '');
});

function ok(overrides: Parameters<typeof openChallenge>[1]): boolean {
  return canAccept(openChallenge(1, overrides), ME, MY_RANK);
}

test('I can accept only correspondence challenges by others, open to my rank, on boards this app plays', () => {
  assert.equal(ok({}), true);
  assert.equal(ok({ creator: ME }), false, 'my own');
  assert.equal(ok({ correspondence: false }), false, 'live');
  assert.equal(ok({ width: 19, height: 13 }), false, 'not square');
  assert.equal(ok({ width: 7, height: 7 }), false, 'a size Goban does not draw');
  assert.equal(ok({ minRank: MY_RANK + 1 }), false, 'above my rank');
  assert.equal(ok({ maxRank: MY_RANK - 1 }), false, 'below my rank');
  assert.equal(ok({ teams: true }), false, 'rengo');
  assert.equal(ok({ inviteOnly: true }), false, 'invite only');
});

test('an entry says which colour I would play and the full terms', () => {
  const entry = openChallengeEntry(openChallenge(1, { creatorColor: 'white', handicap: 2, rules: 'chinese', ranked: false }));
  assert.equal(entry.myColor, 'black');
  assert.equal(entry.rank, '4k');
  assert.equal(entry.details, '19×19 · Unranked · Handicap 2 · Chinese · 3 days + 1 day');
  assert.equal(entry.confirm.title, 'Play them?');
  assert.equal(
    entry.confirm.text,
    '19×19, Chinese rules\nYou play black, 2 handicap stones, automatic komi\nUnranked\nTime: 3 days, plus 1 day per move, up to 1 week',
  );
  assert.equal(openChallengeEntry(openChallenge(2)).myColor, null, 'automatic colour is decided at the start');
});
