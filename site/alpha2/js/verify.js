// t794: permanent card numbers. Each card gets the next number the first time this browser sees it (in card-id order = creation order);
// the number never changes (not renumbered when cards go to lots or are dropped). Kept per session in localStorage.
window.CNUM = (() => { const K = () => "pts2-cnum-" + ((location.hash.match(/#\/s\/([\w-]+)/) || [])[1] || "x");
  const ld = () => { try { return JSON.parse(localStorage.getItem(K()) || "null") || { n: 0, m: {} }; } catch (e) { return { n: 0, m: {} }; } };
  function of(ids) { const s = ld(), nw = [...new Set(ids.filter(i => i != null && i !== "").map(String))].filter(i => !(i in s.m)).sort((a, b) => +a - +b);
    if (nw.length) { nw.forEach(i => { s.m[i] = ++s.n; }); try { localStorage.setItem(K(), JSON.stringify(s)); } catch (e) {} } return s.m; }
  return { of, get: id => of([id])[String(id)] }; })();
// Verify cards: one card per part + color from a photo. Pinned photo panel with numbered, score-coloured boxes (tap a box -> its card, tap a card -> its box),
// score bar, other matches, mold-variant double-check, side-by-side "our match / your photo" with zoom, color chips + sheet with "Show all colors",
// confirm by tap or swipe-up on the grip bar. Confirmed cards join the session's lot list (same part + color = one lot).
const chip = (id, on) => `<button type="button" class="chip${on ? " on" : ""}" data-c="${id}" title="${esc(cname(id))}"><i style="background:#${crgb(id)}"></i><span>${esc(cname(id))}</span></button>`;
// short colour codes for the quick tiles (full name in tooltip / aria-label)
const CAB = { "White": "WHT", "Black": "BLK", "Light Bluish Gray": "LBG", "Dark Bluish Gray": "DBG", "Light Gray": "LGY", "Dark Gray": "DGY", "Metallic Silver": "METSL", "Metallic Gold": "METGD", "Pearl Gold": "PGLD", "Flat Silver": "FSLV", "Tan": "TAN", "Dark Tan": "DTAN", "Red": "RED", "Dark Red": "DRED", "Blue": "BLU", "Dark Blue": "DBLU", "Green": "GRN", "Dark Green": "DGRN", "Yellow": "YEL", "Orange": "ORG", "Brown": "BRN", "Reddish Brown": "RBRN", "Lime": "LIM", "Medium Blue": "MBLU", "Pink": "PNK", "Purple": "PUR" };
const cabbr = id => { const n = cname(id); if (CAB[n]) return CAB[n]; const w = n.replace(/[^A-Za-z ]/g, "").split(/\s+/).filter(Boolean);
  const one = x => (x[0] + x.slice(1).replace(/[aeiou]/gi, "")).slice(0, 3).toUpperCase(); if (!w.length) return String(id);
  if (w.length === 1) return one(w[0]); const pre = { Trans: "T", Metallic: "MET", Pearl: "P", Chrome: "CH", Satin: "S", Glitter: "G" };
  return ((pre[w[0]] ?? w[0][0].toUpperCase()) + w.slice(1, -1).map(x => x[0].toUpperCase()).join("") + one(w[w.length - 1])).slice(0, 6); };
const qchip = (id, on) => `<button type="button" class="chip qc${on ? " on" : ""}" data-c="${id}" title="${esc(cname(id))}" aria-label="${esc(cname(id))}" data-full="${esc(cname(id))}"><i style="background:#${crgb(id)}"></i><span aria-hidden="true">${esc(cabbr(id))}</span></button>`;
const quickIds = c => [c.color, ...(c.color_guesses || []).filter(x => x !== c.color)].filter((x, i, a) => a.indexOf(x) === i).slice(0, 4);   // t808-14: 4 tiles + "Show all colors" (was 5) compact tiles, one row
const altHTML = c => { const as = (c.alts || []).filter(a => a.id !== c.part).slice(0, 3);
  return as.length ? `<div class="small muted">Other matches</div><div class="chips">${as.map(a => `<button type="button" class="chip alt" data-p="${esc(a.id)}" data-n="${esc(a.name || "")}"><img src="${ref(a.id)}" alt="" onerror="this.style.visibility='hidden'"><span><b>${esc((a.name || "Unnamed part").slice(0, 28))}</b> <small class="mono muted">${esc(a.id)}</small> <small class="muted">${Math.round((a.score || 0) * 100)}%</small></span></button>`).join("")}</div>` : ""; };
// t808-13: show each card's permanent number on its Our match picture (all widths; before, phones only got it for the photo on screen)
const PNO_ALL = N => $$(".pcard .pno").forEach(b => { const n = N[b.closest(".pcard").dataset.id]; if (n) { b.textContent = n; b.hidden = false; } });
const scoreCls = v => v >= 0.8 ? "hi" : v >= 0.7 ? "mid" : "lo";
const scoreHTML = v => { const p = Math.round((+v || 0) * 100), k = scoreCls(v);
  return `<div class="score ${k}" title="match score"><span class="sbar"><i style="width:${p}%"></i></span>${k === "lo" ? `<span class="warn small flagl">⚠ Low match ${p}%: double-check</span>` : `<span class="small">${k === "hi" ? "Sure" : "Likely"} · match ${p}%</span>`}</div>`; };
const cardHTML = c => `<div class="pcard" data-id="${c.id}" data-part="${esc(c.part)}" data-color="${c.color}" data-qty="${c.qty}">
 <button type="button" class="colorbtn"><i style="background:#${crgb(c.color)}"></i><span class="cn">${esc(cname(c.color))}</span><small>change ▾</small></button>
 <div class="quick">${quickIds(c).map(id => qchip(id, id === c.color)).join("")}</div>
 <div class="pinfo"><div class="pn mono"><span class="xg"><span class="pnum">${esc(c.part)}</span>${extA(c.part, c.color)}</span></div><div class="nm">${esc(c.name)}</div>
 <div class="qty"><button type="button" class="qbtn minus" aria-label="one less">−</button><b>${c.qty}</b><button type="button" class="qbtn plus" aria-label="one more">+</button></div>${scoreHTML(c.confidence)}</div>
 <div class="altbox">${altHTML(c)}</div>
 <div class="pcmp"><div class="ptile"><button type="button" class="pno ${scoreCls(c.confidence)}" hidden aria-label="show this part on the photo"></button><img class="mimg" ${picAttrs(c.part, c.color, c.crop)} alt="matched part" draggable="false"><span>Our match</span></div>${c.crop ? `<div class="pcrop"><img src="${c.crop}" alt="photo of this part" draggable="false"><span>Your photo</span></div>` : ""}</div>
 <div class="mold" hidden></div>
 <div class="pact"><button type="button" class="btn gold ok">✓ Approve</button><button type="button" class="btn ghost drop">Drop</button></div><div class="grip" aria-label="swipe up here to confirm">⇡ swipe up here to confirm</div></div>`;

// ---- color sheet (shared by cards and lots): best guesses, the colors the part is made in, and every color behind "Show all colors"
const CS_HTML = `<dialog id="cs" class="sheet"><div class="card"><div class="cshead"><h3>Color for <span id="cs_part" class="mono"></span></h3><button type="button" class="btn ghost small" id="cs_x" aria-label="Close">✕</button></div>
  <input id="cs_q" aria-label="Search colors" type="search" enterkeyhint="done" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Type to search colors" autocomplete="off">
  <div id="cs_body"></div><label class="small tick"><input type="checkbox" id="cs_all"> Show all colors</label></div></dialog>`;
const CS = (() => { let cur = null, known = [], y = 0; const vv = window.visualViewport;
  const render = () => { const q = $("#cs_q").value.trim().toLowerCase(), all = $("#cs_all").checked || !known.length, match = id => !q || cname(id).toLowerCase().includes(q) || String(id) === q, byName = (a, b) => cname(a).localeCompare(cname(b));
    const sug = [cur.color, ...(cur.guesses || [])].filter((x, i, a) => a.indexOf(x) === i && match(x)), kn = known.filter(x => !sug.includes(x) && match(x)).sort(byName);
    const rest = all ? PAL.map(p => p.id).filter(x => !sug.includes(x) && !kn.includes(x) && match(x)).sort(byName) : [];
    $("#cs_body").innerHTML = (sug.length ? `<p class="small muted">Best guesses from the photo</p><div class="chips">${sug.map(x => chip(x, x === cur.color)).join("")}</div>` : "") +
      (known.length ? `<p class="small muted">Made in ${known.length} colors</p><div class="chips">${kn.map(x => chip(x, x === cur.color)).join("") || '<span class="small muted">no match</span>'}</div>` : `<p class="small warn">No known-color data for this part. Showing all colors.</p>`) +
      (rest.length ? `<p class="small muted">All other colors</p><div class="chips">${rest.map(x => chip(x, x === cur.color)).join("")}</div>` : "");
    $$("#cs_body .chip").forEach(b => b.onclick = () => { $("#cs").close(); cur.pick(+b.dataset.c); }); };
  const place = () => { const d = $("#cs"); if (!d?.open) return; const h = vv ? vv.height : innerHeight, top = vv ? vv.offsetTop : 0; Object.assign(d.style, { position: "fixed", margin: "0 auto", left: "0", right: "0", top: "auto", bottom: Math.max(0, innerHeight - h - top) + "px" }); d.querySelector(".card").style.maxHeight = Math.round(h * 0.82) + "px"; };
  if (vv) { vv.addEventListener("resize", place); vv.addEventListener("scroll", place); }
  const lock = () => { y = scrollY; Object.assign(document.body.style, { position: "fixed", top: -y + "px", left: "0", right: "0", width: "100%" }); };
  const unlock = () => { Object.assign(document.body.style, { position: "", top: "", left: "", right: "", width: "" }); scrollTo(0, y); };
  function wire() { $("#cs").onclose = unlock; $("#cs_x").onclick = () => $("#cs").close(); $("#cs_all").onchange = render; $("#cs_q").onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
    let raf = 0; $("#cs_q").oninput = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const f = document.activeElement === $("#cs_q"); render(); if (f) $("#cs_q").focus({ preventScroll: true }); }); }; }
  return { wire, open: async o => { cur = o; $("#cs_part").textContent = o.part; $("#cs_q").value = ""; $("#cs_all").checked = !!o.all; known = (await partInfo(o.part)).colors || []; render(); lock(); $("#cs").showModal(); place(); } }; })();

