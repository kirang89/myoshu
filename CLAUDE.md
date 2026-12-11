# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Myoshu is an Android client for playing games on OGS (online-go.com). Game logic, the OGS connection and every screen's state live in a renderer-free TypeScript core; the screens are native Jetpack Compose; only the board is drawn by Goban (`@kiranpg/goban`) inside a WebView. README.md says what the app is and how to install it; CONTRIBUTING.md has setup, OGS OAuth setup, releases and an architecture diagram.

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
MYOSHU_PROPERTY_RUNS=5000 node --test core/props/clock.props.ts
cd android && ./gradlew testDebugUnitTest --tests 'myoshu.turns.TurnTrackerTest'
```

Property-test failures print the seed and path that reproduce them.

## Architecture

**Core (`core/src/`, no DOM).** Each screen (`screens/games-screen.ts`, `game-screen.ts`, `past-games-screen.ts`, `new-game-screen.ts`, `create-challenge-screen.ts`) is a `Screen<View, Intent>`: it emits *views* (plain JSON saying exactly what to show, including which buttons exist, their labels and whether to confirm first) and takes *intents* (tap a point, press Submit, show move N). `screens/views.ts` is the entire contract between core and any renderer. Renderers decide nothing about the game. The core reaches the outside world only through the `Platform` interface (`platform.ts`): read the token, report it refused, device id, app version, a cache (`loadStored`) and records (`loadRecord`, the person's own work such as reviews, which Kotlin writes to files in `core/RecordStore.kt`). The host owns sign-in and token renewal; the core only reads the token.

**WebView (`webview/src/`).** `native/` is the page loaded in the Android app, which bridges intents/views to Kotlin and draws only the board. `dev/` is a desktop web UI over the same core for `just dev`. `board/` is shared by both. Vite builds it; the Android Gradle build runs `npm run build` into generated assets served at `https://appassets.androidplatform.net/assets/web/`.

**Android (`android/app/src/main/java/myoshu/`).** One WebView runs the core for the app's lifetime, owned by `core/CoreHost.kt`, with views decoded into Kotlin types in `core/CoreViews.kt`. Packages depend one way, towards `account` and `core`:
- `account`: OGS OAuth (PKCE), token storage, renewal, revocation. Exactly one per process, because OGS rotates the refresh token on every renewal and both the app and the background check renew.
- `signin`, `games` (with Past games), `game` (also the review of a finished game), `challenges`, `settings`: screens, each taking state plus an actions interface and knowing nothing of the others. `challenges` is New game (accept an open challenge) and Create challenge, a form the core describes field by field.
- `turns`: the 15-minute WorkManager turn check and notifications. `ogs`: the REST calls Kotlin makes itself (who signed in, the turn check's games, a finished game's SGF).
- `design`: theme (Material 3 Expressive, dynamic colour off on purpose to keep the warm palette) and shared pieces.
- `app`: the activity, Navigation 3 back stack, and keeping core, turn check and screens in step with sign-in state.

**Enforced boundaries** (`oxlint.config.mts`, `core/tsconfig.json`): the core has no DOM types and never imports `webview/`; Goban's game functions are imported only in `core/src/game/rules.ts`; OGS's socket (`goban-engine`) only in `core/src/ogs/connection.ts`; WebView code imports the core only via `@core` (`core/src/index.ts`); `board/` imports neither `native/` nor `dev/`; `native/` never loads `dev/`. Respect these rather than disabling the rule; where a lint rule is broken on purpose, an `oxlint-disable-next-line` comment says why.

**Tests.** Core tests use `node:test` against a fake OGS connection (`core/test/support/fake-ogs.ts`); `core/test/fake-ogs-server.test.ts` runs the real connection over the network against the fake OGS server (`core/test/support/fake-ogs-server/`, which `just fake-ogs` also serves to the app). The OGS address comes from `Platform.ogsServer()`, and on Android from `ogs/OgsServer.kt` (debug builds can switch it; the fake gets its own `*-fake` prefs). Property tests (`core/props/`) play random sessions against a fake server that validates every move with Goban, checking that views follow the rules and the client never sends anything the server would refuse; a guard test fails if random sessions stop reaching scoring. Android unit tests run on the JVM, no device needed.

