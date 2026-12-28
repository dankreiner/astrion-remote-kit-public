# Changes

## 1.2.6 (December 28, 2026)

- Now Playing no longer blanks and reloads itself about twice a minute while the recently watched list refreshes.
- Now Playing on Google TV and Android TV shows the resolution being played: 4K, 1080p, 720p and so on.
- HDR10 is noticed on the Google TV Streamer.
- The setup wizard warns when a TV can't report its volume, which would leave the volume bar empty, and asks for the speaker.
- Shows the remote lists under a short name (such as "Harry Potter") find their Rotten Tomatoes scores by the full name while they play.

## 1.2.5 (December 28, 2026)

- When Rotten Tomatoes has a page for a title but no score yet, the remote shows "--" in place of the score, as Rotten Tomatoes does.

## 1.2.4 (December 28, 2026)

- Fixed: Dolby Vision was not noticed on the Google TV Streamer and other TVs with the same kind of chip.
- New: Now Playing can show the sound format, such as Dolby Atmos, when the TV plays through a Sonos home theater speaker. The wizard offers it when it finds one.
- Fixed: titles that start with "The" could miss their Rotten Tomatoes audience score.
- A remote that is left open now loads updates by itself within a minute or two. The first time, close and reopen it once.

## 1.2.3 (December 27, 2026)

- Screen titles no longer start with "New Room".
- More Now Playing backgrounds: live shows with a host in the title (such as "SportsCenter With Scott Van Pelt"), and Netflix titles that only had the plain card.
- Prime Video no longer shows an unrelated picture when it gives no title.
- The wizard stops with a clear message if a TV was renamed in Home Assistant after the wizard found it.

## 1.2.2 (December 27, 2026)

- Fixed: Home Assistant said "Astrion Rotten Tomatoes scores" had errors ("Only one type can be specified") and turned the script off, so no scores appeared.

## 1.2.1 (December 20, 2026)

- Clearer Rotten Tomatoes icons on Now Playing, with separate ones for good and bad scores, named Tomatometer (critics) and Popcornmeter (audience).
- The scores no longer cover a long Now Playing label.
- Certified Fresh and Verified Hot are marked by name.
- The same scores on the recently watched posters.

## 1.2.0 (December 20, 2026)

- Rotten Tomatoes scores, critics and audience, along the top of Now Playing for shows and movies. Nothing shows when the title or year does not match.
- Fixed: the swipe pad could keep pressing a direction after you let go, if the screen redrew while your finger was down.
- Fixed: touching the swipe pad, or Back and Home under it, now stops a running Rewind or Fast-forward, like the other keys do.

## 1.1.0 (December 19, 2026)

- Setup wizard for Windows (`Astrion-Setup-Windows.exe`) and Mac (`Astrion-Setup-Mac.dmg`). It finds your TVs, installs everything into Home Assistant, makes the dashboard, and remembers your answers for updates.
- The wizard installs the recently watched app on your Android TVs, and saves your own Netflix, Prime Video and Hulu cookies into Home Assistant for watch history.
- The swipe pad needs a shorter slide for each step, so it reacts to lighter swipes.

## 1.0.0 (December 19, 2026)

- First release.
- Swipe pad under Now Playing on every TV screen: slide to move, hold to keep going, tap to select, with Back and Home buttons. Apple TVs use their own keys.
- The remote signs itself back in when its Home Assistant sign-in expires, instead of showing the "Connect to Home Assistant" screen.
- The four colored keys are blank on the plain remote picture.
