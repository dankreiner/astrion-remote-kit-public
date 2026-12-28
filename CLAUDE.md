# Setup guide for Claude

You are installing a TV remote into this person's Home Assistant. Work through the steps in order. Finish and check each one before the next. Explain things in plain words; they may not be technical.

If they have Home Assistant OS and just want it installed, suggest the setup wizard first (README.md). It does steps 4 to 7 and the recently watched app for them. Use this guide when they prefer it, when they are not on Home Assistant OS, or when the wizard stops with a problem.

## Rules

- **Secrets.** Never ask for a password or token in chat, and never print one. They create a long-lived token themselves (their Home Assistant profile → Security) and set `HA_URL` and `HA_TOKEN` in the terminal you run commands from. Suggest they delete the token when setup is done.
- **Cookies count as passwords.** Follow `NOW-PLAYING.md`: they copy and save cookies themselves, and you never open `secrets.yaml`.
- **Their part.** They do sign-ins, pairing codes, and the "Allow debugging?" prompt on each TV.
- **Back up first.** Do not change anything until they confirm a full Home Assistant backup exists. Save a copy of any file before editing it.
- **Ask before** restarting Home Assistant, replacing a file that already exists, or installing anything on a TV.
- **Never guess a device.** If two devices could match, ask them, or have them press a button on the real remote and see which one changes.
- **Edit the source, not the output.** Change `kit.config.json` and build again. Do not edit anything in `out/`.
- Say plainly when something does not work or was not tested.

## What is in the kit

| File | Purpose |
|---|---|
| `kit.config.example.json` | Template for their devices. Copy to `kit.config.json`. |
| `build.mjs` | Checks the config and writes the Home Assistant files into `out/`. Refuses to build while a blank is left. |
| `check-entities.mjs` | Checks that each device exists in Home Assistant. Read-only. |
| `harmonium-config.mjs` | `get` saves their Harmonium settings. `put` sends a merged copy back. |
| `merge-harmonium.mjs` | Adds the kit's screens to the saved copy, on this computer only. |
| `NOW-PLAYING.md` | Setup for each streaming service. Use it after step 7. |
| `src/` | The page and the Home Assistant templates. |
| `optional/watch-next/` | Source of a small Android TV app for the recently watched row. |
| `wizard/` | The setup wizard (`node wizard/wizard.cjs`), and the built recently watched app it installs. The release exe and Mac app run the same file. |

## Step 1. Look at what they have

Ask, or find out:

1. Home Assistant's address and version, and whether it is Home Assistant OS, Container or Core. The kit assumes its files live in `/config`.
2. Each TV or streaming box: its name, its brand, and whether it is Google TV / Android TV or Apple TV. Roku, Fire TV, Samsung and LG sets are not supported by this kit.
3. What changes the volume for each TV: the TV itself, a soundbar, or a receiver.
4. How files get into `/config` (Samba, Studio Code Server, SSH).
5. Which optional features they want (see step 4).

## Step 2. Add the integrations

Add what is missing under Settings → Devices & services:

| Device | Integration | Needed for |
|---|---|---|
| Google TV / Android TV | **Android TV Remote** | Buttons. Gives a `remote.` and a `media_player.` entity. |
| Google TV / Android TV | **Android Debug Bridge** | Now Playing details, scrubbing, reliable app launch. Gives a second `media_player.` entity. |
| Apple TV | **Apple TV** | Everything. Gives a `remote.` and a `media_player.` entity. |

For Android Debug Bridge, on the TV: Settings → System → About, press **Android TV OS build** seven times, then turn on **USB debugging** or **Network debugging** under Developer options. Names vary by brand. They accept the prompt on the TV and tick "Always allow". Give the TV a fixed address in the router if they can, because this integration uses the address. Without it, leave `adb` out; the remote still works with a plain Now Playing tile.

**Check:** Developer tools → Actions, `remote.send_command` with command `HOME` (Android) or `home` (Apple TV). The TV reacts.

## Step 3. Install Harmonium

1. HACS → ⋮ → Custom repositories → add `skavan/harmonium`, type **Integration**. Download it and restart.
2. Settings → Devices & services → Add integration → **Harmonium**.
3. Harmonium Studio in the sidebar asks for a token the first time. They enter it.

The kit was tested with Harmonium 0.87.0. If a newer version is offered, install it, but tell them it is untested and watch for problems in step 7.

**Check:** `http://<their address>:8123/local/harmonium/index.html` opens.

