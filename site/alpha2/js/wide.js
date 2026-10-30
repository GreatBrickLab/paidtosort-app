// t782: the screen layout, one small JSON object ({v:1, split}), kept in this browser (per user) and, when the server has the table, with the account
// so it follows the sorter to any computer (server copy wins). Ready for more keys later (photo position, card size).
const LAYOUT_DEF = { v: 2, split: 0.55 }, LK = () => "pts2-layout-" + ((typeof ME !== "undefined" && ME && ((ME.user && (ME.user.id || ME.user.username)) || ME.id || ME.username)) || "anon");
const layoutFix = L => { const old = !(L && L.v === 2), o = { ...LAYOUT_DEF, ...(L && typeof L === "object" ? L : {}), v: 2 }; if (old) o.split = LAYOUT_DEF.split;   /* t809-18: layouts saved before v2 start at the new 55% photo column */ o.split = Math.max(0.25, Math.min(0.65, +o.split || LAYOUT_DEF.split)); return o; };
let LAYOUT = null; const applyLayout = L => { LAYOUT = layoutFix(L); document.documentElement.style.setProperty("--split", (LAYOUT.split * 100).toFixed(2) + "%"); window.PTS_LAYOUT = { ...LAYOUT }; };
const layoutLocal = () => { try { return JSON.parse(localStorage.getItem(LK()) || "null"); } catch (e) { return null; } };
function loadLayout() { return (window.PTS_LAYOUT_P = loadLayout0()); }
async function loadLayout0() { const loc = layoutLocal(); applyLayout(loc); let src = "local";
  try { const r = await fetch("/alpha2/api/layout", { credentials: "same-origin", cache: "no-store" });
    if (r.ok) { const j = await r.json(); if (j.layout) { applyLayout(j.layout); try { localStorage.setItem(LK(), JSON.stringify(LAYOUT)); } catch (e) {} src = "server"; } else if (j.defaults && loc) { await saveLayout(loc, true); src = "local→server"; } }   /* t804: 200 + defaults = nothing saved yet */
    else if (r.status === 404 && loc) { await saveLayout(loc, true); src = "local→server"; } } catch (e) {}
  window.PTS_LAYOUT_SRC = src; return LAYOUT; }
async function saveLayout(L, quiet) { applyLayout(L); try { localStorage.setItem(LK(), JSON.stringify(LAYOUT)); } catch (e) {}
  try { const r = await fetch("/alpha2/api/layout", { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(LAYOUT) }); window.PTS_LAYOUT_PUT = r.status; } catch (e) {} return LAYOUT; }
async function resetLayout() { try { localStorage.removeItem(LK()); } catch (e) {} applyLayout(null); try { await fetch("/alpha2/api/layout", { method: "DELETE", credentials: "same-origin" }); } catch (e) {} toast("Layout reset"); }
// the divider between the photo side and the cards side: drag (pointer) or ←/→ keys; saved when let go
function wireDivider() { const d = $(".sdiv"), g = $(".sgrid"); if (!d || !g || d.dataset.w) return; d.dataset.w = 1; let on = false;
  const set = x => { const r = g.getBoundingClientRect(); applyLayout({ ...LAYOUT, split: (x - r.left) / r.width }); d.setAttribute("aria-valuenow", Math.round(LAYOUT.split * 100)); };
  d.addEventListener("pointerdown", e => { on = true; d.setPointerCapture(e.pointerId); d.classList.add("drag"); document.body.classList.add("resizing"); e.preventDefault(); });
  d.addEventListener("pointermove", e => { if (on) set(e.clientX); });
  const end = () => { if (!on) return; on = false; d.classList.remove("drag"); document.body.classList.remove("resizing"); saveLayout(LAYOUT); }; d.addEventListener("pointerup", end); d.addEventListener("pointercancel", end);
  d.addEventListener("keydown", e => { const k = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key]; if (!k) return; e.preventDefault(); applyLayout({ ...LAYOUT, split: LAYOUT.split + k }); d.setAttribute("aria-valuenow", Math.round(LAYOUT.split * 100)); clearTimeout(d._t); d._t = setTimeout(() => saveLayout(LAYOUT), 400); });
  d.setAttribute("aria-valuenow", Math.round((LAYOUT || LAYOUT_DEF).split * 100)); }
