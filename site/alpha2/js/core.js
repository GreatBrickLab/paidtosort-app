// Shared helpers: DOM, API, units (oz / lb), Central-time clock, palette + parts catalog lookups, toasts, offline banner.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const BASE = "/alpha2";
const ref = p => `${BASE}/api/ref/${encodeURIComponent(p)}`;   // gray reference render of a part (through our API)
// colored picture first (our own store), then the gray render, then the sorter's crop (if given), else hidden
const NOPIC = (() => { try { const t = +localStorage.getItem("pts2-nopic-t") || 0; if (Date.now() - t > 864e5) { localStorage.setItem("pts2-nopic-t", Date.now()); localStorage.removeItem("pts2-nopic"); } return new Set(JSON.parse(localStorage.getItem("pts2-nopic") || "[]")); } catch (e) { return new Set(); } })();   // t906: remembered missing pictures (no request next time)
const cpic = (p, c) => { const n = `${String(p).replace(/[^A-Za-z0-9.-]/g, "_")}_${+c || 0}`; return NOPIC.has(n) ? `data:,nopic-${n}` : `${BASE}/img/${n}.webp`; };
function picFail(i) { const st = +(i.dataset.st || 0); i.dataset.st = st + 1;
  if (st === 0 && i.dataset.crop) { i.dataset.st = 2; picBadge(i, false); i.onerror = null; i.classList.add("ownpic"); i.src = i.dataset.crop; return; }   // t822: no catalog picture -> the sorter's own crop
  if (st === 0) { const m = (i.getAttribute("src") || "").match(/(?:\/img\/([^/?]+)\.webp|^data:,nopic-(.+)$)/); if (m) m[1] = m[1] || m[2]; if (m && !NOPIC.has(m[1])) { NOPIC.add(decodeURIComponent(m[1])); try { localStorage.setItem("pts2-nopic", JSON.stringify([...NOPIC].slice(-800))); } catch (e) {} }
    const cm = m && m[1].match(/_(\d+)$/); i.src = ref(i.dataset.p); picBadge(i, true, cm ? +cm[1] : null); }
  else { picBadge(i, false); if (st === 1 && i.dataset.crop) i.src = i.dataset.crop; else { i.onerror = null; i.style.visibility = "hidden"; } } }
// small caption under an image that fell back to the gray render, so it reads as a missing picture, not a wrong color
function picBadge(i, on, cid) { const w = i.parentElement && i.parentElement.classList.contains("picw") ? i.parentElement : null, b = w && w.querySelector(".nocolpic");
  if (!on) { if (b) b.remove(); return; } if (b) return; let W = w; if (!W) { W = document.createElement("span"); W.className = "picw"; i.before(W); W.append(i); }   // t788: one line under the picture, never beside it
  const e = document.createElement("em"); e.className = "nocolpic"; const nm = cid != null && PALBY[cid] && PALBY[cid].name; e.textContent = nm ? `No picture in ${nm}` : "No picture in this color"; W.append(e); }
const picAttrs = (p, c, crop) => `src="${cpic(p, c)}" data-p="${esc(p)}"${crop ? ` data-crop="${crop}"` : ""} onerror="picFail(this)"`;
const setPic = (i, p, c) => { picBadge(i, false); i.classList.remove("ownpic"); i.dataset.st = 0; i.dataset.p = p; i.style.visibility = ""; i.onerror = () => picFail(i); i.src = cpic(p, c); };
let ME = null, PAL = null, PALBY = {}, Q = Promise.resolve();
const NET = (() => { let bar = null; const show = on => { if (on && !bar) { bar = document.createElement("div"); bar.id = "netbar"; bar.setAttribute("role", "alert"); bar.textContent = "Offline: photos can’t be identified and changes can’t be saved until you are back online."; document.body.appendChild(bar); } else if (!on && bar) { bar.remove(); bar = null; } };
  addEventListener("offline", () => show(true)); addEventListener("online", () => show(false)); if (navigator.onLine === false) setTimeout(() => show(true)); return { down: () => show(true), up: () => navigator.onLine !== false && show(false) }; })();
