import { isAuthenticated, jsonResponse } from "../../_lib/auth.js";
import { withCap } from "../../_lib/capodanno.js";

/* Chi ha dato i soldi per Capodanno: la legge chi ha il link, la modifica solo Mauro (password del pannello) */
const NO_STORE = { "Cache-Control": "no-store" };
const num = (v, max) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
const txt = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

function clean(d) {
  if (!d || !Array.isArray(d.people)) return null;
  return {
    quota: num(d.quota, 10000),
    people: d.people.slice(0, 120).map((p) => ({
      id: txt(p.id, 20) || Math.random().toString(36).slice(2, 10),
      name: txt(p.name, 60) || "Senza nome",
      paid: p.paid === null || p.paid === "" || p.paid === undefined ? null : num(p.paid, 100000),
    })),
  };
}

export async function onRequestGet({ request, env }) {
  return withCap(env, async () => {
    const [row, spesa] = await Promise.all([
      env.DB.prepare("SELECT v FROM cap_settings WHERE k = 'soldi'").first(),
      env.DB.prepare("SELECT v FROM cap_settings WHERE k = 'spesa'").first(),
    ]);
    let suggested = null;
    if (spesa) {
      const s = JSON.parse(spesa.v);
      const tot = s.items.reduce((t, i) => t + (i.real == null ? i.qty * i.price : i.real), 0);
      suggested = { total: tot, people: s.people };
    }
    return jsonResponse({ data: row ? JSON.parse(row.v) : null, spesa: suggested, admin: await isAuthenticated(request, env) }, { headers: NO_STORE });
  });
}

export async function onRequestPost({ request, env }) {
  if (!(await isAuthenticated(request, env))) return jsonResponse({ error: "Accedi per salvare." }, { status: 401 });
  const raw = await request.text();
  let d = null;
  try { if (raw.length <= 40000) d = clean(JSON.parse(raw)); } catch (e) {}
  if (!d) return jsonResponse({ error: "Richiesta non valida." }, { status: 400 });
  return withCap(env, async () => {
    await env.DB.prepare("INSERT INTO cap_settings (k, v) VALUES ('soldi', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(d)).run();
    return jsonResponse({ ok: true }, { headers: NO_STORE });
  });
}
