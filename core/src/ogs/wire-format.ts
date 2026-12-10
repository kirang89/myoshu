// OGS's message formats, and their translation to and from the app's own types. This is the only
// file that knows how OGS encodes points ("pd"), passes (".."), handicaps, clocks and challenges; nothing
// outside src/ogs/ sees these shapes.
import { opponentOf } from '../game/game-record.ts';
import type { Color, FinishedGame, FinishedGamesPage, GameRecord, GameResult, GameSummary, Move, Phase, Point, ScoringMethod } from '../game/game-record.ts';
import type { ChatMessage } from '../game/chat.ts';
import type { GameClock, PlayerTime } from '../game/clock.ts';
import { AUTOMATIC_HANDICAP } from '../game/challenge.ts';
import type { CreatedChallenge, NewChallenge, OpenChallenge, TimeControl } from '../game/challenge.ts';
import type { Ending, FinishedTally, PlayerDetails, RatedGame, RatingHistory } from '../game/player-stats.ts';

// ─── Points ──────────────────────────────────────────────────────────────────────────────────────

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
export const PASS_MOVE = '..';

export function encodePoint(point: Point): string {
  return `${LETTERS[point.x]}${LETTERS[point.y]}`;
}

export function encodePoints(points: ReadonlyArray<Point>): string {
  return points.map(encodePoint).join('');
}

/** Letter pairs to points. Passes ('..') and anything else that isn't a point are skipped. */
export function decodePoints(text: string): Array<Point> {
  const points: Array<Point> = [];
  for (let i = 0; i + 1 < text.length; i += 2) {
    const x = LETTERS.indexOf(text.charAt(i));
    const y = LETTERS.indexOf(text.charAt(i + 1));
    if (x >= 0 && y >= 0) {
      points.push({ x, y });
    }
  }
  return points;
}

// ─── Games ───────────────────────────────────────────────────────────────────────────────────────

/** A move as OGS packs it: [x, y, milliseconds taken, ...]. A pass is [-1, -1]. */
export type WireMove = [number, number, ...Array<unknown>];

export type WirePhase = 'play' | 'stone removal' | 'finished';

/** The parts of game/:id/gamedata this app reads. */
export interface WireGameData {
  game_id: number;
  game_name?: string;
  width: number;
  height: number;
  rules: string;
  komi: number;
  handicap?: number;
  free_handicap_placement?: boolean;
  initial_player?: Color;
  initial_state?: { black?: string; white?: string };
  moves: Array<WireMove>;
  phase: WirePhase;
  black_player_id: number;
  white_player_id: number;
  players: { black: { id: number; username: string }; white: { id: number; username: string } };
  removed?: string;
  winner?: number | string;
  outcome?: string;
  /** Seconds since the epoch, once the game has ended. */
  end_time?: number;
}

/** Why a game can't be shown, or null if it can. */
export function unsupportedReason(data: WireGameData): string | null {
  return data.width === data.height ? null : `This app shows square boards; this game is ${data.width}×${data.height}.`;
}

/**
 * gamedata as a record. Colors follow OGS's own engine (GobanEngine): setup stones come first;
 * with free handicap placement Black plays the first `handicap` moves, and passes during that
 * placement, which old games contain, don't count.
 */
export function recordFromGameData(data: WireGameData): GameRecord {
  const moves: Array<Move> = [];
  for (const point of decodePoints(data.initial_state?.black ?? '')) {
    moves.push({ color: 'black', point });
  }
  for (const point of decodePoints(data.initial_state?.white ?? '')) {
    moves.push({ color: 'white', point });
  }
  const setupMoves = moves.length;

  const handicap = data.free_handicap_placement ? (data.handicap ?? 0) : 0;
  let color: Color = data.initial_player ?? 'black';
  let played = 0;
  for (const [x, y] of data.moves) {
    const handicapLeft = Math.max(0, handicap - played);
    if (x < 0 && handicapLeft > 0) {
      continue;
    }
    moves.push({ color, point: x < 0 ? null : { x, y } });
    if (handicapLeft < 2) {
      color = opponentOf(color);
    }
    played += 1;
  }

  return {
    id: data.game_id,
    name: data.game_name ?? '',
    size: data.width,
    komi: data.komi,
    scoring: scoringFor(data.rules),
    players: {
      black: { id: data.players.black.id, name: data.players.black.username },
      white: { id: data.players.white.id, name: data.players.white.username },
    },
    moves,
    setupMoves,
    phase: phaseFrom(data.phase),
    deadStones: decodePoints(data.removed ?? ''),
    nextColor: color,
    result: data.phase === 'finished' ? resultFrom(data, data.winner, data.outcome, data.end_time ? data.end_time * 1000 : null) : null,
  };
}

