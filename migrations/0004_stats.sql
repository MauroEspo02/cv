-- Statistiche anonime del sito (la tabella si crea anche da sola alla prima visita, vedi functions/_lib/stats.js)
CREATE TABLE IF NOT EXISTS stats (
  day  TEXT    NOT NULL,
  page TEXT    NOT NULL,
  kind TEXT    NOT NULL,
  name TEXT    NOT NULL DEFAULT '',
  n    INTEGER NOT NULL DEFAULT 0,
  ms   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, page, kind, name)
);
