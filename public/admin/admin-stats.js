/* Scheda Statistiche del pannello admin */
(() => {
  const PAGE = { "/": "Home", "/cv/": "CV", "/materiali/": "Materiali", "/music-piracy/": "Music piracy", "/mpaemea/": "MPA EMEA", "/ninna/": "Font Ninna", "altro": "Altro" };
  const GATE = { clean: "Guarda il sito", cv: "Curriculum", materiali: "Materiali universitari", pixel: "Carditopoli", close: "Chiuso il menu (×)" };
  const PANEL = { about: "About", projects: "Projects", work: "Work", skills: "Skills", passions: "Passions" };
  const LINK = { email: "Email", linkedin: "LinkedIn", carditopoli: "Carditopoli", github: "GitHub", ninna: "Nota sul font di Ninna", phone: "Telefono" };
  const BUCKETS = ["0-10s", "10-30s", "30s-2m", "2-5m", "5m+"];
  const BUCKET_LABEL = { "0-10s": "meno di 10 secondi", "10-30s": "10–30 secondi", "30s-2m": "30 secondi – 2 minuti", "2-5m": "2–5 minuti", "5m+": "più di 5 minuti" };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString("it-IT");
  const dur = (ms) => {
    if (!ms) return "—";
    const s = Math.round(ms / 1000);
    return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
  };
  const body = document.getElementById("stBody");
  let days = 7;

  function bars(items, total) {
    if (!items.length) return `<p class="st-empty">Ancora niente in questo periodo.</p>`;
    const max = Math.max(...items.map((i) => i.n), 1);
    return items.map((i) => {
      const pct = total ? Math.round((i.n / total) * 100) : null;
      return `<div class="st-row"><span>${esc(i.label)}</span><span class="st-bar"><i style="width:${(i.n / max) * 100}%"></i></span>
        <span class="st-num"><b>${fmt(i.n)}</b>${pct !== null ? ` · ${pct}%` : ""}</span></div>`;
    }).join("");
  }

  function linkLabel(name) {
    const [kind, rest] = [name.slice(0, name.indexOf(":")), name.slice(name.indexOf(":") + 1)];
    if (kind === "link") return LINK[rest] || rest;
    if (kind === "to") return "Pagina " + (PAGE[rest] || rest);
    if (kind === "out") return rest;
    if (name === "action:print") return "Stampa CV";
    return name;
  }

  function render(data) {
    const rows = data.rows;
    const sum = (f) => rows.filter(f).reduce((a, r) => a + r.n, 0);
    const views = sum((r) => r.kind === "view");
    const homeViews = sum((r) => r.kind === "view" && r.page === "/");
    const clicks = sum((r) => r.kind === "click");
    const timeRows = rows.filter((r) => r.kind === "time");
    const timeN = timeRows.reduce((a, r) => a + r.n, 0);
    const timeMs = timeRows.reduce((a, r) => a + r.ms, 0);

    /* andamento giornaliero, giorni vuoti compresi */
    const byDay = Object.fromEntries(data.daily.map((d) => [d.day, d.n]));
    const series = [];
    for (let i = data.days - 1; i >= 0; i--) {
      const d = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date(Date.now() - i * 86400000));
      series.push({ d, n: byDay[d] || 0 });
    }
    const maxDay = Math.max(...series.map((s) => s.n), 1);
    const short = (d) => d.slice(8, 10) + "/" + d.slice(5, 7);

    /* pagine */
    const pages = Object.keys(PAGE).map((p) => {
      const v = sum((r) => r.kind === "view" && r.page === p);
      const tr = rows.filter((r) => r.kind === "time" && r.page === p);
      const n = tr.reduce((a, r) => a + r.n, 0), ms = tr.reduce((a, r) => a + r.ms, 0);
      return { p, v, avg: n ? ms / n : 0 };
    }).filter((x) => x.v);
    pages.sort((a, b) => b.v - a.v);

    const gate = Object.keys(GATE).map((k) => ({ label: GATE[k], n: sum((r) => r.kind === "click" && r.name === "gate:" + k) })).filter((i) => i.n);
    const gateTot = gate.reduce((a, i) => a + i.n, 0);
    const panels = Object.keys(PANEL).map((k) => ({ label: PANEL[k], n: sum((r) => r.kind === "click" && r.name === "panel:" + k) })).filter((i) => i.n).sort((a, b) => b.n - a.n);

    const linkMap = {};
    rows.filter((r) => r.kind === "click" && /^(link|to|out|action):/.test(r.name))
      .forEach((r) => { const l = linkLabel(r.name); linkMap[l] = (linkMap[l] || 0) + r.n; });
    const links = Object.entries(linkMap).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n).slice(0, 15);

    let region = null;
    try { region = new Intl.DisplayNames(["it"], { type: "region" }); } catch (e) {}
    const flag = (c) => c.length === 2 ? String.fromCodePoint(...[...c.toUpperCase()].map((ch) => 127397 + ch.charCodeAt(0))) : "";
    const countryName = (c) => c === "t1" ? "Rete Tor" : (region ? region.of(c.toUpperCase()) : c.toUpperCase());
    const countryMap = {};
    rows.filter((r) => r.kind === "country").forEach((r) => { countryMap[r.name] = (countryMap[r.name] || 0) + r.n; });
    const countries = Object.entries(countryMap).sort((a, b) => b[1] - a[1]).slice(0, 12)
      .map(([c, n]) => ({ label: `${flag(c)} ${countryName(c)}`.trim(), n }));
    const countryTot = Object.values(countryMap).reduce((a, n) => a + n, 0);

    const buckets = BUCKETS.map((b) => ({ label: BUCKET_LABEL[b], n: sum((r) => r.kind === "time" && r.name === b) }));

    body.innerHTML = `
      <div class="st-kpis">
        <div class="st-kpi"><b>${fmt(views)}</b><span>pagine aperte</span></div>
        <div class="st-kpi"><b>${fmt(homeViews)}</b><span>ingressi dalla home</span></div>
        <div class="st-kpi"><b>${dur(timeN ? timeMs / timeN : 0)}</b><span>tempo medio su una pagina</span></div>
        <div class="st-kpi"><b>${fmt(clicks)}</b><span>clic registrati</span></div>
      </div>

      ${data.days > 1 ? `<div class="st-block"><h3>Pagine aperte per giorno</h3>
        <div class="st-days">${series.map((s) => `<i title="${short(s.d)}: ${s.n}" style="height:${(s.n / maxDay) * 100}%"></i>`).join("")}</div>
        <div class="st-axis"><span>${short(series[0].d)}</span><span>${short(series[series.length - 1].d)}</span></div></div>` : ""}

      <div class="st-block"><h3>Cosa scelgono nel menu d'ingresso</h3>
        ${bars(gate, gateTot)}
        ${homeViews ? `<p class="hint">Su ${fmt(homeViews)} aperture della home, ${fmt(gateTot)} hanno toccato una voce del menu.</p>` : ""}</div>

      <div class="st-block"><h3>Da quale paese</h3>${bars(countries, countryTot)}</div>

      <div class="st-block"><h3>Pagine</h3>
        ${pages.length ? `<table class="st-table"><thead><tr><th>Pagina</th><th>Aperture</th><th>Tempo medio</th></tr></thead><tbody>
          ${pages.map((x) => `<tr><td>${esc(PAGE[x.p])}</td><td>${fmt(x.v)}</td><td>${dur(x.avg)}</td></tr>`).join("")}
        </tbody></table>` : `<p class="st-empty">Ancora niente in questo periodo.</p>`}</div>

      <div class="st-block"><h3>Quanto restano su una pagina</h3>${timeN ? bars(buckets, timeN) : `<p class="st-empty">Ancora niente in questo periodo.</p>`}</div>

      <div class="st-block"><h3>Sezioni aperte nella home</h3>${bars(panels, null)}</div>

      <div class="st-block"><h3>Link e pulsanti cliccati</h3>${bars(links, null)}</div>`;
  }

  async function load() {
    body.innerHTML = `<p class="hint">Caricamento…</p>`;
    try {
      const res = await fetch(`/api/admin/stats?days=${days}`);
      if (!res.ok) throw new Error(res.status);
      render(await res.json());
    } catch (e) {
      body.innerHTML = `<p class="error">Non riesco a caricare le statistiche.</p>`;
    }
  }

  document.querySelectorAll("#stRange button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#stRange button").forEach((x) => x.classList.toggle("on", x === b));
    days = Number(b.dataset.days);
    load();
  }));

  /* chi entra nel pannello di solito e' Mauro: le sue visite da questo browser non si contano */
  const me = document.getElementById("stMe");
  try {
    if (localStorage.getItem("me-notrack") === null) localStorage.setItem("me-notrack", "1");
    me.checked = localStorage.getItem("me-notrack") === "1";
  } catch (e) { me.disabled = true; }
  me.addEventListener("change", () => { try { localStorage.setItem("me-notrack", me.checked ? "1" : "0"); } catch (e) {} });

  load();
})();
