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
  /** The board's shape, width over height, so the WebView can fit it with no margin. */
  boardAspect(ratio: number): void;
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

/**
 * Goban 0.1.1's board frame, in its own units (classic.mjs and plate-layout.mjs; the realistic top
 * view frames the board the same way, its grid's top and bottom lines where classic's are). Goban
 * leaves a margin around the wood for coordinates and the shadow; on a phone the board needs that
 * room more, so the page draws the frame larger than the WebView and the WebView clips the margin.
 * Not Goban's public API: check these after upgrading Goban.
 */
const FRAME = { width: 1432, height: 1448, gridCenterX: 716, gridCenterY: 714.67 };

/** Where the grid's outer lines and the wood's edges are, in frame units from the grid's centre. */
interface BoardGeometry {
  readonly grid: { readonly halfWidth: number; readonly halfHeight: number };
  readonly wood: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
}

const GRID_HALF = 604.48; // classic.mjs: 9 grid steps of 67.16
const GEOMETRY: Record<BoardLook['style'], BoardGeometry> = {
  // The photographed slab, 56 units inside the frame; its front edge makes the bottom deeper.
  classic: { grid: { halfWidth: GRID_HALF, halfHeight: GRID_HALF }, wood: { left: 660, right: 660, top: 658.67, bottom: 677.33 } },
  // A real board's proportions (realistic.mjs, realistic-shaders.mjs): grid steps of 2.2 cm
  // across and 2.37 cm down, wood 21.2 cm across and 22.75 cm down from the centre.
  realistic: {
    grid: { halfWidth: GRID_HALF * (2.2 / 2.37), halfHeight: GRID_HALF },
    wood: { left: 600.8, right: 600.8, top: 644.7, bottom: 644.7 },
  },
};

/**
 * Sizes the board's container so the wood just reaches the WebView's edges, or, where stones on
 * the edge lines reach further (9×9), so they do. Returns the shape that leaves no margin: width
 * over height, for the native UI to give the WebView.
 */
function frameBoard(container: HTMLElement, style: BoardLook['style'], size: number): number {
  const { grid, wood } = GEOMETRY[style];
  // A stone on an edge line reaches half a grid step past it.
  const stoneX = grid.halfWidth * (1 + 1 / (size - 1));
  const stoneY = grid.halfHeight * (1 + 1 / (size - 1));
  const left = Math.max(wood.left, stoneX);
  const right = Math.max(wood.right, stoneX);
  const top = Math.max(wood.top, stoneY);
  const bottom = Math.max(wood.bottom, stoneY);
  const unit = 100 / (left + right); // vw per frame unit: the shown width fills the WebView
  container.style.width = `${FRAME.width * unit}vw`;
  container.style.height = `${FRAME.height * unit}vw`;
  container.style.marginLeft = `${-(FRAME.gridCenterX - left) * unit}vw`;
  container.style.marginTop = `${-(FRAME.gridCenterY - top) * unit}vw`;
  return (left + right) / (top + bottom);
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
      const look = boardLook(lookJson);
      frame(look.style, framed.size);
      const board = gobanBoard(boardContainer, look, `Game ${gameId}`, intent => screen.dispatch(intent));
      const stop = screen.subscribe(view => {
        if (view.record) {
          frame(framed.style, view.record.size);
        }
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
      const look = boardLook(lookJson);
      frame(look.style, framed.size);
      game?.board.restyle(look);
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
