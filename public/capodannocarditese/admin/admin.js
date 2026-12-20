const $ = (s) => document.querySelector(s);
const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k || k === 0)); return n; };
const INFO = { orario: "Ora di inizio (es. 20:30)", luogo: "Luogo", indirizzo: "Indirizzo (diventa un link a Maps)", quota: "Quota a testa", portare: "Da portare", entro: "Rispondere entro", note: "Note" };
let S = null;

async function call(url, body) {
  const r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true } : { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && url.endsWith("/capodanno")) { $("#panel").hidden = true; $("#login").hidden = false; }
  if (!r.ok) throw Object.assign(new Error(d.error || "Qualcosa non ha funzionato."), { status: r.status });
  return d;
}
const say = (t, err) => { $("#msg").textContent = t; $("#msg").className = "msg" + (err ? " err" : ""); };
async function run(body, done) {
  try { S = await call("/api/admin/capodanno", body); draw(); say(done || ""); return true; }
  catch (e) { say(e.message, true); return false; }
}

const came = (v) => S.guests.filter((g) => g.answer && g.answer.coming === v);

function tally(title, key) {
  const n = (who, o) => who.filter((g) => [].concat(g.answer[key] || []).includes(o)).length;
  const yes = came("Sì"), maybe = came("Forse");
  const rows = S.options[key].map((o) => [o, n(yes, o), n(maybe, o)]);
  if (key !== "arrival") rows.sort((a, b) => b[1] - a[1] || b[2] - a[2]);
  const box = el("div", {}, el("h3", { textContent: title }), el("ul", {}, ...rows.map(([o, y, m]) =>
    el("li", {}, el("span", { textContent: o }), el("span", { textContent: y + (m ? ` + ${m} forse` : "") })))));
  const other = key === "drinks" ? "drinksOther" : key === "food" ? "foodOther" : "";
  const extra = other ? [...yes, ...maybe].filter((g) => g.answer[other]).map((g) => `${g.answer[other]} (${g.name})`) : [];
  if (extra.length) box.append(el("p", { className: "hint", textContent: "Altro: " + extra.join(", ") }));
  return box;
}

const COLORS = ["#174c38", "#8a3b12", "#24456e", "#6b2d5c", "#4f5b16", "#7a1f2b", "#0f5e63", "#5a3a8a"];
function face(p) {
  const box = el("span", { className: "face small" });
  if (p.photo) box.append(el("img", { src: `/api/capodanno/foto?id=${p.id}&v=${p.photo}`, alt: "" }));
  else { box.textContent = (p.nick || p.name).trim().charAt(0).toUpperCase(); box.style.background = COLORS[p.id % COLORS.length]; }
  return box;
}
const who = (g) => g.name + (g.nick ? ` "${g.nick}"` : "");

