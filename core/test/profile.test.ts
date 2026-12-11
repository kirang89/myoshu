import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameSummary } from '../src/game/game-record.ts';
import type { RatingHistory } from '../src/game/player-stats.ts';
import { endingFrom, ratingHistoryFrom } from '../src/ogs/wire-format.ts';
import { CHECK_MS, createProfiles, GAME_END_DELAY_MS, openProfileScreen, WARM_DELAY_MS } from '../src/screens/profile-screen.ts';
import type { ProfileState } from '../src/screens/profile-screen.ts';
import { flagOf, MAX_CHART_POINTS, MAX_DOTS, rankLabel, summarize } from '../src/screens/profile-summary.ts';
import type { ProfileView } from '../src/screens/views.ts';
import type { PlayerDetails } from '../src/game/player-stats.ts';
import { profileReads, profileUrls } from '../src/ogs/connection.ts';
import { captured, capturedAnswers, fakeServer, GAMAN, gamesPage, historyTsv, memoryPlatform, MY_RANK, recordOf, settle, THEM } from './support/fake-ogs.ts';
import type { HistoryRow } from './support/fake-ogs.ts';

const NOW = Date.UTC(2026, 11, 9, 12);
const DAY = 86_400_000;
const daysAgo = (days: number): number => Math.floor((NOW - days * DAY) / 1000);

/** Lets every pending request and callback run. */
async function settled(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await settle();
  }
}

/** Made-up player details, for the made-up histories below: 5k, 1612 ± 64, from India. */
function myDetails(overrides: Partial<PlayerDetails> = {}): PlayerDetails {
  return { id: GAMAN.id, name: GAMAN.name, country: 'in', avatar: null, ranking: MY_RANK, professional: false, rating: 1612, deviation: 64, ...overrides };
}

function history(rows: ReadonlyArray<HistoryRow>, complete = true): RatingHistory {
  return ratingHistoryFrom(historyTsv(rows, complete));
}

// ─── OGS's rating history ────────────────────────────────────────────────────────────────────────

test('the rating history is read from its TSV, newest first, without the starting rating or annulled games', () => {
  const parsed = history([
    { gameId: 10, ended: daysAgo(3), black: true, rating: 1620, outcome: 1, result: 'Resignation' },
    { gameId: 11, ended: daysAgo(2), rating: 1610, outcome: 0, result: '12.5 points' },
    { gameId: 12, ended: daysAgo(1), outcome: 0.5, result: '0 points' },
    { gameId: 13, ended: daysAgo(1), outcome: 1, annulled: true },
  ]);
  assert.deepEqual(
    parsed.games.map(g => [g.gameId, g.outcome, g.ending, g.playedBlack]),
    [
      [12, 'drawn', 'points', false],
      [11, 'lost', 'points', false],
      [10, 'won', 'resign', true],
    ],
  );
  assert.equal(parsed.games[2]?.ended, daysAgo(3) * 1000);
  assert.equal(parsed.games[2]?.rating, 1620);
  assert.equal(parsed.complete, true);
});

test('a history without the starting rating stopped short of the start', () => {
  assert.equal(history([{ gameId: 1, ended: daysAgo(1), outcome: 1 }], false).complete, false);
  assert.deepEqual(ratingHistoryFrom(''), { games: [], complete: false, start: null });
});

test('endings are read from OGS’s result text', () => {
  const cases: Array<[string, string]> = [
    ['Resignation', 'resign'],
    ['12.5 points', 'points'],
    ['1 point', 'points'],
    ['0 points', 'points'],
    ['Timeout', 'time'],
    ['Disqualification', 'other'],
    ['Disconnection', 'other'],
    ['Moderator Decision', 'other'],
    ['Ladder Withdrawn', 'other'],
    ['', 'other'],
  ];
  for (const [text, ending] of cases) {
    assert.equal(endingFrom(text), ending, text);
  }
});

// ─── The summary ─────────────────────────────────────────────────────────────────────────────────

test('a rank is provisional, marked ?, from a deviation of 160', () => {
  assert.equal(rankLabel({ ranking: 23.5, deviation: 159.9, professional: false }), '7k');
  assert.equal(rankLabel({ ranking: 23.5, deviation: 160, professional: false }), '7k?');
});