// writes are serialized (in order); a pressed button stays disabled until its request answers
const BUSY = (() => { let last = null, at = 0; document.addEventListener("click", e => { const b = e.target.closest("button"); if (b && !b.matches(".qbtn,.navb")) { last = b; at = Date.now(); } }, true);
  return { claim: () => { const b = last && Date.now() - at < 1500 && last.isConnected ? last : null; last = null; if (b) b.disabled = true; return b; } }; })();
async function api(path, body) {
  const go = async () => { let r; try { r = await fetch(`${BASE}/api/${path}`, { method: body ? "POST" : "GET", headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, credentials: "same-origin" }); }
    catch (e) { NET.down(); return { error: "No connection. Nothing was saved; try again when you have signal.", offline: true }; } NET.up();
    const j = await r.json().catch(() => ({ error: "Unexpected answer from the server." }));
    if (r.status === 401 && path !== "login") { ME = null; sessionStorage.setItem("pts2-why", j.reason && j.reason !== "none" ? j.error : ""); if (path !== "me") location.hash = "#/login"; }
    return Object.assign(j, { _status: r.status }); };
  if (!body) return go(); const b = BUSY.claim(), p = Q.then(go); Q = p.catch(() => {}); if (b) p.finally(() => { b.disabled = false; }); return p;
}
function toast(t, ms = 2400) { $$(".toast").forEach(x => x.remove()); const d = document.createElement("div"); d.className = "toast"; d.dataset.t = Date.now(); d.setAttribute("role", "status"); d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), ms); }
// time: server stores UTC; everything shown is Central time
const ctime = (t, opt) => { if (!t) return "–"; const d = new Date(String(t).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? "" : "Z"));
  return d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", ...(opt || { hour: "numeric", minute: "2-digit" }) }) + (opt ? "" : " CT"); };
// weight: grams in, oz under 1 lb, lb above
const G_OZ = 28.349523125;
const fmtW = g => { const oz = (+g || 0) / G_OZ; if (oz > 0 && oz < 0.1) return oz < 0.001 ? "<0.001 oz" : `${oz.toFixed(3)} oz`; /* t912: oz everywhere */ return oz >= 16 ? `${(oz / 16).toFixed(2)} lb` : `${oz > 0 && oz < 1 ? oz.toFixed(2) : oz.toFixed(1)} oz`; };
// deliberately LOW estimate: catalog grams x EST_LOW (real pay comes from a scale weight)
const EST_LOW = 0.85;
let WT = null; const weights = () => WT || (WT = fetch(`${BASE}/data/weights.json`).then(r => r.json()).then(w => { for (const k in w) w[k] *= EST_LOW; return w; }).catch(() => ({})));
async function palette() { if (!PAL) { PAL = await (await fetch(`${BASE}/data/palette.json`)).json(); PAL.forEach(c => PALBY[c.id] = c); } return PAL; }
const cname = id => PALBY[id]?.name || String(id), crgb = id => PALBY[id]?.rgb || "888888";
// parts catalog (static shards): name + known colors; part-number variants tried in order
const SHARDS = {};
const candidates = p => { const c = [p]; let m = p.match(/^(\d+[a-z]?)(pb|pr|pat)\d+/); if (m) c.push(m[1]); if (/^\d+[a-z]$/.test(p)) c.push(p.slice(0, -1)); if (/^\d+$/.test(p)) c.push(p + "b", p + "a"); return c; };
// t807: known colors from the server (most-used first); null when there is no data, then the catalog shard is used
const KC = {}; const knownColors = p => KC[p] = KC[p] || fetch(`${BASE}/api/colors/${encodeURIComponent(p)}`, { credentials: "same-origin" }).then(r => r.ok ? r.json() : {}).then(j => j.known && j.colors?.length ? j.colors.map(c => c.id) : null).catch(() => null);
async function partInfo(p) { const [a, k] = await Promise.all([partInfo0(p), knownColors(String(p))]); return k ? { ...a, colors: k, known: true } : a; }
async function partInfo0(p) { for (const q of candidates(String(p))) { const k = q.slice(0, 3).toLowerCase().replace(/[^a-z0-9]/g, "_").padEnd(3, "_");
    SHARDS[k] = SHARDS[k] || fetch(`${BASE}/data/pc/${k}.json`).then(r => r.ok ? r.json() : {}).catch(() => ({})); const d = (await SHARDS[k])[q]; if (d) return { name: d[0], colors: d[1] }; } return { name: "", colors: [] }; }
