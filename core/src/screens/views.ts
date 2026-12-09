// The contract between the core and a renderer. A screen sends views (what to show) and takes
// intents (what the person did). Both are plain data that survives JSON, so a renderer can live in
// the same page (the WebView) or across a bridge (a native Android UI).
//
// Renderers decide nothing about the game: what's legal, what a tap means while scoring, which
// buttons exist, what they say and what they ask before acting all come from the screen.
import type { Color, GameRecord, Point, Stone } from '../game/game-record.ts';
import type { Position } from '../game/rules.ts';

export interface Screen<View, Intent> {
  /** Calls the listener with the current view at once, then with every new one. Returns a function that stops it. */
  subscribe(listener: (view: View) => void): () => void;
  dispatch(intent: Intent): void;
  /** Stops the screen's work: timers, server subscriptions. */
  close(): void;
}

// ─── My games ────────────────────────────────────────────────────────────────────────────────────

export interface GamesView {
  readonly loading: boolean;
  /** Something to tell the person, such as an error or "No active games". */
  readonly message: string;
  /** Games waiting on me first, the one with the least time left at the top. */
  readonly games: ReadonlyArray<GameListEntry>;
  /** My open challenges, waiting for someone to accept them; newest first. */
  readonly waiting: ReadonlyArray<WaitingChallenge>;
  /** My most recently finished games, newest first: a few, with the rest on the Past games screen. */
  readonly finished: ReadonlyArray<FinishedGameEntry>;
  /** How many finished games I have in all, to say beside the few shown. */
  readonly finishedTotal: number;
  /** Who is signed in, once OGS has said; null until then. */
  readonly account: AccountLine | null;
}

/** The signed-in player, for the account button. */
export interface AccountLine {
  readonly name: string;
  /** An image URL for the player's OGS avatar, or null if they have none. */
  readonly avatar: string | null;
}

/** Whether I won a finished game: 'none' when it counts for no one, or I didn't play in it. */
export type Outcome = 'won' | 'lost' | 'none';

/** One of my finished games, in a list. */
export interface FinishedGameEntry {
  readonly gameId: number;
  readonly opponent: string;
  readonly myColor: Color;
  /** The board's size, for a picture of it. */
  readonly width: number;
  readonly height: number;
  /** "19×19 · 3 Dec" */
  readonly details: string;
  /** "Won by 6.5", "Lost by resignation" */
  readonly result: string;
  readonly outcome: Outcome;
}

/** One of my open challenges. */
export interface WaitingChallenge {
  readonly challengeId: number;
  /** "19×19 · Ranked" */
  readonly title: string;
  /** "3 days + 1 day · Any rank" */
  readonly details: string;
  /** What to ask before withdrawing it. */
  readonly withdraw: Confirmation;
}

export interface GameListEntry {
  readonly gameId: number;
  readonly name: string;
  readonly opponent: string;
  readonly myColor: Color;
  readonly size: number;
  readonly turn: 'mine' | 'theirs' | 'scoring';
  /** How many moves have been played. */
  readonly moveNumber: number;
  /** On my move, the time I have left: "9 h left", "2 days left", "Paused"; '' otherwise, or when unknown. */
  readonly clock: string;
  /** On my move, with under 24 hours left. */
  readonly urgent: boolean;
}

export type GamesIntent = { readonly type: 'refresh' } | { readonly type: 'withdraw'; readonly challengeId: number };

// ─── Past games ──────────────────────────────────────────────────────────────────────────────────

/** Every finished game of mine, newest first, loaded a page at a time. */
export interface PastGamesView {
  /** Loading the first page. */
  readonly loading: boolean;
  /** An error, or what to say when the list is empty. */
  readonly message: string;
  /** All, Won, Lost: exactly one is on. */
  readonly filters: ReadonlyArray<FilterChip>;
  /** The games shown, grouped by the month they ended in. */
  readonly months: ReadonlyArray<PastGamesMonth>;
  /** Older games are still to load: ask for them with 'load-more' when the list's end comes into view. */
  readonly more: boolean;
  readonly loadingMore: boolean;
}

export interface PastGamesMonth {
  /** "December", or "December 2025" in another year. */
  readonly title: string;
  readonly games: ReadonlyArray<FinishedGameEntry>;
}

export type PastGamesIntent =
  | { readonly type: 'filter'; readonly filter: string }
  | { readonly type: 'load-more' }
  | { readonly type: 'refresh' };

// ─── One game ────────────────────────────────────────────────────────────────────────────────────

export interface GameView {
  readonly gameId: number;
  readonly players: Readonly<Record<Color, PlayerLine>>;
  /** My color in this game, or null when watching. */
  readonly myColor: Color | null;
  /** The board as it should be drawn. Null until the game has loaded, or when it can't be shown (the message says why). */
  readonly board: BoardView | null;
  /**
   * The game as the board shows it, up to the shown move, for a renderer that rebuilds it (the
   * WebView rebuilds it as a Goban game). Null when board is.
   */
  readonly record: GameRecord | null;
  /** Which move the board shows. Null when board is. */
  readonly navigation: MoveNavigation | null;
  readonly message: string;
  /** The buttons to show, in order. */
  readonly actions: ReadonlyArray<ActionButton>;
  /** Once the game is over: how it ended, for a banner under the navigation. */
  readonly result: GameResultLine | null;
}

