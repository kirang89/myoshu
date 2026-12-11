set positional-arguments

export ANDROID_HOME := env_var_or_default("ANDROID_HOME", "/opt/homebrew/share/android-commandlinetools")
adb := ANDROID_HOME / "platform-tools/adb"

default:
    @just --list

# Run the web app in a desktop browser at http://localhost:5173/ (paste a token under Settings).
dev:
    npm run dev

# Lint everything that's fast enough for the pre-commit hook: TypeScript (oxlint), Kotlin (ktlint, detekt).
lint: lint-ts lint-kotlin

# Lint the TypeScript with oxlint (run npm install first).
lint-ts:
    npm run lint

# Lint the Kotlin with ktlint and detekt (brew install ktlint detekt).
lint-kotlin:
    cd android && ktlint "app/src/**/*.kt" "*.kts" "app/*.kts"
    cd android && detekt --input app/src --config config/detekt.yml --build-upon-default-config

# Fix what ktlint can fix in the Kotlin.
format-kotlin:
    cd android && ktlint --format "app/src/**/*.kt" "*.kts" "app/*.kts"

# Android Lint: thorough but slow (a Gradle build), so it isn't in the pre-commit hook.
lint-android:
    cd android && ./gradlew lint

# The Android build checks only the core and the WebView (npm run typecheck): the server isn't in the app.
# Check the TypeScript types: the core (without the DOM), the WebView renderer, and the sign-in server (oauth/).
typecheck:
    npm run typecheck
    npx tsc -p oauth

# Run the unit tests: the core's in Node, and the Android app's on the JVM (no device needed).
test: test-core test-android

# Run the core's unit tests.
test-core:
    npm test

# Run the Android app's unit tests.
test-android:
    cd android && ./gradlew testDebugUnitTest

# Run the property tests, 200 runs each by default: just props 5000
props runs="200":
    MYOSHU_PROPERTY_RUNS={{runs}} npm run props

# Everything before a pull request: types, lint, unit tests, property tests, Android Lint.
check: typecheck lint test props lint-android

# just check with only the summary: test counts on success, the failures otherwise (full log kept).
check-quiet:
    #!/usr/bin/env bash
    log="$(mktemp -t myoshu-check)"
    if just check >"$log" 2>&1; then
        grep -E '^ℹ (pass|fail) ' "$log" | paste -sd' ' -
        echo "check passed (log: $log)"
    else
        grep -E '✖|not ok|[Ee]rror|FAILED|^e: |^w: ' "$log" | head -40
        echo "check failed (log: $log)"
        exit 1
    fi

# Run the fake OGS on this computer (made-up player, games and challenges; Ctrl-C stops it), then `just device fake` points the app at it. It answers as slowly as OGS; latency=0 is instant, 2 twice as slow.
fake-ogs port="8090" latency="1":
    node tools/fake-ogs.ts {{port}} --latency={{latency}}

# Capture a player's real profile answers from OGS for the core's fake server (read-only GETs, no token): just profile-fixtures gaman
profile-fixtures username="gaman":
    node tools/capture-profile-fixtures.ts {{username}}

# Run the sign-in server for myoshu.kirang.in (the App Link and OGS redirect) at http://localhost:8080/oauth.
oauth:
    node oauth/server.ts

# Deploy the sign-in server for myoshu.kirang.in to Fly (fly auth login first).
deploy-oauth:
    cd oauth && fly deploy

# Turn on the pre-commit hook, which runs just lint (npm install does this too).
hooks:
    git config core.hooksPath .githooks

# Build a debug APK (builds the web app first).
apk:
    cd android && ./gradlew assembleDebug

# Sign in to OGS in this computer's browser and pass the tokens to the debug app on the connected device.
login:
    node tools/ogs-login.ts "$(sed -n 's/^myoshu.ogsClientId=//p' ~/.gradle/gradle.properties 2>/dev/null)" "{{adb}}"

# Install the debug APK on the connected phone or emulator, and open it.
install:
    cd android && ./gradlew installDebug
    {{adb}} shell am start -n in.kirang.myoshu/myoshu.app.MainActivity

# Create an emulator (Android 17, arm64) named myoshu.
avd:
    avdmanager create avd -n myoshu -k "system-images;android-37.0;google_apis;arm64-v8a" -d pixel_8

# Start the emulator made by just avd.
emulator:
    $ANDROID_HOME/emulator/emulator -avd myoshu &

# Drive the debug app on the connected device: just device (lists the commands)
device *args:
    @tools/device.sh "$@"

# Show the app's logs, including the WebView's console.
logs:
    {{adb}} logcat -s Myoshu chromium