const isUndetermined = async p => /undetermined/i.test((await partInfo(p)).name || "");
let MOLD = null; const moldMap = () => MOLD || (MOLD = fetch(`${BASE}/data/mold-variants.json`).then(r => r.json()).catch(() => ({})));
const toks = s => (s || "").match(/[A-Za-z0-9\/.']+|\([^)]*\)|[-,]/g) || [];
function phrases(src, other) { const o = new Set(other), out = []; let cur = []; for (const t of src) { if (t === "-" || t === ",") { if (cur.length) { out.push(cur.join(" ")); cur = []; } continue; } if (!o.has(t)) cur.push(t); else if (cur.length) { out.push(cur.join(" ")); cur = []; } } if (cur.length) out.push(cur.join(" ")); return out; }
function moldDiff(a0, b0) { const a = toks(a0), b = toks(b0), plus = phrases(b, a), minus = phrases(a, b).map(x => x.replace(/^with\s+/i, "")), one = minus.filter(x => !x.includes(" ")), multi = minus.filter(x => x.includes(" "));
  const head = plus.length ? plus.join(", ") + (one.length ? ` (not ${one.join(", ")})` : "") : one.map(x => "no " + x).join(", "); return [head, multi.length ? "no " + multi.join(", ") : ""].filter(Boolean).join(" · ") || "same name, different mold"; }
// ---- camera QR / barcode scan (optional, for naming a session after a label): BarcodeDetector where present, else jsQR loaded on first use
// t823: BarcodeDetector first (when it reads code_128); else a self-hosted decoder (code_128, code_39, EAN/UPC, ITF, QR) loaded on first scan
const BC_FMT = ["code_128", "code_39", "ean_13", "ean_8", "upc_a", "upc_e", "itf", "qr_code"];
let ZX = null; const loadZX = () => ZX || (ZX = new Promise((ok, no) => { if (window.PTSZX) return ok(window.PTSZX); const s = document.createElement("script"); s.src = `${BASE}/vendor/zxing-pts.min.js?v=1`; s.onload = () => ok(window.PTSZX); s.onerror = () => { ZX = null; no(new Error("Barcode reader failed to load")); }; document.head.appendChild(s); }));
async function qrDecoder(noNative) { if (!noNative && !window.PTS_NO_BD && "BarcodeDetector" in window) try { const f = await BarcodeDetector.getSupportedFormats(); if (f.includes("code_128")) { const d = new BarcodeDetector({ formats: f.filter(x => BC_FMT.includes(x)) }); return async v => (await d.detect(v))[0]?.rawValue || null; } } catch (e) {}
  const zx = await loadZX(), c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
  return async v => { const w = v.videoWidth || v.naturalWidth || v.width, h = v.videoHeight || v.naturalHeight || v.height; if (!w || !h) return null; const k = Math.min(1, 1280 / Math.max(w, h)); c.width = Math.round(w * k); c.height = Math.round(h * k); g.drawImage(v, 0, 0, c.width, c.height); return zx.decode(g.getImageData(0, 0, c.width, c.height)); }; }
const camErr = e => e?.name === "NotAllowedError" ? (/iphone|ipad/i.test(navigator.userAgent) ? "Camera blocked: allow camera access for this site (Settings › Safari › Camera)." : "Camera blocked: allow camera access for this site in the browser’s site settings.") : e?.name === "NotFoundError" ? "No camera found." : e?.name === "NotReadableError" ? "The camera is busy in another app." : (e?.message || "Camera failed");
let SCAN_STOP = null;
function attachScan(btn, vid, onCode) { if (!btn || !vid || !navigator.mediaDevices?.getUserMedia || !window.isSecureContext) return; btn.hidden = false; vid.setAttribute("playsinline", ""); vid.muted = true; let stream = null;
  const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; vid.srcObject = null; vid.hidden = true; btn.textContent = "📷 Scan"; if (SCAN_STOP === stop) SCAN_STOP = null; };
  btn.onclick = async () => { if (stream) return stop(); SCAN_STOP?.(); try { const decP = qrDecoder(); stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }); SCAN_STOP = stop; vid.srcObject = stream; vid.hidden = false; btn.textContent = "✕ Stop"; await vid.play(); const dec = await decP;
      const tick = async () => { if (!stream || !vid.isConnected) return stop(); try { const v = await dec(vid); if (v) { navigator.vibrate?.(60); stop(); return onCode(v); } } catch (e) {} setTimeout(tick, 120); }; tick(); } catch (e) { stop(); toast(camErr(e), 5000); } }; }

