#!/usr/bin/env bash
# Drives the debug app on the connected phone or emulator, for checking changes by hand or by an
# agent: `just device <command>`. Reads the screen as text first; screenshots are for judging looks.
#
#   texts                     the text and labels on screen, with their centres
#   tap-text <text>           tap the element showing this text (exact match, else the first containing it)
#   tap-desc <label>          the same, by content description (icon buttons)
#   wait-for <text> [secs]    wait until some text or label contains <text> (default 20 s)
#   relaunch                  restart the app and wait for the games list
#   open-game [n]             open the nth game on the list (default 1) and wait for its board
#   look <theme|board>...     set the theme (system|light|dark) and/or board (classic|realistic) without Settings
#   games <busy|mid|quiet|live>  show a made-up games list of that size, or the real one again
#   fake [port]               point the app at the fake OGS on this computer (start it first: just fake-ogs)
#   real                      point the app back at online-go.com
#   shot [file] [WxH+X+Y]     screenshot to a PNG (default /tmp/kimyou-shot.png), optionally cropped
#   eval <js>                 evaluate JavaScript in the WebView and print the result as JSON
#
# ANDROID_SERIAL picks the device when more than one is connected. Never use this to press
# Submit, Pass or Resign while on online-go.com: the signed-in account plays real games. On the
# fake OGS (fake) anything goes: its games, moves and challenges are made up.


set -euo pipefail

ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
ADB="${ADB:-$ANDROID_HOME/platform-tools/adb}"
PACKAGE=in.kirang.kimyou
ACTIVITY="$PACKAGE/kimyou.app.MainActivity"
DEVTOOLS_PORT=9333
HERE="$(cd "$(dirname "$0")" && pwd)"

die() { echo "device: $*" >&2; exit 1; }