## Step 4. Fill in the config and build

Copy `kit.config.example.json` to `kit.config.json`. For each TV:

- `key`: a short lowercase id, such as `den`. It becomes part of entity names, so do not change it later.
- `name`: what they call the TV.
- `type`: `android_tv` or `apple_tv`.
- `remote`: the `remote.` entity from Android TV Remote or Apple TV.
- `player`: the `media_player.` entity from that **same** integration.
- `adb`: the `media_player.` entity from Android Debug Bridge. Android only; leave the line out if there is none.
- `volume`: whatever changes the sound. Leave it out to use the TV itself. Many streaming boxes never report a volume level, and then the volume bar stays empty, so set the soundbar, speaker or receiver here. `check-entities.mjs` points this out.
- `audioFormat`: optional. The `sensor.…_audio_input_format` of a Sonos home theater speaker. It adds the sound format (Dolby Atmos, Digital Plus and so on) to Now Playing. On Android it needs `adb`.
- `appleTvApp`: Android only. Keep the example value, except on Sony sets, which usually use `com.apple.atve.sony.appletv`.

Then:

- `start`: the key of the TV shown first.
- `features.nowPlaying`: show, season, episode, picture and Rotten Tomatoes scores. It sends titles to public websites (listed in README.md). Tell them, and let them choose.
- `features.compress`: makes the remote load faster. Keep it on.
- `features.liveGuide`: YouTube TV guide button. Turn on only if they have YouTube TV.
- `features.watchNext`: recently watched row. Leave off at first; see "Optional" below.
- `features.timing`: writes one line to the log with how long each open took. Only for tracking down slowness.
- `tabs`: links at the top, for example `{ "label": "Lights", "path": "/lovelace/lights" }`.
- `shortcuts`: the Light, Cover, Music and Climate keys. Each is a dashboard path or a Harmonium screen id. Empty means "not set up yet".
- `services`: leave these `false` for now. Turn them on later with `NOW-PLAYING.md`.
- `colorKeys`: the four colored keys on the bottom row. The job shows in small letters under each light.
  - `last_app` (red): goes back to the app used before this one. It starts working after they have opened two apps.
  - `next_episode` (green): sends Next. Some apps ignore it.
  - `subtitles` (blue): turns subtitles on or off. It works HBO Max's own menu, and switches the TV's captions setting for other apps, which some apps ignore. It needs `adb`. Without it, the key opens quick settings; on Apple TV it opens the app switcher.
  - `sleep` (yellow): each press steps through 30, 60 and 90 minutes, then off. The TV turns off when time is up.
  - Also available: `app_switcher` (Apple TV), `quick_settings`, `rewind`, `play_pause`, `forward`, or their own script: `{ "label": "Movie", "run": "script.movie_night" }`. Use `""` for no job.
- `picture`: always `plain`, a simple drawing with words on the keys. This public kit has no logos. They can add their own with `appLogos` and `channelLogos` (name → picture address).
- `appKeys`: changes an app key, for example `"app_dazn": ["Tubi", "com.tubitv"]`. The keys are `app_hbomax`, `app_youtubetv`, `app_netflix`, `app_vidhub`, `app_paramountplus`, `app_youtube`, `app_plex`, `app_dazn`, `app_appletv`, `app_spotify`, `app_peacock`, `app_instagram`, `app_hulu`, `app_disneyplus`, `app_primevideo` and `app_espn`. With `photo`, a changed key gets a label over the printed logo. On Apple TV the name must match the app's name in the player's `source_list`.

Run:

```
node check-entities.mjs
node build.mjs
```

**Check:** every line says `ok`, and the build prints a dashboard address. Keep that address for step 7.

## Step 5. Copy the files

If any `services` are on, their lines must already be in `secrets.yaml` (see `NOW-PLAYING.md`).

Copy everything inside `out/homeassistant/` into `/config`, keeping the folders. Check first whether any of those files already exist.

`configuration.yaml` needs this. If there is already a `homeassistant:` section, add only the `packages:` line to it:

```yaml
homeassistant:
  packages: !include_dir_named packages
```

If they already use packages from another folder, put `astrion_kit.yaml` there instead.

**Check:** Developer tools → YAML → Check configuration passes. Then ask to restart. After the restart, Settings → Automations lists the ones starting with "Astrion", and the log has no errors that mention `astrion`.

## Step 6. Add the screens to Harmonium

```
node harmonium-config.mjs get current.json
node merge-harmonium.mjs current.json merged.json
node harmonium-config.mjs put merged.json current.json
```