test('a country code becomes its flag; none, or OGS’s unknown, none', () => {
  assert.equal(flagOf('in'), '\u{1F1EE}\u{1F1F3}');
  assert.equal(flagOf(''), '');
  assert.equal(flagOf('un'), '');
});

/** Wins and losses on both colours and every ending, for the results card. */
const MIXED: ReadonlyArray<HistoryRow> = [
  { gameId: 1, ended: daysAgo(40), black: true, outcome: 1, result: 'Resignation', opponentRating: 1500 },
  { gameId: 2, ended: daysAgo(30), black: true, outcome: 1, result: '6.5 points', opponentRating: 1700 },
  { gameId: 3, ended: daysAgo(20), black: true, outcome: 0, result: 'Timeout', opponentRating: 1900 },
  { gameId: 4, ended: daysAgo(10), black: false, outcome: 0, result: 'Resignation', opponentRating: 1650 },
  { gameId: 5, ended: daysAgo(5), black: false, outcome: 1, result: 'Disqualification', opponentRating: 1400 },
];

test('results count rated games from the rating history, and the rest of the finished games as unrated', () => {
  // OGS's games list has 9 finished games; 5 moved the rating.
  const summary = summarize({ player: myDetails(), history: history(MIXED), tally: { count: 9, newestGameId: 5 } }, NOW);
  assert.equal(summary.results?.title, '9 games');
  assert.equal(summary.results?.detail, '5 rated · 4 unrated');
  const rated = summary.results?.rated;
  assert.ok(rated);
  assert.equal(rated.winRate, '60%');
  assert.equal(rated.winRateLabel, 'of rated games won');
  assert.equal(rated.won, '3 won');
  assert.equal(rated.lost, '2 lost');
  assert.deepEqual([rated.wonSquares, rated.lostSquares], [60, 40]);
  assert.equal(rated.coloursDetail, 'black 67% · white 50%');
  assert.deepEqual(
    rated.colours.map(c => [c.color, c.won, c.lost, c.wonLength, c.lostLength]),
    [
      ['black', '2', '1', 1, 0.5],
      ['white', '1', '1', 0.5, 0.5],
    ],
  );
  assert.deepEqual(
    rated.endings.map(e => [e.label, e.count, e.wonShare, e.lostShare]),
    [
      ['Resign', '2', 0.5, 0.5],
      ['Pass', '1', 1, 0],
      ['Time', '1', 0, 1],
    ],
  );
});

test('when the history stops short, the rated count is the games list’s and the win rate says it’s recent', () => {
  const summary = summarize({ player: myDetails(), history: history(MIXED, false), tally: { count: 7000, newestGameId: 5 }, rankedCount: 6000 }, NOW);
  assert.equal(summary.results?.detail, '6,000 rated · 1,000 unrated');
  assert.equal(summary.results?.rated?.winRateLabel, 'of the last 5 rated games won');
});

test('a player with no games has no results or opponents, and a flat chart', () => {
  const summary = summarize({ player: myDetails({ rating: 1500, deviation: 350 }), history: history([]), tally: { count: 0, newestGameId: null } }, NOW);
  assert.equal(summary.results, null);
  assert.equal(summary.opponents, null);
  assert.equal(summary.ratingTitle, '5k? · 1500 ± 350');
  assert.equal(summary.ranges.find(r => r.id === '3m')?.change, 'No rated games in 3 months');
  assert.equal(summary.calendar.detail, 'No rated games');
});

