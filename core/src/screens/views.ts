// The contract between the core and a renderer. A screen sends views (what to show) and takes
// intents (what the person did). Both are plain data that survives JSON, so a renderer can live in
// the same page (the WebView) or across a bridge (a native Android UI).
//
// Renderers decide nothing about the game: what's legal, what a tap means while scoring, which
// buttons exist, what they say and what they ask before acting all come from the screen.
import type { Color, GameRecord, Point, Stone } from '../game/game-record.ts';
import type { MarkKind, Rating } from '../game/review.ts';
import type { BoardMark, Position } from '../game/rules.ts';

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
  /** Over saved data rather than live: "Offline · updated 10:42" for a line under the top bar; '' while live. */
  readonly offline: string;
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
  /** Over saved data rather than live: "Offline · updated 10:42" for a line under the top bar; '' while live. */
  readonly offline: string;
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
  /** Over saved data rather than live: "Offline · updated 10:42" for a line under the top bar; '' while live. */
  readonly offline: string;
  /** The buttons to show, in order. None while offline: the game can only be looked through. */
  readonly actions: ReadonlyArray<ActionButton>;
  /** Once the game is over: how it ended, for a banner under the navigation. */
  readonly result: GameResultLine | null;
  /** The players' chat, in a game of mine that has loaded; null when watching. */
  readonly chat: GameChat | null;
  /** A finished game's review, which it opens in; null while the game is on, or not loaded. */
  readonly review: ReviewView | null;
}

/**
 * A finished game, opened for review: a move tree with the game as its trunk, moves tried from
 * any position as variations, and notes, ratings and marks on any move. It's kept on this phone.
 * The navigation's slider follows the game: in a variation it shows the move the variation left from.
 */
export interface ReviewView {
  /** The toolbar's label: "Move 40", or in a variation "40 + 2" (two moves on from move 40). */
  readonly label: string;
  /** Under it: "of 98", or "variation". */
  readonly sublabel: string;
  /** What a screen reader says for it: "Move 40 of 98", "Variation from move 40, move 2". */
  readonly spoken: string;
  /** ‹ and « can go back (not at the start), › and » forward (not at the end of the line). */
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  /** At a branch, or inside a variation: the lines from the branching move, to switch between (switch-line). */
  readonly lines: LineSwitcher | null;
  /** Inside a variation when there's no switcher: where it left the game, and a way back (leave-variation). */
  readonly variation: VariationChip | null;
  /** While the review is empty and the context row has nothing else: what tapping and holding do; else ''. */
  readonly hint: string;
  readonly canUndo: boolean;
  /** The review has a variation: offer the tree (open-tree). */
  readonly hasTree: boolean;
  /** The shown move's note and rating, for the note slot and the note sheet. */
  readonly note: NoteView;
  /** The ratings the note sheet offers, in order. */
  readonly ratings: ReadonlyArray<RatingChoice>;
  /** A dot above the slider at each of the game's moves with something on it. */
  readonly markers: ReadonlyArray<SliderMarker>;
  /** The game's moves with chat at them, for dots on the slider's track. */
  readonly chatMoves: ReadonlyArray<number>;
  /** A point was held (hold): the marks it can take, for a popup over it; null otherwise. */
  readonly marking: MarkingView | null;
  /** The whole tree, while it's open (open-tree); null while closed. */
  readonly tree: TreeView | null;
  /** Something to say briefly, such as why a move can't be tried; '' when there's nothing. Shown once per `noticeId`. */
  readonly notice: string;
  readonly noticeId: number;
  /** For Download SGF: what "With your review" holds. */
  readonly download: ReviewDownload;
}

export interface LineSwitcher {
  /** The move the lines branch from: "Move 40", "40 + 2". */
  readonly from: string;
  readonly lines: ReadonlyArray<LineChoice>;
}

export interface LineChoice {
  /** "A", "B"… as on the board. */
  readonly letter: string;
  /** "Game" for the game's own move, else the point: "F3"; "Pass" for a pass. */
  readonly label: string;
  /** Who plays the line's first move, for the letter's stone. */
  readonly color: Color;
  /** The line shown: the one › takes at the branch itself, else the one the shown move is on. */
  readonly selected: boolean;
}

