# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Kimyou is an Android client for playing games on OGS (online-go.com). Game logic, the OGS connection and every screen's state live in a renderer-free TypeScript core; the screens are native Jetpack Compose; only the board is drawn by Goban (`@kiranpg/goban`) inside a WebView. README.md has setup, OGS OAuth setup and an architecture diagram.

## Commands

Recipes are in the `justfile` (`just` lists them). Node 24 runs the TypeScript directly (type stripping), so there is no build step for tests, and imports use `.ts` extensions.

```sh
just lint           # oxlint (TS) + ktlint and detekt (Kotlin); this is the pre-commit hook
just typecheck      # tsc -p core (no DOM types) && tsc -p webview
just test           # core tests in Node + Android unit tests on the JVM
just props [runs]   # fast-check property tests, 200 runs by default
just lint-android   # Android Lint via Gradle (slow, not in the hook)
just check          # all of the above
just format-kotlin  # ktlint --format
just dev            # core + plain web UI at http://localhost:5173/ (paste a token in Settings)
just apk / install / login / logs   # debug APK, install on device, sign in via adb, logcat
```

Single tests:

```sh
node --test core/test/rules.test.ts
node --test --test-name-pattern="Submit sends it" core/test/game-screen.test.ts
KIMYOU_PROPERTY_RUNS=5000 node --test core/props/clock.props.ts
cd android && ./gradlew testDebugUnitTest --tests 'kimyou.turns.TurnTrackerTest'
```

Property-test failures print the seed and path that reproduce them.

## Architecture

**Core (`core/src/`, no DOM).** Each screen (`screens/games-screen.ts`, `screens/game-screen.ts`) is a `Screen<View, Intent>`: it emits *views* (plain JSON saying exactly what to show, including which buttons exist, their labels and whether to confirm first) and takes *intents* (tap a point, press Submit, show move N). `screens/views.ts` is the entire contract between core and any renderer. Renderers decide nothing about the game. The core reaches the outside world only through the `Platform` interface (`platform.ts`): read the token, report it refused, device id, app version. The host owns sign-in and token renewal; the core only reads the token.

**WebView (`webview/src/`).** `native/` is the page loaded in the Android app, which bridges intents/views to Kotlin and draws only the board. `dev/` is a desktop web UI over the same core for `just dev`. `board/` is shared by both. Vite builds it; the Android Gradle build runs `npm run build` into generated assets served at `https://appassets.androidplatform.net/assets/web/`.

**Android (`android/app/src/main/java/kimyou/`).** One WebView runs the core for the app's lifetime, owned by `core/CoreHost.kt`, with views decoded into Kotlin types in `core/CoreViews.kt`. Packages depend one way, towards `account` and `core`:
- `account`: OGS OAuth (PKCE), token storage, renewal, revocation. Exactly one per process, because OGS rotates the refresh token on every renewal and both the app and the background check renew.
- `signin`, `games`, `game`, `settings`: screens, each taking state plus an actions interface and knowing nothing of the others.
- `turns`: the 15-minute WorkManager turn check and notifications. `ogs`: the two REST calls Kotlin makes itself.
- `design`: theme (Material 3 Expressive, dynamic colour off on purpose to keep the warm palette) and shared pieces.
- `app`: the activity, Navigation 3 back stack, and keeping core, turn check and screens in step with sign-in state.

**Enforced boundaries** (`oxlint.config.mts`, `core/tsconfig.json`): the core has no DOM types and never imports `webview/`; Goban's game functions are imported only in `core/src/game/rules.ts`; OGS's socket (`goban-engine`) only in `core/src/ogs/connection.ts`; WebView code imports the core only via `@core` (`core/src/index.ts`); `board/` imports neither `native/` nor `dev/`; `native/` never loads `dev/`. Respect these rather than disabling the rule; where a lint rule is broken on purpose, an `oxlint-disable-next-line` comment says why.

**Tests.** Core tests use `node:test` against a fake OGS server (`core/test/support/fake-ogs.ts`). Property tests (`core/props/`) play random sessions against a fake server that validates every move with Goban, checking that views follow the rules and the client never sends anything the server would refuse; a guard test fails if random sessions stop reaching scoring. Android unit tests run on the JVM, no device needed.

## Device testing

- adb is `/opt/homebrew/share/android-commandlinetools/platform-tools/adb` (the justfile's `adb`). The app is `in.kirang.kimyou/kimyou.app.MainActivity`; the emulator is `emulator-5554` (1080×2400). With a phone connected too, adb and Gradle need `ANDROID_SERIAL=<serial>`.
- The signed-in account plays real games: never press Submit, Pass or Resign. Tapping a point and then Cancel is safe.
- If testing changes the theme or board style, put it back afterwards (the user uses Dark and Realistic).
- Read the screen as text (a uiautomator dump) first; take a screenshot only to judge how something looks, and crop it to the part that matters with `sips` (python3 here has no PIL).
- The board's page can be inspected over adb: forward `localabstract:webview_devtools_remote_<pid>` and use the DevTools protocol (`Runtime.evaluate`).

## Conventions

- Run `just format-kotlin` before `just lint`, and `just check` before committing. The pre-commit hook runs `just lint` again and prints its output: commit with `git commit -q` and ignore it.
- `webview/src/native/host.ts` (`FRAME`, `GEOMETRY`) copies board measurements from Goban 0.1.1's renderers to crop Goban's margin. Re-check them after upgrading Goban rather than searching Goban's source again.
- Screen text: don't add status messages for what the layout already shows (whose turn, which buttons apply). The board should lead.

- Commit to `main`, one change per commit; the message says what changed and why, in plain imperative English (see `git log`).
- Only square 9×9, 13×13 and 19×19 games are playable (the sizes Goban draws); others list but open with an explanatory message.
- The OGS client ID is per developer and lives in `~/.gradle/gradle.properties` as `kimyou.ogsClientId`, not in the repo. In-app sign-in (Auth Tab) is written but disabled pending an App Link; debug builds sign in with `just login`.