// t799b: one card added -> a toast with "See lot list" (smooth scroll to #lots) and the new lot row flashes for about 1 s
// t808-6: Drop = the card and all its boxes go together; 8 s Undo brings both back (nothing reached the server yet); then the server drops the card, its boxes, and the box log marks them "dropped" (not for training)
window.PTS_DROPS = window.PTS_DROPS || new Set(); const DROPQ = new Map();
async function dropCommit(id) { const d = DROPQ.get(id); if (!d) return; DROPQ.delete(id); clearTimeout(d.t); const j = await api("lot/" + id, { action: "delete", drop: true }).catch(() => ({}));
  if (!j.ok) { PTS_DROPS.delete(id); d.el.classList.remove("dropping"); d.el.hidden = false; window.WP?.regroup?.(); return toast(j.error || "Could not drop the card"); }
  for (const m of await ZM.all(id)) { await BOXLOG.drop(m.pid, id, m.boxes, m.hand); await ZM.unmap(id, m.pid); ZSYNC.push(id, m.pid); } d.el.remove(); window.PTS_DROPPED = (window.PTS_DROPPED || 0) + 1; }
function dropCard(el) { const id = +el.dataset.id; el.classList.add("dropping"); PTS_DROPS.add(id); setTimeout(() => { if (PTS_DROPS.has(id)) el.hidden = true; }, 260); PH.done(id, true); window.PTS_LEFT?.(); window.WP?.regroup?.();
  const t = setTimeout(() => dropCommit(id), 8000); DROPQ.set(id, { el, t });
  $$(".toast").forEach(x => x.remove()); const tt = document.createElement("div"); tt.className = "toast"; tt.setAttribute("role", "status"); tt.innerHTML = `Card dropped · <button type="button" class="tundo">Undo</button>`; document.body.appendChild(tt); setTimeout(() => tt.remove(), 8000);
  tt.querySelector(".tundo").onclick = () => { tt.remove(); const d = DROPQ.get(id); if (!d) return; clearTimeout(d.t); DROPQ.delete(id); PTS_DROPS.delete(id); el.hidden = false; el.classList.remove("dropping"); PH.undone?.(id); window.PTS_LEFT?.(); window.WP?.regroup?.(); window.PTS_UNDROP = (window.PTS_UNDROP || 0) + 1; }; }
