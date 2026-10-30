// Add photos (t766/t770): one page for the phone camera and the computer's webcam. Every photo is uploaded to the session on the
// server (the same way from every device). Its parts are found on this device: a hidden copy of the app claims and processes the
// session's new photos, so no computer is needed. A session QR (?join=) shows the session name and an "Add photos" button first.
const APP = "/alpha2", Q = new URLSearchParams(location.search), $ = s => document.querySelector(s);
const IS_PHONE = matchMedia("(pointer:coarse)").matches && Math.min(screen.width, screen.height) < 820;
// t808-10: EMBED = the camera overlay on the session page (the session page itself finds the parts, so no hidden copy here); touch devices (tablets too) prefer the back camera
const EMBED = new URLSearchParams(location.search).get("embed") === "1", BACKCAM = IS_PHONE || matchMedia("(pointer:coarse)").matches || EMBED;
const camClose = () => { try { stream?.getTracks().forEach(t => t.stop()); } catch (e) {} stream = null; try { clearInterval(STAT_IV); } catch (e) {} if (EMBED) parent.postMessage({ pts: "camclose" }, location.origin); };
addEventListener("message", e => { if (e.origin === location.origin && e.data?.pts === "camstop") camClose(); }); addEventListener("pagehide", () => { try { stream?.getTracks().forEach(t => t.stop()); } catch (e) {} });
const DEV = (() => { try { let d = localStorage.getItem("pts2-dev"); if (!d) { d = Math.random().toString(36).slice(2, 12); localStorage.setItem("pts2-dev", d); } return d; } catch (e) { return "nodev"; } })();
const PTS_CAP = window.PTS_CAP = { phone: IS_PHONE, shots: 0, up: 0, fail: 0, items: [] };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const api = async (p, body) => { const r = await fetch(`${APP}/api/${p}`, body ? { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { credentials: "same-origin", cache: "no-store" }); const j = await r.json().catch(() => ({})); j._status = r.status; return j; };
const toLogin = (next, why) => { try { sessionStorage.setItem("pts2-next", next); sessionStorage.setItem("pts2-why", why); } catch (e) {} location.href = `${APP}/#/login`; };
const msg = t => { $("#cam").hidden = true; $("#joined").hidden = true; $("#msg").hidden = false; $("#msgt").textContent = t; };
const stamp = d => { const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

// ---- ?join=<token>: the session QR. Check it with the signed-in account, then show the session and "Add photos".
async function join(t) { history.replaceState(null, "", location.pathname);
  const j = await api("join", { t, dev: DEV }); PTS_CAP.join = { st: j._status, ok: !!j.ok };
  if (j._status === 401) return toLogin(`${APP}/capture/?join=${encodeURIComponent(t)}`, "Sign in to add photos to that session.");
  if (!j.ok) return msg(j.error || "Could not open that session.");
  const s = await api("session/" + encodeURIComponent(j.session)), nm = s.s?.name || "Session " + j.code;
  $("#jname").textContent = nm; $("#jcode").textContent = `Session ${j.code}${j.open ? "" : " · finished"}`; $("#cname").textContent = nm; document.title = "Paid to Sort · " + nm;
  $("#back").href = `${APP}/#/`; $("#joined").hidden = false; const a = $("#jadd"); try { sessionStorage.setItem("pts2-joined", j.session); } catch (e) {} chip(j.code);
  if (!j.open) { a.textContent = "Open the session"; a.href = `${APP}/#/s/${j.session}`; return; }
  a.href = `${APP}/capture/?session=${encodeURIComponent(j.session)}&return=session`; }

// ---- ?session=<id>: the camera
let SID = "", stream = null, Z = null, NEXT = 1;
const UQ = []; let UBUSY = false;
// t808-11: never reload or clear the hidden finder copy while it is working on photos; the change waits until it is idle
let PROC_NEXT = null, PROC_T = 0; const procBusy = () => { try { const w = $("#proc").contentWindow, R = w && w.PTS_RPH, H = w && w.PTS_HANDOFF; return !!((R && (R.inflight > 0 || R.busy)) || (H && H.done < H.n)); } catch (e) { return false; } };
function procSet(src) { PROC_NEXT = src; PTS_CAP.procDeferred = (PTS_CAP.procDeferred || 0) + (procBusy() ? 1 : 0); if (PROC_T) return;
  const go = () => { PROC_T = 0; if (PROC_NEXT == null) return; if (procBusy()) { PROC_T = setTimeout(go, 1000); return; } const v = PROC_NEXT; PROC_NEXT = null; $("#proc").src = v; }; go(); }
async function camera(sid) { SID = sid; const back = Q.get("return") === "session" ? `${APP}/#/s/${sid}` : `${APP}/#/`; $("#back").href = back;
  if (!EMBED) $("#back").onclick = e => { const n = UQ.filter(x => x.st !== "ok" && x.st !== "err").length; if (n && !confirm(`${n} photo${n === 1 ? " is" : "s are"} still uploading. Leave anyway?`)) e.preventDefault(); };
  const s = await api("session/" + encodeURIComponent(sid));
  if (s._status === 401) return toLogin(location.pathname + location.search, "Sign in to add photos.");
  if (!s.s) return msg(s.error || "Session not found.");
  if (s.s.status !== "open") return msg("This session is finished, so no more photos can be added.");
  const nm = s.s.name || "Session " + sid.slice(-4); $("#cname").textContent = nm; $("#ccode").textContent = sid.slice(-4); document.title = "Paid to Sort · " + nm;
  ping(sid); $("#cam").hidden = false; if (!EMBED) procSet(`${APP}/#/s/${encodeURIComponent(sid)}`);   // this device finds the parts (hidden copy of the app); in the overlay the session page does it
  if (EMBED) { document.body.classList.add("embed"); const b = $("#back"); b.removeAttribute("href"); b.textContent = "✕"; b.setAttribute("aria-label", "Close camera"); b.title = "Close"; b.onclick = e => { e.preventDefault(); camClose(); };
    const d = document.createElement("button"); d.type = "button"; d.className = "btn small cdone"; d.id = "cdone"; d.textContent = "Done"; d.onclick = camClose; $(".cbar").appendChild(d); }
  try { const want = BACKCAM ? { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } } : { width: { ideal: 1920 }, height: { ideal: 1080 } };
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: want }).catch(e => { if (e && (e.name === "OverconstrainedError" || e.name === "NotFoundError" || e.name === "NotReadableError")) return navigator.mediaDevices.getUserMedia({ audio: false, video: true }); throw e; }); }   // t808-10: back camera first, then any camera
  catch (e) { $("#cst").innerHTML = `<span class="err2">The camera is not available (${esc(e.name || e.message)}). Allow camera access for this site and reload.</span>`; PTS_CAP.camErr = e.name || e.message; return; }
  const v = $("#v"); v.srcObject = stream; await v.play().catch(() => {}); PTS_CAP.cam = true;
  Z = mkZoom(v, $("#pvw"), () => stream?.getVideoTracks()[0]); $("#shut").disabled = false;
  $("#cst").textContent = IS_PHONE ? "Spread the parts on a plain sheet, then tap the button. Pinch to zoom." : "Spread the parts on a plain sheet, then click the button.";
  $("#shut").onclick = snap; addEventListener("keydown", e => { if ((e.key === " " || e.key === "Enter") && document.activeElement === document.body) { e.preventDefault(); snap(); } });
  STAT_IV = setInterval(status, 3000); claimTab(); scanBtn(); }

