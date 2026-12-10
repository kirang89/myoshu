// The page inside the Android app. It runs the core's screens for the native UI, which draws
// everything but the board: views go out to Kotlin as JSON (KimyouNative.showGames, showGame…), and
// intents and commands come back through window.kimyou. The page itself draws only the board.
//
// Kotlin's side of this is android/app/src/main/java/kimyou/core/CoreHost.kt; the two change together.
import { createAccount, createProfiles, openCreateChallengeScreen, openGameScreen, openGamesScreen, openNewGameScreen, openPastGamesScreen, openProfileScreen } from '@core';
import type {
  CreateChallengeIntent,
  CreateChallengeScreen,
  FormMemory,
  GameIntent,
  GameScreen,
  GameView,
  GamesIntent,
  GamesScreen,
  NewGameIntent,
  NewGameScreen,
  PastGamesIntent,
  PastGamesScreen,
  Platform,
  Point,
  ProfileIntent,
  Profiles,
  ProfileScreen,
  Screen,
} from '@core';
import { FRAME, gridOffset, shownExtent } from '../board/frame.ts';
import { gobanBoard } from '../board/goban-board.ts';
import type { BoardLook, GobanBoard } from '../board/goban-board.ts';

/** How Kotlin asks for the board to look (CoreJson.look): Goban's style, and whether the app is dark. */
interface NativeLook {
  readonly style: BoardLook['style'];
  readonly dark: boolean;
}

/**
 * The board is drawn over the app's own surface, so the page is transparent. Goban then takes the
 * ink for its marks from the page's color-scheme, which follows the app's theme. No coordinates:
 * on a phone the board needs the room more.
 */
function boardLook(lookJson: string): BoardLook {
  const look = JSON.parse(lookJson) as NativeLook;
  document.documentElement.style.colorScheme = look.dark ? 'dark' : 'light';
  return { style: look.style, background: 'transparent', coordinates: false };
}

/** window.KimyouNative: Kotlin's methods, which take and return strings and numbers only. */
export interface NativeBridge {
  getToken(): string;
  tokenRefused(): void;
  deviceId(): string;
  appVersion(): string;
  /** Where OGS is: online-go.com, or the fake OGS a debug build was pointed at. */
  ogsServer(): string;
  /** The page is ready for commands. */
  ready(): void;
  /** The board's shape, width over height, so the WebView can fit it with no margin. */
  boardAspect(ratio: number): void;
  /** The open game's board is on screen. */
  boardDrawn(gameId: number): void;
  showGames(viewJson: string): void;
  showGame(viewJson: string): void;
  showNewGame(viewJson: string): void;
  showCreateChallenge(viewJson: string): void;
  showPastGames(viewJson: string): void;
  showProfile(viewJson: string): void;
}

/** window.KimyouRecords: the core's records (Platform.loadRecord), kept by Kotlin in the app's files. */
export interface NativeRecords {
  /** The record saved under the key; null (or undefined, as some WebViews give a null string) if there's none. */
  loadRecord(key: string): string | null | undefined;
  /** Writes a record, on disk before it returns; false if it couldn't. */
  saveRecord(key: string, text: string): boolean;
}

/** What Kotlin can ask of the page. Arguments that aren't numbers arrive as JSON text. */
export interface HostCommands {
  openGames(): void;
  closeGames(): void;
  gamesIntent(intentJson: string): void;
  openGame(gameId: number, lookJson: string): void;
  closeGame(): void;
  gameIntent(intentJson: string): void;
  /** The open game's review as an SGF file, built by the core; null when there's none (a game in play). */
  reviewSgf(): string | null;
  openNewGame(): void;
  closeNewGame(): void;
  newGameIntent(intentJson: string): void;
  openCreateChallenge(): void;
  closeCreateChallenge(): void;
  createChallengeIntent(intentJson: string): void;
  openPastGames(): void;
  closePastGames(): void;
  pastGamesIntent(intentJson: string): void;
  openProfile(): void;
  closeProfile(): void;
  profileIntent(intentJson: string): void;
  restyle(lookJson: string): void;
  /** The device's network went, or came back: screens show what they saved, or ask OGS again. */
  network(online: boolean): void;
  /** The token changed (signed in or out): the next connection uses the new one. */
  reconnect(): void;
}

declare global {
  interface Window {
    KimyouNative?: NativeBridge;
    KimyouRecords?: NativeRecords;
    kimyou?: HostCommands;
  }
}