addEventListener("pagehide", () => { for (const id of DROPQ.keys()) { const sid = (location.hash.match(/#\/s\/([\w-]+)/) || [])[1]; fetch("/alpha2/api/lot/" + id, { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "delete", drop: true, sid }) }); } });
function lotToast(msg) { $$(".toast").forEach(x => x.remove()); const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status");
  t.innerHTML = `${esc(msg)} · <button type="button" class="tundo tlots">See lot list</button>`; document.body.appendChild(t); const tm = setTimeout(() => t.remove(), matchMedia("(max-width:999px)").matches ? 2200 : 5000);   // t821: phone pill hides after ~2 s
  t.querySelector(".tlots").onclick = () => { clearTimeout(tm); t.remove(); $("#lots")?.scrollIntoView({ behavior: "smooth", block: "start" }); }; }
async function lotFlash(part, col) { for (let i = 0; i < 20; i++) { const r = [...document.querySelectorAll("#lots .lot")].find(x => x.dataset.part === part && x.dataset.color === String(col));
  if (r) { r.classList.remove("flash"); void r.offsetWidth; r.classList.add("flash"); setTimeout(() => r.classList.remove("flash"), 1100); return; } await new Promise(z => setTimeout(z, 150)); } }
function wireCards(cards, onConfirmed) {
  const byId = Object.fromEntries(cards.map(c => [c.id, c])), els = $$(".pcard");
  // t783: on wide screens with folded photo rows (.pcol), the button and its count cover only the open photo's cards; folded cards still count in "to check"
  const live = () => $$(".pcard:not(.going):not(.dropping)"), folded = () => $$(".pcard.pcol").length > 0, openCards = () => live().filter(c => !c.classList.contains("pcol"));
  // t801: once nothing is left to check and there are lots, offer Finish (never finishes by itself)
  const rtf = n => { const has = document.querySelectorAll("#lots .lot").length > 0, sec = $("#checksec"); let b = $("#rtfban"); if (n || !has || !sec) { b?.remove(); return; }
    if (!b) { sec.insertAdjacentHTML("beforebegin", `<div id="rtfban" class="card rtfban" role="status"><span><b>Everything is checked.</b> Ready to finish this session?</span><button type="button" class="btn gold" id="rtfgo">Finish…</button></div>`);
      $("#rtfgo").onclick = () => { const ff = $("#ff"); if (!ff) return; ff.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => ff.querySelector("input,select,button")?.focus({ preventScroll: true }), 350); }; } };
  const left = () => { const n = live().length, f = folded(), k = f ? openCards().length : n, ca = $("#confirmall"); if (!ca || !$("#pend")) return; $("#pend").textContent = n ? `${n} to check` : window.PTS_FINDING?.size ? "Finding parts…" : "all checked"; rtf(n);
    ca.innerHTML = `✓ Approve all <span id="ca_n">${n}</span> card${n === 1 ? "" : "s"} in this session`; void k;   // t808-6: always session-wide; per-photo buttons sit on the photo rows
    ca.hidden = !n; $("#verhint").hidden = !n; if (!n) $("#checksec")?.classList.add("empty"); window.PTS_CA = { n, open: k, folded: f }; };
  const recount = () => { window.WP?.regroup?.(); left(); };
  window.PTS_LEFT = left;
  let bulk = false;
  const confirmCard = async el => { if (el.classList.contains("going")) return false; el.classList.add("going"); let j = await api("lot/" + el.dataset.id, { action: "confirm", qty: +el.dataset.qty || 1, dupcheck: !bulk });
    if (j.dup) { const ch = await DRWUI.dupAsk(j); j = ch ? await api("lot/" + el.dataset.id, { action: "confirm", qty: +el.dataset.qty || 1, ...ch }) : { error: "Not added" }; }   // t822
    if (j.offline) { el.classList.remove("going"); OQ.add(+el.dataset.id, +el.dataset.qty || 1); if (!bulk) toast("Saved offline — will sync when you're back online", 3500); return false; }   // t903: offline approve is queued
    if (!j.ok) { el.classList.remove("going"); toast(j.error || "Could not add the lot"); return false; } PH.done(+el.dataset.id, !bulk); setTimeout(() => el.remove(), 260); if (!bulk) { recount(); const q = +el.dataset.qty || 1, part = el.dataset.part, col = el.dataset.color; Promise.resolve(onConfirmed()).then(() => lotFlash(part, col)); lotToast(`Added ${q}× to lots`); } return true; };
  window.PTS_APPROVE = async els => { await Q; let added = 0; bulk = true; for (const el of els) if (await confirmCard(el)) added++; bulk = false; recount(); onConfirmed(); if (!added && OQ.list().length && navigator.onLine === false) toast("Saved offline — will sync when you're back online", 3500); else toast(`Approved ${added} card${added === 1 ? "" : "s"}`); window.WP?.regroup?.(); return added; };   // t808-6: one photo's Approve N
  const ca = $("#confirmall"); ca.onclick = async () => { ca.disabled = true; await new Promise(r => setTimeout(r, 400)); await Q; const todo = live(); let added = 0; bulk = true; for (const el of todo) if (await confirmCard(el)) added++; bulk = false; ca.disabled = false; recount(); onConfirmed(); if (!added && OQ.list().length && navigator.onLine === false) toast("Saved offline — will sync when you're back online", 3500); else toast(`Added ${added} card${added === 1 ? "" : "s"} to the lot list`); };
  const setCard = (el, j) => { el.dataset.part = j.part; el.dataset.color = j.color; const c = byId[el.dataset.id]; Object.assign(c, { part: j.part, name: j.name, color: j.color });
    el.querySelector(".pn").innerHTML = `<span class="xg"><span class="pnum">${esc(j.part)}</span>${extA(j.part, j.color)}</span>`; el.querySelector(".nm").textContent = j.name; { const nm = el.querySelector(".nm"); nm.title = j.name || ""; nm.onclick = () => nm.classList.toggle("nmfull"); } el.querySelector(".colorbtn i").style.background = "#" + crgb(j.color); el.querySelector(".colorbtn .cn").textContent = cname(j.color);
    el.querySelectorAll(".mimg, .pimg img").forEach(i => setPic(i, j.part, j.color)); { const q = el.querySelector(".quick"); if (!(matchMedia("(max-width:999px)").matches && q.querySelector(`.chip[data-c="${c.color}"]`))) q.innerHTML = quickIds(c).map(x => qchip(x, x === c.color)).join(""); } wireQuick(el); fixQuick(el); };
  const edit = async (el, patch, msg) => { const j = await api("lot/" + el.dataset.id, { action: "edit", ...patch }); if (!j.ok) return toast(j.error || "Could not save"); if (j.merged_into) { await ZM.remap(+el.dataset.id, j.merged_into); toast(`Joined the ${j.part} card (now ${j.qty})`); const y = scrollY; await route(); scrollTo(0, y); return j; } setCard(el, j); if (msg) toast(msg(j)); return j; };
  const setColor = (el, id) => { (window.PTS_COLSRC = window.PTS_COLSRC || []).push({ part: el.dataset.part, color: id, src: "manual" }); return edit(el, { color: id }); };   // t808: color source kept in memory only
  // t807: tiles only in colors the part is known in (guesses first, then most used); a warning when the card's color is not one of them; "Show all colors" opens the full sheet
  const fixQuick = async el => { const c = byId[el.dataset.id]; if (!c) return; const part = el.dataset.part, col = +el.dataset.color, info = await partInfo(part); if (el.dataset.part !== part) return;
    const q = el.querySelector(".quick"); el.querySelector(".qwarn")?.remove(); if (!info.known) return; const k = info.colors, ok = k.includes(col);
    const ids = [...(ok ? [col] : []), ...(c.color_guesses || []).filter(x => k.includes(x)), ...k].filter((x, i, a) => a.indexOf(x) === i).slice(0, 4);
    { const prev = [...q.querySelectorAll(".chip[data-c]")].map(b => +b.dataset.c); if (matchMedia("(max-width:999px)").matches && ok && prev.includes(col) && q.dataset.qp === part) { q.querySelectorAll(".chip[data-c]").forEach(b => { const on = +b.dataset.c === col; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }); wireQuick(el); return; } q.dataset.qp = part; }   // t819: phone: chips keep their places, the picked one is only highlighted
    q.innerHTML = (ok ? "" : qchip(col, true)) + ids.map(x => qchip(x, x === col)).join("") + `<button type="button" class="qall">Show all colors</button>`; wireQuick(el);
    q.querySelector(".qall").onclick = () => CS.open({ part, color: +el.dataset.color, guesses: c.color_guesses, all: true, pick: id => setColor(el, id) });
    if (!ok) q.insertAdjacentHTML("afterend", `<p class="qwarn small warn">⚠ ${esc(cname(col))} is not a known color for this part. Double-check.</p>`); };
  const wireQuick = el => el.querySelectorAll(".quick .chip").forEach(b => b.onclick = async () => { const id = +b.dataset.c; await setColor(el, id); });
  const setPart = async (el, part, name) => { const j = await edit(el, { part, name: name || (await partInfo(part)).name || "" }, j => `Set to ${j.part} (color and qty kept)`); if (j) { el.querySelector(".altbox").innerHTML = altHTML(byId[el.dataset.id]); wireAlts(el); renderMold(el); } };
  const wireAlts = el => el.querySelectorAll(".chip.alt").forEach(b => b.onclick = () => setPart(el, b.dataset.p, b.dataset.n));
  // t808-12 (Option C): "Is it this or this?" side-by-side compare of the selected part and its mold variant(s); tap one = setPart. The "Other matches" list stays as it is.
  const MOLD_ONLY = { "3001": ["3001old"] };   // t819: phone: parts whose compare box shows only these variants (3001 had 10 incl. special/BHO)
  async function renderMold(el) { const box = el.querySelector(".mold"), mm = await moldMap(), me = mm[el.dataset.part], vs = (me?.v || []).filter(v => !/undetermined/i.test(v[1])).filter(v => !(matchMedia("(max-width:999px)").matches && MOLD_ONLY[el.dataset.part]) || MOLD_ONLY[el.dataset.part].includes(v[0])), name = el.querySelector(".nm").textContent;
    if (!vs.length) { box.hidden = true; box.innerHTML = ""; return; }
    const c = byId[el.dataset.id] || {}, col = +el.dataset.color, sc = id => { const a = (c.alts || []).find(a => a.id === id); return a ? `<span class="sc">${Math.round((a.score || 0) * 100)}% scan</span>` : ""; };
    const tile = (p, nm, diff, on) => `<button type="button" class="cmpc${on ? " on" : ""}" data-p="${esc(p)}" data-n="${esc(nm)}" aria-pressed="${on}"><img ${picAttrs(p, col)} alt=""><b class="mono">${esc(p)}</b> ${on ? "✓ Selected" : '<span class="muted">tap to pick</span>'}<br><span class="diff">${esc(diff || nm)}</span>${sc(p) ? "<br>" + sc(p) : ""}</button>`;
    const SAME = /^same name/i, flip = o => /^without\s+\S/i.test(o) ? o.replace(/^without/i, "with") : /^with\s+\S/i.test(o) ? o.replace(/^with/i, "without") : "";
    const fix = (d, others) => d && !SAME.test(d) ? d : (others.map(flip).find(Boolean) || "same name, the mold differs");
    const raw = vs.map(v => v[2] || moldDiff(name, v[1])), myD = fix(me.d, raw), ds = raw.map((d, k) => fix(d, [myD]));
    box.innerHTML = `<b>⚠ Is it this or this?</b><div class="cmpr">${tile(el.dataset.part, name, myD, true)}${vs.map((v, k) => tile(v[0], v[1], ds[k], false)).join("")}</div><div class="small cmph">Turn the part over and compare: ${esc([myD, ...ds].join(" or "))}?</div>`;
    box.hidden = false; box.querySelectorAll(".cmpc:not(.on)").forEach(b => b.onclick = () => setPart(el, b.dataset.p, b.dataset.n)); }
  els.forEach(el => {
    el.querySelector(".ok").onclick = () => confirmCard(el);
    el.querySelector(".drop").onclick = () => dropCard(el);
    let qt = null; const bump = d => { const q = Math.max(1, (+el.dataset.qty || 1) + d); el.dataset.qty = q; el.querySelector(".qty b").textContent = q; el.querySelector(".minus").disabled = q <= 1; clearTimeout(qt); qt = setTimeout(() => api("lot/" + el.dataset.id, { action: "edit", qty: q }), 350); };
    el.querySelector(".minus").onclick = () => bump(-1); el.querySelector(".plus").onclick = () => bump(1); el.querySelector(".minus").disabled = +el.dataset.qty <= 1;
    const grip = el.querySelector(".grip"); let y0 = null, dy = 0;   // swipe-up confirm only from the grip bar; the rest of the card scrolls the page
    grip.addEventListener("touchstart", e => { y0 = e.touches[0].clientY; dy = 0; el.style.transition = "none"; }, { passive: true });
    grip.addEventListener("touchmove", e => { if (y0 === null) return; dy = Math.min(0, e.touches[0].clientY - y0); if (dy < -8) { e.preventDefault(); el.style.transform = `translateY(${dy}px)`; el.style.opacity = 1 + dy / 300; } }, { passive: false });
    grip.addEventListener("touchend", () => { if (y0 === null) return; el.style.transition = el.style.transform = el.style.opacity = ""; if (dy < -90) confirmCard(el); y0 = null; });
    el.querySelector(".colorbtn").onclick = () => { const c = byId[el.dataset.id]; CS.open({ part: el.dataset.part, color: +el.dataset.color, guesses: c.color_guesses, pick: id => setColor(el, id) }); };
    const pc = el.querySelector(".pcrop"); if (pc) pc.onclick = e => { e.stopPropagation(); if (matchMedia("(min-width:1000px)").matches) el.dispatchEvent(new MouseEvent("click", { bubbles: true })); else goBox(+el.dataset.id); };   // t906: desktop: same as clicking the card (photo zooms to its box)   // t808C: back to t776/t781: the crop shows its box on the large photo (no zoom overlay)
    wireQuick(el); fixQuick(el); wireAlts(el); renderMold(el); });
  try { PNO_ALL(CNUM.of($$(".pcard").map(c => c.dataset.id))); } catch (e) {}
  left();
}

// ---- pinned photo panel: the newest photo with its boxes, numbered and coloured by score (gold sure/likely, red low, teal ✓ done)
let PH_RZ = 0;
const PH = (() => { let MS = [], PID = null, im = null, items = [], sel = null, view = null, small = sessionStorage.getItem("pts2_ph_small") === "1", hid = sessionStorage.getItem("pts2_ph_hid") === "1", strip = false; const el = () => $("#photo");
  async function init(cards) { const host = el(); if (!host) return; im = null; items = []; sel = null; host.hidden = true;
    const ms = []; for (const c of cards) { const m = await ZM.get(c.id).catch(() => null); if (m) { m.recs = await ZM.all(c.id).catch(() => null); if (!m.recs || !m.recs.length) delete m.recs; ms.push({ c, m }); } }
    ms.forEach(({ c, m }) => { const ce = document.querySelector(`.pcard[data-id="${c.id}"] .pinfo`), nb = m.sources.reduce((n, x) => n + x.n, 0); if (!ce || ce.querySelector(".srcs")) return;   // t748: where a grouped card's pieces came from
      if (m.sources.length > 1 || nb > 1) ce.insertAdjacentHTML("beforeend", `<div class="small muted srcs">From ${m.sources.length} photo${m.sources.length === 1 ? "" : "s"} · ${nb} box${nb === 1 ? "" : "es"}</div>`); });
    MS = ms; if (!ms.length) return dock();
    $$(".pcard").forEach(c => c.addEventListener("click", e => { if (matchMedia("(min-width:1000px)").matches || e.target.closest("button,input,.pcrop,.chip,a,select,textarea")) return; pick(+c.dataset.id, false, true); }));   // t765: the whole card
    if (!PH_RZ) { PH_RZ = 1; addEventListener("resize", () => PH.fit()); addEventListener("scroll", () => PH.strip(), { passive: true }); }
    await showPid(ms.reduce((a, x) => x.m.photo.t > a.photo.t ? x.m : a, ms[0].m).pid); }
  // t776b: the panel shows one photo at a time; a card from another photo switches the panel to that photo
  async function showPid(pid) { const host = el(); if (!host) return; const mine = MS.filter(x => x.m.recs ? x.m.recs.some(r => r.pid === pid) : x.m.pid === pid); if (!mine.length) return; PID = pid;
    const ph = mine[0].m.recs ? await ZM.photo(pid) : mine[0].m.photo; im = await createImageBitmap(ph.blob || new Blob([ph.buf], { type: ph.type }));
    const NM = CNUM.of([...$$(".pcard").map(c => c.dataset.id), ...mine.map(x => x.c.id)]); PNO_ALL(NM);   // t808-13: every card keeps its number at every width
    items = mine.map((x, i) => ({ id: x.c.id, n: NM[String(x.c.id)], k: scoreCls(x.c.confidence), boxes: (x.m.recs ? x.m.recs.find(r => r.pid === pid).boxes : x.m.boxes), done: false })); const nph = new Set(MS.flatMap(x => x.m.recs ? x.m.recs.map(r => r.pid) : [x.m.pid])).size;
    items.forEach(it => { const b = document.querySelector(`.pcard[data-id="${it.id}"] .pno`); if (b) { b.textContent = it.n; b.hidden = false; b.onclick = e => { e.stopPropagation(); pick(it.id, false); host.scrollIntoView?.({ block: "nearest" }); }; } });
    host.className = "card photop" + (window.RPH_NEW && !matchMedia("(min-width:1000px)").matches && RPH_NEW.delete(pid) ? " fadein" : ""); host.innerHTML = `<div class="phead small"><span><b>Your photo</b>${nph > 1 ? ` · ${nph} photos` : ""} · tap a box to jump to its card</span>${phNav(pid)}<span class="phbtns"><button type="button" class="btn small ghost danger" id="ph_del">🗑 Delete photo</button><button type="button" class="btn small ghost" id="ph_sz">${small ? "Bigger" : "Smaller"}</button>${PHONE() ? `<button type="button" class="btn small ghost" id="ph_hide" aria-pressed="${hid}">${hid ? "Show photo" : "Hide photo"}</button>` : ""}</span></div><canvas id="pcv"></canvas>`; host.hidden = false;
    $("#ph_del").onclick = () => askDeletePhoto(pid);
    host.classList.toggle("phhid", PHONE() && hid); host.classList.toggle("strip", PHONE() && strip && !hid); if ($("#ph_hide")) $("#ph_hide").onclick = () => { hid = !hid; sessionStorage.setItem("pts2_ph_hid", hid ? "1" : "0"); $("#ph_hide").textContent = hid ? "Show photo" : "Hide photo"; $("#ph_hide").setAttribute("aria-pressed", hid); host.classList.toggle("phhid", hid); host.classList.toggle("strip", strip && !hid); fit(); };
    $("#ph_sz").onclick = () => { small = !small; sessionStorage.setItem("pts2_ph_small", small ? "1" : "0"); $("#ph_sz").textContent = small ? "Bigger" : "Smaller"; fit(); };
    const cv = $("#pcv"); cv.onclick = e => { const q = cv.getBoundingClientRect(), x = (e.clientX - q.left - view.ox) / view.s + view.x0, y = (e.clientY - q.top - view.oy) / view.s + view.y0;
      const hit = items.filter(it => !it.done && it.boxes.some(b => x >= b[0] - 8 && x <= b[2] + 8 && y >= b[1] - 8 && y <= b[3] + 8)).sort((a, b) => area(a) - area(b))[0]; pick(hit ? hit.id : null, !!hit); };
    wireSwipe(host, cv, pid); fit(); }
  // t817: phone-only photo carousel — swipe sideways on the top photo (or ‹ ›) to move between the session's photos
  const PHONE = () => matchMedia("(max-width:999px)").matches;
  function pids() { const seen = new Map(); MS.forEach((x, i) => (x.m.recs ? x.m.recs.map(r => r.pid) : [x.m.pid]).forEach(p => { if (!seen.has(p)) seen.set(p, x.m.photo && x.m.pid === p && x.m.photo.t != null ? x.m.photo.t : 1e15 + i); })); return [...seen.keys()].sort((a, b) => seen.get(a) - seen.get(b)); }
  function phNav(pid) { if (!PHONE()) return ""; const ps = pids(); if (ps.length < 2) return ""; const i = ps.indexOf(pid);
    return `<span class="phnav" role="group" aria-label="Photos"><button type="button" class="btn small ghost phprev" aria-label="Previous photo"${i <= 0 ? " disabled" : ""}>‹</button><span class="phpos" aria-live="polite">${i + 1} / ${ps.length}</span><button type="button" class="btn small ghost phnext" aria-label="Next photo"${i >= ps.length - 1 ? " disabled" : ""}>›</button></span>`; }
  async function go(d) { if (!PHONE()) return; const ps = pids(), i = ps.indexOf(PID), j = i + d; if (i < 0 || j < 0 || j >= ps.length) return; sel = null; $$(".pcard.sel").forEach(c => c.classList.remove("sel"));
    await showPid(ps[j]); const h = el(); if (h && !matchMedia("(prefers-reduced-motion: reduce)").matches) { h.classList.remove("phslide", "phslidel"); void h.offsetWidth; h.classList.add(d > 0 ? "phslide" : "phslidel"); } const g = document.querySelector(`#cards .phgrp[data-pid="${ps[j]}"]:not(.open)`); if (g) g.click(); }
  function wireSwipe(host, cv, pid) { $$(".pcard.phon").forEach(c => c.classList.remove("phon")); if (!PHONE() || pids().length < 2) return;
    items.forEach(it => document.querySelector(`.pcard[data-id="${it.id}"]`)?.classList.add("phon"));
    host.querySelector(".phprev").onclick = () => go(-1); host.querySelector(".phnext").onclick = () => go(1);
    let t0 = null; cv.addEventListener("touchstart", e => { t0 = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
    cv.addEventListener("touchend", e => { if (!t0) return; const t = e.changedTouches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y; t0 = null; if (Math.abs(dx) >= 45 && Math.abs(dx) > 1.5 * Math.abs(dy)) { e.preventDefault(); go(dx < 0 ? 1 : -1); } }); }
  window.PTS_PHGO = go;
  const area = it => it.boxes.reduce((a, b) => a + (b[2] - b[0]) * (b[3] - b[1]), 0);
  function fit() { const host = el(), cv = $("#pcv"); if (!host || host.hidden || !cv || !im) return dock();
    const bs = items.flatMap(it => it.boxes); let [x0, y0, x1, y1] = [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))];
    const mg = 0.06 * Math.max(x1 - x0, y1 - y0); x0 = Math.max(0, x0 - mg); y0 = Math.max(0, y0 - mg); x1 = Math.min(im.width, x1 + mg); y1 = Math.min(im.height, y1 + mg);
    const W = host.clientWidth - 12, H = Math.round(innerHeight * (small ? 0.15 : 0.24)), s = Math.min(W / (x1 - x0), H / (y1 - y0)), dpr = devicePixelRatio || 1;
    cv.style.width = W + "px"; cv.style.height = H + "px"; cv.width = W * dpr; cv.height = H * dpr; view = { x0, y0, x1, y1, s, ox: (W - (x1 - x0) * s) / 2, oy: (H - (y1 - y0) * s) / 2, W, H, dpr }; draw(); dock(); }
  function draw() { const cv = $("#pcv"); if (!cv || !view) return; const g = cv.getContext("2d"), { x0, y0, x1, y1, s, ox, oy, W, H, dpr } = view;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = "#14282a"; g.fillRect(0, 0, W, H); g.drawImage(im, x0, y0, x1 - x0, y1 - y0, ox, oy, (x1 - x0) * s, (y1 - y0) * s);
    const R = b => [ox + (b[0] - x0) * s, oy + (b[1] - y0) * s, (b[2] - b[0]) * s, (b[3] - b[1]) * s];
    if (sel !== null) { g.fillStyle = `rgba(0,0,0,${0.4 * dimK})`; g.fillRect(0, 0, W, H); items.find(x => x.id === sel)?.boxes.forEach(b => { const [x, y, w, h] = R(b); g.drawImage(im, b[0], b[1], b[2] - b[0], b[3] - b[1], x, y, w, h); }); }
    for (const it of [...items].sort((a, b) => (a.id === sel) - (b.id === sel))) { const on = it.id === sel, col = it.done ? "#0E4A4F" : it.k === "lo" ? "#e0245e" : "#F2B233";
      it.boxes.forEach((b, j) => { const [x, y, w, h] = R(b); g.lineWidth = on ? 4 : 2; g.strokeStyle = on ? "#fff" : col; if (it.done) g.setLineDash([5, 4]); g.strokeRect(x, y, w, h); g.setLineDash([]);
        if (on) { g.lineWidth = 2; g.strokeStyle = col; g.strokeRect(x - 3, y - 3, w + 6, h + 6); } if (j) return;
        const t = it.done ? "✓" : String(it.n), r = on ? 12 : 10; g.beginPath(); g.arc(x + 2, y + 2, r, 0, 7); g.fillStyle = it.done ? "#0E4A4F" : col; g.fill();
        g.fillStyle = it.done || it.k === "lo" ? "#fff" : "#0E4A4F"; g.font = `bold ${on ? 14 : 12}px system-ui,sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, x + 2, y + 3); }); } }
  const dock = () => document.documentElement.style.setProperty("--dockh", (($("#dock")?.offsetHeight || 0) + 56) + "px");
  // t820: a "Your photo" spotlight goes back to the normal photo view after ~4 s with no touch/click/key/wheel; any interaction restarts the wait
  let zt = null, dimK = 1, zraf = 0; const RM = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function zoff() { zt = null; if (sel === null) return; const end = () => { sel = null; dimK = 1; $$(".pcard.sel").forEach(c => c.classList.remove("sel")); draw(); window.PTS_AUTOUNZOOM = (window.PTS_AUTOUNZOOM || 0) + 1; };
    if (RM()) return end(); const t0 = performance.now(); cancelAnimationFrame(zraf); const step = t => { const k = Math.min(1, (t - t0) / 450); dimK = 1 - k; draw(); if (k < 1 && sel !== null) zraf = requestAnimationFrame(step); else end(); }; zraf = requestAnimationFrame(step); }
  function arm() { clearTimeout(zt); zt = setTimeout(zoff, 4000); }
  ["pointerdown", "touchstart", "wheel", "keydown"].forEach(t => addEventListener(t, () => { if (zt) arm(); }, { capture: true, passive: true }));
  async function pick(id, scroll, fromCard) { clearTimeout(zt); zt = null; cancelAnimationFrame(zraf); dimK = 1; if (fromCard && id === sel) id = null; if (id !== null && !items.some(x => x.id === id)) { const x = MS.find(y => y.c.id === id); if (x) await showPid(x.m.recs ? x.m.recs[x.m.recs.length - 1].pid : x.m.pid); } sel = id; $$(".pcard.sel").forEach(c => c.classList.remove("sel"));
    const c = id !== null && document.querySelector(`.pcard[data-id="${id}"]`); if (c) { c.classList.add("sel"); if (scroll) c.scrollIntoView({ behavior: "smooth", block: "start" }); } draw(); }
  function done(id, next) { const it = items.find(x => x.id === id); if (it) it.done = true;
    if (next && (sel === id || sel === null)) { const nx = $$(".pcard:not(.going):not(.dropping)").find(c => +c.dataset.id !== id); pick(nx ? +nx.dataset.id : null, !!nx && items.some(x => x.id === +nx.dataset.id)); } else draw();
    if (!items.some(x => !x.done)) { const h = el(); if (h) h.hidden = true; dock(); } }
  const where = id => { const it = items.find(x => x.id === id); if (!it || !view) return null; const b = it.boxes[0]; return [view.ox + ((b[0] + b[2]) / 2 - view.x0) * view.s, view.oy + ((b[1] + b[3]) / 2 - view.y0) * view.s]; };   // a box's centre on the panel (CSS px)
  function undone(id) { const it = items.find(x => x.id === id); if (it) it.done = false; const h = el(); if (h) h.hidden = false; draw(); }
  // t819: phone: the top photo shrinks to a slim strip once the page scrolls into the cards (hysteresis so it cannot flicker), and back near the top
  function setStrip() { if (!PHONE()) { if (strip) { strip = false; el()?.classList.remove("strip"); } return; } const h = el(); if (!h || h.hidden) return; const on = strip ? scrollY > 120 : scrollY > 260; if (on === strip) return; strip = on; h.classList.toggle("strip", strip && !hid); fit(); }
  return { autoOff: arm, init, fit, strip: setStrip, done, undone, pick, where, show: pid => { if (!PHONE()) return; const q = pids().find(x => String(x) === String(pid)); if (q != null && q !== PID) { sel = null; return showPid(q); } }, get pid() { return PID; }, has: id => MS.some(x => x.c.id === id) }; })();

// ---- zoom: full-screen original photo centred on the part's box; drag to pan, pinch / wheel to zoom, tap outside to close
async function openZoom(cardId, cropSrc) { $("#zoom")?.remove();
  document.body.insertAdjacentHTML("beforeend", `<div id="zoom" class="zoom" role="dialog" aria-label="Photo of this part"><canvas id="zcv"></canvas><button type="button" class="zx" id="zx" aria-label="Close">✕</button><p class="zhint" id="zhint">Drag to move · pinch to zoom · tap outside the photo or ✕ to close</p></div>`);
  const z = $("#zoom"), cv = $("#zcv"), g = cv.getContext("2d"), close = () => { z.remove(); document.body.style.overflow = ""; removeEventListener("keydown", esc, true); }, esc = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } }; addEventListener("keydown", esc, true); document.body.style.overflow = "hidden"; $("#zx").onclick = e => { e.stopPropagation(); close(); };
  const m = await ZM.get(cardId).catch(() => null); let im, box = null;
  if (m) { im = await createImageBitmap(m.photo.blob); box = m.boxes[0]; } else { im = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = cropSrc; }); $("#zhint").textContent = "Original photo not on this phone · showing the crop"; }
  const W = innerWidth, H = innerHeight, dpr = devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px"; let s, tx, ty;
  if (box) { const bw = box[2] - box[0], bh = box[3] - box[1]; s = Math.min(W / (bw * 2.2), H * 0.8 / (bh * 2.2)); tx = W / 2 - (box[0] + box[2]) / 2 * s; ty = H / 2 - (box[1] + box[3]) / 2 * s; } else { s = Math.min(W / im.width, H * 0.8 / im.height); tx = (W - im.width * s) / 2; ty = (H - im.height * s) / 2; }
  const draw = () => { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = "#000"; g.fillRect(0, 0, W, H); g.setTransform(dpr * s, 0, 0, dpr * s, dpr * tx, dpr * ty); g.drawImage(im, 0, 0); if (box) { g.lineWidth = 3 / s; g.strokeStyle = "#F2B233"; g.strokeRect(box[0], box[1], box[2] - box[0], box[3] - box[1]); } };
  const inImg = (x, y) => { const ix = (x - tx) / s, iy = (y - ty) / s; return ix >= 0 && iy >= 0 && ix <= im.width && iy <= im.height; };
  const pts = new Map(); let moved = false, last = null;
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = false; last = null; };
  cv.onpointermove = e => { if (!pts.has(e.pointerId)) return; const p0 = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { const dx = e.clientX - p0[0], dy = e.clientY - p0[1]; if (Math.abs(dx) + Math.abs(dy) > 1) moved = true; tx += dx; ty += dy; }
    else if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (last) { const f = d / last; tx = mx - (mx - tx) * f; ty = my - (my - ty) * f; s *= f; } last = d; moved = true; } draw(); };
  cv.onpointerup = cv.onpointercancel = e => { pts.delete(e.pointerId); if (pts.size < 2) last = null; if (!moved && !pts.size && !inImg(e.clientX, e.clientY)) close(); };
  cv.onwheel = e => { e.preventDefault(); const f = Math.exp(-e.deltaY / 300); tx = e.clientX - (e.clientX - tx) * f; ty = e.clientY - (e.clientY - ty) * f; s *= f; draw(); };
  draw(); }


// t776: show a card's box on its photo: wide = make that photo the big one and select the box; phone = the pinned photo panel. Smooth scroll only when off-screen.
async function goBox(id) { const pulse = n => { if (!n) return; n.classList.remove("pulse"); void n.offsetWidth; n.classList.add("pulse"); setTimeout(() => n.classList.remove("pulse"), 1300); };
  const off = n => { const r = n.getBoundingClientRect(); return r.top < 0 || r.bottom > innerHeight; };
  if (matchMedia("(min-width:1000px)").matches && window.WP && WP.state.photos.some(p => p.cards.includes(id))) { WP.focusCard(id);   /* t781: no scroll on wide */ window.PTS_GOBOX = (window.PTS_GOBOX || 0) + 1; return; }
  const h = document.getElementById("photo"); if (h && !h.hidden && PH.has(id)) { await PH.pick(id, false); PH.autoOff(); if (off(h)) h.scrollIntoView({ behavior: "smooth", block: "nearest" }); pulse(h); window.PTS_GOBOX = (window.PTS_GOBOX || 0) + 1; return; }
  toast("This photo is not on this device."); }

// t765: delete one photo (with a confirm): its boxes go, and the cards lose those pieces
function askDeletePhoto(pid) { const sid = (location.hash.match(/#\/s\/([\w-]+)/) || [])[1]; if (!sid) return;
  const d = dlg(`<form method="dialog"><div class="dhead"><span class="dico" aria-hidden="true">!</span><h3 id="pdtitle">Delete this photo?</h3></div><p class="dbody">The photo and its boxes are removed, and each card from it loses those pieces (a card with nothing left is removed). Cards already in your lot list stay as they are only if they came from other photos.</p><p class="err" role="alert"></p><div class="row2"><button value="cancel" class="btn ghost" id="pdcancel">Cancel</button><button value="ok" class="btn danger" id="pdok">Delete photo</button></div></form>`);
  d.setAttribute("aria-labelledby", "pdtitle"); d.querySelector("#pdcancel").focus(); d.addEventListener("click", e => { if (e.target === d) d.close(); });
  d.querySelector("form").onsubmit = async e => { if (e.submitter?.value !== "ok") return; e.preventDefault(); d.close(); delLater(sid, pid); }; }
// t788: deferred delete. The photo hides at once; "Undo" within 8 s brings it back with no server call; after 8 s (or when the page is left) it is really deleted.
window.PTS_DELQ = new Map();
function delLater(sid, pid) { const run = async () => { if (!PTS_DELQ.has(pid)) return; clearTimeout(PTS_DELQ.get(pid).t); PTS_DELQ.delete(pid); const r = await deletePhoto(sid, pid); if (!r.ok) { toast(r.error || "Could not delete the photo"); route(true); } else window.PTS_DELETED = (window.PTS_DELETED || 0) + 1; };
  PTS_DELQ.set(pid, { sid, t: setTimeout(run, 8000), run }); route(true);
  $$(".toast").forEach(x => x.remove()); const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.innerHTML = 'Photo deleted · <button type="button" class="tundo">Undo</button>'; document.body.appendChild(t); setTimeout(() => t.remove(), 8000);
  t.querySelector(".tundo").onclick = () => { const q = PTS_DELQ.get(pid); if (q) { clearTimeout(q.t); PTS_DELQ.delete(pid); } t.remove(); route(true); }; }
addEventListener("pagehide", () => { for (const [pid, q] of PTS_DELQ) { const n = PNAME.get(pid); if (n) navigator.sendBeacon(`${BASE}/api/session/${encodeURIComponent(q.sid)}/photos/delete`, new Blob([JSON.stringify({ name: n[1], by: typeof DEV !== "undefined" ? DEV : "" })], { type: "application/json" })); } PTS_DELQ.clear(); });
// t774: a part's catalog page, in a new tab, after a one-time "you're leaving" notice (per browser session). Nothing is fetched from it.
const extHref = (p, c) => `https://www.bricklink.com/v2/catalog/catalogitem.page?P=${encodeURIComponent(p)}${c ? `&C=${+c}` : ""}`;
// t795: BL tile (drawn here, nothing loaded from bricklink.com)
const BL_SVG = `<svg class="blt" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><rect width="20" height="20" rx="3" fill="#0A5CA8"/><text x="10" y="14.5" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="11" fill="#fff">BL</text></svg>`;
// t815: "BrickLink ↗" link with a self-drawn BL tile (no assets from bricklink.com), kept flush with its part button inside a no-wrap group (.xg)
function extA(p, c) { return `<a class="extl" href="${esc(extHref(p, c))}" target="_blank" rel="noopener noreferrer" title="Open on BrickLink" aria-label="Open on BrickLink">${BL_SVG}<span class="extt">BrickLink</span><span class="exta" aria-hidden="true">↗</span></a>`; }
// t795: on a computer the catalog opens in one reused pop-up window beside the app; phones/touch keep a new tab.
// The pop-up is opened without "noopener" (that would make window.open return null and break reuse of the named window), then its opener is cut.
const blDesk = () => matchMedia("(pointer:fine)").matches && innerWidth >= 1000;
function openBL(url) { let w = null;
  if (blDesk()) { const sw = screen.availWidth || 1600, sl = screen.availLeft || 0, W = Math.min(1000, sw), H = Math.max(400, (screen.availHeight || 900) - 80), T = (screen.availTop || 0) + 40, right = screenX + outerWidth;
    const L = right + W <= sl + sw ? right : screenX - W >= sl ? screenX - W : sl + sw - W;
    if (window.PTS_BLW && !window.PTS_BLW.closed) { try { window.PTS_BLW.location.href = url; window.PTS_BLW.focus(); w = window.PTS_BLW; } catch (x) { w = null; } }
    if (!w) try { w = window.open(url, "pts_bl", `popup,width=${W},height=${H},left=${L},top=${T}`); if (w) { try { w.opener = null; } catch (x) {} w.focus(); window.PTS_BLW = w; } } catch (x) { w = null; } }
  if (!w) w = window.open(url, "_blank", "noopener,noreferrer"); window.PTS_EXT.mode = blDesk() && w ? "popup" : "tab"; return w; }
document.addEventListener("click", e => { const a = e.target.closest("a.extl"); if (!a) return; e.stopPropagation(); window.PTS_EXT = { href: a.href };
  let ok = false; try { ok = sessionStorage.getItem("pts2-extok") === "1"; } catch (x) {} if (ok) { window.PTS_EXT.opened = true; if (blDesk()) { e.preventDefault(); openBL(a.href); } return; }
  e.preventDefault(); const d = dlg(`<form method="dialog"><h3 id="extt">You’re leaving Paid to Sort</h3><p class="dbody">This opens the part’s catalog page on BrickLink (bricklink.com) in a new tab. That site is not part of Paid to Sort.</p><p class="small muted mono extu">${esc(a.href)}</p><label class="tick"><input type="checkbox" id="extno"> Don’t show this again this session</label><div class="row2"><button value="cancel" class="btn ghost" id="extc">Cancel</button><button value="ok" class="btn gold" id="exto">Continue</button></div></form>`);
  d.setAttribute("aria-labelledby", "extt"); d.querySelector("#exto").focus(); d.addEventListener("click", x => { if (x.target === d) d.close(); });
  d.querySelector("form").onsubmit = x => { if (x.submitter?.value !== "ok") return; if (d.querySelector("#extno").checked) try { sessionStorage.setItem("pts2-extok", "1"); } catch (y) {} window.PTS_EXT.opened = true; openBL(a.href); }; }, true);

// t765: on the phone the whole card goes to its box (wide is wired in wide.js)
document.addEventListener("click", e => { if (matchMedia("(min-width:1000px)").matches) return; const c = e.target.closest(".pcard"); if (!c || e.target.closest("button,input,.pcrop,.chip,a,select,textarea,label,dialog")) return; goBox(+c.dataset.id); });

// t812: 3D part model trial. The still picture stays the default; a "3D" chip shows only when /alpha2/3d/<part>_<BLcolor>.glb exists (HEAD, cached per part+color).
// Tapping it swaps a spinnable model into the same picture box (no extra height). The viewer script loads on the first tap only; one live viewer at a time.
// Test-only: ?3d=<part>_<color> opens a small demo tile for that model (no session needed).
const M3D = (() => { const has = new Map(); let lib = null, live = null;
  const key = (p, c) => `${String(p).replace(/[^A-Za-z0-9.-]/g, "_")}_${+c || 0}`, url = k => `${BASE}/3d/${k}.glb`;
  let idx = null; const list = () => idx || (idx = fetch(`${BASE}/3d/index.json?v=1`).then(r => r.ok ? r.json() : []).catch(() => []));
  // t904: any GLB of the part counts; a color without its own file tints the part's base model with that color (Trans- colors stay see-through)
  const resolve = async (p, c) => { const k = key(p, c), all = await list(); if (all.includes(k)) return { k }; const pre = key(p, 0).slice(0, -1), base = all.find(x => x.startsWith(pre) && /^\d+$/.test(x.slice(pre.length)));
    return base ? { k: base, tint: crgb(+c), trans: /^Trans/i.test(cname(+c)) } : null; };
  const lin = h => [0, 2, 4].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
  const check = k => { if (!has.has(k)) has.set(k, fetch(url(k), { method: "HEAD" }).then(r => r.ok && /gltf|octet-stream/i.test(r.headers.get("content-type") || "")).catch(() => false)); return has.get(k); };
  const load = () => lib || (lib = new Promise((ok, no) => { const s = document.createElement("script"); s.type = "module"; s.src = `${BASE}/vendor/model-viewer/model-viewer.min.js?v=4.4.0`; s.onload = ok; s.onerror = () => { lib = null; no(); }; document.head.appendChild(s); }));
  const close = () => { if (!live) return; const { tile, box } = live; live = null; box.remove(); tile.classList.remove("m3on"); };
  async function open(tile, r) { if (typeof r === "string") r = { k: r }; const k = r.k; close(); const box = document.createElement("div"); box.className = "m3box"; live = { tile, box }; tile.classList.add("m3on");
    box.innerHTML = `<span class="m3wait">Loading 3D…</span><button type="button" class="m3x" aria-label="Back to photo">Back to photo</button><small class="m3c">Model: LDraw.org (CC BY 4.0)${r.tint ? " · color tinted" : ""}</small><button type="button" class="m3i" aria-label="Model details">i</button><small class="m3d" hidden>Part model from the LDraw.org parts library, licensed CC BY 4.0. Colors are approximate.</small>`;
    box.addEventListener("click", e => { e.stopPropagation(); if (e.target.closest(".m3x")) close(); else if (e.target.closest(".m3i")) box.querySelector(".m3d").hidden ^= 1; });
    tile.appendChild(box); window.PTS_M3T0 = performance.now();
    try { await load(); } catch (e) { box.querySelector(".m3wait").textContent = "3D not available"; return; }
    if (live?.box !== box) return; const mv = document.createElement("model-viewer");
    for (const [a, v] of Object.entries({ src: url(k), alt: "3D model of the part", "camera-controls": "", "touch-action": "none", "interaction-prompt": "none", "environment-image": "neutral", exposure: window.PTS_M3EXP || "0.7", "tone-mapping": window.PTS_M3TM || "neutral", "shadow-intensity": "0", "camera-orbit": "-35deg 60deg auto", "min-camera-orbit": "auto auto auto", loading: "eager" })) mv.setAttribute(a, v);
    mv.addEventListener("load", () => { box.querySelector(".m3wait")?.remove(); if (r.tint) try { const [R, G, B] = lin(r.tint); for (const m of mv.model.materials) { m.pbrMetallicRoughness.setBaseColorFactor([R, G, B, r.trans ? 0.55 : 1]); if (r.trans) m.setAlphaMode("BLEND"); } box.dataset.tint = r.tint; } catch (e) {} try { if ((mv.model?.materials || []).some(m => (m.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1])[3] < 0.99)) box.classList.add("m3trans"); } catch (e) {} window.PTS_M3MS = Math.round(performance.now() - window.PTS_M3T0); box.dataset.ready = "1"; });
    mv.addEventListener("error", () => { const w = box.querySelector(".m3wait"); if (w) w.textContent = "3D not available"; });
    box.prepend(mv); }
  async function deco(card) { const tile = card.querySelector(".ptile"); if (!tile) return; const k = key(card.dataset.part, card.dataset.color); if (tile.dataset.m3 === k) return; tile.dataset.m3 = k;
    const was = live?.tile === tile; tile.querySelector(".m3chip")?.remove(); tile.querySelector(".m3none")?.remove(); if (was) close(); const ok = await resolve(card.dataset.part, card.dataset.color); if (tile.dataset.m3 !== k) return;
    if (!ok) { if (was) { const n = document.createElement("span"); n.className = "m3none"; n.setAttribute("role", "status"); n.textContent = "No 3D model for this part"; tile.appendChild(n); setTimeout(() => n.remove(), 4000); } return; }   // t819: never a stale color: the old model closes; say so when the new color has none
    const b = document.createElement("button"); b.type = "button"; b.className = "m3chip"; b.textContent = "3D"; b.setAttribute("aria-label", "Spin a 3D model of this part");
    b.onclick = e => { e.stopPropagation(); open(tile, ok); }; tile.appendChild(b); if (was) open(tile, ok); }   // t904: an open viewer stays open across color changes   // t819: phone: an open 3D view reopens in the new color
  const scan = () => document.querySelectorAll(".pcard").forEach(deco);
  new MutationObserver(() => { cancelAnimationFrame(scan.r); scan.r = requestAnimationFrame(scan); }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-part", "data-color"] });
  const dbg = new URLSearchParams(location.search).get("3d");
  if (dbg && /^[A-Za-z0-9.-]{1,40}_\d{1,4}$/.test(dbg)) addEventListener("DOMContentLoaded", () => { const [p, c] = [dbg.slice(0, dbg.lastIndexOf("_")), dbg.slice(dbg.lastIndexOf("_") + 1)];
    const d = document.createElement("div"); d.className = "m3demo"; d.innerHTML = `<div class="small muted">3D test: <b class="mono">${esc(p)}</b> <span class="m3cn">${esc(cname(+c))}</span></div><div class="pcard" data-part="${esc(p)}" data-color="${+c}"><div class="pcmp"><div class="ptile"><img class="mimg" ${picAttrs(p, +c)} alt="" draggable="false"><span>Our match</span></div></div></div>`;
    document.body.prepend(d); palette().then(() => { d.querySelector(".m3cn").textContent = cname(+c); }).catch(() => {}); });
  return { open, close, check }; })();

// t903: approvals made offline wait in localStorage (card id + qty) and are sent when the connection is back; the card stays, marked "Saved offline — will sync"
const OQ = window.PTS_OQ = (() => { const K = "pts2-oq"; const get = () => { try { return JSON.parse(localStorage.getItem(K) || "[]"); } catch (e) { return []; } }, put = l => localStorage.setItem(K, JSON.stringify(l));
  const mark = () => { const ids = new Set(get().map(x => x.id)); document.querySelectorAll(".pcard").forEach(el => { const on = ids.has(+el.dataset.id); el.classList.toggle("oq", on); let b = el.querySelector(".oqb"); if (on && !b) { b = document.createElement("div"); b.className = "oqb"; b.setAttribute("role", "status"); b.textContent = "Saved offline — will sync"; el.prepend(b); } else if (!on && b) b.remove(); }); };
  let busy = false; const flush = async () => { if (busy || navigator.onLine === false) return; const l = get(); if (!l.length) return; busy = true; let ok = 0;
    try { for (const x of l) { let j = await api("lot/" + x.id, { action: "confirm", qty: x.qty, dupcheck: true }); if (j.offline) break;
        if (j.dup && window.DRWUI) { const ch = await DRWUI.dupAsk(j); j = ch ? await api("lot/" + x.id, { action: "confirm", qty: x.qty, ...ch }) : { error: "Not added" }; }
        put(get().filter(y => y.id !== x.id)); if (j.ok) { ok++; try { PH.done(x.id, false); } catch (e) {} document.querySelector(`.pcard[data-id="${x.id}"]`)?.remove(); } else if (j._status !== 404) toast(j.error || "A queued card could not be saved", 4000); }
    } finally { busy = false; mark(); } if (ok) { toast(`Back online: ${ok} approved card${ok === 1 ? "" : "s"} saved`, 3500); try { recount?.(); } catch (e) {} window.WP?.regroup?.(); } };
  addEventListener("online", () => setTimeout(flush, 800)); setInterval(() => { mark(); if (navigator.onLine !== false && get().length) flush(); }, 4000);
  return { add: (id, qty) => { put([...get().filter(x => x.id !== id), { id, qty }]); mark(); }, flush, mark, list: get }; })();

// t906: the match % is for the scan's part+color; once the sorter changes the color or part, say so instead of a stale "Sure"
new MutationObserver(ms => { for (const m of ms) { const c = m.target; if (!c.classList?.contains("pcard")) continue; const k = c.dataset.part + "_" + c.dataset.color; if (!c.dataset.k0) { c.dataset.k0 = m.oldValue ? (m.attributeName === "data-color" ? c.dataset.part + "_" + m.oldValue : m.oldValue + "_" + c.dataset.color) : k; }
  const sp = c.querySelector(".score > span.small, .score .flagl"); if (!sp) continue; if (k !== c.dataset.k0) { if (!sp.dataset.o) sp.dataset.o = sp.innerHTML; sp.textContent = "Set by you · scan match was for the first guess"; c.querySelector(".score").classList.add("byyou"); } else if (sp.dataset.o) { sp.innerHTML = sp.dataset.o; delete sp.dataset.o; c.querySelector(".score").classList.remove("byyou"); } } })
  .observe(document.documentElement, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["data-part", "data-color"] });
