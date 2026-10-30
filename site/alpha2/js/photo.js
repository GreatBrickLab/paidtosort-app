// Photo -> cards: the part finder boxes the parts on the phone, the sorter can box missed ones, each crop is identified (8 at a time),
// the color is estimated from the part's pixels, and one card per part + color is saved. Unrecognised crops are dropped (counted in a toast).
// The photo and each card's boxes stay on the phone (IndexedDB) for the pinned photo panel and zoom.
const idbStore = (name, stores) => { let dbp = null; const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => stores.forEach(([s, k]) => r.result.createObjectStore(s, { keyPath: k })); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  return async (st, mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(st, mode), q = fn(t.objectStore(st)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); }; };
const ZM = (() => { const tx = idbStore("pts2-photos", [["photos", "id"], ["cards", "card"]]);
  setTimeout(async () => { try { const old = Date.now() - 14 * 864e5; for (const p of await tx("photos", "readonly", s => s.getAll())) if (p.t < old) await tx("photos", "readwrite", s => s.delete(p.id)); } catch (e) {} }, 4000);
  // bytes, not Blobs: some WebKit builds refuse Blobs in IndexedDB
  return { addPhoto: async (blob, w, h) => { const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8), buf = await blob.arrayBuffer(); await tx("photos", "readwrite", s => s.put({ id, t: Date.now(), buf, type: blob.type || "image/jpeg", w, h })); return id; },
    // t748: one record per card AND photo (a grouped card can have boxes on several photos); legacy records were keyed by card only
    mapCard: (card, pid, boxes, hand) => tx("cards", "readwrite", s => s.put({ card: card + "@" + pid, cid: +card, pid, boxes, hand: hand || boxes.map(() => false) })),
    addBoxes: async (card, pid, boxes, hand) => { const old = (await tx("cards", "readonly", s => s.get(card + "@" + pid))) || (await tx("cards", "readonly", s => s.get(+card)));
      const ob = old && old.pid === pid ? old.boxes : [], oh = old && old.pid === pid ? (old.hand || ob.map(() => false)) : []; if (old && old.pid === pid && typeof old.card === "number") await tx("cards", "readwrite", s => s.delete(old.card));
      return tx("cards", "readwrite", s => s.put({ card: card + "@" + pid, cid: +card, pid, boxes: [...ob, ...boxes], hand: [...oh, ...(hand || boxes.map(() => false))] })); },
    unmap: async (card, pid) => { const all = await tx("cards", "readonly", s => s.getAll()); for (const m of all) if ((m.cid ?? m.card) === +card && (pid == null || m.pid === pid)) await tx("cards", "readwrite", s => s.delete(m.card)); },
    remap: async (from, to) => { for (const m of await ZM.all(from)) { await ZM.addBoxes(to, m.pid, m.boxes, m.hand); } await ZM.unmap(from); },
    all: async card => (await tx("cards", "readonly", s => s.getAll())).filter(m => (m.cid ?? m.card) === +card).map(m => ({ ...m, card: m.cid ?? m.card })),
    photo: id => tx("photos", "readonly", s => s.get(id)),
    byPhoto: async pid => (await tx("cards", "readonly", s => s.getAll())).filter(m => m.pid === pid).map(m => ({ ...m, card: m.cid ?? m.card })),
    get: async card => { const ms = (await tx("cards", "readonly", s => s.getAll())).filter(x => (x.cid ?? x.card) === +card).map(x => ({ ...x, card: x.cid ?? x.card })); const m = ms[ms.length - 1]; if (!m) return null; const p = await tx("photos", "readonly", s => s.get(m.pid)); if (!p) return null; p.blob = new Blob([p.buf], { type: p.type }); return { ...m, photo: p, sources: ms.map(x => ({ pid: x.pid, n: x.boxes.length })) }; } }; })();
// t766: each photo's boxes are also kept with the session (by the photo's stored name), so a photo processed on the phone shows its boxes on the computer too
const PNAME = window.PNAME = { k: "pts2-pname", all() { try { return JSON.parse(localStorage.getItem(this.k) || "{}"); } catch (e) { return {}; } },
  set(pid, sid, name) { const m = this.all(); m[pid] = [sid, name]; const ks = Object.keys(m); if (ks.length > 400) delete m[ks[0]]; try { localStorage.setItem(this.k, JSON.stringify(m)); } catch (e) {} }, get(pid) { return this.all()[pid] || null; } };
// t808E box data: every final box per photo with how it got there, (t808-10: no "Fully boxed" flag; a finished session means its boxes are ready for training). Stored in the existing pboxes table as the photo's
// card -1 row (no new table/column): boxes = [{b:[x0,y0,x1,y1], f:"kept"|"adjusted"|"drawn"|"deleted", card, o?:finder box}], hand = [{v:1, orig:[finder boxes], finder, at}].
// orig = the finder's boxes as first saved on the photo (re-run resets it). kept = a finder box untouched; adjusted = a finder box moved/resized;
// drawn = a box the sorter drew; deleted = a finder box the sorter removed (with its last position).
window.BOXLOG = (() => { const S = new Map(), LK = pid => "pts2-boxlog-" + pid;
  const get = pid => { if (!S.has(pid)) { let v = null; try { v = JSON.parse(localStorage.getItem(LK(pid)) || "null"); } catch (e) {} S.set(pid, v || { orig: null, adj: [] }); } const L = S.get(pid); L.drop = L.drop || []; L.rot = L.rot || {}; return L; };
  const keep = pid => { try { localStorage.setItem(LK(pid), JSON.stringify(get(pid))); } catch (e) {} };
  const same = (a, b) => a && b && a.every((v, i) => Math.round(v) === Math.round(b[i]));
  const iou = (a, b) => { const ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), I = ix * iy, U = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - I; return U > 0 ? I / U : 0; };
  async function rows(pid) { const L = get(pid), maps = await ZM.byPhoto(pid), cur = maps.flatMap(m => m.boxes.map((b, j) => ({ b, card: m.card, hand: !!(m.hand || [])[j] })));
    if (!L.orig) { L.orig = cur.filter(x => !x.hand).map(x => x.b.map(Math.round)); keep(pid); }
    const used = new Set(), out = [];
    for (const x of cur) { if (x.hand) { out.push({ b: x.b, f: "drawn", card: x.card }); continue; } const k = L.orig.findIndex((o, i) => !used.has(i) && same(o, x.b)); if (k >= 0) { used.add(k); out.push({ b: x.b, f: "kept", card: x.card }); } else out.push({ b: x.b, f: "adjusted", card: x.card, _x: x }); }
    for (const r of out.filter(r => r._x)) { const a = L.adj.find(a => same(a.b, r.b)); let k = a ? L.orig.findIndex((o, i) => !used.has(i) && same(o, a.o)) : -1;
      if (k < 0) { let bi = -1, bv = 0; L.orig.forEach((o, i) => { if (used.has(i)) return; const v = iou(o, r.b); if (v > bv) { bv = v; bi = i; } }); k = bi; }
      if (k >= 0) { used.add(k); r.o = L.orig[k]; } delete r._x; }
    for (const d of L.drop) { const k = L.orig.findIndex((o, i) => !used.has(i) && (same(o, d.b) || (d.o && same(o, d.o)))); if (k >= 0) used.add(k); out.push({ b: d.b, f: "dropped", card: d.card, was: d.was, train: false, ...(d.o ? { o: d.o } : {}) }); }   // t808-6: card dropped = its boxes never train
    L.orig.forEach((o, i) => { if (!used.has(i)) out.push({ b: o, f: "deleted", card: null }); });
    return out.map(r => { const b = r.b.map(Math.round), an = L.rot[b.join(",")]; return { ...r, b, ...(an && r.f !== "deleted" ? { a: an } : {}) }; }); }   // t808-16: a turned box carries its angle (degrees)
  return { get, rows,
    async rec(pid, name) { const L = get(pid); return { name, card: -1, boxes: await rows(pid), hand: [{ v: 1, orig: L.orig || [], finder: window.PTSFinder ? PTSFinder.VER : "", rot: L.rot, at: Date.now() }] }; },
    load(pid, r) { const h = (r.hand || [])[0] || {}, L = get(pid); if (Array.isArray(h.orig)) L.orig = h.orig; if (h.rot && typeof h.rot === "object") Object.assign(L.rot, h.rot); (r.boxes || []).filter(x => x.f === "dropped").forEach(x => { if (!L.drop.some(d => d.card === x.card && same(d.b, x.b))) L.drop.push({ b: x.b, card: x.card, was: x.was, ...(x.o ? { o: x.o } : {}) }); }); keep(pid); },
    adjusted(pid, from, to) { const L = get(pid), a = L.adj.find(a => same(a.b, from)); if (a) a.b = to.map(Math.round); else L.adj.push({ o: from.map(Math.round), b: to.map(Math.round) }); keep(pid); ZSYNC.log(pid); },
    async drop(pid, card, boxes, hand) { const L = get(pid), now = (await rows(pid)).filter(r => r.card === card); (boxes || []).forEach((b, j) => { const r = now.find(x => same(x.b, b)); L.drop.push({ b: b.map(Math.round), card, was: (hand || [])[j] ? "drawn" : r ? r.f : "kept", ...(r && r.o ? { o: r.o } : {}) }); }); keep(pid); ZSYNC.push(card, pid); ZSYNC.log(pid); },
    // t808-16: box angles, keyed by the rounded box; moving a box moves its angle with it
    ang(pid, b) { return b ? get(pid).rot[b.map(Math.round).join(",")] || 0 : 0; },
    setAng(pid, from, to, a) { const L = get(pid); if (from) delete L.rot[from.map(Math.round).join(",")]; if (to && a) L.rot[to.map(Math.round).join(",")] = Math.round(a); keep(pid); ZSYNC.log(pid); },
    reset(pid) { const L = get(pid); L.orig = null; L.adj = []; keep(pid); },
    async summary(pid) { const c = {}; for (const r of await rows(pid)) c[r.f] = (c[r.f] || 0) + 1; return c; } }; })();
