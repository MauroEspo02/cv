const $ = (s) => document.querySelector(s);
const el = (t, p, ...k) => { const n = Object.assign(document.createElement(t), p); n.append(...k.filter((x) => x || x === 0)); return n; };
const eur = (n) => n.toLocaleString("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: n < 100 ? 2 : 0 });
const KEY = "capodanno-spesa";

/* quantità, prezzo stimato per unità, drink alcolici per unità */
const START = { people: 40, items: [
  ["Birra 33 cl", "bottiglie", 50, 0.84, 1],
  ["Vino rosso", "bottiglie", 4, 5, 5],
  ["Gin 0,7 L", "bottiglie", 3, 10, 14],
  ["Lemon soda", "litri", 6, 0.83, 0],
  ["Acqua tonica", "litri", 3, 1.67, 0],
  ["Aperol 1 L", "bottiglie", 2, 14, 16.5],
  ["Prosecco per lo spritz", "bottiglie", 4, 5, 0],
  ["Disaronno 0,7 L", "bottiglie", 2, 13, 17.5],
  ["Coca zero", "litri", 9, 1.22, 0],
  ["Acqua frizzante", "litri", 20, 0.3, 0],
  ["Ghiaccio", "kg", 40, 0.75, 0],
  ["Limoni e soda", "pacco", 1, 7, 0],
  ["Bicchieri di carta", "pezzi", 150, 0.053, 0],
  ["Cialde caffè", "pezzi", 30, 0.167, 0],
].map(([name, unit, qty, price, drinks], i) => ({ id: "s" + i, name, unit, qty, price, drinks, real: null, done: false })) };

let D = null, admin = false, timer = 0;

function totals() {
  let est = 0, real = 0, drinks = 0, paid = 0;
  for (const i of D.items) {
    const e = i.qty * i.price;
    est += e; drinks += i.qty * i.drinks;
    real += i.real == null ? e : i.real;
    if (i.real != null) paid += i.real;
  }
  $("#tEst").textContent = eur(est);
  $("#tReal").textContent = eur(paid);
  $("#tHead").textContent = eur(real / Math.max(1, D.people));
  $("#tDrinks").textContent = Math.round(drinks);
  $("#perDrink").textContent = `Circa ${(drinks / Math.max(1, D.people)).toFixed(1).replace(".", ",")} drink alcolici a testa. Spesa prevista: ${eur(real)}.`;
  const filled = D.items.filter((i) => i.real != null);
  const d = filled.reduce((s, i) => s + i.real - i.qty * i.price, 0);
  $("#diff").textContent = filled.length ? `Su ${filled.length} prodotti già pagati hai speso ${eur(Math.abs(d))} ${d > 0 ? "più" : "meno"} della stima.` : "";
  $("#diff").className = "hint" + (d > 0 ? " over" : "");
}

function row(i) {
  const est = el("span", { className: "est" });
  const meta = el("span", { className: "meta" });
  const paint = () => {
    est.textContent = eur(i.qty * i.price);
    meta.textContent = `${i.qty} ${i.unit}` + (i.drinks ? ` · ${Math.round(i.qty * i.drinks)} drink` : "");
    li.classList.toggle("done", i.done);
  };
  const num = (v) => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : 0; };
  const qty = el("input", { type: "number", inputMode: "decimal", min: 0, value: i.qty, ariaLabel: "Quantità di " + i.name });
  qty.oninput = () => { i.qty = num(qty.value); paint(); changed(); };
  const step = (d) => el("button", { type: "button", className: "step", textContent: d > 0 ? "+" : "−", ariaLabel: (d > 0 ? "Aumenta " : "Diminuisci ") + i.name,
    onclick: () => { i.qty = Math.max(0, Math.round((i.qty + d) * 100) / 100); qty.value = i.qty; paint(); changed(); } });
  const price = el("input", { type: "text", inputMode: "decimal", value: String(i.price).replace(".", ","), ariaLabel: "Prezzo stimato per unità di " + i.name });
  price.oninput = () => { i.price = num(price.value); paint(); changed(); };
  const real = el("input", { type: "text", inputMode: "decimal", placeholder: "€ pagati", value: i.real == null ? "" : String(i.real).replace(".", ","), ariaLabel: "Prezzo reale pagato per " + i.name });
  real.oninput = () => { i.real = real.value.trim() === "" ? null : num(real.value); changed(); };
  const box = el("input", { type: "checkbox", checked: i.done, ariaLabel: "Comprato: " + i.name });
  box.onchange = () => { i.done = box.checked; paint(); changed(); };
  const li = el("li", {},
    el("div", { className: "top" }, box, el("span", { className: "name", textContent: i.name }, meta)),
    est,
    el("div", { className: "fields" },
      el("div", {}, el("label", { textContent: "Quantità" }), el("div", { className: "qty" }, step(-1), qty, step(1))),
      el("div", {}, el("label", { textContent: "€ a unità" }), price),
      el("div", {}, el("label", { textContent: "Pagato (€)" }), real)),
    el("button", { type: "button", className: "del", textContent: "Togli dalla lista", onclick: () => { D.items = D.items.filter((x) => x !== i); draw(); changed(); } }));
  paint();
  return li;
}

function draw() {
  $("#people").value = D.people;
  $("#items").replaceChildren(...D.items.map(row));
  totals();
}