## Device testing

Drive the debug app with `just device <command>` (`tools/device.sh`; `just device` lists them) instead of raw adb:

```sh
just device relaunch              # restart the app, wait for the games list
just device open-game 2           # open the 2nd game, wait for its board
just device texts                 # what's on screen, as text with tap centres: read this before any screenshot
just device tap-text Cancel       # or tap-desc "Previous move" for icon buttons
just device wait-for "Move 76/77" # poll instead of sleeping
just device look dark realistic   # set theme and/or board without going through Settings
just device games busy            # a made-up games list (busy|mid|quiet), or live for the real one
just device shot /tmp/x.png 1080x760+0+1300   # screenshot, cropped (WxH+X+Y) to the part that matters
just device eval 'document.documentElement.style.colorScheme'   # JS in the board's WebView
```

- To play freely, use the fake OGS: `just fake-ogs` (run it in the background), then `just device fake`; `just device real` goes back to online-go.com afterwards. On the fake, Submit, Pass, Resign, Play and posting are all safe; the real account stays signed in separately. When the app makes a new OGS call, mirror it in `core/test/support/fake-ogs-server/` (the fake logs unmirrored calls, and `core/test/fake-ogs-server.test.ts` fails on them).

- adb is `/opt/homebrew/share/android-commandlinetools/platform-tools/adb` (the justfile's `adb`). The app is `in.kirang.myoshu/myoshu.app.MainActivity`; the emulator is `emulator-5554` (1080×2400; `just emulator` starts it). With a phone connected too, adb, Gradle and `just device` need `ANDROID_SERIAL=<serial>`.
- On online-go.com the signed-in account plays real games: never press Submit, Pass or Resign, accept a challenge (Play) or post one. Tapping a point and then Cancel is safe, and so is browsing New game and the form.
- If testing changes the look, put it back afterwards: `just device look dark realistic` (what the user uses).
- Take a screenshot only to judge how something looks, cropped; python3 here has no PIL (`shot` crops with ImageMagick's `magick`).

## Shell

- `ls` is aliased to `eza --icons=always` and prints nothing here: use `/bin/ls`.
- The shell is zsh: quote globs in arguments (`grep -r --include='*.ts'`), or an unmatched glob aborts the command.
- Run slow commands in the background rather than waiting on them: `just login` (waits for the browser sign-in), a first or clean Gradle build, and `just emulator` (then `just device wait-for "Your games"` once the app is installed).

## Conventions

- Run `just format-kotlin` before `just lint`, and `just check-quiet` (`just check`, printing only the counts or the failures) before committing. The pre-commit hook runs `just lint` again and prints only failures.
- `webview/src/board/frame.ts` (`FRAME`, `GEOMETRY`) copies board measurements from Goban 0.1.1's renderers, to crop Goban's margin (`native/host.ts`) and to place the review's lettered next moves and long presses on the grid. Re-check them after upgrading Goban rather than searching Goban's source again.
- Screen text: don't add status messages for what the layout already shows (whose turn, which buttons apply). The board should lead.

- Commit to `main`, one change per commit; the message says what changed and why, in plain imperative English (see `git log`).
- Only square 9×9, 13×13 and 19×19 games are playable (the sizes Goban draws); others list but open with an explanatory message.
- The OGS client ID is per developer and lives in `~/.gradle/gradle.properties` as `myoshu.ogsClientId`, not in the repo. The app signs in in an Auth Tab; OGS redirects to `https://myoshu.kirang.in/oauth`, an App Link served by `oauth/` (a Node server on Fly, not part of the app; `just deploy-oauth`). Its `assetlinks.json` lists the signing keys allowed to take the redirect, so a new signing key must be added there. `just login` still signs a debug build in from the computer.