export interface VariationChip {
  /** "From move 40 · 2/4" */
  readonly text: string;
  /** "Variation from move 40. Back to the game" */
  readonly spoken: string;
}

export interface NoteView {
  readonly text: string;
  readonly rating: RatingChoice | null;
  /** The sheet's title: "Note on move 40", "Note on variation 40 + 2". */
  readonly title: string;
  /** For the empty slot: "Add a note or rating". */
  readonly add: string;
  /** For the sheet's empty field. */
  readonly placeholder: string;
}

export interface RatingChoice {
  readonly rating: Rating;
  /** "!", "?", "!?", "?!" */
  readonly glyph: string;
  /** "Good move", "Bad move", "Interesting", "Doubtful" */
  readonly label: string;
}

export interface SliderMarker {
  readonly move: number;
  /** What's there: "2 variations, a note", for the slider's value bubble. */
  readonly summary: string;
  /** "Move 40: 2 variations, a note", for a tooltip when the dot is tapped. */
  readonly tooltip: string;
  /** The board shows this move, or a variation from it. */
  readonly shown: boolean;
}

export interface MarkingView {
  readonly point: Point;
  readonly options: ReadonlyArray<MarkOption>;
  /** The point has a mark: offer to take it off (mark with kind null). */
  readonly canRemove: boolean;
}

export interface MarkOption {
  readonly kind: MarkKind;
  /** "Triangle", "Letter"…, for screen readers. */
  readonly label: string;
  /** The point has this kind of mark now. */
  readonly on: boolean;
}

/**
 * The review as a vertical tree: a row per move from the start (row 0) down, the game in column 0,
 * each variation in a column to the right. Every node of the review is in it.
 */
export interface TreeView {
  readonly title: string;
  /** "3 variations · you’re at 40 + 2" */
  readonly subtitle: string;
  readonly rows: number;
  readonly columns: number;
  readonly nodes: ReadonlyArray<TreeNode>;
}

export interface TreeNode {
  readonly id: number;
  readonly row: number;
  readonly column: number;
  /** The node above it in the tree; null for the start. */
  readonly parent: number | null;
  /** Who played it; null for the start. */
  readonly color: Color | null;
  /** A tried move's number from where its variation left the game, as on the board: "2"; '' for the game's moves. */
  readonly number: string;
  /** "Start", "Move 40", "40 + 2" */
  readonly label: string;
  /** One of the game's own moves (its row is a tap target too). */
  readonly trunk: boolean;
  readonly hasNote: boolean;
  /** "!?" and so on, or ''. */
  readonly rating: string;
  readonly hasMarks: boolean;
  /** The board shows this move. */
  readonly current: boolean;
  /** On the way from the start to the shown move. */
  readonly onPath: boolean;
}

export interface ReviewDownload {
  /** Anything added: "With your review" can be chosen. */
  readonly enabled: boolean;
  /** "2 variations, 3 notes, 1 mark", or "Nothing added yet". */
  readonly summary: string;
  /** The file name: "<id>-<moves>-<white>-<black>-review.sgf". */
  readonly fileName: string;
}

/**
 * The players' chat: a button with how many messages are new, opening a sheet with the
 * conversation, grouped by the move each message was said at, and a field to write in.
 */
export interface GameChat {
  /** Messages from my opponent since the chat was last open, for a badge on the button. */
  readonly unread: number;
  /** The sheet is showing: opened with open-chat, closed with close-chat. */
  readonly open: boolean;
  /** "Chat with hoshimi" */
  readonly title: string;
  readonly moves: ReadonlyArray<ChatMove>;
  /** What to say while there are no messages yet; '' once there are. */
  readonly empty: string;
  /** While the board shows an earlier move, what a new message will be about: "About move 23"; else ''. */
  readonly about: string;
  readonly canSend: boolean;
  /** For the empty field: "Message hoshimi", or why nothing can be sent now. */
  readonly placeholder: string;
}

/** The messages said at one move, under a heading that shows that move on the board (show-move). */
export interface ChatMove {
  readonly move: number;
  /** "Move 38 · 3 Dec", "Before the first move · 1 Dec" */
  readonly label: string;
  /** The board shows this move. */
  readonly shown: boolean;
  readonly messages: ReadonlyArray<ChatLine>;
}

