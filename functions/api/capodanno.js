import { jsonResponse } from "../_lib/auth.js";
import { withCap, sha, clean, keyOf, readInfo, readActivities, OPTIONS, PUBLIC_INFO } from "../_lib/capodanno.js";

const COOKIE = "capodanno";
const MAX_PROPOSALS = 3;
const MAX_ACTIVITIES = 60;

class Refuse extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

function cookie(request, value, maxAge) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/api/capodanno; Max-Age=${maxAge}${secure}`;
}

/* Il primo che sceglie un nome lo blocca sul suo telefono: il cookie è la prova */
async function currentGuest(request, env) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)capodanno=([a-f0-9]{64})/);
  if (!m) return null;
  return env.DB.prepare("SELECT id, name, answer FROM cap_guests WHERE token = ?").bind(await sha(m[1])).first();
}

async function state(env, me) {
  const [info, activities, guests] = await Promise.all([
    readInfo(env),
    readActivities(env, me ? me.id : 0),
    env.DB.prepare("SELECT id, name, token IS NOT NULL AS taken, answer IS NOT NULL AS answered FROM cap_guests ORDER BY name COLLATE NOCASE").all(),
  ]);
  const list = guests.results;
  return {
    me: me ? { name: me.name, answer: me.answer ? JSON.parse(me.answer) : null } : null,
    info: me ? info : Object.fromEntries(PUBLIC_INFO.filter((k) => info[k]).map((k) => [k, info[k]])),
    guests: me ? [] : list.map((g) => ({ id: g.id, name: g.name, taken: !!g.taken })),
    total: list.length,
    answered: list.filter((g) => g.answered).length,
    activities,
    options: OPTIONS,
  };
}

const pick = (v, allowed) => (Array.isArray(v) ? allowed.filter((o) => v.includes(o)) : []);

function readAnswer(a) {
  if (!a || !OPTIONS.coming.includes(a.coming)) throw new Refuse("Dicci prima se vieni.");
  if (a.coming === "No") return { coming: "No", notes: clean(a.notes, 300) };
  if (!OPTIONS.arrival.includes(a.arrival)) throw new Refuse("Scegli a che ora pensi di arrivare.");
  return {
    coming: a.coming,
    arrival: a.arrival,
    drinks: pick(a.drinks, OPTIONS.drinks), drinksOther: clean(a.drinksOther, 120),
    food: pick(a.food, OPTIONS.food), foodOther: clean(a.foodOther, 120),
    allergies: clean(a.allergies, 200),
    help: pick(a.help, OPTIONS.help),
    notes: clean(a.notes, 300),
  };
}

async function act(request, env, body) {
  const me = await currentGuest(request, env);

  if (body.action === "claim") {
    if (me) throw new Refuse(`Su questo telefono sei già ${me.name}.`, 409);
    const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const r = await env.DB.prepare("UPDATE cap_guests SET token = ? WHERE id = ? AND token IS NULL").bind(await sha(token), Number(body.id) || 0).run();
    if (!r.meta.changes) throw new Refuse("Questo nome è già stato preso. Se sei tu, scrivi a Mauro e te lo sblocca.", 409);
    const guest = await env.DB.prepare("SELECT id, name, answer FROM cap_guests WHERE id = ?").bind(Number(body.id)).first();
    return { guest, setCookie: cookie(request, token, 60 * 24 * 3600) };
  }

  if (!me) throw new Refuse("Scegli prima il tuo nome.", 401);

  if (body.action === "release") {
    if (me.answer) throw new Refuse("Hai già risposto: per cambiare nome scrivi a Mauro.", 409);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM cap_votes WHERE guest_id = ?").bind(me.id),
      env.DB.prepare("UPDATE cap_guests SET token = NULL WHERE id = ?").bind(me.id),
    ]);
    return { guest: null, setCookie: cookie(request, "", 0) };
  }

  if (body.action === "answer") {
    const answer = JSON.stringify(readAnswer(body.answer));
    await env.DB.prepare("UPDATE cap_guests SET answer = ?, updated_at = ? WHERE id = ?").bind(answer, Date.now(), me.id).run();
    return { guest: { ...me, answer } };
  }

  if (body.action === "vote") {
    const id = Number(body.id) || 0;
    if (body.on) await env.DB.prepare("INSERT OR IGNORE INTO cap_votes (activity_id, guest_id) SELECT id, ? FROM cap_activities WHERE id = ?").bind(me.id, id).run();
    else await env.DB.prepare("DELETE FROM cap_votes WHERE activity_id = ? AND guest_id = ?").bind(id, me.id).run();
    return { guest: me };
  }

  if (body.action === "propose") {
    const title = clean(body.title, 70);
    const key = keyOf(title);
    if (key.length < 3) throw new Refuse("Scrivi il nome dell'attività.");
    const n = await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(by_guest = ?), 0) AS mine FROM cap_activities").bind(me.id).first();
    if (n.mine >= MAX_PROPOSALS) throw new Refuse(`Hai già proposto ${MAX_PROPOSALS} attività: ora tocca agli altri.`);
    if (n.n >= MAX_ACTIVITIES) throw new Refuse("Ci sono già troppe attività: vota tra quelle in lista.");
    const r = await env.DB.prepare("INSERT OR IGNORE INTO cap_activities (title, key, by_guest) VALUES (?, ?, ?)").bind(title, key, me.id).run();
    if (!r.meta.changes) throw new Refuse("Questa attività c'è già: votala nella lista.", 409);
    await env.DB.prepare("INSERT OR IGNORE INTO cap_votes (activity_id, guest_id) SELECT id, ? FROM cap_activities WHERE key = ?").bind(me.id, key).run();
    return { guest: me };
  }

  throw new Refuse("Richiesta non valida.");
}

const NO_STORE = { "Cache-Control": "no-store" };

export async function onRequestGet({ request, env }) {
  return withCap(env, async () => jsonResponse(await state(env, await currentGuest(request, env)), { headers: NO_STORE }));
}

export async function onRequestPost({ request, env }) {
  if (!/^application\/json/i.test(request.headers.get("Content-Type") || "")) return jsonResponse({ error: "Richiesta non valida." }, { status: 415 });
  const raw = await request.text();
  let body = null;
  try { if (raw.length <= 8192) body = JSON.parse(raw); } catch (e) {}
  if (!body || typeof body !== "object") return jsonResponse({ error: "Richiesta non valida." }, { status: 400 });
  try {
    return await withCap(env, async () => {
      const { guest, setCookie } = await act(request, env, body);
      return jsonResponse(await state(env, guest), { headers: setCookie ? { ...NO_STORE, "Set-Cookie": setCookie } : NO_STORE });
    });
  } catch (e) {
    if (e instanceof Refuse) return jsonResponse({ error: e.message }, { status: e.status, headers: NO_STORE });
    throw e;
  }
}
