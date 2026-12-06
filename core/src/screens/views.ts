// The contract between the core and a renderer. A screen sends views (what to show) and takes
// intents (what the person did). Both are plain data that survives JSON, so a renderer can live in
// the same page (the WebView) or across a bridge (a native Android UI).
//
// Renderers decide nothing about the game: what's legal, what a tap means while scoring, which
// buttons exist and what they say all come from the screen.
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
  /** Null until the game has loaded, or when it can't be shown (the message says why). */
  readonly board: BoardView | null;
  /** The game itself, for a renderer that rebuilds it (the WebView rebuilds it as a Goban game). */
  readonly record: GameRecord | null;
  readonly message: string;
  /** The buttons to show, in order. */
  readonly actions: ReadonlyArray<ActionButton>;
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
  /** For actions that can't be taken back: the label to show while waiting for a second tap. */
  readonly confirmLabel: string | null;
  readonly primary: boolean;
}

export type GameIntent = { readonly type: 'tap'; readonly point: Point } | { readonly type: GameAction };
