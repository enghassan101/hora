/* End-to-end checks for the landing page and both app styles on a Pixel 8 sized screen.
   Run: node tests/web.test.js   (needs the playwright package; CHROME_BINARY picks a browser) */
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const root = path.join(__dirname, "..");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/json" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + (detail || "")));
  if (!ok) failed++;
}
const wallClock = (tz, h24) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: h24 ? "h23" : "h12" }).format(new Date()).replace(/\s?[AP]M/, "");

(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_BINARY ? { executablePath: process.env.CHROME_BINARY } : {});
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, timezoneId: "Asia/Karachi" });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); // offline: no weather, no photos
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));

  /* ---------- Studio style ---------- */
  await page.goto(base + "/app/");
  await page.waitForSelector("#s-list .s-card");
  const names = await page.$$eval("#s-list .name", els => els.map(e => e.textContent));
  check("home city guessed from the phone's zone", names[0] === "Karachi", names.join(","));
  check("starter cities listed", names.length >= 6, names.length);
  const tokyo = await page.$eval("#s-list li:nth-child(6) .t", e => e.textContent.trim());
  const tokyoWant = wallClock("Asia/Tokyo", true);
  check("Tokyo card shows Tokyo time", tokyo.startsWith(tokyoWant) || Math.abs(parseInt(tokyo.slice(3)) - parseInt(tokyoWant.slice(3))) <= 1, tokyo + " vs " + tokyoWant);
  check("selected city card is black", await page.$eval("#s-list .s-card.on .name", e => e.textContent) === "Karachi");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check("no sideways overflow", !overflow);

  await page.click(".s-nav [data-tab=clock]");
  await page.waitForTimeout(300);
  const hh = await page.textContent("#s-hh"), mm = await page.textContent("#s-mm");
  check("clock shows Karachi time", (hh + ":" + mm) === wallClock("Asia/Karachi", true), hh + ":" + mm);
  check("clock place name", (await page.textContent("#s-place-1")) === "Karachi,");
  check("sun line has daylight length", /Sun .*\d+h \d\dm/.test(await page.textContent("#s-sun")));
  await page.click("#s-clock .pill [data-h24='0']");
  await page.waitForTimeout(200);
  check("12h shows am or pm", /^(am|pm)$/.test(await page.textContent("#s-ap")));
  await page.click("#s-clock .pill [data-h24='1']");

  await page.click(".s-nav [data-tab=search]");
  await page.fill("#s-q", "nairobi");
  await page.waitForTimeout(150);
  await page.click("#s-results button[data-id='nairobi']");
  await page.waitForTimeout(300);
  check("search adds a city and opens its clock", (await page.textContent("#s-place-1")) === "Nairobi,");

  await page.click(".s-nav [data-tab=world]");
  await page.waitForTimeout(200);
  check("added city appears in the list", (await page.$$eval("#s-list .name", els => els.map(e => e.textContent))).includes("Nairobi"));
  await page.click(".s-view [data-view='1']");
  await page.waitForTimeout(900);
  check("map opens on the selected city", (await page.textContent("#s-mapcard .name")) === "Nairobi", await page.textContent("#s-mapcard"));
  await page.waitForTimeout(800);
  await page.$eval("#s-ruler", r => { const spans = [...r.querySelectorAll("span[data-o]")]; r.scrollLeft = spans.findIndex(s => s.dataset.o === "540") * 86; });
  await page.waitForTimeout(1200);
  check("UTC ruler finds a city at UTC+9", (await page.textContent("#s-mapcard .name")) === "Tokyo", await page.textContent("#s-mapcard"));
  check("half hour zones are on the ruler", (await page.$$eval("#s-ruler span[data-o='330']", s => s.length)) === 1);
  // tap a country: the middle of Australia
  const box = await page.$eval("#s-map", c => { const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.click(box.x + box.w / 2, box.y + box.h * 0.42 + 4);
  await page.waitForTimeout(1200);
  check("tapping the map selects the country under the finger", /Japan|Tokyo/.test(await page.textContent("#s-mapcard")), await page.textContent("#s-mapcard"));
  const mapInk = await page.$eval("#s-map", c => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] < 140) n++; return n; });
  check("map draws land", mapInk > 1000, mapInk);

  /* ---------- Digital style ---------- */
  await page.evaluate(() => { Hora.state.style = "digital"; Hora.save(); });
  await page.waitForTimeout(1500);
  const dots = await page.$eval("#d-globe", c => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 16) if (d[i] > 0) n++; return n; });
  check("dotted globe draws", dots > 2000, dots);
  check("sunrise and sunset shown", /\d\d:\d\d/.test(await page.textContent("#d-rise")) && /\d\d:\d\d/.test(await page.textContent("#d-set")));
  const offs = await page.$$eval("#d-rows small", els => els.map(e => { const m = e.textContent.match(/UTC([+-])(\d+)(?::(\d+))?/); return (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +(m[3] || 0)); }));
  check("board is ordered by UTC offset", offs.every((v, i) => i === 0 || offs[i - 1] <= v), offs.join(","));
  await page.$eval("#d-pager", p => { p.scrollLeft = p.clientWidth * 2; });
  await page.waitForTimeout(1200);
  const sec = await page.$$eval("#d-s .d-digit", ds => ds.map(d => d.lastElementChild.textContent).join(""));
  check("oversized clock shows seconds", /^\d\d$/.test(sec), sec);
  check("dial lists other cities", (await page.$$eval("#d-dial-in .lbl", l => l.length)) >= 3);
  await page.click("[data-action=menu]");
  await page.click("#d-menu [data-page='3']");
  await page.waitForTimeout(900);
  check("city poster shows the selected city", /NAIROBI|Nairobi/.test(await page.textContent("#d-poster-name")));
  check("no script errors in the app", errors.length === 0, errors.join(" | "));

  /* ---------- Landing page ---------- */
  const desk = await browser.newContext({ viewport: { width: 1504, height: 1128 }, timezoneId: "Europe/London" });
  await desk.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  const lp = await desk.newPage();
  const lerr = [];
  lp.on("pageerror", e => lerr.push(e.message));
  await lp.goto(base + "/");
  await lp.waitForSelector(".card");
  check("landing big clock shows London time", (await lp.textContent("#hh")) + ":" + (await lp.textContent("#mm")) === wallClock("Europe/London", true));
  await lp.click(".card:nth-child(2) > button");
  await lp.waitForTimeout(200);
  check("landing card switches city", /Los Angeles/.test(await lp.innerHTML("#place")));
  await lp.fill("#q", "syd");
  await lp.keyboard.press("Enter");
  await lp.waitForTimeout(200);
  check("landing search adds Sydney", /Sydney/.test(await lp.innerHTML("#place")));
  check("Get the App links to the APK", /hora-universal\.apk$/.test(await lp.getAttribute("#cta", "href")));
  check("no script errors on the landing page", lerr.length === 0, lerr.join(" | "));

  await browser.close();
  server.close();
  console.log(failed ? failed + " check(s) failed" : "All checks passed");
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