const when = (t) => new Date(t).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function draw() {
  const done = S.guests.filter((g) => g.answer).sort((a, b) => b.at - a.at);
  $("#nums").replaceChildren(...[["invitati", S.guests.length], ["hanno risposto", done.length], ["vengono", came("Sì").length], ["forse", came("Forse").length], ["non vengono", came("No").length]]
    .map(([t, n]) => el("li", {}, el("b", { textContent: n }), t)));

  const all = [tally("Arrivo", "arrival"), tally("Da bere", "drinks"), tally("Da mangiare", "food"), tally("Chi aiuta", "help")];
  const al = done.filter((g) => g.answer.allergies);
  if (al.length) all.unshift(el("div", {}, el("h3", { className: "warn", textContent: "Allergie e divieti" }), el("ul", {}, ...al.map((g) => el("li", {}, el("span", { textContent: g.answer.allergies }), el("span", { textContent: g.name }))))));
  $("#totals").replaceChildren(...all);

  const line = (k, v) => (v ? el("p", {}, el("i", { textContent: k + ": " }), v) : "");
  const join = (list, other) => [...(list || []), other].filter(Boolean).join(", ");
  $("#answers").replaceChildren(...(done.length ? done.map((g) => {
    const a = g.answer;
    return el("article", { className: "ans" },
      el("header", {}, face(g), el("b", { textContent: who(g) }), el("span", { textContent: a.coming === "No" ? "non viene" : (a.coming === "Forse" ? "forse, " : "viene, ") + (!a.arrival ? "orario da decidere" : /^\d/.test(a.arrival) ? "alle " + a.arrival : a.arrival.toLowerCase()) }), el("time", { textContent: when(g.at) })),
      line("Beve", join(a.drinks, a.drinksOther)), line("Mangia", join(a.food, a.foodOther)),
      a.allergies ? el("p", { className: "warn", textContent: "Allergie: " + a.allergies }) : "",
      line("Aiuta con", join(a.help)), line("Dice", a.notes));
  }) : [el("p", { textContent: "Ancora nessuna risposta." })]));

  const booked = S.stage.filter((x) => x.booked);
  $("#stage").replaceChildren(...(booked.length ? booked.map((x) => el("li", {}, el("div", { className: "t", textContent: `${x.time} · ${x.booked.kind}: ${x.booked.title}` }, el("small", { textContent: x.label + " · " + who(x.booked) })),
    el("button", { className: "link", type: "button", textContent: "Elimina", ariaLabel: "Elimina il turno delle " + x.time, onclick: (e) => sure(e.target, () => run({ action: "unbookStage", slot: x.id }, "Turno delle " + x.time + " liberato.")) })))
    : [el("li", {}, el("div", { className: "t", textContent: "Nessuno si è ancora prenotato." }))]));

  $("#acts").replaceChildren(...S.activities.map((a) => {
    const t = el("div", { className: "t", textContent: a.title });
    if (a.by) t.append(el("small", { textContent: "proposta da " + a.by }));
    return el("li", {}, t, el("b", { textContent: a.votes }), el("button", { className: "link", type: "button", textContent: "Elimina", ariaLabel: "Elimina " + a.title, onclick: (e) => sure(e.target, () => run({ action: "removeActivity", id: a.id }, "Attività eliminata.")) }));
  }));

  const todo = S.guests.filter((g) => !g.sent && !g.opened).length;
  $("#left").textContent = todo ? `${todo} da inviare` : "tutti inviati";
  $("#people").replaceChildren(...[...S.guests].sort((a, b) => a.name.localeCompare(b.name, "it")).map((g) => {
    const url = location.origin + "/capodannocarditese/#" + g.code;
    const text = `Capodanno Carditese, invito per ${g.name}. Di' se vieni, a che ora, cosa bevi e cosa mangi, e vota le attività. Il link è solo tuo, non girarlo: ${url}`;
    const sent = () => { if (!g.sent) run({ action: "sent", id: g.id }); };
    const status = g.answer ? (g.sent || g.opened ? "ha risposto" : "ha risposto, link da inviare") : g.opened ? "ha aperto il link" : g.sent ? "inviato" : "da inviare";
    return el("li", {}, face(g), el("span", {}, who(g) + " ", el("small", { textContent: status })),
      el("div", { className: "acts-row" },
        el("a", { className: "btn" + (g.sent || g.opened ? "" : " on"), href: "https://wa.me/?text=" + encodeURIComponent(text), target: "_blank", rel: "noopener", textContent: g.sent ? "Reinvia" : "Invia su WhatsApp", onclick: sent }),
        el("button", { className: "link", type: "button", textContent: "Copia", ariaLabel: "Copia il link di " + g.name, onclick: async () => {
          try { await navigator.clipboard.writeText(url); say("Link di " + g.name + " copiato."); sent(); } catch (e) { say(url); } } }),
        (g.nick || g.photo) ? el("button", { className: "link", type: "button", textContent: "Togli foto e soprannome", onclick: (e) => sure(e.target, () => run({ action: "clearProfile", id: g.id }, "Foto e soprannome di " + g.name + " tolti.")) }) : "",
        el("button", { className: "link", type: "button", textContent: "Nuovo link", ariaLabel: "Nuovo link per " + g.name, onclick: (e) => sure(e.target, () => run({ action: "newLink", id: g.id }, "Link nuovo per " + g.name + ": quello vecchio non funziona più.")) }),
        el("button", { className: "link", type: "button", textContent: "Elimina", ariaLabel: "Elimina " + g.name, onclick: (e) => sure(e.target, () => run({ action: "removeGuest", id: g.id }, g.name + " tolto dalla lista.")) })));
  }));
}

