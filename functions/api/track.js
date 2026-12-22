import { withTable, romeDay } from "../_lib/stats.js";

const PAGES = new Set(["/", "/cv/", "/materiali/", "/music-piracy/", "/mpaemea/", "/ninna/"]);
const NAME = /^[a-z0-9:/._-]{1,80}$/;
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|embedly|curl|wget|python|node-fetch/i;
const HOSTS = /^(?:www\.)?mauroesposito19\.com$|\.pages\.dev$|^localhost$|^127\.0\.0\.1$/;

function bucket(ms) {
  if (ms < 10000) return "0-10s";
  if (ms < 30000) return "10-30s";
  if (ms < 120000) return "30s-2m";
  if (ms < 300000) return "2-5m";
  return "5m+";
}

const ok = () => new Response(null, { status: 204 });

export async function onRequestPost({ request, env }) {
  /* qualunque cosa vada storta, la pagina del visitatore non deve accorgersene */
  try {
    const origin = request.headers.get("Origin");
    if (origin) {
      let host = "";
      try { host = new URL(origin).hostname; } catch (e) {}
      if (!HOSTS.test(host)) return ok();
    }
    if (BOT.test(request.headers.get("User-Agent") || "")) return ok();

    const raw = await request.text();
    if (raw.length > 2048) return ok();
    const body = JSON.parse(raw);
    const page = PAGES.has(body.p) ? body.p : "altro";
    const events = Array.isArray(body.e) ? body.e.slice(0, 5) : [];

    const rows = [];
    for (const ev of events) {
      if (ev.k === "view") {
        rows.push(["view", "", 1, 0]);
        /* il paese lo dice Cloudflare: si somma solo il codice a due lettere, niente IP */
        const c = request.cf && request.cf.country;
        if (typeof c === "string" && /^([A-Z]{2}|T1)$/.test(c) && c !== "XX") rows.push(["country", c.toLowerCase(), 1, 0]);
      }
      else if (ev.k === "click" && typeof ev.n === "string" && NAME.test(ev.n)) rows.push(["click", ev.n, 1, 0]);
      else if (ev.k === "time" && Number.isFinite(ev.ms) && ev.ms >= 1000) {
        const ms = Math.min(Math.round(ev.ms), 30 * 60 * 1000);
        rows.push(ev.f ? ["time", bucket(ms), 1, ms] : ["time", "extra", 0, ms]);
      }
    }
    if (!rows.length) return ok();

    const day = romeDay();
    const sql = `INSERT INTO stats (day, page, kind, name, n, ms) VALUES (?, ?, ?, ?, ?, ?)
                 ON CONFLICT (day, page, kind, name) DO UPDATE SET n = n + excluded.n, ms = ms + excluded.ms`;
    await withTable(env, () =>
      env.DB.batch(rows.map(([kind, name, n, ms]) => env.DB.prepare(sql).bind(day, page, kind, name, n, ms)))
    );
  } catch (e) {}
  return ok();
}
