// Open challenges as the screens list them: which ones I can accept, and the words for each.
import { AUTOMATIC_HANDICAP, rankRangeText, rankText, RULES_NAMES, timeDescription, timeSummary } from '../game/challenge.ts';
import type { OpenChallenge } from '../game/challenge.ts';
import { opponentOf } from '../game/game-record.ts';
import type { Color, Player } from '../game/game-record.ts';
import type { OpenChallengeEntry, WaitingChallenge } from './views.ts';

/** The board sizes this app plays (the sizes Goban draws). */
export const PLAYABLE_SIZES: ReadonlyArray<number> = [9, 13, 19];

/**
 * Whether I can accept a challenge here: someone else's correspondence game on a board this app
 * plays, open to my rank, for two players, and open to anyone rather than by invitation.
 */
export function canAccept(challenge: OpenChallenge, me: Player, myRank: number): boolean {
  return (
    challenge.creator.id !== me.id &&
    challenge.correspondence &&
    challenge.width === challenge.height &&
    PLAYABLE_SIZES.includes(challenge.width) &&
    challenge.minRank <= myRank &&
    myRank <= challenge.maxRank &&
    !challenge.teams &&
    !challenge.inviteOnly
  );
}

/** The colour I would play if I accepted, or null when OGS decides it at the start. */
export function myColorIn(challenge: OpenChallenge): Color | null {
  return challenge.creatorColor === 'black' || challenge.creatorColor === 'white' ? opponentOf(challenge.creatorColor) : null;
}

function sizeText(challenge: Pick<OpenChallenge, 'width' | 'height'>): string {
  return `${challenge.width}×${challenge.height}`;
}

function rulesName(rules: string): string {
  return rules in RULES_NAMES ? RULES_NAMES[rules as keyof typeof RULES_NAMES] : rules;
}

export function openChallengeEntry(challenge: OpenChallenge): OpenChallengeEntry {
  const parts = [sizeText(challenge), challenge.ranked ? 'Ranked' : 'Unranked'];
  if (challenge.handicap > 0) {
    parts.push(`Handicap ${challenge.handicap}`);
  }
  // Japanese rules are OGS's default, so only others are worth a mention.
  if (challenge.rules !== 'japanese') {
    parts.push(rulesName(challenge.rules));
  }
  parts.push(timeSummary(challenge.time));
  return {
    challengeId: challenge.id,
    opponent: challenge.creator.name,
    rank: rankText(challenge.creatorRank, challenge.creatorPro),
    myColor: myColorIn(challenge),
    details: parts.join(' · '),
    confirm: {
      title: `Play ${challenge.creator.name}?`,
      text: termsText(challenge),
      confirmLabel: 'Play',
    },
  };
}

/** A challenge's terms, a line each: board and rules, colour and handicap, ranked, time. */
function termsText(challenge: OpenChallenge): string {
  const myColor = myColorIn(challenge);
  const color =
    myColor !== null
      ? `You play ${myColor}`
      : challenge.creatorColor === 'random'
        ? 'Colours picked at random'
        : 'Colours picked by rank';
  const handicap =
    challenge.handicap === AUTOMATIC_HANDICAP
      ? 'handicap by rank'
      : challenge.handicap === 0
        ? 'no handicap'
        : `${challenge.handicap} handicap stones`;
  const komi = challenge.komi === null ? 'automatic komi' : `komi ${challenge.komi}`;
  return [
    `${sizeText(challenge)}, ${rulesName(challenge.rules)} rules`,
    `${color}, ${handicap}, ${komi}`,
    challenge.ranked ? 'Ranked' : 'Unranked',
    `Time: ${timeDescription(challenge.time)}`,
  ].join('\n');
}

export function waitingChallenge(challenge: OpenChallenge): WaitingChallenge {
  return {
    challengeId: challenge.id,
    title: `${sizeText(challenge)} · ${challenge.ranked ? 'Ranked' : 'Unranked'}`,
    details: `${timeSummary(challenge.time)} · ${rankRangeText(challenge.minRank, challenge.maxRank)}`,
    withdraw: {
      title: 'Withdraw this challenge?',
      text: 'It comes off OGS, and nobody can accept it any more.',
      confirmLabel: 'Withdraw',
    },
  };
}
