// Generate the landing page's fixtures at build time. Only the data goes to the browser,
// not the fake server, its timers, or a connection to OGS.
import { rankingOf, createWorld } from '../core/test/support/fake-ogs-server/world.ts';
import type { GameRecord } from '../core/src/game/game-record.ts';
import { summarize } from '../core/src/screens/profile-summary.ts';
import { dateText, resultLine } from '../core/src/screens/results.ts';

export function sample(now: number) {
  const world = createWorld({ now });
  const { me } = world;
  const player = { ...me, name: 'sora', avatar: null, professional: false, ranking: rankingOf(me.rating) };
  const all = [...world.games.values()];
  const finished = all.filter(game => game.phase === 'finished');
  const rated = world.history.toReversed().map(
    ({ game, rating, deviation, opponentRating }) =>
      ({
        gameId: game.id,
        ended: game.ended ?? now,
        playedBlack: game.black.id === me.id,
        rating,
        deviation,
        opponentRating,
        outcome: game.winner === me.id ? 'won' : 'lost',
        ending: game.outcome === 'Resignation' ? 'resign' : game.outcome === 'Timeout' ? 'time' : 'points',
      }) as const,
  );
  const profile = summarize(
    {
      player,
      history: { games: rated, complete: true, start: { time: world.joined, rating: 1500, deviation: 350 } },
      tally: { count: finished.length, newestGameId: finished.at(-1)?.id ?? null },
    },
    now,
  );

  const games = [...all.filter(game => game.phase === 'play').reverse(), ...finished.slice(-3).reverse()].map(game => {
    world.prepare(game);
    const black = game.black.id === me.id;
    const other = black ? game.white : game.black;
    const opponent = { name: other.username, id: other.id };
    const record: GameRecord = {
      id: game.id,
      name: game.name,
      size: game.size,
      komi: game.komi,
      scoring: 'territory',
      players: black ? { black: player, white: opponent } : { black: opponent, white: player },
      setupMoves: 0,
      deadStones: [],
      phase: game.ended ? 'finished' : 'playing',
      result: game.ended ? { winner: game.winner === game.black.id ? 'black' : 'white', ended: game.ended, reason: game.outcome } : null,
      moves: game.moves.map(([x, y], i) => ({ color: i % 2 === 0 ? 'black' : 'white', point: x < 0 ? null : { x, y } })),
      nextColor: game.moves.length % 2 === 0 ? 'black' : 'white',
    };
    return {
      record,
      name: opponent.name,
      black,
      date: dateText(game.ended ?? now, now),
      result: record.result ? resultLine(record.result, black ? 'black' : 'white').text : '',
      messages: game.chat.map(m => [m.playerId === me.id, m.text, m.move, dateText(m.date, now)]),
    };
  });
  world.close();
  return { games, profile };
}
