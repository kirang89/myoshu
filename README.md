# Kimyou

Kimyou is an Android app for playing my games on [OGS](https://online-go.com), with the board drawn by [Goban](https://github.com/kirang89/goban). The game logic, the OGS connection and the screens are a TypeScript core that knows nothing about how it is drawn. Today a WebView draws it; a native Android UI could replace the WebView without changing the core.

## Features

- List my active OGS games, with the ones waiting on me first.
- Play a game: tap to preview a stone, then **Submit** to send it. Pass and Resign ask twice. Clocks count down for main time, byo-yomi, Canadian and per-move time.
- Score a finished game: tap groups to mark them dead or alive, then accept the score or resume play.
- Get a notification when it's my move, from a check that runs every 15 minutes while the app is closed.
- Sign in by pasting an OGS OAuth access token in Settings. The screen says how to get one.

Kimyou plays square 9×9, 13×13 and 19×19 games, the sizes Goban draws. Other games show in the list but open with a message saying why they can't be played here.

## Setup

### Prerequisites

- [Node](https://nodejs.org/) 24 and npm.
- [just](https://github.com/casey/just#installation), to run the project's recipes.
- For the Android app: Java 21, the Android command-line tools (`brew install --cask android-commandlinetools`), and [ktlint](https://pinterest.github.io/ktlint/) and [detekt](https://detekt.dev/) to lint the Kotlin (`brew install ktlint detekt`).

### Install

```sh
git clone https://github.com/kirang89/kimyou.git
cd kimyou
npm install                 # also turns on the pre-commit hook
sdkmanager --licenses       # once, to accept the Android SDK licenses
sdkmanager "platform-tools" "platforms;android-37.0" "build-tools;37.0.0" \
  "emulator" "system-images;android-37.0;google_apis;arm64-v8a"
```

Run `just dev` and open <http://localhost:5173/>. If the Settings page appears, the setup works.

## Usage

```sh
just dev        # the app in a desktop browser; the token is kept in localStorage
just apk        # build a debug APK (the Gradle build runs the web build first)
just install    # install it on the connected phone or emulator, and open it
just avd        # create an emulator, then `just emulator` to start it
just logs       # the app's logs, including the WebView's console
```

In a debug build, `chrome://inspect` on the desktop can debug the WebView.

## Architecture

```mermaid
%%{init: {"fontFamily": "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"Noto Sans\", Helvetica, Arial, sans-serif", "themeVariables": {"fontFamily": "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"Noto Sans\", Helvetica, Arial, sans-serif", "fontSize": "13px"}, "flowchart": {"nodeSpacing": 20, "rankSpacing": 40, "padding": 8}}}%%
flowchart LR
    subgraph android ["Android app, Kotlin (android/)"]
        Activity("<b>MainActivity</b><br/>hosts an AppUi")
        WebUi("<b>WebAppUi</b><br/>kimyou/webview/")
        Turns("<b>Turn check</b><br/>kimyou/turns/, kimyou/ogs/")
    end

    subgraph renderer ["Renderer (webview/)"]
        Pages("<b>Pages</b><br/>webview/src/pages/")
        Board("<b>Goban board</b><br/>webview/src/goban-board.ts")
    end

    subgraph core ["Core, no DOM (core/src/)"]
        Screens("<b>Screens</b><br/>core/src/screens/")
        Game("<b>Game</b><br/>core/src/game/")
        Ogs("<b>OGS</b><br/>core/src/ogs/")
    end

    Activity --> WebUi
    Activity --> Turns
    WebUi -->|loads| Pages
    Pages -->|intents| Screens
    Screens -->|views| Pages
    Pages --> Board
    Screens --> Game
    Screens --> Ogs
    Ogs --> Game

    classDef part fill:#8c959f1f,stroke:#8c959f,stroke-width:1px
    class Activity,WebUi,Turns,Pages,Board,Screens,Game,Ogs part
    style android fill:#8c959f0d,stroke:#8c959f80,stroke-width:1px
    style renderer fill:#8c959f0d,stroke:#8c959f80,stroke-width:1px
    style core fill:#8c959f0d,stroke:#8c959f80,stroke-width:1px
```

The core has three parts, and each hides one thing:

- **Game** (`core/src/game/`) is the domain: game records, clocks, and the rules. `rules.ts` is the only module that uses Goban's game functions, so the rest of the core doesn't depend on them.
- **OGS** (`core/src/ogs/`) is the only code that knows OGS's formats and protocol. `wire-format.ts` turns OGS's game data into game records, and `connection.ts` signs in, keeps the socket up, and sends moves.
- **Screens** (`core/src/screens/`) hold each screen's state. A renderer subscribes to a screen and gets a *view*: plain JSON that says what to show, down to which buttons to offer. It sends back *intents*, such as a tap on a point or a press of Submit. `views.ts` is the whole contract between the core and a renderer.

The renderer draws views and sends intents, and does nothing else. To replace the WebView with a native UI, implement `AppUi` (`android/app/src/main/java/kimyou/AppUi.kt`) and draw the same views. The core can run in a JavaScript engine, with views and intents crossing as JSON, or the screens can be ported to Kotlin against the same contract. A view carries the board as stones, territory and dead stones, so a native board doesn't need Goban.

The Android side does only what a page can't: it keeps the token, runs the background turn check, and shows notifications. The turn check makes one REST call; everything else that talks to OGS is in the core.

The boundaries are checked: the core's `tsconfig.json` has no DOM types, and import rules in `oxlint.config.mts` keep Goban inside `rules.ts` and OGS's socket inside `connection.ts`, and make the renderer import the core only through `@core`.

## Contributing

1. **Set up:** follow [Install](#install).
2. **Verify your work:**

   ```sh
   just lint           # oxlint for the TypeScript, ktlint and detekt for the Kotlin (about 2.5 s)
   just typecheck      # tsc for the core (without the DOM) and the renderer
   just test           # unit tests: the core in Node, the Android app on the JVM
   just props          # property tests, 200 runs each; `just props 5000` for more
   just lint-android   # Android Lint, through Gradle (slow, so not in the pre-commit hook)
   just check          # all of the above
   ```

   `npm install` turns on a pre-commit hook that runs `just lint`. `just hooks` turns it on again if you have reset your git config. `just format-kotlin` fixes what ktlint can.

   The property tests (`core/props/`) play random sessions against a fake OGS server that checks every move with Goban. They check that every view follows the rules and that the client never sends anything the server would refuse. A guard test fails if random sessions stop reaching scoring, so the generator can't quietly stop testing it.

3. **Commit** to `main`, one change per commit, saying what changed and why.

## License

Private. Not licensed for use or distribution.