applyLayout(layoutLocal());
// Wide screens (min-width 1000px): the session's photos in the left column, each with its boxes. The active photo is the drawing surface:
// drag (12 px or more) draws a box -> a new card; click a box to highlight it and its card; Esc / empty click deselects;
// "✕ Delete box" or Delete/Backspace removes the box and its card; "↶ Undo" or Ctrl/Cmd+Z undoes your drawn boxes; photo shows fitted (Fit re-fits).
const TH = 96, PULLED = {}; const WP = (() => { const WIDE = matchMedia("(min-width:1000px)"), ST = { act: null, zoom: {}, sel: null }; let sid = null, gen = 0, P = [];
  const pend = id => document.querySelector(`.pcard[data-id="${id}"]:not(.going):not(.dropping)`), gone = id => !!(window.PTS_DROPS && PTS_DROPS.has(+id));   // t798: a card on its way to lots counts as done
  // t788: the photo the user picked stays in the big view (kept by photo id, per session) until they pick another; until then it follows the newest
  const PK = () => "pts2-pick-" + sid, pick = () => { try { return sessionStorage.getItem(PK()); } catch (e) { return null; } }, setPick = pid => { try { sessionStorage.setItem(PK(), pid); } catch (e) {} };
  const UK = () => "pts2-undo-" + sid, undoList = () => { try { return JSON.parse(localStorage.getItem(UK()) || "[]"); } catch (e) { return []; } }, undoSave = l => { try { localStorage.setItem(UK(), JSON.stringify(l.slice(-50))); } catch (e) {} };
  const nums = () => { const N = CNUM.of([...$$(".pcard").map(c => c.dataset.id), ...P.flatMap(p => (p.maps || []).map(m => m.card))]);   // t794: permanent numbers
    if (WIDE.matches) $$(".pcard .pno").forEach(b => { const n = N[b.closest(".pcard").dataset.id]; if (n) { b.textContent = n; b.hidden = false; } }); return N; };
  const HINTED = () => localStorage.getItem("pts2-hint-done") === "1", hinted = () => { localStorage.setItem("pts2-hint-done", "1"); $$(".wpcap").forEach(x => x.remove()); };   // t788: hint shown until the first box edit
  let EH = +(localStorage.getItem("pts2-editor-h") || 0) || Math.max(420, Math.round(innerHeight * 0.75));   // t788: photo height cap (drag the corner handle; remembered)
  async function init(s) { sid = s; const my = ++gen, col = $(".scol1"); if (!col) return; $("#wph")?.remove();
    (col.querySelector(".card.upload") ? col.querySelector(".card.upload").insertAdjacentHTML("afterend", `<div id="wph" class="wph"></div>`) : col.insertAdjacentHTML("afterbegin", `<div id="wph" class="wph"></div>`)); /* t788: slim phone bar, then the editor */ const host = $("#wph"); P = []; window.PTS_WP = { photos: 0, ready: false };
    // t808: the boxes live in this browser's store; photos processed on another device (or a cleared/reloaded browser that missed the hand-off) had none here,
    // so the large photo showed "0 boxes" and every card fell outside its photo. Pull this session's boxes from the server on open (at most every 15 s).
    // t808D: also pull again as soon as a photo shows up on this device that was not pulled yet (a fresh browser fetches the photos after this screen first opens).
    { const n2p = {}; for (const pid of SPH.list(s)) { const n = window.PNAME && PNAME.get(pid); if (n && n[0] === s) n2p[n[1]] = pid; }
      for (const [n, pid] of Object.entries(RPH_MAP(s))) if (pid !== "local" && !n2p[n]) n2p[n] = pid;
      const R = PULLED[s] = PULLED[s] || { t: 0, names: new Set() }, fresh = Object.keys(n2p).some(n => !R.names.has(n));
      if (Object.keys(n2p).length && (fresh || Date.now() - R.t > 15000)) { R.t = Date.now(); Object.keys(n2p).forEach(n => R.names.add(n)); await ZSYNC.flush().catch(() => {}); window.PTS_PULL = await ZSYNC.pull(s, n2p).catch(() => -1); if (my !== gen) return; } }
    for (const pid of [...new Set(SPH.list(sid))]) { const ph = await ZM.photo(pid).catch(() => null); if (my !== gen) return; if (!ph) continue;
      const maps = await ZM.byPhoto(pid).catch(() => []); if (my !== gen) return; if (window.RPH_GONE?.has(pid) || window.PTS_DELQ?.has(pid)) continue;   // t788: deleted elsewhere / delete pending (Undo)
      const fromSrv = Object.values(RPH_MAP(sid)).includes(pid);   // t788: every photo in the session's server list shows, boxes or not (was: only ones that arrived while this page was open)
      if (!maps.length && !fromSrv && !(window.RPH_SHOW && RPH_SHOW.has(pid)) && String(pid) !== pick()) continue;   // v26: photos from the phone show even with no boxes yet
      const im = await createImageBitmap(new Blob([ph.buf], { type: ph.type })); if (my !== gen) return; P.push({ pid, im, maps, V: viewOf(pid, im, maps) }); }
    if (!P.length) { host.remove(); PTS_WP.ready = true; return; }
    /* t800: "none open" remembered for this session */ if (pick() === "none") ST.act = null; else { const pk = pick(), hit = pk && P.find(p => String(p.pid) === pk); ST.act = hit ? hit.pid : !pk || !P.some(p => p.pid === ST.act) ? P[P.length - 1].pid : ST.act; }   // t788 (was: kept only while present, else newest)
    const NEW = new Set(P.filter(p => window.RPH_NEW && RPH_NEW.has(p.pid)).map(p => p.pid));    host.innerHTML = `<div class="small muted wphead">Your photos · ${P.length} </div><div class="wpcol" role="listbox" aria-label="Your photos">${P.map((p, i) => `<button type="button" class="wpth" role="option" data-pid="${p.pid}" aria-selected="false" title="Photo ${i + 1}"><img alt="" src="${thumbL(p)}"><span>Photo ${i + 1}</span>${NEW.has(p.pid) ? '<i class="wpnew">new</i>' : ""}</button>`).join("")}</div><div class="wpbig">` + P.map((p, i) => `<div class="card wpp${window.RPH_NEW && RPH_NEW.delete(p.pid) ? " fadein" : ""}" data-pid="${p.pid}"><div class="phead small"><span><b>Photo ${i + 1}</b><span class="wpn"> · ${((n) => !n && window.PTS_FINDING?.has(p.pid) ? "Finding parts…" : n + (n === 1 ? " box" : " boxes"))(p.maps.reduce((a, m) => a + m.boxes.length, 0))}</span></span></div>
      <div class="wpwrap"><div class="wpst"><canvas></canvas></div>
      <div class="wphint" role="status" hidden>${BOXED.HINT}</div><div class="wprsz" title="Drag to resize the photo" aria-hidden="true"></div></div>${HINTED() ? "" : '<p class="wpcap small muted">Drag to draw a box · Click a box to highlight it · Drag a highlighted box to move it, or its corner to resize · Delete removes · Ctrl+Z undoes</p>'}</div>`).join("") + "</div>";
    const _wc = host.querySelector(".wpcoll"); if (_wc) _wc.onclick = () => { setPick("none"); saveOpen(new Set()); activate(null, false, false); };   /* t800 */
    host.querySelectorAll(".wpth").forEach(b => b.onclick = () => { const pid = P.find(p => String(p.pid) === b.dataset.pid)?.pid; if (pid != null && pid === ST.act) { const O = openSet(); O.delete(String(pid)); saveOpen(O); setPick("none"); activate(null, false, false); return; } activate(pid, true); });   // t808-6: second click closes
    P.forEach(p => wire(p, host.querySelector(`.wpp[data-pid="${p.pid}"]`)));
    $$(".pcard").forEach(c => { const id = +c.dataset.id;   // t781: click selects the card in place (no scroll); click again / Esc unselects; hover focuses its box
      c.addEventListener("click", e => { if (!WIDE.matches || e.target.closest("button,input,.pcrop,.chip,a,select,textarea,label,summary,dialog")) return; if (ST.sel && ST.sel.card === id) { select(null); P.forEach(unzoom); return; } focusCard(id); });
      c.addEventListener("mouseenter", () => { if (!WIDE.matches) return; ST.hov = id; const p = P.find(x => x.pid === ST.act); if (p) draw(p); });
      c.addEventListener("mouseleave", () => { if (ST.hov !== id) return; ST.hov = null; const p = P.find(x => x.pid === ST.act); if (p) draw(p); }); });
    activate(ST.act, false, false); group(false); PTS_WP.photos = P.length; PTS_WP.ready = true; }
  // t781: the photo shows what the phone's viewfinder showed: the crop saved in the photo's name ("v" + x,y,w,h in 1/1000), else a centred square;
  // widened (never cut) so every box stays inside. Stored images are not changed.
  function viewOf(pid, im, maps) { const W0 = im.width, H0 = im.height, n = (window.PNAME && PNAME.get(pid) || [])[1] || ""; let m = n.match(/v([0-9a-z]{8})\.jpg$/), x, y, w, h;
    if (m) { const f = [0, 2, 4, 6].map(i => parseInt(m[1].slice(i, i + 2), 36) / 1000); x = f[0] * W0; y = f[1] * H0; w = f[2] * W0; h = f[3] * H0; if (!(w > 8 && h > 8)) m = null; }
    if (!m) { const s = Math.min(W0, H0); x = (W0 - s) / 2; y = (H0 - s) / 2; w = h = s; }
    let x1 = x + w, y1 = y + h; maps.forEach(mm => mm.boxes.forEach(b => { x = Math.min(x, b[0]); y = Math.min(y, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }));
    x = Math.max(0, x); y = Math.max(0, y); x1 = Math.min(W0, x1); y1 = Math.min(H0, y1); return { x, y, w: x1 - x, h: y1 - y, saved: !!m }; }
  // t782: Check cards grouped by photo: the active photo's cards open, every other photo's cards folded into one row ("Photo 2 · 5 cards to check ▸")
  const thumbL = p => { if (p.tl) return p.tl; const c = document.createElement("canvas"), V = p.V, k = 176 / Math.max(V.w, V.h); c.width = Math.max(1, Math.round(V.w * k)); c.height = Math.max(1, Math.round(V.h * k)); c.getContext("2d").drawImage(p.im, V.x, V.y, V.w, V.h, 0, 0, c.width, c.height); return (p.tl = c.toDataURL("image/jpeg", 0.75)); };   // t788: column thumbs
  const thumb = p => { if (p.th) return p.th; const c = document.createElement("canvas"), V = p.V, k = 40 / Math.max(V.w, V.h); c.width = Math.max(1, Math.round(V.w * k)); c.height = Math.max(1, Math.round(V.h * k)); c.getContext("2d").drawImage(p.im, V.x, V.y, V.w, V.h, 0, 0, c.width, c.height); return (p.th = c.toDataURL("image/jpeg", 0.7)); };
  const OK = () => "pts2-open-" + sid, openSet = () => { try { const v = JSON.parse(localStorage.getItem(OK()) || "null"); if (Array.isArray(v)) return new Set(v.map(String)); } catch (e) {} return new Set(ST.act != null ? [String(ST.act)] : []); },
    saveOpen = O => { try { localStorage.setItem(OK(), JSON.stringify([...O])); } catch (e) {} const cb = $(".wpcoll"); if (cb) cb.hidden = !O.size && ST.act == null; };
  // t808: one delegated listener, so sections added later (photos from the phone) toggle too; buttons give Enter/Space for free
  // t808-6: works at every width; the header stays put under the finger (scroll anchored); closing slides the cards up before they hide; a second click on the same row closes it
  let TOGB = 0; document.addEventListener("click", e => { if (e.target.closest && e.target.closest("#cards .phok")) return; const b = e.target.closest && e.target.closest("#cards .phgrp"); if (!b || !P.length) return; e.stopPropagation(); e.preventDefault(); if (TOGB) return;
    const O = openSet(), k = b.dataset.pid, closing = O.has(k), y0 = b.getBoundingClientRect().top, sec = b.closest(".phsec"), body = sec && sec.querySelector(".phbody"), red = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fin = () => { closing ? O.delete(k) : O.add(k); saveOpen(O); group(true); const nb = document.querySelector(`#cards .phgrp[data-pid="${k}"]`); if (nb) { nb.focus({ preventScroll: true }); const d = nb.getBoundingClientRect().top - y0; if (Math.abs(d) > 1) scrollTo({ top: scrollY + d, behavior: "instant" }); } TOGB = 0; window.PTS_TOG = (window.PTS_TOG || 0) + 1; if (!closing && k !== "other" && matchMedia("(max-width:999px)").matches) (typeof PH !== "undefined") && PH.show(k); };   // t817: phone: opening a photo's row shows that photo on top, like tapping one of its cards
    if (closing && body && !red && body.offsetHeight) { TOGB = 1; body.style.overflow = "hidden"; body.animate([{ height: body.offsetHeight + "px", opacity: 1 }, { height: "0px", opacity: 0 }], { duration: 240, easing: "ease-in-out" }).finished.then(() => { body.style.height = "0px"; fin(); }, fin); } else fin(); }, true);
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("#cards .phok"); if (!b) return; e.stopPropagation(); e.preventDefault(); const k = b.dataset.pid, ids = new Set();
    P.forEach(p => { if (k === "other" ? false : String(p.pid) === k) p.maps.forEach(m => ids.add(m.card)); }); const own = id => P.some(p => p.maps.some(m => m.card === id));
    const els = $$("#cards .pcard:not(.going):not(.dropping)").filter(c => k === "other" ? !own(+c.dataset.id) : ids.has(+c.dataset.id)); b.disabled = true; window.PTS_APPROVE?.(els); }, true);
  function group(anim) { const box = $("#cards"); if (!box) return; const pcs = $$("#cards .pcard"), h0 = box.offsetHeight, was = new Set(pcs.filter(c => !c.classList.contains("pcol")).map(c => c.dataset.id)); $$("#cards .pcard").forEach(c => box.appendChild(c)); box.querySelectorAll(".phsec,.phgrp").forEach(x => x.remove());
    // t798: finished photos (at least one card, none left to check) drop to the bottom of the thumbnail column, smaller and dimmed; never hidden
    $$(".wpth").forEach(b => { const p = P.find(x => String(x.pid) === b.dataset.pid), fin = !!p && p.maps.length > 0 && p.maps.every(m => !pend(m.card)); b.classList.toggle("fin", fin);
      if (fin && !b.querySelector(".wpdone")) b.insertAdjacentHTML("beforeend", '<i class="wpdone">✓ done</i>'); else if (!fin) b.querySelector(".wpdone")?.remove(); });
    if (P.length < 1) { pcs.forEach(c => c.classList.remove("pcol")); window.PTS_GRP = { rows: 0 }; window.PTS_LEFT?.(); return; }
    // t808: the Check side mirrors the left column: one section per photo in the same order (open photos first, finished ones at the bottom, like the thumbnails),
    // same photo numbers; the header bar toggles its section open/closed (OPEN set, remembered per session; Collapse all empties it)
    const fin = p => p.maps.length > 0 && p.maps.every(m => !pend(m.card)), ord = [...P.filter(p => !fin(p)), ...P.filter(fin)], O = openSet(), owner = id => P.find(p => p.maps.some(m => m.card === id)), cnt = {};
    pcs.forEach(c => { const o = owner(+c.dataset.id); if (o && !c.classList.contains("going") && !c.classList.contains("dropping")) cnt[o.pid] = (cnt[o.pid] || 0) + 1; });
    // t808-6: each photo is one connected panel: header row (toggle + "Approve N" for this photo only) joined to its card grid
    const sec = (k, op, fn, head, n, label) => { box.insertAdjacentHTML("beforeend", `<div class="phsec${op ? " open" : ""}${fn ? " fin" : ""}" data-pid="${k}"><div class="phrow"><button type="button" class="phgrp${op ? " open" : ""}${fn ? " fin" : ""}" data-pid="${k}" aria-expanded="${op}" aria-label="${label}: ${op ? "hide" : "show"} its cards">${head}<i aria-hidden="true">${op ? "▾" : "▸"}</i></button>${n ? `<button type="button" class="btn gold phok" data-pid="${k}" aria-label="Approve the ${n} card${n === 1 ? "" : "s"} from ${label}">✓ Approve ${n}</button>` : ""}</div><div class="phbody"></div></div>`); return box.lastElementChild.querySelector(".phbody"); };
    ord.forEach(p => { const i = P.indexOf(p), op = O.has(String(p.pid)), n = cnt[p.pid] || 0;
      const bd = sec(p.pid, op, fin(p), `<img alt="" src="${thumb(p)}"><span><b>Photo ${i + 1}</b> · ${n ? n + " card" + (n === 1 ? "" : "s") + " to check" : window.PTS_FINDING?.has(p.pid) ? "Finding parts…" : "all checked"}</span>`, n, `Photo ${i + 1}`);
      pcs.filter(c => owner(+c.dataset.id) === p).forEach(c => { bd.appendChild(c); c.classList.toggle("pcol", !op); }); });
    { const orf = pcs.filter(c => !owner(+c.dataset.id)), op = O.has("other"), n = orf.filter(c => !c.classList.contains("going") && !c.classList.contains("dropping")).length;   // t808: cards with no box on any photo get their own section
      if (orf.length) { const bd = sec("other", op, false, `<span><b>Not on a photo</b> · ${n ? n + " card" + (n === 1 ? "" : "s") + " to check" : "all checked"}</span>`, n, "Cards not on a photo"); orf.forEach(c => { bd.appendChild(c); c.classList.toggle("pcol", !op); }); } }
    window.PTS_GRP = { rows: box.querySelectorAll(".phgrp").length, open: pcs.filter(c => !c.classList.contains("pcol")).length, hidden: pcs.filter(c => c.classList.contains("pcol")).length }; window.PTS_LEFT?.();   // t783: Add all + counts follow the open photo
    if (!anim || matchMedia("(prefers-reduced-motion: reduce)").matches) return; const h1 = box.offsetHeight;
    $$("#cards .phsec.open .phbody").forEach(bd => { if (![...bd.children].some(c => !was.has(c.dataset.id))) return; const h = bd.offsetHeight; if (!h) return; bd.style.overflow = "hidden"; bd.animate([{ height: "0px", opacity: 0 }, { height: h + "px", opacity: 1 }], { duration: 260, easing: "ease-in-out" }).finished.finally(() => { bd.style.overflow = ""; }); }); void h0; void h1;
    pcs.forEach(c => { if (!c.classList.contains("pcol") && !was.has(c.dataset.id)) c.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "ease-out" }); }); }
  function wire(p, el) { p.el = el; p.cv = el.querySelector("canvas"); p.st = el.querySelector(".wpst"); 
    // t809-17: glass control groups on the photo's corners (PHCTL): Undo+Fit top-left, Finder ▾ + Re-run top-right, Delete box bottom-left (only with a box selected), Delete photo bottom-right
    const IB = (c, ic, l, x) => `<button type="button" class="phb ${c}" data-l="${l}" aria-label="${l}" title="${l}"${x || ""}>${ic}</button>`;
    p.ctl = PHCTL.mount(el.querySelector(".wpwrap"), () => p.cv, () => p.st, [
      { id: "edit", at: "tl", html: IB("wpundo", "↶", "Undo") + IB("wpfit", "⤢", "Fit") },
      { id: "find", at: "tr", html: IB("wpfind phwide", "⚙ Finder ▾", "Box finder settings", ' aria-haspopup="dialog" aria-expanded="false"') + IB("wprerun", "↻", "Re-run box finder") + `<div class="wppop" role="dialog" aria-label="Box finder" hidden><div class="wpfhost"></div><button type="button" class="btn small ghost wpreset">⟲ Reset controls (move them back)</button></div>` },
      { id: "box", at: "bl", html: IB("wpdel", "✕", "Delete box") },
      { id: "photo", at: "br", html: IB("wpdelph danger", "🗑", "Delete photo") }],
      { key: "wide", onBox: e => { const [x, y] = pt(e); return p.maps.some(m => m.boxes.some(b => x >= b[0] - 6 && x <= b[2] + 6 && y >= b[1] - 30 && y <= b[3] + 6)); } });
    p.ctl.g.box.hidden = true;
    { const pop = el.querySelector(".wppop"), fb = el.querySelector(".wpfind"); const show = v => { pop.hidden = !v; fb.setAttribute("aria-expanded", String(v)); if (v) p.ctl.wake(6000); };
      fb.onclick = e => { e.stopPropagation(); show(pop.hidden); }; pop.addEventListener("click", e => e.stopPropagation());
      document.addEventListener("pointerdown", e => { if (!pop.hidden && !e.target.closest(".wppop,.wpfind,.fcview")) show(false); });
      el.querySelector(".wpreset").onclick = () => { p.ctl.reset(); show(false); }; }
    // t806: Box finder bar in the Finder popover (re-run / compare on this stored photo)
    if (window.PTSFinderUI && typeof rerunFinder === "function") { const tl = el.querySelector(".wpfhost"); if (tl) PTSFinderUI.mount(tl, { canvas: async () => { if (!p.fcv) { const c = document.createElement("canvas"); c.width = p.im.width; c.height = p.im.height; c.getContext("2d").drawImage(p.im, 0, 0); p.fcv = c; } return p.fcv; },
      apply: async prm => { const r = await rerunFinder(sid, p.pid, p.im, prm, t => { const m = el.querySelector(".fmsg"); if (m) m.textContent = t; }); if (r) toast(r, 5000); return r; } }); }

    { const rr = el.querySelector(".wprerun"), fr = el.querySelector(".frun"); if (fr) { rr.onclick = e => { e.stopPropagation(); fr.click(); }; const sync = () => { rr.disabled = fr.disabled; rr.classList.toggle("busy", fr.disabled); rr.setAttribute("aria-busy", String(fr.disabled)); if (fr.disabled) p.ctl.toast("Finding parts…", 60000); else { const fm = el.querySelector(".fmsg"); p.ctl.toast(fm && fm.textContent && !/Finding/.test(fm.textContent) ? fm.textContent : "", 5000); } };
        new MutationObserver(sync).observe(fr, { attributes: true, attributeFilter: ["disabled"] }); } else rr.hidden = true;
      const fm = el.querySelector(".fmsg"); if (fm) new MutationObserver(() => { if (fm.textContent) p.ctl.toast(fm.textContent, 5000); }).observe(fm, { childList: true, characterData: true, subtree: true }); }
    el.querySelector(".wpfit").onclick = () => { unzoom(p); setZoom(p, 1); };
    el.querySelector(".wpdel").onclick = () => delSel(); el.querySelector(".wpdelph").onclick = e => { e.stopPropagation(); askDeletePhoto(p.pid); };
    el.addEventListener("click", e => { if (ST.act !== p.pid && !e.target.closest("button")) activate(p.pid, true); }); el.querySelector(".wpundo").onclick = () => undo();
    let a = null, cur = null, pan = null, pid = null;
    const pt = e => { const q = p.cv.getBoundingClientRect(), V = p.V; return [Math.max(0, Math.min(p.im.width, V.x + (e.clientX - q.left) / q.width * V.w)), Math.max(0, Math.min(p.im.height, V.y + (e.clientY - q.top) / q.height * V.h))]; };
    p.cv.addEventListener("pointerdown", e => { if (!WIDE.matches) return; if (ST.act !== p.pid) { activate(p.pid, true); return; }
      if (e.button === 1 || e.button === 2 || e.shiftKey) { pan = [e.clientX, e.clientY, p.st.scrollLeft, p.st.scrollTop]; } else if (e.button === 0) { a = { x: e.clientX, y: e.clientY, p: pt(e) };
        // t808E: on the highlighted box: drag inside = move it, near a corner = resize it (cards still to check only)
        const sm = ST.sel && p.maps.find(x => x.card === ST.sel.card), sb = sm && sm.boxes[ST.sel.j];
        // t808-16: handles via BOXED: 4 corners + 4 edges resize, the ⟳ knob above the box turns it, the body moves it (works the same for a turned box)
        if (sb && pend(sm.card)) { const q = p.cv.getBoundingClientRect(), u = p.V.w / q.width, a0 = BOXLOG.ang(sm.pid, sb), h = BOXED.hit(sb, a0, a.p, u);
          if (h) a.ed = { m: sm, j: ST.sel.j, b0: sb.slice(), a0, h }; } }
      pid = e.pointerId; try { p.cv.setPointerCapture(pid); } catch (x) {} e.preventDefault(); });
    p.cv.addEventListener("contextmenu", e => { if (WIDE.matches) e.preventDefault(); });
    p.cv.addEventListener("pointermove", e => { if (pid == null && WIDE.matches) { hover(p, e, pt); return; } if (e.pointerId !== pid) return; if (pan) { p.st.scrollLeft = pan[2] - (e.clientX - pan[0]); p.st.scrollTop = pan[3] - (e.clientY - pan[1]); return; }
      if (!a) { hover(p, e, pt); return; } if (!cur && Math.hypot(e.clientX - a.x, e.clientY - a.y) < (a.ed ? 4 : 12)) return; const b = pt(e);
      if (a.ed) { const d = a.ed, r = BOXED.drag(d.h, d.b0, d.a0, a.p, b, p.im.width, p.im.height); cur = r.b; d.an = r.a; d.m.boxes[d.j] = r.b; p.dragAng = { b: r.b, a: r.a }; draw(p); return; } cur = [Math.min(a.p[0], b[0]), Math.min(a.p[1], b[1]), Math.max(a.p[0], b[0]), Math.max(a.p[1], b[1])]; draw(p, cur); });
    const end = async (e, ok) => { if (e.pointerId !== pid) return; pid = null; if (pan) { pan = null; return; } if (!a) return; const r = cur, s0 = a; a = cur = null; p.dragAng = null;
      if (s0.ed) { const d = s0.ed; if (!ok || !r) { d.m.boxes[d.j] = d.b0; if (!r && ok) return clickAt(p, s0.p); return draw(p); }
        const q = p.cv.getBoundingClientRect(), k = q.width / p.V.w; if ((r[2] - r[0]) * k < 12 || (r[3] - r[1]) * k < 12) { d.m.boxes[d.j] = d.b0; msg(p, "Too small."); return draw(p); }
        return moveBox(p, d, r.map(Math.round), d.an); }
      if (!ok) return draw(p); if (!r) return clickAt(p, s0.p);
      const q = p.cv.getBoundingClientRect(), k = q.width / p.V.w; if ((r[2] - r[0]) * k < 12 || (r[3] - r[1]) * k < 12) { msg(p, "Too small – drag a bigger box."); return draw(p); }
      draw(p, r); await addBox(p, r.map(Math.round)); };
    p.cv.addEventListener("pointerup", e => end(e, true)); p.cv.addEventListener("pointercancel", e => end(e, false));
    let rw = 0, rt = 0; new ResizeObserver(en => { const w = Math.round(en[0].contentRect.width); if (w === rw) return; rw = w; clearTimeout(rt); rt = setTimeout(() => size(p), 80); }).observe(el.querySelector(".wpwrap") || p.st); size(p);   // t788: refit only when the panel width really changes
    const hd = el.querySelector(".wprsz"); if (hd) hd.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); const y0 = e.clientY, h0 = p.st.offsetHeight; hd.setPointerCapture(e.pointerId);
      const mv = ev => { EH = Math.max(260, Math.min(Math.round(innerHeight * 1.5), h0 + ev.clientY - y0)); size(p); }, up = () => { hd.removeEventListener("pointermove", mv); localStorage.setItem("pts2-editor-h", String(EH)); };
      hd.addEventListener("pointermove", mv); hd.addEventListener("pointerup", up, { once: true }); hd.addEventListener("pointercancel", up, { once: true }); }); }
  const msg = (p, t) => { if (p.ctl) p.ctl.toast(t); window.PTS_WPMSG = t; };   // t809-17: status shows as a small toast at the top of the photo
  // t782: the active photo + its toolbar fit in the photo column's visible height (between the top bar and the screen bottom); the frame takes the crop's shape (no bars)
  function avail(p) { const c1 = $(".scol1"); if (!c1 || !WIDE.matches) return Math.max(260, Math.round(innerHeight * 0.6)); const top = p.st.getBoundingClientRect().top - c1.getBoundingClientRect().top + c1.scrollTop, th = 0;
    const g = $(".sgrid"), gTop = g ? g.getBoundingClientRect().top + scrollY : 0, vis = Math.min(c1.clientHeight, innerHeight - Math.max(64, gTop) - 12), room = vis - top - th - 22; return Math.max(160, room); }
  // t808-16: the open photo (tools are on the photo now) always fits the visible screen below the sticky header + status bar; "Collapse all" removed
  // t809-17: as big as possible while fully visible: screen height minus the sticky header + top bar, minus where the photo starts inside the photo column, minus the caption line
  function fitH(p) { const hb = $(".top"), sb = $(".stopbar") || $("#sumbar"), top = (hb ? hb.offsetHeight : 48) + (sb && getComputedStyle(sb).position === "sticky" ? sb.offsetHeight + 8 : 0), vh = window.visualViewport ? visualViewport.height : innerHeight, c1 = $(".scol1");
    const off = c1 && WIDE.matches && c1.contains(p.st) ? p.st.getBoundingClientRect().top - c1.getBoundingClientRect().top + c1.scrollTop : 40; return Math.max(200, vh - top - off - 34); }
  function size(p) { const on = p.pid === ST.act, wrap = p.el.querySelector(".wpwrap"), W = on ? (wrap ? wrap.clientWidth : p.st.clientWidth) : TH; if (!W) return; const V = p.V, H = on ? Math.min(WIDE.matches ? EH : avail(p), fitH(p)) : TH, f = Math.min(W / V.w, H / V.h), z = on ? ST.zoom[p.pid] || 1 : 1;
    const bw = on ? Math.round(V.w * f) : TH, bh = on ? Math.round(V.h * f) : TH; p.st.style.height = bh + "px"; p.st.style.width = on ? bw + "px" : ""; p.st.style.margin = on ? "0 auto" : "";
    p.f = f; const cw = Math.round(V.w * f * z), ch = Math.round(V.h * f * z), dpr = devicePixelRatio || 1;
    p.cv.style.width = cw + "px"; p.cv.style.height = ch + "px"; p.cv.style.marginLeft = cw < bw ? Math.round((bw - cw) / 2) + "px" : "0"; p.cv.style.marginTop = ch < bh ? Math.round((bh - ch) / 2) + "px" : "0";
    const s = Math.min(1, cw * dpr / V.w); p.cv.width = Math.max(1, Math.round(V.w * s)); p.cv.height = Math.max(1, Math.round(V.h * s)); draw(p); if (p.ctl) requestAnimationFrame(p.ctl.place); }
  function setZoom(p, z) { const st = p.st, cx = (st.scrollLeft + st.clientWidth / 2) / (st.scrollWidth || 1), cy = (st.scrollTop + st.clientHeight / 2) / (st.scrollHeight || 1);
    ST.zoom[p.pid] = z; size(p); st.scrollLeft = cx * st.scrollWidth - st.clientWidth / 2; st.scrollTop = cy * st.scrollHeight - st.clientHeight / 2; }
  // t808-16: the pointer shows what a drag will do (move / resize / rotate)
  function hover(p, e, pt) { const sm = ST.sel && ST.act === p.pid && p.maps.find(x => x.card === ST.sel.card), sb = sm && sm.boxes[ST.sel.j]; let c = "";
    if (sb && pend(sm.card)) { const q = p.cv.getBoundingClientRect(), u = p.V.w / q.width; c = BOXED.cursor(BOXED.hit(sb, BOXLOG.ang(sm.pid, sb), pt(e), u)); } p.cv.style.cursor = c; }
  const angOf = (p, m, b) => p.dragAng && p.dragAng.b === b ? p.dragAng.a : BOXLOG.ang(m.pid, b);
  function draw(p, cur) { const g = p.cv.getContext("2d"), V = p.V, s = p.cv.width / V.w, N = nums(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(p.im, V.x, V.y, V.w, V.h, 0, 0, p.cv.width, p.cv.height); g.setTransform(s, 0, 0, s, -V.x * s, -V.y * s);
    const lw = 2.5 / (p.cv.getBoundingClientRect().width / V.w || 1), fs = 13 / (p.cv.getBoundingClientRect().width / V.w || 1);
    const fc = p.pid === ST.act ? (ST.hov != null ? ST.hov : ST.sel ? ST.sel.card : null) : null, fb = fc == null ? [] : p.maps.filter(m => m.card === fc).flatMap(m => m.boxes);   // t781: hover / selected card -> its boxes in focus
    if (fb.length) { g.save(); g.beginPath(); g.rect(V.x, V.y, V.w, V.h); fb.forEach(b => g.rect(b[0] - lw * 3, b[1] - lw * 3, b[2] - b[0] + lw * 6, b[3] - b[1] + lw * 6)); g.fillStyle = "rgba(0,0,0,.38)"; g.fill("evenodd"); g.restore(); }
    const hs = []; p.maps.forEach(m => !gone(m.card) && m.boxes.forEach((b, j) => { const hand = !!(m.hand && m.hand[j]), done = !pend(m.card), on = ST.sel && ST.sel.card === m.card && ST.sel.j === j, cardOn = ST.sel && ST.sel.card === m.card;
      const col = done ? "#0E4A4F" : hand ? HAND : "#F2B233"; g.lineWidth = on ? lw * 2 : lw; g.strokeStyle = col; g.setLineDash(hand || done ? [lw * 3, lw * 2] : []); const an = angOf(p, m, b); BOXED.path(g, b, an); g.stroke(); g.setLineDash([]);
      if ((on || cardOn) && !an) { g.strokeStyle = "#fff"; g.lineWidth = lw; g.strokeRect(b[0] - lw * 2, b[1] - lw * 2, b[2] - b[0] + lw * 4, b[3] - b[1] + lw * 4); }
      if (on && !done) hs.push([b, an]);
      const t = done ? "✓" : (hand ? "✏" : "") + (N[m.card] || ""); g.font = `bold ${fs}px system-ui,sans-serif`; const w = g.measureText(t).width + fs * 0.6;
      g.fillStyle = col; g.fillRect(b[0], b[1], w, fs * 1.35); g.fillStyle = done || hand ? "#fff" : "#0E4A4F"; g.textBaseline = "top"; g.fillText(t, b[0] + fs * 0.3, b[1] + fs * 0.18); }));
    fb.forEach(b => { g.strokeStyle = "#00E5FF"; g.lineWidth = lw * 2.2; const m = p.maps.find(x => x.boxes.includes(b)), an = m ? angOf(p, m, b) : 0; if (an) { BOXED.path(g, b, an); g.stroke(); } else g.strokeRect(b[0] - lw * 3, b[1] - lw * 3, b[2] - b[0] + lw * 6, b[3] - b[1] + lw * 6); });
    hs.forEach(([b, an]) => BOXED.handles(g, b, an, lw / 2.5));
    const hn = p.el && p.el.querySelector(".wphint"); if (hn) hn.hidden = !hs.length;
    if (cur) { g.strokeStyle = HAND; g.lineWidth = lw; g.setLineDash([lw * 4, lw * 3]); g.strokeRect(cur[0], cur[1], cur[2] - cur[0], cur[3] - cur[1]); g.setLineDash([]); } }
  function activate(pid, scroll, user = true) { const c1 = $(".scol1"), y0 = scrollY, s0 = c1 ? c1.scrollTop : 0; ST.act = pid; if (user) setPick(pid); if (user && pid != null) { const O = openSet(); O.add(String(pid)); saveOpen(O); } { const cb = $(".wpcoll"); if (cb) cb.hidden = pid == null && !openSet().size; } window.PTS_WP && (PTS_WP.collapsed = pid == null);
    $$(".wpth").forEach(b => { const on = b.dataset.pid === String(pid); b.classList.toggle("sel", on); b.setAttribute("aria-selected", on ? "true" : "false"); if (on && user) { b.querySelector(".wpnew")?.remove(); b.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" }); } }); P.forEach(p => { const on = p.pid === pid; p.el.classList.toggle("act", on); { const tl = p.el.querySelector(".wptools"); if (tl) tl.hidden = !on; } { const h = p.el.querySelector(".wpcap"); if (h) h.hidden = !on; } size(p); }); group(true);
    if (c1) c1.scrollTop = s0; if (Math.abs(scrollY - y0) > 1) scrollTo(0, y0);   // t755: switching photos does not move the page
    const p = P.find(x => x.pid === pid); if (!p) return; if (ST.sel && !p.maps.some(m => m.card === ST.sel.card)) select(null);
    if (scroll) { const c = p.maps.map(m => pend(m.card)).filter(Boolean)[0], r1 = c1 && c1.getBoundingClientRect();   // t780: one eased ~300ms scroll of the photo column and the page together
      glide(c1 ? c1.scrollTop + p.el.getBoundingClientRect().top - r1.top - 4 : null, c ? scrollY + c.getBoundingClientRect().top - (r1 ? r1.top : 64) : null); } window.PTS_WP && (PTS_WP.act = P.indexOf(p) + 1, PTS_WP.actPid = p.pid, PTS_WP.pick = pick()); }
  // t780: smooth scroll: page and photo column move together in one rAF loop (ease-in-out, 300ms); a new glide replaces a running one; reduced motion jumps
  let GL = 0; function glide(colY, pageY) { const c1 = $(".scol1"), id = ++GL, cl = (v, max) => Math.max(0, Math.min(v, max));
    const A = colY == null || !c1 ? null : [c1.scrollTop, cl(colY, c1.scrollHeight - c1.clientHeight)], B = pageY == null ? null : [scrollY, cl(pageY, document.documentElement.scrollHeight - innerHeight)];
    const put = k => { if (A) c1.scrollTop = A[0] + (A[1] - A[0]) * k; if (B) scrollTo({ top: B[0] + (B[1] - B[0]) * k, behavior: "instant" }); };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { put(1); return; }
    const t0 = performance.now(), D = 300, ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const step = now => { if (id !== GL) return; const t = Math.min(1, (now - t0) / D); put(ease(t)); if (t < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  function select(s, scrollCard) { ST.sel = s; $$(".pcard.sel").forEach(c => c.classList.remove("sel")); const c = s && pend(s.card); if (c) { c.classList.add("sel"); if (scrollCard) c.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
    P.forEach(p => { draw(p); const d = p.el.querySelector(".wpdel"), on = !!(s && c && p.maps.some(m => m.card === s.card)); d.disabled = !on; if (p.ctl) p.ctl.g.box.hidden = !on; }); }
  // t808D: smooth zoom on one part's box inside the frame (CSS transform on the canvas, clamped so the photo still fills the frame)
  // t820: the part zoom goes back to the normal photo view after ~4 s with no interaction (pointer, touch, wheel, key restart the wait); smooth unless reduced motion
  let ZT = null; const zArm = p => { clearTimeout(ZT); ZT = setTimeout(() => { ZT = null; if (p.zb) { unzoom(p); window.PTS_AUTOUNZOOM = (window.PTS_AUTOUNZOOM || 0) + 1; } }, 4000); };
  ["pointerdown", "pointermove", "touchstart", "wheel", "keydown"].forEach(t => addEventListener(t, () => { if (!ZT) return; const p = P.find(q => q.zb); if (p) zArm(p); }, { capture: true, passive: true }));
  function unzoom(p) { if (!p || !p.zb) return; p.zb = null; p.cv.style.transform = ""; p.st.classList.remove("wpzoomed"); }
  function zoomTo(p, bx) { P.forEach(q => q !== p && unzoom(q)); const V = p.V, W = p.cv.clientWidth, H = p.cv.clientHeight; if (!W || !H) return;
    const bw = Math.max(1, (bx[2] - bx[0]) / V.w * W), bh = Math.max(1, (bx[3] - bx[1]) / V.h * H), k = Math.max(1.6, Math.min(2.5, 0.55 * Math.min(W / bw, H / bh)));
    const cx = ((bx[0] + bx[2]) / 2 - V.x) / V.w * W, cy = ((bx[1] + bx[3]) / 2 - V.y) / V.h * H, cl = (v, lo) => Math.max(lo, Math.min(0, v));
    const tx = cl(W / 2 - k * cx, W - k * W), ty = cl(H / 2 - k * cy, H - k * H); p.zb = bx; p.st.style.overflow = "hidden"; p.st.classList.add("wpzoomed");
    p.cv.style.transformOrigin = "0 0"; p.cv.style.transition = matchMedia("(prefers-reduced-motion: reduce)").matches ? "none" : "transform .4s ease"; p.cv.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`; window.PTS_ZOOMK = k; zArm(p); }
  function clickAt(p, [x, y]) { if (p.zb) { unzoom(p); window.PTS_UNZOOM = (window.PTS_UNZOOM || 0) + 1; return; }   // t808-6: second click = back to Fit, nothing else
    let best = null, ba = 1e18; p.maps.forEach(m => m.boxes.forEach((b, j) => { const ar = (b[2] - b[0]) * (b[3] - b[1]); if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && ar < ba) { best = { card: m.card, j }; ba = ar; } }));
    select(best, false);   /* t808-6: no scroll to the card (that page jump read as "moving to another photo"); t808D: no zoom overlay; a click on the photo resets the part zoom and selects that box's card */ msg(p, best && !pend(best.card) ? "That card is already in your lot list." : ""); }
  // t781: select a card with no page or column scroll; another photo switches in place; a gentle zoom on the part
  function focusCard(id) { const has = x => x.maps.some(m => m.card === id), p = P.find(x => x.pid === ST.act && has(x)) || P.find(has); if (!p) return;
    const y0 = scrollY, c1 = $(".scol1"), s0 = c1 ? c1.scrollTop : 0; GL++; if (ST.act !== p.pid) activate(p.pid, false); select({ card: id, j: 0 }, false); if (c1) c1.scrollTop = s0; if (Math.abs(scrollY - y0) > 1) scrollTo({ top: y0, behavior: "instant" });
    { const r = p.st.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) p.st.scrollIntoView({ behavior: "smooth", block: "nearest" }); }   // t808C: bring the large photo into view
    const bs = p.maps.filter(m => m.card === id).flatMap(m => m.boxes); if (!bs.length) return; const bx = [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))], V = p.V;
    const ox = ((bx[0] + bx[2]) / 2 - V.x) / V.w * 100, oy = ((bx[1] + bx[3]) / 2 - V.y) / V.h * 100; p.cv.style.transformOrigin = `${ox}% ${oy}%`;
    zoomTo(p, bx);   // t808D: stay zoomed in on this part (another card, a click on the photo, or Fit resets)
    window.PTS_FOCUS = (window.PTS_FOCUS || 0) + 1; }
  function selectCard(id, scroll) { const p = P.find(x => x.pid === ST.act && x.maps.some(m => m.card === id)) || P.find(x => x.maps.some(m => m.card === id)); if (!p) return; if (ST.act !== p.pid) activate(p.pid, false); select({ card: id, j: 0 }, false);
    if (scroll) p.el.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
  // t824: add / delete box no longer jumps the page: route(true) keeps the scroll (route() scrolled to the top), the page and the photo keep their height
  // while the view rebuilds, and a still copy of the photo covers the rebuild until the new photo is drawn; then scroll is put back exactly
  const refresh = async () => { const y = scrollY, c1 = $(".scol1"), cs = c1?.scrollTop || 0, M = $("#main"), wph = $("#wph"), wh = wph?.offsetHeight || 0;
    const back = () => { if (Math.abs(scrollY - y) > 1) scrollTo({ left: 0, top: y, behavior: "instant" }); const c2 = $(".scol1"); if (c2 && c2.scrollTop !== cs) c2.scrollTop = cs; };
    const keep = new Map(P.map(p => [String(p.pid), { V: { ...p.V }, zb: p.zb, tf: p.cv?.style.transform || "", to: p.cv?.style.transformOrigin || "", sl: p.st?.scrollLeft || 0, sp: p.st?.scrollTop || 0 }]));
    let ov = null; const cv = [...document.querySelectorAll(".wpp canvas")].find(c => c.offsetWidth && c.offsetHeight), op = cv?.offsetParent;
    if (cv && op) try { const r = op.getBoundingClientRect(), k = document.createElement("canvas"); k.width = cv.width; k.height = cv.height; k.getContext("2d").drawImage(cv, 0, 0);
      Object.assign(k.style, { position: "absolute", left: cv.offsetLeft - op.scrollLeft + "px", top: cv.offsetTop - op.scrollTop + "px", width: cv.offsetWidth + "px", height: cv.offsetHeight + "px", transform: cv.style.transform, transformOrigin: getComputedStyle(cv).transformOrigin, borderRadius: getComputedStyle(cv).borderRadius });
      ov = document.createElement("div"); ov.className = "wpfreeze"; ov.setAttribute("aria-hidden", "true"); ov.append(k);
      Object.assign(ov.style, { position: "fixed", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", overflow: "hidden", zIndex: 30, pointerEvents: "none", background: getComputedStyle(op).backgroundColor }); document.body.append(ov); } catch (e) { ov = null; }
    if (M) M.style.minHeight = M.offsetHeight + "px";
    // t824: blocks above / around the photo (session bar, phone bar, …) keep their height until the rebuild is done, so the photo does not hop
    const kids = () => M ? [...M.querySelectorAll(".stopbar, .qrpanel, .scol1 > *:not(#wph)")] : [], sig = e => e.tagName + "." + (e.classList[0] || e.id);
    const hs = {}; kids().forEach(e => (hs[sig(e)] = hs[sig(e)] || []).push(e.offsetHeight)); let locked = [];
    try { await route(true); const seen = {}; kids().forEach(e => { const k = sig(e), i = seen[k] = (seen[k] || 0) + 1, h = hs[k]?.[i - 1]; if (h && h > e.offsetHeight) { e.style.minHeight = h + "px"; locked.push(e); } });
      back(); const w2 = $("#wph"); if (w2 && wh) w2.style.minHeight = wh + "px";
      await new Promise(r => { const t = setInterval(() => { back(); if (window.PTS_WP?.ready) { clearInterval(t); r(); } }, 30); setTimeout(() => { clearInterval(t); r(); }, 8000); });
      P.forEach(p => { const o = keep.get(String(p.pid)); if (!o) return; Object.assign(p.V, o.V); draw(p); if (o.zb && p.cv) { p.zb = o.zb; p.cv.style.transformOrigin = o.to; p.cv.style.transform = o.tf; p.st?.classList.add("wpzoomed"); zArm(p); } if (p.st) { p.st.scrollLeft = o.sl; p.st.scrollTop = o.sp; } });   // t824: same zoom / pan as before
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); back(); }
    finally { ov?.remove(); if (locked.length) { const t0 = Date.now(), t = setInterval(() => { locked = locked.filter(e => { const m = e.style.minHeight; e.style.minHeight = ""; const ok = e.offsetHeight >= parseFloat(m) - 1 || Date.now() - t0 > 12000 || !e.isConnected; if (!ok) e.style.minHeight = m; return !ok; }); if (!locked.length) clearInterval(t); }, 60); } if (M) M.style.minHeight = ""; const w3 = $("#wph"); if (w3) w3.style.minHeight = ""; back(); } };
  // t824: bring a card into view inside its own scrolling column only (never scroll the page)
  const peek = id => { const c = pend(id); if (!c) return; let a = c.parentElement; while (a && a !== document.body) { const o = getComputedStyle(a).overflowY; if ((o === "auto" || o === "scroll") && a.scrollHeight > a.clientHeight) break; a = a.parentElement; }
    if (!a || a === document.body) return; const r = c.getBoundingClientRect(), ra = a.getBoundingClientRect(); if (r.top < ra.top) a.scrollTop -= ra.top - r.top + 8; else if (r.bottom > ra.bottom) a.scrollTop += Math.min(r.top - ra.top - 8, r.bottom - ra.bottom + 8); };
  async function addBox(p, b) { hinted(); msg(p, "Identifying your box…");
    try { const cvs = document.createElement("canvas"); cvs.width = p.im.width; cvs.height = p.im.height; cvs.getContext("2d").drawImage(p.im, 0, 0);
      const J = photoJobs(cvs, [], [b]); J.pid = p.pid; await palette(); await identifyAll([J], { set textContent(x) {} }); const res = await saveCards(sid, J);
      window.PTS_DRAWN = (window.PTS_DRAWN || 0) + 1; if (!res.cards) { draw(p); return msg(p, "Not recognised – try a tighter box around one part."); }
      const l = undoList(); l.push({ t: "draw", cards: res.ids, pid: p.pid }); undoSave(l); toast("Card added for your box"); ST.sel = res.ids[0] ? { card: res.ids[0], j: 0 } : null; await refresh(); if (ST.sel) { select(ST.sel, false); peek(ST.sel.card); } }
    catch (e) { draw(p); msg(p, "Could not add it: " + e.message); } }
  // t808E: a moved / resized box: saved on the card (and the server), logged as "adjusted" for a found box; the crop is not re-identified
  async function moveBox(p, d, nb, an) { an = an || 0; const b = d.m.boxes.slice(); b[d.j] = nb; d.m.boxes = b; const hand = d.m.hand || b.map(() => false);
    await ZM.mapCard(d.m.card, d.m.pid, b, hand); if (!hand[d.j] && window.BOXLOG) BOXLOG.adjusted(d.m.pid, d.b0, nb); else if (window.BOXLOG) ZSYNC.log(d.m.pid);
    if (an || d.a0) BOXLOG.setAng(d.m.pid, d.b0, nb, an);   // t808-16: the angle follows the box; a turned box stays a positive (kept / adjusted / drawn) with its angle
    window.PTS_ADJ = (window.PTS_ADJ || 0) + 1; msg(p, d.h && d.h.k === "rot" ? `Box turned to ${an}°` : "Box moved"); draw(p); }
  async function delSel() { const s = ST.sel; if (!s) return; hinted(); const p = P.find(x => x.maps.some(m => m.card === s.card)), m = p?.maps.find(x => x.card === s.card), c = pend(s.card); if (!m) return;
    if (!c) return msg(p, "That card is already in your lot list. Change it there.");
    const j = await removeBox(m.card, m.pid, s.j, sid); if (!j.ok) return msg(p, j.error || "Could not remove it");
    if (j.u) { const l = undoList(); l.push(j.u); undoSave(l); } ST.sel = null; toastUndo(j.gone ? "Box and card removed" : "Box removed", j.u && (() => undo())); window.PTS_DELETED = (window.PTS_DELETED || 0) + 1; await refresh(); }
  async function undo() { const l = undoList(), u = l.pop(); const p = P.find(x => x.pid === ST.act) || P[0]; if (!u) { if (p) msg(p, "Nothing to undo."); return; }
    if (u.t === "del") { undoSave(l); const k = await restoreBox(sid, u); ST.sel = null; toast(k.ok ? (u.gone ? "Undone: box and card back" : "Undone: box back") : (k.error || "Could not undo")); window.PTS_UNDONE = (window.PTS_UNDONE || 0) + 1; await refresh(); return; }
    for (const id of u.cards) { if (pend(id)) await removeBox(id, u.pid, null); } undoSave(l); ST.sel = null; toast("Undone: your box removed"); window.PTS_UNDONE = (window.PTS_UNDONE || 0) + 1; await refresh(); }
  addEventListener("keydown", e => { if (!WIDE.matches || !$("#wph") || $("dialog[open]")) return; const t = e.target, typing = t && (t.closest?.("input,textarea,select,[contenteditable]") || t.isContentEditable);
    if (e.key === "Escape") { if (ST.sel) { select(null); e.preventDefault(); } return; } if (typing) return;
    if ((e.key === "Delete" || e.key === "Backspace") && ST.sel) { e.preventDefault(); delSel(); }
    else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); } });
  document.addEventListener("click", e => { if (!WIDE.matches || !ST.sel) return; if (e.target.closest(".wpp canvas,.pcard,.phc,dialog,#zoom,.toast")) return; select(null); });
  WIDE.addEventListener("change", () => { P.forEach(p => size(p)); group(false); }); addEventListener("resize", () => { const p = P.find(x => x.pid === ST.act); if (p) size(p); });
  return { init, regroup: () => { group(false); const p = P.find(x => x.pid === ST.act); if (p) draw(p); }, selectCard, focusCard, get state() { return { act: ST.act, sel: ST.sel, hov: ST.hov, zoom: { ...ST.zoom }, photos: P.map(p => ({ pid: p.pid, boxes: p.maps.reduce((a, m) => a + m.boxes.length, 0), cards: p.maps.map(m => m.card), w: p.im.width, h: p.im.height, view: { ...p.V } })) }; }, undoList: () => undoList(), setZoom: (i, z) => { const p = P[i]; if (p) setZoom(p, z); } }; })();
window.WP = WP;
