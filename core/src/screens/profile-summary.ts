// A player's profile summed up, ready to draw: the rating over each range, results, opponents and
// a year of games, worked out once from what OGS sent. This summary is what the profile keeps
// between runs, so it's small: the rating history's rows are never kept, only the charts made
// from them, each series cut down to a few points.
import { rankText } from '../game/challenge.ts';
import type { FinishedTally, PlayerDetails, RatedGame, RatingHistory } from '../game/player-stats.ts';
import { PROVISIONAL_DEVIATION, rankOfRating } from '../game/player-stats.ts';
import { monthText } from './results.ts';
import type {
  CalendarCard,
  ChartPoint,
  ColourResults,
  EndingResults,
  GameDot,
  OpponentsCard,
  ProfileHeader,
  RatedResults,
  ResultsCard,
} from './views.ts';

/** Everything the profile shows, for every range, as fetched at one moment. */
export interface ProfileSummary {
  readonly header: ProfileHeader;
  /** "7k · 1612 ± 64" */
  readonly ratingTitle: string;
  readonly ranges: ReadonlyArray<RatingRange>;
  /** The range to show first: the shortest that has a few games in it. */
  readonly defaultRange: string;
  readonly results: ResultsCard | null;
  readonly opponents: OpponentsCard | null;
  readonly calendar: CalendarCard;
  /** The player's finished games when this was made, to tell whether anything has changed since. */
  readonly tally: FinishedTally;
}

/** The rating chart over one range. */
export interface RatingRange {
  readonly id: string;
  readonly label: string;
  readonly change: string;
  readonly trend: 'up' | 'down' | 'flat';
  readonly points: ReadonlyArray<ChartPoint>;
}

/** What the summary is made from. */
export interface ProfileData {
  readonly player: PlayerDetails;
  readonly history: RatingHistory;
  /** Every finished game, rated or not. */
  readonly tally: FinishedTally;
  /** How many rated games OGS lists, asked for only when the history stops short of the start. */
  readonly rankedCount?: number | undefined;
}

const DAY = 86_400_000;

const RANGES = [
  { id: '1m', label: '1M', days: 30, words: 'in a month' },
  { id: '3m', label: '3M', days: 91, words: 'in 3 months' },
  { id: '1y', label: '1Y', days: 365, words: 'in a year' },
  { id: 'all', label: 'All', days: null, words: '' },
] as const;

/** Most points drawn for one range: plenty for a phone-wide chart, and the summary stays small. */
export const MAX_CHART_POINTS = 120;
/** Most games drawn as dots on the opponents chart: the newest. */
export const MAX_DOTS = 500;
const BUCKETS = 8;
/** The minus sign, not a hyphen, for a fall in rating. */
const MINUS = '−';

export function summarize(data: ProfileData, now: number): ProfileSummary {
  const { player, history, tally } = data;
  const oldestFirst = history.games.toReversed();
  const ranges = RANGES.map(range => ratingRange(range, oldestFirst, history.start, player, now));
  const defaultRange =
    (['3m', '1y'] as const).find(id => {
      const days = RANGES.find(r => r.id === id)?.days ?? 0;
      return history.games.filter(g => g.ended >= now - days * DAY).length >= 2;
    }) ?? 'all';
  return {
    header: { name: player.name, flag: flagOf(player.country), avatar: player.avatar },
    ratingTitle: `${rankLabel(player)} · ${Math.round(player.rating)} ± ${Math.round(player.deviation)}`,
    ranges,
    defaultRange,
    results: resultsCard(history, tally, data.rankedCount),
    opponents: opponentsCard(history.games, player),
    calendar: calendarCard(history.games, now),
    tally,
  };
}

/** "7k", or "7k?" while OGS counts the rating as provisional. */
export function rankLabel(player: Pick<PlayerDetails, 'ranking' | 'deviation' | 'professional'>): string {
  const rank = rankText(player.ranking, player.professional);
  return !player.professional && player.deviation >= PROVISIONAL_DEVIATION ? `${rank}?` : rank;
}

/** A two-letter country code as its flag's emoji (a pair of regional indicator letters); '' for none. */
export function flagOf(country: string): string {
  if (!/^[a-z]{2}$/i.test(country) || country.toLowerCase() === 'un') {
    return '';
  }
  return String.fromCodePoint(...[...country.toUpperCase()].map(c => REGIONAL_A + c.charCodeAt(0) - 65));
}

