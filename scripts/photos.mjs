// Finds one representative photo per city on Wikimedia Commons (Wikidata "image", P18)
// and writes app/data/photos.js. Run by .github/workflows/photos.yml; needs network access.
import fs from "node:fs";
const UA = { "User-Agent": "HoraWorldTime/1.0 (https://github.com/enghassan101/hora)" };
const root = new URL("..", import.meta.url).pathname;
globalThis.window = {};
eval(fs.readFileSync(root + "app/data/cities.js", "utf8"));
const cities = window.CITIES;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { headers: UA });
    if (r.ok) return r;
    await sleep(1500 * (i + 1));
  }
  throw new Error("failed " + url);
}
const file = v => decodeURIComponent(String(v).split("/").pop()).replace(/ /g, "_");
const found = {};

// 1. capitals: country (ISO numeric) -> capital -> image, choosing the capital nearest our point
const sparql = `SELECT ?num ?coord ?img WHERE { ?c wdt:P299 ?num; wdt:P36 ?cap. ?cap wdt:P18 ?img; wdt:P625 ?coord. }`;
const sj = await (await get("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(sparql))).json();
const caps = {};
for (const b of sj.results.bindings) {
  const m = b.coord.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
  (caps[b.num.value.padStart(3, "0")] ||= []).push({ lon: +m[1], lat: +m[2], img: file(b.img.value) });
}
for (const c of cities.filter(c => c.capital)) {
  const opts = (caps[c.cc] || []).map(o => ({ ...o, d: Math.hypot(o.lat - c.lat, o.lon - c.lon) })).sort((a, b) => a.d - b.d);
  if (opts[0] && opts[0].d < 1) found[c.id] = opts[0].img;
}
console.log(`capitals matched: ${Object.keys(found).length}`);
// 2. everything else (and capitals still missing): English Wikipedia title -> Wikidata item -> image
const rest = cities.filter(c => !found[c.id]);
for (let i = 0; i < rest.length; i += 40) {
  const chunk = rest.slice(i, i + 40);
  const titles = chunk.map(c => c.wiki.replace(/_/g, " "));
  const q = await (await get("https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageprops&ppprop=wikibase_item|disambiguation&titles=" + encodeURIComponent(titles.join("|")))).json();
  const norm = {};
  for (const n of [...(q.query.normalized || []), ...(q.query.redirects || [])]) norm[n.from] = n.to;
  const qid = {};
  for (const p of Object.values(q.query.pages)) if (p.pageprops && !("disambiguation" in p.pageprops)) qid[p.title] = p.pageprops.wikibase_item;
  const ids = chunk.map((c, k) => { let t = titles[k]; while (norm[t]) t = norm[t]; return qid[t]; });
  const want = ids.filter(Boolean);
  if (!want.length) continue;
  const w = await (await get("https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=" + want.join("|"))).json();
  chunk.forEach((c, k) => {
    const e = ids[k] && w.entities[ids[k]];
    const p18 = e && e.claims && e.claims.P18 && e.claims.P18[0].mainsnak.datavalue;
    if (p18) found[c.id] = file(p18.value);
  });
  await sleep(300);
}
// 3. keep only photos that really serve at the sizes the app asks for (gently: Commons throttles bursts)
console.log(`candidates: ${Object.keys(found).length} of ${cities.length}`);
const ok = {};
const status = {};
for (const id of Object.keys(found)) {
  if (!/\.(jpe?g|png|webp)$/i.test(found[id])) { status.format = (status.format || 0) + 1; continue; }
  for (let t = 0; t < 4; t++) {
    try {
      const r = await fetch("https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(found[id]) + "?width=330", { headers: UA });
      await r.arrayBuffer();
      status[r.status] = (status[r.status] || 0) + 1;
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * (t + 1)); continue; }
      if (r.ok && /^image\//.test(r.headers.get("content-type") || "")) ok[id] = found[id];
      break;
    } catch (e) { await sleep(2000); }
  }
  await sleep(350);
}
console.log("check status counts", JSON.stringify(status));
const sorted = Object.fromEntries(Object.entries(ok).sort());
fs.writeFileSync(root + "app/data/photos.js",
  "/* One Wikimedia Commons photo per city (Wikidata P18), checked by scripts/photos.mjs. Each file keeps its own license and author on Commons. */\nwindow.PHOTOS = " + JSON.stringify(sorted, null, 0).replace(/","/g, '",\n"') + ";\n");
console.log(`photos: ${Object.keys(sorted).length} of ${cities.length} cities`);
const missing = cities.filter(c => !sorted[c.id]).map(c => c.name);
if (missing.length) console.log("no photo: " + missing.join(", "));