/* doppio tocco per eliminare o cambiare link; intanto l'aggiornamento automatico aspetta */
let armed = 0;
function sure(b, fn) {
  if (b.dataset.sure) { armed = 0; return fn(); }
  const was = b.textContent; b.dataset.sure = 1; b.textContent = "Sicuro?"; b.classList.add("warn"); armed = Date.now();
  setTimeout(() => { delete b.dataset.sure; b.textContent = was; b.classList.remove("warn"); }, 4000);
}

function infoForm() {
  $("#info").replaceChildren(...Object.entries(INFO).flatMap(([k, t]) => [
    el("label", { className: "f", htmlFor: "i-" + k, textContent: t }), el("input", { type: "text", id: "i-" + k, name: k, maxLength: 400, value: S.info[k] || "" })]),
    el("button", { className: "main", type: "submit", textContent: "Salva le informazioni" }));
}

async function open() {
  try { S = await call("/api/admin/capodanno"); $("#login").hidden = true; $("#panel").hidden = false; say(""); draw(); infoForm(); $("#invites").open = S.guests.some((g) => !g.sent && !g.opened); }
  catch (e) { say(e.status === 401 ? "" : e.message, true); }
}

$("#login").onsubmit = async (e) => {
  e.preventDefault();
  try { await call("/api/admin/login", { password: $("#pw").value }); $("#pw").value = ""; await open(); } catch (err) { say(err.message, true); }
};
$("#addGuests").onsubmit = async (e) => {
  e.preventDefault();
  const before = S.guests.length;
  if (await run({ action: "addGuests", names: $("#names").value })) { $("#names").value = ""; say(`Aggiunti ${S.guests.length - before} nomi.`); }
};
$("#addAct").onsubmit = async (e) => { e.preventDefault(); if (await run({ action: "addActivity", title: $("#title").value })) $("#title").value = ""; };
$("#info").onsubmit = (e) => { e.preventDefault(); run({ action: "info", info: Object.fromEntries(new FormData(e.target)) }, "Informazioni salvate."); };

$("#missing").onclick = async () => {
  const t = S.guests.filter((g) => !g.answer).map((g) => g.name).join(", ");
  if (!t) return say("Hanno risposto tutti.");
  try { await navigator.clipboard.writeText("Mancano ancora all'appello: " + t); say("Copiato: incollalo nel gruppo."); } catch (e) { say("Mancano: " + t); }
};
$("#csv").onclick = () => {
  /* l'apostrofo davanti a = + - @ evita che Excel legga un testo come formula */
  const cell = (v) => { v = String(v == null ? "" : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const rows = [["Nome", "Viene", "Arrivo", "Beve", "Altro da bere", "Mangia", "Altro da mangiare", "Allergie", "Aiuta con", "Note"],
    ...S.guests.map((g) => { const a = g.answer || {}; return [g.name, a.coming || "Non ha risposto", a.arrival, (a.drinks || []).join(", "), a.drinksOther, (a.food || []).join(", "), a.foodOther, a.allergies, (a.help || []).join(", "), a.notes]; })];
  const url = URL.createObjectURL(new Blob(["﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n")], { type: "text/csv" }));
  el("a", { href: url, download: "risposte-capodanno.csv" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

setInterval(async () => {
  if ($("#panel").hidden || document.hidden || Date.now() - armed < 4500) return;
  try { S = await call("/api/admin/capodanno"); draw(); } catch (e) {}
}, 15000);
open();