/**
 * Sizes the board's container so the wood just reaches the WebView's edges, or, where stones on
 * the edge lines reach further (9×9), so they do: Goban leaves a margin around the wood for
 * coordinates and the shadow, and on a phone the board needs that room more, so the page draws
 * the frame larger than the WebView and the WebView clips the margin. Returns the shape that
 * leaves no margin: width over height, for the native UI to give the WebView.
 */
function frameBoard(container: HTMLElement, style: BoardLook['style'], size: number): number {
  const { left, right, top, bottom } = shownExtent(style, size);
  const unit = 100 / (left + right); // vw per frame unit: the shown width fills the WebView
  container.style.width = `${FRAME.width * unit}vw`;
  container.style.height = `${FRAME.height * unit}vw`;
  container.style.marginLeft = `${-(FRAME.gridCenterX - left) * unit}vw`;
  container.style.marginTop = `${-(FRAME.gridCenterY - top) * unit}vw`;
  return (left + right) / (top + bottom);
}

/** A place in the WebView, as fractions of its width and height from its top left. */
interface Place {
  readonly x: number;
  readonly y: number;
}

/** Where a point is in the WebView, as fractions of its width and height (frameBoard's crop). */
function placeInView(style: BoardLook['style'], size: number, point: Point): Place {
  const { left, right, top, bottom } = shownExtent(style, size);
  const offset = gridOffset(style, size, point);
  return { x: (left + offset.x) / (left + right), y: (top + offset.y) / (top + bottom) };
}

/** The challenge form's last values, in the page's own storage, which lasts as long as the app's data. */
const challengeFormMemory: FormMemory = {
  load: () => localStorage.getItem('kimyou.challenge-form'),
  save: text => localStorage.setItem('kimyou.challenge-form', text),
};

/** A screen that sends its views to Kotlin as JSON, and how to stop it. */
interface Running<S> {
  readonly screen: S;
  readonly stop: () => void;
}

function run<V, I>(screen: Screen<V, I>, show: (json: string) => void): Running<Screen<V, I>> {
  const unsubscribe = screen.subscribe(view => show(JSON.stringify(view)));
  return {
    screen,
    stop() {
      unsubscribe();
      screen.close();
    },
  };
}

