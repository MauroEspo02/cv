import { isAuthenticated, jsonResponse } from "../../_lib/auth.js";
import { withCap, newCode, clean, keyOf, readInfo, readActivities, readStage, OPTIONS, INFO_KEYS } from "../../_lib/capodanno.js";

async function full(env) {
  const { results: bare } = await env.DB.prepare("SELECT id FROM cap_guests WHERE code IS NULL").all();
  if (bare.length) await env.DB.batch(bare.map((g) => env.DB.prepare("UPDATE cap_guests SET code = ? WHERE id = ? AND code IS NULL").bind(newCode(), g.id)));
  const [info, activities, guests, stage] = await Promise.all([
    readInfo(env),
    readActivities(env),
    env.DB.prepare("SELECT id, name, nick, photo_at, code, sent_at, opened_at, answer, updated_at FROM cap_guests ORDER BY name COLLATE NOCASE").all(),
    readStage(env),
  ]);
  return {
    info, activities, stage, options: OPTIONS,
    guests: guests.results.map((g) => ({ id: g.id, name: g.name, nick: g.nick || "", photo: g.photo_at || 0, code: g.code, sent: !!g.sent_at, opened: !!g.opened_at, at: g.updated_at, answer: g.answer ? JSON.parse(g.answer) : null })),
  };
}

const denied = () => jsonResponse({ error: "Non autorizzato" }, { status: 401 });
const NO_STORE = { headers: { "Cache-Control": "no-store" } };

export async function onRequestGet({ request, env }) {
  if (!(await isAuthenticated(request, env))) return denied();
  return withCap(env, async () => jsonResponse(await full(env), NO_STORE));
}

export async function onRequestPost({ request, env }) {
  if (!(await isAuthenticated(request, env))) return denied();
  let b;
  try { b = await request.json(); } catch (e) { return jsonResponse({ error: "Richiesta non valida." }, { status: 400 }); }
  const id = Number(b.id) || 0;

  return withCap(env, async () => {
    if (b.action === "addGuests") {
      const names = String(b.names || "").split(/[\n,;]+/).map((n) => clean(n.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, ""), 40)).filter((n) => keyOf(n)).slice(0, 200);
      if (names.length) await env.DB.batch(names.map((n) => env.DB.prepare("INSERT OR IGNORE INTO cap_guests (name, key) VALUES (?, ?)").bind(n, keyOf(n))));
    } else if (b.action === "removeGuest") {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM cap_stage WHERE guest_id = ?").bind(id),
        env.DB.prepare("DELETE FROM cap_votes WHERE guest_id = ?").bind(id),
        env.DB.prepare("DELETE FROM cap_guests WHERE id = ?").bind(id),
      ]);
    } else if (b.action === "unbookStage") {
      await env.DB.prepare("DELETE FROM cap_stage WHERE slot = ?").bind(String(b.slot || "")).run();
    } else if (b.action === "clearProfile") {
      await env.DB.prepare("UPDATE cap_guests SET nick = NULL, photo = NULL, photo_at = NULL WHERE id = ?").bind(id).run();
    } else if (b.action === "sent") {
      await env.DB.prepare("UPDATE cap_guests SET sent_at = ? WHERE id = ?").bind(Date.now(), id).run();
    } else if (b.action === "newLink") {
      /* il vecchio link smette di funzionare; risposta e voti restano */
      await env.DB.prepare("UPDATE cap_guests SET code = ?, sent_at = NULL, opened_at = NULL WHERE id = ?").bind(newCode(), id).run();
    } else if (b.action === "addActivity") {
      const t = clean(b.title, 70);
      if (keyOf(t)) await env.DB.prepare("INSERT OR IGNORE INTO cap_activities (title, key) VALUES (?, ?)").bind(t, keyOf(t)).run();
    } else if (b.action === "removeActivity") {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM cap_votes WHERE activity_id = ?").bind(id),
        env.DB.prepare("DELETE FROM cap_activities WHERE id = ?").bind(id),
      ]);
    } else if (b.action === "info") {
      await env.DB.batch(INFO_KEYS.map((k) =>
        env.DB.prepare("INSERT INTO cap_settings (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(k, clean(b.info && b.info[k], 400))));
    } else {
      return jsonResponse({ error: "Richiesta non valida." }, { status: 400 });
    }
    return jsonResponse(await full(env), NO_STORE);
  });
}
