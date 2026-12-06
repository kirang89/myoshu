import cloudflare from '@cloudflare/oxlint-config';

// The same rules as Goban (../goban/oxlint.config.mjs): @cloudflare/oxlint-config (which builds on
// @nkzw/oxlint-config), pinned in package.json, with every rule on. Where code breaks a rule on
// purpose, the line says why with an oxlint-disable-next-line comment. The type-aware typescript/*
// rules stay off (typeAware: false), as in Goban: `npm run typecheck` runs tsc instead.
/** @type {import('oxlint').OxlintConfig} */
export default {
  extends: [cloudflare],
  env: { browser: true, es2024: true },
  ignorePatterns: ['**/node_modules/**', 'android/**', 'dist/**'],
  options: { typeAware: false },
  rules: {},
  overrides: [
    {
      files: ['web/test/**', 'vite.config.ts'],
      env: { node: true },
    },
  ],
};