// t809-19: pay by value = VALUE_RATE x 6-month average used price x qty (the server sends the same rate with GET prices)
const VALUE_RATE = 0.05;

// t821: phone toasts are a small pill at the very bottom; tap it (not its button) or swipe it to dismiss
document.addEventListener("click", e => { const t = e.target.closest(".toast,.ctoast"); if (t && !e.target.closest("button,a")) t.remove(); });
{ let t0 = null; document.addEventListener("touchstart", e => { const t = e.target.closest(".toast,.ctoast"); t0 = t && e.touches.length === 1 ? { t, x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  document.addEventListener("touchend", e => { if (!t0) return; const c = e.changedTouches[0], dx = c.clientX - t0.x, dy = c.clientY - t0.y; if (Math.abs(dx) > 30 || dy > 20) t0.t.remove(); t0 = null; }, { passive: true }); }
// t907/t908/t919: in-app confirm dialog (replaces browser confirm) and "Oct 29, 11:47 PM CT" times
const fmtCT = t => { if (!t) return ""; const d = new Date(String(t).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? "" : "Z")); if (isNaN(d)) return String(t);
  return d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) + " CT"; };
const askDlg = ({ title, msg = "", ok = "OK", cancel = "Cancel", danger = false }) => new Promise(res => {
  const d = document.createElement("div"); d.className = "modal askdlg";
  d.innerHTML = `<div class="card" role="alertdialog" aria-modal="true" aria-labelledby="askt"><h3 id="askt"></h3>${msg ? '<p class="askm"></p>' : ""}<button type="button" class="btn ${danger ? "danger" : "gold"} wide" data-k="ok"></button><button type="button" class="btn ghost wide" data-k="x"></button></div>`;
  d.querySelector("h3").textContent = title; if (msg) d.querySelector(".askm").textContent = msg; d.querySelector('[data-k="ok"]').textContent = ok; d.querySelector('[data-k="x"]').textContent = cancel;
  const done = v => { d.remove(); document.removeEventListener("keydown", kd); res(v); }; const kd = e => { if (e.key === "Escape") done(false); };
  d.onclick = e => { const k = e.target.closest("[data-k]")?.dataset.k; if (k) done(k === "ok"); else if (e.target === d) done(false); };
  document.addEventListener("keydown", kd); document.body.append(d); d.querySelector('[data-k="ok"]').focus(); });

// t906: toasts never come back with a restored page (back/forward cache) or a new route
addEventListener("pageshow", e => { if (e.persisted) $$(".toast").forEach(x => x.remove()); }); addEventListener("hashchange", () => $$(".toast").forEach(x => { if (!x.querySelector("button") && Date.now() - (+x.dataset.t || 0) > 1500) x.remove(); }));
