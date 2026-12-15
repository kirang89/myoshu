# Contributing to Myoshu

How to build Myoshu, sign it in to OGS, and release it. [README.md](README.md) says what the app is and how to install it.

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

The app signs in in an Auth Tab (a browser tab over the app), with PKCE. OGS redirects only to `https`, so the redirect is an Android App Link. Android reads `https://myoshu.kirang.in/.well-known/assetlinks.json` to check which signing keys' apps may open it. For a new key, add its SHA-256 fingerprint to `oauth/assetlinks.json` and redeploy the site. For a debug key, run `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`. `adb shell pm get-app-links in.kirang.myoshu` shows whether Android has verified the domain.

In browsers without Auth Tab, the redirect opens the app as an App Link, and if Android hasn't verified the link, the page at `/oauth` passes the code on to the app's own scheme, `in.kirang.myoshu:/oauth`.

`just login` signs a debug build in from the computer instead, without touching the phone: with the phone or emulator connected and the app installed, it opens OGS in the computer's browser, takes the redirect on port 8765, and passes the tokens to the app over adb.

### GitHub Pages

Edit `landing/` for the home page. After `npm ci`, run `node oauth/pages.ts` with Node 24 to build `dist/pages/` and `python3 -m http.server --directory dist/pages` to preview it. The build generates games and profile charts from the fake OGS. Demo moves and messages stay in the tab until reload.

The site includes the same sign-in fallback and Android verification file as the Fly server. While DNS still points to Fly, use `just deploy-oauth` for sign-in updates.

To move `myoshu.kirang.in` to Pages:

1. Once the repo is public and the workflow is on `main`, select **Settings → Pages → Source → GitHub Actions**. Run **Actions → GitHub Pages → Run workflow** on `main`. Later pushes that change the site or sign-in files deploy automatically.
2. Check `https://kirang89.github.io/myoshu/`, `/myoshu/oauth` (look for “Return to Myoshu”) and `/myoshu/.well-known/assetlinks.json` (HTTP 200, JSON, no redirect) before switching DNS.
3. In **Settings → Pages**, save `myoshu.kirang.in` as the custom domain. In Cloudflare, replace the `myoshu` A and AAAA records with a single **DNS only** CNAME to `kirang89.github.io`. Keep the old Fly addresses for rollback.
4. Enable **Enforce HTTPS** once the certificate is ready. Verify `https://myoshu.kirang.in/.well-known/assetlinks.json` and `/oauth`, then test Android sign-in before retiring Fly. The OGS redirect URI stays the same.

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

Sign-in from a release build also needs the release key in `oauth/assetlinks.json` (see [OGS sign-in](#ogs-sign-in)): add its SHA-256 fingerprint (`keytool -list -v -keystore myoshu-release.keystore -alias myoshu`, or the one the workflow's run summary shows) to `sha256_cert_fingerprints`, keeping the debug key's, and [deploy the site](#github-pages). The workflow warns when the key isn't listed.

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

## Making a change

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
