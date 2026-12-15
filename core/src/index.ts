// The core's public surface: everything a renderer needs, and nothing about OGS's formats or the
// socket. Renderers import from here only.
export { createAccount } from './account.ts';
export type { Account } from './account.ts';
export type { Platform } from './platform.ts';
export { OGS_SERVER, SignInError } from './ogs/connection.ts';
export { openGamesScreen } from './screens/games-screen.ts';
export type { GamesScreen } from './screens/games-screen.ts';
export { openGameScreen } from './screens/game-screen.ts';
export type { GameScreen } from './screens/game-screen.ts';
export { openNewGameScreen } from './screens/new-game-screen.ts';
export type { NewGameScreen } from './screens/new-game-screen.ts';
export { openPastGamesScreen } from './screens/past-games-screen.ts';
export type { PastGamesScreen } from './screens/past-games-screen.ts';
export { openCreateChallengeScreen } from './screens/create-challenge-screen.ts';
export type { CreateChallengeScreen, FormMemory } from './screens/create-challenge-screen.ts';
export { createProfiles, openProfileScreen } from './screens/profile-screen.ts';
export type { ProfileScreen, Profiles } from './screens/profile-screen.ts';
export type * from './screens/views.ts';
export type { Color, GameRecord, Point, Stone } from './game/game-record.ts';
// For renderers that draw with Goban: the record as a Goban game value.
export { gameSgf, gobanGameOf, withPlayed } from './game/rules.ts';
export { recordUpTo } from './game/game-record.ts';
