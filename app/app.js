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
  function dayIcon(c, now) { return H.isDay(c, now) ? "☀️" : "🌙"; }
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
        if (horizontal) { dragging = true; front.setPointerCapture(e.pointerId); front.style.transition = "none"; }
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
        } else front.style.transform = "";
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
    qa(".s-nav button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === tab); });
    haptic("tap");
    if (tab === "search") { renderResults($("s-results"), $("s-q").value); setTimeout(function () { $("s-q").focus(); }, 50); }
    if (tab === "clock") renderStudioClock(true);
    if (tab === "world") { renderStudioList(); requestAnimationFrame(function () { drawMap(); syncRuler(true); }); }
  }
  function toggleWorldPage() {
    var p = $("s-pager");
    p.scrollTo({ left: p.scrollLeft > 10 ? 0 : p.clientWidth, behavior: "smooth" });
    haptic("tap");
  }
  function renderAvatars() {
    var box = $("s-avatars");
    box.innerHTML = "";
    S.cities.slice(0, 6).forEach(function (id) {
      var c = city(id), s = document.createElement("span");
      s.className = id === S.selected ? "on" : "";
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
      $("s-sun").innerHTML = "Sun ☀️: " + d.length + "<br>" + (d.rise ? ap(d.riseText, d.riseAp) + " - " + ap(d.setText, d.setAp) : d.text);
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

  /* ---- Studio map ---- */
  var map = { lon: 0, lat: 30, tLon: 0, tLat: 30, offset: 0, anim: 0, drag: null };
  var mercY = function (lat) { return Math.log(Math.tan(Math.PI / 4 + Math.max(-80, Math.min(84, lat)) * RAD / 2)) / RAD; };
  var hatch;
  function hatchPattern(ctx) {
    if (hatch) return hatch;
    var p = document.createElement("canvas"); p.width = p.height = 7 * DPR;
    var c = p.getContext("2d");
    c.fillStyle = "#e9e9e9"; c.fillRect(0, 0, p.width, p.height);
    c.strokeStyle = "#8a8a8a"; c.lineWidth = 1.1 * DPR;
    c.beginPath(); c.moveTo(0, p.height); c.lineTo(p.width, 0); c.moveTo(-p.width, p.height); c.lineTo(0, 0); c.moveTo(p.width, p.height * 2); c.lineTo(p.width * 2, p.height); c.stroke();
    hatch = ctx.createPattern(p, "repeat");
    if (hatch.setTransform) hatch.setTransform(new DOMMatrix().scale(1 / DPR));
    return hatch;
  }
  function cityForOffset(o) {
    var now = Date.now(), match = function (c) { return Math.round(H.offset(c.tz, now) / 60) === o && H.offset(c.tz, now) % 60 === 0; };
    var saved = S.cities.map(city).filter(match);
    if (saved.length) return saved.indexOf(sel()) >= 0 ? sel() : saved[0];
    return H.cities.filter(match)[0] || null;
  }
  function drawMap() {
    var cv = $("s-map");
    if (!cv || !window.COUNTRIES || studioTab !== "world") return;
    var g = canvasSize(cv), ctx = g.ctx, W = g.w, Hh = g.h;
    if (W < 2) return;
    var k = W / 62;
    var cy = mercY(map.lat);
    var X = function (lon) { return W / 2 + (lon - map.lon) * k; };
    var Y = function (lat) { return Hh * 0.42 - (mercY(lat) - cy) * k; };
    ctx.clearRect(0, 0, W, Hh);
    var target = cityForOffset(map.offset);
    var shift = [-360, 0, 360];
    var path = function (c, sh) {
      ctx.beginPath();
      c.r.forEach(function (ring) {
        for (var i = 0; i < ring.length; i += 2) {
          var x = X(ring[i] + sh), y = Y(ring[i + 1]);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
      });
    };
    var visible = function (sh) { return Math.abs(map.lon - sh) < 260; };
    // land
    ctx.lineJoin = "round";
    window.COUNTRIES.forEach(function (c) {
      shift.forEach(function (sh) {
        if (!visible(sh)) return;
        path(c, sh);
        ctx.fillStyle = target && c.id === target.cc ? "#0b0b0b" : "#7b7b7b";
        ctx.fill();
        ctx.strokeStyle = "#e9e9e9"; ctx.lineWidth = .6; ctx.stroke();
      });
    });
    // night: hatched land
    var now = Date.now(), ss = H.subsolar(now), dec = ss.lat;
    ctx.save();
    ctx.beginPath();
    var startLon = map.lon - 200, endLon = map.lon + 200;
    var edge = dec < 0 ? 84 : -80;
    ctx.moveTo(X(startLon), Y(edge));
    for (var lon = startLon; lon <= endLon; lon += 2) {
      var tl = Math.atan(-Math.cos((lon - ss.lon) * RAD) / Math.tan((Math.abs(dec) < .1 ? .1 : dec) * RAD)) / RAD;
      ctx.lineTo(X(lon), Y(tl));
    }
    ctx.lineTo(X(endLon), Y(edge));
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = hatchPattern(ctx);
    window.COUNTRIES.forEach(function (c) {
      if (target && c.id === target.cc) return;
      shift.forEach(function (sh) { if (visible(sh)) { path(c, sh); ctx.fill(); } });
    });
    ctx.restore();
    // pin
    if (target) {
      var lonT = target.lon; while (lonT - map.lon > 180) lonT -= 360; while (lonT - map.lon < -180) lonT += 360;
      var px = X(lonT), py = Y(target.lat);
      ctx.beginPath(); ctx.arc(px, py, 6.5, 0, 7); ctx.fillStyle = "#fff"; ctx.fill();
      ctx.lineWidth = 2.4; ctx.strokeStyle = "#e5484d"; ctx.stroke();
    }
    renderMapCard(target);
  }
  function renderMapCard(c) {
    var box = $("s-mapcard");
    if (!c) { box.innerHTML = '<span><small>' + H.utcLabel(map.offset * 60) + '</small><span class="name">Open ocean</span></span><span class="t">' + H.clock(H.parts("UTC", Date.now() + map.offset * 36e5), S.h24) + '</span>'; box.dataset.id = ""; return; }
    var now = Date.now();
    box.dataset.id = c.id;
    box.innerHTML = '<span><small>' + H.utcLabel(H.offset(c.tz, now)) + '</small><span class="name">' + esc(c.name) + '</span></span><span class="t">' + timeHTML(c, now) + '</span><span class="dn">' + dayIcon(c, now) + '</span>';
  }
  function animateMap() {
    cancelAnimationFrame(map.anim);
    var step = function () {
      var dl = map.tLon - map.lon, da = map.tLat - map.lat;
      if (Math.abs(dl) < .05 && Math.abs(da) < .05) { map.lon = map.tLon; map.lat = map.tLat; drawMap(); return; }
      map.lon += dl * .16; map.lat += da * .16;
      drawMap();
      map.anim = requestAnimationFrame(step);
    };
    map.anim = requestAnimationFrame(step);
  }
  function setOffset(o, fromRuler) {
    o = Math.max(-12, Math.min(14, o));
    var changed = o !== map.offset;
    map.offset = o;
    var c = cityForOffset(o);
    map.tLon = c ? c.lon : o * 15;
    map.tLat = c ? Math.max(-30, Math.min(55, c.lat)) : 20;
    // keep the shortest way round
    while (map.tLon - map.lon > 180) map.tLon -= 360;
    while (map.tLon - map.lon < -180) map.tLon += 360;
    if (changed) haptic("detent");
    qa("#s-ruler-in span").forEach(function (s) { s.classList.toggle("on", +s.dataset.o === o); });
    if (!fromRuler) syncRuler();
    animateMap();
  }
  function buildRuler() {
    var html = '<span class="pad"></span>';
    for (var o = -12; o <= 14; o++) html += '<span data-o="' + o + '">UTC ' + (o > 0 ? "+" + o : o) + "</span>";
    $("s-ruler-in").innerHTML = html + '<span class="pad"></span>';
  }
  function syncRuler(instant) {
    var r = $("s-ruler");
    var left = (map.offset + 12) * 86;
    r.scrollTo({ left: left, behavior: instant ? "auto" : "smooth" });
  }
  function initMap() {
    buildRuler();
    var c = sel(), now = Date.now();
    map.offset = Math.round(H.offset(c.tz, now) / 60);
    map.lon = map.tLon = c.lon; map.lat = map.tLat = Math.max(-30, Math.min(55, c.lat));
    qa("#s-ruler-in span").forEach(function (s) { s.classList.toggle("on", +s.dataset.o === map.offset); });
    var r = $("s-ruler"), rt;
    r.addEventListener("scroll", function () {
      clearTimeout(rt);
      var o = Math.round(r.scrollLeft / 86) - 12;
      if (o !== map.offset) setOffset(o, true);
      rt = setTimeout(function () { var want = (map.offset + 12) * 86; if (Math.abs(r.scrollLeft - want) > 1) r.scrollTo({ left: want, behavior: "smooth" }); }, 140);
    }, { passive: true });
    var cv = $("s-map");
    cv.addEventListener("pointerdown", function (e) { map.drag = { x: e.clientX, lon: map.lon }; cv.setPointerCapture(e.pointerId); cancelAnimationFrame(map.anim); });
    cv.addEventListener("pointermove", function (e) {
      if (!map.drag) return;
      var k = cv.clientWidth / 62;
      map.lon = map.tLon = map.drag.lon - (e.clientX - map.drag.x) / k;
      var o = Math.round(((map.lon + 540) % 360 - 180) / 15);
      if (o !== map.offset) { map.offset = o; haptic("detent"); qa("#s-ruler-in span").forEach(function (s) { s.classList.toggle("on", +s.dataset.o === o); }); }
      drawMap();
    });
    var up = function () { if (!map.drag) return; map.drag = null; setOffset(map.offset); };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    $("s-mapcard").onclick = function () {
      var id = this.dataset.id;
      if (!id) return;
      if (S.cities.indexOf(id) < 0) { H.addCity(id); toast(city(id).name + " added"); } else select(id);
      showTab("clock");
    };
  }

  /* ---- search (both styles) ---- */
  function renderResults(ol, q) {
    var now = Date.now(), list = H.search(q), html = "", group = null;
    list.slice(0, q ? 60 : 200).forEach(function (c) {
      var off = H.offset(c.tz, now), lbl = H.utcLabel(off);
      if (!q && lbl !== group) { group = lbl; html += '<li class="r-group">' + lbl + "</li>"; }
      var added = S.cities.indexOf(c.id) >= 0;
      html += '<li><button data-id="' + c.id + '" class="' + (added ? "added" : "") + '"><span class="r-main"><b>' + esc(c.name) + "</b><small>" + esc(c.region) + " · " + lbl + '</small></span><span class="r-time">' + timeHTML(c, now) + '</span><span class="r-add">' + (added ? "✓" : "+") + "</span></button></li>";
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
      if (studioTab === "world") drawMap();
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
      if (minuteChanged) { if (studioTab === "world") { renderStudioList(); drawMap(); } }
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
    var b = e.target.closest("[data-action],[data-h24],[data-tab],[data-page],.seg button");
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
    p._t = setTimeout(function () { if (p.scrollLeft > p.clientWidth / 2) { drawMap(); syncRuler(true); } }, 80);
  }, { passive: true });
  window.addEventListener("resize", function () { renderAll(); goPage(dPage, false); });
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
