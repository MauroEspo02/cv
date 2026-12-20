const $ = (s) => document.querySelector(s);
const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k || k === 0)); return n; };
const form = $("#form");
let S = null, built = false;

async function api(body) {
  const r = await fetch("/api/capodanno", body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Qualcosa non ha funzionato. Riprova tra poco.");
  return d;
}
const reason = (e) => (e instanceof TypeError ? "Non c'è connessione. Riprova." : e.message);

function chips() {
  document.querySelectorAll(".chips").forEach((box) => {
    const name = box.dataset.one || box.dataset.many;
    S.options[name].forEach((o) => box.append(
      el("label", {}, el("input", { type: box.dataset.one ? "radio" : "checkbox", name, value: o }), el("span", { textContent: o }))));
  });
}

function fill(a) {
  if (!a) return;
  form.querySelectorAll(".chips input").forEach((i) => { i.checked = [].concat(a[i.name] || []).includes(i.value); });
  ["drinksOther", "foodOther", "allergies", "notes"].forEach((k) => { form.elements[k].value = a[k] || ""; });
}

function toggle() {
  const c = new FormData(form).get("coming");
  $("#yes").hidden = !c || c === "No";
}

function info() {
  const i = S.info, box = $("#info");
  box.replaceChildren();
  const add = (k, v) => v && box.append(el("dt", { textContent: k }), el("dd", {}, v));
  add("Quando", "31,5 dicembre" + (i.orario ? ", dalle " + i.orario + " in poi" : ""));
  add("Dove", i.luogo);
  if (i.indirizzo) add(i.luogo ? "Indirizzo" : "Dove", el("a", { href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(i.indirizzo), target: "_blank", rel: "noopener", textContent: i.indirizzo }));
  add("Quota", i.quota);
  add("Da portare", i.portare);
  add("Rispondi entro", i.entro);
  add("Note", i.note);
  $("#place").textContent = i.luogo || i.indirizzo ? "La piantina del posto arriva qui." : "Il posto e la piantina arrivano qui appena sono decisi.";
}

function acts() {
  $("#acts").replaceChildren(...S.activities.map((a) => {
    const b = el("button", { type: "button", textContent: a.mine ? "Votata" : "Vota" });
    b.setAttribute("aria-pressed", a.mine);
    b.setAttribute("aria-label", (a.mine ? "Togli il voto a " : "Vota ") + a.title);
    b.dataset.id = a.id;
    b.onclick = async () => {
      b.disabled = true; $("#actMsg").textContent = "";
      try {
        const order = S.activities.map((x) => x.id), at = (x) => (order.indexOf(x.id) + 1 || 999);
        S = await api({ action: "vote", id: a.id, on: !a.mine });
        S.activities.sort((x, y) => at(x) - at(y)); /* la lista non si sposta sotto il dito */
        acts();
        const again = document.querySelector(`#acts button[data-id="${a.id}"]`);
        if (again) again.focus({ preventScroll: true });
      } catch (e) { $("#actMsg").textContent = reason(e); b.disabled = false; }
    };
    const t = el("div", { className: "t", textContent: a.title });
    if (a.by) t.append(el("small", { textContent: "proposta da " + a.by }));
    const n = el("b", { textContent: a.votes }); n.setAttribute("aria-label", a.votes + (a.votes === 1 ? " voto" : " voti"));
    return el("li", {}, t, n, b);
  }));
}

function stop(text) {
  $("#load").hidden = false;
  $("#load").textContent = text;
}

/* foto o, se manca, l'iniziale su un colore fisso per ogni persona */
const COLORS = ["#174c38", "#8a3b12", "#24456e", "#6b2d5c", "#4f5b16", "#7a1f2b", "#0f5e63", "#5a3a8a"];
function face(p) {
  const box = el("span", { className: "face" });
  if (p.photo) box.append(el("img", { src: `/api/capodanno/foto?id=${p.id}&v=${p.photo}`, alt: "" }));
  else { box.textContent = (p.nick || p.name).trim().charAt(0).toUpperCase(); box.style.background = COLORS[p.id % COLORS.length]; }
  return box;
}

function people() {
  const list = S.people.filter((p) => p.coming === "Sì" || p.coming === "Forse")
    .sort((a, b) => (a.coming === "Forse") - (b.coming === "Forse") || !!b.photo - !!a.photo || (a.nick || a.name).localeCompare(b.nick || b.name, "it"));
  const yes = list.filter((p) => p.coming === "Sì").length, maybe = list.length - yes;
  $("#whoHint").textContent = list.length ? `${yes} sì` + (maybe ? `, ${maybe} forse` : "") + (S.total - S.answered === 1 ? ". Manca ancora una risposta." : S.total > S.answered ? `. Mancano ancora ${S.total - S.answered} risposte.` : ". Hanno risposto tutti!") : "Ancora nessuno: rispondi tu per primo!";
  $("#faces").replaceChildren(...list.map((p) => el("li", { className: p.coming === "Forse" ? "maybe" : "" }, face(p),
    el("b", { textContent: p.nick || p.name }), el("small", { textContent: p.coming === "Forse" ? (p.nick ? p.name + ", forse" : "forse") : (p.nick ? p.name : "") }))));
}

let open = "", stageErr = { block: "", text: "" };
function stage() {
  document.querySelectorAll(".palcobox").forEach((box) => {
    const block = box.dataset.block;
    const list = S.stage.filter((s) => s.block === block);
    if (!list.length) return box.replaceChildren();
    const taken = list.filter((s) => s.booked).length;
    box.replaceChildren(el("h3", { className: "sub", textContent: list[0].label }, el("span", { className: "count", textContent: ` ${taken}/${list.length} presi` })),
      el("ul", { className: "slots" }, ...list.map((s) => {
      const b = s.booked, li = el("li", { className: b ? "taken" : "" }, el("time", { textContent: s.time }));
      if (b) {
        li.append(face(b), el("div", { className: "t" }, el("b", { textContent: b.title }), el("small", { textContent: b.kind + " · " + (b.nick || b.name) })));
        if (b.mine) li.append(el("button", { className: "link", type: "button", textContent: "Cancella", ariaLabel: "Cancella il tuo turno delle " + s.time, onclick: () => book(block, { action: "unbook", slot: s.id }) }));
      } else if (open === s.id) {
        const f = el("form", { className: "bookf" },
          el("div", { className: "chips" }, ...S.options.stage.map((k, i) => el("label", {}, el("input", { type: "radio", name: "kind", value: k, checked: !i }), el("span", { textContent: k })))),
          el("div", { className: "row" }, el("input", { type: "text", name: "title", maxLength: 80, ariaLabel: "Canzone o titolo", placeholder: "Che canzone? O di cosa parli?" }), el("button", { type: "submit", textContent: "Prenota" })),
          el("button", { className: "link", type: "button", textContent: "Annulla", onclick: () => { open = ""; stage(); } }));
        f.onsubmit = (e) => { e.preventDefault(); const v = new FormData(f); book(block, { action: "book", slot: s.id, kind: v.get("kind"), title: v.get("title") }); };
        li.append(f); setTimeout(() => f.elements.title.focus(), 0);
      } else {
        li.append(el("span", { className: "t free", textContent: "Libero" }), el("button", { type: "button", textContent: "Prenota", ariaLabel: "Prenota il turno delle " + s.time, onclick: () => { open = s.id; stageErr.text = ""; stage(); } }));
      }
      return li;
    })), el("p", { className: "msg err", role: "alert", textContent: stageErr.block === block ? stageErr.text : "" }));
  });
}

/* le tre sezioni della barra in basso */
function go(tab) {
  document.querySelectorAll(".view").forEach((v) => { v.hidden = v.id !== "v-" + tab; });
  document.querySelectorAll("#tabs button").forEach((b) => { if (b.dataset.go === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  scrollTo(0, 0);
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go); });

async function book(block, body) {
  stageErr = { block, text: "" };
  try { S = await api(body); open = ""; stage(); }
  catch (e) { stageErr.text = reason(e); open = ""; try { S = await api(); } catch (_) {} stage(); }
}

function draw() {
  $("#load").hidden = true;
  $("#lead").textContent = "31,5 dicembre" + (S.info.orario ? ", dalle " + S.info.orario + " in poi" : "") + (S.total ? `. Risposte arrivate: ${S.answered} su ${S.total}` : "");
  $("#inside").hidden = !S.me;
  if (!S.me) { $("#tabs").hidden = true; }
  if (!S.me) return stop("Per entrare apri il link personale che ti ha mandato Mauro. Se non ce l'hai, chiediglielo.");
  if (!built) { chips(); built = true; }
  $("#hello").textContent = "Ciao " + (S.me.nick || S.me.name) + "!";
  $("#myFace").replaceChildren(face(S.me));
  if (document.activeElement !== $("#nick")) $("#nick").value = S.me.nick;
  $("#send").textContent = S.me.answer ? "Aggiorna la risposta" : "Invia la risposta";
  info(); acts(); people(); stage(); toggle();
  /* prima la domanda "vieni?": con il no si vede solo il micio triste */
  const c = S.me.answer && S.me.answer.coming;
  const mode = changing || !c ? "gate" : c === "No" ? "nope" : "in";
  $("#gate").hidden = mode !== "gate";
  $("#nope").hidden = mode !== "nope";
  $("#views").hidden = $("#tabs").hidden = mode !== "in";
}

let changing = false;
document.querySelectorAll("[data-coming]").forEach((b) => b.onclick = async () => {
  $("#gateMsg").textContent = "";
  document.querySelectorAll("[data-coming]").forEach((x) => (x.disabled = true));
  try {
    S = await api({ action: "coming", coming: b.dataset.coming });
    changing = false; draw(); fill(S.me.answer); toggle(); go("info");
  } catch (e) { $("#gateMsg").textContent = reason(e); }
  document.querySelectorAll("[data-coming]").forEach((x) => (x.disabled = false));
});
$("#again").onclick = () => { changing = true; draw(); scrollTo(0, 0); };

form.addEventListener("change", toggle);
form.addEventListener("input", () => { $("#formMsg").textContent = ""; });
form.onsubmit = async (ev) => {
  ev.preventDefault();
  const f = new FormData(form), m = $("#formMsg"), answer = {};
  ["coming", "arrival", "drinksOther", "foodOther", "allergies", "notes"].forEach((k) => { answer[k] = f.get(k) || ""; });
  ["drinks", "food", "help"].forEach((k) => { answer[k] = f.getAll(k); });
  $("#send").disabled = true; m.className = "msg"; m.textContent = "Invio…";
  try {
    S = await api({ action: "answer", answer }); draw(); if (answer.coming === "No") scrollTo(0, 0);
    m.textContent = answer.coming === "No" ? "Risposta inviata. Se cambi idea, torna qui e aggiornala." : "Risposta inviata! Puoi cambiarla quando vuoi. Ora apri Programma e vota i giochi.";
  } catch (e) { m.className = "msg err"; m.textContent = reason(e); }
  $("#send").disabled = false;
};

/* la foto si ritaglia quadrata e si rimpicciolisce sul telefono: al server arrivano pochi KB */
async function shrink(file) {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(img.width, img.height), c = document.createElement("canvas");
  c.width = c.height = 256;
  c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  return c.toDataURL("image/jpeg", 0.8);
}

$("#file").onchange = async () => {
  const f = $("#file").files[0], m = $("#meMsg");
  if (!f) return;
  m.className = "msg"; m.textContent = "Carico la foto…";
  try {
    S = await api({ action: "profile", nick: $("#nick").value, photo: await shrink(f) });
    draw(); m.textContent = "Foto salvata!";
  } catch (e) { m.className = "msg err"; m.textContent = e instanceof DOMException ? "Non riesco a leggere questa foto: prova con un'altra." : reason(e); }
  $("#file").value = "";
};

$("#nickForm").onsubmit = async (ev) => {
  ev.preventDefault();
  const m = $("#meMsg");
  m.className = "msg"; m.textContent = "";
  try { S = await api({ action: "profile", nick: $("#nick").value }); draw(); m.textContent = S.me.nick ? "Soprannome salvato!" : "Soprannome tolto."; }
  catch (e) { m.className = "msg err"; m.textContent = reason(e); }
};

$("#propose").onsubmit = async (ev) => {
  ev.preventDefault();
  const m = $("#actMsg"), b = ev.target.querySelector("button");
  m.textContent = ""; b.disabled = true;
  try { S = await api({ action: "propose", title: $("#title").value }); $("#title").value = ""; acts(); }
  catch (e) { m.textContent = reason(e); }
  b.disabled = false;
};

/* Il link personale è /capodannocarditese/#codice. Una volta letto, il codice sparisce dalla barra:
   così chi condivide la pagina dal browser non regala il proprio accesso. */
async function start() {
  const code = location.hash.slice(1);
  let bad = "";
  try {
    if (code) {
      try { S = await api({ action: "enter", code }); history.replaceState(null, "", location.pathname); }
      catch (e) { if (e instanceof TypeError) throw e; bad = e.message; }
    }
    if (!S) S = await api();
    if (bad) S.me = null;
    draw();
    if (bad) stop(bad);
    if (S.me) { form.reset(); fill(S.me.answer); toggle(); }
  } catch (e) { stop(reason(e)); }
}
addEventListener("hashchange", () => { if (location.hash.length > 1) { S = null; start(); } });
start();