export interface ChatLine {
  readonly id: string;
  readonly text: string;
  readonly mine: boolean;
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
  /** In a review: the shown move's marks, and the numbers of the moves tried in a variation. */
  readonly marks: ReadonlyArray<BoardMark>;
  /** In a review, at a branch: where the lines go next, as faint lettered stones. */
  readonly next: ReadonlyArray<NextMove>;
}

/** A way the line can go from the shown move, drawn as a faint stone with its letter. */
export interface NextMove extends Stone {
  readonly letter: string;
  /** The line › takes: ringed. */
  readonly main: boolean;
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
  | { readonly type: 'show-move'; readonly move: number }
  | { readonly type: 'open-chat' }
  | { readonly type: 'close-chat' }
  /** Says this in the chat, about the move the board shows. */
  | { readonly type: 'send-chat'; readonly text: string }
  // In a review (a finished game):
  /** A point held down: offers marks for it (marking). */
  | { readonly type: 'hold'; readonly point: Point }
  /** Puts a mark on the point of the shown move, or takes it off (null); closes the marks popup. */
  | { readonly type: 'mark'; readonly point: Point; readonly kind: MarkKind | null }
  /** Closes the marks popup without a change. */
  | { readonly type: 'close-marks' }
  /** Moves along the shown line: ±1, ±10. Forward follows the line's first moves; back, the way it came. */
  | { readonly type: 'step'; readonly by: number }
  /** Shows a move of the review, by its tree id. */
  | { readonly type: 'show-node'; readonly node: number }
  /** Switches to another line of the switcher, the same number of moves in (or to that line's end). */
  | { readonly type: 'switch-line'; readonly line: number }
  /** Back to the game, at the move the variation left from. */
  | { readonly type: 'leave-variation' }
  /** Sets the shown move's note and rating; an empty note and null take them off. */
  | { readonly type: 'save-note'; readonly text: string; readonly rating: Rating | null }
  /** Deletes a tried move and every move after it. */
  | { readonly type: 'delete-node'; readonly node: number }
  | { readonly type: 'undo' }
  | { readonly type: 'open-tree' }
  | { readonly type: 'close-tree' };

// ─── New game: open challenges to accept ────────────────────────────────────────────────────────

export interface NewGameView {
  /** True until OGS has sent the open challenges. */
  readonly loading: boolean;
  /** Something to tell the person: no challenges, or why accepting failed. */
  readonly message: string;
  /** Over saved data rather than live: "Offline · updated 10:42" for a line under the top bar; '' while live. */
  readonly offline: string;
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

// ─── Profile ─────────────────────────────────────────────────────────────────────────────────────

/**
 * A player's profile: who they are, their rating over time, and their rated games summed up in
 * charts. Every number and position in it is ready to draw: chart positions run from 0 to 1 across
 * (and up) the chart. The cards are null until there's something to show; while the profile first
 * loads, `loading` is true and the cards null, so a renderer shows their shape.
 */
export interface ProfileView {
  /** Fetching from OGS, the first time or to check what's shown is current. */
  readonly loading: boolean;
  /** What went wrong, when there's nothing to show; '' otherwise. A failed check behind a shown profile says nothing. */
  readonly message: string;
  /** Over saved data rather than live: "Offline · updated 10:42" for a line under the top bar; '' while live. */
  readonly offline: string;
  readonly header: ProfileHeader | null;
  readonly rating: RatingCard | null;
  /** Null when the player has no finished games. */
  readonly results: ResultsCard | null;
  /** Null when the player has no rated games. */
  readonly opponents: OpponentsCard | null;
  readonly calendar: CalendarCard | null;
}

export interface ProfileHeader {
  readonly name: string;
  /** Their country's flag as an emoji, or ''. */
  readonly flag: string;
  readonly avatar: string | null;
}

export interface RatingCard {
  /** "7k · 1612 ± 64", or "12k? · 1500 ± 350" while the rating is provisional. */
  readonly title: string;
  /** The change over the chosen range: "+86 in 3 months", "−12 in a month", "No rated games in a month". */
  readonly change: string;
  /** Whether the change is a gain (shown as a win), a loss, or neither. */
  readonly trend: 'up' | 'down' | 'flat';
  /** 1M, 3M, 1Y, All: exactly one is on. Choosing one is a 'range' intent. */
  readonly ranges: ReadonlyArray<FilterChip>;
  /** The rating over the range, oldest first, the last point now. */
  readonly points: ReadonlyArray<ChartPoint>;
}

/** A point on the rating chart: x from 0 (the range's start) to 1 (now); y, low and high from 0 (bottom) to 1 (top). */
export interface ChartPoint {
  readonly x: number;
  /** The rating. */
  readonly y: number;
  /** The rating less and plus its deviation, for a band around the line. */
  readonly low: number;
  readonly high: number;
}

export interface ResultsCard {
  /** "414 games" */
  readonly title: string;
  /** "290 rated · 124 unrated" */
  readonly detail: string;
  /** Null when no game was rated. */
  readonly rated: RatedResults | null;
}

export interface RatedResults {
  /** "56%" */
  readonly winRate: string;
  /** "of rated games won" */
  readonly winRateLabel: string;
  /** "162 won" */
  readonly won: string;
  /** "128 lost" */
  readonly lost: string;
  /** Of a 10×10 grid of squares, how many are wins, then losses; any left over are draws. */
  readonly wonSquares: number;
  readonly lostSquares: number;
  /** "With each colour" */
  readonly coloursTitle: string;
  /** "black 61% · white 51%" */
  readonly coloursDetail: string;
  /** Black, then white: losses to the left of the stone, wins to the right. */
  readonly colours: ReadonlyArray<ColourResults>;
  /** "How games end" */
  readonly endingsTitle: string;
  /** Resign, Pass, Time: a ring each. */
  readonly endings: ReadonlyArray<EndingResults>;
}

export interface ColourResults {
  readonly color: Color;
  /** "88", "57" */
  readonly won: string;
  readonly lost: string;
  /** Bar lengths, from 0 to 1 of the room on that side, on one scale for both rows. */
  readonly wonLength: number;
  readonly lostLength: number;
}

export interface EndingResults {
  /** "Resign", "Pass" (counted after both passed), "Time" */
  readonly label: string;
  /** The games that ended this way: "177" */
  readonly count: string;
  /** How much of the ring is wins, then losses, from 0 to 1; both 0 when there are none. */
  readonly wonShare: number;
  readonly lostShare: number;
}

/** Who the player plays: opponents by rank, as bars of how many games, and each game as a dot. */
export interface OpponentsCard {
  readonly title: string;
  /** "by rank" */
  readonly detail: string;
  /** Rank buckets, weakest first, across the chart's width. */
  readonly buckets: ReadonlyArray<RankBucket>;
  /** Where the player's own rank falls, from 0 to 1 across, and its label: "you · 7k". */
  readonly you: { readonly x: number; readonly label: string };
  /** Recent rated games, each at its opponent's rank. */
  readonly dots: ReadonlyArray<GameDot>;
  readonly weaker: string;
  readonly stronger: string;
  /** The legend's three parts: "won above the line", "lost below", "bars: games at each rank". */
  readonly legendWon: string;
  readonly legendLost: string;
  readonly legendBars: string;
}

export interface RankBucket {
  /** "12k" */
  readonly label: string;
  /** The bar's height, from 0 to 1 of the tallest. */
  readonly height: number;
}

/** A game: x from 0 to 1 across; y from 0 to 1 away from the line, upwards for a win and downwards for a loss. */
export interface GameDot {
  readonly x: number;
  readonly y: number;
  readonly won: boolean;
}

/** A calendar of the past year: a column per week, Sunday at the top, a square per day. */
export interface CalendarCard {
  /** "This year" */
  readonly title: string;
  /** "84 rated games · busiest in August" */
  readonly detail: string;
  /** Week by week, oldest first, seven days each: -1 for a day still to come, else 0 (no games) to 3 (most). */
  readonly days: ReadonlyArray<number>;
  /** "Dec 2025", "Dec 2026": under the first and last weeks. */
  readonly start: string;
  readonly end: string;
}

export type ProfileIntent = { readonly type: 'range'; readonly range: string } | { readonly type: 'refresh' };