// pinch zoom: the camera's own zoom when it has one, otherwise a digital zoom of the view (the photo is cropped to what you see)
function mkZoom(vid, host, getTrack) {
  host.insertAdjacentHTML("beforeend", `<div class="zl" hidden><b>1.0×</b><button type="button" class="zr" aria-label="Back to 1×">1×</button></div>`);
  const L = host.querySelector(".zl"), Z = { z: 1, real: false }, P = new Map(); let g0 = null;
  const cap = () => { try { const t = getTrack(), c = t?.getCapabilities?.().zoom; return c && c.max > c.min ? { t, c } : null; } catch (e) { return null; } };
  Z.set = z => { const k = cap(); if (k) { z = Math.max(Math.max(k.c.min, 1), Math.min(k.c.max, z)); Z.real = true; vid.style.transform = ""; k.t.applyConstraints({ advanced: [{ zoom: z }] }).catch(() => {}); }
    else { Z.real = false; z = Math.max(1, Math.min(4, z)); vid.style.transform = z > 1.001 ? `scale(${z})` : ""; }
    Z.z = z; L.hidden = z < 1.05; L.querySelector("b").textContent = z.toFixed(1) + "×"; PTS_CAP.zoom = { z, real: Z.real }; };
  // t781: the part of the frame the viewfinder showed (object-fit:cover + zoom), as fractions of the saved photo
  Z.view = (vw, vh, r) => { const ew = vid.clientWidth, eh = vid.clientHeight; if (!ew || !eh) return null; const k = Math.max(ew / vw, eh / vh) * (Z.real ? 1 : Z.z), w = Math.min(vw, ew / k), h = Math.min(vh, eh / k), x = (vw - w) / 2, y = (vh - h) / 2;
    const f = v => Math.max(0, Math.min(1, v)); return [f((x - r.x) / r.w), f((y - r.y) / r.h), f(w / r.w), f(h / r.h)]; };
  // t788: the saved photo is exactly what the preview shows (object-fit:cover crop of the frame, plus digital zoom); never upscaled
  Z.rect = (vw, vh) => { const ew = vid.clientWidth, eh = vid.clientHeight; if (!ew || !eh) return { x: 0, y: 0, w: vw, h: vh }; const k = Math.max(ew / vw, eh / vh) * (Z.real ? 1 : Z.z), w = Math.min(vw, ew / k), h = Math.min(vh, eh / k); return { x: Math.round((vw - w) / 2), y: Math.round((vh - h) / 2), w: Math.round(w), h: Math.round(h) }; };
  L.querySelector(".zr").onclick = e => { e.stopPropagation(); const k = cap(); Z.set(k ? Math.max(1, k.c.min) : 1); };
  const dist = () => { const [a, b] = [...P.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
  host.addEventListener("pointerdown", e => { if (e.target.closest(".zl,.shut")) return; P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size >= 2) g0 = { d: dist(), z: Z.z }; });
  host.addEventListener("pointermove", e => { if (!P.has(e.pointerId)) return; P.set(e.pointerId, [e.clientX, e.clientY]); if (g0 && P.size >= 2) Z.set(g0.z * dist() / g0.d); });
  const up = e => { P.delete(e.pointerId); if (P.size < 2) g0 = null; }; host.addEventListener("pointerup", up); host.addEventListener("pointercancel", up);
  host.addEventListener("wheel", e => { if (!e.ctrlKey) return; e.preventDefault(); Z.set(Z.z * (e.deltaY < 0 ? 1.1 : 0.9)); }, { passive: false });
  return Z; }

// take a photo: grab the frame (what you see when zoomed), make a thumbnail, queue the upload; the button is ready again at once
function snap() { const v = $("#v"); if (!stream || v.readyState < 2) return; const vw = v.videoWidth, vh = v.videoHeight, r = Z.rect(vw, vh), k = Math.min(1, 2400 / Math.max(r.w, r.h));
  const c = document.createElement("canvas"); c.width = Math.round(r.w * k); c.height = Math.round(r.h * k); c.getContext("2d").drawImage(v, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  let q = 0.88, data = c.toDataURL("image/jpeg", q); while (data.length > 2.9e6 && q > 0.5) { q -= 0.1; data = c.toDataURL("image/jpeg", q); }
  PTS_CAP.last = { w: c.width, h: c.height, pw: v.clientWidth, ph: v.clientHeight, vw, vh };   // t788 test hook
  const f = $("#flash"); f.style.opacity = ".7"; setTimeout(() => f.style.opacity = "0", 120);
  const vf = Z.view(vw, vh, r), vt = vf ? "v" + vf.map(x => Math.round(x * 1000).toString(36).padStart(2, "0")).join("") : "";   // t781: viewfinder crop rides in the name
  const n = NEXT++, it = { n, sid: SID, name: `${SID}_${stamp(new Date())}-${Math.random().toString(36).slice(2, 8)}${vt}.jpg`, data, st: "up" }; UQ.push(it); PTS_CAP.shots++; PTS_CAP.items.push({ n, name: it.name });
  const t = document.createElement("div"); t.className = "cth up"; t.innerHTML = `<img alt="Photo ${n}"><b title="Uploading">↑</b>`; t.querySelector("img").src = data; it.el = t; $("#strip").prepend(t); $("#strip").scrollLeft = 0;
  pump(); }
async function pump() { if (UBUSY) return; UBUSY = true;
  try { for (let it; (it = UQ.find(x => x.st === "up"));) { let ok = false;
    for (let a = 0; a < 4 && !ok; a++) { try { const j = await api(`session/${encodeURIComponent(it.sid)}/photo`, { name: it.name, image: it.data, src: "phone", by: DEV });
        if (j._status === 401) { it.st = "err"; mark(it, "!", "Signed out"); $("#cst").innerHTML = `<span class="err2">You are signed out. Sign in again, then retake the photo.</span>`; return; }
        if (j.ok || j.name) { ok = true; it.server = j.name || it.name; } else if (j._status >= 400 && j._status < 500) break; } catch (e) {} if (!ok) await new Promise(r => setTimeout(r, 800 * (a + 1))); }
    it.st = ok ? "ok" : "err"; it.data = null; ok ? (PTS_CAP.up++, mark(it, "…", "Saved · finding parts")) : (PTS_CAP.fail++, mark(it, "!", "Upload failed")); status0(); } }
  finally { UBUSY = false; } }
const mark = (it, s, title) => { const b = it.el.querySelector("b"); b.textContent = s; b.title = title; it.el.className = "cth " + (s === "✓" ? "done" : s === "!" ? "err" : s === "…" ? "" : "up"); };
const status0 = () => { const up = UQ.filter(x => x.st === "up").length, mine = UQ.filter(x => x.sid === SID && !x.gone), ok = mine.filter(x => x.st === "ok").length, done = mine.filter(x => x.done).length;
  const n = SRV && SRV.sid === SID ? SRV.n : ok, f = SRV && SRV.sid === SID ? SRV.done : done;   // t788: the counter mirrors the server's photo list for this session
  $("#cst").textContent = `${n} photo${n === 1 ? "" : "s"} in session${up ? ` · ${up} uploading` : ""}${n ? ` · parts found in ${f}` : ""}`; PTS_CAP.count = n; PTS_CAP.strip = document.querySelectorAll("#strip .cth").length; };
// t788: reconcile the strip with the server list: photos deleted on the computer leave the strip; uploads not yet confirmed stay
let SRV = null;
let SYNC_BUSY = false;   // t804: photo-list polls never overlap
async function sync() { if (!SID || SYNC_BUSY || document.visibilityState !== "visible") return; SYNC_BUSY = true; try { await sync1(); } finally { SYNC_BUSY = false; } }
async function sync1() { const sid = SID, j = await api(`session/${encodeURIComponent(sid)}/photos`).catch(() => ({})); if (!j.photos || sid !== SID) return;
  const by = Object.fromEntries(j.photos.map(p => [p.name, p])); SRV = { sid, n: j.photos.length, done: j.photos.filter(p => p.done).length };
  for (const it of UQ) { if (it.st !== "ok" || it.gone) continue; const p = by[it.server || it.name];
    if (it.sid !== SID) { it.gone = true; it.el?.remove(); continue; }
    if (!p) { it.gone = true; it.el?.remove(); PTS_CAP.removed = (PTS_CAP.removed || 0) + 1; } else if (p.done && !it.done) { it.done = true; mark(it, "✓", "Parts found"); } }
  PTS_CAP.done = UQ.filter(x => x.done && !x.gone).length; status0(); }
async function status() { return sync(); if (!UQ.some(x => x.st === "ok" && !x.done) || document.visibilityState !== "visible") return;
  const j = await api(`session/${encodeURIComponent(SID)}/photos`).catch(() => ({})), by = Object.fromEntries((j.photos || []).map(p => [p.name, p]));
  for (const it of UQ) { const p = by[it.server || it.name]; if (it.st === "ok" && p?.done && !it.done) { it.done = true; mark(it, "✓", "Parts found"); } } PTS_CAP.done = UQ.filter(x => x.done).length; status0(); }
addEventListener("beforeunload", e => { if (UQ.some(x => x.st === "up")) { e.preventDefault(); e.returnValue = ""; } });

if (Q.get("join")) join(Q.get("join")); else if (Q.get("session")) camera(Q.get("session")); else msg("Open a session first, then tap “Add photos”.");

// t786: a phone that joined by the session QR shows "Connected to Session XXXX ✓" in the top bar and tells the computer it is still here
// (one small ping every 10 s while the page is visible; the computer also sees each photo).
function chip(code) { const c = $("#cchip"); if (!c) return; c.textContent = `Connected to Session ${code} ✓`; c.hidden = false; $("#ccode").hidden = true; PTS_CAP.chip = c.textContent; }
function ping(sid) { let j = null; try { j = sessionStorage.getItem("pts2-joined"); } catch (e) {} if (j !== sid) return;
  const go = async () => { if (document.visibilityState !== "visible") return; const r = await api(`session/${encodeURIComponent(sid)}/presence`, { dev: DEV }).catch(() => ({})); PTS_CAP.ping = (PTS_CAP.ping || 0) + (r.ok ? 1 : 0); if (r.ok) chip(sid.slice(-4));
    if (r.move && r.move.session && r.move.session !== sid) return moveTo(r.move); sync(); };
  const bye = () => { if (PTS_CAP.moving) return; try { navigator.sendBeacon(`${APP}/api/session/${encodeURIComponent(sid)}/presence`, new Blob([JSON.stringify({ dev: DEV, leave: true })], { type: "application/json" })); PTS_CAP.bye = (PTS_CAP.bye || 0) + 1; } catch (e) {} };   // leave beacon
  const iv = setInterval(go, 10000), vis = () => document.visibilityState === "visible" ? go() : bye(); go(); document.addEventListener("visibilitychange", vis); addEventListener("pagehide", bye);
  PING_STOP = () => { clearInterval(iv); document.removeEventListener("visibilitychange", vis); removeEventListener("pagehide", bye); }; }
// t788: "Move phone here" from the computer: finish uploads into the old session, then switch to the new one (no page reload; camera stays on)
let PING_STOP = null;
async function moveTo(m) { if (PTS_CAP.moving) return; PTS_CAP.moving = true;
  try { while (UQ.some(x => x.st === "up")) { pump(); await new Promise(r => setTimeout(r, 400)); }
    const old = SID; SID = m.session; try { sessionStorage.setItem("pts2-joined", SID); } catch (e) {} PING_STOP?.();
    history.replaceState(null, "", `${location.pathname}?session=${encodeURIComponent(SID)}&return=session`); $("#back").href = `${APP}/#/s/${SID}`;
    const nm = m.name || "Session " + SID.slice(-4); $("#cname").textContent = nm; $("#ccode").textContent = SID.slice(-4); document.title = "Paid to Sort · " + nm; chip(SID.slice(-4));
    procSet(`${APP}/#/s/${encodeURIComponent(SID)}`); UQ.filter(x => x.sid === old).forEach(x => { x.gone = true; x.el?.remove(); }); SRV = null; status0();
    PTS_CAP.moved = (PTS_CAP.moved || []).concat([[old, SID]]); ctoast(`Now adding to ${nm}`); } finally { PTS_CAP.moving = false; } ping(SID); }
function ctoast(t) { const d = document.createElement("div"); d.className = "ctoast"; d.setAttribute("role", "status"); d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 3500); }

// t802: "Scan next code": read the next session's QR with this camera (the decoder from core.js, via the hidden app copy) and switch here, same tab
let STAT_IV = null, SCANNING = false;
function scanBtn() { if ($("#scannext")) return; $("#cst").insertAdjacentHTML("afterend", `<button type="button" class="btn wide" id="scannext">🔳 Scan next code</button>`); $("#scannext").onclick = scanNext; }
async function scanNext() { const b = $("#scannext"); if (SCANNING) { SCANNING = false; return; } const v = $("#v"); if (!stream) return;
  let dec = null; for (let i = 0; i < 50 && !dec; i++) { const w = $("#proc").contentWindow; if (w && typeof w.qrDecoder === "function") dec = await w.qrDecoder().catch(() => null); else await new Promise(r => setTimeout(r, 200)); }
  if (!dec) { ctoast("The code reader is not ready yet. Try again."); return; }
  SCANNING = true; b.textContent = "✕ Stop scanning"; $("#cst").textContent = "Point the camera at the next session’s code…"; PTS_CAP.scan = "on"; const t0 = Date.now();
  try { while (SCANNING && stream && Date.now() - t0 < 30000) { let r = null; try { r = await dec(v); } catch (e) {}
      const m = r && String(r).match(/[?&]join=([^&#\s]+)/); if (m) { navigator.vibrate?.(60); SCANNING = false; return await joinScanned(decodeURIComponent(m[1])); }
      if (r) $("#cst").textContent = "That is not a Paid to Sort session code. Keep looking…"; await new Promise(r => setTimeout(r, 150)); } }
  finally { SCANNING = false; b.textContent = "🔳 Scan next code"; if (PTS_CAP.scan === "on") { PTS_CAP.scan = "off"; status0(); } } }
async function joinScanned(t) { const j = await api("join", { t, dev: DEV }); PTS_CAP.scan = "read";
  if (!j.ok) { ctoast(j.error || "Could not open that session."); status0(); return; }
  if (!j.open) { ctoast("That session is finished."); status0(); return; }
  if (j.session === SID) { ctoast("Already adding to this session."); status0(); return; }
  const s = await api("session/" + encodeURIComponent(j.session)); try { sessionStorage.setItem("pts2-joined", SID); } catch (e) {}
  await moveTo({ session: j.session, name: s.s?.name }); claimTab(); }
// t802: only the newest capture tab keeps the camera: a newer tab tells older ones (BroadcastChannel, localStorage as fallback) to stop
const TAB = Math.random().toString(36).slice(2, 10); let BC = null, RETIRED = false;
function claimTab() { const m = { tab: TAB, sid: SID, at: Date.now() }; try { BC = BC || new BroadcastChannel("pts2-capture"); BC.onmessage = e => hear(e.data); BC.postMessage(m); } catch (e) {}
  try { localStorage.setItem("pts2-capture-tab", JSON.stringify(m)); } catch (e) {} }
addEventListener("storage", e => { if (e.key === "pts2-capture-tab" && e.newValue) try { hear(JSON.parse(e.newValue)); } catch (x) {} });
function hear(m) { if (!m || m.tab === TAB || RETIRED || !SID) return; RETIRED = true; SCANNING = false;
  stream?.getTracks().forEach(t => t.stop()); stream = null; PING_STOP?.(); PING_STOP = null; clearInterval(STAT_IV); try { BC?.close(); } catch (e) {} procSet("about:blank");
  $("#ccode").hidden = true; $("#cchip").hidden = true; msg("This session moved to your newer tab. You can close this one."); PTS_CAP.retired = true; }