/** Japanese and Korean rules count territory; the others OGS offers count area. */
export function scoringFor(rules: string): ScoringMethod {
  return ['japanese', 'korean'].includes(rules.toLowerCase()) ? 'territory' : 'area';
}

export function phaseFrom(phase: WirePhase): Phase {
  return phase === 'play' ? 'playing' : phase === 'stone removal' ? 'scoring' : 'finished';
}

export function resultFrom(
  data: Pick<WireGameData, 'black_player_id' | 'white_player_id'>,
  winner: number | string | undefined,
  outcome: string | undefined,
  ended: number | null = null,
): GameResult {
  const winnerColor: Color | null =
    winner === 'black' || winner === data.black_player_id ? 'black' : winner === 'white' || winner === data.white_player_id ? 'white' : null;
  return { winner: winnerColor, reason: outcome ?? '', ended };
}

// ─── Clocks ──────────────────────────────────────────────────────────────────────────────────────

/** A player's time in game/:id/clock. A bare number is simple (per-move) time. Seconds. */
type WireTime =
  | number
  | { thinking_time?: number; periods?: number; period_time?: number; moves_left?: number; block_time?: number };

export interface WireClock {
  current_player: number;
  black_player_id: number;
  white_player_id: number;
  last_move: number;
  expiration?: number;
  paused_since?: number;
  pause?: { paused?: boolean };
  black_time?: WireTime;
  white_time?: WireTime;
}

export function clockFrom(clock: WireClock): GameClock {
  const paused = clock.pause?.paused === true || clock.paused_since !== undefined;
  const running: Color | null = paused ? null : clock.current_player === clock.black_player_id ? 'black' : 'white';
  const timeOf = (color: Color, time: WireTime | undefined): PlayerTime | null => {
    if (time === undefined) {
      return null;
    }
    if (typeof time === 'number') {
      // Simple time: for the player to move, the expiration says how long the move may take.
      const seconds = running === color && clock.expiration !== undefined ? (clock.expiration - clock.last_move) / 1000 : time;
      return { system: 'per-move', seconds };
    }
    const seconds = time.thinking_time ?? 0;
    if (time.periods !== undefined && time.period_time !== undefined) {
      return { system: 'byo-yomi', seconds, periods: time.periods, periodSeconds: time.period_time };
    }
    if (time.block_time !== undefined) {
      return { system: 'canadian', seconds, blockSeconds: time.block_time, blockMoves: time.moves_left ?? 0 };
    }
    return { system: 'main', seconds };
  };
  return {
    running,
    startedAt: clock.last_move,
    times: { black: timeOf('black', clock.black_time), white: timeOf('white', clock.white_time) },
  };
}

// ─── Chat ────────────────────────────────────────────────────────────────────────────────────────

/**
 * A line of a game's chat, as game/:id/chat sends it: the log when a game is joined with chat, then
 * each line as it's said. The body is text, or a typed body: a translated line, or a variation or
 * review shared from OGS's own client.
 */
export interface WireChatMessage {
  channel: string;
  line: {
    chat_id: string;
    body: unknown;
    /** Seconds since the epoch. */
    date: number;
    move_number: number;
    player_id: number;
    username?: string;
  };
}

/** The players' own channel; the others are spectators', moderators' and notes kept until the game ends. */
export const PLAYERS_CHAT = 'main';

