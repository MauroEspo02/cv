import { isAuthenticated, jsonResponse } from "../../_lib/auth.js";
import { withCap } from "../../_lib/capodanno.js";

/* Lista della spesa di Capodanno: la legge chiunque abbia il link, la modifica solo Mauro (password del pannello) */
const NO_STORE = { "Cache-Control": "no-store" };
const num = (v, max) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
const txt = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

function clean(d) {
  if (!d || !Array.isArray(d.items)) return null;
  return {
    people: Math.round(num(d.people, 500)) || 40,
    items: d.items.slice(0, 80).map((i) => ({
      id: txt(i.id, 20) || Math.random().toString(36).slice(2, 10),
      name: txt(i.name, 60) || "Senza nome",
      unit: txt(i.unit, 20),
      qty: num(i.qty, 10000),
      price: num(i.price, 10000),
      drinks: num(i.drinks, 1000),
      real: i.real === null || i.real === "" || i.real === undefined ? null : num(i.real, 100000),
      done: !!i.done,
    })),
  };
}

export async function onRequestGet({ request, env }) {
  return withCap(env, async () => {
    const row = await env.DB.prepare("SELECT v FROM cap_settings WHERE k = 'spesa'").first();
    return jsonResponse({ data: row ? JSON.parse(row.v) : null, admin: await isAuthenticated(request, env) }, { headers: NO_STORE });
  });
}

export async function onRequestPost({ request, env }) {
  if (!(await isAuthenticated(request, env))) return jsonResponse({ error: "Accedi per salvare." }, { status: 401 });
  const raw = await request.text();
  let d = null;
  try { if (raw.length <= 40000) d = clean(JSON.parse(raw)); } catch (e) {}
  if (!d) return jsonResponse({ error: "Richiesta non valida." }, { status: 400 });
  return withCap(env, async () => {
    await env.DB.prepare("INSERT INTO cap_settings (k, v) VALUES ('spesa', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(d)).run();
    return jsonResponse({ ok: true }, { headers: NO_STORE });
  });
}
