// The core's public surface: everything a renderer needs, and nothing about OGS's formats or the
// socket. Renderers import from here only.
export { createAccount } from './account.ts';
export type { Account } from './account.ts';
export type { Platform } from './platform.ts';
export { SignInError } from './ogs/connection.ts';
export { openGamesScreen } from './screens/games-screen.ts';
export type { GamesScreen } from './screens/games-screen.ts';
export { openGameScreen } from './screens/game-screen.ts';
export type { GameScreen } from './screens/game-screen.ts';
export type * from './screens/views.ts';
export type { Color, GameRecord, Point, Stone } from './game/game-record.ts';
// For renderers that draw with Goban: the record as a Goban game value.
export { gobanGameOf } from './game/rules.ts';
