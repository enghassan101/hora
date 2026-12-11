/* Hora app: Studio style (list, clock, map, search) and Digital style (now, board, clock, city poster). */
(function () {
  "use strict";
  var H = window.Hora, S = H.state;
  var $ = function (id) { return document.getElementById(id); };
  var qa = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var DPR = Math.min(window.devicePixelRatio || 1, 3);
  var RAD = Math.PI / 180;
  var isAndroid = !!window.HoraAndroid;
  var studioTab = null;
  var dPage = 0;
  var lastMinute = -1;
  var dragging = false;

  function city(id) { return H.byId[id]; }
  function sel() { return city(S.selected) || city(S.cities[0]); }
  function home() { return city(S.home) || sel(); }
  function haptic(name) { try { if (isAndroid) window.HoraAndroid.haptic(name || "tap", 1); } catch (e) { } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function dayIcon(c, now) { var d = H.isDay(c, now); return '<svg class="dn ' + (d ? "sun" : "moon") + '" aria-label="' + (d ? "Day" : "Night") + '"><use href="#i-' + (d ? "sun" : "moon") + '"/></svg>'; }
  function shortName(c) {
    var w = c.name.split(" ");
    return w.length > 1 ? w.map(function (x) { return x[0]; }).join("").toUpperCase() : c.name.toUpperCase();
  }
  function country(c) { var p = c.region.split(", "); return p[p.length - 1]; }
  function timeHTML(c, now) {
    var t = H.hm(H.parts(c.tz, now), S.h24);
    return t.h + ":" + t.m + (S.h24 ? "" : "<sup>" + t.ap + "</sup>");
  }
  var toastTimer;
  function toast(msg, action, fn) {
    var t = $("toast");
    t.innerHTML = esc(msg) + (action ? "<button>" + esc(action) + "</button>" : "");
    if (action) t.querySelector("button").onclick = function () { fn(); t.classList.remove("show"); };
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, action ? 4000 : 2200);
  }
  function canvasSize(cv) {
    var r = cv.getBoundingClientRect();
    var w = Math.max(1, Math.round(r.width * DPR)), h = Math.max(1, Math.round(r.height * DPR));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    var ctx = cv.getContext("2d");
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    return { ctx: ctx, w: r.width, h: r.height };
  }
  function setPhoto(el, c, large, creditEl) {
    el.style.backgroundImage = H.placeholder(c);
    el.dataset.city = c.id;
    if (creditEl) { creditEl.textContent = ""; creditEl.removeAttribute("href"); }
    H.photo(c, function (p) {
      if (!p || el.dataset.city !== c.id) return;
      var img = new Image();
      img.onload = function () {
        if (el.dataset.city !== c.id) return;
        el.style.backgroundImage = "url(\"" + img.src + "\")";
        if (creditEl) { creditEl.textContent = "Photo: Wikipedia"; creditEl.href = p.page; }
      };
      img.src = large ? p.large : p.small;
    });
  }

  /* ---------------- swipe to delete ---------------- */
  function swipeable(li, front, id) {
    var x0 = 0, y0 = 0, dx = 0, active = false, horizontal = null;
    front.addEventListener("pointerdown", function (e) { x0 = e.clientX; y0 = e.clientY; dx = 0; active = true; horizontal = null; });
    front.addEventListener("pointermove", function (e) {
      if (!active) return;
      var mx = e.clientX - x0, my = e.clientY - y0;
      if (horizontal === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) {
        horizontal = Math.abs(mx) > Math.abs(my) && mx < 0;
        if (horizontal) { dragging = true; li.classList.add("swiping"); front.setPointerCapture(e.pointerId); front.style.transition = "none"; }
      }
      if (!horizontal) return;
      e.stopPropagation();
      dx = Math.min(0, mx);
      front.style.transform = "translateX(" + dx + "px)";
    });
    var end = function () {
      if (!active) return;
      active = false; front.style.transition = "";
      if (horizontal) {
        dragging = false;
        if (dx < -100) {
          front.style.transform = "translateX(-110%)";
          setTimeout(function () { remove(id); }, 200);
        } else { front.style.transform = ""; setTimeout(function () { li.classList.remove("swiping"); }, 300); }
        front.dataset.swiped = "1";
        setTimeout(function () { delete front.dataset.swiped; }, 50);
      }
    };
    front.addEventListener("pointerup", end);
    front.addEventListener("pointercancel", end);
  }
  function remove(id) {
    var c = city(id), idx = S.cities.indexOf(id), wasHome = S.home === id;
    if (!H.removeCity(id)) { toast("Keep at least one city"); renderAll(); return; }
    haptic("off");
    toast(c.name + " removed", "Undo", function () {
      S.cities.splice(Math.min(idx, S.cities.length), 0, id);
      if (wasHome) S.home = id;
      S.selected = id; H.save();
    });
  }
  function select(id) {
    if (S.selected === id) return;
    S.selected = id; haptic("select"); H.save();
  }

  /* ================= STUDIO ================= */
  function showTab(tab) {
    if (studioTab === tab && tab === "world") { toggleWorldPage(); return; }
    studioTab = tab;
    qa(".s-screen").forEach(function (s) { s.hidden = s.dataset.tab !== tab; });
    var btns = qa(".s-nav button");
    btns.forEach(function (b, i) { b.classList.toggle("on", b.dataset.tab === tab); if (b.dataset.tab === tab) document.querySelector(".s-nav-knob").style.transform = "translateX(" + i * 60 + "px)"; });
    haptic("tap");
    if (tab === "search") { renderResults($("s-results"), $("s-q").value); setTimeout(function () { $("s-q").focus(); }, 50); }
    if (tab === "clock") renderStudioClock(true);
    if (tab === "world") { renderStudioList(); requestAnimationFrame(function () { if (worldView === 1) enterMap(); }); }
  }
  var worldView = 0;
  function setWorldView(v, instant) {
    worldView = v;
    var p = $("s-pager");
    p.scrollTo({ left: v * p.clientWidth, behavior: instant ? "auto" : "smooth" });
    document.querySelector(".s-view").classList.toggle("map", v === 1);
    qa(".s-view button").forEach(function (b) { b.classList.toggle("on", +b.dataset.view === v); });
    if (v === 1) enterMap();
    haptic("select");
  }
  function toggleWorldPage() { setWorldView(worldView ? 0 : 1); }
  function enterMap() {
    requestAnimationFrame(function () {
      if (!map.sel || map.sel.id !== S.selected) openMapAt(sel()); else { drawMap(); syncRuler(true); }
    });
  }
  function renderAvatars() {
    var box = $("s-avatars");
    box.innerHTML = "";
    S.cities.slice(0, 6).forEach(function (id) {
      var c = city(id), s = document.createElement("button");
      s.className = id === S.selected ? "on" : "";
      s.setAttribute("aria-label", c.name);
      s.onclick = function () { select(id); if (worldView === 1) openMapAt(c); };
      setPhoto(s, c, false);
      box.appendChild(s);
    });
  }
  function renderStudioList() {
    if (dragging) return;
    var now = Date.now(), ol = $("s-list");
    ol.innerHTML = "";
    S.cities.forEach(function (id) {
      var c = city(id), li = document.createElement("li");
      li.innerHTML = '<div class="del">Remove</div><button class="s-card' + (id === S.selected ? " on" : "") + '">' +
        '<span><small>' + H.utcLabel(H.offset(c.tz, now)) + '</small><span class="name">' + esc(c.name) + '</span></span>' +
        '<span class="t">' + timeHTML(c, now) + '</span><span class="dn">' + dayIcon(c, now) + '</span></button>';
      var btn = li.querySelector(".s-card");
      btn.onclick = function () {
        if (btn.dataset.swiped) return;
        if (S.selected === id) showTab("clock"); else select(id);
      };
      swipeable(li, btn, id);
      ol.appendChild(li);
    });
    renderAvatars();
  }
  var wheelSec = -1;
  function renderStudioClock(force) {
    var c = sel(), now = Date.now(), p = H.parts(c.tz, now), t = H.hm(p, S.h24);
    $("s-hh").textContent = t.h;
    $("s-mm").textContent = t.m;
    $("s-ap").textContent = S.h24 ? "" : t.ap;
    $("s-date").innerHTML = p.wd.slice(0, 3) + ",<br>" + p.d + " " + H.MONTHS[p.mo - 1].slice(0, 3);
    if (force || wheelSec !== p.s) {
      var w = $("s-wheel").firstElementChild, s = p.s, html = "";
      [-2, -1, 0, 1].forEach(function (k) { var v = (s + k + 60) % 60; html += "<span" + (k === 0 ? ' class="cur"' : "") + ">" + H.pad(v) + "</span>"; });
      w.style.transition = "none";
      w.innerHTML = html;
      w.style.transform = "translateY(1px)";
      if (!force) { void w.offsetHeight; w.style.transition = ""; w.style.transform = "translateY(-45px)"; }
      else w.style.transform = "translateY(-45px)";
      wheelSec = s;
    }
    if (force) {
      var parts = c.region.split(", ");
      $("s-place-1").textContent = c.name + ",";
      $("s-place-rest").innerHTML = parts.map(esc).join(",<br>");
      var d = H.daylight(c, now, S.h24);
      var ap = function (txt, a) { return S.h24 ? txt : txt + " " + a; };
      $("s-sun").innerHTML = 'Sun <svg class="dn sun inl"><use href="#i-sun"/></svg>: ' + d.length + "<br>" + (d.rise ? ap(d.riseText, d.riseAp) + " - " + ap(d.setText, d.setAp) : d.text);
      // size the place name to the screen, and move the sun line below it when it can't sit beside
      var place = document.querySelector(".s-place"), words = (c.name + ", " + c.region).split(/[ ,]+/);
      var longest = Math.max.apply(null, words.map(function (w) { return w.length; }));
      place.style.fontSize = Math.max(34, Math.min(64, (place.clientWidth || 360) / (longest * 0.56))) + "px";
      place.classList.remove("stack");
      var first = $("s-place-1").parentNode;
      if (first.scrollWidth > first.clientWidth + 1) place.classList.add("stack");
    }
  }
  function stepCity(dir) {
    var i = S.cities.indexOf(S.selected);
    var next = S.cities[(i + dir + S.cities.length) % S.cities.length];
    if (next === S.selected) return null;
    S.selected = next; haptic("select"); H.save();
    return next;
  }
  function swipeNav(el, fn) {
    var x0 = 0, y0 = 0, on = false;
    el.addEventListener("pointerdown", function (e) { x0 = e.clientX; y0 = e.clientY; on = true; });
    el.addEventListener("pointerup", function (e) {
      if (!on) return; on = false;
      var dx = e.clientX - x0, dy = e.clientY - y0;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) fn(dx < 0 ? 1 : -1);
    });
    el.addEventListener("pointercancel", function () { on = false; });
  }

  /* ---- Studio map ----
     The red meridian is the reading line: whatever country sits under it is the selection.
     Drag to pan (with glide), pinch or double tap to zoom, tap a country to jump to it,
     or scroll the UTC ruler. Every country sharing the selected offset is shaded. */
  var map = { lon: 0, lat: 25, k: 0, tLon: 0, tLat: 25, tK: 0, sel: null, offset: 0, anim: 0, vx: 0, glide: 0, pointers: {}, moved: false, lastTap: 0 };
  var MY_MAX = 84, MY_MIN = -62;
  var mercY = function (lat) { return Math.log(Math.tan(Math.PI / 4 + Math.max(MY_MIN, Math.min(MY_MAX, lat)) * RAD / 2)) / RAD; };
  var invMerc = function (y) { return (2 * Math.atan(Math.exp(y * RAD)) - Math.PI / 2) / RAD; };
  var paths = null, offsetsCache = { at: 0 };
  function countryPaths() {
    if (paths || !window.COUNTRIES) return paths;
    paths = window.COUNTRIES.filter(function (c) { return c.id !== "010"; }).map(function (c) {
      var p = new Path2D();
      c.r.forEach(function (ring) {
        // break the outline where it wraps across the date line instead of drawing a band across the world
        for (var i = 0; i < ring.length; i += 2) {
          var x = ring[i], y = mercY(ring[i + 1]);
          if (i === 0 || Math.abs(x - ring[i - 2]) > 180) p.moveTo(x, y); else p.lineTo(x, y);
        }
        p.closePath();
      });
      return { id: c.id, name: c.n, path: p, rings: c.r };
    });
    return paths;
  }
  /** Offsets (minutes) used in each country, from the cities we know there. */
  function countryOffsets() {
    var now = Date.now();
    if (now - offsetsCache.at < 60000) return offsetsCache.map;
    var m = {};
    H.cities.forEach(function (c) { (m[c.cc] = m[c.cc] || {})[H.offset(c.tz, now)] = 1; });
    offsetsCache = { at: now, map: m };
    return m;
  }
  function rulerOffsets() {
    var now = Date.now(), seen = {};
    H.cities.forEach(function (c) { seen[H.offset(c.tz, now)] = 1; });
    return Object.keys(seen).map(Number).sort(function (a, b) { return a - b; });
  }
  var RULER = [];
  function mapDims() { var cv = $("s-map"); return { W: cv.clientWidth, H: cv.clientHeight }; }
  function minK() { var d = mapDims(); return Math.max(d.W / 300, d.H / (mercY(MY_MAX) - mercY(MY_MIN))); }
  function clampView() {
    var d = mapDims(), k = map.k;
    map.k = Math.max(minK(), Math.min(d.W / 6, k));
    var half = d.H / 2 / map.k, top = mercY(MY_MAX) - half, bot = mercY(MY_MIN) + half;
    var my = mercY(map.lat);
    if (top > bot) my = Math.max(bot, Math.min(top, my)); else my = (top + bot) / 2;
    map.lat = invMerc(my);
    map.lon = ((map.lon + 540) % 360 + 360) % 360 - 180;
  }
  function screenToGeo(x, y) {
    var d = mapDims();
    return { lon: map.lon + (x - d.W / 2) / map.k, lat: invMerc(mercY(map.lat) - (y - d.H * 0.42) / map.k) };
  }
  function inRing(r, x, y) {
    var inside = false;
    for (var i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      var xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function countryAt(lon, lat) {
    lon = ((lon + 540) % 360 + 360) % 360 - 180;
    var ps = countryPaths() || [];
    for (var i = 0; i < ps.length; i++) {
      var hits = 0;
      ps[i].rings.forEach(function (r) { if (inRing(r, lon, lat)) hits++; });
      if (hits % 2) return ps[i];
    }
    return null;
  }
  /** Best city for a country: a saved one, else its capital, else its biggest. */
  function cityInCountry(cc, nearLon, nearLat) {
    var list = H.cities.filter(function (c) { return c.cc === cc; });
    if (!list.length) return null;
    var saved = list.filter(function (c) { return S.cities.indexOf(c.id) >= 0; });
    var pool = saved.length ? saved : list;
    if (nearLon !== undefined && pool.length > 1) {
      // in big countries pick the zone under the reading line
      return pool.slice().sort(function (a, b) { return Math.abs(a.lon - nearLon) - Math.abs(b.lon - nearLon); })[0];
    }
    return pool.filter(function (c) { return c.capital; })[0] || pool.sort(function (a, b) { return b.pop - a.pop; })[0];
  }
  function cityForOffset(o) {
    var now = Date.now(), at = function (c) { return H.offset(c.tz, now) === o; };
    var saved = S.cities.map(city).filter(at);
    if (saved.length) return saved.indexOf(sel()) >= 0 ? sel() : saved[0];
    return H.cities.filter(at).sort(function (a, b) { return b.pop - a.pop; })[0] || null;
  }
  var hatch;
  function hatchPattern(ctx) {
    if (hatch) return hatch;
    var p = document.createElement("canvas"); p.width = p.height = Math.round(6 * DPR);
    var c = p.getContext("2d");
    c.strokeStyle = "rgba(233,233,233,.55)"; c.lineWidth = DPR;
    c.beginPath();
    for (var i = -p.width; i < p.width * 2; i += p.width) { c.moveTo(i, p.height); c.lineTo(i + p.width, 0); }
    c.stroke();
    hatch = ctx.createPattern(p, "repeat");
    return hatch;
  }
  function drawMap() {
    var cv = $("s-map");
    if (!cv || !countryPaths() || studioTab !== "world") return;
    var g = canvasSize(cv), ctx = g.ctx, W = g.w, Hh = g.h;
    if (W < 2) return;
    if (!map.k) { map.k = map.tK = W / 62; }
    var k = map.k, cy = Hh * 0.42, my0 = mercY(map.lat);
    var offs = countryOffsets(), target = map.sel;
    var tcc = target ? target.cc : null;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, Hh);
    var shifts = [-360, 0, 360].filter(function (sh) { return Math.abs(map.lon - sh) < 180 + W / k / 2 + 10; });
    var night = nightPath(W, Hh, k, my0, cy);
    shifts.forEach(function (sh) {
      ctx.setTransform(DPR * k, 0, 0, -DPR * k, DPR * (W / 2 + (sh - map.lon) * k), DPR * (cy + my0 * k));
      paths.forEach(function (c) {
        var o = offs[c.id] || {};
        var same = !!o[map.offset];
        ctx.fillStyle = c.id === tcc ? "#0b0b0b" : same ? "#4a4a4a" : "#8c8c8c";
        ctx.fill(c.path);
      });
      ctx.lineWidth = 0.8 / k; ctx.strokeStyle = "#e9e9e9";
      paths.forEach(function (c) { ctx.stroke(c.path); });
      // night: hatch the land that is in darkness
      ctx.save();
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clip(night);
      ctx.setTransform(DPR * k, 0, 0, -DPR * k, DPR * (W / 2 + (sh - map.lon) * k), DPR * (cy + my0 * k));
      var pat = hatchPattern(ctx);
      if (pat.setTransform) pat.setTransform(ctx.getTransform().inverse());
      ctx.fillStyle = pat;
      paths.forEach(function (c) { if (c.id !== tcc) ctx.fill(c.path); });
      ctx.restore();
    });
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // saved cities as small dots with names
    var X = function (lon) { var d = lon - map.lon; d = ((d + 540) % 360) - 180; return W / 2 + d * k; };
    var Y = function (lat) { return cy - (mercY(lat) - my0) * k; };
    ctx.font = "500 11px Grotesk, sans-serif"; ctx.textBaseline = "middle";
    S.cities.forEach(function (id) {
      var c = city(id);
      if (!c || (target && c.id === target.id)) return;
      var x = X(c.lon), y = Y(c.lat);
      if (x < -20 || x > W + 20 || y < -20 || y > Hh + 20) return;
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill();
      ctx.strokeStyle = "#0b0b0b"; ctx.lineWidth = 1.2; ctx.stroke();
      if (k > W / 90) { ctx.fillStyle = "#0b0b0b"; ctx.fillText(c.name, x + 7, y); }
    });
    if (target) {
      var px = X(target.lon), py = Y(target.lat);
      ctx.beginPath(); ctx.arc(px, py, 7, 0, 7); ctx.fillStyle = "#fff"; ctx.fill();
      ctx.lineWidth = 2.6; ctx.strokeStyle = "#e5484d"; ctx.stroke();
    }
  }
  function nightPath(W, Hh, k, my0, cy) {
    var ss = H.subsolar(Date.now()), dec = Math.abs(ss.lat) < .2 ? .2 : ss.lat;
    var p = new Path2D(), edge = dec < 0 ? -10 : Hh + 10;
    var x0 = -10, x1 = W + 10;
    p.moveTo(x0, edge);
    for (var x = x0; x <= x1; x += 4) {
      var lon = map.lon + (x - W / 2) / k;
      var tl = Math.atan(-Math.cos((lon - ss.lon) * RAD) / Math.tan(dec * RAD)) / RAD;
      p.lineTo(x, cy - (mercY(tl) - my0) * k);
    }
    p.lineTo(x1, edge);
    p.closePath();
    return p;
  }
  function renderMapCard() {
    var box = $("s-mapcard"), c = map.sel, now = Date.now();
    if (!c) {
      var solar = H.parts("UTC", now + map.offset * 60000);
      box.dataset.id = "";
      box.innerHTML = '<span class="mc-l"><small>' + H.utcLabel(map.offset) + '</small><span class="name">Open sea</span></span><span class="t">' + H.clock(solar, S.h24) + "</span>";
      return;
    }
    var saved = S.cities.indexOf(c.id) >= 0;
    box.dataset.id = c.id;
    box.innerHTML = '<span class="mc-l"><small>' + dayIcon(c, now) + H.utcLabel(H.offset(c.tz, now)) + " · " + esc(country(c)) + '</small><span class="name">' + esc(c.name) + '</span></span><span class="t">' + timeHTML(c, now) + '</span>' +
      '<button class="mc-add' + (saved ? " on" : "") + '" data-mc="add" aria-label="' + (saved ? "Saved" : "Add " + esc(c.name)) + '"><svg class="ico"><use href="#i-' + (saved ? "check" : "plus") + '"/></svg></button>';
  }
  function setSelection(c, offset, opts) {
    opts = opts || {};
    var prev = map.sel ? map.sel.id : null, prevOff = map.offset;
    map.sel = c;
    map.offset = c ? H.offset(c.tz, Date.now()) : offset;
    if (c && opts.fly !== false) {
      map.tLon = c.lon; map.tLat = c.lat;
      while (map.tLon - map.lon > 180) map.tLon -= 360;
      while (map.tLon - map.lon < -180) map.tLon += 360;
    }
    if ((c ? c.id : null) !== prev || map.offset !== prevOff) haptic("detent");
    renderMapCard();
    highlightRuler();
    if (!opts.fromRuler) syncRuler(opts.instant);
    if (opts.fly !== false) animateMap(); else drawMap();
  }
  function animateMap() {
    cancelAnimationFrame(map.anim);
    var step = function () {
      var dl = ((map.tLon - map.lon + 540) % 360 + 360) % 360 - 180, da = map.tLat - map.lat, dk = map.tK - map.k;
      if (Math.abs(dl) < .02 && Math.abs(da) < .02 && Math.abs(dk) < .01) { map.lon = map.tLon; map.lat = map.tLat; map.k = map.tK; clampView(); drawMap(); return; }
      map.lon += dl * .18; map.lat += da * .18; map.k += dk * .18;
      clampView(); drawMap();
      map.anim = requestAnimationFrame(step);
    };
    map.anim = requestAnimationFrame(step);
  }
  /** Selection from whatever sits under the red line at the map's reading height. */
  function readLine(fly) {
    var d = mapDims(), g = screenToGeo(d.W / 2, d.H * 0.42);
    var hit = countryAt(g.lon, g.lat);
    var c = hit ? cityInCountry(hit.id, g.lon, g.lat) : null;
    if (c) setSelection(c, 0, { fly: fly });
    else setSelection(null, Math.round(((g.lon + 540) % 360 - 180) / 15) * 60, { fly: false });
  }
  function buildRuler() {
    RULER = rulerOffsets();
    $("s-ruler-in").innerHTML = '<span class="pad"></span>' + RULER.map(function (o) {
      var lbl = H.utcLabel(o, true).replace("UTC ", "UTC ");
      return '<span data-o="' + o + '"' + (o % 60 ? ' class="half"' : "") + ">" + lbl + "</span>";
    }).join("") + '<span class="pad"></span>';
  }
  function rulerIndex(o) {
    var best = 0;
    RULER.forEach(function (v, i) { if (Math.abs(v - o) < Math.abs(RULER[best] - o)) best = i; });
    return best;
  }
  function highlightRuler() {
    var i = rulerIndex(map.offset);
    qa("#s-ruler-in span[data-o]").forEach(function (s, j) { s.classList.toggle("on", j === i); });
  }
  var rulerLock = 0;
  function syncRuler(instant) {
    var r = $("s-ruler");
    rulerLock = Date.now();
    r.scrollTo({ left: rulerIndex(map.offset) * 86, behavior: instant ? "auto" : "smooth" });
  }
  function initMap() {
    buildRuler();
    var r = $("s-ruler"), rt;
    r.addEventListener("scroll", function () {
      clearTimeout(rt);
      if (Date.now() - rulerLock < 700) return; // our own scroll
      var i = Math.max(0, Math.min(RULER.length - 1, Math.round(r.scrollLeft / 86)));
      if (RULER[i] !== map.offset) {
        var c = cityForOffset(RULER[i]);
        if (c) setSelection(c, 0, { fromRuler: true }); else setSelection(null, RULER[i], { fromRuler: true, fly: false });
      }
      rt = setTimeout(function () { r.scrollTo({ left: i * 86, behavior: "smooth" }); rulerLock = Date.now(); }, 160);
    }, { passive: true });

    var cv = $("s-map"), last = null;
    var pinchDist = function () {
      var ps = Object.keys(map.pointers).map(function (k) { return map.pointers[k]; });
      return ps.length < 2 ? 0 : Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
    };
    cv.addEventListener("pointerdown", function (e) {
      cv.setPointerCapture(e.pointerId);
      cancelAnimationFrame(map.anim); cancelAnimationFrame(map.glide);
      map.pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      map.moved = false; map.vx = 0; map.vy = 0;
      last = { x: e.clientX, y: e.clientY, t: performance.now(), d: pinchDist(), k: map.k };
    });
    cv.addEventListener("pointermove", function (e) {
      if (!map.pointers[e.pointerId] || !last) return;
      var prev = map.pointers[e.pointerId];
      map.pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var n = Object.keys(map.pointers).length, now = performance.now();
      if (n >= 2) {
        var d = pinchDist();
        if (last.d) { map.k = map.tK = last.k * d / last.d; clampView(); drawMap(); }
        map.moved = true;
        return;
      }
      var dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      if (Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y) > 6) map.moved = true;
      map.lon -= dx / map.k;
      map.lat = invMerc(mercY(map.lat) + dy / map.k);
      var dt = Math.max(1, now - (last.t || now));
      map.vx = dx / dt; map.vy = dy / dt; last.t = now;
      map.tLon = map.lon; map.tLat = map.lat;
      clampView();
      // live: what is under the line right now
      var g = screenToGeo(mapDims().W / 2, mapDims().H * 0.42), hit = countryAt(g.lon, g.lat);
      var c = hit ? cityInCountry(hit.id, g.lon, g.lat) : null;
      if ((c && (!map.sel || c.id !== map.sel.id)) || (!c && map.sel)) setSelection(c, Math.round(((g.lon + 540) % 360 - 180) / 15) * 60, { fly: false });
      else drawMap();
    });
    var up = function (e) {
      if (!map.pointers[e.pointerId]) return;
      delete map.pointers[e.pointerId];
      if (Object.keys(map.pointers).length) { last = { x: e.clientX, y: e.clientY, t: performance.now(), d: 0, k: map.k }; return; }
      if (!map.moved) {
        // tap: double tap zooms in, single tap jumps to the tapped country
        var now = Date.now(), rect = cv.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
        if (now - map.lastTap < 300) { zoomAt(x, y, 1.8); map.lastTap = 0; return; }
        map.lastTap = now;
        var g = screenToGeo(x, y), hit = countryAt(g.lon, g.lat);
        if (hit) { var c = cityInCountry(hit.id, g.lon, g.lat); if (c) setSelection(c); }
        return;
      }
      // glide, then settle on what is under the line
      var vx = map.vx, vy = map.vy;
      var glide = function () {
        vx *= .93; vy *= .93;
        map.lon -= vx * 16 / map.k; map.lat = invMerc(mercY(map.lat) + vy * 16 / map.k);
        map.tLon = map.lon; map.tLat = map.lat;
        clampView(); drawMap();
        if (Math.abs(vx) + Math.abs(vy) > .02) map.glide = requestAnimationFrame(glide); else readLine(true);
      };
      if (Math.abs(vx) + Math.abs(vy) > .15) map.glide = requestAnimationFrame(glide); else readLine(true);
    };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("wheel", function (e) {
      e.preventDefault();
      var rect = cv.getBoundingClientRect();
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.25 : 0.8);
    }, { passive: false });
    qa(".s-zoom button").forEach(function (b) {
      b.onclick = function () {
        var z = +b.dataset.zoom, d = mapDims();
        if (z === 0) { if (map.sel) { map.tK = Math.max(map.k, d.W / 62); setSelection(map.sel); } else setSelection(sel()); haptic("tap"); return; }
        zoomAt(d.W / 2, d.H * 0.42, z > 0 ? 1.6 : 0.62);
      };
    });
    $("s-mapcard").onclick = function (e) {
      var id = this.dataset.id;
      if (!id) return;
      if (e.target.closest("[data-mc]")) {
        if (S.cities.indexOf(id) < 0) { H.addCity(id); haptic("on"); toast(city(id).name + " added"); }
        else { S.selected = id; H.save(); }
        renderMapCard();
        return;
      }
      if (S.cities.indexOf(id) < 0) { H.addCity(id); toast(city(id).name + " added"); } else select(id);
      showTab("clock");
    };
  }
  function zoomAt(x, y, f) {
    var d = mapDims(), before = screenToGeo(x, y);
    map.tK = Math.max(minK(), Math.min(d.W / 6, map.k * f));
    // keep the point under the finger in place
    var k = map.tK;
    map.tLon = before.lon - (x - d.W / 2) / k;
    map.tLat = invMerc(mercY(before.lat) + (y - d.H * 0.42) / k);
    haptic("tap");
    animateMap();
  }
  function openMapAt(c) {
    map.lon = map.tLon = c.lon; map.lat = map.tLat = c.lat;
    if (!map.k) { var d = mapDims(); map.k = map.tK = (d.W || 400) / 62; }
    clampView();
    setSelection(c, 0, { instant: true, fly: false });
  }

  /* ---- search (both styles) ---- */
  function renderResults(ol, q) {
    var now = Date.now(), list = H.search(q), html = "", group = null;
    list.slice(0, q ? 60 : 200).forEach(function (c) {
      var off = H.offset(c.tz, now), lbl = H.utcLabel(off);
      if (!q && lbl !== group) { group = lbl; html += '<li class="r-group">' + lbl + "</li>"; }
      var added = S.cities.indexOf(c.id) >= 0;
      html += '<li><button data-id="' + c.id + '" class="' + (added ? "added" : "") + '"><span class="r-main"><b>' + esc(c.name) + "</b><small>" + esc(c.region) + " · " + lbl + '</small></span><span class="r-time">' + timeHTML(c, now) + '</span><span class="r-add"><svg class="ico"><use href="#i-' + (added ? "check" : "plus") + '"/></svg></span></button></li>';
    });
    ol.innerHTML = html || '<li class="r-group">No city found. Try a country or UTC+5</li>';
  }
  function pickResult(e, after) {
    var b = e.target.closest("button[data-id]");
    if (!b) return;
    var id = b.dataset.id, c = city(id);
    if (e.target.closest(".r-add") && S.cities.indexOf(id) >= 0) { remove(id); renderResults(b.closest("ol"), b.closest("ol") === $("s-results") ? $("s-q").value : $("d-q").value); return; }
    var isNew = S.cities.indexOf(id) < 0;
    H.addCity(id); haptic("on");
    toast(isNew ? c.name + " added" : c.name);
    after();
  }

  /* ================= DIGITAL ================= */
  function goPage(i, smooth) {
    var p = $("d-pager");
    p.scrollTo({ left: i * p.clientWidth, behavior: smooth === false ? "auto" : "smooth" });
  }
  function onPage(i) {
    if (i === dPage) return;
    dPage = i; haptic("tap");
    qa("#d-menu button[data-page]").forEach(function (b) { b.classList.toggle("on", +b.dataset.page === i); });
    $("d-poster").classList.toggle("live", i === 3);
    if (i === 0) { drawGlobe(); drawArc(); }
    if (i === 2) renderDial();
  }
  function renderNow() {
    var c = home(), now = Date.now(), p = H.parts(c.tz, now);
    $("d-date").innerHTML = p.wd + ",<br>" + H.MONTHS[p.mo - 1] + " " + p.d;
    var d = H.daylight(c, now, S.h24);
    var ap = function (txt, a) { return S.h24 ? txt : txt + " " + a; };
    $("d-rise").textContent = d.rise ? ap(d.riseText, d.riseAp) : "--:--";
    $("d-set").textContent = d.set ? ap(d.setText, d.setAp) : "--:--";
    H.weather(c, function (t) { $("d-temp").textContent = H.temp(t, S.unit); });
    if ($("d-temp").textContent.indexOf("°" + S.unit) < 0) $("d-temp").textContent = "--°" + S.unit;
  }
  /* ---- dotted globe ---- */
  var globe = { lon: null, lat: null, tLon: 0, tLat: 0, drag: null, raf: 0, pulse: 0 };
  function globeTarget() { var c = home(); return { lon: c.lon + 48, lat: Math.max(-20, Math.min(35, c.lat * .45)) }; }
  function drawGlobe() {
    var cv = $("d-globe");
    if (!window.LAND_DOTS || !cv || !document.body.classList.contains("digital")) return;
    var g = canvasSize(cv), ctx = g.ctx, W = g.w, Hh = g.h;
    if (W < 2) return;
    if (globe.lon === null) { var t0 = globeTarget(); globe.lon = t0.lon - 110; globe.lat = t0.lat; globe.tLon = t0.lon; globe.tLat = t0.lat; }
    var R = Math.min(W * .78, Hh * .62), cx = W * .66, cy = Hh * .54;
    var l0 = globe.lon * RAD, p0 = globe.lat * RAD, sp0 = Math.sin(p0), cp0 = Math.cos(p0);
    var now = Date.now(), ss = H.subsolar(now);
    var sl = Math.sin(ss.lat * RAD), cl = Math.cos(ss.lat * RAD);
    ctx.clearRect(0, 0, W, Hh);
    var D = window.LAND_DOTS, base = Math.max(1.05, R / 190);
    for (var i = 0; i < D.length; i += 2) {
      var la = D[i] / 10 * RAD, lo = D[i + 1] / 10 * RAD;
      var cosla = Math.cos(la), sinla = Math.sin(la), dl = lo - l0, cdl = Math.cos(dl);
      var cosc = sp0 * sinla + cp0 * cosla * cdl;
      if (cosc <= 0.02) continue;
      var x = cx + R * cosla * Math.sin(dl), y = cy - R * (cp0 * sinla - sp0 * cosla * cdl);
      var lit = sinla * sl + cosla * cl * Math.cos(lo - ss.lon * RAD) > -0.0145;
      ctx.fillStyle = lit ? "#111" : "#8f8e8a";
      var rw = base * (0.25 + 0.75 * cosc);
      ctx.fillRect(x - rw, y - base, rw * 2, base * 2);
    }
    // home pin
    var c = home(), hl = c.lat * RAD, hd = c.lon * RAD - l0;
    var hc = sp0 * Math.sin(hl) + cp0 * Math.cos(hl) * Math.cos(hd);
    if (hc > 0) {
      var hx = cx + R * Math.cos(hl) * Math.sin(hd), hy = cy - R * (cp0 * Math.sin(hl) - sp0 * Math.cos(hl) * Math.cos(hd));
      var pr = 22 + 4 * Math.sin(globe.pulse);
      var grd = ctx.createRadialGradient(hx, hy, 2, hx, hy, pr);
      grd.addColorStop(0, "rgba(242,138,0,.45)"); grd.addColorStop(1, "rgba(242,138,0,0)");
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(hx, hy, pr, 0, 7); ctx.fill();
      ctx.fillStyle = "#f28a00"; ctx.beginPath(); ctx.arc(hx, hy, 9, 0, 7); ctx.fill();
      ctx.fillStyle = "#111"; ctx.beginPath(); ctx.arc(hx, hy, 3.6, 0, 7); ctx.fill();
    }
  }
  function spinGlobe() {
    cancelAnimationFrame(globe.raf);
    var step = function () {
      globe.pulse += .06;
      if (!globe.drag && globe.lon !== null) {
        globe.lon += (globe.tLon - globe.lon) * .07;
        globe.lat += (globe.tLat - globe.lat) * .07;
      }
      drawGlobe();
      if (document.body.classList.contains("digital") && dPage === 0 && !document.hidden) globe.raf = requestAnimationFrame(step);
    };
    globe.raf = requestAnimationFrame(step);
  }
  function initGlobe() {
    var cv = $("d-globe"), lastTap = 0;
    cv.addEventListener("pointerdown", function (e) {
      globe.drag = { x: e.clientX, y: e.clientY, lon: globe.lon, lat: globe.lat };
      cv.setPointerCapture(e.pointerId);
      if (Date.now() - lastTap < 300) { var t = globeTarget(); globe.tLon = t.lon; globe.tLat = t.lat; haptic("tap"); }
      lastTap = Date.now();
    });
    cv.addEventListener("pointermove", function (e) {
      if (!globe.drag) return;
      globe.lon = globe.tLon = globe.drag.lon - (e.clientX - globe.drag.x) * .35;
      globe.lat = globe.tLat = Math.max(-60, Math.min(60, globe.drag.lat + (e.clientY - globe.drag.y) * .3));
    });
    var up = function () { globe.drag = null; };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  }
  function drawArc() {
    var cv = $("d-arc");
    if (!cv) return;
    var g = canvasSize(cv), ctx = g.ctx, W = g.w, Hh = g.h;
    if (W < 2) return;
    var c = home(), now = Date.now(), p = H.parts(c.tz, now);
    var midnight = now - ((p.h * 60 + p.m) * 60 + p.s) * 1000;
    var horizon = Hh * .62, amp = Hh * .5;
    ctx.clearRect(0, 0, W, Hh);
    ctx.fillStyle = "#c2c1bd";
    for (var x = 0; x < W; x += 6) ctx.fillRect(x, horizon - .5, 2, 1);
    ctx.fillStyle = "#c8c7c3"; ctx.fillRect(0, horizon + 1, W, 1);
    var pt = function (frac) {
      var alt = H.altitude(c.lat, c.lon, midnight + frac * 864e5);
      return { x: frac * W, y: horizon - alt / 90 * amp * 1.6 };
    };
    for (var f = 0; f <= 1.0001; f += 1 / 70) {
      var q = pt(f);
      ctx.fillStyle = q.y < horizon ? "#2a2a2a" : "#a3a29e";
      ctx.beginPath(); ctx.arc(q.x, Math.min(q.y, Hh - 3), 1.2, 0, 7); ctx.fill();
    }
    var nowF = (now - midnight) / 864e5, s = pt(nowF);
    ctx.fillStyle = "#0b0b0b"; ctx.beginPath(); ctx.arc(s.x, Math.min(s.y, Hh - 6), 6, 0, 7); ctx.fill();
  }
  /* ---- board ---- */
  function renderBoard() {
    if (dragging) return;
    var now = Date.now(), ol = $("d-rows");
    ol.innerHTML = "";
    H.byOffset(S.cities).forEach(function (c) {
      var li = document.createElement("li"), t = H.hm(H.parts(c.tz, now), S.h24);
      li.innerHTML = '<div class="del">REMOVE</div><button class="d-rowbtn' + (c.id === S.selected ? " on" : "") + '"><span><small>' + H.utcLabel(H.offset(c.tz, now)) + '</small><span class="name">' + esc(c.name) + '</span></span><span class="t">' + t.h + ":" + t.m + '<span class="ap">' + (S.h24 ? "" : t.ap) + '</span></span><i class="dot"></i></button>';
      var b = li.querySelector("button");
      b.onclick = function () { if (!b.dataset.swiped) select(c.id); };
      swipeable(li, b, c.id);
      ol.appendChild(li);
    });
    var rows = qa("#d-rows li");
    ol.style.maxHeight = rows.length > 3 ? "calc(3.4 * 99px)" : "";
    ol.style.overflowY = rows.length > 3 ? "auto" : "";
    var ph = $("d-photo");
    if (ph.dataset.city !== S.selected) setPhoto(ph, sel(), true, $("d-credit"));
  }
  /* ---- focus clock with rolling digits ---- */
  function setDigits(box, str) {
    if (box.children.length !== str.length) {
      box.innerHTML = "";
      for (var i = 0; i < str.length; i++) { var d = document.createElement("div"); d.className = "d-digit"; d.innerHTML = "<span>" + str[i] + "</span>"; box.appendChild(d); }
      return;
    }
    for (var j = 0; j < str.length; j++) {
      var cell = box.children[j], cur = cell.lastElementChild;
      if (cur.textContent === str[j]) continue;
      cur.classList.add("out");
      (function (old) { setTimeout(function () { old.remove(); }, 600); })(cur);
      var n = document.createElement("span"); n.className = "in"; n.textContent = str[j];
      cell.appendChild(n);
      void n.offsetHeight;
      n.classList.remove("in");
    }
  }
  function renderFocus(force) {
    var c = sel(), now = Date.now(), t = H.hm(H.parts(c.tz, now), S.h24);
    setDigits($("d-h"), t.h); setDigits($("d-m"), t.m); setDigits($("d-s"), t.s);
    if (force) {
      $("d-place").innerHTML = esc(c.name) + ",<br>" + esc(c.region);
      $("d-dial-name").textContent = shortName(c);
    }
  }
  var dial = { R: 0, rot: 0, drag: null, items: [] };
  function renderDial() {
    var box = $("d-dial"), inner = $("d-dial-in");
    var W = box.clientWidth, Hh = box.clientHeight;
    if (!W) return;
    var R = dial.R = Math.max(W * .62, 220);
    inner.style.top = (Hh * .42 + R) + "px";
    var now = Date.now(), me = sel(), base = H.offset(me.tz, now) / 60;
    var html = '<div class="arc" style="left:' + -R + 'px;top:' + -R + 'px;width:' + 2 * R + 'px;height:' + 2 * R + 'px"></div>';
    dial.items = [];
    var others = S.cities.map(city).filter(function (c) { return c.id !== me.id; });
    if (!others.length) others = ["tokyo", "new-york", "london", "new-delhi", "paris"].map(city).filter(function (c) { return c.id !== me.id; });
    var seen = {};
    seen[base] = 1;
    others.forEach(function (c) {
      var o = H.offset(c.tz, now) / 60;
      if (seen[o]) return;
      seen[o] = 1;
      var diff = H.offset(c.tz, now) / 60 - base;
      while (diff > 12) diff -= 24; while (diff < -12) diff += 24;
      var a = diff * 9;
      dial.items.push({ id: c.id, a: a });
      html += '<span class="lbl" style="transform:rotate(' + a + 'deg) translate(-50%,' + -(R + 26) + 'px)"><i></i>' + esc(shortName(c)) + "</span>";
    });
    inner.innerHTML = html;
    inner.style.transform = "rotate(0deg)";
  }
  function initDial() {
    var box = $("d-dial"), inner = $("d-dial-in");
    box.addEventListener("pointerdown", function (e) { dial.drag = { x: e.clientX, rot: 0 }; box.setPointerCapture(e.pointerId); inner.classList.add("drag"); e.stopPropagation(); });
    box.addEventListener("pointermove", function (e) {
      if (!dial.drag) return;
      e.stopPropagation();
      dial.rot = (e.clientX - dial.drag.x) / dial.R / RAD;
      inner.style.transform = "rotate(" + dial.rot + "deg)";
    });
    var up = function () {
      if (!dial.drag) return;
      dial.drag = null; inner.classList.remove("drag");
      var best = null;
      dial.items.forEach(function (it) { var d = Math.abs(it.a + dial.rot); if (d < 9 && (!best || d < best.d)) best = { id: it.id, d: d, a: it.a }; });
      if (best) {
        inner.style.transform = "rotate(" + -best.a + "deg)";
        setTimeout(function () { select(best.id); }, 380);
      } else inner.style.transform = "rotate(0deg)";
      dial.rot = 0;
    };
    box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  }
  /* ---- poster ---- */
  function renderPoster(force) {
    var c = sel(), now = Date.now(), p = H.parts(c.tz, now);
    var list = H.byOffset(S.cities), i = list.indexOf(c);
    var pick = list.slice(Math.max(0, Math.min(i, list.length - 3)), Math.max(0, Math.min(i, list.length - 3)) + 3);
    $("d-verticals").innerHTML = pick.map(function (x) {
      var t = H.hm(H.parts(x.tz, now), S.h24);
      return '<div class="d-vert' + (x.id === c.id ? " home" : "") + '"><b>' + t.h + ":" + t.m + "</b><small>" + esc(x.name) + "</small></div>";
    }).join("");
    $("d-poster-card").innerHTML = p.wd + ",<br>" + H.MONTHS[p.mo - 1] + " " + p.d;
    if (force) {
      $("d-poster-name").innerHTML = esc(c.name) + ",<br>" + esc(country(c));
      setPhoto($("d-poster-bg"), c, true, $("d-poster-credit"));
    }
  }

  /* ================= shared ================= */
  function applyStyle() {
    document.body.className = S.style === "digital" ? "digital" : "studio";
    document.querySelector('meta[name="theme-color"]').content = S.style === "digital" ? "#dddcd8" : "#e9e9e9";
  }
  function renderToggles() {
    qa("[data-h24]").forEach(function (b) { b.classList.toggle("on", (b.dataset.h24 === "1") === !!S.h24); });
    qa(".seg").forEach(function (seg) {
      var key = seg.dataset.set, v = key === "h24" ? (S.h24 ? "1" : "0") : S[key];
      qa("button", seg).forEach(function (b) { b.classList.toggle("on", b.dataset.v === v); });
    });
    var hs = $("set-home");
    hs.innerHTML = S.cities.map(function (id) { return '<option value="' + id + '"' + (id === S.home ? " selected" : "") + ">" + esc(city(id).name) + "</option>"; }).join("");
  }
  function renderAll() {
    applyStyle(); renderToggles();
    if (S.style === "studio") {
      renderStudioList();
      if (studioTab === "clock") renderStudioClock(true);
      if (studioTab === "world" && worldView === 1) { renderMapCard(); drawMap(); }
      if (studioTab === "search") renderResults($("s-results"), $("s-q").value);
    } else {
      renderNow(); renderBoard(); renderFocus(true); renderDial(); renderPoster(true);
      drawArc();
      if (dPage === 0) spinGlobe();
    }
  }
  function tick() {
    var now = Date.now(), minute = Math.floor(now / 60000);
    var minuteChanged = minute !== lastMinute;
    lastMinute = minute;
    if (S.style === "studio") {
      if (studioTab === "clock") renderStudioClock(minuteChanged);
      if (minuteChanged && studioTab === "world") { renderStudioList(); if (worldView === 1) { renderMapCard(); drawMap(); } }
    } else {
      renderFocus(false);
      if (minuteChanged) { renderBoard(); renderNow(); drawArc(); renderPoster(false); }
    }
  }
  function loop() {
    tick();
    setTimeout(loop, 1000 - (Date.now() % 1000) + 5);
  }
  function openSheet() { renderToggles(); $("sheet").hidden = false; $("d-menu").hidden = true; $(".d-dots") ; qa(".d-dots").forEach(function (d) { d.classList.remove("open"); }); haptic("open"); }
  function closeAll() {
    var any = !$("sheet").hidden || !$("dsearch").hidden || !$("d-menu").hidden;
    $("sheet").hidden = true; $("dsearch").hidden = true; $("d-menu").hidden = true;
    qa(".d-dots").forEach(function (d) { d.classList.remove("open"); });
    return any;
  }
  function nearest(lat, lon) {
    var best = null, bd = 1e9;
    H.cities.forEach(function (c) {
      var d = Math.acos(Math.min(1, Math.sin(lat * RAD) * Math.sin(c.lat * RAD) + Math.cos(lat * RAD) * Math.cos(c.lat * RAD) * Math.cos((lon - c.lon) * RAD)));
      if (d < bd) { bd = d; best = c; }
    });
    return best;
  }
  function locate() {
    if (!navigator.geolocation) { toast("Location is not available"); return; }
    toast("Finding your city…");
    navigator.geolocation.getCurrentPosition(function (pos) {
      var c = nearest(pos.coords.latitude, pos.coords.longitude);
      if (S.cities.indexOf(c.id) < 0) S.cities.unshift(c.id);
      S.home = c.id; S.selected = c.id; H.save();
      globe.lon = null;
      toast("Home set to " + c.name);
    }, function () { toast("Location permission denied"); }, { timeout: 15000, maximumAge: 6e5 });
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-action],[data-h24],[data-tab],[data-page],[data-view],.seg button");
    if (!b) return;
    if (b.dataset.h24 !== undefined && !b.closest(".seg")) { S.h24 = b.dataset.h24 === "1"; haptic("select"); H.save(); return; }
    if (b.closest(".seg")) {
      var key = b.closest(".seg").dataset.set, v = b.dataset.v;
      if (key === "h24") S.h24 = v === "1"; else S[key] = v;
      if (key === "style") { globe.lon = null; dPage = 0; }
      haptic("select"); H.save();
      if (key === "style" && v === "digital") setTimeout(function () { goPage(0, false); spinGlobe(); }, 30);
      if (key === "style" && v === "studio") showTab(studioTab === "world" ? "clock" : studioTab);
      return;
    }
    if (b.dataset.tab && b.closest(".s-nav")) { showTab(b.dataset.tab); return; }
    if (b.dataset.view !== undefined) { setWorldView(+b.dataset.view); return; }
    if (b.dataset.page !== undefined) { closeAll(); goPage(+b.dataset.page); return; }
    switch (b.dataset.action) {
      case "settings": openSheet(); break;
      case "close": closeAll(); haptic("close"); break;
      case "add":
        if (S.style === "studio") showTab("search");
        else { $("dsearch").hidden = false; $("d-q").value = ""; renderResults($("d-results"), ""); setTimeout(function () { $("d-q").focus(); }, 50); }
        break;
      case "world-map": toggleWorldPage(); break;
      case "menu":
        var m = $("d-menu"); m.hidden = !m.hidden; b.classList.toggle("open", !m.hidden); haptic(m.hidden ? "close" : "open");
        qa("#d-menu button[data-page]").forEach(function (x) { x.classList.toggle("on", +x.dataset.page === dPage); });
        break;
      case "locate": locate(); break;
    }
  });
  $("sheet").addEventListener("click", function (e) { if (e.target === this) closeAll(); });
  $("set-home").onchange = function () { S.home = this.value; globe.lon = null; H.save(); };
  var apk = $("set-apk");
  if (isAndroid) apk.hidden = true; else apk.href = H.APK_URL;
  $("s-q").addEventListener("input", function () { renderResults($("s-results"), this.value); });
  $("d-q").addEventListener("input", function () { renderResults($("d-results"), this.value); });
  $("s-results").addEventListener("click", function (e) { pickResult(e, function () { showTab("clock"); }); });
  $("d-results").addEventListener("click", function (e) { pickResult(e, function () { closeAll(); goPage(1); }); });
  swipeNav($("s-clock"), function (dir) {
    if (!stepCity(dir)) return;
    var el = $("s-clock");
    el.style.setProperty("--dir", (dir > 0 ? 40 : -40) + "px");
    el.classList.remove("s-clock-swap"); void el.offsetWidth; el.classList.add("s-clock-swap");
  });
  $("d-poster").addEventListener("click", function (e) { if (!e.target.closest("a")) stepCity(1); });
  var pg = $("d-pager"), pgT;
  pg.addEventListener("scroll", function () {
    clearTimeout(pgT);
    pgT = setTimeout(function () { onPage(Math.round(pg.scrollLeft / pg.clientWidth)); }, 60);
  }, { passive: true });
  $("s-pager").addEventListener("scroll", function () {
    var p = this;
    clearTimeout(p._t);
    p._t = setTimeout(function () { var v = p.scrollLeft > p.clientWidth / 2 ? 1 : 0; if (v !== worldView) setWorldView(v); }, 90);
  }, { passive: true });
  window.addEventListener("resize", function () { renderAll(); goPage(dPage, false); if (worldView === 1) $("s-pager").scrollLeft = $("s-pager").clientWidth; });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { renderAll(); if (S.style === "digital" && dPage === 0) spinGlobe(); } });
  H.onChange(function () { lastMinute = -1; renderAll(); });
  /** Android back button: close the top layer, then step back to the main screen. */
  window.horaBack = function () {
    if (closeAll()) return true;
    if (S.style === "studio" && studioTab !== "world") { showTab("world"); return true; }
    if (S.style === "digital" && dPage !== 0) { goPage(0); return true; }
    return false;
  };

  function start() {
    initMap(); initGlobe(); initDial();
    applyStyle();
    showTab("world");
    renderAll();
    loop();
    if ("serviceWorker" in navigator && location.protocol === "https:" && !isAndroid) navigator.serviceWorker.register("../sw.js").catch(function () { });
  }
  if (document.readyState === "complete") start(); else window.addEventListener("load", start);
})();