/** 🇦, the regional indicator letter A; the others follow it. */
const REGIONAL_A = 127_462;

/** Thousands separated: 5,000. */
function count(n: number): string {
  return n.toLocaleString('en-US');
}

function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${count(n)} ${n === 1 ? one : many}`;
}

function round(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function clamp(n: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, n));
}

// ─── Rating ──────────────────────────────────────────────────────────────────────────────────────

interface RawPoint {
  readonly time: number;
  readonly rating: number;
  readonly deviation: number;
}

function ratingRange(
  range: (typeof RANGES)[number],
  oldestFirst: ReadonlyArray<RatedGame>,
  initial: RatingHistory['start'],
  player: PlayerDetails,
  now: number,
): RatingRange {
  const first = oldestFirst[0];
  // All of it starts where the rating did, before the first game, if the history goes back that far.
  const start = range.days === null ? (initial?.time ?? first?.ended ?? now) : now - range.days * DAY;
  const inside = oldestFirst.filter(g => g.ended >= start && g.ended <= now);
  const before = oldestFirst.findLast(g => g.ended < start) ?? (initial && initial.time <= start ? { ended: initial.time, ...initial } : undefined);
  const current = { time: now, rating: player.rating, deviation: player.deviation };
  const raw: Array<RawPoint> = [
    ...(before ? [{ time: start, rating: before.rating, deviation: before.deviation }] : []),
    ...downsample(inside.map(g => ({ time: g.ended, rating: g.rating, deviation: g.deviation }))),
    current,
  ];
  if (inside.length === 0) {
    const flat = [{ ...current, time: start }, current];
    const words = range.days === null ? 'No rated games yet' : `No rated games ${range.words}`;
    return { id: range.id, label: range.label, change: words, trend: 'flat', points: chartPoints(flat, start, now) };
  }
  const from = before?.rating ?? inside[0]?.rating ?? player.rating;
  const change = Math.round(player.rating - from);
  const words = range.days === null ? `since ${new Date(start).getFullYear()}` : range.words;
  const text = change === 0 ? `No change ${words}` : `${change > 0 ? '+' : MINUS}${Math.abs(change)} ${words}`;
  return { id: range.id, label: range.label, change: text, trend: change > 0 ? 'up' : change < 0 ? 'down' : 'flat', points: chartPoints(raw, start, now) };
}

/** At most MAX_CHART_POINTS points: runs of games averaged together, the first and last kept as they are. */
export function downsample(points: ReadonlyArray<RawPoint>): Array<RawPoint> {
  if (points.length <= MAX_CHART_POINTS) {
    return [...points];
  }
  const out: Array<RawPoint> = [];
  const inner = MAX_CHART_POINTS - 2;
  const middle = points.slice(1, -1);
  for (let i = 0; i < inner; i++) {
    const run = middle.slice(Math.floor((i * middle.length) / inner), Math.floor(((i + 1) * middle.length) / inner));
    if (run.length > 0) {
      const mean = (pick: (p: RawPoint) => number): number => run.reduce((sum, p) => sum + pick(p), 0) / run.length;
      out.push({ time: mean(p => p.time), rating: mean(p => p.rating), deviation: mean(p => p.deviation) });
    }
  }
  const head = points[0];
  const tail = points.at(-1);
  return [...(head ? [head] : []), ...out, ...(tail ? [tail] : [])];
}

/** Points scaled to the chart: the line fills most of its height; the deviation band is cut at its edges. */
function chartPoints(raw: ReadonlyArray<RawPoint>, start: number, now: number): Array<ChartPoint> {
  const ratings = raw.map(p => p.rating);
  const lowest = Math.min(...ratings);
  const highest = Math.max(...ratings);
  // Room above and below the line for its deviation band, as wide as is usual over the range, so
  // a provisional rating's wide band doesn't fill the chart; a band wider than that is cut.
  const deviations = raw.map(p => p.deviation).toSorted((a, b) => a - b);
  const usual = deviations[Math.floor(deviations.length / 2)] ?? 0;
  const pad = Math.max(40, (highest - lowest) * 0.12, usual * 1.1);
  const bottom = lowest - pad;
  const span = highest + pad - bottom;
  const across = Math.max(1, now - start);
  const y = (rating: number): number => round(clamp((rating - bottom) / span, 0, 1));
  return raw.map(p => ({
    x: round(clamp((p.time - start) / across, 0, 1)),
    y: y(p.rating),
    low: y(p.rating - p.deviation),
    high: y(p.rating + p.deviation),
  }));
}

// ─── Results ─────────────────────────────────────────────────────────────────────────────────────

interface WinLoss {
  won: number;
  lost: number;
  games: number;
}

function recordOf(games: ReadonlyArray<RatedGame>): WinLoss {
  return {
    won: games.filter(g => g.outcome === 'won').length,
    lost: games.filter(g => g.outcome === 'lost').length,
    games: games.length,
  };
}

/**
 * Finished games, and how the rated ones went. Rated games are those in the rating history: the
 * games that moved the rating, which is what the chart and the win rate are about. OGS's games
 * list calls more games ranked than that (games that timed out before they really started, which
 * the rating leaves out), so those count as unrated here. When the history stops short (OGS sends
 * 5,000 games at most), the rated count is the games list's, and the win rate the recent games'.
 */
function resultsCard(history: RatingHistory, tally: FinishedTally, rankedCount: number | undefined): ResultsCard | null {
  const games = history.games;
  const rated = history.complete || rankedCount === undefined ? games.length : Math.max(rankedCount, games.length);
  const total = Math.max(tally.count, rated);
  if (total === 0) {
    return null;
  }
  return {
    title: plural(total, 'game'),
    detail: `${count(rated)} rated · ${count(total - rated)} unrated`,
    rated: games.length === 0 ? null : ratedResults(games, history.complete),
  };
}

/** Games won, as a whole percentage. */
function percent(r: WinLoss): number {
  return Math.round((100 * r.won) / Math.max(1, r.games));
}

function ratedResults(games: ReadonlyArray<RatedGame>, complete: boolean): RatedResults {
  const all = recordOf(games);
  const wonSquares = Math.round((100 * all.won) / all.games);
  const drawn = all.games - all.won - all.lost;
  const lostSquares = drawn === 0 ? 100 - wonSquares : Math.min(100 - wonSquares, Math.round((100 * all.lost) / all.games));
  const black = recordOf(games.filter(g => g.playedBlack));
  const white = recordOf(games.filter(g => !g.playedBlack));
  const longest = Math.max(1, black.won, black.lost, white.won, white.lost);
  const colour = (color: 'black' | 'white', r: WinLoss): ColourResults => ({
    color,
    won: count(r.won),
    lost: count(r.lost),
    wonLength: round(r.won / longest),
    lostLength: round(r.lost / longest),
  });
  const share = (r: WinLoss, color: 'black' | 'white'): string => (r.games === 0 ? `${color} –` : `${color} ${percent(r)}%`);
  const ending = (label: string, kind: RatedGame['ending']): EndingResults => {
    const r = recordOf(games.filter(g => g.ending === kind));
    return {
      label,
      count: count(r.games),
      wonShare: r.games === 0 ? 0 : round(r.won / r.games),
      lostShare: r.games === 0 ? 0 : round(r.lost / r.games),
    };
  };
  return {
    winRate: `${percent(all)}%`,
    winRateLabel: complete ? 'of rated games won' : `of the last ${count(games.length)} rated games won`,
    won: `${count(all.won)} won`,
    lost: `${count(all.lost)} lost`,
    wonSquares,
    lostSquares,
    coloursTitle: 'With each colour',
    coloursDetail: `${share(black, 'black')} · ${share(white, 'white')}`,
    colours: [colour('black', black), colour('white', white)],
    endingsTitle: 'How games end',
    endings: [ending('Resign', 'resign'), ending('Pass', 'points'), ending('Time', 'time')],
  };
}

// ─── Opponents ───────────────────────────────────────────────────────────────────────────────────

/**
 * Opponents by rank, in BUCKETS equal steps of whole ranks wide enough for nearly all of them
 * (the weakest and strongest 5% go in the end buckets) and the player's own rank.
 */
function opponentsCard(games: ReadonlyArray<RatedGame>, player: PlayerDetails): OpponentsCard | null {
  if (games.length === 0) {
    return null;
  }
  const ranks = games.map(g => rankOfRating(g.opponentRating));
  const sorted = ranks.toSorted((a, b) => a - b);
  const percentile = (p: number): number => sorted[Math.floor(p * (sorted.length - 1))] ?? player.ranking;
  let low = Math.floor(Math.min(percentile(0.05), player.ranking));
  let high = Math.ceil(Math.max(percentile(0.95), player.ranking));
  if (high - low < BUCKETS) {
    const more = BUCKETS - (high - low);
    low -= Math.floor(more / 2);
    high += Math.ceil(more / 2);
  }
  const step = Math.ceil((high - low) / BUCKETS);
  const width = step * BUCKETS;
  const bucketOf = (rank: number): number => clamp(Math.floor((rank - low) / step), 0, BUCKETS - 1);
  const counts = Array.from({ length: BUCKETS }, () => 0);
  for (const rank of ranks) {
    counts[bucketOf(rank)] = (counts[bucketOf(rank)] ?? 0) + 1;
  }
  const tallest = Math.max(1, ...counts);
  const dots: Array<GameDot> = [];
  for (const [i, game] of games.slice(0, MAX_DOTS).entries()) {
    if (game.outcome === 'drawn') {
      continue;
    }
    // Spread within the bucket and away from the line, the same way every time for a game.
    const bucket = bucketOf(ranks[i] ?? low);
    dots.push({
      x: round((bucket + 0.1 + 0.8 * jitter(game.gameId, 1)) / BUCKETS),
      y: round(0.08 + 0.84 * jitter(game.gameId, 2)),
      won: game.outcome === 'won',
    });
  }
  return {
    title: 'Opponents',
    detail: 'by rank',
    buckets: counts.map((n, i) => ({ label: rankText(low + i * step), height: round(n / tallest) })),
    you: { x: round(clamp((player.ranking - low) / width, 0, 1)), label: `you · ${rankLabel(player)}` },
    dots,
    weaker: 'weaker',
    stronger: 'stronger',
    legendWon: 'won above the line',
    legendLost: 'lost below',
    legendBars: games.length > MAX_DOTS ? `bars: games at each rank · dots: last ${count(MAX_DOTS)}` : 'bars: games at each rank',
  };
}

/** A number from 0 to 1 that looks random but is always the same for a game and salt. */
function jitter(gameId: number, salt: number): number {
  let x = (gameId * 31 + salt * 0x9e_37_79_b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x4_5d_9f_3b);
  x = Math.imul(x ^ (x >>> 16), 0x4_5d_9f_3b);
  x ^= x >>> 16;
  return (x >>> 0) / 4_294_967_296;
}

// ─── The year ────────────────────────────────────────────────────────────────────────────────────

const WEEKS = 53;
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** "Dec 2025" */
function label(d: Date): string {
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** A year of rated games, day by day, in the device's time zone. The last column is this week. */
function calendarCard(games: ReadonlyArray<RatedGame>, now: number): CalendarCard {
  const today = new Date(now);
  // The Sunday WEEKS - 1 weeks before this week's.
  const first = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - (WEEKS - 1) * 7);
  const perDay = new Map<string, number>();
  const perMonth = new Map<string, { count: number; when: number }>();
  let total = 0;
  for (const game of games) {
    if (game.ended < first.getTime() || game.ended > now) {
      continue;
    }
    const ended = new Date(game.ended);
    perDay.set(dayKey(ended), (perDay.get(dayKey(ended)) ?? 0) + 1);
    const month = `${ended.getFullYear()}-${ended.getMonth()}`;
    perMonth.set(month, { count: (perMonth.get(month)?.count ?? 0) + 1, when: game.ended });
    total++;
  }
  const days: Array<number> = [];
  for (let i = 0; i < WEEKS * 7; i++) {
    const day = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
    days.push(day.getTime() > now ? -1 : Math.min(3, perDay.get(dayKey(day)) ?? 0));
  }
  // The busiest month, the later of any tie.
  const busiest = [...perMonth.values()].reduce<{ count: number; when: number } | null>(
    (best, m) => (!best || m.count > best.count || (m.count === best.count && m.when > best.when) ? m : best),
    null,
  );
  return {
    title: 'This year',
    detail: total === 0 ? 'No rated games' : `${plural(total, 'rated game')}${busiest && total > 1 ? ` · busiest in ${monthText(busiest.when, now)}` : ''}`,
    days,
    start: label(first),
    end: label(today),
  };
}