const ZSYNC = window.ZSYNC = (() => { const Qm = new Map(); let T = null, run = Promise.resolve();
  const flush = () => (run = run.then(async () => { const q = [...Qm.values()]; Qm.clear(); const by = {}, pids = new Map(); for (const x of q) { if (x.card < 0) { pids.set(x.pid, x); continue; } const r = (await ZM.all(x.card)).find(m => m.pid === x.pid); (by[x.sid] = by[x.sid] || []).push({ name: x.name, card: x.card, boxes: r ? r.boxes : [], hand: r ? r.hand || [] : [] }); pids.set(x.pid, x); }
    for (const [pid, x] of pids) (by[x.sid] = by[x.sid] || []).push(await BOXLOG.rec(pid, x.name));   // t808E: the photo's box log rides along (card -1 row)
    for (const sid in by) await api(`session/${encodeURIComponent(sid)}/boxes`, { recs: by[sid] }).catch(() => {}); }).catch(() => {}));
  return { push(card, pid) { const n = PNAME.get(pid); if (!n) return; Qm.set(card + "@" + pid, { card: +card, pid, sid: n[0], name: n[1] }); clearTimeout(T); T = setTimeout(flush, 250); },
    flush: () => { clearTimeout(T); return flush(); }, log(pid) { const n = PNAME.get(pid); if (!n) return; Qm.set("-1@" + pid, { card: -1, pid, sid: n[0], name: n[1] }); clearTimeout(T); T = setTimeout(flush, 250); },
    // the session's boxes from the server into this device's store (only for photos this device has)
    async pull(sid, nameToPid) { const j = await api(`session/${encodeURIComponent(sid)}/boxes`); for (const r of j.boxes || []) { const pid = nameToPid[r.name]; if (pid && pid !== "local" && r.card < 0) { BOXLOG.load(pid, r); continue; } if (pid && pid !== "local") await ZM.mapCard(r.card, pid, r.boxes, r.hand, true); } return (j.boxes || []).length; } }; })();
{ const mc = ZM.mapCard, ab = ZM.addBoxes, um = ZM.unmap;
  ZM.mapCard = async (c, p, b, h, quiet) => { const r = await mc(c, p, b, h); if (!quiet) ZSYNC.push(c, p); return r; };
  ZM.addBoxes = async (c, p, b, h) => { const r = await ab(c, p, b, h); ZSYNC.push(c, p); return r; };
  ZM.unmap = async (c, p) => { const recs = (await ZM.all(c)).filter(m => p == null || m.pid === p); await um(c, p); recs.forEach(m => ZSYNC.push(c, m.pid)); }; }
// t765: delete one photo: its boxes go, each card loses those pieces (a card with nothing left goes), and the stored photo is marked deleted
async function deletePhoto(sid, pid) { const recs = await ZM.byPhoto(pid), n = PNAME.get(pid);
  // t808: a photo the server knows: the server removes its cards from its own box links (pboxes), so another browser / cleared storage / the leave-page beacon all agree
  if (n) { await ZSYNC.flush().catch(() => {}); const k = await api(`session/${encodeURIComponent(sid)}/photos/delete`, { name: n[1], by: typeof DEV !== "undefined" ? DEV : "" }); if (!k.ok) return k;
    for (const r of recs) await ZM.unmap(r.card, pid); SPH.del(sid, pid); window.PTS_PHDEL = (window.PTS_PHDEL || 0) + 1; return { ok: true, cards: k.cards ?? recs.length }; }
  const d = await api(`session/${encodeURIComponent(sid)}`), lots = Object.fromEntries([...(d.check || []), ...(d.lots || [])].map(l => [l.id, l]));   // this-device-only photo: as before
  for (const r of recs) { const q = lots[r.card]?.qty ?? r.boxes.length, left = q - r.boxes.length;
    const k = left < 1 ? await api("lot/" + r.card, { action: "delete" }) : await api("lot/" + r.card, { action: "edit", qty: left });
    if (!k.ok && k._status !== 404) return k; await ZM.unmap(r.card, pid); }
  SPH.del(sid, pid); window.PTS_PHDEL = (window.PTS_PHDEL || 0) + 1; return { ok: true, cards: recs.length }; }
// t792: take one box off a card. Its last box takes the whole card (any count); otherwise one fewer piece (min 1).
// Returns an undo record (u) for restoreBox: t:"del" with the box, or with the full card + all its boxes when the card went.
async function removeBox(card, pid, j, sid) { const c = document.querySelector(`.pcard[data-id="${card}"]`), q = +c?.dataset.qty || 1, recs = await ZM.all(card), r = recs.find(x => x.pid === pid), total = recs.reduce((n, x) => n + x.boxes.length, 0);
  if (total <= 1) { let lot = null; if (sid) { const k = await api("session/" + encodeURIComponent(sid)); lot = [...(k.check || []), ...(k.lots || [])].find(l => +l.id === +card) || null; }
    const k = await api("lot/" + card, { action: "delete" }); if (!k.ok) return k; await ZM.unmap(card);
    return { ok: true, gone: true, u: lot && { t: "del", gone: true, card: +card, lot: { part: lot.part, name: lot.name, color: lot.color, qty: lot.qty, confidence: lot.confidence, alts: lot.alts, color_guesses: lot.color_guesses, crop: lot.crop }, maps: recs.map(x => ({ pid: x.pid, boxes: x.boxes, hand: x.hand })) } }; }
  if (q > 1) { const k = await api("lot/" + card, { action: "edit", qty: q - 1 }); if (!k.ok) return k; }
  let u = null; if (r) { if (j == null) j = r.boxes.length - 1; u = { t: "del", card: +card, pid, box: r.boxes[j], hand: !!(r.hand || [])[j], j, qty: q };
    r.boxes.splice(j, 1); (r.hand || []).splice(j, 1); if (r.boxes.length) await ZM.mapCard(card, pid, r.boxes, r.hand); else await ZM.unmap(card, pid); } return { ok: true, u }; }
