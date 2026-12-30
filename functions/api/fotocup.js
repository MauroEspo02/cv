import { jsonResponse } from "../_lib/auth.js";
import { withCap } from "../_lib/capodanno.js";
import { CODES } from "../_lib/fotocup-codes.js";

/* Foto Cup: i voti della giuria. Ogni giudice si riconosce dal suo codice personale; il codice "admin" vede tutti i voti. */
const NO_STORE = { "Cache-Control": "no-store" };
const MAX = 12;

async function who(request) {
  const code = request.headers.get("X-Code") || "";
  if (!/^[a-z0-9]{16}$/.test(code)) return null;
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return CODES[[...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("")] || null;
}
const read = async (env) => { const r = await env.DB.prepare("SELECT v FROM cap_settings WHERE k = 'fotocup'").first(); return r ? JSON.parse(r.v) : {}; };

export async function onRequestGet({ request, env }) {
  const id = await who(request);
  if (!id) return jsonResponse({ error: "Link non valido." }, { status: 401, headers: NO_STORE });
  return withCap(env, async () => {
    const all = await read(env);
    return jsonResponse(id === "admin" ? { all } : { picks: all[id] || [] }, { headers: NO_STORE });
  });
}

export async function onRequestPost({ request, env }) {
  const id = await who(request);
  if (!id || id === "admin") return jsonResponse({ error: "Solo i giudici possono votare." }, { status: 401 });
  let b;
  try { b = await request.json(); } catch (e) { return jsonResponse({ error: "Richiesta non valida." }, { status: 400 }); }
  const picks = [...new Set(Array.isArray(b.picks) ? b.picks.filter((x) => typeof x === "string" && /^[a-z0-9]{10}$/.test(x)) : [])];
  if (picks.length > MAX) return jsonResponse({ error: `Al massimo ${MAX} foto.` }, { status: 400 });
  return withCap(env, async () => {
    const all = await read(env);
    all[id] = picks;
    await env.DB.prepare("INSERT INTO cap_settings (k, v) VALUES ('fotocup', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(all)).run();
    return jsonResponse({ ok: true, picks }, { headers: NO_STORE });
  });
}
