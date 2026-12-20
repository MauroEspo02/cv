import { jsonResponse } from "../_lib/auth.js";
import { withCap, clean, keyOf, readInfo, readActivities, readPeople, readPhoto, readStage, SLOTS, MAX_STAGE, OPTIONS, PUBLIC_INFO } from "../_lib/capodanno.js";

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

/* Ognuno entra solo dal suo link personale: il codice del link finisce nel cookie ed è la prova */
const CODE = /^[a-z0-9]{16}$/;

const byCode = (env, code) => env.DB.prepare("SELECT id, name, answer, code, nick, photo_at FROM cap_guests WHERE code = ?").bind(code).first();

export async function currentGuest(request, env) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)capodanno=([a-z0-9]{16})(?:;|$)/);
  return m ? byCode(env, m[1]) : null;
}

async function state(env, me) {
  const [info, activities, count, people, stage] = await Promise.all([
    readInfo(env),
    me ? readActivities(env, me.id) : [],
    env.DB.prepare("SELECT COUNT(*) AS total, COUNT(answer) AS answered FROM cap_guests").first(),
    me ? readPeople(env) : [],
    me ? readStage(env, me.id) : [],
  ]);
  return {
    me: me ? { id: me.id, name: me.name, nick: me.nick || "", photo: me.photo_at || 0, answer: me.answer ? JSON.parse(me.answer) : null } : null,
    people,
    stage,
    info: me ? info : Object.fromEntries(PUBLIC_INFO.filter((k) => info[k]).map((k) => [k, info[k]])),
    total: count.total,
    answered: count.answered,
    activities,
    options: OPTIONS,
  };
}

const pick = (v, allowed) => (Array.isArray(v) ? allowed.filter((o) => v.includes(o)) : []);

function readAnswer(a) {
  if (!a || !OPTIONS.coming.includes(a.coming)) throw new Refuse("Dicci prima se vieni.");
  if (a.coming === "No") return { coming: "No", notes: clean(a.notes, 300) };
  return {
    coming: a.coming,
    arrival: OPTIONS.arrival.includes(a.arrival) ? a.arrival : "",
    drinks: pick(a.drinks, OPTIONS.drinks), drinksOther: clean(a.drinksOther, 120),
    food: pick(a.food, OPTIONS.food), foodOther: clean(a.foodOther, 120),
    allergies: clean(a.allergies, 200),
    help: pick(a.help, OPTIONS.help),
    notes: clean(a.notes, 300),
  };
}

async function act(request, env, body) {
  if (body.action === "enter") {
    const guest = CODE.test(body.code || "") ? await byCode(env, body.code) : null;
    if (!guest) throw new Refuse("Questo link non è più valido. Chiedi a Mauro di rimandartelo.", 404);
    await env.DB.prepare("UPDATE cap_guests SET opened_at = COALESCE(opened_at, ?) WHERE id = ?").bind(Date.now(), guest.id).run();
    return { guest, setCookie: cookie(request, guest.code, 60 * 24 * 3600) };
  }

  const me = await currentGuest(request, env);
  if (!me) throw new Refuse("Apri il link personale che ti ha mandato Mauro.", 401);

  if (body.action === "coming") {
    /* la domanda d'ingresso: cambia solo "vieni?" e tiene il resto della risposta */
    const old = me.answer ? JSON.parse(me.answer) : {};
    const answer = JSON.stringify(readAnswer({ ...old, coming: body.coming }));
    await env.DB.prepare("UPDATE cap_guests SET answer = ?, updated_at = ? WHERE id = ?").bind(answer, Date.now(), me.id).run();
    return { guest: { ...me, answer } };
  }

  if (body.action === "answer") {
    const answer = JSON.stringify(readAnswer(body.answer));
    await env.DB.prepare("UPDATE cap_guests SET answer = ?, updated_at = ? WHERE id = ?").bind(answer, Date.now(), me.id).run();
    return { guest: { ...me, answer } };
  }

  if (body.action === "profile") {
    const nick = clean(body.nick, 24);
    if ("photo" in body) {
      const photo = readPhoto(body.photo);
      if (photo === undefined) throw new Refuse("Questa foto non va bene: prova con un'altra.");
      await env.DB.prepare("UPDATE cap_guests SET nick = ?, photo = ?, photo_at = ? WHERE id = ?").bind(nick || null, photo, photo ? Date.now() : null, me.id).run();
    } else {
      await env.DB.prepare("UPDATE cap_guests SET nick = ? WHERE id = ?").bind(nick || null, me.id).run();
    }
    return { guest: await byCode(env, me.code) };
  }

  if (body.action === "book") {
    const slot = SLOTS.find((s) => s.id === body.slot);
    const title = clean(body.title, 80);
    if (!slot) throw new Refuse("Questo turno non esiste.");
    if (!OPTIONS.stage.includes(body.kind)) throw new Refuse("Scegli se è karaoke o presentazione.");
    if (title.length < 2) throw new Refuse(body.kind === "Karaoke" ? "Scrivi che canzone canti." : "Scrivi di cosa parli.");
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM cap_stage WHERE guest_id = ?").bind(me.id).first();
    if (n >= MAX_STAGE) throw new Refuse(`Hai già ${MAX_STAGE} turni sul palco: lascia spazio agli altri.`);
    const r = await env.DB.prepare("INSERT OR IGNORE INTO cap_stage (slot, guest_id, kind, title, at) VALUES (?, ?, ?, ?, ?)").bind(slot.id, me.id, body.kind, title, Date.now()).run();
    if (!r.meta.changes) throw new Refuse("Qualcuno ha appena preso questo turno: scegline un altro.", 409);
    return { guest: me };
  }

  if (body.action === "unbook") {
    await env.DB.prepare("DELETE FROM cap_stage WHERE slot = ? AND guest_id = ?").bind(String(body.slot || ""), me.id).run();
    return { guest: me };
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
  try { if (raw.length <= 150000) body = JSON.parse(raw); } catch (e) {}
  if (body && body.action !== "profile" && raw.length > 8192) body = null;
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