function toastUndo(msg, fn) { if (!fn) return toast(msg); $$(".toast").forEach(x => x.remove()); const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.innerHTML = `${esc(msg)} · <button type="button" class="tundo">Undo</button>`; document.body.appendChild(t);
  const tm = setTimeout(() => t.remove(), 6000); t.querySelector(".tundo").onclick = () => { clearTimeout(tm); t.remove(); fn(); }; }
async function restoreBox(sid, u) { if (u.gone) { const sv = await api(`session/${encodeURIComponent(sid)}/cards`, { cards: [u.lot] }); const id = sv.ids?.[0]; if (!sv.ok || !id) return { ok: false, error: sv.error || "Could not bring the card back" };
    for (const m of u.maps) await ZM.mapCard(id, m.pid, m.boxes, m.hand); return { ok: true, card: id }; }
  const k = await api("lot/" + u.card, { action: "edit", qty: u.qty }); if (!k.ok) return k; const r = (await ZM.all(u.card)).find(x => x.pid === u.pid), b = r ? r.boxes.slice() : [], h = r ? (r.hand || b.map(() => false)).slice() : [];
  const at = Math.min(u.j ?? b.length, b.length); b.splice(at, 0, u.box); h.splice(at, 0, u.hand); await ZM.mapCard(u.card, u.pid, b, h); return { ok: true, card: u.card }; }
// the photo under review (before cards exist) survives a reload: one record per session until Done
const RV = (() => { const tx = idbStore("pts2-review", [["rv", "sid"]]);
  return { put: v => tx("rv", "readwrite", s => s.put(v)), get: sid => tx("rv", "readonly", s => s.get(sid)), del: sid => tx("rv", "readwrite", s => s.delete(sid)),
    setMissed: async (sid, missed) => { const r = await tx("rv", "readonly", s => s.get(sid)); if (r) { r.missed = missed; await tx("rv", "readwrite", s => s.put(r)); } } }; })();
