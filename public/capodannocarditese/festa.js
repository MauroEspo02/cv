const $ = (s) => document.querySelector(s);
const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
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
  add("Quando", "31 dicembre 2026" + (i.orario ? ", dalle " + i.orario : ""));
  add("Dove", i.luogo);
  if (i.indirizzo) add("Indirizzo", el("a", { href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(i.indirizzo), target: "_blank", rel: "noopener", textContent: i.indirizzo }));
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

function draw() {
  $("#load").hidden = true;
  $("#lead").textContent = "31 dicembre 2026" + (S.info.orario ? ", dalle " + S.info.orario : "") + (S.total ? `. Risposte arrivate: ${S.answered} su ${S.total}` : "");
  $("#who").hidden = !!S.me || !S.total;
  $("#inside").hidden = !S.me;
  if (!S.me) {
    if (!S.total) { $("#load").hidden = false; $("#load").textContent = "La lista degli invitati non è ancora pronta. Torna tra poco."; }
    $("#name").replaceChildren(el("option", { value: "", textContent: "Scegli il tuo nome" }),
      ...S.guests.sort((a, b) => a.name.localeCompare(b.name, "it")).map((g) => el("option", { value: g.id, disabled: g.taken, textContent: g.name + (g.taken ? " (già registrato)" : "") })));
    return;
  }
  if (!built) { chips(); built = true; }
  $("#hello").textContent = "Ciao " + S.me.name + "!";
  $("#release").hidden = !!S.me.answer;
  $("#send").textContent = S.me.answer ? "Aggiorna la risposta" : "Invia la risposta";
  info(); acts(); toggle();
}

$("#claim").onclick = async () => {
  const id = $("#name").value, m = $("#whoMsg");
  m.textContent = "";
  if (!id) { m.textContent = "Scegli prima il tuo nome."; return; }
  $("#claim").disabled = true;
  try { S = await api({ action: "claim", id: +id }); draw(); fill(S.me.answer); toggle(); scrollTo(0, 0); }
  catch (e) { const t = reason(e); try { S = await api(); draw(); } catch (_) {} m.textContent = t; }
  $("#claim").disabled = false;
};

$("#release").onclick = async () => {
  try { S = await api({ action: "release" }); form.reset(); draw(); } catch (e) { $("#formMsg").textContent = reason(e); }
};

form.addEventListener("change", toggle);
form.addEventListener("input", () => { $("#formMsg").textContent = ""; });
form.onsubmit = async (ev) => {
  ev.preventDefault();
  const f = new FormData(form), m = $("#formMsg"), answer = {};
  ["coming", "arrival", "drinksOther", "foodOther", "allergies", "notes"].forEach((k) => { answer[k] = f.get(k) || ""; });
  ["drinks", "food", "help"].forEach((k) => { answer[k] = f.getAll(k); });
  $("#send").disabled = true; m.className = "msg"; m.textContent = "Invio…";
  try {
    S = await api({ action: "answer", answer }); draw();
    m.textContent = answer.coming === "No" ? "Risposta inviata. Se cambi idea, torna qui e aggiornala." : "Risposta inviata! Puoi cambiarla quando vuoi. Ora vota le attività qui sotto.";
  } catch (e) { m.className = "msg err"; m.textContent = reason(e); }
  $("#send").disabled = false;
};

$("#propose").onsubmit = async (ev) => {
  ev.preventDefault();
  const m = $("#actMsg"), b = ev.target.querySelector("button");
  m.textContent = ""; b.disabled = true;
  try { S = await api({ action: "propose", title: $("#title").value }); $("#title").value = ""; acts(); }
  catch (e) { m.textContent = reason(e); }
  b.disabled = false;
};

api().then((d) => { S = d; draw(); if (S.me) { fill(S.me.answer); toggle(); } })
  .catch((e) => { $("#load").className = "msg err"; $("#load").textContent = reason(e); });
