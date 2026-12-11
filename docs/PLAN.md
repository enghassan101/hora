# Hora: plan and design map

Hora is a world time app for travelers and remote teams. It ships as one codebase:
a landing page, a mobile web app (PWA) and an Android APK that wraps the same files.

## What maps to which design

| Design | Built as | File |
|---|---|---|
| Desktop page: giant clock, sun line, 12h/24h, city title, four city cards | Landing page | `index.html`, `landing.css`, `landing.js` |
| Walkthrough screen 1: World Time list with photo strip and + button | Studio style, World tab | `app/` |
| Walkthrough screen 2: big hours and minutes, rolling seconds, city name, sun times | Studio style, Clock tab | `app/` |
| Walkthrough screen 3: country map, red meridian, black city card, UTC ruler | Studio style, World tab, second page | `app/` |
| Search button in the bottom bar | Studio style, Search tab | `app/` |
| Dotted globe with weather, date, sunrise and sunset arc | Digital style, page 1 | `app/` |
| Multi city board ordered by UTC offset with city photo | Digital style, page 2 | `app/` |
| Oversized h / min / sec clock with city dial | Digital style, page 3 | `app/` |
| City poster with vertical clocks and date card | Digital style, page 4 | `app/` |

The two styles are switched in Settings (tap the logo). Both share the same saved cities,
and so does the landing page in the same browser.

## Interactions

- 12h / 24h toggle on every screen, saved.
- World list: tap a card to select it (turns black), tap again to open its clock, swipe left to remove (with Undo).
- Clock: swipe sideways to move through saved cities. Seconds roll like a wheel.
- Map: drag the map or scroll the UTC ruler; it snaps to whole offsets, highlights the country and shows the time. Night land is hatched. Tap the card to add or open that city.
- Search: by city, country, zone or "UTC+5". Tap a row to add and open it.
- Digital: swipe between the four pages or use the four dot menu. Drag the globe to spin it, double tap to recenter on home. Drag the dial to switch city. Tap the poster for the next city. Digits roll on change.
- Settings: style, clock format, °C/°F, home city, "Use my location".
- Android: back button closes sheets and returns to the main screen; light haptics on selection.

## Data

- Times and daylight saving: the phone's own time zone database (Intl API). Works offline.
- Sunrise, sunset, day length, sun position: computed on the device.
- Weather: Open-Meteo, no key, cached 30 minutes.
- City photos: the lead image of the city's Wikipedia page, loaded on the device and cached. A drawn gradient stands in offline.
- Map and globe: Natural Earth (public domain) via world-atlas, shipped in `app/data/`.
- Fonts: Space Grotesk, Space Mono and Orbitron (SIL Open Font License, in `fonts/`).

## Build and release

- `tests/web.test.js` checks both app styles on a Pixel 8 sized screen and the landing page on desktop.
- `android/build.sh` builds `hora-universal.apk` with plain SDK tools (no Gradle). No native code, so one APK fits every phone.
- GitHub Actions (`.github/workflows/build.yml`) runs the tests, builds the APK, boots an Android emulator to launch it, then publishes a GitHub Release on every push to `main`.
- The website can be hosted on Netlify (`netlify.toml`, publish directory is the repo root) or on GitHub Pages, which the workflow deploys once the repository is public.

## Next ideas

- Home screen widget on Android.
- Meeting planner: drag a time on one city and see it everywhere.
- Custom photo per city.
