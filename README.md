# Myoshu

Myoshu is an Android app for playing my games on [OGS](https://online-go.com), with the board drawn by [Goban](https://github.com/kirang89/goban). The game logic, the OGS connection and each screen's state are a TypeScript core that knows nothing about how it is drawn. The screens are native Android (Jetpack Compose, Material 3 Expressive); only the board is drawn by Goban, in a WebView.

## Features

- Sign in with OGS in a browser tab over the app. Myoshu never sees the password. The session renews itself and lasts until I sign out.
- List my active OGS games, with the ones waiting on me first. Pull down to check again.
- Start a correspondence game: accept someone's open challenge (only ones I can accept, filtered by board size and ranked), or post my own. Mine wait on the games list until someone accepts, and can be withdrawn.
- Play a game: tap to preview a stone, then **Submit** to send it. Pass and Resign ask first. Clocks count down for main time, byo-yomi, Canadian and per-move time.
- Step back through a game's moves and return to the latest one.
- Score a finished game: tap groups to mark them dead or alive, then accept the score or resume play. The count shows as I mark.
- Get a notification when it's my move, from a check that runs every 15 minutes while the app is closed.
- Warm light and dark themes, following the system or chosen in Settings.

Myoshu plays square 9×9, 13×13 and 19×19 games, the sizes Goban draws. Other games show in the list but open with a message saying why they can't be played here.

## Setup

### Prerequisites

- [Node](https://nodejs.org/) 24 and npm.
- [just](https://github.com/casey/just#installation), to run the project's recipes.
- For the Android app: Java 21, the Android command-line tools (`brew install --cask android-commandlinetools`), and [ktlint](https://pinterest.github.io/ktlint/) and [detekt](https://detekt.dev/) to lint the Kotlin (`brew install ktlint detekt`).

### Install

```sh
git clone https://github.com/kirang89/myoshu.git
cd myoshu
npm install                 # also turns on the pre-commit hook
sdkmanager --licenses       # once, to accept the Android SDK licenses
sdkmanager "platform-tools" "platforms;android-37.2" "build-tools;37.0.0" \
  "emulator" "system-images;android-37.0;google_apis;arm64-v8a"
```

Run `just dev` and open <http://localhost:5173/>. If the Settings page appears, the setup works.

### OGS sign-in

Signing in needs an OAuth application on OGS. Register one at <https://online-go.com/oauth2/applications/> with client type **Public**, grant type **Authorization code**, and two redirect URIs, one per line: `https://myoshu.kirang.in/oauth` (the app's) and `http://127.0.0.1:8765/callback` (`just login`'s). Put its client ID in `~/.gradle/gradle.properties`, which overrides the empty one in `android/gradle.properties`:

```properties
myoshu.ogsClientId=<client ID>
```

A public client's ID isn't a secret, but it is per developer, so it isn't committed.

The app signs in in an Auth Tab (a browser tab over the app), with PKCE. OGS redirects only to `https`, so the redirect is an Android App Link: `myoshu.kirang.in` is served by `oauth/`, a small Node server on Fly (`just deploy-oauth`), whose `/.well-known/assetlinks.json` says which signing keys' apps may open it. It lists the debug key of the computer the app was first built on. A build signed with another key (another computer's debug key, or a release key) needs that key's SHA-256 fingerprint added there (`keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`) and the server deployed again; otherwise the browser can't confirm the redirect is the app's and the sign-in fails. `adb shell pm get-app-links in.kirang.myoshu` shows whether Android has verified it.

In browsers without Auth Tab, the redirect opens the app as an App Link, and if Android hasn't verified the link, the page at `/oauth` passes the code on to the app's own scheme, `in.kirang.myoshu:/oauth`.

`just login` signs a debug build in from the computer instead, without touching the phone: with the phone or emulator connected and the app installed, it opens OGS in the computer's browser, takes the redirect on port 8765, and passes the tokens to the app over adb.

### Releases

Every push to `main` runs `.github/workflows/release.yml`: `just check`, then a signed release build, published as a GitHub Release tagged `v0.1.<run number>` with the APK attached as `myoshu-0.1.<run number>.apk` (the [Releases page](https://github.com/kirang89/myoshu/releases); download it on the phone and open it to install). The run number is also the `versionCode`, so each release installs over the last.

It needs a release signing key and five repository secrets (Settings → Secrets and variables → Actions). Make the key once and keep it, and its passwords, somewhere safe outside the repo: a release signed with another key won't install over the last one.

```sh
keytool -genkeypair -v -keystore myoshu-release.keystore -storetype PKCS12 \
  -alias myoshu -keyalg RSA -keysize 4096 -validity 10000
base64 -i myoshu-release.keystore | pbcopy     # the keystore, for MYOSHU_KEYSTORE_BASE64
```

| Secret | Value |
| --- | --- |
| `MYOSHU_KEYSTORE_BASE64` | the keystore, base64-encoded as above |
| `MYOSHU_KEYSTORE_PASSWORD` | the keystore's password |
| `MYOSHU_KEY_ALIAS` | the key's alias (`myoshu` above) |
| `MYOSHU_KEY_PASSWORD` | the key's password (a PKCS12 keystore's is the keystore's) |
| `OGS_CLIENT_ID` | the OGS client ID, as in `~/.gradle/gradle.properties` |

Sign-in from a release build also needs the release key in `oauth/assetlinks.json` (see [OGS sign-in](#ogs-sign-in)): add its SHA-256 fingerprint (`keytool -list -v -keystore myoshu-release.keystore -alias myoshu`, or the one the workflow's run summary shows) to `sha256_cert_fingerprints`, keeping the debug key's, and run `just deploy-oauth`. The workflow warns when the key isn't listed.

To build a signed release locally, set the same values as Gradle properties (`myoshu.keystoreFile`, `myoshu.keystorePassword`, `myoshu.keyAlias`, `myoshu.keyPassword`) or environment variables (`MYOSHU_KEYSTORE_FILE`, `MYOSHU_KEYSTORE_PASSWORD`, `MYOSHU_KEY_ALIAS`, `MYOSHU_KEY_PASSWORD`) and run `cd android && ./gradlew assembleRelease`. Without them it builds an unsigned APK; debug builds never use them.

## Usage

```sh
just dev        # the core and a plain web UI in a desktop browser; paste a token in its Settings
just apk        # build a debug APK (the Gradle build runs the web build first)
just install    # install it on the connected phone or emulator, and open it
just login      # sign the installed debug app in to OGS, through this computer's browser
just avd        # create an emulator, then `just emulator` to start it
just logs       # the app's logs, including the WebView's console
just device     # drive the debug app from the terminal: read the screen, tap, open a game, set the look
just fake-ogs   # a fake OGS on this computer, for `just device fake` (see below)
```

In a debug build, `chrome://inspect` on the desktop can debug the WebView.

### With a fake OGS

To try the app with made-up data and nothing at stake, run a fake OGS on this computer and point the debug app at it:

```sh
just fake-ogs          # in its own terminal: a tester with games in play, 160 finished games and open challenges
just device fake       # the emulator's app now talks to it, signed in as the tester
just device real       # back to online-go.com
```

The fake answers every call the app makes, REST and the live socket, in OGS's own formats. It takes as long to answer as OGS does (about half a second a call, measured; `just fake-ogs 8090 0` turns that off, `2` doubles it). Opponents answer a move after a few seconds, and a posted challenge is accepted after 15. It keeps its own sign-in, so your real account stays signed in for when you switch back. Signing out and in again goes through its own authorize page, which approves at once, so the in-app sign-in can be tried without OGS. Its log flags any request it doesn't answer as `UNMIRRORED`; `core/test/fake-ogs-server.test.ts` runs the core against it.

### On a phone

1. Turn on USB debugging: tap Settings → About phone → Build number seven times, then turn on Settings → System → Developer options → USB debugging.
2. Plug the phone in, unlock it, and accept "Allow USB debugging?" (tick "Always allow from this computer"). If it doesn't appear, set the USB notification to File transfer, or try a cable that carries data.
3. Check `adb devices` lists the phone as `device` (not `unauthorized`), then install and sign in:

   ```sh
   just install    # then tap Sign in with OGS, or run just login
   ```

   With an emulator running as well, adb needs to know which device to use. Pass the phone's serial from `adb devices`:

   ```sh
   ANDROID_SERIAL=<serial> just install
   ```

After that the phone can be unplugged; the app stays signed in. To update it, plug in and run `just install` again. Android 11 and later can also do this over Wi-Fi: Developer options → Wireless debugging, then `adb pair` and `adb connect` with the addresses it shows.

## Architecture

```mermaid
%%{init: {"fontFamily": "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"Noto Sans\", Helvetica, Arial, sans-serif", "themeVariables": {"fontFamily": "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"Noto Sans\", Helvetica, Arial, sans-serif", "fontSize": "13px"}, "flowchart": {"nodeSpacing": 20, "rankSpacing": 40, "padding": 8}}}%%
flowchart LR
    subgraph android ["Android app, Kotlin (android/app/src/main/java/myoshu/)"]
        App("<b>App</b><br/>app/")
        Screens2("<b>Screens</b><br/>signin/, games/, game/, challenges/, settings/")
        Host("<b>Core host</b><br/>core/")
        Account("<b>Account</b><br/>account/")
        Turns("<b>Turn check</b><br/>turns/, ogs/")
    end

    subgraph webview ["WebView (webview/)"]
        Native("<b>Native host</b><br/>webview/src/native/")
        Board("<b>Goban board</b><br/>webview/src/board/")
    end

    subgraph core ["Core, no DOM (core/src/)"]
        Screens("<b>Screens</b><br/>core/src/screens/")
        Game("<b>Game</b><br/>core/src/game/")
        Ogs("<b>OGS</b><br/>core/src/ogs/")
    end

    App --> Screens2
    App --> Account
    App --> Turns
    Screens2 -->|intents| Host
    Host -->|views| Screens2
    Host -->|bridge| Native
    Native --> Screens
    Native --> Board
    Host -->|token| Account
    Turns --> Account
    Screens --> Game
    Screens --> Ogs
    Ogs --> Game

    classDef part fill:#8c959f1f,stroke:#8c959f,stroke-width:1px
    class App,Screens2,Host,Account,Turns,Native,Board,Screens,Game,Ogs part
    style android fill:#8c959f0d,stroke:#8c959f80,stroke-width:1px
    style webview fill:#8c959f0d,stroke:#8c959f80,stroke-width:1px
    style core fill:#8c959f0d,stroke:#8c959f80,stroke-width:1px
```

The core has three parts, and each hides one thing:

- **Game** (`core/src/game/`) is the domain: game records, clocks, challenges, and the rules. `rules.ts` is the only module that uses Goban's game functions, so the rest of the core doesn't depend on them.
- **OGS** (`core/src/ogs/`) is the only code that knows OGS's formats and protocol. `wire-format.ts` turns OGS's game data into game records and its seek graph into open challenges, and `connection.ts` keeps the socket up, sends moves, and posts, accepts and withdraws challenges.
- **Screens** (`core/src/screens/`) hold each screen's state. A renderer subscribes to a screen and gets a *view*: plain JSON that says what to show, down to which buttons to offer, what they say, and whether to ask first. It sends back *intents*, such as a tap on a point, a press of Submit, or a move to show. `views.ts` is the whole contract between the core and a renderer.

The core runs in one WebView for the life of the app. `CoreHost` (`myoshu/core/`) owns it: it passes intents in and views out as JSON, and decodes the views into Kotlin types (`CoreViews.kt`). The page in the WebView draws nothing but the board; the screens around it are Compose, and every button is native. Only taps on the board go through the WebView.

The Android packages each hide one thing, and depend one way, towards `account` and `core`:

- **account** is OAuth with OGS: the Auth Tab sign-in with PKCE, keeping the tokens, renewing them before they expire, and revoking them on sign-out. Everyone else asks it for a token. There is one per process, because OGS replaces the refresh token on each renewal, and the app and the background check both renew.
- **core** is the bridge to the TypeScript core.
- **signin**, **games**, **game**, **challenges** (New game and Create challenge) and **settings** are the screens. Each takes its state and an interface of actions, and knows nothing of the others.
- **turns** is the background check and its notifications; **ogs** is the three REST calls Kotlin makes.
- **design** is the theme and shared pieces (the stone, the confirm dialog).
- **app** ties them together: the activity, the back stack (Navigation 3), and keeping the core, the turn check and the screens in step with who is signed in.

`just dev` runs the same core with a plain web UI (`webview/src/dev/`), for working on the core in a desktop browser.

`oauth/` is not part of the app: it's the server at `myoshu.kirang.in` that OGS's sign-in redirects to (see [OGS sign-in](#ogs-sign-in)).

The boundaries are checked: the core's `tsconfig.json` has no DOM types, and import rules in `oxlint.config.mts` keep Goban inside `rules.ts` and OGS's socket inside `connection.ts`, make the WebView code import the core only through `@core`, and keep the board apart from the native host and the dev UI.

### Design

Myoshu follows [Android's design guidelines](https://developer.android.com/design/ui/mobile) and targets Android 17:

- It draws edge to edge and supports predictive back.
- On wide screens (landscape, tablets, foldables), the board sits beside the controls, and lists stay phone-width.
- It asks for the notification permission in context, on the games list, saying what it's for. Settings links to Android's notification settings.
- Pass and Resign are in the overflow menu, away from the buttons used every move. Both ask first; Resign is in the error colour.

The theme is Material 3 Expressive (`MaterialExpressiveTheme`, expressive motion, shape-morphing buttons, connected button groups, the loading indicator) in one warm palette: cream paper and burnt sienna in light, dark umber and honey in dark. Dynamic colour is off, on purpose, so the palette stays warm. Some Expressive components are still experimental and are opted into where used.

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
