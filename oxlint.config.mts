import cloudflare from '@cloudflare/oxlint-config';

// The same rules as Goban (../goban/oxlint.config.mts): @cloudflare/oxlint-config (which builds on
// @nkzw/oxlint-config), pinned in package.json, with every rule on. Where code breaks a rule on
// purpose, the line says why with an oxlint-disable-next-line comment. The type-aware typescript/*
// rules stay off (typeAware: false), as in Goban: `just typecheck` runs tsc instead.
//
// On top of those, import rules keep the layers apart (see CLAUDE.md, Enforced boundaries):
// - Goban's game functions are used only in core/src/game/rules.ts, and OGS's socket only in
//   core/src/ogs/connection.ts, so each dependency sits behind one module.
// - The WebView reaches the core only through '@core' (core/src/index.ts). Inside it, the board
//   (webview/src/board/) is shared by the Android host page (native/) and the desktop dev
//   renderer (dev/), and native/ never loads dev/.

const gobanOnlyInRules = { name: '@kiranpg/goban', message: 'Goban is used through core/src/game/rules.ts.' };
const socketOnlyInConnection = { name: 'goban-engine', message: "OGS's socket is used through core/src/ogs/connection.ts." };

/** @type {import('oxlint').OxlintConfig} */
export default {
  extends: [cloudflare],
  env: { browser: true, es2024: true },
  ignorePatterns: ['**/node_modules/**', 'android/**', 'dist/**'],
  options: { typeAware: false },
  rules: {},
  overrides: [
    {
      // Command-line tools (just login) talk to the person running them.
      files: ['tools/**'],
      rules: { 'no-console': 'off' },
    },
    {
      // myoshu.kirang.in's server (just deploy-oauth) runs in Node and logs that it started.
      files: ['oauth/**'],
      env: { browser: false, node: true },
      rules: { 'no-console': 'off' },
    },
    {
      files: ['core/src/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [gobanOnlyInRules, socketOnlyInConnection],
            patterns: [{ group: ['**/webview/**'], message: 'The core knows nothing about renderers.' }],
          },
        ],
      },
    },
    {
      files: ['core/src/game/rules.ts'],
      rules: { 'no-restricted-imports': ['error', { paths: [socketOnlyInConnection] }] },
    },
    {
      files: ['core/src/ogs/connection.ts'],
      rules: { 'no-restricted-imports': ['error', { paths: [gobanOnlyInRules] }] },
    },
    {
      files: ['webview/src/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [socketOnlyInConnection],
            patterns: [{ group: ['**/core/**'], message: "Import the core through '@core'." }],
          },
        ],
      },
    },
    {
      // The board is shared by both renderers, so it knows neither.
      files: ['webview/src/board/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [socketOnlyInConnection],
            patterns: [
              { group: ['**/core/**'], message: "Import the core through '@core'." },
              { group: ['**/native/**', '**/dev/**'], message: 'The board is shared by both renderers and knows neither.' },
            ],
          },
        ],
      },
    },
    {
      // The page in the Android app never loads the dev renderer.
      files: ['webview/src/native/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [socketOnlyInConnection],
            patterns: [
              { group: ['**/core/**'], message: "Import the core through '@core'." },
              { group: ['**/dev/**'], message: 'The dev renderer is for desktop browsers only.' },
            ],
          },
        ],
      },
    },
    {
      // Tests and property tests run in Node, and check the core against Goban directly.
      files: ['core/test/**', 'core/props/**', 'vite.config.ts'],
      env: { node: true },
    },
  ],
};