Read the merge output to them before the last command. It replaces the Astrion remote's picture and adds screens. It does not change their other screens. `put` stops if the settings changed in the meantime.

Keep `current.json`. It is the way back: `get` a fresh `now.json`, then `put current.json now.json`.

**Check:** the last command says "Saved, and read back the same."

## Step 7. Make the dashboard

Settings → Dashboards → Add dashboard → **Webpage**. The address is the one the build printed, for example `/local/harmonium/astrion.html?v=1234567890`. Use the path only, without `http://`, so it works at home and away.

After every later build, copy the files again and update this address. The number at the end is what makes phones load the new version.

**Check, for each TV, with them watching the screen:**

1. The remote appears and the dot at the top right of its screen turns green.
2. Direction pad, OK, Back and Home.
3. Volume and Mute change the right device.
4. Play/Pause. On Android TV, Rewind keeps moving until Play is pressed.
5. Two app keys they actually use.
6. Now Playing: start an episode in HBO Max or Disney+, wait 15 seconds, and look for the show, season and episode.
7. The four colored keys. For the sleep timer, check the number under the key changes, then press until it goes back to "Sleep".
8. The phone app, not only the computer.

Report what worked and what did not. Then offer `NOW-PLAYING.md` for the services they use.

## Optional: recently watched row

This needs a small app on one Android TV, because other apps cannot read that list. It has no internet permission, and only the debugging connection can read the list. Explain that and get a clear yes before building or installing it.

1. Build it with `optional/watch-next/build.sh`. It needs a JDK 17 and the Android SDK. Keep the `signing.keystore` file it makes.
2. Install it with `adb install build/watchnext.apk`.
3. Run `adb shell pm grant local.astrion.watchnext android.permission.READ_TV_LISTINGS`.
4. Check with `adb shell content query --uri content://local.astrion.watchnext`. A long line of text with `b64=` is right.
5. Set `watchNext` to `true`, then repeat steps 4 to 7. The row appears on every Android TV that has `adb`, so install the app on each one.

## Updating to a new version

Use this when they already have the kit installed and ask to update it.

1. Read `CHANGELOG.md` to them: the entries newer than the version they have. Their installed version is in `kit.config.json` under `"kitVersion"` if it is there; otherwise ask, or treat everything as new.
2. Check that their `kit.config.json` is in this folder. If it is not, ask them to copy it from the old folder. Do not start again from the example.
3. Compare their `kit.config.json` with `kit.config.example.json`. If the example has new settings, explain each one and ask before adding it.
4. Build (Step 4), copy the files (Step 5), and add the screens again (Step 6). Keep the `current.json` from Step 6 as the way back.
5. Update the dashboard address with the new number the build printed (Step 7). Phones load the new version after one swipe-down refresh.
6. Do the Step 7 checks for one TV at least, then set `"kitVersion"` in `kit.config.json` to the new version.

## If something is wrong

| Problem | Look at |
|---|---|
| "Disconnected" or a request for a token | Open the remote through the dashboard, not the bare address. The dashboard lends it their sign-in. |
| Old version keeps showing | The number at the end of the dashboard address was not updated. |
| A button does nothing | Try the same action in Developer tools → Actions. If that fails too, it is the TV or the integration. |
| App key does nothing on Android TV | The app's id differs on that TV. List them with the action `androidtv.adb_command` and the command `pm list packages -3`, then set `appKeys`. |
| Now Playing is empty | Check the `adb` entity is not unavailable. Re-accept the prompt on the TV. Look at `sensor.astrion_<key>_now_playing`. |
| No season or episode | The app may not share the title, or TVmaze may not have that episode. The kit leaves it blank instead of guessing. |
| It broke after a Harmonium update | Restart Home Assistant once. If it stays broken, go back to the Harmonium version that worked. |

## Removing the kit

Put back `current.json` (step 6) and delete the dashboard. Delete any `astrion_..._cookie` lines from `secrets.yaml`. Delete `packages/astrion_kit.yaml`, `custom_templates/astrion_episode.jinja` and `astrion_compress.py` from `/config`. In `/config/www/harmonium`, delete `astrion.html`, `astrion-devices.js`, `skins/user/astrion_kit.webp` or `.svg`, the `astrion-images` folder, `astrion-config.json`, `astrion-config.json.gz`, `astrion-config.tag` and `index.html.gz`. Leave the rest of that folder, which belongs to Harmonium. Restart.