test('each range says how the rating changed over it and draws it from start to now', () => {
  const rows: Array<HistoryRow> = [
    { gameId: 1, ended: daysAgo(200), rating: 1500, outcome: 1 },
    { gameId: 2, ended: daysAgo(60), rating: 1550, outcome: 1 },
    { gameId: 3, ended: daysAgo(20), rating: 1590, outcome: 1 },
  ];
  const summary = summarize({ player: myDetails({ rating: 1580 }), history: history(rows), tally: { count: 3, newestGameId: 3 } }, NOW);
  const change = Object.fromEntries(summary.ranges.map(r => [r.id, [r.change, r.trend]]));
  assert.deepEqual(change['1m'], ['+30 in a month', 'up']);
  assert.deepEqual(change['3m'], ['+80 in 3 months', 'up']);
  assert.deepEqual(change['all'], [`+80 since ${new Date(daysAgo(200) * 1000).getFullYear()}`, 'up']);
  // Two games in the last 3 months: that range shows first.
  assert.equal(summary.defaultRange, '3m');
  for (const range of summary.ranges) {
    // The year's line starts at my first game, within it.
    assert.equal(range.points[0]?.x, range.id === '1y' ? 0.4521 : 0);
    assert.equal(range.points.at(-1)?.x, 1);
    for (const p of range.points) {
      assert.ok(p.low <= p.y && p.y <= p.high && p.low >= 0 && p.high <= 1, `${range.id}: ${JSON.stringify(p)}`);
    }
  }
  const down = summarize({ player: myDetails({ rating: 1540 }), history: history(rows), tally: { count: 3, newestGameId: 3 } }, NOW);
  assert.deepEqual(
    [down.ranges[0]?.change, down.ranges[0]?.trend],
    ['−10 in a month', 'down'],
  );
});

test('long histories are cut down to a few points per range, and a few hundred dots', () => {
  const rows: Array<HistoryRow> = Array.from({ length: 3000 }, (_, i) => ({
    gameId: i + 1,
    ended: daysAgo(3000 - i) + 60,
    rating: 1500 + Math.sin(i / 50) * 200,
    outcome: i % 3 === 0 ? 0 : 1,
    opponentRating: 1200 + (i % 700),
  }));
  const summary = summarize({ player: myDetails(), history: history(rows), tally: { count: 3000, newestGameId: 3000 } }, NOW);
  for (const range of summary.ranges) {
    assert.ok(range.points.length <= MAX_CHART_POINTS + 2, `${range.id}: ${range.points.length}`);
  }
  assert.ok((summary.opponents?.dots.length ?? 0) <= MAX_DOTS);
  assert.match(summary.opponents?.legendBars ?? '', /last 500/);
  assert.ok(JSON.stringify(summary).length < 40_000, `${JSON.stringify(summary).length} characters`);
});

test('opponents are bucketed by rank around mine, with every game a dot above (won) or below (lost)', () => {
  const summary = summarize({ player: myDetails(), history: history(MIXED), tally: { count: 5, newestGameId: 5 } }, NOW);
  const opponents = summary.opponents;
  assert.ok(opponents);
  assert.equal(opponents.buckets.length, 8);
  assert.equal(Math.max(...opponents.buckets.map(b => b.height)), 1);
  assert.equal(opponents.dots.length, 5);
  assert.equal(opponents.dots.filter(d => d.won).length, 3);
  assert.ok(opponents.dots.every(d => d.x >= 0 && d.x <= 1 && d.y >= 0 && d.y <= 1));
  assert.ok(opponents.you.x > 0 && opponents.you.x < 1);
  assert.equal(opponents.you.label, 'you · 5k');
  // A weaker opponent is further left than a stronger one.
  const [weak, strong] = [5, 3].map(id => opponents.dots[MIXED.length - id]);
  assert.ok((weak?.x ?? 1) < (strong?.x ?? 0));
});

test('the calendar has a square per day for a year, shaded by games, and names the busiest month', () => {
  const rows: Array<HistoryRow> = [
    { gameId: 1, ended: daysAgo(0), outcome: 1 },
    { gameId: 2, ended: daysAgo(0) - 60, outcome: 1 },
    { gameId: 3, ended: daysAgo(100), outcome: 0 },
    { gameId: 4, ended: daysAgo(400), outcome: 0 },
  ];
  const calendar = summarize({ player: myDetails(), history: history(rows), tally: { count: 4, newestGameId: 1 } }, NOW).calendar;
  assert.equal(calendar.days.length, 53 * 7);
  assert.equal(calendar.days.filter(d => d > 0).length, 2);
  assert.ok(calendar.days.includes(2));
  // Days after today, in this week's column, are still to come.
  const today = new Date(NOW).getDay();
  assert.equal(calendar.days.filter(d => d === -1).length, 6 - today);
  assert.equal(calendar.detail, '3 rated games · busiest in December');
  assert.equal(calendar.end, 'Dec 2026');
  assert.equal(calendar.start, 'Dec 2025');
});

