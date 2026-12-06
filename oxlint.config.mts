import cloudflare from '@cloudflare/oxlint-config';

// The same rules as Goban (../goban/oxlint.config.mts): @cloudflare/oxlint-config (which builds on
// @nkzw/oxlint-config), pinned in package.json, with every rule on. Where code breaks a rule on
// purpose, the line says why with an oxlint-disable-next-line comment. The type-aware typescript/*
// rules stay off (typeAware: false), as in Goban: `just typecheck` runs tsc instead.
//
// On top of those, import rules keep the layers apart (see README.md, Architecture):
// - Goban's game functions are used only in core/src/game/rules.ts, and OGS's socket only in
//   core/src/ogs/connection.ts, so each dependency sits behind one module.
// - The WebView renderer reaches the core only through '@core' (core/src/index.ts).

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
      // Tests and property tests run in Node, and check the core against Goban directly.
      files: ['core/test/**', 'core/props/**', 'vite.config.ts'],
      env: { node: true },
    },
  ],
};
