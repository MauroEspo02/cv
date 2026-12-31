/* La mostra: una galleria in pixel dove si cammina tra le foto della Foto Cup che non sono state stampate.
   Le foto sono cifrate; la chiave arriva solo dal QR (dopo il #). Più ti avvicini, meno la foto è pixelata. */
const $ = (s) => document.querySelector(s);
const KEY = "mostra-code";
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const cv = $("#c"), g = cv.getContext("2d");

/* Giuleppe: la faccia è la sua foto (cifrata in g.bin), il corpo è in pixel, con due passi per camminare */
const BODY = [
  "...gggggggg...", "..kkggggggkk..", ".kkkkkggkkkkk.", ".kkkkkkkkkkkk.",
  ".akkkkkkkkkka.", ".akkkkkkkkkka.", ".akkkkkkkkkka.", "..kkkkkkkkkk.."];
const LEGS = [["...pppppppp...", "...pppppppp..."], ["...ppp..ppp...", "..ppp....ppp.."], ["....pppppp....", "....pp..pp...."]];
const COL = { k: "#202024", g: "#8d8d93", a: "#EBC3A6", p: "#3a3a40" };
let FACE = null;
const FINE = ["Se sei arrivato fino alla fine e non hai mandato foto.", "Mettiti scuorno.", "LOTA."];
const LEVELS = [10, 14, 20, 28, 40, 56, 80, 120, 180, 0]; /* larghezza in pixel della foto; 0 = nitida */

let END = 0, W = 0, H = 0, D = 1, photos = [], px = 0, dir = 0, face = 1, step = 0, last = 0, SP = 0, start = 0, moved = false, idle = 0;

function size() {
  D = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * D); cv.height = Math.round(H * D);
  g.setTransform(D, 0, 0, D, 0, 0);
  g.imageSmoothingEnabled = false;
  layout();
}

const fh = () => Math.min(H * 0.32, 260);
function layout() {
  const h = fh();
  let x = Math.max(W * 0.5, 160);
  start = x - 60;
  for (const p of photos) {
    let w = h * p.ar, hh = h;
    const maxW = Math.min(W * 0.82, h * 2.6);
    if (w > maxW) { w = maxW; hh = w / p.ar; }
    p.w = w; p.h = hh; p.x = x + w / 2;
    x += w + Math.max(110, W * 0.22);
  }
  END = x + W * 0.15;
  SP = END + W / 2;
  if (!px) px = start;
}

/* versione pixelata della foto, fatta una volta sola per livello */
function level(p, lw) {
  if (!lw) return p.img;
  if (p.lv[lw]) return p.lv[lw];
  const c = document.createElement("canvas");
  c.width = lw; c.height = Math.max(1, Math.round(lw / p.ar));
  const x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "medium";
  x.drawImage(p.img, 0, 0, c.width, c.height);
  return (p.lv[lw] = c);
}