// ─── Real players, as OGS answered (core/test/support/fixtures/) ──────────────────────────────────

/** A real player's profile, read from their captured answers the way the app reads OGS. */
async function realSummary(username: string): Promise<ReturnType<typeof summarize>> {
  const answers = capturedAnswers(username);
  const reads = profileReads(url => {
    const answer = answers.get(url);
    return Promise.resolve(answer ? new Response(answer.body, { status: answer.status, headers: { 'Content-Type': answer.contentType } }) : new Response('', { status: 404 }));
  });
  const id = (JSON.parse(captured(username, 'responses.json')) as { playerId: number }).playerId;
  const [player, ratingHistory, tally] = await Promise.all([reads.player(id), reads.ratingHistory(id), reads.finishedTally(id)]);
  return summarize({ player, history: ratingHistory, tally }, NOW);
}

test('gaman’s real profile: one rated game, won by resignation as black, and a provisional rank', async () => {
  // Checked by hand against fixtures/gaman: one history row (game 35889401, outcome 1, played
  // black, "Resignation", 4 Aug 2021) after the starting rating; one finished game, rated;
  // overall rating 1561.76 ± 292.04, ranking 25.24 (5k), country "in".
  const summary = await realSummary('gaman');
  assert.deepEqual(summary.header, { name: 'gaman', flag: '\u{1F1EE}\u{1F1F3}', avatar: 'https://secure.gravatar.com/avatar/0ed5342ed6782df072b044f58b417e27?s=128&d=retro' });
  assert.equal(summary.ratingTitle, '5k? · 1562 ± 292');
  assert.deepEqual(summary.tally, { count: 1, newestGameId: 35_889_401 });
  assert.equal(summary.results?.title, '1 game');
  assert.equal(summary.results?.detail, '1 rated · 0 unrated');
  const rated = summary.results?.rated;
  assert.deepEqual([rated?.winRate, rated?.won, rated?.lost, rated?.wonSquares, rated?.lostSquares], ['100%', '1 won', '0 lost', 100, 0]);
  assert.equal(rated?.coloursDetail, 'black 100% · white –');
  assert.deepEqual(
    rated?.endings.map(e => [e.label, e.count]),
    [
      ['Resign', '1'],
      ['Pass', '0'],
      ['Time', '0'],
    ],
  );
  assert.equal(summary.opponents?.dots.length, 1);
  assert.equal(summary.opponents?.you.label, 'you · 5k?');
  // Nothing rated in the last year; since the start, up from 1500.
  assert.equal(summary.defaultRange, 'all');
  assert.deepEqual(
    summary.ranges.map(r => r.change),
    ['No rated games in a month', 'No rated games in 3 months', 'No rated games in a year', '+62 since 2021'],
  );
  assert.equal(summary.calendar.detail, 'No rated games');
});

test('anoek’s real profile: rated games are those in the rating history, not every game OGS lists as ranked', async () => {
  // Checked by hand against fixtures/anoek: 232 history rows (85 won, 147 lost; 138 as black,
  // 36 won; 94 as white, 49 won; 123 resignations 41–82, 82 counted 29–53, 24 timeouts 14–10, 3
  // others), 401 finished games. OGS's games list calls 277 of them ranked: the other 45 are
  // games that timed out at the start, which OGS's rating left out.
  const summary = await realSummary('anoek');
  assert.equal(summary.results?.title, '401 games');
  assert.equal(summary.results?.detail, '232 rated · 169 unrated');
  const rated = summary.results?.rated;
  assert.deepEqual([rated?.winRate, rated?.won, rated?.lost, rated?.wonSquares, rated?.lostSquares], ['37%', '85 won', '147 lost', 37, 63]);
  assert.equal(rated?.coloursDetail, 'black 26% · white 52%');
  assert.deepEqual(
    rated?.colours.map(c => [c.color, c.won, c.lost]),
    [
      ['black', '36', '102'],
      ['white', '49', '45'],
    ],
  );
  assert.deepEqual(
    rated?.endings.map(e => [e.label, e.count, e.wonShare]),
    [
      ['Resign', '123', 0.3333],
      ['Pass', '82', 0.3537],
      ['Time', '24', 0.5833],
    ],
  );
  assert.equal(summary.ratingTitle, '12k · 1191 ± 63');
  assert.equal(summary.opponents?.dots.length, 232);
});