/** A line of the players' chat; null for the other channels, and for bodies this app can't show. */
export function chatFrom(message: WireChatMessage): ChatMessage | null {
  const text = chatText(message.line.body);
  if (message.channel !== PLAYERS_CHAT || text === null) {
    return null;
  }
  const line = message.line;
  return { id: line.chat_id, playerId: line.player_id, name: line.username ?? '', text, move: line.move_number, time: line.date * 1000 };
}

function chatText(body: unknown): string | null {
  if (typeof body === 'string') {
    return body;
  }
  if (typeof body !== 'object' || body === null) {
    return null;
  }
  const typed = body as { type?: unknown; en?: unknown; name?: unknown };
  switch (typed.type) {
    case 'translated':
      return typeof typed.en === 'string' ? typed.en : null;
    // Variations and reviews need OGS's own client to see: say what was shared.
    case 'analysis':
      return typeof typed.name === 'string' && typed.name ? `Shared a variation, “${typed.name}”, on OGS.` : 'Shared a variation on OGS.';
    case 'review':
      return 'Shared a review on OGS.';
    default:
      return null;
  }
}

// ─── Game lists ──────────────────────────────────────────────────────────────────────────────────

/**
 * One of my games, as /api/v1/ui/overview and the socket's active_game describe it. The overview
 * puts the game's data in `json`; the socket sends a summary with move_number, clock_expiration
 * and paused at the top level.
 */
export interface WireActiveGame {
  id: number;
  name?: string;
  width: number;
  height: number;
  phase?: string;
  player_to_move?: number;
  black: { id: number; username: string };
  white: { id: number; username: string };
  move_number?: number;
  /** When the player to move runs out of time. */
  clock_expiration?: number;
  paused?: boolean;
  json?: {
    phase?: string;
    player_to_move?: number;
    moves?: ReadonlyArray<unknown>;
    clock?: { current_player?: number; expiration?: number };
    /** What has paused the game, by cause ({ weekend: true }); empty when nothing has. */
    pause_control?: { weekend?: boolean; vacation?: Record<string, boolean>; system?: boolean; paused?: { pausing_player_id?: number } } | null;
  };
}

export function summaryFrom(game: WireActiveGame): GameSummary {
  const phase = game.phase ?? game.json?.phase ?? 'play';
  return {
    id: game.id,
    name: game.name ?? '',
    size: game.width,
    players: {
      black: { id: game.black.id, name: game.black.username },
      white: { id: game.white.id, name: game.white.username },
    },
    phase: phase === 'stone removal' ? 'scoring' : phase === 'finished' ? 'finished' : 'playing',
    playerToMove: game.player_to_move ?? game.json?.clock?.current_player ?? game.json?.player_to_move ?? null,
    moveNumber: game.move_number ?? game.json?.moves?.length ?? 0,
    clockExpiration: epochMs(game.clock_expiration ?? game.json?.clock?.expiration),
    // Not the clock's paused_since, which OGS leaves set after a pause ends.
    paused: game.paused ?? Object.keys(game.json?.pause_control ?? {}).length > 0,
  };
}

/** A moment from OGS as ms. OGS mostly sends ms, but some messages send seconds. */
function epochMs(when: number | undefined): number | null {
  if (when === undefined || !Number.isFinite(when) || when <= 0) {
    return null;
  }
  return when < 1e11 ? when * 1000 : when;
}

/** One game in /api/v1/players/:id/games, the parts read here. */
export interface WireFinishedGame {
  id: number;
  width: number;
  height: number;
  players: { black: { id: number; username: string }; white: { id: number; username: string } };
  outcome?: string;
  black_lost?: boolean;
  white_lost?: boolean;
  annulled?: boolean;
  /** ISO 8601. */
  ended?: string | null;
}

/** A page of /api/v1/players/:id/games: `next` is the next page's URL, or null on the last. */
export interface WireGamesPage {
  results?: Array<WireFinishedGame>;
  next?: string | null;
  /** How many games there are on every page together. */
  count?: number;
}

