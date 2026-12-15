<p align="center"><img src="docs/logo.png" alt="Myoshu's icon: two black stones and a white one on a wooden board" width="128"></p>

# Myoshu

Myoshu (妙手, *myōshu*, the go term for a brilliant move) is an [OGS](https://online-go.com) client for Android. The board is drawn by [Goban](https://github.com/kirang89/goban).

## Features

- Lists active games, with the ones waiting for a move first.
- Previews each move before it's sent.
- Shows game clocks, including byo-yomi and Canadian time.
- Notifies when it's time to move.
- Accepts open correspondence challenges and posts new ones.
- Has chat during a game.
- Handles scoring at the end of a game.
- Reviews finished games and saves them as SGF.
- Shows rating and results.
- Signs in through OGS, which keeps the password.
- Has light and dark themes.

Myoshu plays square 9×9, 13×13 and 19×19 games, the sizes Goban draws. Other games show in the list but open with a message saying why they can't be played here.

## Install

Every push to `main` publishes a signed APK on the [Releases page](https://github.com/kirang89/myoshu/releases). Download the latest one on the phone and open it to install. Each release installs over the last, so updating is the same.

## Building and developing

[CONTRIBUTING.md](CONTRIBUTING.md) covers setting up, signing in to OGS from your own build, releases, and running the checks.

## License

Myoshu is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). You can use, modify, and share it for noncommercial purposes. If you share a copy, include the license or [a link to it](https://polyformproject.org/licenses/noncommercial/1.0.0) and any required notices. You may not sublicense or transfer your license.