// ─── The store: cache, checks, invalidation ──────────────────────────────────────────────────────

/** A clock and timers the test moves by hand. */
interface FakeTime {
  now(): number;
  later(run: () => void, ms: number): () => void;
  advance(ms: number): void;
}

function fakeTime(): FakeTime {
  let time = NOW;
  let timers: Array<{ at: number; run: () => void }> = [];
  return {
    now: () => time,
    later(run, ms) {
      const timer = { at: time + ms, run };
      timers.push(timer);
      return () => {
        timers = timers.filter(t => t !== timer);
      };
    },
    advance(ms) {
      time += ms;
      const due = timers.filter(t => t.at <= time);
      timers = timers.filter(t => t.at > time);
      for (const t of due) {
        t.run();
      }
    },
  };
}

/** The fake OGS, serving gaman's real answers, with gaman signed in. */
function gamansServer(): ReturnType<typeof fakeServer> {
  return fakeServer(recordOf([]), { me: GAMAN });
}

const ID = GAMAN.id;
const FULL_FETCH = [`history ${ID}`, `player ${ID}`, `tally ${ID}`];

/** OGS after gaman finishes another rated game, a win as white. */
function anotherGame(server: ReturnType<typeof fakeServer>): void {
  const tsv = captured('gaman', 'rating-history.tsv');
  const [header = '', ...rows] = tsv.split('\n');
  const row = [daysAgo(0), 99_000_001, 0, 0, '1580.00', '250.00', '0.06', 2, '1500.00', '64.00', 1, 'null', 0, '6.5 points'].join('\t');
  server.serve(profileUrls().ratingHistory(ID), [header, row, ...rows].join('\n'));
  server.serve(profileUrls().finishedTally(ID), gamesPage(2, 99_000_001));
}

function finished(id: number): GameSummary {
  return {
    id,
    name: '',
    size: 19,
    players: { black: GAMAN, white: THEM },
    phase: 'finished',
    playerToMove: null,
    moveNumber: 100,
    clockExpiration: null,
    paused: false,
  };
}

test('the first open shows a placeholder with my name, then fetches the profile in parallel and saves it', async () => {
  const server = gamansServer();
  const platform = memoryPlatform();
  const profiles = createProfiles(server.account, platform, fakeTime());
  const views: Array<ProfileView> = [];
  const screen = openProfileScreen(server.account, profiles);
  screen.subscribe(view => views.push(view));
  await settled();
  // Before the profile came, my name, from signing in, over a placeholder.
  assert.ok(views.some(v => v.loading && v.header?.name === GAMAN.name && v.rating === null));
  assert.deepEqual(server.profileRequests.toSorted(), FULL_FETCH);
  const shown = views.at(-1);
  assert.equal(shown?.loading, false);
  assert.equal(shown?.rating?.title, '5k? · 1562 ± 292');
  assert.equal(shown?.rating?.change, '+62 since 2021');
  assert.equal(shown?.results?.detail, '1 rated · 0 unrated');
  assert.ok(platform.saved.has(`myoshu.profile.${ID}`));
  // What goes to the renderer stays small.
  assert.ok(JSON.stringify(shown).length < 10_000);
  screen.close();
  profiles.close();
});

test('choosing a range shows its chart', async () => {
  const server = gamansServer();
  const profiles = createProfiles(server.account, memoryPlatform(), fakeTime());
  let view: ProfileView | null = null;
  const screen = openProfileScreen(server.account, profiles);
  screen.subscribe(v => (view = v));
  await settled();
  screen.dispatch({ type: 'range', range: '3m' });
  const shown = view as ProfileView | null;
  assert.deepEqual(
    shown?.rating?.ranges.map(r => [r.label, r.on]),
    [
      ['1M', false],
      ['3M', true],
      ['1Y', false],
      ['All', false],
    ],
  );
  assert.equal(shown?.rating?.change, 'No rated games in 3 months');
  screen.close();
  profiles.close();
});