export function finishedFrom(game: WireFinishedGame): FinishedGame {
  const annulled = game.annulled === true;
  // Both lost or neither: no winner (OGS marks a cancelled game that way).
  const winner: Color | null =
    annulled || game.black_lost === game.white_lost ? null : game.black_lost === true ? 'white' : 'black';
  const ended = game.ended ? Date.parse(game.ended) : Number.NaN;
  return {
    id: game.id,
    width: game.width,
    height: game.height,
    players: {
      black: { id: game.players.black.id, name: game.players.black.username },
      white: { id: game.players.white.id, name: game.players.white.username },
    },
    result: { winner, reason: game.outcome ?? '', ended: Number.isNaN(ended) ? null : ended },
    annulled,
  };
}

export function finishedPageFrom(page: WireGamesPage): FinishedGamesPage {
  return { games: (page.results ?? []).map(finishedFrom), more: Boolean(page.next), total: page.count ?? null };
}

// ─── Players ─────────────────────────────────────────────────────────────────────────────────────

/** /api/v1/players/:id, the parts read here (OGS's /full has these too, with much else beside). */
export interface WirePlayer {
  id: number;
  username: string;
  country?: string;
  icon?: string;
  ranking?: number;
  professional?: boolean;
  ratings?: { overall?: { rating?: number; deviation?: number } };
}

/** OGS's starting rating and deviation, for a player it has no rating for yet. */
const NEW_RATING = { rating: 1500, deviation: 350 };

export function playerFrom(player: WirePlayer, avatarOf: (icon: string | undefined) => string | null): PlayerDetails {
  const overall = player.ratings?.overall;
  return {
    id: player.id,
    name: player.username,
    country: /^[a-z]{2}$/i.test(player.country ?? '') ? (player.country ?? '').toLowerCase() : '',
    avatar: avatarOf(player.icon),
    // OGS's own client starts an unknown rank at 18 (12k).
    ranking: player.ranking ?? 18,
    professional: player.professional === true,
    rating: overall?.rating ?? NEW_RATING.rating,
    deviation: overall?.deviation ?? NEW_RATING.deviation,
  };
}

/**
 * How a game ended, from the result OGS's rating history gives it: "Resignation", "12.5 points"
 * (counted, after both passed), "Timeout", or something rarer ("Disqualification",
 * "Disconnection", "Moderator Decision", "Ladder Withdrawn", ''), which is 'other'.
 */
export function endingFrom(result: string): Ending {
  const text = result.trim().toLowerCase();
  if (text === 'resignation') {
    return 'resign';
  }
  if (/^\d+(?:\.\d+)? points?$/.test(text)) {
    return 'points';
  }
  return text === 'timeout' ? 'time' : 'other';
}

/**
 * /termination-api/player/:id/v5-rating-history, which is tab-separated text, not JSON: a header
 * row, then one row per rated game, newest first. The oldest row is the starting rating
 * (game_id 0, extra {"special":"initial rating"}), not a game; it's there only when the list
 * reaches back to the start. Annulled games, and rows with an outcome other than win (1), loss (0)
 * or draw (0.5), are left out.
 */
export function ratingHistoryFrom(tsv: string): RatingHistory {
  const lines = tsv.split('\n');
  const header = (lines[0] ?? '').trim().split('\t');
  const column = (name: string): number => header.indexOf(name);
  const at = {
    ended: column('ended'),
    gameId: column('game_id'),
    black: column('played_black'),
    rating: column('rating'),
    deviation: column('deviation'),
    opponent: column('opponent_rating'),
    outcome: column('outcome'),
    extra: column('extra'),
    annulled: column('annulled'),
    result: column('result'),
  };
  const games: Array<RatedGame> = [];
  let start: RatingHistory['start'] = null;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]?.replace(/\r$/, '') ?? '';
    if (!line) {
      continue;
    }
    const cells = line.split('\t');
    const cell = (index: number): string => cells[index] ?? '';
    const gameId = Number(cell(at.gameId));
    if (gameId === 0 || cell(at.extra).includes('initial rating')) {
      start = { time: Number(cell(at.ended)) * 1000, rating: Number(cell(at.rating)) || 1500, deviation: Number(cell(at.deviation)) || 350 };
      continue;
    }
    const outcome = Number(cell(at.outcome));
    const ended = Number(cell(at.ended));
    const rating = Number(cell(at.rating));
    if (cell(at.annulled) === '1' || !(outcome === 0 || outcome === 0.5 || outcome === 1) || !Number.isFinite(ended) || !Number.isFinite(rating)) {
      continue;
    }
    games.push({
      gameId,
      ended: ended * 1000,
      playedBlack: cell(at.black) === '1',
      rating,
      deviation: Number(cell(at.deviation)) || 0,
      opponentRating: Number(cell(at.opponent)) || 0,
      outcome: outcome === 1 ? 'won' : outcome === 0 ? 'lost' : 'drawn',
      ending: endingFrom(cell(at.result)),
    });
  }
  return { games, complete: start !== null, start };
}

