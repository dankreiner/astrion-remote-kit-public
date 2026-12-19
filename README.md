# Astrion remote kit for Home Assistant

This puts a full TV remote on your phone, tablet or computer, inside Home Assistant. It works with Google TV, Android TV and Apple TV.

**What you get**

- One remote for all your TVs: direction pad, volume, playback, and 16 app keys, drawn as a simple picture with the app names on the keys.
- A Now Playing tile with the show, season, episode and a picture. `NOW-PLAYING.md` covers each streaming service.
- Four colored keys: go back to the last app, next episode, subtitles, and a sleep timer. You can change them.
- An app drawer.
- A swipe pad on every TV screen, under Now Playing: slide to move (hold to keep going), tap to select, with Back and Home buttons under it.
- Optional: a YouTube TV guide button, and a row of recently watched shows.

It runs on [Harmonium](https://github.com/skavan/harmonium), a free add-on made by someone else. You install that first.

## What you need

- Home Assistant that you can sign in to as an administrator, with [HACS](https://hacs.xyz) installed.
- Your TVs already added to Home Assistant, or ready to add.
- A computer with Claude Code and [Node.js](https://nodejs.org) 22 or newer.
- A way to copy files into Home Assistant, such as the Samba share or Studio Code Server add-on.

## How to install it

1. Make a full Home Assistant backup (Settings → System → Backups).
2. Unzip this folder on your computer.
3. Open Claude Code in this folder and say: **"Set up this remote kit for me."**

Claude reads `CLAUDE.md`, asks about your TVs, and goes one step at a time. You do the sign-ins, the prompts on your TVs, and the access token. Never paste the token into the chat.

## Good to know

- **It looks things up online.** To find episodes and pictures, Home Assistant sends the title that is playing to TVmaze, Apple, JustWatch, IMDb, ESPN, TheAudioDB and YouTube. None of these need an account. To turn it off, set `nowPlaying` to `false`.
- **Netflix, Prime Video and Hulu need extra setup.** Those apps hide what is playing. You can let the kit read your own watch history instead, but that means storing a sign-in cookie in Home Assistant. `NOW-PLAYING.md` explains the risk. Without it, the tile shows only the app's name.
- **Android TVs need network debugging** for the full feature set. It lets devices you approve on your home network control the TV. Only approve your own Home Assistant, and never open that port to the internet.
- **It was built against Harmonium 0.87.0.** A later Harmonium update could break parts of it.
- **It is a personal project.** There is no support and no guarantee.

## Updating

New versions are listed on the repository's **Releases** page, and `CHANGELOG.md` says what changed. To update:

1. Download the newest release's zip and unzip it into a new folder. If you cloned the repository with git, run `git pull` instead.
2. Copy your `kit.config.json` from the old folder into the new one. Your settings are kept; nothing needs to be filled in again.
3. Open Claude Code in the new folder and say "update the kit". It follows the "Updating to a new version" steps in `CLAUDE.md`.

On GitHub you can click **Watch → Custom → Releases** to get an email when a new version comes out.

## How to remove it

Claude can do this too. Delete the files listed under "Removing the kit" in `CLAUDE.md`, put back your saved Harmonium settings, and restart Home Assistant.

## License

MIT, in `LICENSE`. Harmonium is not part of this kit and has its own license (GPL-3.0).
