/* Statistiche anonime del sito: conteggi sommati per giorno, pagina e nome dell'evento.
   Nessun indirizzo IP, nessun identificativo del visitatore. */

export const SCHEMA = `CREATE TABLE IF NOT EXISTS stats (
  day  TEXT    NOT NULL,
  page TEXT    NOT NULL,
  kind TEXT    NOT NULL,
  name TEXT    NOT NULL DEFAULT '',
  n    INTEGER NOT NULL DEFAULT 0,
  ms   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, page, kind, name)
)`;

/* La tabella si crea da sola alla prima scrittura, cosi' non serve lanciare la migrazione a mano */
export async function withTable(env, fn) {
  try {
    return await fn();
  } catch (e) {
    if (!/no such table/i.test(String(e && e.message))) throw e;
    await env.DB.prepare(SCHEMA).run();
    return await fn();
  }
}

export function romeDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