export function tallyFrom(page: WireGamesPage): FinishedTally {
  return { count: page.count ?? 0, newestGameId: page.results?.[0]?.id ?? null };
}

// ─── Challenges ──────────────────────────────────────────────────────────────────────────────────

/** A time control's parameters as OGS sends and takes them. Seconds. */
interface WireTimeParameters {
  initial_time?: number;
  time_increment?: number;
  max_time?: number;
  main_time?: number;
  period_time?: number;
  periods?: number;
  per_move?: number;
  stones_per_period?: number;
  total_time?: number;
  pause_on_weekends?: boolean;
}

/** One open challenge in a seekgraph/global batch: the parts this app reads. */
export interface WireSeekChallenge {
  challenge_id: number;
  game_id: number;
  user_id: number;
  username: string;
  /** The creator's rank. OGS sends `rank` and `pro`; goban-engine's types say `ranking` and `professional`. */
  rank?: number;
  ranking?: number;
  pro?: number | boolean;
  professional?: boolean;
  min_rank: number;
  max_rank: number;
  name?: string;
  ranked: boolean;
  handicap: number | null;
  komi: number | null;
  rules: string;
  width: number;
  height: number;
  challenger_color: string;
  time_control: string;
  /** An object; some OGS paths send it as JSON text. */
  time_control_parameters: WireTimeParameters | string;
  time_per_move: number;
  rengo?: boolean;
  invite_only?: boolean;
}

/** An entry in a seekgraph/global batch: a challenge to list, or one to take off the list. */
export type WireSeekEntry = WireSeekChallenge | { challenge_id: number; delete: true } | { challenge_id: number; game_started: true };

/** What a seek graph entry does to the list: `remove` for deleted and started challenges. */
export function seekEntryChange(entry: WireSeekEntry): { remove: number } | { add: OpenChallenge } {
  if ('delete' in entry || 'game_started' in entry) {
    return { remove: entry.challenge_id };
  }
  return { add: challengeFrom(entry) };
}

export function challengeFrom(entry: WireSeekChallenge): OpenChallenge {
  const color = entry.challenger_color;
  return {
    id: entry.challenge_id,
    gameId: entry.game_id,
    name: entry.name ?? '',
    creator: { id: entry.user_id, name: entry.username },
    creatorRank: entry.rank ?? entry.ranking ?? 0,
    creatorPro: entry.pro === 1 || entry.pro === true || entry.professional === true,
    minRank: entry.min_rank,
    maxRank: entry.max_rank,
    width: entry.width,
    height: entry.height,
    ranked: entry.ranked,
    handicap: entry.handicap === null || entry.handicap < 0 ? AUTOMATIC_HANDICAP : entry.handicap,
    komi: entry.komi,
    rules: entry.rules,
    creatorColor: color === 'black' || color === 'white' || color === 'random' ? color : 'automatic',
    time: timeControlFrom(entry.time_control, entry.time_control_parameters),
    // As OGS's own client decides it: no limit, or more than an hour a move.
    correspondence: entry.time_per_move === 0 || entry.time_per_move > 3600,
    teams: entry.rengo === true,
    inviteOnly: entry.invite_only === true,
  };
}

