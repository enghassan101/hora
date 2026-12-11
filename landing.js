/* Hora landing page: live big clock, city cards and search. Shares saved cities with the web app. */
(function () {
  "use strict";
  var H = window.Hora, S = H.state;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var last = {}, lastMinute = -1;
  $("cta").href = H.APK_URL;

  function sel() { return H.byId[S.selected] || H.byId[S.cities[0]]; }
  function setNum(id, v) {
    var el = $(id);
    if (el.textContent === v) return;
    el.textContent = v;
    if (last[id] !== undefined) { el.classList.remove("flip"); void el.offsetWidth; el.classList.add("flip"); }
    last[id] = v;
  }
  function renderClock() {
    var c = sel(), now = Date.now(), p = H.parts(c.tz, now), t = H.hm(p, S.h24);
    setNum("hh", t.h); setNum("mm", t.m); setNum("ss", t.s);
  }
  function renderInfo() {
    var c = sel(), now = Date.now(), p = H.parts(c.tz, now), d = H.daylight(c, now, S.h24);
    var ap = function (x, a) { return S.h24 ? x : x + " " + a; };
    $("label").textContent = c.id === S.home ? "Current" : "Showing " + c.name;
    $("sun").textContent = "Sun ☀ : " + (d.rise ? ap(d.riseText, d.riseAp) + " - " + ap(d.setText, d.setAp) + " (" + d.length + ")" : d.text);
    $("date").textContent = p.wd + ", " + H.MONTHS[p.mo - 1].slice(0, 3) + " " + p.d + " " + p.y;
    var parts = c.region.split(", ");
    var html = esc(c.name) + ",<br>" + esc(parts[parts.length - 1]);
    if ($("place").innerHTML !== html) { $("place").innerHTML = html; $("place").style.animation = "none"; void $("place").offsetWidth; $("place").style.animation = ""; }
    document.title = H.clock(p, S.h24) + " " + c.name + " · Hora";
    [].forEach.call(document.querySelectorAll("[data-h24]"), function (b) { b.classList.toggle("on", (b.dataset.h24 === "1") === !!S.h24); });
  }
  function renderCards() {
    var now = Date.now(), ol = $("cards");
    ol.innerHTML = S.cities.map(function (id) {
      var c = H.byId[id], t = H.hm(H.parts(c.tz, now), S.h24), day = H.isDay(c, now);
      return '<li class="card' + (id === S.selected ? " on" : "") + '"><button data-id="' + id + '"><span class="n">' + esc(c.name) + '</span><span class="u">' + H.utcLabel(H.offset(c.tz, now)) +
        '</span><span class="t">' + t.h + ":" + t.m + (S.h24 ? "" : "<sup>" + t.ap + "</sup>") + '</span><span class="d">' + (day ? '<svg class="dn"><use href="#i-sun"/></svg>Day' : '<svg class="dn moon"><use href="#i-moon"/></svg>Night') + '</span></button>' +
        (S.cities.length > 1 ? '<button class="x" data-remove="' + id + '" aria-label="Remove ' + esc(c.name) + '"><svg class="ico"><use href="#i-close"/></svg></button>' : "") + "</li>";
    }).join("");
  }
  function renderAll() { renderClock(); renderInfo(); renderCards(); }
  function loop() {
    var m = Math.floor(Date.now() / 60000);
    renderClock();
    if (m !== lastMinute) { lastMinute = m; renderInfo(); renderCards(); }
    setTimeout(loop, 1000 - (Date.now() % 1000) + 5);
  }

  $("cards").addEventListener("click", function (e) {
    var r = e.target.closest("[data-remove]");
    if (r) { H.removeCity(r.dataset.remove); return; }
    var b = e.target.closest("[data-id]");
    if (b) { S.selected = b.dataset.id; H.save(); }
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-h24]");
    if (b) { S.h24 = b.dataset.h24 === "1"; H.save(); }
    if (!e.target.closest(".search")) $("results").hidden = true;
  });
  /* search */
  var q = $("q"), res = $("results"), active = 0;
  function showResults() {
    var list = H.search(q.value).slice(0, 12), now = Date.now();
    active = 0;
    res.innerHTML = list.map(function (c, i) {
      return '<li><button data-pick="' + c.id + '" class="' + (i === 0 ? "on" : "") + '"><span>' + esc(c.name) + "<small>" + esc(c.region) + " · " + H.utcLabel(H.offset(c.tz, now)) + "</small></span><span>" + H.clock(H.parts(c.tz, now), S.h24) + "</span></button></li>";
    }).join("") || '<li><button disabled>No city found</button></li>';
    res.hidden = false;
  }
  function pick(id) { H.addCity(id); q.value = ""; res.hidden = true; q.blur(); $("cards").scrollTo({ left: 1e5, behavior: "smooth" }); }
  q.addEventListener("input", showResults);
  q.addEventListener("focus", showResults);
  q.addEventListener("keydown", function (e) {
    var items = res.querySelectorAll("[data-pick]");
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      [].forEach.call(items, function (b, i) { b.classList.toggle("on", i === active); });
    } else if (e.key === "Enter" && items[active]) pick(items[active].dataset.pick);
    else if (e.key === "Escape") { res.hidden = true; q.blur(); }
  });
  res.addEventListener("click", function (e) { var b = e.target.closest("[data-pick]"); if (b) pick(b.dataset.pick); });
  $("add").onclick = function () { q.focus(); };
  document.addEventListener("keydown", function (e) { if (e.key === "/" && document.activeElement !== q) { e.preventDefault(); q.focus(); } });

  H.onChange(function () { lastMinute = -1; renderAll(); });
  window.addEventListener("storage", function () { location.reload(); });
  renderAll();
  loop();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () { });
})();
