<p align="center"><img src="docs/logo.png" alt="Myoshu's icon: two black stones and a white one on a wooden board" width="128"></p>

# Myoshu

Myoshu (妙手, *myōshu*, the go term for a brilliant move) is an [OGS](https://online-go.com) client for Android. The board is drawn by [Goban](https://github.com/kirang89/goban).

## Features

- Sign in with OGS in a browser tab over the app. Myoshu never sees the password. The session renews itself and lasts until I sign out.
- List my active OGS games, with the ones waiting on me first. Pull down to check again.
- Start a correspondence game: accept someone's open challenge (only ones I can accept, filtered by board size and ranked), or post my own. Mine wait on the games list until someone accepts, and can be withdrawn.
- Play a game: tap to preview a stone, then **Submit** to send it. Pass and Resign ask first. Clocks count down for main time, byo-yomi, Canadian and per-move time.
- Step back through a game's moves and return to the latest one.
- Chat with my opponent, each line tagged with the move it was said at.
- Score a finished game: tap groups to mark them dead or alive, then accept the score or resume play. The count shows as I mark.
- Look back over my finished games, newest first, and review one: variations, notes, ratings and marks, kept on the phone, and saved to Downloads as an SGF file when I want it.
- See my profile: rating and results.
- Get a notification when it's my move, from a check that runs every 15 minutes while the app is closed.
- Warm light and dark themes, following the system or chosen in Settings.

Myoshu plays square 9×9, 13×13 and 19×19 games, the sizes Goban draws. Other games show in the list but open with a message saying why they can't be played here.

## Install

Every push to `main` publishes a signed APK on the [Releases page](https://github.com/kirang89/myoshu/releases). Download the latest one on the phone and open it to install. Each release installs over the last, so updating is the same.

## Building and developing

[CONTRIBUTING.md](CONTRIBUTING.md) covers setting up, signing in to OGS from your own build, releases, and running the checks.

## License

Private. Not licensed for use or distribution.
