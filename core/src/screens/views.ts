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
  /** Games waiting on me first. */
  readonly games: ReadonlyArray<GameListEntry>;
}

export interface GameListEntry {
  readonly gameId: number;
  readonly name: string;
  readonly opponent: string;
  readonly myColor: Color;
  readonly size: number;
  readonly turn: 'mine' | 'theirs' | 'scoring';
}

export type GamesIntent = { readonly type: 'refresh' };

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
}

/** Stepping through the game: the board shows the position after `shown` of `latest` moves. */
export interface MoveNavigation {
  readonly shown: number;
  readonly latest: number;
}

export interface PlayerLine {
  readonly name: string;
  /** Clock text, or '' when no clock applies. */
  readonly clock: string;
  readonly toMove: boolean;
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
