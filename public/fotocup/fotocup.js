/* Foto Cup: le foto sono cifrate nel repository; la chiave sta solo nel link personale (dopo il #). */
const $ = (s) => document.querySelector(s);
const el = (t, p, ...k) => { const n = Object.assign(document.createElement(t), p); n.append(...k.filter((x) => x || x === 0)); return n; };
const MAX = 12, KEY = "fotocup-code";
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let code = "", me = null, K = null, photos = [], urls = {}, picks = [], at = 0;

const say = (t, err) => { $("#msg").hidden = !t; $("#msg").textContent = t || ""; $("#msg").className = "msg" + (err ? " err" : ""); };

async function open(entry, iter) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: unb64(entry.s), iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const c = unb64(entry.c);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: c.slice(0, 12) }, key, c.slice(12))));
}
async function dec(buf) { const b = new Uint8Array(buf); return crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, K, b.slice(12)); }

async function api(body) {
  const r = await fetch("/api/fotocup", body ? { method: "POST", headers: { "Content-Type": "application/json", "X-Code": code }, body: JSON.stringify(body) } : { headers: { "X-Code": code }, cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Qualcosa non ha funzionato.");
  return d;
}

async function load(p) {
  if (urls[p.id]) return urls[p.id];
  const r = await fetch(`/fotocup/f/${p.id}.bin`, { cache: "force-cache" });
  return (urls[p.id] = URL.createObjectURL(new Blob([await dec(await r.arrayBuffer())], { type: "image/jpeg" })));
}

function drawGrid() {
  $("#count").textContent = picks.length;
  $("#grid").replaceChildren(...photos.map((p, i) => {
    const img = el("img", { alt: `Foto ${p.n}` });
    load(p).then((u) => (img.src = u));
    const li = el("li", { className: picks.includes(p.id) ? "on" : "" },
      el("button", { type: "button", ariaLabel: `Foto ${p.n}${picks.includes(p.id) ? ", scelta" : ""}`, onclick: () => show(i) }, img), el("span", { className: "n", textContent: p.n }));
    return li;
  }));
}

async function show(i) {
  at = (i + photos.length) % photos.length;
  const p = photos[at];
  $("#viewer").hidden = false;
  $("#big").alt = `Foto ${p.n}`;
  $("#big").src = await load(p);
  $("#pos").textContent = `${at + 1} / ${photos.length}`;
  const on = picks.includes(p.id);
  $("#star").setAttribute("aria-pressed", on);
  $("#star").textContent = on ? "★ Scelta" : "☆ Scegli";
  $("#star").hidden = me.role !== "judge";
  photos[(at + 1) % photos.length] && load(photos[(at + 1) % photos.length]);
}

async function toggle() {
  const id = photos[at].id;
  const next = picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id];
  if (next.length > MAX) { $("#star").textContent = `Hai già ${MAX} foto`; return setTimeout(() => show(at), 1400); }
  const old = picks; picks = next; show(at); drawGrid();
  try { await api({ picks }); } catch (e) { picks = old; show(at); drawGrid(); alert(e.message); }
}

async function drawAdmin() {
  const { all } = await api();
  const votes = Object.fromEntries(photos.map((p) => [p.id, []]));
  for (const [jid, list] of Object.entries(all)) for (const id of list) votes[id] && votes[id].push(me.names[jid] || jid);
  const judges = Object.keys(all).filter((j) => all[j].length).map((j) => `${me.names[j] || j} (${all[j].length})`);
  $("#adminHint").textContent = judges.length ? `Hanno votato: ${judges.join(", ")}. In caso di parità vince l'ordine di arrivo.` : "Nessun giudice ha ancora votato.";
  const order = [...photos].sort((a, b) => votes[b.id].length - votes[a.id].length || a.n - b.n);
  $("#rank").replaceChildren(...order.map((p, i) => {
    const img = el("img", { alt: `Foto ${p.n}` }); load(p).then((u) => (img.src = u));
    const dl = el("button", { type: "button", textContent: "Scarica", onclick: () => download(p) });
    return el("li", { className: i < MAX && votes[p.id].length ? "top" : "" },
      el("button", { type: "button", className: "thumb", style: "all:unset;cursor:pointer", ariaLabel: `Apri la foto ${p.n}`, onclick: () => show(photos.indexOf(p)) }, img),
      el("div", {}, el("b", { textContent: `${votes[p.id].length} ${votes[p.id].length === 1 ? "voto" : "voti"}` }), el("small", { textContent: `Foto ${p.n}` + (votes[p.id].length ? ` · ${votes[p.id].join(", ")}` : "") })), dl);
  }));
  $("#dlTop").onclick = async () => { for (const p of order.filter((p) => votes[p.id].length).slice(0, MAX)) { await download(p); await new Promise((r) => setTimeout(r, 400)); } };
  $("#dlAll").onclick = async () => { for (const p of photos) { await download(p); await new Promise((r) => setTimeout(r, 400)); } };
}

async function download(p) { el("a", { href: await load(p), download: `fotocup-${String(p.n).padStart(2, "0")}.jpg` }).click(); }

$("#prev").onclick = () => show(at - 1);
$("#next").onclick = () => show(at + 1);
$("#star").onclick = toggle;
$("#close").onclick = () => { $("#viewer").hidden = true; };
document.addEventListener("keydown", (e) => {
  if ($("#viewer").hidden) return;
  if (e.key === "Escape") $("#close").click(); else if (e.key === "ArrowLeft") show(at - 1); else if (e.key === "ArrowRight") show(at + 1);
});
let tx = 0;
$("#viewer").addEventListener("touchstart", (e) => (tx = e.touches[0].clientX), { passive: true });
$("#viewer").addEventListener("touchend", (e) => { const d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 60) show(at + (d < 0 ? 1 : -1)); });

(async () => {
  /* il codice arriva nel link (#codice); poi lo tengo su questo telefono e lo tolgo dalla barra */
  const h = location.hash.slice(1);
  if (/^[a-z0-9]{16}$/.test(h)) { code = h; try { localStorage.setItem(KEY, h); } catch (e) {} history.replaceState(null, "", location.pathname); }
  else { try { code = localStorage.getItem(KEY) || ""; } catch (e) {} }
  if (!code) return say("Per entrare apri il link personale che ti ha mandato Mauro.", true);
  try {
    const keys = await (await fetch("/fotocup/keys.json", { cache: "no-store" })).json();
    for (const e of keys.e) { try { me = await open(e, keys.iter); break; } catch (_) {} }
    if (!me) { try { localStorage.removeItem(KEY); } catch (e) {} return say("Questo link non è valido. Chiedi a Mauro di rimandartelo.", true); }
    K = await crypto.subtle.importKey("raw", unb64(me.k), "AES-GCM", false, ["decrypt"]);
    photos = JSON.parse(new TextDecoder().decode(await dec(await (await fetch(`/fotocup/m.bin?v=${keys.v}`, { cache: "no-store" })).arrayBuffer())));
    $("#lead").textContent = me.role === "admin" ? "Classifica della giuria" : `Ciao ${me.name}, sei in giuria`;
    say(photos.length ? "" : "Ancora nessuna foto: torna più tardi.");
    if (me.role === "admin") { $("#admin").hidden = false; await drawAdmin(); }
    else { picks = (await api()).picks.filter((id) => photos.some((p) => p.id === id)); $("#judge").hidden = false; drawGrid(); }
  } catch (e) { say(e instanceof TypeError ? "Non c'è connessione. Riprova." : e.message, true); }
})();