export function timeControlFrom(system: string, parameters: WireTimeParameters | string): TimeControl {
  const p: WireTimeParameters = typeof parameters === 'string' ? (JSON.parse(parameters) as WireTimeParameters) : parameters;
  switch (system) {
    case 'fischer':
      return { system: 'fischer', initialTime: p.initial_time ?? 0, increment: p.time_increment ?? 0, maxTime: p.max_time ?? 0 };
    case 'byoyomi':
      return { system: 'byo-yomi', mainTime: p.main_time ?? 0, periodTime: p.period_time ?? 0, periods: p.periods ?? 0 };
    case 'simple':
      return { system: 'per-move', perMove: p.per_move ?? 0 };
    case 'canadian':
      return { system: 'canadian', mainTime: p.main_time ?? 0, periodTime: p.period_time ?? 0, stonesPerPeriod: p.stones_per_period ?? 0 };
    case 'absolute':
      return { system: 'absolute', totalTime: p.total_time ?? 0 };
    default:
      return { system: 'none' };
  }
}

/** A time control as OGS takes it in a new challenge. */
interface WireNewTimeControl extends WireTimeParameters {
  system: string;
  /** OGS still reads the system from here too, for old reasons. */
  time_control: string;
  speed: 'correspondence';
  pause_on_weekends: boolean;
}

function wireTimeControl(time: TimeControl, pauseOnWeekends: boolean): WireNewTimeControl {
  const named = (system: string): WireNewTimeControl => ({ system, time_control: system, speed: 'correspondence', pause_on_weekends: pauseOnWeekends });
  switch (time.system) {
    case 'fischer':
      return { ...named('fischer'), initial_time: time.initialTime, time_increment: time.increment, max_time: time.maxTime };
    case 'byo-yomi':
      return { ...named('byoyomi'), main_time: time.mainTime, period_time: time.periodTime, periods: time.periods };
    case 'per-move':
      return { ...named('simple'), per_move: time.perMove };
    case 'canadian':
      return { ...named('canadian'), main_time: time.mainTime, period_time: time.periodTime, stones_per_period: time.stonesPerPeriod };
    case 'absolute':
      return { ...named('absolute'), total_time: time.totalTime };
    case 'none':
      return named('none');
  }
}

/** The body of POST /api/v1/challenges, as OGS's own challenge form sends it for an open challenge. */
export interface WireNewChallenge {
  initialized: false;
  min_ranking: number;
  max_ranking: number;
  challenger_color: string;
  invite_only: false;
  rengo_auto_start: 0;
  aga_ranked: false;
  game: {
    name: string;
    rules: string;
    ranked: boolean;
    width: number;
    height: number;
    handicap: number;
    komi_auto: 'automatic' | 'custom';
    /** Only with custom komi. */
    komi?: number;
    disable_analysis: false;
    initial_state: null;
    private: false;
    rengo: false;
    rengo_casual_mode: true;
    pause_on_weekends: boolean;
    time_control: string;
    time_control_parameters: WireNewTimeControl;
  };
}

export function challengeBody(challenge: NewChallenge): WireNewChallenge {
  const time = wireTimeControl(challenge.time, challenge.pauseOnWeekends);
  const body: WireNewChallenge = {
    initialized: false,
    min_ranking: challenge.minRank,
    max_ranking: challenge.maxRank,
    challenger_color: challenge.creatorColor,
    invite_only: false,
    rengo_auto_start: 0,
    aga_ranked: false,
    game: {
      // OGS's form names an unnamed game "Friendly Match" too.
      name: challenge.name.trim() || 'Friendly Match',
      rules: challenge.rules,
      ranked: challenge.ranked,
      width: challenge.size,
      height: challenge.size,
      handicap: challenge.handicap,
      komi_auto: challenge.komi === null ? 'automatic' : 'custom',
      disable_analysis: false,
      initial_state: null,
      private: false,
      rengo: false,
      rengo_casual_mode: true,
      pause_on_weekends: challenge.pauseOnWeekends,
      time_control: time.system,
      time_control_parameters: time,
    },
  };
  if (challenge.komi !== null) {
    body.game.komi = challenge.komi;
  }
  return body;
}

/** What POST /api/v1/challenges answers. `game` is the game's id, or the game. */
export interface WireCreatedChallenge {
  challenge: number;
  game: number | { id: number };
}

export function createdFrom(created: WireCreatedChallenge): CreatedChallenge {
  return { challengeId: created.challenge, gameId: typeof created.game === 'number' ? created.game : created.game.id };
}