const IDENT_CONC = 8, IDENT_MS = 8000;   // up to 8 calls at once, 8 s timeout, one retry
// v24: one shared queue for every recognition call (per-photo pre-processing and Done alike): at most IDENT_CONC at once
const ISEM = window.PTS_ISEM = { n: 0, q: [], calls: 0 }; const isem = async fn => { while (ISEM.n >= IDENT_CONC) await new Promise(r => ISEM.q.push(r)); ISEM.n++; try { return await fn(); } finally { ISEM.n--; ISEM.q.shift()?.(); } };
async function identify(image) { ISEM.calls++; return isem(() => identify1(image)); }
async function identify1(image) { for (let t = 0; t < 2; t++) { try { const r = await fetch(`${BASE}/api/identify`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image }), signal: AbortSignal.timeout(IDENT_MS) }); if (r.ok) return await r.json(); } catch (e) {} } return {}; }
const shrink = (src, max, q = 0.8) => new Promise(res => { const im = new Image(); im.onload = () => { const s = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.width * s)); c.height = Math.max(1, Math.round(im.height * s)); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", q)); }; im.onerror = () => res(src); im.src = src; });

async function processPhoto(sid, file) {
  if (!file) return; const prog = $("#prog"), pt = $("#progt"); prog.hidden = false; $("#prog .spin").hidden = false;
  try {
    pt.textContent = "Getting the part finder ready…"; PTSFinder.onprogress = (got, tot) => { pt.textContent = `Getting the part finder ready (first time only): ${Math.round(100 * got / tot)}% of ${Math.round(tot / 1048576)} MB`; };
    const t0 = performance.now(); await Promise.all([PTSFinder.load(), palette()]); const loadMs = Math.round(performance.now() - t0);
    pt.textContent = "Finding parts…"; const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const sc = Math.min(1, 3200 / Math.max(bmp.width, bmp.height)), cvs = document.createElement("canvas"); cvs.width = Math.round(bmp.width * sc); cvs.height = Math.round(bmp.height * sc); cvs.getContext("2d").drawImage(bmp, 0, 0, cvs.width, cvs.height);
    await new Promise(r => setTimeout(r, 30)); const td = performance.now(), parts = await PTSFinder.detect(cvs);
    window.PTS_LAST = { load_ms: loadMs, detect_ms: Math.round(performance.now() - td), boxes: parts.length };
    try { await RV.put({ sid, t: Date.now(), w: cvs.width, h: cvs.height, photo: await new Promise(r => cvs.toBlob(r, "image/jpeg", 0.92)), parts: parts.map(p => ({ box: p.box, crop: p.crop, lab: p.lab, group: p.group, merged: p.merged || null })), missed: [] }); } catch (e) {}
    return finishPhoto(sid, cvs, parts, []);
  } catch (e) { pt.textContent = "Something went wrong: " + e.message; $("#prog .spin").hidden = true; console.error(e); }
}
async function resumeReview(sid) { const r = await RV.get(sid).catch(() => null); if (!r || !$("#prog")) return false;
  const im = await createImageBitmap(r.photo), cvs = document.createElement("canvas"); cvs.width = r.w; cvs.height = r.h; cvs.getContext("2d").drawImage(im, 0, 0, r.w, r.h);
  toast("Picked up your photo where you left off"); finishPhoto(sid, cvs, r.parts, r.missed || []); return true; }
// one photo's crops -> identification jobs (split parts are also sent whole; boxed misses are cut from the photo)
function photoJobs(cvs, parts, missed) {
  const cropOf = b => { const c = document.createElement("canvas"); c.width = Math.max(1, b[2] - b[0]); c.height = Math.max(1, b[3] - b[1]); c.getContext("2d").drawImage(cvs, b[0], b[1], c.width, c.height, 0, 0, c.width, c.height); return c; };
  const mcrops = missed.map(cropOf), jobs = parts.map(p => p.crop), gj = {};
  parts.forEach(p => { if (p.group !== null && p.merged && !(p.group in gj)) { gj[p.group] = jobs.length; jobs.push(p.merged.crop); } });
  const mj = jobs.length; mcrops.forEach(c => jobs.push(c.toDataURL("image/jpeg", 0.9)));
  return { cvs, parts, missed, mcrops, jobs, gj, mj, total: parts.length + missed.length }; }
// identify every job of every photo together: one queue, IDENT_CONC calls at once; one progress line
async function identifyAll(list, pt, label) { const all = []; list.forEach((P, pi) => P.jobs.forEach((_, ji) => all.push([pi, ji])));
  for (const P of list) { for (let i = 0; i < P.jobs.length; i++) P.jobs[i] = await shrink(P.jobs[i], 800); P.res = new Array(P.jobs.length); }
  const total = list.reduce((a, P) => a + P.total, 0); let n = 0, k = 0; pt.textContent = `${label || ""}Identifying ${total} parts… 0/${total}`;
  await Promise.all(Array.from({ length: IDENT_CONC }, async () => { while (k < all.length) { const [pi, ji] = all[k++], P = list[pi]; { const r = await identify(P.jobs[ji]), it = r.items || []; it.colors = r.colors || []; P.res[ji] = it; } if (ji < P.parts.length || ji >= P.mj) pt.textContent = `${label || ""}Identifying ${total} parts… ${++n}/${total}`; } }));
  return total; }
// identified photo -> cards saved to the session (+ the photo and boxes kept on this device for zoom)
async function saveCards(sid, P) { const { cvs, missed, mcrops, jobs, gj, mj, res } = P; let parts = P.parts.slice();
    let keep = parts.map((_, i) => i); const preds = res.slice(0, parts.length);
    for (const [gid, j] of Object.entries(gj)) { const mem = parts.map((p, i) => p.group == gid ? i : -1).filter(i => i >= 0), whole = res[j], ids = new Set(mem.map(i => preds[i][0]?.id)), best = Math.max(...mem.map(i => preds[i][0]?.score || 0));
      if (whole.length && ids.size > 1 && whole[0].score >= best - 0.02) { const f = mem[0]; parts[f] = { ...parts[f], ...parts[f].merged }; preds[f] = whole; keep = keep.filter(i => !mem.slice(1).includes(i)); } }
    const dets = [...keep.map(i => ({ items: preds[i], lab: parts[i].lab, crop: parts[i].crop, box: parts[i].box })), ...missed.map((b, m) => ({ items: res[mj + m], lab: PTSDetect.cropLab(mcrops[m]), crop: jobs[mj + m], box: b, hand: true }))];
    const und = new Set(); for (const id of new Set(dets.flatMap(d => (d.items || []).map(it => String(it.id))))) if (await isUndetermined(id)) und.add(id);
    for (const d of dets) { const top = (d.items || []).find(it => it.id && (!it.type || it.type === "part") && !und.has(String(it.id)));
      if (top) { const info = await partInfo(top.id), ranked = PTSDetect.estimateColor(d.lab, top.id, info.colors, PAL); d.col = { color: ranked[0]?.id ?? 0, guesses: ranked.slice(0, 5).map(c => c.id) };
        // t808: the starting color is always one the part is made in (when we have that list): the recognizer's best known color, else the nearest known color to the photo estimate
        if (info.known && info.colors?.length) { const K = info.colors.map(Number);
          const rc = ((d.items && d.items.colors) || []).slice().sort((a, b) => b.score - a.score).map(c => +c.id).filter(id => K.includes(id)), est = ranked.map(c => c.id).filter(id => K.includes(id));
          const c0 = rc[0] ?? est[0] ?? K[0], src = rc.length ? "recognizer" : "photo"; d.col = { color: c0, guesses: [c0, ...rc, ...est].filter((x, i, a) => a.indexOf(x) === i).slice(0, 5) };
          (window.PTS_COLSRC = window.PTS_COLSRC || []).push({ part: top.id, color: c0, src }); } } }
    if (window.PTS_COLSRC) { const n = {}; for (const x of PTS_COLSRC) n[x.src] = (n[x.src] || 0) + 1; console.info("t808 color source", JSON.stringify(n)); }
    const PL = PTSPartsList.buildPartsList(dets, { undetermined: id => und.has(id), colorFor: d => d.col });
    const lineOf = [], lines = []; for (const r of PL.rows) { if (r.flag === "unidentified") { lineOf.push(null); continue; } lineOf.push(lines.length); lines.push({ ...PTSPartsList.toCard(r), crop: r.crop ? await shrink(r.crop, 220) : null }); }
    let sv = null; if (lines.length) { sv = await api(`session/${sid}/cards`, { cards: lines }); if (!sv.ok) throw new Error(sv.error || "could not save");
      try { const pid = P.pid || await ZM.addPhoto(await new Promise(r => cvs.toBlob(r, "image/jpeg", 0.9)), cvs.width, cvs.height), per = {}, hd = {}; SPH.add(sid, pid);
        dets.forEach((d, i) => { const line = lineOf[PL.rowOf[i]], id = line === null ? null : sv.ids[line]; if (id) { (per[id] = per[id] || []).push(d.box); (hd[id] = hd[id] || []).push(!!d.hand); } });
        for (const [id, bs] of Object.entries(per)) await ZM.addBoxes(+id, pid, bs, hd[id]); } catch (e) { console.warn("photo store", e); } }
    return { cards: lines.length, unk: PL.summary.unidentified, low: PL.summary.low, ids: sv?.ids || [] }; }
async function finishPhoto(sid, cvs, parts, missed0) {
  const pt = $("#progt"); $("#prog").hidden = false;
  try {
    const missed = await reviewPhoto(cvs, parts, pt, sid, missed0), total = parts.length + missed.length, T0 = performance.now();
    if (!total) { pt.textContent = "No parts found. Try a plain background and spread the parts out."; $("#prog .spin").hidden = true; await RV.del(sid).catch(() => {}); return; }
    const P = photoJobs(cvs, parts, missed); await identifyAll([P], pt);
    pt.textContent = "Saving cards…"; const r = await saveCards(sid, P); await RV.del(sid).catch(() => {});
    window.PTS_LAST = { ...window.PTS_LAST, identify_ms: Math.round(performance.now() - T0), crops: total, cards: r.cards, unrecognised: r.unk };
    $("#prog").hidden = true; toast(`${total} parts → ${r.cards} cards${r.low ? ` · ${r.low} to double-check` : ""}${r.unk ? ` · ${r.unk} not recognised (dropped; retake to try again)` : ""}`, 4000);
    await route(); setTimeout(() => $(".pcard")?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
  } catch (e) { pt.textContent = "Something went wrong: " + e.message; $("#prog .spin").hidden = true; console.error(e); }
}
// several photos at once (Done from a linked phone): the part finder boxes every photo first (shown with its boxes),
// then all the crops of all the photos are identified together in one batch, then the cards appear
// v24: per-photo processing while the phone is still taking photos (the capture page calls this in its hidden session frame):
// part finder one photo at a time, then that photo's crops go to the shared recognition queue. Done reuses what is finished.
window.PTS_PRE = (() => { const M = new Map(), Q = []; let act = 0; const C = { added: 0, detect: 0, identified: 0, reused: 0 };
  const idle = () => new Promise(r => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 300 }) : setTimeout(r, 30)));
  const run = () => { while (act < 1 && Q.length) { const j = Q.shift(); act++; let rel = false; const free = () => { if (!rel) { rel = true; act--; run(); } };
    (async () => { try { j.cb({ st: "detect" }); await Promise.all([PTSFinder.load(), palette()]); await idle();
        const bmp = await createImageBitmap(j.blob, { imageOrientation: "from-image" }), sc = Math.min(1, 3200 / Math.max(bmp.width, bmp.height)), cvs = document.createElement("canvas");
        cvs.width = Math.round(bmp.width * sc); cvs.height = Math.round(bmp.height * sc); cvs.getContext("2d").drawImage(bmp, 0, 0, cvs.width, cvs.height);
        const parts = await PTSFinder.detect(cvs); C.detect++; j.n = parts.length; const P = photoJobs(cvs, parts, []); j.P = P; free();
        j.cb({ st: "boxes", n: parts.length, boxes: parts.map(p => p.box), w: cvs.width, h: cvs.height });
        if (P.total) await identifyAll([P], { set textContent(x) {} }); else P.res = []; C.identified++; j.done = true;
        j.cb({ st: "matched", n: parts.length, boxes: parts.map(p => p.box), w: cvs.width, h: cvs.height }); j.ok(P); }
      catch (e) { console.warn("pre", e); j.cb({ st: "error" }); j.ok(null); } finally { free(); } })(); } };
  return { counts: C, get: id => M.get(id), map: M,
    add(sid, blob, id, cb) { if (M.has(id)) return; const j = { id, sid, blob, cb: s => { j.st = s.st; try { cb(s); } catch (e) {} } }; j.p = new Promise(r => { j.ok = r; }); M.set(id, j); C.added++; Q.push(j); run(); } }; })();
