# Kimyou

An Android app for playing my games on [OGS](https://online-go.com), with the board drawn by
[Goban](https://github.com/kirang89/goban). It is a thin Kotlin app around a WebView: the screens,
the board and the OGS connection are TypeScript, and Kotlin does only what a page can't.

Design notes and decisions: the "OGS Client App" note in my PKM.

## What it does

- Lists my active OGS games, the ones waiting on me first.
- Plays a game: tap to preview a stone, **Submit** to send it. Pass and resign ask twice. Clocks.
- Scoring: tap groups to mark them dead or alive, then accept, or resume play.
- Checks every 15 minutes in the background and notifies when it's my move.

Login for now: paste an OAuth access token in Settings (the screen says how to get one).

## Layout

```
web/                 the app (Vite + TypeScript)
  src/ogs.ts         REST calls and the socket (OGS's own GobanSocket, from goban-engine)
  src/convert.ts     OGS gamedata → a Goban game, by replaying what the server sent
  src/clock.ts       clock text
  src/views/         settings, games list, game
  test/              node --test
android/             the Kotlin shell
  app/src/main/java/in/kirang/kimyou/
    MainActivity.kt  the WebView, serving the built web app from assets
    Bridge.kt        window.KimyouNative: token, user id
    TurnCheckWorker.kt  WorkManager check of /api/v1/ui/overview, and notifications
```

The Android build runs the web build itself (`buildWeb` in `android/app/build.gradle.kts`), so
`just apk` is all it takes.

## Setup

Needs Node 24, Java 21, `just`, and the Android SDK (`brew install --cask android-commandlinetools`).

```sh
npm install                 # also turns on the pre-commit hook (oxlint, same rules as Goban)
sdkmanager --licenses       # once, to accept the Android SDK licenses
sdkmanager "platform-tools" "platforms;android-37.0" "build-tools;37.0.0" \
  "emulator" "system-images;android-37.0;google_apis;arm64-v8a"
```

## Commands

```sh
just dev        # the web app in a desktop browser, with the token in localStorage
just test       # unit tests
just lint       # oxlint
just typecheck  # tsc
just apk        # debug APK
just install    # install on the connected phone or emulator and open it
just avd        # create the emulator, then `just emulator` to start it
just logs       # app and WebView console logs
```

In a debug build, `chrome://inspect` on the desktop can debug the WebView.
