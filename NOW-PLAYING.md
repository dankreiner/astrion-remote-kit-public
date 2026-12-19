# Now Playing, service by service

Get the basic remote working first (`CLAUDE.md`, steps 1 to 7). Then add services one at a time, and check each before the next.

All of this is for Google TV and Android TV with an `adb` entity. Apple TV is at the end.

## At a glance

| Service | What to set up | What the tile shows |
|---|---|---|
| HBO Max, Disney+ | Nothing extra | Show, season, episode, picture |
| Paramount+, Peacock | Nothing extra | Whatever the app shares, plus episode and picture when they can be found |
| YouTube TV | Nothing extra | Show and channel. Games show both teams. |
| YouTube | Nothing extra | Video title, channel, thumbnail |
| Apple TV app | One setting on Sony TVs | Show, season, episode, picture |
| Spotify | Spotify or Google Cast in Home Assistant, for album covers | Song, artist, cover |
| Plex, VidHub | Plex integration, plus one line per TV | Show, season, episode, picture |
| Netflix | Your Netflix cookie | Show, season, episode, picture |
| Prime Video | Your Amazon cookie | Show, season, episode, picture |
| Hulu | Your Hulu cookie | Show, season, episode, picture |

Every service needs `features.nowPlaying` set to `true`.

After any change to `kit.config.json`: run `node build.mjs`, copy the files, restart Home Assistant, and update the number at the end of the dashboard address.

## Services that need nothing extra

**HBO Max, Disney+, Paramount+, Peacock.** Start an episode and wait 15 seconds. If the title shows but the season does not, the episode guide could not match the name. Turning on `watchNext` adds a second source for HBO Max and Disney+.

**YouTube TV.** Play a live channel. The tile shows the program and the channel's logo or picture.

**YouTube.** Play a video. The thumbnail follows a few seconds after the title.

## Apple TV app (on an Android TV)

The kit reads the title's id from the app's own log, then opens its public Apple page.

1. Find the app's id: run the action `androidtv.adb_command` with the command `pm list packages | grep atve`.
2. Put that id in the TV's `appleTvApp`. Most sets use `com.apple.atve.androidtv.appletv`. Sony sets usually use `com.apple.atve.sony.appletv`.

**Check:** play an episode. The tile should leave "Apple TV" and show the title.

## Spotify

The song and artist need nothing extra. For the album cover, Home Assistant needs a player that shows the same song:

1. Add the **Spotify** integration and sign in, or add **Google Cast** if the TV shows up there.
2. Play a song on the TV. In Developer tools → States, that player should show the same title and an `entity_picture`.

The kit finds the matching player by its title. There is nothing to put in the config.

## Plex and VidHub

1. Add the **Plex Media Server** integration and sign in.
2. Play something in Plex on the TV. A new `media_player.` entity appears for that app on that TV. Do the same in VidHub if it plays from your Plex server.
3. Add the entity to that TV in `kit.config.json`:

```json
"plex": "media_player.plex_for_android_tv_den",
"vidhub": "media_player.vidhub_den"
```

Use the real names from Developer tools → States. Each TV needs its own.

VidHub playing straight from a network folder, without Plex, does not work with this kit.

**Check:** the tile matches what Plex is playing, and changes to paused when you pause.

## Netflix, Prime Video and Hulu

These apps do not tell the TV what is playing. The kit reads the newest entry in **your own** watch history on their website instead. To do that, Home Assistant needs your signed-in browser cookie for that site.

**Read this first:**

- **A cookie works like a password.** Anyone who has it can use your account. The Amazon cookie covers your whole Amazon account, including shopping. Skip Prime Video if that bothers you.
- It stays in `secrets.yaml` on your Home Assistant, and goes into your Home Assistant backups. Never paste it into a chat, an email or any other file.
- It is sent only to the site it came from.
- This is not an official feature of these services. It can stop working, and it may go against their terms. It is your choice.
- Cookies run out. When a tile goes back to showing only "Netflix", copy a fresh one.
- The tile follows your history, so a title you just watched on your phone can show up. Netflix history belongs to one profile.
- It is written for US accounts with the site in English.

**For Claude:** the person does steps 1 to 4 themselves. Do not ask for the cookie, do not open `secrets.yaml`, and do not read their browser. To check it is there, count the lines only: `grep -c "^astrion_netflix_cookie:" secrets.yaml`.

### 1. Open the right page

Use Chrome or Edge on a computer, signed in.

| Service | Page to open |
|---|---|
| Netflix | `https://www.netflix.com/settings/viewed`. Pick the profile you use on the TV first. |
| Prime Video | `https://www.amazon.com/gp/video/settings/watch-history` |
| Hulu | `https://www.hulu.com/hub/home` |

Check that you can see your account on the page. Netflix and Amazon should show your history.

### 2. Copy the cookie

1. Press **F12**, then click **Network**.
2. Press **F5** to reload the page.
3. Click the right request in the list:
   - Netflix: the one named `viewed`, near the top.
   - Prime Video: the one named `watch-history`, near the top.
   - Hulu: type `discover.hulu.com` in the filter box and click any result.
4. Under **Headers**, find **Request Headers**, then the line named **Cookie**.
5. Right-click its value and copy it. It is very long. Copy only the value, not the word "Cookie".

### 3. Put it in secrets.yaml

Open `/config/secrets.yaml` in your file editor and add a line for each service you use. Keep it on one line, inside single quotes:

```yaml
astrion_netflix_cookie: 'paste here'
astrion_prime_cookie: 'paste here'
astrion_hulu_cookie: 'paste here'
```

If the cookie itself contains a single quote, type that quote twice.

### 4. Clear your clipboard

Copy any other word, so the cookie is not pasted somewhere by accident.

### 5. Turn the service on

In `kit.config.json`, set only the ones you added:

```json
"services": { "netflix": true, "primevideo": false, "hulu": false }
```

Build, copy the files, and run Check configuration. **If a service is on and its line is missing from `secrets.yaml`, Home Assistant reports an error. Fix that before restarting.** Then restart.

### 6. Check it

Play an episode for a minute or two. These sites update their history late, so it can take a few minutes.

Still only the app's name? In Developer tools → Actions, run the one for that service and turn on the response:

| Service | Action |
|---|---|
| Netflix | `rest_command.astrion_netflix_viewed` |
| Prime Video | `rest_command.astrion_prime_history` |
| Hulu | `rest_command.astrion_hulu_history` |

- **200 with your titles in it:** the cookie works. Wait for the history to update.
- **200 with a sign-in page, or 401 or 403:** the cookie is wrong or has run out. Copy it again.

The response can contain account details. Read it on your own screen and do not paste it into a chat.

After changing only a cookie, run the action `rest_command.reload`. No restart is needed.

**Netflix extra.** Netflix does not always add a show you go back to. The small list button on the Netflix tile shows today's titles, so you can pick the right one.

### To undo it

Set the service to `false`, build, copy and restart. Delete its line from `secrets.yaml`. To make sure the old cookie is dead, sign out of all devices on that service's website.

## Apple TV

Add the Apple TV integration and nothing else. Apple TV shares the title for many apps, and the kit looks up the season and episode when the app does not give them.

Some apps share little or nothing, and then the tile shows what Apple TV reports. The cookie services above work only on Android TV.
