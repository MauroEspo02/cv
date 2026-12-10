/* Contatore anonimo del sito: quali pagine si aprono, cosa si clicca e quanto si resta.
   Niente cookie, niente identificativi: manda solo il nome dell'evento al server,
   che somma i conteggi per giorno. Le visite di Mauro si escludono dal pannello admin. */
(() => {
  try { if (localStorage.getItem("me-notrack") === "1") return; } catch (e) {}
  if (navigator.webdriver) return;

  const page = location.pathname;
  const send = (events) => {
    const body = JSON.stringify({ p: page, e: events });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon("/api/track", body)) return;
    } catch (e) {}
    fetch("/api/track", { method: "POST", body, keepalive: true }).catch(() => {});
  };

  send([{ k: "view" }]);

  /* ---- clic ---- */
  const nameFor = (el) => {
    if (el.dataset.track) return el.dataset.track;
    if (el.dataset.gateGo) return "gate:" + el.dataset.gateGo;
    if (el.id === "gateClose") return "gate:close";
    if (el.id === "printBtn") return "action:print";
    if (el.dataset.panel && el.getAttribute("aria-expanded") !== "true") return "panel:" + el.dataset.panel.replace(/^p-/, "");
    if (el.tagName === "A") {
      const href = el.getAttribute("href") || "";
      if (href.startsWith("#")) return null;
      if (href.startsWith("mailto:")) return "link:email";
      if (href.startsWith("tel:")) return "link:phone";
      let u;
      try { u = new URL(href, location.href); } catch (e) { return null; }
      const host = u.hostname.replace(/^www\./, "");
      if (host.includes("linkedin.")) return "link:linkedin";
      if (host.includes("carditopoli")) return "link:carditopoli";
      if (host.includes("github.")) return "link:github";
      if (u.origin === location.origin) return u.pathname === page ? null : "to:" + u.pathname;
      return "out:" + host;
    }
    return null;
  };

  document.addEventListener("click", (ev) => {
    const el = ev.target.closest("a[href], button, [data-track]");
    if (!el) return;
    const n = nameFor(el);
    if (n) send([{ k: "click", n: n.toLowerCase().slice(0, 80) }]);
  }, true);

  /* ---- tempo sulla pagina: conta solo mentre la pagina e' davanti agli occhi ---- */
  let shown = document.visibilityState === "visible" ? performance.now() : null;
  let total = 0, first = true;
  /* il primo invio conta la visita; se la persona torna sulla scheda,
     i secondi in piu' si aggiungono senza contare una visita nuova */
  const flush = () => {
    if (shown !== null) { total += performance.now() - shown; shown = null; }
    if (total >= 1000) { send([{ k: "time", ms: Math.round(total), f: first ? 1 : 0 }]); first = false; }
    total = 0;
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
    else shown = performance.now();
  });
  addEventListener("pagehide", flush);
})();