test('a reopen, even after a restart, shows the saved profile at once and checks it with one small request', async () => {
  const server = gamansServer();
  const platform = memoryPlatform();
  const time = fakeTime();
  const first = createProfiles(server.account, platform, time);
  first.follow(ID, () => {});
  await settled();
  first.close();

  // A new store over the same storage, as after a restart, a while later.
  time.advance(CHECK_MS + 1);
  server.profileRequests.length = 0;
  const states: Array<ProfileState> = [];
  const second = createProfiles(server.account, platform, time);
  second.follow(ID, state => states.push(state));
  assert.equal(states[0]?.summary?.ratingTitle, '5k? · 1562 ± 292');
  await settled();
  assert.deepEqual(server.profileRequests, [`tally ${ID}`]);

  // Within CHECK_MS of that check, a reopen asks nothing.
  server.profileRequests.length = 0;
  second.follow(ID, () => {});
  await settled();
  assert.deepEqual(server.profileRequests, []);
  second.close();
});

test('a check that finds a new game fetches the profile again', async () => {
  const server = gamansServer();
  const time = fakeTime();
  const profiles = createProfiles(server.account, memoryPlatform(), time);
  const states: Array<ProfileState> = [];
  profiles.follow(ID, state => states.push(state));
  await settled();
  anotherGame(server);
  time.advance(CHECK_MS + 1);
  server.profileRequests.length = 0;
  profiles.follow(ID, () => {});
  await settled();
  // The check's answer is used, not asked for again.
  assert.deepEqual(server.profileRequests.toSorted(), FULL_FETCH);
  assert.equal(states.at(-1)?.summary?.results?.detail, '2 rated · 0 unrated');
  profiles.close();
});

test('an old profile is only checked, not fetched again, while no game has finished', async () => {
  const server = gamansServer();
  const time = fakeTime();
  const profiles = createProfiles(server.account, memoryPlatform(), time);
  profiles.follow(ID, () => {});
  await settled();
  time.advance(30 * 24 * 3_600_000);
  server.profileRequests.length = 0;
  profiles.follow(ID, () => {});
  await settled();
  assert.deepEqual(server.profileRequests, [`tally ${ID}`]);
  profiles.close();
});

test('a game that ends without counting (cancelled) is only checked', async () => {
  const server = gamansServer();
  const time = fakeTime();
  const profiles = createProfiles(server.account, memoryPlatform(), time);
  profiles.follow(ID, () => {});
  await settled();
  server.profileRequests.length = 0;
  server.announceGame(finished(99_000_001));
  time.advance(GAME_END_DELAY_MS);
  await settled();
  assert.deepEqual(server.profileRequests, [`tally ${ID}`]);
  profiles.close();
});

test('pulling down checks at once, and fetches only if a game has finished', async () => {
  const server = gamansServer();
  const time = fakeTime();
  const profiles = createProfiles(server.account, memoryPlatform(), time);
  profiles.follow(ID, () => {});
  await settled();
  // Within CHECK_MS, nothing new: only the check.
  server.profileRequests.length = 0;
  profiles.refresh(ID);
  await settled();
  assert.deepEqual(server.profileRequests, [`tally ${ID}`]);
  // A game has finished: the check finds it, and the rest is fetched.
  anotherGame(server);
  server.profileRequests.length = 0;
  profiles.refresh(ID);
  await settled();
  assert.deepEqual(server.profileRequests.toSorted(), FULL_FETCH);
  profiles.close();
});

test('a failed check keeps the profile shown, and says nothing', async () => {
  const server = gamansServer();
  const profiles = createProfiles(server.account, memoryPlatform(), fakeTime());
  const states: Array<ProfileState> = [];
  profiles.follow(ID, state => states.push(state));
  await settled();
  server.ogs.down = true;
  profiles.refresh(ID);
  await settled();
  const last = states.at(-1);
  assert.equal(last?.loading, false);
  assert.equal(last?.problem, '');
  assert.equal(last?.summary?.results?.title, '1 game');
  profiles.close();
});

test('a failed first load says why, and refresh tries again', async () => {
  const server = gamansServer();
  server.ogs.down = true;
  const profiles = createProfiles(server.account, memoryPlatform(), fakeTime());
  let view: ProfileView | null = null;
  const screen = openProfileScreen(server.account, profiles);
  screen.subscribe(v => (view = v));
  await settled();
  assert.match((view as ProfileView | null)?.message ?? '', /OGS answered 502/);
  server.ogs.down = false;
  screen.dispatch({ type: 'refresh' });
  await settled();
  assert.equal((view as ProfileView | null)?.message, '');
  assert.equal((view as ProfileView | null)?.results?.title, '1 game');
  screen.close();
  profiles.close();
});