async function processBatch(sid, blobs, ids, pids) {
  if (pids) pids = pids.filter((x, i) => blobs[i]); blobs = (blobs || []).filter(Boolean); if (!blobs.length) return; const prog = $("#prog"), pt = $("#progt"), host = $("#review"); prog.hidden = false; $("#prog .spin").hidden = false;
  const ST = window.PTS_BATCH = { n: blobs.length, phase: "load" };
  try {
    pt.textContent = "Getting the part finder ready…"; PTSFinder.onprogress = (got, tot) => { pt.textContent = `Getting the part finder ready (first time only): ${Math.round(100 * got / tot)}% of ${Math.round(tot / 1048576)} MB`; };
    const t0 = performance.now(); await Promise.all([PTSFinder.load(), palette()]); ST.load_ms = Math.round(performance.now() - t0);
    host.innerHTML = `<p class="small muted">Parts found in ${blobs.length} photo${blobs.length === 1 ? "" : "s"}:</p><div id="bgal"></div>`; host.hidden = true; /* t762: the photo shows only once its parts are found */ const gal = host.querySelector("#bgal");   /* t902: the page can re-render while parts are found (phone layout); $("#bgal") was null there, which threw and left the photo until the claim went stale */
    const list = []; ST.phase = "detect"; const td = performance.now(); let found = 0;
    for (let i = 0; i < blobs.length; i++) { pt.textContent = `Finding parts… photo ${i + 1} of ${blobs.length}`;
      const pre = ids && ids[i] && window.PTS_PRE.get(ids[i]), PP = pre ? await pre.p : null;   // v24: already found (and usually identified) on arrival
      if (PP) { PTS_PRE.counts.reused++; const cvs = PP.cvs, parts = PP.parts; found += parts.length; const cv = document.createElement("canvas"), k = Math.min(1, 1000 / Math.max(cvs.width, cvs.height)); cv.width = Math.round(cvs.width * k); cv.height = Math.round(cvs.height * k); cv.className = "prev"; cv.style.marginBottom = "8px";
        const g = cv.getContext("2d"); g.drawImage(cvs, 0, 0, cv.width, cv.height); g.lineWidth = Math.max(3, cv.width / 250); g.font = `bold ${Math.round(cv.width / 30)}px sans-serif`; g.strokeStyle = g.fillStyle = "#F2B233";
        parts.forEach((p, j) => { const [x0, y0, x1, y1] = p.box.map(v => v * k); g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.fillText(j + 1, x0 + 4, y0 + cv.width / 30); }); gal.appendChild(cv); list.push(pids?.[i] ? { ...PP, pid: pids[i] } : PP); continue; }
      const bmp = await createImageBitmap(blobs[i], { imageOrientation: "from-image" }), sc = Math.min(1, 3200 / Math.max(bmp.width, bmp.height)), cvs = document.createElement("canvas");
      cvs.width = Math.round(bmp.width * sc); cvs.height = Math.round(bmp.height * sc); cvs.getContext("2d").drawImage(bmp, 0, 0, cvs.width, cvs.height);
      await new Promise(r => setTimeout(r, 30)); const parts = await PTSFinder.detect(cvs); found += parts.length;
      const cv = document.createElement("canvas"), k = Math.min(1, 1000 / Math.max(cvs.width, cvs.height)); cv.width = Math.round(cvs.width * k); cv.height = Math.round(cvs.height * k); cv.className = "prev"; cv.style.marginBottom = "8px";
      const g = cv.getContext("2d"); g.drawImage(cvs, 0, 0, cv.width, cv.height); g.lineWidth = Math.max(3, cv.width / 250); g.font = `bold ${Math.round(cv.width / 30)}px sans-serif`; g.strokeStyle = g.fillStyle = "#F2B233";
      parts.forEach((p, j) => { const [x0, y0, x1, y1] = p.box.map(v => v * k); g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.fillText(j + 1, x0 + 4, y0 + cv.width / 30); }); gal.appendChild(cv);
      list.push(photoJobs(cvs, parts, [])); if (pids?.[i]) list[list.length - 1].pid = pids[i]; }
    ST.detect_ms = Math.round(performance.now() - td); ST.boxes = list.map(P => P.parts.length);
    const use = list.filter(P => P.total); if (!use.length) { pt.textContent = "No parts found. Try a plain background and spread the parts out."; $("#prog .spin").hidden = true; ST.phase = "none"; return; }
    ST.phase = "identify"; const ti = performance.now(); const todo = use.filter(P => !P.res), total = use.reduce((a, P) => a + P.total, 0); ST.reused = use.length - todo.length; if (todo.length) await identifyAll(todo, pt, `Found ${found} parts in ${blobs.length} photo${blobs.length === 1 ? "" : "s"} · `); ST.identify_ms = Math.round(performance.now() - ti); ST.crops = total;
    ST.phase = "save"; pt.textContent = "Saving cards…"; let cards = 0, unk = 0, low = 0; for (const P of use) { const r = await saveCards(sid, P); cards += r.cards; unk += r.unk; low += r.low; }
    Object.assign(ST, { cards, unk, phase: "done" }); host.hidden = true; host.innerHTML = ""; prog.hidden = true;
    toast(`${total} parts in ${blobs.length} photo${blobs.length === 1 ? "" : "s"} → ${cards} cards${low ? ` · ${low} to double-check` : ""}${unk ? ` · ${unk} not recognised (dropped)` : ""}`, 5000);
    await route(); setTimeout(() => $(".pcard")?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
  } catch (e) { ST.phase = "error"; ST.error = e.message; pt.textContent = "Something went wrong: " + e.message; $("#prog .spin").hidden = true; console.error(e); }
}
// ---- ✏️ Draw a box: the sorter boxes a part by dragging (finger or mouse). Hand-drawn boxes are pink and dashed, numbered ✏1, ✏2…;
// tap one, then ✕ to remove it. touch-action: none only while drawing, so the page still scrolls otherwise. Boxes under ~12 px are ignored.
const HAND = "#e0245e";
const SPH = { k: sid => "pts2-sph-" + sid, list: sid => { try { return JSON.parse(localStorage.getItem(SPH.k(sid)) || "[]"); } catch (e) { return []; } },
  del: (sid, pid) => { try { localStorage.setItem(SPH.k(sid), JSON.stringify(SPH.list(sid).filter(x => x !== pid))); } catch (e) {} },
  add: (sid, pid) => { const l = SPH.list(sid); if (!l.includes(pid)) { l.push(pid); try { localStorage.setItem(SPH.k(sid), JSON.stringify(l.slice(-200))); } catch (e) {} } } };   // this session's photos on this device
function paintBoxes(g, W, items, sel) { const lw = Math.max(3, W / 250), fs = Math.round(Math.max(16, W / 34)); g.font = `bold ${fs}px sans-serif`; g.textBaseline = "top";
  items.forEach((it, i) => { const [x0, y0, x1, y1] = it.b, on = i === sel; g.lineWidth = on ? lw * 1.8 : lw; g.strokeStyle = it.hand ? HAND : it.done ? "#0E4A4F" : "#F2B233";
    g.setLineDash(it.hand ? [lw * 3, lw * 2] : []); if (it.a && window.BOXED) { BOXED.path(g, it.b, it.a); g.stroke(); } else g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.setLineDash([]);   // t808-16: turned boxes drawn turned
    if (on && !it.a) { g.strokeStyle = "#fff"; g.lineWidth = lw; g.strokeRect(x0 - lw * 2, y0 - lw * 2, x1 - x0 + lw * 4, y1 - y0 + lw * 4); }
    if (on && it.edit && window.BOXED) { const k = g.canvas.getBoundingClientRect().width; BOXED.handles(g, it.b, it.a, k ? W / k : 1); }
    if (it.hand) { const w = g.measureText(it.label).width + fs * 0.6; g.fillStyle = HAND; g.beginPath(); if (g.roundRect) g.roundRect(x0, y0, w, fs * 1.3, fs * 0.65); else g.rect(x0, y0, w, fs * 1.3); g.fill(); g.fillStyle = "#fff"; g.fillText(it.label, x0 + fs * 0.3, y0 + fs * 0.18); }
    else { g.fillStyle = it.done ? "#0E4A4F" : "#F2B233"; g.fillText(it.label, x0 + 4, y0 + 4); } });
  g.textBaseline = "alphabetic"; }
function drawTool(host, cv, o) {
  host.insertAdjacentHTML("beforeend", `<div class="dtools"><button type="button" class="btn dbtn">✏️ Draw a box</button><button type="button" class="btn dx" hidden>✕ Remove box</button><span class="small dmsg" role="status"></span><div class="small dhint" hidden>${window.BOXED ? BOXED.HINT : ""}</div></div>`);
  const d0 = host.querySelector(".dtools:last-of-type"); { const w = document.createElement("div"); w.className = "phwrap"; cv.before(w); w.appendChild(cv); w.appendChild(d0); d0.classList.add("dtoff");   // t809-17: glass corner controls (PHCTL) instead of the bar
    if (window.PHCTL) { const C = PHCTL.mount(w, () => cv, null, [{ id: "draw", at: "tl", html: "" }, { id: "box", at: "bl", html: "" }], { key: "phone", onBox: e => { if (cv.classList.contains("drawing")) return true; const q = cv.getBoundingClientRect(), x = (e.clientX - q.left) * cv.width / q.width, y = (e.clientY - q.top) * cv.height / q.height, m = 30 * cv.width / (q.width || 1); return (o.all ? o.all() : o.hand().map(b => ({ b }))).some(it => x >= it.b[0] - m && x <= it.b[2] + m && y >= it.b[1] - m && y <= it.b[3] + m); } });
      const db = d0.querySelector(".dbtn"), dxb = d0.querySelector(".dx"), dm = d0.querySelector(".dmsg"); d0._els = [db, dxb, dm]; db.classList.add("phb", "phwide"); dxb.classList.add("phb"); dxb.dataset.l = "Remove box"; dxb.setAttribute("aria-label", "Remove box"); C.g.draw.appendChild(db); C.g.box.appendChild(dxb);
      const sy = () => { C.g.box.hidden = dxb.hidden; }; new MutationObserver(sy).observe(dxb, { attributes: true, attributeFilter: ["hidden"] }); sy();
      new MutationObserver(() => { if (dm.textContent) C.toast(dm.textContent, 3500); }).observe(dm, { childList: true, characterData: true, subtree: true }); w._ctl = C; window.PTS_PHCTL = C; } }
  const t = d0, [btn, dx, msg] = d0._els || [t.querySelector(".dbtn"), t.querySelector(".dx"), t.querySelector(".dmsg")]; let on = false, a = null, pid = null, cur = null, sel = null, ed = null; const hint = t.querySelector(".dhint");
  // t808-16: with o.all / o.move, any box still to check can be selected, then moved, resized (corners / edges) or turned (⟳) - finger or mouse
  const list = () => o.all ? o.all() : o.hand().map(b => ({ b, a: 0, rm: true })), unit = () => { const q = cv.getBoundingClientRect(); return cv.width / (q.width || cv.width); };
  window.PTS_DTL = () => ({ cv: [cv.width, cv.height], sel, boxes: list().map(x => ({ b: x.b, a: x.a || 0 })) });   // t809-18: read-only hook for the touch test
  const touch = () => { cv.style.touchAction = on || (sel !== null && o.move) ? "none" : "pan-x pan-y pinch-zoom"; };
  const pnt = e => { const q = cv.getBoundingClientRect(); return [Math.max(0, Math.min(cv.width, (e.clientX - q.left) * cv.width / q.width)), Math.max(0, Math.min(cv.height, (e.clientY - q.top) * cv.height / q.height))]; };
  const render = () => o.paint(sel, cur, ed && ed.r);
  const set = v => { on = v; btn.classList.toggle("gold", on); btn.textContent = on ? "✓ Stop drawing" : "✏️ Draw a box"; cv.classList.toggle("drawing", on); touch(); msg.textContent = on ? "Drag across a part to box it." : ""; };
  btn.onclick = () => { set(!on); sel = null; dx.hidden = true; render(); };
  cv.addEventListener("pointerdown", e => { if (!on && sel !== null && o.move && !ed) { const it = list()[sel], p0 = pnt(e), h = it && BOXED.hit(it.b, it.a, p0, unit());
      if (h) { e.preventDefault(); ed = { h, it, p0, r: null }; pid = e.pointerId; try { cv.setPointerCapture(pid); } catch (x) {} } return; }
    if (!on || a) return; e.preventDefault(); a = pnt(e); pid = e.pointerId; try { cv.setPointerCapture(pid); } catch (x) {} });
  cv.addEventListener("pointermove", e => { if (ed && e.pointerId === pid) { const p1 = pnt(e); if (!ed.r && Math.hypot(p1[0] - ed.p0[0], p1[1] - ed.p0[1]) < 4 * unit()) return; ed.r = BOXED.drag(ed.h, ed.it.b, ed.it.a, ed.p0, p1, cv.width, cv.height); ed.r.i = sel; render(); return; }
    if (!on && sel !== null && o.move && !a && e.pointerType === "mouse") { const it = list()[sel]; cv.style.cursor = it ? BOXED.cursor(BOXED.hit(it.b, it.a, pnt(e), unit())) : ""; }
    if (!a || e.pointerId !== pid) return; const b = pnt(e); cur = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; render(); });
  const end = async (e, ok) => { if (ed && e.pointerId === pid) { const d = ed; ed = null; pid = null; if (!ok || !d.r) return render(); const k = 1 / unit();
      if ((d.r.b[2] - d.r.b[0]) * k < 12 || (d.r.b[3] - d.r.b[1]) * k < 12) { msg.textContent = "Too small."; return render(); } d.moved = true; await o.move(sel, d.r.b, d.r.a, d.h.k); render(); return; }
    if (!a || e.pointerId !== pid) return; const r = cur; a = cur = null; render(); if (!ok || !r) return;
    const q = cv.getBoundingClientRect(); if ((r[2] - r[0]) * q.width / cv.width < 12 || (r[3] - r[1]) * q.height / cv.height < 12) { msg.textContent = "Too small – drag a bigger box."; return; }
    await o.add(r); render(); };
  cv.addEventListener("pointerup", e => end(e, true)); cv.addEventListener("pointercancel", e => end(e, false));
  cv.addEventListener("click", e => { if (on) return; const p0 = pnt(e), L = list(); if (sel !== null && L[sel] && o.move && BOXED.hit(L[sel].b, L[sel].a, p0, unit())) return; let best = null, ba = 1e18;
    L.forEach((it, i) => { const b = it.b, ar = (b[2] - b[0]) * (b[3] - b[1]); if ((it.a ? BOXED.hit(b, it.a, p0, 0.001) : p0[0] >= b[0] && p0[0] <= b[2] && p0[1] >= b[1] && p0[1] <= b[3]) && ar < ba) { best = i; ba = ar; } });
    sel = best; const rm = sel !== null && L[sel].rm; dx.hidden = !rm; hint.hidden = sel === null || !o.move; touch(); msg.textContent = sel === null ? "" : rm && !o.move ? "Tap ✕ Remove box to delete it." : ""; render(); });
  dx.onclick = async () => { const i = sel; sel = null; dx.hidden = true; hint.hidden = true; touch(); msg.textContent = ""; if (i !== null) await o.remove(i); render(); };
  set(false); return { render, msg: s => { msg.textContent = s; }, set }; }
// ---- your photos (after cards exist, single upload and linked-phone batch alike): the photo with its boxes; draw more boxes -> more cards
const HB = (() => {
  const pending = id => document.querySelector(`.pcard[data-id="${id}"]`);
  let gen = 0;   // one panel only (the newest photo), and a newer init() cancels an older one still loading (the old code stacked 3 copies)
  async function init(sid) { const host = $("#myph"); if (!host) return; const my = ++gen; host.innerHTML = ""; window.PTS_HB = { photos: 0 };
    for (const pid of [...new Set(SPH.list(sid))].reverse()) { if (window.RPH_GONE?.has(pid) || window.PTS_DELQ?.has(pid)) continue; const ph = await ZM.photo(pid).catch(() => null); if (my !== gen) return; if (!ph) continue; const maps = await ZM.byPhoto(pid).catch(() => []); if (my !== gen || !host.isConnected) return;
      maps.forEach(m => { const c = pending(m.card); if (c && m.hand && m.hand.length && m.hand.every(Boolean)) { c.classList.add("hand"); if (!c.querySelector(".hbadge")) c.insertAdjacentHTML("afterbegin", `<span class="hbadge">✏ drawn by you</span>`); } });
      await panel(host, sid, ph, maps); PTS_HB.photos++; break; } }
  async function panel(host, sid, ph, maps) {
    const im = await createImageBitmap(new Blob([ph.buf], { type: ph.type })), box = document.createElement("div"); box.className = "card myph";
    box.innerHTML = `<details${maps.some(m => m.hand && m.hand.some(Boolean)) ? " open" : ""}><summary><b>✏️ Missed a part? Draw a box on your photo</b></summary><div class="small muted">Gold = found for you · <span style="color:${HAND}">pink dashed ✏ = drawn by you</span>. Each box you draw becomes a card.</div><canvas class="prev"></canvas></details>`; host.appendChild(box);
    const cv = box.querySelector("canvas"), sc = Math.min(1, 1400 / Math.max(im.width, im.height)), g = cv.getContext("2d"); cv.width = Math.round(im.width * sc); cv.height = Math.round(im.height * sc);
    const nums = () => Object.fromEntries([...document.querySelectorAll(".pcard")].map((c, i) => [c.dataset.id, i + 1]));
    const flat = () => maps.flatMap(m => m.boxes.map((b, j) => ({ m, j, b0: b, b: b.map(v => v * sc), a: BOXLOG.ang(m.pid, b), hand: !!(m.hand && m.hand[j]), done: !pending(m.card) })));
    let F = flat(); const hands = () => F.filter(f => f.hand), ed = () => F.filter(f => !f.done);   // t808-16: every box still to check can be moved / resized / turned here
    const paint = (sel, cur, dr) => { F = flat(); const N = nums(), E = ed(); let hk = 0; g.drawImage(im, 0, 0, cv.width, cv.height);
      const items = F.map(f => ({ b: f.b, a: f.a, hand: f.hand, done: f.done, edit: true, label: f.hand ? "✏" + (++hk) : f.done ? "✓" : String(N[f.m.card] || "") }));
      const si = sel === null || !E[sel] ? null : F.indexOf(E[sel]); if (dr && si !== null) { items[si].b = dr.b; items[si].a = dr.a; } paintBoxes(g, cv.width, items, si);
      if (cur) { g.strokeStyle = HAND; g.lineWidth = Math.max(3, cv.width / 250); g.setLineDash([12, 8]); g.strokeRect(cur[0], cur[1], cur[2] - cur[0], cur[3] - cur[1]); g.setLineDash([]); } };
    const refresh = async () => { const y = scrollY; await route(); scrollTo(0, y); };
    const det = box.querySelector("details"), syncOpen = () => document.body.classList.toggle("hb-open", !!document.querySelector(".myph details[open]")); det.addEventListener("toggle", syncOpen); syncOpen();
    const T = drawTool(det, cv, { hand: () => hands().map(f => f.b), paint, all: () => ed().map(f => ({ b: f.b, a: f.a, rm: f.hand })),
      move: async (i, nb, an, k) => { const f = ed()[i]; if (!f) return; const b = nb.map(v => Math.round(v / sc)), bx = f.m.boxes.slice(); bx[f.j] = b; f.m.boxes = bx; const hand = f.m.hand || bx.map(() => false);
        await ZM.mapCard(f.m.card, f.m.pid, bx, hand); if (an || f.a) BOXLOG.setAng(f.m.pid, f.b0, b, an); if (!hand[f.j]) BOXLOG.adjusted(f.m.pid, f.b0, b); else ZSYNC.log(f.m.pid);
        window.PTS_ADJ = (window.PTS_ADJ || 0) + 1; T.msg(k === "rot" ? `Box turned to ${an || 0}°` : "Box moved"); },
      add: async r => { const b = r.map(v => Math.round(v / sc)); T.msg("Identifying your box…");
        try { const cvs = document.createElement("canvas"); cvs.width = im.width; cvs.height = im.height; cvs.getContext("2d").drawImage(im, 0, 0);
          const P = photoJobs(cvs, [], [b]); P.pid = ph.id; await palette(); await identifyAll([P], { set textContent(x) {} }); const res = await saveCards(sid, P);
          window.PTS_DRAWN = (window.PTS_DRAWN || 0) + 1; if (!res.cards) return T.msg("Not recognised – try a tighter box around one part.");
          toast("Card added for your box"); await refresh(); } catch (e) { T.msg("Could not add it: " + e.message); } },
      remove: async i => { const f = ed()[i]; if (!f || !f.hand) return; const c = pending(f.m.card);
        if (!c) return T.msg("That card is already in your lot list. Change it there.");
        const j = await removeBox(f.m.card, f.m.pid, f.j, sid); if (!j.ok) return T.msg(j.error || "Could not remove it");
        if (j.u) { const UK = "pts2-undo-" + sid; let l = []; try { l = JSON.parse(localStorage.getItem(UK) || "[]"); } catch (e) {} l.push(j.u); try { localStorage.setItem(UK, JSON.stringify(l.slice(-50))); } catch (e) {} }
        toastUndo(j.gone ? "Box and card removed" : "Box removed", j.u && (async () => { const UK = "pts2-undo-" + sid; let l = []; try { l = JSON.parse(localStorage.getItem(UK) || "[]"); } catch (e) {} const i = l.lastIndexOf(l.find(x => x.t === "del" && x.card === j.u.card && x.pid === j.u.pid)); if (i >= 0) l.splice(i, 1); try { localStorage.setItem(UK, JSON.stringify(l)); } catch (e) {} const k = await restoreBox(sid, j.u); toast(k.ok ? "Undone: box back" : (k.error || "Could not undo")); await refresh(); })); await refresh(); } });
    T.render(); }
  return { init }; })();
// review (single upload, before identifying): the photo with the found boxes (gold); ✏️ Draw a box for any part the finder missed; Done identifies everything
function reviewPhoto(cvs, parts, pt, sid, missed0) { return new Promise(resolve => {
  const host = $("#review"); $("#prog .spin").hidden = true;
  pt.textContent = parts.length ? `${parts.length} parts found. Missed one? Draw a box around it, then tap Done.` : "No parts found automatically. Draw a box around each part, then tap Done.";
  host.innerHTML = `<p class="small muted">Gold boxes were found for you. Tap ✏️ Draw a box and drag around any part without a box. Yours are pink and dashed.</p><canvas id="rcv" class="prev"></canvas><div id="rtools"></div>
   <button type="button" class="btn gold big wide" id="r_done">Done · make cards</button><p class="small" id="r_msg"></p>`; host.hidden = false;
  const cv = $("#rcv"), sc = Math.min(1, 1400 / Math.max(cvs.width, cvs.height)); cv.width = Math.round(cvs.width * sc); cv.height = Math.round(cvs.height * sc); const g = cv.getContext("2d");
  const added = [...(missed0 || [])]; const persist = () => RV.setMissed(sid, added).catch(() => {});
  const paint = (sel, cur) => { g.drawImage(cvs, 0, 0, cv.width, cv.height);
    paintBoxes(g, cv.width, [...parts.map((p, i) => ({ b: p.box.map(v => v * sc), label: String(i + 1) })), ...added.map((b, i) => ({ b: b.map(v => v * sc), hand: true, label: "✏" + (i + 1) }))], sel === null ? null : parts.length + sel);
    if (cur) { g.strokeStyle = HAND; g.lineWidth = Math.max(3, cv.width / 250); g.setLineDash([12, 8]); g.strokeRect(cur[0], cur[1], cur[2] - cur[0], cur[3] - cur[1]); g.setLineDash([]); }
    $("#r_msg").textContent = added.length ? `${added.length} box${added.length === 1 ? "" : "es"} drawn by you` : ""; };
  const T = drawTool($("#rtools"), cv, { hand: () => added.map(b => b.map(v => v * sc)), paint, add: r => { added.push(r.map(v => Math.round(v / sc))); persist(); }, remove: i => { added.splice(i, 1); persist(); } });
  // t806: Box finder bar under the drawing tools (phone review and the wide upload review alike). No cards exist yet, so a re-run just swaps
  // the found (gold) boxes; boxes drawn by the sorter stay; Done then identifies the new crops like any new photo.
  if (window.PTSFinderUI) { const fh = document.createElement("div"); fh.id = "rfinder"; $("#rtools").after(fh);
    PTSFinderUI.mount(fh, { canvas: async () => cvs, apply: async prm => { const np = await PTSFinder.detect(cvs, { params: prm }); parts.splice(0, parts.length, ...np);
      try { const r = await RV.get(sid); if (r) { r.parts = np.map(p => ({ box: p.box, crop: p.crop, lab: p.lab, group: p.group, merged: p.merged || null })); await RV.put(r); } } catch (e) {}
      pt.textContent = `${parts.length} parts found (${prm.name}). Missed one? Draw a box around it, then tap Done.`; T.render(); return `${prm.name}: ${parts.length} boxes found · your ${added.length} drawn box${added.length === 1 ? "" : "es"} kept`; } }); }
  window.PTS_REVIEW = { get added() { return added.slice(); }, get parts() { return parts.length; }, get boxes() { return parts.map(p => p.box); }, size: [cvs.width, cvs.height] };
  $("#r_done").onclick = () => { host.hidden = true; host.innerHTML = ""; $("#prog .spin").hidden = false; resolve(added); };
  T.render(); host.scrollIntoView({ block: "start" }); }); }

// t806: re-run the box finder on a photo that already has cards (wide photo toolbar). Uses the photo stored on this device (no re-upload).
// Only found (auto) boxes on cards still in "to check" are replaced; hand-drawn boxes and every card already added to a lot stay untouched.
// New boxes that overlap a kept box are skipped; the rest are identified and saved like a new photo.
async function rerunFinder(sid, pid, im, prm, say) { say = say || (() => {}); const maps = await ZM.byPhoto(pid), inCheck = id => !!document.querySelector(`.pcard[data-id="${id}"]`);
  const keepB = [], drop = []; for (const m of maps) { const hand = m.hand || m.boxes.map(() => false), auto = m.boxes.filter((_, j) => !hand[j]);
    if (!inCheck(m.card) || !auto.length) { keepB.push(...m.boxes); continue; } keepB.push(...m.boxes.filter((_, j) => hand[j])); drop.push({ m, auto: auto.length, hand }); }
  const done = maps.filter(m => !inCheck(m.card)).length;
  if (drop.length) { const all = await Promise.all(drop.map(d => ZM.all(d.m.card))), gone = drop.filter((d, i) => all[i].reduce((n, x) => n + x.boxes.length, 0) - d.auto < 1).length;
    if (!confirm(`Re-run the box finder (${prm.name}) on this photo?\n\n${drop.reduce((n, d) => n + d.auto, 0)} found boxes are replaced: ${gone} card${gone === 1 ? "" : "s"} to check will be removed${drop.length - gone ? `, ${drop.length - gone} will lose pieces` : ""}.\nYour drawn boxes stay.${done ? ` ${done} card${done === 1 ? "" : "s"} already added to lots stay untouched.` : ""}`)) return false; }
  say("Finding parts…"); const cvs = document.createElement("canvas"); cvs.width = im.width; cvs.height = im.height; cvs.getContext("2d").drawImage(im, 0, 0);
  BOXLOG.reset(pid);   // t808E: the new finder boxes become this photo's "found" set
  await Promise.all([PTSFinder.load(), palette()]); let parts = await PTSFinder.detect(cvs, { params: prm });
  const area = b => (b[2] - b[0]) * (b[3] - b[1]), inter = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const n0 = parts.length; parts = parts.filter(p => !keepB.some(k => { const i = inter(p.box, k); return i / (area(p.box) + area(k) - i) >= 0.5 || i >= 0.7 * Math.min(area(p.box), area(k)); }));
  // drop the old found boxes (same rules as deleting a box: a card with nothing left goes, otherwise it counts fewer pieces)
  for (const d of drop) { const all = await ZM.all(d.m.card), total = all.reduce((n, x) => n + x.boxes.length, 0), left = total - d.auto, q = +document.querySelector(`.pcard[data-id="${d.m.card}"]`)?.dataset.qty || total;
    const k = left < 1 ? await api("lot/" + d.m.card, { action: "delete" }) : await api("lot/" + d.m.card, { action: "edit", qty: Math.max(1, q - d.auto) }); if (!k.ok && k._status !== 404) throw new Error(k.error || "could not update a card");
    const hb = d.m.boxes.filter((_, j) => d.hand[j]); if (left < 1 || !hb.length) await ZM.unmap(d.m.card, pid); else await ZM.mapCard(d.m.card, pid, hb, hb.map(() => true)); }
  let r = { cards: 0, unk: 0 }; if (parts.length) { const P = photoJobs(cvs, parts, []); P.pid = pid; await identifyAll([P], { set textContent(x) { say(x); } }); say("Saving cards…"); r = await saveCards(sid, P); }
  window.PTS_RERUN = { preset: prm.name, found: n0, skipped: n0 - parts.length, cards: r.cards, dropped: drop.length };
  const head = r.cards ? `Found ${r.cards} part${r.cards === 1 ? "" : "s"}` : "No new parts found"; window.PTS_FLAST = { pid, at: Date.now(), t: null }; const msg = `${head} · ${prm.name}: ${n0} boxes → ${r.cards} cards${n0 - parts.length ? ` · ${n0 - parts.length} skipped (already boxed)` : ""}${r.unk ? ` · ${r.unk} not recognised` : ""}`; window.PTS_FLAST.t = msg; await route(); return msg; }