const say = (t, err) => { $("#status").textContent = t; $("#status").className = "status" + (err ? " err" : ""); };

function changed() {
  totals();
  try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {}
  if (!admin) { say("Modifiche salvate solo su questo telefono."); return; }
  say("Salvo…");
  clearTimeout(timer);
  timer = setTimeout(save, 700);
}

async function save() {
  try {
    const r = await fetch("/api/capodanno/spesa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(D) });
    if (r.status === 401) { admin = false; $("#login").hidden = false; return say("Accedi di nuovo per salvare.", true); }
    if (!r.ok) throw new Error();
    say("Salvato.");
  } catch (e) { say("Non salvato: controlla la connessione.", true); }
}

/* lo scontrino: per ogni riga conta il pagato se c'è, altrimenti la stima */
function receipt() {
  const now = new Date();
  const pad = (s, n) => String(s).padEnd(n).slice(0, n);
  const money = (n) => n.toFixed(2).replace(".", ",");
  const line = (l, r) => el("div", { className: "rl" }, el("span", { textContent: l }), el("span", { textContent: r }));
  let tot = 0, est = 0, drinks = 0, pieces = 0;
  const rows = D.items.filter((i) => i.qty > 0).map((i) => {
    const e = i.qty * i.price, v = i.real == null ? e : i.real;
    tot += v; est += e; drinks += i.qty * i.drinks; pieces += i.qty;
    return el("div", { className: "ri" },
      line(i.name.toUpperCase(), money(v)),
      el("div", { className: "rq", textContent: `  ${String(i.qty).replace(".", ",")} ${i.unit} x ${money(i.qty ? v / i.qty : 0)}${i.real == null ? "  (stima)" : ""}` }));
  });
  const code = Array.from({ length: 13 }, () => Math.floor(Math.random() * 10)).join("");
  const bars = el("div", { className: "bars", ariaHidden: "true" }, ...code.repeat(3).split("").map((d) => el("i", { style: `width:${1 + (d % 3)}px;margin-right:${1 + ((d * 7) % 3)}px` })));
  $("#receipt").replaceChildren(
    el("div", { className: "rh" }, el("b", { textContent: "CAPODANNO CARDITESE" }), el("div", { textContent: "Via Pio La Torre 12 - Cardito (NA)" }), el("div", { textContent: "Festa del 31,5 dicembre 2026" })),
    el("div", { className: "rc", textContent: "DOCUMENTO NON FISCALE" }),
    el("hr"),
    line("DESCRIZIONE", "EURO"),
    ...rows,
    el("hr"),
    line(`ARTICOLI ${String(Math.round(pieces))}`, ""),
    el("div", { className: "rt" }, el("span", { textContent: "TOTALE EURO" }), el("span", { textContent: money(tot) })),
    line("di cui stimati", money(D.items.filter((i) => i.qty > 0 && i.real == null).reduce((s, i) => s + i.qty * i.price, 0))),
    line("stima iniziale", money(est)),
    line(tot > est ? "sforamento" : "risparmio", money(Math.abs(tot - est))),
    el("hr"),
    line(`PERSONE ${D.people}`, ""),
    line("QUOTA A TESTA", money(tot / Math.max(1, D.people))),
    line("DRINK ALCOLICI", String(Math.round(drinks))),
    line("DRINK A TESTA", (drinks / Math.max(1, D.people)).toFixed(1).replace(".", ",")),
    el("hr"),
    line(now.toLocaleDateString("it-IT"), now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })),
    line("CASSA 1  OPERATORE MAURO", ""),
    bars,
    el("div", { className: "rc small", textContent: code }),
    el("div", { className: "rc", textContent: "GRAZIE E BUON ANNO!" }),
    el("div", { className: "rc small", textContent: "Conservare fino al 1° gennaio" }));
  $("#receiptWrap").hidden = false;
  document.body.classList.add("show-receipt");
}
$("#printBtn").onclick = receipt;
$("#doPrint").onclick = () => print();
$("#closeR").onclick = () => { $("#receiptWrap").hidden = true; document.body.classList.remove("show-receipt"); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#receiptWrap").hidden) $("#closeR").click(); });

$("#people").oninput = () => { D.people = Math.max(1, parseInt($("#people").value, 10) || 1); changed(); };
document.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => { D.people = Math.max(1, D.people + +b.dataset.p); $("#people").value = D.people; changed(); }));
$("#add").onsubmit = (e) => {
  e.preventDefault();
  const name = $("#newName").value.trim();
  if (!name) return;
  D.items.push({ id: "n" + Date.now().toString(36), name, unit: "pezzi", qty: 1, price: 0, drinks: 0, real: null, done: false });
  $("#newName").value = ""; draw(); changed();
};
$("#login").onsubmit = async (e) => {
  e.preventDefault();
  const r = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: $("#pw").value }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) return say(d.error || "Accesso non riuscito.", true);
  $("#pw").value = ""; admin = true; $("#login").hidden = true; say("Accesso fatto."); save();
};

(async () => {
  let local = null;
  try { local = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  try {
    const r = await fetch("/api/capodanno/spesa", { cache: "no-store" });
    const d = await r.json();
    admin = !!d.admin;
    D = d.data || (admin ? null : local) || structuredClone(START);
  } catch (e) { D = local || structuredClone(START); say("Sono offline: uso l'ultima versione su questo telefono.", true); }
  $("#login").hidden = admin;
  draw();
})();
