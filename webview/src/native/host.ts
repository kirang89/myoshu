// The page inside the Android app. It runs the core's screens for the native UI, which draws
// everything but the board: views go out to Kotlin as JSON (KimyouNative.showGames/showGame), and
// intents and commands come back through window.kimyou. The page itself draws only the board.
//
// Kotlin's side of this is android/app/src/main/java/kimyou/core/CoreHost.kt; the two change together.
import { createAccount, openGameScreen, openGamesScreen } from '@core';
import type { GameIntent, GameScreen, GameView, GamesIntent, GamesScreen, Platform } from '@core';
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
  /** The page is ready for commands. */
  ready(): void;
  showGames(viewJson: string): void;
  showGame(viewJson: string): void;
}

/** What Kotlin can ask of the page. Arguments that aren't numbers arrive as JSON text. */
export interface HostCommands {
  openGames(): void;
  closeGames(): void;
  gamesIntent(intentJson: string): void;
  openGame(gameId: number, lookJson: string): void;
  closeGame(): void;
  gameIntent(intentJson: string): void;
  restyle(lookJson: string): void;
  /** The token changed (signed in or out): the next connection uses the new one. */
  reconnect(): void;
}

declare global {
  interface Window {
    KimyouNative?: NativeBridge;
    kimyou?: HostCommands;
  }
}

export function startNativeHost(bridge: NativeBridge, boardContainer: HTMLElement): void {
  const platform: Platform = {
    readToken: () => bridge.getToken(),
    tokenRefused: () => bridge.tokenRefused(),
    deviceId: () => bridge.deviceId(),
    appVersion: () => bridge.appVersion(),
  };
  const account = createAccount(platform);
  let games: { screen: GamesScreen; stop: () => void } | null = null;
  let game: { screen: GameScreen; board: GobanBoard; stop: () => void } | null = null;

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

  window.kimyou = {
    openGames() {
      closeGames();
      const screen = openGamesScreen(account);
      games = { screen, stop: screen.subscribe(view => bridge.showGames(JSON.stringify(view))) };
    },
    closeGames,
    gamesIntent(intentJson) {
      games?.screen.dispatch(JSON.parse(intentJson) as GamesIntent);
    },
    openGame(gameId, lookJson) {
      closeGame();
      const screen = openGameScreen(account, gameId);
      const board = gobanBoard(boardContainer, boardLook(lookJson), `Game ${gameId}`, intent => screen.dispatch(intent));
      const stop = screen.subscribe(view => {
        board.show(view);
        bridge.showGame(JSON.stringify(forNative(view)));
      });
      game = { screen, board, stop };
    },
    closeGame,
    gameIntent(intentJson) {
      game?.screen.dispatch(JSON.parse(intentJson) as GameIntent);
    },
    restyle(lookJson) {
      // Asking for 'transparent' again makes Goban read the page's colours again.
      game?.board.restyle(boardLook(lookJson));
    },
    reconnect() {
      closeGames();
      closeGame();
      account.reconnect();
    },
  };
  bridge.ready();
}

/**
 * The game view without what only the board needs (the record and the position), which the page
 * draws itself. A record can be thousands of characters, and the view goes out once a second
 * while a clock runs.
 */
function forNative(view: GameView): Omit<GameView, 'record' | 'board'> & { loaded: boolean } {
  return {
    gameId: view.gameId,
    players: view.players,
    myColor: view.myColor,
    navigation: view.navigation,
    message: view.message,
    actions: view.actions,
    loaded: view.board !== null,
  };
}