export interface GameResultLine {
  /** "Won by resignation", or "Black won by 6.5" when watching. */
  readonly text: string;
  readonly outcome: Outcome;
  /** "3 Dec" */
  readonly date: string;
}

/** Stepping through the game: the board shows the position after `shown` of `latest` moves. */
export interface MoveNavigation {
  readonly shown: number;
  readonly latest: number;
  /** Offer a slider as well as the buttons: in a finished game, where looking back is the point. */
  readonly slider: boolean;
}

export interface PlayerLine {
  readonly name: string;
  /** Clock text, or '' when no clock applies. */
  readonly clock: string;
  readonly toMove: boolean;
  /** Once the game is over: stones this player has captured by the shown move, as "3 captured"; else ''. */
  readonly captures: string;
  /** Once the game is over: this player won. */
  readonly winner: boolean;
}

/** The position to draw: the stones, plus the stone being previewed before it is submitted. */
export interface BoardView extends Position {
  readonly preview: Stone | null;
}

export type GameAction = 'submit' | 'cancel' | 'pass' | 'resign' | 'accept-score' | 'resume-play';

export interface ActionButton {
  readonly action: GameAction;
  readonly label: string;
  /** For actions that can't be taken back: what to ask before taking it. */
  readonly confirm: Confirmation | null;
  /** The one action that matters most right now; at most one button has it. */
  readonly primary: boolean;
  /** Ends the game or gives something up, for a renderer that marks such actions (Resign). */
  readonly destructive: boolean;
}

export interface Confirmation {
  readonly title: string;
  readonly text: string;
  /** The label of the button that goes ahead. */
  readonly confirmLabel: string;
}

export type GameIntent =
  | { readonly type: 'tap'; readonly point: Point }
  | { readonly type: GameAction }
  /** Show the position after this many moves; the latest move number goes back to following the game. */
  | { readonly type: 'show-move'; readonly move: number };

// ─── New game: open challenges to accept ────────────────────────────────────────────────────────

export interface NewGameView {
  /** True until OGS has sent the open challenges. */
  readonly loading: boolean;
  /** Something to tell the person: no challenges, or why accepting failed. */
  readonly message: string;
  /** Chips that narrow the list, in order. */
  readonly filters: ReadonlyArray<FilterChip>;
  /** Challenges I can accept and the filters allow, newest first. */
  readonly challenges: ReadonlyArray<OpenChallengeEntry>;
  /** The challenge being accepted while OGS answers, or null. */
  readonly accepting: number | null;
  /** Set once a challenge is accepted: the game it started, which the renderer opens in place of this screen. */
  readonly started: number | null;
}

export interface FilterChip {
  readonly id: string;
  readonly label: string;
  readonly on: boolean;
}

export interface OpenChallengeEntry {
  readonly challengeId: number;
  readonly opponent: string;
  /** "4k" */
  readonly rank: string;
  /** The colour I would play, or null when OGS decides it when the game starts. */
  readonly myColor: Color | null;
  /** "19×19 · Ranked · 3 days + 1 day" */
  readonly details: string;
  /** What to ask before accepting: the game's full terms. */
  readonly confirm: Confirmation;
}

export type NewGameIntent = { readonly type: 'toggle-filter'; readonly filter: string } | { readonly type: 'accept'; readonly challengeId: number };

// ─── Create a challenge ──────────────────────────────────────────────────────────────────────────

/** A form, described field by field, so a renderer draws it without knowing what the fields mean. */
export interface CreateChallengeView {
  /** The fields shown at once, in order. */
  readonly fields: ReadonlyArray<FormField>;
  /** The fields under "More options", in order. */
  readonly more: ReadonlyArray<FormField>;
  readonly postLabel: string;
  /** True while OGS answers the post. */
  readonly posting: boolean;
  /** Why posting failed, or ''. */
  readonly message: string;
  /** Set once the challenge is posted: the renderer goes back to the games list. */
  readonly posted: boolean;
}

export type FormField = ChoiceField | SwitchField | TextField;

/** One value out of several. */
export interface ChoiceField {
  readonly kind: 'choice';
  readonly id: string;
  readonly label: string;
  /** A line under the label, or ''. */
  readonly note: string;
  /** Segmented buttons for a few short options, chips for a few longer ones, a menu for many. */
  readonly style: 'segmented' | 'chips' | 'menu';
  readonly options: ReadonlyArray<ChoiceOption>;
  /** The selected option's value. */
  readonly selected: string;
  /** False when the value is fixed by other choices (the note says why). */
  readonly enabled: boolean;
}

export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
}

export interface SwitchField {
  readonly kind: 'switch';
  readonly id: string;
  readonly label: string;
  readonly note: string;
  readonly on: boolean;
}

export interface TextField {
  readonly kind: 'text';
  readonly id: string;
  readonly label: string;
  readonly text: string;
  /** Shown while the text is empty: what OGS uses then. */
  readonly placeholder: string;
}

export type CreateChallengeIntent =
  | { readonly type: 'choose'; readonly field: string; readonly value: string }
  | { readonly type: 'switch'; readonly field: string; readonly on: boolean }
  | { readonly type: 'type'; readonly field: string; readonly text: string }
  | { readonly type: 'post' };
