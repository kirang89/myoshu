set positional-arguments

export ANDROID_HOME := env_var_or_default("ANDROID_HOME", "/opt/homebrew/share/android-commandlinetools")

default:
    @just --list

# Run the web app in a desktop browser at http://localhost:5173/ (paste a token under Settings).
dev:
    npm run dev

# Build the web app into the Android app's assets.
web:
    npm run build

# Lint all the JavaScript and TypeScript with oxlint (run npm install first).
lint:
    npm run lint

# Check the TypeScript types.
typecheck:
    npm run typecheck

# Run the unit tests.
test:
    npm test

# Turn on the pre-commit hook, which runs just lint (npm install does this too).
hooks:
    git config core.hooksPath .githooks

# Build a debug APK (builds the web app first).
apk:
    cd android && ./gradlew assembleDebug

# Install the debug APK on the connected phone or emulator and start it.
install:
    cd android && ./gradlew installDebug
    $ANDROID_HOME/platform-tools/adb shell am start -n in.kirang.kimyou/.MainActivity

# Start the emulator made by `just avd`.
emulator:
    $ANDROID_HOME/emulator/emulator -avd kimyou &

# Create an emulator (Android 17, arm64) named kimyou.
avd:
    $ANDROID_HOME/cmdline-tools/latest/bin/avdmanager create avd -n kimyou -k "system-images;android-37.0;google_apis;arm64-v8a" -d pixel_8

# Show the app's logs, including the WebView's console.
logs:
    $ANDROID_HOME/platform-tools/adb logcat -s Kimyou chromium
