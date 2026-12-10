// A finished game and its review as an SGF file, written on the phone: the game's headers and
// moves, the players' chat as comments (as OGS's own SGF has it), and the review's variations,
// notes (C), ratings (TE, BM, IT, DO) and marks (TR, SQ, CR, MA, LB).
import type { ChatMessage } from './chat.ts';
import type { GameRecord, Move, Point } from './game-record.ts';
import { nextOf, nodeOf, variationsFrom } from './review.ts';
import type { Rating, Review, ReviewNode } from './review.ts';

const RATING_PROPERTIES: Readonly<Record<Rating, string>> = { good: 'TE[1]', bad: 'BM[1]', interesting: 'IT[]', doubtful: 'DO[]' };

const MARK_PROPERTIES = { triangle: 'TR', square: 'SQ', circle: 'CR', cross: 'MA' } as const;

/**
 * The game as an SGF file, with the review in it. `server` is OGS's address, for the place (PC)
 * header OGS writes too.
 */
export function reviewSgf(record: GameRecord, review: Review, chat: ReadonlyArray<ChatMessage>, server: string): string {
  const said = new Map<number, Array<string>>();
  for (const message of chat) {
    const name = message.playerId === record.players.black.id ? record.players.black.name : message.playerId === record.players.white.id ? record.players.white.name : message.name;
    said.set(message.move, [...(said.get(message.move) ?? []), `${name}: ${message.text}`]);
  }
  const out: Array<string> = [`(;${headers(record, server)}${nodeProperties(nodeOf(review, 0), said)}`];
  // Depth first, as SGF nests them: a lone next move inline, else each line as a variation, the
  // line › follows first. A move tried after the game's last move is a variation too, though SGF
  // readers take the first variation as the main line, so they show it carrying the game on.
  const walk = (start: ReviewNode): void => {
    let node = start;
    for (;;) {
      const next = nextOf(review, node);
      const others = variationsFrom(review, node);
      if (next && others.length === 0) {
        node = next;
        out.push(`\n;${nodeProperties(node, said)}`);
        continue;
      }
      for (const child of next ? [next, ...others] : others) {
        out.push(`\n(;${nodeProperties(child, said)}`);
        walk(child);
        out.push(')');
      }
      return;
    }
  };
  walk(nodeOf(review, 0));
  out.push(')\n');
  return out.join('');
}

/** The name to save the review's SGF under, after OGS's own: "<id>-<moves>-<white>-<black>-review.sgf". */
export function reviewSgfName(record: GameRecord): string {
  const name = `${record.id}-${record.moves.length - record.setupMoves}-${record.players.white.name}-${record.players.black.name}-review.sgf`;
  // No folders in a file name.
  return name.replaceAll(/[/\\]/g, '_');
}

function headers(record: GameRecord, server: string): string {
  const setup = record.moves.slice(0, record.setupMoves);
  const ended = record.result?.ended;
  return [
    'FF[4]',
    'CA[UTF-8]',
    'GM[1]',
    `SZ[${record.size}]`,
    record.name ? `GN[${text(record.name)}]` : '',
    ended ? `DT[${new Date(ended).toISOString().slice(0, 10)}]` : '',
    `PC[${text(`OGS: ${server}/game/${record.id}`)}]`,
    `PB[${text(record.players.black.name)}]`,
    `PW[${text(record.players.white.name)}]`,
    `KM[${record.komi}]`,
    `RU[${record.scoring === 'territory' ? 'Japanese' : 'Chinese'}]`,
    resultOf(record),
    setup.some(move => move.color === 'black' && move.point) ? `HA[${setup.filter(move => move.color === 'black').length}]` : '',
    stones('AB', setup.filter(move => move.color === 'black')),
    stones('AW', setup.filter(move => move.color === 'white')),
  ].join('');
}

/** RE, as OGS writes it: B+R, W+T, B+3.5; nothing for a game with no winner. */
/**
 * RE, as FF4 writes it: B+R, W+T, B+6.5, B+F for a forfeit (disqualified, or abandoned), B+ when
 * the reason is something else. None for a game cancelled near its start (screens/results.ts says
 * why), which OGS names a winner for but counts for no one.
 */
function resultOf(record: GameRecord): string {
  const result = record.result;
  if (!result?.winner || /^cancel/i.test(result.reason.trim())) {
    return '';
  }
  const how = FF4_REASONS.get(result.reason.trim().toLowerCase()) ?? /^[\d.]+/.exec(result.reason)?.[0];
  return `RE[${result.winner === 'black' ? 'B' : 'W'}+${how ?? ''}]`;
}

const FF4_REASONS = new Map([
  ['resignation', 'R'],
  ['timeout', 'T'],
  ['disqualification', 'F'],
  ['abandonment', 'F'],
]);

function stones(property: string, moves: ReadonlyArray<Move>): string {
  const points = moves.flatMap(move => (move.point ? [`[${pointText(move.point)}]`] : []));
  return points.length > 0 ? `${property}${points.join('')}` : '';
}

function nodeProperties(node: ReviewNode, said: ReadonlyMap<number, ReadonlyArray<string>>): string {
  const parts: Array<string> = [];
  if (node.move) {
    parts.push(`${node.move.color === 'black' ? 'B' : 'W'}[${node.move.point ? pointText(node.move.point) : ''}]`);
  }
  // The chat belongs to the game's own moves; a note comes first, then the chat under a line.
  const chat = node.trunk ? (said.get(node.depth) ?? []) : [];
  const comment = [node.note, chat.length > 0 ? `${node.note ? '-- chat --\n' : ''}${chat.join('\n')}` : ''].filter(Boolean).join('\n\n');
  if (comment) {
    parts.push(`C[${text(comment)}]`);
  }
  if (node.rating) {
    parts.push(RATING_PROPERTIES[node.rating]);
  }
  for (const [kind, property] of Object.entries(MARK_PROPERTIES)) {
    const points = node.marks.filter(mark => mark.kind === kind).map(mark => `[${pointText(mark)}]`);
    if (points.length > 0) {
      parts.push(`${property}${points.join('')}`);
    }
  }
  const labels = node.marks.filter(mark => mark.kind === 'letter' || mark.kind === 'number').map(mark => `[${pointText(mark)}:${text(mark.text)}]`);
  if (labels.length > 0) {
    parts.push(`LB${labels.join('')}`);
  }
  return parts.join('');
}

/** SGF's point: two letters, column then row, from 'a' at the top left. */
function pointText(point: Point): string {
  return String.fromCodePoint(97 + point.x) + String.fromCodePoint(97 + point.y);
}

/** SGF text: a backslash and a closing bracket are escaped. */
function text(value: string): string {
  return value.replaceAll('\\', String.raw`\\`).replaceAll(']', String.raw`\]`);
}