# The screen as lines of "text<TAB>content-desc<TAB>x<TAB>y" (centres), one per element with either.
screen() {
  local xml _
  for _ in 1 2 3; do
    # uiautomator fails while the screen animates ("could not get idle state"); try again.
    xml="$("$ADB" exec-out uiautomator dump /dev/tty 2>/dev/null || true)"
    [[ "$xml" == *"<hierarchy"* ]] && break
    sleep 0.5
  done
  [[ "$xml" == *"<hierarchy"* ]] || die "couldn't read the screen (is a device connected and unlocked?)"
  printf '%s' "$xml" | tr '\n' ' ' | sed 's/<node /\n<node /g' | awk '
    function attr(name,   m) {
      if (match($0, " " name "=\"[^\"]*\"")) {
        m = substr($0, RSTART + length(name) + 3, RLENGTH - length(name) - 4)
        gsub(/&quot;/, "\"", m); gsub(/&lt;/, "<", m); gsub(/&gt;/, ">", m); gsub(/&#10;/, " ", m); gsub(/&amp;/, "\\&", m)
        return m
      }
      return ""
    }
    /^<node / {
      text = attr("text"); desc = attr("content-desc"); bounds = attr("bounds")
      if (text == "" && desc == "") next
      # bounds="[x1,y1][x2,y2]"
      gsub(/[^0-9]+/, " ", bounds); sub(/^ /, "", bounds); split(bounds, v, " ")
      printf "%s\t%s\t%d\t%d\n", text, desc, (v[1] + v[3]) / 2, (v[2] + v[4]) / 2
    }'
}

# Tap the first element whose field (1 text, 2 label) equals $2, else the first that contains it.
tap_by() {
  local field="$1" wanted="$2" hit
  hit="$(screen | awk -F'\t' -v f="$field" -v w="$wanted" '
    $f == w && !exact { exact = $3 " " $4 }
    index($f, w) && !partial { partial = $3 " " $4 }
    END { print (exact != "" ? exact : partial) }')"
  [[ -n "$hit" ]] || die "nothing on screen matches '$wanted'"
  # shellcheck disable=SC2086
  "$ADB" shell input tap $hit
}

wait_for() {
  local wanted="$1" seconds="${2:-20}" deadline=$((SECONDS + ${2:-20}))
  while ((SECONDS < deadline)); do
    if screen | awk -F'\t' -v w="$wanted" 'index($1, w) || index($2, w) { found = 1 } END { exit !found }'; then
      return 0
    fi
    sleep 0.5
  done
  die "'$wanted' didn't appear within ${seconds}s"
}

relaunch() {
  "$ADB" shell am force-stop "$PACKAGE"
  "$ADB" shell am start -n "$ACTIVITY" >/dev/null
  wait_for "Your games" 30
}

open_game() {
  local n="${1:-1}" hit
  screen | awk -F'\t' 'index($1, "Your games") { found = 1 } END { exit !found }' || relaunch
  # Each game in play on the list shows its board size ("9×9 · Friendly Match", or "13×13").
  wait_for "×" 30
  hit="$(screen | awk -F'\t' -v n="$n" '$1 ~ /^(9|13|19)×(9|13|19)/ && ++seen == n { print $3 " " $4; exit }')"
  [[ -n "$hit" ]] || die "there's no game $n on the list"
  # shellcheck disable=SC2086
  "$ADB" shell input tap $hit
  # The move navigation appears once the game has loaded ("Move 20/20").
  wait_for "Move " 30
}

look() {
  local usage="usage: look [system|light|dark] [classic|realistic]" args=() word
  ((${#@})) || die "$usage"
  # Either order, either or both: look dark, look classic, look light realistic.
  for word in "$@"; do
    case "$word" in
      system | light | dark) args+=(--es kimyou.debug.theme "$word") ;;
      classic | realistic) args+=(--es kimyou.debug.board "$word") ;;
      *) die "$usage" ;;
    esac
  done
  # A running app gets it as a new intent and stays on its screen; adb warns about that.
  "$ADB" shell am start -n "$ACTIVITY" "${args[@]}" >/dev/null 2>&1
  # Settings are saved in the background; give that time before anything stops the app.
  sleep 1
}

games() {
  local usage="usage: games busy|mid|quiet|live"
  [[ "${1:-}" =~ ^(busy|mid|quiet|live)$ ]] || die "$usage"
  # A running app gets it as a new intent and stays on its screen; adb warns about that.
  "$ADB" shell am start -n "$ACTIVITY" --es kimyou.debug.games "$1" >/dev/null 2>&1
}

# Points the app at the fake OGS (tools/fake-ogs.ts) and signs in to it as its tester. The fake
# has its own sign-in and remembered state, so the real account is untouched; `real` goes back.
fake() {
  local port="${1:-8090}"
  curl -sf "http://localhost:$port/api/v1/ui/config" >/dev/null || die "no fake OGS on port $port: start it with just fake-ogs"
  # The device's localhost:port is this computer's.
  "$ADB" reverse "tcp:$port" "tcp:$port" >/dev/null
  "$ADB" shell am force-stop "$PACKAGE"
  "$ADB" shell am start -n "$ACTIVITY" --es kimyou.debug.server "http://localhost:$port" \
    --es kimyou.debug.access fake-access-0 --es kimyou.debug.refresh fake-refresh-0 --el kimyou.debug.expires_in 2592000 >/dev/null
  wait_for "Your games" 30
}

real() {
  "$ADB" shell am force-stop "$PACKAGE"
  "$ADB" shell am start -n "$ACTIVITY" --es kimyou.debug.server ogs >/dev/null
  wait_for "Your games" 30
}

shot() {
  local file="${1:-/tmp/kimyou-shot.png}" crop="${2:-}"
  "$ADB" exec-out screencap -p >"$file"
  if [[ -n "$crop" ]]; then
    [[ "$crop" =~ ^[0-9]+x[0-9]+\+[0-9]+\+[0-9]+$ ]] || die "crop is WxH+X+Y, e.g. 1080x760+0+1300"
    # sips ignores --cropOffset on current macOS and returns the whole screen; ImageMagick crops.
    command -v magick >/dev/null || die "cropping needs ImageMagick: brew install imagemagick"
    magick "$file" -crop "$crop" +repage "$file"
  fi
  echo "$file"
}

webview_eval() {
  local pid
  [[ -n "${1:-}" ]] || die "usage: eval '<js>'"
  pid="$("$ADB" shell pidof "$PACKAGE" | tr -d '\r')"
  [[ -n "$pid" ]] || die "the app isn't running"
  "$ADB" forward "tcp:$DEVTOOLS_PORT" "localabstract:webview_devtools_remote_$pid" >/dev/null
  node "$HERE/webview-eval.mjs" "$DEVTOOLS_PORT" "$1"
}

command="${1:-}"
shift || true
case "$command" in
  texts) screen | awk -F'\t' '{ printf "%-40s %-28s %d,%d\n", $1, $2, $3, $4 }' ;;
  tap-text) [[ -n "${1:-}" ]] || die "usage: tap-text <text>"; tap_by 1 "$1" ;;
  tap-desc) [[ -n "${1:-}" ]] || die "usage: tap-desc <label>"; tap_by 2 "$1" ;;
  wait-for) [[ -n "${1:-}" ]] || die "usage: wait-for <text> [secs]"; wait_for "$@" ;;
  relaunch) relaunch ;;
  open-game) open_game "$@" ;;
  look) look "$@" ;;
  games) games "$@" ;;
  fake) fake "$@" ;;
  real) real ;;
  shot) shot "$@" ;;
  eval) webview_eval "$@" ;;
  *) sed -n '2,21s/^# \{0,1\}//p' "$0"; [[ -z "$command" ]] || exit 2 ;;
esac
