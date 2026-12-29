import { PAGE } from "./_page.js";

/* /articoli: la password si chiede a ogni visita (niente cookie, niente sessione).
   La password NON sta nel codice: si legge dalla variabile segreta ARTICOLI_PASSWORD
   impostata nelle impostazioni del progetto su Cloudflare Pages.
   Finche' la variabile non c'e', la pagina resta chiusa per tutti. */

const HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

async function digest(text) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/* confronto a tempo costante sulle impronte, cosi' la durata non rivela niente */
async function matches(given, expected) {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

function form(message) {
  return `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<script>(()=>{let t;try{t=localStorage.getItem("me-theme")}catch(e){}if(t!=="dark"&&t!=="light")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t})()</script>
<title>Articoli — Mauro Esposito</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>
:root{--bg:#FFFFFF;--ink:#2B2B2B;--muted:#55555F;--accent:#0000FE;--on-accent:#FFFFFF;--lav:#EDEDFF;--rule:#E6E6EC;--surface:#FFFFFF;--err:#B3261E;--shadow:rgba(12,12,40,.1);
  --font:"Figtree",system-ui,-apple-system,"Segoe UI",sans-serif;color-scheme:light}
:root[data-theme="dark"]{--bg:#0B0B12;--ink:#F3F3F7;--muted:#9B9BA8;--accent:#7272FF;--on-accent:#07070E;--lav:#17172B;--rule:#1E1E33;--surface:#11111C;--err:#FF8A80;--shadow:rgba(0,0,0,.5);color-scheme:dark}
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;display:grid;place-items:center;padding:2rem 1rem;background:var(--bg);color:var(--ink);font:400 1rem/1.5 var(--font);
  background-image:radial-gradient(60rem 30rem at 50% -10%,var(--lav),transparent 70%)}
.back{position:fixed;top:max(.75rem,env(safe-area-inset-top));right:.75rem;padding:.85rem 1rem;border-radius:999px;background:var(--surface);
  border:1.5px solid var(--rule);box-shadow:0 6px 24px var(--shadow);color:var(--ink);text-decoration:none;font:700 .8rem/1 var(--font);letter-spacing:.04em;text-transform:uppercase}
form{width:min(100%,24rem);background:var(--surface);border:1.5px solid var(--rule);border-radius:1.4rem;box-shadow:0 18px 50px var(--shadow);padding:clamp(1.6rem,6vw,2.2rem)}
h1{margin:0;font:800 clamp(2rem,8vw,2.5rem)/1.02 var(--font);letter-spacing:-.04em}
p{margin:.5rem 0 1.4rem;color:var(--muted);font-size:.95rem}
label{display:block;font:700 .75rem/1 var(--font);letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin-bottom:.5rem}
/* campo di testo mascherato: i browser non propongono di salvarlo come password */
input{width:100%;font:500 1.05rem/1.2 var(--font);padding:.85rem 1rem;border:1.5px solid var(--rule);border-radius:999px;
  background:transparent;color:var(--ink);-webkit-text-security:disc;text-security:disc;outline:none}
input:focus{border-color:var(--accent)}
button{width:100%;margin-top:.8rem;font:800 1rem/1 var(--font);padding:1rem;border:0;border-radius:999px;background:var(--accent);color:var(--on-accent);cursor:pointer}
button:disabled{opacity:.55;cursor:wait}
.err{color:var(--err);font-size:.88rem;margin:.8rem 0 0;min-height:1.3em}
</style>
</head>
<body>
<a class="back" href="/">← Sito</a>
<form method="post" action="/articoli" autocomplete="off" id="f">
  <h1>Articoli</h1>
  <p>Area riservata. Inserisci la password per entrare.</p>
  <label for="k">Password</label>
  <input id="k" name="k" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" required autofocus>
  <button type="submit">Entra</button>
  <p class="err" id="e" role="alert">${message}</p>
</form>
<script>
/* la pagina si apre senza lasciare un modulo da reinviare: ricaricando si torna qui */
const f = document.getElementById("f"), e = document.getElementById("e");
f.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const b = f.querySelector("button"); b.disabled = true; e.textContent = "";
  try {
    const r = await fetch("/articoli", { method: "POST", body: new URLSearchParams({ k: f.k.value }), cache: "no-store" });
    if (r.ok) { const html = await r.text(); document.open(); document.write(html); document.close(); return; }
    e.textContent = r.status === 503 ? "Accesso non ancora attivo." : "Password sbagliata.";
    f.k.value = ""; f.k.focus();
  } catch (x) { e.textContent = "Connessione non riuscita, riprova."; }
  b.disabled = false;
});
</script>
</body>
</html>`;
}

export async function onRequestGet() {
  return new Response(form(""), { headers: HEADERS });
}

export async function onRequestPost({ request, env }) {
  const secret = env.ARTICOLI_PASSWORD;
  if (!secret) return new Response(form("Accesso non ancora attivo."), { status: 503, headers: HEADERS });

  let key = "";
  try { key = String((await request.formData()).get("k") || ""); } catch (e) {}
  if (key.length > 200) key = "";

  const ok = await matches(key, String(secret));
  if (!ok) await new Promise((r) => setTimeout(r, 600));   // rallenta chi prova a indovinare
  return new Response(ok ? PAGE : form("Password sbagliata."), { status: ok ? 200 : 401, headers: HEADERS });
}