test('when one of my games ends, my profile is marked stale, checked shortly, and fetched if it counted', async () => {
  const server = gamansServer();
  const platform = memoryPlatform();
  const time = fakeTime();
  const profiles = createProfiles(server.account, platform, time);
  const states: Array<ProfileState> = [];
  profiles.follow(ID, state => states.push(state));
  await settled();
  server.profileRequests.length = 0;

  anotherGame(server);
  server.announceGame(finished(99_000_001));
  const saved = (): { stale?: boolean } => JSON.parse(platform.saved.get(`myoshu.profile.${ID}`) ?? '{}') as { stale?: boolean };
  // Saved as stale, so a restart before the fetch still fetches.
  assert.equal(saved().stale, true);
  // A game still being played changes nothing.
  server.announceGame({ ...finished(7), phase: 'playing' });
  time.advance(GAME_END_DELAY_MS - 1);
  await settled();
  assert.deepEqual(server.profileRequests, []);
  time.advance(1);
  await settled();
  assert.deepEqual(server.profileRequests.toSorted(), FULL_FETCH);
  assert.equal(states.at(-1)?.summary?.results?.detail, '2 rated · 0 unrated');
  assert.equal(saved().stale, false);
  profiles.close();
});

test('a game that ends during a fetch leaves the profile stale, to be checked again', async () => {
  const server = gamansServer();
  const time = fakeTime();
  const profiles = createProfiles(server.account, memoryPlatform(), time);
  const release = server.holdProfile();
  profiles.follow(ID, () => {});
  // The fetch has started; a game ends before it's back.
  await settled();
  assert.equal(server.profileRequests.length, 3);
  server.announceGame(finished(99_000_001));
  release();
  await settled();
  server.profileRequests.length = 0;
  time.advance(GAME_END_DELAY_MS);
  await settled();
  // Still stale, so it's checked again; nothing new has finished, so that's all.
  assert.deepEqual(server.profileRequests, [`tally ${ID}`]);
  profiles.close();
});

test('warming fetches my profile in the background, after the games list has had its turn', async () => {
  const server = gamansServer();
  const platform = memoryPlatform();
  const time = fakeTime();
  const profiles = createProfiles(server.account, platform, time);
  profiles.warm();
  profiles.warm();
  await settled();
  assert.deepEqual(server.profileRequests, []);
  time.advance(WARM_DELAY_MS);
  await settled();
  assert.deepEqual(server.profileRequests.toSorted(), FULL_FETCH);
  assert.ok(platform.saved.has(`myoshu.profile.${ID}`));
  profiles.close();
});

test('a history that stops short asks OGS how many rated games there are', async () => {
  const server = gamansServer();
  server.serve(profileUrls().ratingHistory(ID), historyTsv(MIXED, false));
  server.serve(profileUrls().finishedTally(ID), gamesPage(9, 5));
  server.serve(profileUrls().finishedTally(ID, true), gamesPage(8, 5));
  const profiles = createProfiles(server.account, memoryPlatform(), fakeTime());
  const states: Array<ProfileState> = [];
  profiles.follow(ID, state => states.push(state));
  await settled();
  assert.ok(server.profileRequests.includes(`tally ${ID} ranked`));
  assert.equal(states.at(-1)?.summary?.results?.detail, '8 rated · 1 unrated');
  profiles.close();
});

test('a saved profile from an older version, or that isn\'t JSON, is ignored', () => {
  const server = gamansServer();
  const platform = memoryPlatform();
  platform.saveStored(`myoshu.profile.${ID}`, JSON.stringify({ version: 0, summary: { nonsense: true } }));
  platform.saveStored('myoshu.profile.2', 'not json');
  const profiles = createProfiles(server.account, platform, fakeTime());
  const states: Array<ProfileState> = [];
  profiles.follow(ID, state => states.push(state));
  profiles.follow(2, state => states.push(state));
  assert.ok(states.length > 0 && states.every(s => s.summary === null));
  profiles.close();
});