export function startNativeHost(bridge: NativeBridge, records: NativeRecords, boardContainer: HTMLElement): void {
  const platform: Platform = {
    readToken: () => bridge.getToken(),
    tokenRefused: () => bridge.tokenRefused(),
    deviceId: () => bridge.deviceId(),
    appVersion: () => bridge.appVersion(),
    ogsServer: () => bridge.ogsServer(),
    // The page's own storage lasts as long as the app's data, as the challenge form's memory does.
    loadStored: key => localStorage.getItem(key),
    saveStored: (key, text) => localStorage.setItem(key, text),
    removeStored: key => localStorage.removeItem(key),
    // Records go to Kotlin, which writes them to a file before answering. Chromium writes
    // localStorage to disk a few seconds later, so the app being stopped soon after loses it.
    loadRecord: key => records.loadRecord(key) ?? null,
    saveRecord: (key, text) => records.saveRecord(key, text),
  };
  const account = createAccount(platform);
  let profiles: Profiles = createProfiles(account, platform);
  let profile: Running<ProfileScreen> | null = null;
  let games: { screen: GamesScreen; stop: () => void } | null = null;
  let game: { screen: GameScreen; board: GobanBoard; stop: () => void } | null = null;
  let newGame: Running<NewGameScreen> | null = null;
  let createChallenge: Running<CreateChallengeScreen> | null = null;
  let pastGames: Running<PastGamesScreen> | null = null;
  let framed = { style: 'classic' as BoardLook['style'], size: 19 };

  function frame(style: BoardLook['style'], size: number): void {
    if (style !== framed.style || size !== framed.size || !boardContainer.style.width) {
      framed = { style, size };
      bridge.boardAspect(frameBoard(boardContainer, style, size));
    }
  }

  function closeGames(): void {
    games?.stop();
    games?.screen.close();
    games = null;
  }

  function closeGame(): void {
    game?.stop();
    game?.screen.close();
    game?.board.destroy();
    game = null;
    boardContainer.replaceChildren();
  }

  function closeNewGame(): void {
    newGame?.stop();
    newGame = null;
  }

  function closeCreateChallenge(): void {
    createChallenge?.stop();
    createChallenge = null;
  }

  function closeProfile(): void {
    profile?.stop();
    profile = null;
  }

  function closePastGames(): void {
    pastGames?.stop();
    pastGames = null;
  }

  window.kimyou = {
    openGames() {
      closeGames();
      const screen = openGamesScreen(account);
      games = {
        screen,
        stop: screen.subscribe(view => {
          bridge.showGames(JSON.stringify(view));
          // Signed in and the list is in: get my profile ready in the background.
          if (!view.loading && view.account) {
            profiles.warm();
          }
        }),
      };
    },
    closeGames,
    gamesIntent(intentJson) {
      games?.screen.dispatch(JSON.parse(intentJson) as GamesIntent);
    },
    openGame(gameId, lookJson) {
      closeGame();
      const screen = openGameScreen(account, gameId);
      const look = boardLook(lookJson);
      frame(look.style, framed.size);
      const board = gobanBoard(boardContainer, look, `Game ${gameId}`, intent => screen.dispatch(intent), { framed: true });
      const stop = screen.subscribe(view => {
        if (view.record) {
          frame(framed.style, view.record.size);
        }
        board.show(view);
        const marking = view.review?.marking;
        const markingAt = marking && view.record ? placeInView(framed.style, view.record.size, marking.point) : null;
        bridge.showGame(JSON.stringify(forNative(view, markingAt)));
      });
      game = { screen, board, stop };
      // The native screen waits for this to fade the game in, board and all, rather than showing
      // the rest first and the board popping in after.
      void board.drawn.then(() => {
        if (game?.board === board) {
          bridge.boardDrawn(gameId);
        }
      });
    },
    closeGame,
    gameIntent(intentJson) {
      game?.screen.dispatch(JSON.parse(intentJson) as GameIntent);
    },
    reviewSgf() {
      return game?.screen.reviewSgf() ?? null;
    },
    openNewGame() {
      closeNewGame();
      newGame = run(openNewGameScreen(account), json => bridge.showNewGame(json));
    },
    closeNewGame,
    newGameIntent(intentJson) {
      newGame?.screen.dispatch(JSON.parse(intentJson) as NewGameIntent);
    },
    openCreateChallenge() {
      closeCreateChallenge();
      createChallenge = run(openCreateChallengeScreen(account, challengeFormMemory), json => bridge.showCreateChallenge(json));
    },
    closeCreateChallenge,
    createChallengeIntent(intentJson) {
      createChallenge?.screen.dispatch(JSON.parse(intentJson) as CreateChallengeIntent);
    },
    openPastGames() {
      closePastGames();
      pastGames = run(openPastGamesScreen(account), json => bridge.showPastGames(json));
    },
    closePastGames,
    pastGamesIntent(intentJson) {
      pastGames?.screen.dispatch(JSON.parse(intentJson) as PastGamesIntent);
    },
    openProfile() {
      closeProfile();
      profile = run(openProfileScreen(account, profiles), json => bridge.showProfile(json));
    },
    closeProfile,
    profileIntent(intentJson) {
      profile?.screen.dispatch(JSON.parse(intentJson) as ProfileIntent);
    },
    restyle(lookJson) {
      // Asking for 'transparent' again makes Goban read the page's colours again.
      const look = boardLook(lookJson);
      frame(look.style, framed.size);
      game?.board.restyle(look);
    },
    network(online) {
      account.setOnline(online);
    },
    reconnect() {
      closeGames();
      closeGame();
      closeNewGame();
      closeCreateChallenge();
      closePastGames();
      closeProfile();
      // Another account's games end out of sight: start over. What's saved stays, by player.
      profiles.close();
      account.reconnect();
      profiles = createProfiles(account, platform);
    },
  };
  bridge.ready();
}

/**
 * The game view without what only the board needs (the record and the position), which the page
 * draws itself. A record can be thousands of characters, and the view goes out once a second
 * while a clock runs. With it, where a held point is in the WebView (fractions of its width and
 * height), for the marks popup to sit over it.
 */
function forNative(
  view: GameView,
  markingAt: Place | null,
): Omit<GameView, 'record' | 'board'> & { loaded: boolean; markingAt: Place | null } {
  return {
    gameId: view.gameId,
    players: view.players,
    myColor: view.myColor,
    navigation: view.navigation,
    message: view.message,
    offline: view.offline,
    actions: view.actions,
    result: view.result,
    chat: view.chat,
    review: view.review,
    loaded: view.board !== null,
    markingAt,
  };
}