function draw(t) {
  const dt = Math.min(50, t - last || 16); last = t;
  const unit = Math.max(3, Math.round(H * 0.0072));
  const speed = W * 0.00042 + 0.18;
  if (dir) { px = Math.min(END, Math.max(start, px + dir * speed * dt)); face = dir; step += dt; idle = 0; } else { step = 0; idle += dt; }

  const floor = Math.round(H * 0.8);
  const camX = Math.max(0, Math.min(SP - W, px - W / 2));
  g.clearRect(0, 0, W, H);

  /* pavimento */
  g.fillStyle = "#f4f4f5"; g.fillRect(0, floor, W, H - floor);
  g.fillStyle = "#e3e3e6"; g.fillRect(0, floor, W, Math.max(2, unit / 2));

  const cy = Math.round(H * 0.41);
  for (const p of photos) {
    const sx = Math.round(p.x - camX);
    if (sx + p.w < -50 || sx - p.w > W + 50) continue;
    const d = Math.abs(px - p.x);
    const near = Math.max(0, 1 - d / (p.w / 2 + W * 0.35));
    const lw = LEVELS[Math.min(LEVELS.length - 1, Math.floor(near * near * LEVELS.length))];
    const x0 = Math.round(sx - p.w / 2), y0 = Math.round(cy - p.h / 2), b = unit;
    g.fillStyle = "#1d1d1f"; g.fillRect(x0 - b, y0 - b, Math.round(p.w) + 2 * b, Math.round(p.h) + 2 * b);
    g.imageSmoothingEnabled = !lw;
    g.drawImage(level(p, lw), x0, y0, Math.round(p.w), Math.round(p.h));
    g.imageSmoothingEnabled = false;
    /* faretto e targhetta */
    g.fillStyle = "#1d1d1f"; g.fillRect(sx - 3 * unit, y0 - b - 3 * unit, 6 * unit, unit);
    g.fillStyle = "#c9c9cd"; g.fillRect(sx - 2 * unit, y0 + p.h + b + 3 * unit, 4 * unit, 2 * unit);
    p.box = [x0, y0, p.w, p.h];
  }

  /* il cartello finale */
  const ex = END - camX;
  if (ex > -W && ex < 2 * W) {
    const maxW = Math.min(W * 0.84, 520);
    let fs = Math.min(40, Math.max(22, W * 0.065));
    const lines = [];
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#1d1d1f";
    g.font = `${fs}px Ninna, system-ui, sans-serif`;
    for (const para of FINE) {
      let cur = "";
      for (const w of para.split(" ")) { const t = cur ? cur + " " + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
      lines.push(cur, "");
    }
    lines.pop();
    const lh = fs * 1.25, top = cy - ((lines.length - 1) * lh) / 2;
    lines.forEach((l, i) => { g.font = `${l === "LOTA." ? fs * 1.8 : fs}px Ninna, system-ui, sans-serif`; g.fillText(l, ex, top + i * lh + (l === "LOTA." ? fs * 0.35 : 0)); });
  }

  /* l'omino */
  const legs = dir ? LEGS[1 + (Math.floor(step / 140) % 2)] : LEGS[0];
  const rows = BODY.concat(legs), cw = 14 * unit, ch = rows.length * unit;
  const ox = Math.round(px - camX - cw / 2), bob = dir && Math.floor(step / 140) % 2 ? unit : 0, oy = floor - ch + unit - bob;
  g.fillStyle = "rgba(0,0,0,.07)"; g.fillRect(ox + 2 * unit, floor, cw - 4 * unit, unit);
  rows.forEach((r, y) => {
    for (let x = 0; x < 14; x++) {
      const k = r[face < 0 ? 13 - x : x], c = COL[k];
      if (c) { g.fillStyle = c; g.fillRect(ox + x * unit, oy + y * unit, unit, unit); }
    }
  });
  if (FACE) {
    const hw = 12 * unit, hh = hw * FACE.height / FACE.width;
    g.imageSmoothingEnabled = true;
    g.drawImage(FACE, Math.round(px - camX - hw / 2), Math.round(oy - hh + 1.5 * unit), hw, hh);
    g.imageSmoothingEnabled = false;
  }
  if (moved) $("#hint").style.opacity = idle > 6000 ? 1 : 0;
  requestAnimationFrame(draw);
}

/* comandi: tieni premuto a destra o a sinistra; un tocco breve su una foto la apre */
let down = null;
cv.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; dir = e.clientX < W / 2 ? -1 : 1; moved = true; });
const up = (e) => {
  dir = 0;
  if (!down) return;
  const quick = performance.now() - down.t < 260 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12;
  down = null;
  if (!quick) return;
  const p = photos.find((p) => p.box && e.clientX >= p.box[0] && e.clientX <= p.box[0] + p.box[2] && e.clientY >= p.box[1] && e.clientY <= p.box[1] + p.box[3]);
  if (p) { $("#bigImg").src = p.url; $("#bigImg").alt = `Foto ${p.n}`; $("#big").hidden = false; }
};
cv.addEventListener("pointerup", up);
cv.addEventListener("pointercancel", () => { dir = 0; down = null; });
$("#big").onclick = () => { $("#big").hidden = true; };
const keys = { ArrowLeft: -1, a: -1, ArrowRight: 1, d: 1 };
addEventListener("keydown", (e) => { if (e.key === "Escape") $("#big").hidden = true; if (keys[e.key]) { dir = keys[e.key]; moved = true; } });
addEventListener("keyup", (e) => { if (keys[e.key] === dir) dir = 0; });
addEventListener("resize", size);
addEventListener("contextmenu", (e) => e.preventDefault());

$("#popOk").onclick = () => { $("#pop").hidden = true; };
const say = (t) => { $("#msg").hidden = false; $("#msg").textContent = t; };

(async () => {
  const h = location.hash.slice(1);
  let code = "";
  if (/^[a-z0-9]{16}$/.test(h)) { code = h; try { localStorage.setItem(KEY, h); } catch (e) {} history.replaceState(null, "", location.pathname); }
  else { try { code = localStorage.getItem(KEY) || ""; } catch (e) {} }
  if (!code) return say("Inquadra il QR della mostra per entrare.");
  try {
    const ks = await (await fetch("/fotocup/keys.json", { cache: "no-store" })).json();
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
    let me = null;
    for (const e of ks.e) {
      try {
        const k = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: unb64(e.s), iterations: ks.iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
        const c = unb64(e.c);
        me = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: c.slice(0, 12) }, k, c.slice(12))));
        break;
      } catch (_) {}
    }
    if (!me) return say("Questo QR non è valido.");
    const K = await crypto.subtle.importKey("raw", unb64(me.k), "AES-GCM", false, ["decrypt"]);
    const dec = async (buf) => { const b = new Uint8Array(buf); return crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, K, b.slice(12)); };
    const list = JSON.parse(new TextDecoder().decode(await dec(await (await fetch(`/fotocup/m.bin?v=${ks.v}`, { cache: "no-store" })).arrayBuffer())));
    const hide = new Set(me.hide || []);
    const show = list.filter((p) => !hide.has(p.id));
    if (!show.length) return say("Tutte le foto sono appese alla festa!");
    photos = show.map((p) => ({ ...p, ar: p.w / p.h, lv: {} }));
    size();
    await Promise.all(photos.map(async (p) => {
      const blob = new Blob([await dec(await (await fetch(`/fotocup/f/${p.id}.bin`, { cache: "force-cache" })).arrayBuffer())], { type: "image/jpeg" });
      p.url = URL.createObjectURL(blob);
      p.img = await createImageBitmap(blob);
    }));
    photos = photos.filter((p) => p.img);
    try { FACE = await createImageBitmap(new Blob([await dec(await (await fetch("/mostra/g.bin?v=1", { cache: "no-store" })).arrayBuffer())], { type: "image/png" })); } catch (e) {}
    layout();
    try { await document.fonts.load("30px Ninna"); } catch (e) {}
    requestAnimationFrame(draw);
  } catch (e) { say("Non c'è connessione. Riprova."); }
})();
