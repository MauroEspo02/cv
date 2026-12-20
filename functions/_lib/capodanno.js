/* Capodanno Carditese: lista invitati, risposte, attività e voti.
   La lista dei nomi NON sta nel repository (che è pubblico): si incolla dal pannello e vive solo nel database. */

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS cap_guests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    key TEXT NOT NULL UNIQUE,
    token TEXT,
    code TEXT,
    sent_at INTEGER,
    opened_at INTEGER,
    nick TEXT,
    photo TEXT,
    photo_at INTEGER,
    answer TEXT,
    updated_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS cap_activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    key TEXT NOT NULL UNIQUE,
    by_guest INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS cap_votes (
    activity_id INTEGER NOT NULL,
    guest_id INTEGER NOT NULL,
    PRIMARY KEY (activity_id, guest_id)
  )`,
  `CREATE TABLE IF NOT EXISTS cap_settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS cap_stage (
    slot TEXT PRIMARY KEY,
    guest_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    at INTEGER NOT NULL
  )`,
];

const FIRST_ACTIVITIES = [
  "Tombolata con Chicco Pazzariello",
  "Asso che fugge",
  "Sette e mezzo",
  "Mercante in fiera",
  "Karaoke neomelodico",
  "Quizzone del 2026",
  "Prima o dopo? (il gioco della timeline)",
  "Torneo di beer pong",
];

export const OPTIONS = {
  coming: ["Sì", "Forse", "No"],
  arrival: ["22:30", "23:00", "23:30", "Dopo mezzanotte", "Dopo l'una"],
  stage: ["Karaoke", "Presentazione"],
  drinks: ["Vino rosso", "Vino bianco", "Birra", "Spritz", "Gin tonic", "Rum e cola", "Amaro", "Spumante a mezzanotte", "Bibite analcoliche", "Solo acqua"],
  food: ["Antipasti e salumi", "Rustici e fritti", "Pizza", "Panini", "Pasta al forno", "Carne", "Pesce", "Cotechino e lenticchie", "Piatti vegetariani", "Struffoli e dolci"],
  help: ["Spesa", "Cucina", "Montare e decorare", "Musica e casse", "Pulizie del giorno dopo"],
};

export const INFO_KEYS = ["orario", "luogo", "indirizzo", "quota", "portare", "entro", "note"];
/* senza registrarsi si vedono solo queste: l'indirizzo lo legge chi ha scelto il suo nome */
export const PUBLIC_INFO = ["orario", "entro"];

export const clean = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
export const keyOf = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/* Le tabelle si creano da sole alla prima richiesta, con le attività di partenza */
export async function withCap(env, fn) {
  try {
    return await fn();
  } catch (e) {
    const msg = String(e && e.message);
    if (/no such column|has no column named/i.test(msg)) {
      /* tabella nata prima dei link personali: si aggiungono le colonne che mancano */
      for (const c of ["code TEXT", "sent_at INTEGER", "opened_at INTEGER", "nick TEXT", "photo TEXT", "photo_at INTEGER"]) {
        try { await env.DB.prepare("ALTER TABLE cap_guests ADD COLUMN " + c).run(); }
        catch (x) { if (!/duplicate column/i.test(String(x && x.message))) throw x; }
      }
      return await fn();
    }
    if (!/no such table/i.test(msg)) throw e;
    await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
    /* le attività di partenza solo la prima volta: quelle cancellate dal pannello non tornano */
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM cap_activities").first();
    if (!n) await env.DB.batch(FIRST_ACTIVITIES.map((t) => env.DB.prepare("INSERT OR IGNORE INTO cap_activities (title, key) VALUES (?, ?)").bind(t, keyOf(t))));
    return await fn();
  }
}

/* Il codice del link personale: 16 caratteri a caso, 80 bit, niente lettere ambigue */
export function newCode() {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => abc[b % 32]).join("");
}

/* La foto arriva già ritagliata e rimpicciolita dal telefono: qui si controlla che sia davvero un JPEG piccolo */
export function readPhoto(v) {
  if (v === null || v === "") return null;
  const m = typeof v === "string" && v.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m || m[1].length > 100000 || !m[1].startsWith("/9j/")) return undefined;
  return m[1];
}

/* Chi viene, con foto e soprannome: lo vede solo chi è entrato dal suo link */
export async function readPeople(env) {
  const { results } = await env.DB.prepare(
    "SELECT id, name, nick, photo_at, json_extract(answer, '$.coming') AS coming FROM cap_guests WHERE answer IS NOT NULL OR nick IS NOT NULL OR photo_at IS NOT NULL"
  ).all();
  return results.map((g) => ({ id: g.id, name: g.name, nick: g.nick || "", photo: g.photo_at || 0, coming: g.coming || "" }));
}

/* Il palco: turni da 5 minuti negli spazi liberi. Orari indicativi, si possono cambiare qui. */
const slots = (block, from, n) => Array.from({ length: n }, (_, i) => {
  const m = from + i * 5;
  return { id: `${block}-${i}`, block, time: `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` };
});
export const STAGE_BLOCKS = { primo: "Spazio libero delle 3:00", secondo: "Spazio libero dopo l'Asso che fugge" };
export const SLOTS = [...slots("primo", 180, 9), ...slots("secondo", 270, 9)];
export const MAX_STAGE = 2;

export async function readStage(env, meId = 0) {
  const { results } = await env.DB.prepare(
    "SELECT s.slot, s.kind, s.title, g.id, g.name, g.nick, g.photo_at FROM cap_stage s JOIN cap_guests g ON g.id = s.guest_id"
  ).all();
  const taken = Object.fromEntries(results.map((r) => [r.slot, r]));
  return SLOTS.map((s) => {
    const b = taken[s.id];
    return { ...s, label: STAGE_BLOCKS[s.block], booked: b ? { id: b.id, name: b.name, nick: b.nick || "", photo: b.photo_at || 0, kind: b.kind, title: b.title, mine: b.id === meId } : null };
  });
}

export async function readInfo(env) {
  const { results } = await env.DB.prepare("SELECT k, v FROM cap_settings").all();
  return Object.fromEntries(results.map((r) => [r.k, r.v]));
}

export async function readActivities(env, guestId = 0) {
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.title, COALESCE(g.nick, g.name) AS by, COUNT(v.guest_id) AS votes, COALESCE(MAX(v.guest_id = ?), 0) AS mine
     FROM cap_activities a
     LEFT JOIN cap_guests g ON g.id = a.by_guest
     LEFT JOIN cap_votes v ON v.activity_id = a.id
     GROUP BY a.id ORDER BY votes DESC, a.id`
  ).bind(guestId).all();
  return results.map((r) => ({ ...r, mine: !!r.mine }));
}
