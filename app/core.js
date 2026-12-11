/* Hora core: time zones, sun times, saved state, photos and weather. Shared by the app and the landing page. */
(function () {
  "use strict";
  var cities = window.CITIES || [];
  var byId = {};
  cities.forEach(function (c) { byId[c.id] = c; });

  /* ---------- time ---------- */
  var partFmt = {};
  function fmtFor(tz) {
    if (!partFmt[tz]) {
      partFmt[tz] = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
        hour: "numeric", minute: "numeric", second: "numeric", weekday: "long"
      });
    }
    return partFmt[tz];
  }
  /** Wall clock of a zone at a moment: {y, mo, d, h, m, s, wd}. */
  function parts(tz, ms) {
    var out = {};
    fmtFor(tz).formatToParts(new Date(ms)).forEach(function (p) { out[p.type] = p.value; });
    return { y: +out.year, mo: +out.month, d: +out.day, h: +out.hour % 24, m: +out.minute, s: +out.second, wd: out.weekday };
  }
  /** Offset from UTC in minutes, daylight saving included. */
  function offset(tz, ms) {
    var p = parts(tz, ms);
    var asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.m, p.s);
    return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
  }
  function utcLabel(min, spaced) {
    var sign = min < 0 ? "-" : "+", a = Math.abs(min), h = Math.floor(a / 60), m = a % 60;
    return "UTC" + (spaced ? " " : "") + sign + h + (m ? ":" + pad(m) : "");
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  /** Hours and minutes for display; 12h keeps the leading zero like the designs. */
  function hm(p, h24) {
    var h = p.h;
    if (!h24) { h = h % 12; if (h === 0) h = 12; }
    return { h: pad(h), m: pad(p.m), s: pad(p.s), ap: p.h < 12 ? "am" : "pm" };
  }
  function clock(p, h24, withSeconds) {
    var t = hm(p, h24);
    return t.h + ":" + t.m + (withSeconds ? ":" + t.s : "");
  }

  /* ---------- sun ---------- */
  var RAD = Math.PI / 180, DAY = 864e5, J1970 = 2440588, J2000 = 2451545;
  function solar(ms) {
    var d = ms / DAY - 0.5 + J1970 - J2000;
    var M = RAD * (357.5291 + 0.98560028 * d);
    var C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    var L = M + C + RAD * 102.9372 + Math.PI;
    return { d: d, M: M, L: L, dec: Math.asin(Math.sin(RAD * 23.4397) * Math.sin(L)) };
  }
  /** Sunrise and sunset (UTC ms) for the city's current local day. polar: "day" or "night" when the sun never crosses. */
  function sunTimes(city, ms) {
    var p = parts(city.tz, ms);
    var noonGuess = ms - ((p.h * 60 + p.m) * 60 + p.s) * 1000 + 12 * 36e5;
    var lw = -city.lon * RAD, phi = city.lat * RAD;
    var d = noonGuess / DAY - 0.5 + J1970 - J2000;
    var n = Math.round(d - 0.0009 - lw / (2 * Math.PI));
    var ds = 0.0009 + lw / (2 * Math.PI) + n;
    var M = RAD * (357.5291 + 0.98560028 * ds);
    var C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    var L = M + C + RAD * 102.9372 + Math.PI;
    var dec = Math.asin(Math.sin(RAD * 23.4397) * Math.sin(L));
    var jnoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
    var toMs = function (j) { return (j + 0.5 - J1970) * DAY; };
    var cosw = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (cosw > 1) return { polar: "night", noon: toMs(jnoon) };
    if (cosw < -1) return { polar: "day", noon: toMs(jnoon) };
    var w = Math.acos(cosw);
    var a = 0.0009 + (w + lw) / (2 * Math.PI) + n;
    var jset = J2000 + a + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
    var jrise = jnoon - (jset - jnoon);
    return { rise: toMs(jrise), set: toMs(jset), noon: toMs(jnoon) };
  }
  /** Sun altitude above the horizon in degrees, for day or night and the globe/map shading. */
  function subsolar(ms) {
    var s = solar(ms);
    var utcH = ((ms % DAY) + DAY) % DAY / 36e5;
    // equation of time in minutes (simple form, within a minute)
    var B = 2 * Math.PI * ((s.d % 365.2422 + 365.2422) % 365.2422 - 79) / 365.2422;
    var eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    return { lat: s.dec / RAD, lon: ((((12 - utcH) * 15 - eot / 4) % 360) + 540) % 360 - 180 };
  }
  function altitude(lat, lon, ms) {
    var ss = subsolar(ms);
    var c = Math.sin(lat * RAD) * Math.sin(ss.lat * RAD) + Math.cos(lat * RAD) * Math.cos(ss.lat * RAD) * Math.cos((lon - ss.lon) * RAD);
    return Math.asin(Math.max(-1, Math.min(1, c))) / RAD;
  }
  function isDay(city, ms) { return altitude(city.lat, city.lon, ms) > -0.833; }
  function daylight(city, ms, h24) {
    var t = sunTimes(city, ms);
    if (t.polar) return { rise: null, set: null, length: t.polar === "day" ? "24h 00m" : "0h 00m", text: t.polar === "day" ? "Sun all day" : "No sunrise" };
    var len = Math.round((t.set - t.rise) / 60000);
    return {
      rise: t.rise, set: t.set,
      riseText: clock(parts(city.tz, t.rise), h24), setText: clock(parts(city.tz, t.set), h24),
      riseAp: hm(parts(city.tz, t.rise), false).ap, setAp: hm(parts(city.tz, t.set), false).ap,
      length: Math.floor(len / 60) + "h " + pad(len % 60) + "m"
    };
  }

  /* ---------- state ---------- */
  var KEY = "hora.v1";
  function guessHome() {
    var tz = "";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { }
    if (!tz || /^(UTC|GMT|Etc\/)/.test(tz)) return "london";
    var hit = cities.filter(function (c) { return c.tz === tz; })[0];
    if (!hit) {
      var off = offset(tz || "UTC", Date.now());
      hit = cities.filter(function (c) { return offset(c.tz, Date.now()) === off; })[0];
    }
    return (hit || byId.london).id;
  }
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
    if (!s || !Array.isArray(s.cities)) {
      var home = guessHome();
      var start = [home, "los-angeles", "new-york", "london", "paris", "tokyo", "sydney"];
      s = { cities: start.filter(function (id, i) { return byId[id] && start.indexOf(id) === i; }), home: home, selected: home, h24: true, style: "studio", unit: "C" };
    }
    s.cities = s.cities.filter(function (id) { return byId[id]; });
    if (!byId[s.home]) s.home = s.cities[0] || "london";
    if (!byId[s.selected]) s.selected = s.home;
    return s;
  }
  var state = load();
  var listeners = [];
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { }
    listeners.forEach(function (fn) { fn(state); });
  }
  function addCity(id) {
    if (byId[id] && state.cities.indexOf(id) < 0) state.cities.push(id);
    state.selected = id; save();
  }
  function removeCity(id) {
    if (state.cities.length <= 1) return false;
    state.cities = state.cities.filter(function (c) { return c !== id; });
    if (state.selected === id) state.selected = state.cities[0];
    if (state.home === id) state.home = state.cities[0];
    save(); return true;
  }
  function search(q) {
    q = (q || "").trim().toLowerCase();
    var now = Date.now();
    return cities.filter(function (c) {
      return !q || c.name.toLowerCase().indexOf(q) >= 0 || c.region.toLowerCase().indexOf(q) >= 0 || c.tz.toLowerCase().indexOf(q) >= 0
        || utcLabel(offset(c.tz, now)).toLowerCase() === q.replace(/\s/g, "");
    }).sort(function (a, b) {
      var sa = a.name.toLowerCase().indexOf(q) === 0 ? 0 : 1, sb = b.name.toLowerCase().indexOf(q) === 0 ? 0 : 1;
      return sa - sb || offset(a.tz, now) - offset(b.tz, now) || a.name.localeCompare(b.name);
    });
  }
  function byOffset(ids) {
    var now = Date.now();
    return ids.map(function (id) { return byId[id]; }).filter(Boolean)
      .sort(function (a, b) { return offset(a.tz, now) - offset(b.tz, now) || a.name.localeCompare(b.name); });
  }

  /* ---------- photos (Wikipedia lead image, loaded on the device) ---------- */
  var PHOTO_KEY = "hora.photos2";
  var photoCache = {};
  try { photoCache = JSON.parse(localStorage.getItem(PHOTO_KEY)) || {}; } catch (e) { }
  var pending = {};
  var COMMONS = "https://commons.wikimedia.org/wiki/Special:FilePath/";
  function photo(city, cb) {
    var f = window.PHOTOS && window.PHOTOS[city.id];
    if (f) {
      var e = encodeURIComponent(f);
      cb({ small: COMMONS + e + "?width=330", large: COMMONS + e + "?width=1280", page: "https://commons.wikimedia.org/wiki/File:" + e });
      return;
    }
    if (photoCache[city.id] !== undefined) { cb(photoCache[city.id]); return; }
    if (pending[city.id]) { pending[city.id].push(cb); return; }
    pending[city.id] = [cb];
    var done = function (v) {
      if (v !== undefined) {
        photoCache[city.id] = v;
        try { localStorage.setItem(PHOTO_KEY, JSON.stringify(photoCache)); } catch (e) { }
      }
      (pending[city.id] || []).forEach(function (f) { f(v || null); });
      delete pending[city.id];
    };
    if (!window.fetch || navigator.onLine === false) { done(); return; }
    fetch("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(city.wiki))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var t = j && j.thumbnail && j.thumbnail.source;
        if (!t) { done(null); return; }
        done({
          small: t.replace(/\/\d+px-/, "/330px-"),
          large: t.replace(/\/\d+px-/, "/1280px-"),
          page: j.content_urls && j.content_urls.mobile ? j.content_urls.mobile.page : "https://en.wikipedia.org/wiki/" + city.wiki
        });
      })
      .catch(function () { done(); });
  }
  /** A drawn stand-in while a photo loads or when offline: dusk gradient in the city's own hue. */
  function placeholder(city) {
    var h = 0;
    for (var i = 0; i < city.name.length; i++) h = (h * 31 + city.name.charCodeAt(i)) % 360;
    return "linear-gradient(170deg, hsl(" + (h % 60 + 190) + ",30%,78%) 0%, hsl(" + (h % 40 + 20) + ",85%,62%) 55%, hsl(" + (h % 50 + 220) + ",25%,22%) 100%)";
  }

  /* ---------- weather (Open-Meteo, no key) ---------- */
  var WX_KEY = "hora.weather";
  function weather(city, cb) {
    var cache = {};
    try { cache = JSON.parse(localStorage.getItem(WX_KEY)) || {}; } catch (e) { }
    var hit = cache[city.id];
    if (hit && Date.now() - hit.at < 30 * 60000) { cb(hit.c); return; }
    if (hit) cb(hit.c);
    if (!window.fetch) return;
    fetch("https://api.open-meteo.com/v1/forecast?latitude=" + city.lat + "&longitude=" + city.lon + "&current=temperature_2m")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.current) return;
        cache[city.id] = { at: Date.now(), c: j.current.temperature_2m };
        try { localStorage.setItem(WX_KEY, JSON.stringify(cache)); } catch (e) { }
        cb(cache[city.id].c);
      })
      .catch(function () { });
  }
  function temp(c, unit) {
    if (c === null || c === undefined) return "--°" + unit;
    return Math.round(unit === "F" ? c * 9 / 5 + 32 : c) + "°" + unit;
  }

  window.Hora = {
    cities: cities, byId: byId, parts: parts, offset: offset, utcLabel: utcLabel, pad: pad, hm: hm, clock: clock,
    MONTHS: MONTHS, sunTimes: sunTimes, subsolar: subsolar, altitude: altitude, isDay: isDay, daylight: daylight,
    state: state, save: save, onChange: function (fn) { listeners.push(fn); }, addCity: addCity, removeCity: removeCity,
    search: search, byOffset: byOffset, photo: photo, placeholder: placeholder, weather: weather, temp: temp,
    APK_URL: "https://github.com/enghassan101/hora/releases/latest/download/hora-universal.apk"
  };
})();
