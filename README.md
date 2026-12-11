# Hora

World time at a glance, for travelers and remote teams.

- **Landing page:** giant live clock, sunrise and sunset, your cities as cards.
- **App, Studio style:** World Time list, big clock with rolling seconds, map with a UTC ruler, search.
- **App, Digital style:** dotted globe with weather and a sun arc, a board ordered by UTC offset, an oversized clock with a city dial, and a city poster.

Everything runs offline except weather (Open-Meteo) and city photos (Wikipedia).

## Get it

- **Android:** download `hora-universal.apk` from [Releases](../../releases/latest). Works on Android 8 and newer, Pixel 8 included.
- **Web:** open `index.html` for the landing page and `app/` for the app. Deploy the repo root to Netlify or GitHub Pages; no build step.

## Develop

```sh
python3 -m http.server 8000     # then open http://localhost:8000
npm install --no-save playwright && node tests/web.test.js
ANDROID_HOME=... android/build.sh   # writes build/android/hora-universal.apk
```

Releases are signed with the key in the `HORA_SIGNING_P12` repository secret (base64 PKCS12, alias `hora`, password `android`) so updates install over older versions.

See [docs/PLAN.md](docs/PLAN.md) for the design map and interactions.

## Credits

Map data: Natural Earth (public domain) via world-atlas. Fonts: Space Grotesk, Space Mono, Orbitron (SIL OFL 1.1). Weather: Open-Meteo. Photos: Wikipedia and Wikimedia Commons contributors.

MIT License.
