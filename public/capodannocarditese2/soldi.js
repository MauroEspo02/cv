const $ = (s) => document.querySelector(s);
const el = (t, p, ...k) => { const n = Object.assign(document.createElement(t), p); n.append(...k.filter((x) => x || x === 0)); return n; };
const eur = (n) => n.toLocaleString("it-IT", { style: "currency", currency: "EUR" });
const num = (v) => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : 0; };
/* con la lista vuota non c'è quota da suggerire */
const KEY = "capodanno-soldi";

let D = null, admin = false, timer = 0, filter = "all", spesa = null;

function totals() {
  const paid = D.people.filter((p) => p.paid != null);
  const inc = paid.reduce((s, p) => s + p.paid, 0);
  const left = D.people.filter((p) => p.paid == null).length * D.quota;
  $("#tIn").textContent = eur(inc);
  $("#tLeft").textContent = eur(left);
  $("#tPaid").textContent = `${paid.length}/${D.people.length}`;
  $("#tSpesa").textContent = spesa ? eur(spesa.total) : "–";
  const tot = inc + left;
  $("#hint").textContent = spesa ? (tot >= spesa.total ? `Se pagano tutti incassi ${eur(tot)}: avanzano ${eur(tot - spesa.total)}.` : `Se pagano tutti incassi ${eur(tot)}: mancano ${eur(spesa.total - tot)} per coprire la spesa.`) : `Se pagano tutti incassi ${eur(tot)}.`;
  const q = spesa && D.people.length ? Math.ceil((spesa.total / Math.max(1, D.people.length)) * 2) / 2 : 0;
  $("#useSpesa").hidden = !q || q === D.quota;
  $("#useSpesa").textContent = `Usa la quota della lista spesa: ${eur(q)} (spesa ÷ ${D.people.length} persone)`;
  $("#useSpesa").onclick = () => { D.quota = q; $("#quota").value = String(q).replace(".", ","); draw(); changed(); };
}

function draw() {
  $("#list").replaceChildren(...D.people.filter((p) => filter === "all" || (filter === "yes") === (p.paid != null)).map((p) => {
    const amount = el("input", { type: "text", inputMode: "decimal", placeholder: "€", value: p.paid == null ? "" : String(p.paid).replace(".", ","), ariaLabel: "Quanto ha dato " + p.name });
    amount.oninput = () => { p.paid = amount.value.trim() === "" ? null : num(amount.value); li.classList.toggle("ok", p.paid != null); who.setAttribute("aria-pressed", p.paid != null); totals(); changed(); };
    const who = el("button", { type: "button", className: "who", onclick: () => { p.paid = p.paid == null ? D.quota : null; draw(); changed(); } },
      el("span", { className: "tick", textContent: p.paid != null ? "✓" : "" }), el("span", { textContent: p.name }));
    who.setAttribute("aria-pressed", p.paid != null);
    who.setAttribute("aria-label", p.name + (p.paid != null ? ": ha pagato" : ": deve pagare"));
    const x = el("button", { type: "button", className: "x", textContent: "×", ariaLabel: "Togli " + p.name, onclick: (e) => {
      if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = "?"; return setTimeout(() => { delete e.target.dataset.sure; e.target.textContent = "×"; }, 3000); }
      D.people = D.people.filter((y) => y !== p); draw(); changed(); } });
    const li = el("li", { className: p.paid != null ? "ok" : "" }, who, amount, x);
    return li;
  }));
  $("#empty").hidden = D.people.length > 0;
  totals();
}

const say = (t, err) => { $("#status").textContent = t; $("#status").className = "status" + (err ? " err" : ""); };
function changed() {
  try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {}
  if (!admin) return say("Modifiche salvate solo su questo telefono.");
  say("Salvo…"); clearTimeout(timer); timer = setTimeout(save, 600);
}
async function save() {
  try {
    const r = await fetch("/api/capodanno/soldi", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(D) });
    if (r.status === 401) { admin = false; $("#login").hidden = false; return say("Accedi di nuovo per salvare.", true); }
    if (!r.ok) throw new Error();
    say("Salvato.");
  } catch (e) { say("Non salvato: controlla la connessione.", true); }
}

$("#quota").oninput = () => { D.quota = num($("#quota").value); totals(); changed(); };
document.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => {
  filter = b.dataset.f; document.querySelectorAll("[data-f]").forEach((x) => x.setAttribute("aria-pressed", x === b)); draw();
}));
$("#add").onsubmit = (e) => {
  e.preventDefault();
  const names = $("#newName").value.split(/\n+/).map((n) => n.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, "").trim()).filter(Boolean);
  if (!names.length) return;
  const have = new Set(D.people.map((p) => p.name.toLowerCase()));
  names.forEach((name, i) => { if (have.has(name.toLowerCase())) return; have.add(name.toLowerCase()); D.people.push({ id: "n" + Date.now().toString(36) + i, name: name.slice(0, 60), paid: null }); });
  if (spesa && !D.people.some((p) => p.paid != null)) D.quota = Math.ceil((spesa.total / D.people.length) * 2) / 2;
  $("#quota").value = String(D.quota).replace(".", ",");
  $("#newName").value = ""; draw(); changed();
};
$("#copy").onclick = async () => {
  const t = D.people.filter((p) => p.paid == null).map((p) => p.name);
  if (!t.length) return say("Hanno pagato tutti!");
  const msg = `Mancano ancora le quote di (${eur(D.quota)} a testa): ${t.join(", ")}`;
  try { await navigator.clipboard.writeText(msg); say("Copiato: incollalo nel gruppo."); } catch (e) { say(msg); }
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
  /* i nomi non stanno nel codice (il repository è pubblico): si incollano dalla pagina */
  const start = () => ({ quota: 6, people: [] });
  try {
    const d = await (await fetch("/api/capodanno/soldi", { cache: "no-store" })).json();
    admin = !!d.admin; spesa = d.spesa;
    D = d.data || (admin ? null : local) || start();
    if (!d.data && spesa && D.people.length) D.quota = Math.ceil((spesa.total / D.people.length) * 2) / 2;
  } catch (e) { D = local || start(); say("Sono offline: uso l'ultima versione su questo telefono.", true); }
  $("#quota").value = String(D.quota).replace(".", ",");
  $("#login").hidden = admin;
  draw();
})();
