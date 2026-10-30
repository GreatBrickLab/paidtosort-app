// Screens: sign in · my sessions · a session (photo → check cards → lot list → finish) · finished session (totals, export) · help & privacy.
const main = $("#main"), V = {};
const pcs = ls => ls.reduce((a, l) => a + l.qty, 0);
// t808-6: weights come from the server (GET weights = the same part_weights lookup as GET pay), cached per part+color; the server already applies the x0.85 low factor (do NOT re-apply it here) so the estimate equals pay's weight
const GW = new Map(), wkey = (p, c) => `${p}~${c ?? ""}`;
async function gramsFor(ls) { const need = [...new Set(ls.map(l => wkey(l.part, l.color)).filter(k => !GW.has(k)))];
  for (let i = 0; i < need.length; i += 200) { try { const j = await api("weights?q=" + encodeURIComponent(need.slice(i, i + 200).join(","))); for (const k of need.slice(i, i + 200)) GW.set(k, j.grams ? j.grams[k] ?? null : undefined); } catch (e) {} }
  for (const [k, v] of GW) if (v === undefined) GW.delete(k); return GW; }
// t809-19: shared value estimate: avg6m_used per part+color from the server (GET prices), cached; null = price missing (never counted as $0)
const GP = new Map();
async function pricesFor(ls) { const need = [...new Set(ls.map(l => wkey(l.part, l.color)).filter(k => !GP.has(k)))];
  for (let i = 0; i < need.length; i += 200) { try { const part = need.slice(i, i + 200), sid = (location.hash.match(/#\/s\/([\w-]+)/) || [])[1] || "", LK = "pts2-pmlog-" + sid; let seen = []; try { seen = JSON.parse(localStorage.getItem(LK) || "[]"); } catch (e) {} const log = sid ? part.filter(k => !seen.includes(k)) : [];   // t811-21: ask the server to log a missing price at most once per session per part+color, never on plain refreshes
    const j = await api("prices?q=" + encodeURIComponent(part.join(",")) + (log.length ? "&log=" + encodeURIComponent(log.join(",")) : "")); if (log.length && j.usd) { try { localStorage.setItem(LK, JSON.stringify([...seen, ...log].slice(-800))); } catch (e) {} } for (const k of need.slice(i, i + 200)) if (j.usd) GP.set(k, j.usd[k] ?? null); } catch (e) {} } return GP; }
async function estValue(ls) { const P = await pricesFor(ls); let usd = 0, miss = 0; const missing = new Set(); for (const l of ls) { const k = wkey(l.part, l.color), v = P.get(k); if (v > 0) usd += VALUE_RATE * v * l.qty; else { miss++; missing.add(k); } } return { pay: Math.round(usd * 100) / 100, miss, missing }; }
// t809-19: the ONE place that decides how this sorter is paid. Today the sorter picks it (saved in this browser); later staff may set it per session - change only this function.
const PAY_MODES = { weight: "Pay by weight", value: "Pay by value (5% of 6-month average price)" };
const PAY_SHORT = { weight: "By weight", value: "By value (5%)" };   // t810-20: phone labels; full label stays as the title
function payMode(sess) { if (sess && PAY_MODES[sess.pay_mode]) return sess.pay_mode; const v = localStorage.getItem(meKey("paymode")); return PAY_MODES[v] ? v : "weight"; }
function setPayMode(v) { if (PAY_MODES[v]) localStorage.setItem(meKey("paymode"), v); }
async function estWeight(ls) { const W = await gramsFor(ls); let g = 0, miss = 0; for (const l of ls) { const w = W.get(wkey(l.part, l.color)); if (w) g += w * l.qty; else miss++; } return { g, miss }; }
const weightLine = (w, n) => `Estimated ${fmtW(w.g)}${w.miss ? ` <span class="muted small">(${w.miss} lot${w.miss === 1 ? "" : "s"} without a catalog weight)</span>` : ""}`;
function header() { $("#who").textContent = $("#who2").textContent = $("#dwho").textContent = ME ? ME.user.display : ""; $("#acct").hidden = !ME; $("#dacct").hidden = !ME; { const a = $("#adminwrap"); if (a) a.hidden = !(ME && ME.user && ME.user.admin); } NAVM.paint(); }

V.login = () => { const why = sessionStorage.getItem("pts2-why") || ""; sessionStorage.removeItem("pts2-why");
  main.innerHTML = `<div class="login"><img src="${BASE}/pts-mark-256.png" class="bigmark" alt=""><h1>Sign in</h1>${why ? `<p class="card notice" role="status">${esc(why)}</p>` : ""}
  <form id="lf" class="card"><label for="lfu">Username</label><input id="lfu" name="username" autocomplete="username" autocapitalize="off" required><label for="lfp">Password</label><span class="pwwrap"><input id="lfp" name="password" type="password" autocomplete="current-password" required><button type="button" class="pweye" id="pweye" aria-label="Show password" aria-pressed="false"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/><path class="pwslash" d="M3 3l18 18"/></svg></button></span></label><p class="err" id="lerr" role="alert"></p><button class="btn gold wide big">Sign in</button></form>
  <p class="small muted">Alpha test: identify the parts in a photo and keep a sorted lot list.</p></div>`;
  const pwi = $("#lf").password, eyeb = $("#pweye"), pwShow = on => { pwi.type = on ? "text" : "password"; eyeb.setAttribute("aria-pressed", on ? "true" : "false"); eyeb.setAttribute("aria-label", on ? "Hide password" : "Show password"); };
  eyeb.onpointerdown = e => e.preventDefault();
  eyeb.onclick = () => { const a = pwi.selectionStart, b = pwi.selectionEnd; pwShow(pwi.type === "password"); pwi.focus(); try { pwi.setSelectionRange(a ?? pwi.value.length, b ?? pwi.value.length); } catch (_) {} };
  $("#lf").onsubmit = async e => { e.preventDefault(); const f = e.target, pwv = f.password.value; pwShow(false); const j = await api("login", { username: f.username.value, password: pwv }); if (!j.ok) { $("#lerr").textContent = j.error || "Could not sign in"; return; } await loadMe(); const nx = sessionStorage.getItem("pts2-next"); sessionStorage.removeItem("pts2-next"); if (nx && nx.startsWith("/alpha2/capture/")) location.href = nx; else location.hash = "#/"; }; };

V.home = async () => { const j = await api("sessions"); if (j.error) return;
  const open = j.sessions.filter(s => s.status === "open"), done = j.sessions.filter(s => s.status === "done");
  const row = s => `<div class="card row srow" data-sid="${s.id}" data-name="${esc(s.name || "Session " + s.id.slice(-4))}" data-photos="${s.photos || 0}"><a class="grow slink" href="#/s/${s.id}"><b>${esc(s.name || "Session " + s.id.slice(-4))}</b><br><span class="small muted">${esc(ctime(s.started))} · ${s.lots} lot${s.lots === 1 ? "" : "s"} · ${s.pcs} pcs${s.checking ? ` · <b class="warn">${s.checking} to check</b>` : ""}${s.status === "open" && !s.checking && s.lots > 0 ? ` <span class="pill rtf">Ready to finish</span>` : ""}</span><br><span class="small sest" data-sid="${s.id}"></span></span></a><span class="pill ${s.status}">${s.status === "open" ? "open" : "done"}</span><span class="sracts"><button type="button" class="btn ghost iconb sedit" aria-label="Rename this session" title="Rename">✏️</button><button type="button" class="btn ghost iconb danger sdel" aria-label="Delete this session" title="Delete">🗑</button></span></div>`;
  main.innerHTML = `<h1>Hi ${esc(ME.user.display)}</h1><details class="card hhow"><summary><b>How it works</b></summary><ul class="small"><li><b>Session</b>: one tub or bag you sort. Take photos of its parts; each part found becomes a <b>card to check</b>.</li><li><b>Cards to check</b>: confirm the part, color and count, then approve it. Approved cards become <b>lots</b> (one line per part and color) in your lot list.</li><li><b>📷 Scan label</b> reads the label on your tub or bag to name the session.</li><li><b>Estimated</b> pay uses catalog weights (kept a little low). <b>Weighed</b> is the real weight staff measure on the scale when you drop off; <b>final pay</b> uses that weight.</li></ul></details><div class="hgrid"><div class="hcol1">
  <form class="card" id="nf"><h3>Start a sorting session</h3><p class="small muted">One session = one batch of parts you took home. Give it a name you will recognise (the label on the bag or tub), or leave it blank.</p>
   <label>Name (optional)<span class="scanrow"><input name="sname" maxlength="60" placeholder="e.g. Tub 3 · Oct 21"><button type="button" class="btn small" id="nscan" hidden title="Scan the barcode or QR label on your tub or bag to fill in the name">📷 Scan label</button></span></label><video id="nvid" class="scanvid" hidden></video>
   <button class="btn gold wide big">Start session</button></form>
  ${!j.sessions.length ? `<div class="card firstrun"><h3>How it works</h3><ol class="steps"><li>Start a session for the parts you took home.</li><li>Spread a handful of parts on a plain sheet and take a photo.</li><li>Check each card: part, color and count. Add it to your lots.</li><li>Repeat until the batch is done, then tap <b>Finish</b>. You do not weigh anything: the session uses the estimated weight.</li><li>Bring the batch in. Staff weigh it at drop-off. Estimate. Final pay uses the scale weight at drop-off.</li><li>Download the lot list.</li></ol></div>` : ""}
  ${open.length ? `<h2>Open</h2>${open.map(row).join("")}` : ""}${done.length ? `<h2>Finished</h2>${done.map(row).join("")}` : ""}<div id="rdel"></div></div><div class="hcol2">${dashHTML(j.sessions)}</div></div>`; setTimeout(fillPay); NAVM.sess(open);
  main.querySelectorAll(".srow").forEach(r => { const sid = r.dataset.sid;
    r.querySelector(".sedit").onclick = () => sessEdit(sid, r.dataset.name, () => route());
    r.querySelector(".sdel").onclick = () => sessDelete(sid, r.dataset.name, Math.max(+r.dataset.photos || 0, nLocal(sid)), () => route()); });
  delList();
  attachScan($("#nscan"), $("#nvid"), v => { $("#nf").sname.value = String(v).slice(0, 60); toast("Label scanned"); });
  $("#nf").onsubmit = async e => { e.preventDefault(); const r = await api("sessions", { name: e.target.sname.value }); if (r.ok) location.hash = "#/s/" + r.id; else toast(r.error || "failed"); }; };

const lotRow = l => `<div class="lot row" data-id="${l.id}" data-part="${esc(l.part)}" data-color="${l.color}"><img ${picAttrs(l.part, l.color, l.crop)} class="thumb" alt="">
  <span class="grow"><span class="xg"><span class="mono"><b>${esc(l.part)}</b></span>${extA(l.part, l.color)}</span> <span class="small">${esc(l.name)}</span>${l.drawer_code ? ` <span class="small drwtag mono">${esc(l.drawer_code)}</span>` : ""}${l.exported_at ? ` <span class="small xflag">exported</span>` : ""}<br><span class="cdot" style="background:#${crgb(l.color)}"></span><span class="small">${esc(cname(l.color))}</span> <span class="small muted lw" data-part="${esc(l.part)}" data-color="${l.color ?? ""}" data-qty="${l.qty}"></span></span>
  <b class="lq">×${l.qty}</b></div>`;
const lotEdit = l => `<div class="lotedit card" data-id="${l.id}"><div class="row"><b class="mono">${esc(l.part)}</b><span class="small grow">${esc(l.name)}</span></div>
  <div class="row2"><div class="qty"><button type="button" class="qbtn minus" aria-label="one less">−</button><b>${l.qty}</b><button type="button" class="qbtn plus" aria-label="one more">+</button></div><button type="button" class="colorbtn"><i style="background:#${crgb(l.color)}"></i><span class="cn">${esc(cname(l.color))}</span><small>change ▾</small></button></div>
  <div class="row2"><button type="button" class="btn ldone">Done</button><button type="button" class="btn ghost ldel">Remove lot</button></div></div>`;
async function fillWeights(root) { const els = [...root.querySelectorAll(".lw")], W = await gramsFor(els.map(s => ({ part: s.dataset.part, color: s.dataset.color }))); els.forEach(s => { const w = W.get(wkey(s.dataset.part, s.dataset.color)); s.textContent = w ? `· est. (low) ${fmtW(w * +s.dataset.qty)}` : ""; }); }

V.session = async sid => { await palette(); const j = await api("session/" + sid); if (j.error) { main.innerHTML = goneHTML(j); return; }
  const s = j.s, open = s.status === "open"; if (!open) return V.done(j);
  main.innerHTML = `<div class="sess"><div><small class="muted">Session · started ${esc(ctime(s.started))}</small><h1 id="sname">${esc(s.name || "Session " + s.id.slice(-4))}</h1></div>${sessMenu(s)}</div><nav id="stabs" class="stabs" aria-label="Open sessions"></nav>${sessActs(s)}
  ${DRWUI.html(j)}<div id="sumbar" class="sumbar meter">${meterHTML()}</div><div class="sgrid"><div class="scol1"><div class="card upload"><div class="qrpanel phbar w-blk"><div><div id="phst" class="phst wait" role="status" aria-live="polite"><span class="phdot"></span><b id="phstt">Waiting for phone…</b> <span class="muted small phwhy">(no phone linked yet; optional)</span> <span class="muted small" id="phsta"></span> <a href="#" class="small" id="phmore" hidden>Reconnect phone</a></div><div class="muted small phquiet" id="phquiet" hidden>No photos for 5 min</div><a class="small" id="webcam" href="/alpha2/capture/?session=${encodeURIComponent(sid)}&return=session">Use this computer’s camera</a></div></div>
   <div class="nw-blk"><a class="btn gold big wide" id="addphoto" href="/alpha2/capture/?session=${encodeURIComponent(sid)}&return=session">📷 Add photos</a>
   <p class="muted small">Opens the camera right here on this page (a tablet uses its back camera). Each photo is saved to this session and its parts are found on the device that took it. Spread the parts out on a plain sheet, not touching.</p>
   <p class="small"><button type="button" class="btn small ghost qrbtn" data-act="qr" aria-haspopup="dialog">📱 Phone QR</button> <span class="muted">Scan it with a phone to add photos from there.</span></p></div>
   <div id="prog" class="prog" hidden><div class="spin"></div><span id="progt">Working…</span></div><div id="review" class="review" hidden></div></div>
  <div id="dock" class="dock">${j.photos?.length || j.check.length || j.lots?.length ? "" : `<div class="card empty0" id="empty0"><b>Add a photo to begin</b><p class="small muted">Tap <b>📷 Add photos</b> to take a picture of your parts, or tap <b>Connect phone</b> and scan the QR code to send photos from a phone. Linking a phone is optional.</p></div>`}<div id="photo" hidden></div></div><div id="myph"></div></div><div class="sdiv" role="separator" aria-orientation="vertical" aria-valuemin="25" aria-valuemax="65" tabindex="0" aria-label="Drag to resize the photo and the cards" title="Drag to resize"></div><div class="scol2">
  <section id="checksec"${j.check.length ? "" : ' class="empty"'}><h2>Check <span class="muted small" id="pend"></span></h2>
  <p class="muted small" id="verhint">Is it the right part, color and count? <span class="nw-only">Swipe up on the <b>⇡ bar</b> (or tap ✓) to add it to your lots.</span><span class="w-only">Click a color, then <b>✓ Approve</b>.</span> Not a part? Drop it.</p>
  <div id="cards">${j.check.map(cardHTML).join("")}</div>
  <button type="button" class="btn gold wide big" id="confirmall">✓ Approve all <span id="ca_n"></span> cards in this session</button></section>
  <h2>Lot list <span class="muted small" id="ltot"></span></h2><div id="lots" class="card flatlist"></div>
  <form class="card" id="ff"><h3>Finish this session</h3><p class="small muted">No weighing needed. Estimate. Final pay uses the scale weight at drop-off. Unchecked cards are dropped.</p>
   <p id="ffw"><b>Weight:</b> <span>…</span> <span class="muted small">(estimated)</span> · <b>Pay:</b> <em id="ffp">…</em> <span class="muted small">(estimated)</span></p>
   <button class="btn wide">Finish · see the lot list</button></form></div></div>${CS_HTML}`; STABS.paint();
  { const pb = main.querySelector(".scol1 .qrpanel.phbar"), sb = $("#sumbar"); if (pb && sb) { const w = document.createElement("div"); w.className = "stopbar"; sb.before(w); w.append(sb, pb); const dr = $("#drw.on"); if (dr && matchMedia("(min-width:1000px)").matches) w.prepend(dr); } }   // t808-16: phone status + camera links sit up top with the estimate
  CS.wire(); DRWUI.wire(sid, j);
  try { const cap = JSON.parse(sessionStorage.getItem("pts2-captured") || "null"); if (cap && cap.sid === sid) { sessionStorage.removeItem("pts2-captured");
    if (cap.idb) { const h = await handGet(sid); cap.images = h ? h.images : []; cap.names = h ? h.names : []; }   // v25: the phone camera's photos (too big for sessionStorage)
    let list = Array.isArray(cap.images) && cap.images.length ? cap.images : [cap.image];
    if (cap.names?.length === list.length) { const w = await api(`session/${sid}/photos/claim`, { names: cap.names, by: DEV }); if (w.won) { const won = new Set(w.won);   // v26: another screen may already have done these
        list = list.filter((x, i) => won.has(cap.names[i])); cap.nms = cap.names.filter(n => won.has(n)); RPH_LOCAL(sid, w.won); RPH_DONE.push(...w.won.map(n => [sid, n])); w.won.forEach(n => beatAdd(sid, n)); } }
    const nms = cap.nms || []; window.PTS_HANDOFF = { n: list.length, done: 0 };
    (async () => { if (!list.length) return; if (cap.batch || list.length > 1) { for (let i = 0; i < list.length; i++) { await PTS_PROCESS(sid, [list[i]]).catch(e => console.warn(e)); PTS_HANDOFF.done = i + 1; rphDone1(sid, nms[i]); } return; }   // t808-11: each photo reported done when finished   // linked phone: find parts in every photo, then identify all at once
      for (let i = 0; i < list.length; i++) { const b = await fetch(list[i]).then(r => r.blob()); await processPhoto(sid, b); PTS_HANDOFF.done = i + 1; } rphDone(); })(); } } catch (e) {}
  wireActs(s);
  // t808-6: Finish uses the estimated weight (pay is computed from it); no scale weight is asked; a real weight can still be added later by an admin ("weigh")
  sumBar(sid); new MutationObserver(() => sumBar(sid)).observe($("#cards"), { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
  $("#ff").onsubmit = async e => { e.preventDefault(); const v = null;
    const pre = await api("session/" + sid, { action: "finish", dry: true }); const nw = pre.waiting || 0;   // t919: always confirm in-app, with the count
    if (!(await askDlg({ title: "Finish this session?", msg: nw ? `${nw} card${nw === 1 ? " is" : "s are"} not checked yet and will be dropped. Checked cards are kept.` : "All cards are checked.", ok: nw ? `Drop ${nw} and finish` : "Finish session", danger: !!nw }))) return;
    let r = await api("session/" + sid, { action: "finish", weighed_g: v, force: true });
    if (r.ok) route(); else toast(r.error || "failed"); };
  const showLots = async () => { const k = await api("session/" + sid); renderLots(k.lots, true); };
  wireCards(j.check, showLots); renderLots(j.lots, true); PH.init(j.check); HB.init(sid); WP.init(sid); resumeReview(sid); rphStart(sid); wireDivider(); phPresence(sid); loadLayout();
};
async function renderLots(ls, editable) { const host = $("#lots"); if (!host) return; const w = await estWeight(ls); if (!host.isConnected || !$("#ltot")) return; { const m = location.hash.match(/#\/s\/([\w-]+)/); if (m) sumBar(m[1]); }   // t804: page changed while weights loaded
  $("#ltot").innerHTML = ls.length ? `${ls.length} lot${ls.length === 1 ? "" : "s"} · ${pcs(ls)} pcs · ${weightLine(w, 1)}` : "";
  host.innerHTML = ls.length ? ls.map(lotRow).join("") : `<p class="muted small empty">No lots yet. Checked cards land here, one line per part and color.</p>`; fillWeights(host);
  const sm = location.hash.match(/#\/s\/([\w-]+)/); if (!editable || !sm) return; const sid = sm[1];
  host.querySelectorAll(".lot").forEach(row => row.onclick = () => { const l = ls.find(x => x.id === +row.dataset.id); host.querySelector(".lotedit")?.remove(); row.insertAdjacentHTML("afterend", lotEdit(l)); const ed = row.nextElementSibling;
    const save = async patch => { const r = await api("lot/" + l.id, { action: "edit", ...patch }); if (!r.ok) return toast(r.error || "failed"); if (r.merged_into) toast("Merged with the matching lot"); const k = await api("session/" + sid); renderLots(k.lots, true); };
    let q = l.qty; const bump = d => { q = Math.max(1, q + d); ed.querySelector(".qty b").textContent = q; ed.querySelector(".minus").disabled = q <= 1; };   // saved on Done
    ed.querySelector(".minus").onclick = () => bump(-1); ed.querySelector(".plus").onclick = () => bump(1);
    ed.querySelector(".colorbtn").onclick = () => CS.open({ part: l.part, color: l.color, guesses: l.color_guesses, pick: id => save({ color: id }) });
    ed.querySelector(".ldone").onclick = () => { if (q !== l.qty) save({ qty: q }); else ed.remove(); };
    ed.querySelector(".ldel").onclick = async () => { if (!confirm(`Remove ${l.qty}× ${l.part} ${cname(l.color)}?`)) return; await api("lot/" + l.id, { action: "delete" }); const k = await api("session/" + sid); renderLots(k.lots, true); }; }); }

V.done = async j => { const s = j.s, ls = j.lots, w = await estWeight(ls), sid = s.id;
  main.innerHTML = `<div class="sess"><div><small class="muted">Finished ${esc(ctime(s.ended))}</small><h1 id="sname">${esc(s.name || "Session " + sid.slice(-4))}</h1></div><span class="pill done">done</span>${sessMenu(s)}</div>${sessActs(s)}
  <div class="card stat"><div><b>${ls.length}</b><span>lots</span></div><div><b>${pcs(ls)}</b><span>pieces</span></div><div><b>${s.weighed_g ? fmtW(s.weighed_g) : "pending"}</b><span>weighed (final)</span></div><div><b>${fmtW(w.g)}</b><span>estimated</span></div></div>
  <div class="card" id="dpay"><b>Pay</b> <span id="dpay_v" class="small">Loading…</span><p class="small muted">Estimate. Final pay uses the scale weight at drop-off.</p></div>
  <p class="small muted">Started ${esc(ctime(s.started))} · finished ${esc(ctime(s.ended))}.${w.miss ? ` ${w.miss} lot${w.miss === 1 ? " has" : "s have"} no catalog weight, so they are not in the estimate.` : ""}</p>
  ${j.drawer?.ready ? drwExports(j) : `<div class="row2"><a class="btn gold" href="${BASE}/api/session/${sid}/export.csv" download>⬇ Spreadsheet (CSV)</a><a class="btn" href="${BASE}/api/session/${sid}/export.bsx" download>⬇ Inventory file</a></div>`}
  <h2>Lot list</h2><div id="lots" class="card flatlist"></div><span id="ltot" hidden></span>
  <button type="button" class="btn wide" id="reopen">Reopen to add or fix parts</button>`;
  api("pay").then(p => { const x = (p.sessions || []).find(y => y.id === sid), n = $("#dpay_v"); if (n) n.innerHTML = x ? sessPayHTML(x) : `<span class="payln"><span class="payk">Estimated:</span>${money(0)} · ${w.g ? fmtW(w.g) : "0 oz"}</span><span class="payln"><span class="payk">Weighed (final):</span>pending, staff weigh it on the scale</span>`; }).catch(() => {});   // t808-8
  main.querySelectorAll(".drwx a").forEach(a => a.addEventListener("click", () => setTimeout(rerender, 1500)));
  renderLots(ls, false); $("#reopen").onclick = async () => { const r = await api("session/" + sid, { action: "reopen" }); if (r.ok) route(); }; };

// t808-8: staff only (pay_admins). Enter or clear the scale weight per session; grams and lb/oz shown together
V.admin = async () => { const j = await api("admin/sessions"); if (j.error) { main.innerHTML = `<div class="card"><h2>Staff only</h2></div>`; return; }
  const byLine = x => `by ${esc(x.weighed_by)}, ${esc(x.weighed_at ? new Date(x.weighed_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "")}`;   // t808-9
  const lbOz = g => { const oz = g / G_OZ, lb = Math.floor(oz / 16); return `${lb} lb ${(oz - lb * 16).toFixed(1)} oz`; };
  const row = x => `<div class="card awrow" data-sid="${x.id}"><div class="grow"><b>${esc(x.name || "Session " + x.id.slice(-4))}</b> <span class="pill ${x.status}">${x.status}</span><br><span class="small muted">${esc(x.username)} · ${esc(ctime(x.started))} · ${money(x.rate_per_lb)}/lb</span><br>
   <span class="small">Est. ${fmtW(x.est_g)} (${x.est_g.toFixed(1)} g) · ${money(x.est_pay)}${x.missing ? ` · ${x.missing} without weight` : ""}</span></div>
   <form class="aw"><label class="small">Enter scale weight<span class="scanrow"><input class="awg" type="number" min="0" step="0.1" inputmode="decimal" placeholder="grams" aria-label="Scale weight in grams" value="${x.weighed_g ?? ""}"> g <input class="awl" type="number" min="0" step="0.001" inputmode="decimal" placeholder="lb" aria-label="Scale weight in pounds" value="${x.weighed_g ? (x.weighed_g / 453.59237).toFixed(3) : ""}"> lb</span></label>
   <span class="small muted awc">${x.weighed_g ? "= " + lbOz(x.weighed_g) : ""}</span><span class="row2"><button class="btn small gold">Save</button><button type="button" class="btn small ghost awx"${x.weighed_g ? "" : " hidden"}>Clear</button></span>
   <span class="small awf">${x.final_pay != null ? `<b class="final">Final ${money(x.final_pay)}</b> (scale weight, no cut)` : ""}</span><span class="small muted awby">${x.weighed_by ? byLine(x) : ""}</span></form><a class="btn small ghost awph" href="#/admin/photos/${x.id}">🔍 Photos · re-find parts</a></div>`;
  main.innerHTML = `<h2>Scale weights</h2><p class="small muted">Estimate. Final pay uses the scale weight at drop-off. Enter the weight from the scale when the sorter drops off the parts.</p>${j.sessions.map(row).join("") || `<div class="card">No sessions.</div>`}`;
  main.querySelectorAll(".awrow").forEach(r => { const sid = r.dataset.sid, g = r.querySelector(".awg"), l = r.querySelector(".awl"), c = r.querySelector(".awc"), f = r.querySelector(".awf"), x = r.querySelector(".awx");
    const show = () => { c.textContent = +g.value > 0 ? "= " + lbOz(+g.value) : ""; };
    g.oninput = () => { l.value = +g.value > 0 ? (+g.value / 453.59237).toFixed(3) : ""; show(); }; l.oninput = () => { g.value = +l.value > 0 ? (+l.value * 453.59237).toFixed(1) : ""; show(); };
    const save = async v => { const k = await api("admin/weigh", { sid, weighed_g: v }); if (k.error) { f.textContent = k.error; return; } f.innerHTML = k.final_pay != null ? `<b class="final">Final ${money(k.final_pay)}</b> (scale weight, no cut) · saved` : "Cleared"; x.hidden = k.weighed_g == null; r.querySelector(".awby").innerHTML = k.weighed_by ? byLine(k) : ""; if (k.weighed_g == null) { g.value = l.value = ""; show(); } };
    r.querySelector("form").onsubmit = e => { e.preventDefault(); if (+g.value > 0) save(+g.value); else f.textContent = "Enter a weight above 0."; }; x.onclick = () => save(null); }); };
V.help = () => { main.innerHTML = `<h1>Help</h1><div class="card faq">
  <details open><summary><b>Taking a good photo</b></summary><p class="small">Plain, light sheet of paper; parts flat and not touching; phone straight above; good light, no hard shadows. 10–25 parts per photo works best.</p></details>
  <details><summary><b>Estimated vs. weighed</b></summary><p class="small">The <b>Estimated</b> weight comes from catalog weights and is kept about 15% under on purpose. Estimated pay uses this low weight. <b>Final pay uses the scale weight at drop-off</b> (no cut). You do not need to weigh anything.</p></details>
  <details><summary><b>A part has no box</b></summary><p class="small">After the photo, tap the part (or drag a box around it), then tap <b>Done · make cards</b>.</p></details>
  <details><summary><b>The card is wrong</b></summary><p class="small">Tap another match under <b>Other matches</b>, change the color with the color button (tick <b>Show all colors</b> if it is not listed), or fix the count with − / +. Not a part at all? <b>Drop</b> it.</p></details>
  <details><summary><b>A part was not recognised</b></summary><p class="small">It is left out. Take another photo of just that part, turned over or from the side.</p></details>
  <details><summary><b>Weights</b></summary><p class="small">Each lot shows an estimate from the parts catalog. When you finish, the session uses this estimated weight; you do not weigh anything. Staff weigh the batch when you bring it in. Estimate. Final pay uses the scale weight at drop-off.</p></details></div>`; };
V.privacy = () => { main.innerHTML = `<h1>Privacy &amp; terms</h1><div class="card legal"><p><b>This is an alpha test.</b> Things may change or break, and data may be reset.</p>
  <h3>What is kept</h3><ul><li>Your username and a hashed password.</li><li>Your sessions and lot lists, with a small picture of each lot.</li><li>Photos taken with the 📷 Phone camera button, or through a phone linked with 📷 Computer camera, are saved to the site (only the part inside the square) so they can be used for your session and to identify the parts. When a phone is linked, its live video goes straight from the phone to the computer and is not stored. Photos you pick with Upload a photo stay on your phone. Only the cut-out picture of each part is sent to a part-recognition service to identify it.</li></ul>
  <h3>Terms</h3><ul><li>Use the app only for sorting parts. Weights are estimates.</li><li>Provided as is, without warranty, during the alpha.</li></ul></div>`; };

async function loadMe() { const j = await api("me"); ME = j.error ? null : j; header(); return ME; }
async function route(keep) { const h = location.hash.slice(1) || "/", path = h.split("?")[0]; if (!keep) scrollTo(0, 0); SCAN_STOP?.(); NAV.mark(path); NAVM.mark(path);
  if (path === "/logout") { await api("logout", {}); ME = null; header(); location.hash = "#/login"; return; }
  if (path === "/privacy") { if (!ME) await loadMe().catch(() => {}); return V.privacy(); }
  if (path === "/login") return V.login();
  if (!ME && !(await loadMe())) { location.hash = "#/login"; return; } if (!NAVM.got) NAVM.load();   // t799a
  document.title = (path.startsWith("/admin") ? "Staff · " : path === "/help" ? "Help · " : path.startsWith("/s/") ? "Session · " : "") + "Paid to Sort · alpha 2";   // t912: page titles
  let m; if (path === "/") return V.home(); if ((m = path.match(/^\/admin\/photos\/([\w-]+)$/))) return V.adminPhotos(m[1]); if ((m = path.match(/^\/s\/([\w-]+)$/))) return V.session(m[1]); if ((m = path.match(/^\/s\/([\w-]+)\/review$/))) { await V.session(m[1]); if (!$$(".pcard").length && !$$("#lots .lrow, #lots > *").length && $("#addphoto")) { toast("No photos yet. Add a photo first, then review its parts here.", 4000); $("#empty0")?.classList.add("flash"); $("#addphoto")?.focus(); return; } const t = $("#checksec:not(.empty)") || $("#lots") || $(".stat"); t?.scrollIntoView({ block: "start" }); return; } if (path === "/help") return V.help(); if (path === "/admin" && ME.user.admin) return V.admin();
  main.innerHTML = `<div class="card"><h2>Page not found</h2><a class="btn gold wide" href="#/">Home</a></div>`; }
// photos from a linked phone (the capture page hosts this app in a frame so the phone link stays up): data: URLs -> one batch
async function handGet(sid) { try { const db = await new Promise((res, rej) => { const r = indexedDB.open("pts2-hand", 1); r.onupgradeneeded = () => r.result.createObjectStore("h"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return await new Promise(r => { const t = db.transaction("h", "readwrite"), os = t.objectStore("h"), q = os.get(sid); q.onsuccess = () => { r(q.result || null); os.delete(sid); }; q.onerror = () => r(null); }); } catch (e) { return null; } }
// ---- v26 (t743u): the session's photos from every screen. While the session page is visible it asks every 2.5 s for the session's photo list
// (ETag: unchanged -> 304, nothing to do; paused while hidden). Each new photo is shown in this screen's photo list; if no screen has claimed it yet,
// this one claims it and finds/identifies its parts (exactly once across screens; photos that came over the phone link are claimed on upload).
const DEV = (() => { try { let d = localStorage.getItem("pts2-dev"); if (!d) { d = Math.random().toString(36).slice(2, 12); localStorage.setItem("pts2-dev", d); } return d; } catch (e) { return "nodev"; } })();
// t901: lease heartbeat. Every photo this screen is finding parts for renews its claim every 10 s; if this page is closed or refreshed the claim runs out
// after 45 s and the next screen (or this one after reload) takes it over. PTS_FINDING = photos (pids) whose parts are still being found anywhere.
const BEAT = new Set(); window.PTS_FINDING = new Set();
const beatAdd = (sid, n) => n && BEAT.add(sid + "|" + n), beatDel = (sid, n) => BEAT.delete(sid + "|" + n);
setInterval(() => { if (!BEAT.size) return; const by = {}; for (const k of BEAT) { const i = k.indexOf("|"); (by[k.slice(0, i)] = by[k.slice(0, i)] || []).push(k.slice(i + 1)); }
  for (const sid in by) fetch(`/alpha2/api/session/${encodeURIComponent(sid)}/photos/claim`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ names: by[sid], by: DEV, beat: true }) }).catch(() => {}); }, 10000);
window.RPH_SHOW = new Set(); window.RPH_NEW = new Set(); window.RPH_GONE = new Set(); const RPH_DONE = [];
async function rerender() { const y = scrollY, c = $(".scol1"), cy = c ? c.scrollTop : 0; await route(true); scrollTo(0, y); const c2 = $(".scol1"); if (c2) c2.scrollTop = cy; }
const RPH_MAP = sid => { try { return JSON.parse(localStorage.getItem("pts2-rph-" + sid) || "{}"); } catch (e) { return {}; } }, RPH_PUT = (sid, m) => { try { localStorage.setItem("pts2-rph-" + sid, JSON.stringify(m)); } catch (e) {} };
const RPH_LOCAL = (sid, names) => { const m = RPH_MAP(sid); for (const n of names) m[n] = m[n] || "local"; RPH_PUT(sid, m); };
async function rphDone1(sid, n) { beatDel(sid, n); const i = RPH_DONE.findIndex(([a, b]) => a === sid && b === n); if (i < 0 || !n) return; RPH_DONE.splice(i, 1); await api(`session/${sid}/photos/claim`, { names: [n], by: DEV, done: true }).catch(() => {}); }
async function rphDone() { const by = {}; for (const [sid, n] of RPH_DONE.splice(0)) { beatDel(sid, n); (by[sid] = by[sid] || []).push(n); } for (const sid in by) await api(`session/${sid}/photos/claim`, { names: by[sid], by: DEV, done: true }).catch(() => {}); }
const RPH = window.PTS_RPH = { pend: {}, live: new Set(), tried: {}, retried: [], inflight: 0, sid: null, etag: "", busy: false, work: Promise.resolve(), processed: [], shown: [], polls: 0, n304: 0 };
async function rphPoll() { const sid = RPH.sid; if (!sid || RPH.busy || document.visibilityState !== "visible" || location.hash !== "#/s/" + sid) return;
  if (window.PTS_HANDOFF && PTS_HANDOFF.done < PTS_HANDOFF.n) return; RPH.busy = true; RPH.polls++;
  try { const r = await fetch(`/alpha2/api/session/${encodeURIComponent(sid)}/photos`, { credentials: "same-origin", headers: RPH.etag && !Object.keys(RPH.pend).length ? { "if-none-match": RPH.etag } : {} });   // t901: while a photo waits on another screen, always get the full list (its lease may run out)
    if (r.status === 304) { RPH.n304++; return; } if (r.status === 404 || r.status === 403) { RPH.sid = null; main.innerHTML = goneHTML({ _status: r.status, error: r.status === 404 ? "Session not found." : "This session belongs to another account." }); return; } if (!r.ok) return; const tag = r.headers.get("etag") || "", rows = (await r.json()).photos || [], m = RPH_MAP(sid), add = [];
    const names = new Set(rows.map(p => p.name)), gone = Object.entries(m).filter(([n, pid]) => pid !== "local" && !names.has(n)).map(([, pid]) => pid), late = [];   // t788: photos deleted elsewhere leave this screen
    let chg = false; gone.forEach(pid => { if (!RPH_GONE.has(pid)) { RPH_GONE.add(pid); chg = true; } });
    for (const p of rows) { if (RPH.pend[p.name] && p.done) { late.push([p.name, RPH.pend[p.name]]); delete RPH.pend[p.name]; } }
    if (late.length) { await ZSYNC.pull(sid, Object.fromEntries(late)).catch(() => {}); chg = true; }
    { const F = new Set(rows.filter(p => !p.done && m[p.name] && m[p.name] !== "local").map(p => m[p.name])), O = window.PTS_FINDING;   // t901: "Finding parts…" until the photo is done
      if (F.size !== O.size || [...F].some(x => !O.has(x))) { window.PTS_FINDING = F; if (O.size || F.size) chg = true; } }
    for (const p of rows) { if (m[p.name]) {   // already on this screen. t808-11: retry it if it is not done, nothing here is working on it, and it was never claimed or its claim is over 3 min old (a finder copy that stopped mid-batch)
        if (!p.done && !RPH.live.has(p.name) && (!RPH.pend[p.name] || (p.claim && p.claimed_at < Date.now() - 40000)) && (!p.claim || (p.claimed_at && p.claimed_at < Date.now() - 40000)) && !RPH.tried[p.name]) {
          delete RPH.pend[p.name]; RPH.tried[p.name] = Date.now(); setTimeout(() => delete RPH.tried[p.name], 60000);
          const b = await fetch(`/alpha2/api/session/${encodeURIComponent(sid)}/photos/${p.seq}.jpg`, { credentials: "same-origin" }).then(x => x.ok ? x.blob() : null).catch(() => null); if (!b) continue;
          let pid = m[p.name]; if (pid === "local" || !(await ZM.photo(pid).catch(() => null))) { const bmp = await createImageBitmap(b); pid = await ZM.addPhoto(b, bmp.width, bmp.height); SPH.add(sid, pid); PNAME.set(pid, sid, p.name); m[p.name] = pid; RPH_PUT(sid, m); RPH_SHOW.add(pid); chg = true; }
          RPH.retried.push(p.name); add.push({ p, b, pid }); }
        continue; }
      if (p.by === DEV && p.src !== "phone") continue;
      const busy = p.claim && !p.done && p.claim !== DEV;   // t762: another device is finding its parts; t788: show the photo now, its boxes follow when done
      const b = await fetch(`/alpha2/api/session/${encodeURIComponent(sid)}/photos/${p.seq}.jpg`, { credentials: "same-origin" }).then(x => x.ok ? x.blob() : null).catch(() => null); if (!b) return;
      const bmp = await createImageBitmap(b), pid = await ZM.addPhoto(b, bmp.width, bmp.height); SPH.add(sid, pid); PNAME.set(pid, sid, p.name); m[p.name] = pid; RPH_PUT(sid, m); RPH.shown.push(p.name); RPH_SHOW.add(pid); if (busy) { RPH.pend[p.name] = pid; RPH_NEW.add(pid); chg = true; } else add.push({ p, b, pid }); }
    RPH.etag = tag; if (!add.length) { if (chg && location.hash === "#/s/" + sid) await rerender(); return; }
    if (chg && !add.some(x => x.p.done) && location.hash === "#/s/" + sid) await rerender();
    const fin = add.filter(x => x.p.done);   // t762/t766: processed on another device: its boxes come from the server, then it fades in
    if (fin.length) { await ZSYNC.pull(sid, Object.fromEntries(fin.map(x => [x.p.name, x.pid]))).catch(() => {}); fin.forEach(x => { RPH_SHOW.add(x.pid); RPH_NEW.add(x.pid); }); if (location.hash === "#/s/" + sid) await rerender(); }
    const free = add.filter(x => !x.p.done); if (!free.length) return; const w = await api(`session/${sid}/photos/claim`, { names: free.map(x => x.p.name), by: DEV, strict: true }), won = new Set(w.won || []), mine = free.filter(x => won.has(x.p.name));
    const lost = free.filter(x => !won.has(x.p.name)); lost.forEach(x => { RPH.pend[x.p.name] = x.pid; RPH_NEW.add(x.pid); }); if (location.hash === "#/s/" + sid) await rerender();   // t788: another device is finding its parts: show the photo now
    // t808-11: one photo at a time, each reported done as soon as it is finished (a stopped batch no longer loses the photos already done)
    mine.forEach(x => { RPH_NEW.add(x.pid); RPH.live.add(x.p.name); beatAdd(sid, x.p.name); RPH.inflight++; RPH.work = RPH.work.then(async () => { try { await processBatch(sid, [x.b], null, [x.pid]); RPH.processed.push(x.p.name);
      await api(`session/${sid}/photos/claim`, { names: [x.p.name], by: DEV, done: true }).catch(() => {}); } catch (e) { console.warn("photo sync", e); } finally { RPH.inflight--; RPH.live.delete(x.p.name); beatDel(sid, x.p.name); } }); });
  } catch (e) { console.warn("photo sync", e); } finally { RPH.busy = false; } }
function rphStart(sid) { if (RPH.sid !== sid) { RPH.sid = sid; RPH.etag = ""; } RPH.etag = ""; setTimeout(rphPoll, 300);
  if (!RPH.timer) { RPH.timer = setInterval(rphPoll, 2500); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") rphPoll(); }); } }
window.PTS_PROCESS = async (sid, images, ids) => { const blobs = await Promise.all(images.map(d => fetch(d).then(r => r.blob()))); return processBatch(sid, blobs, ids); };
// ---- v27 (t746): back / forward in the header, tied to the browser history (every screen change is a history entry, so the
// browser and phone back gestures agree with the buttons). Each entry carries its position; back with no history goes up one level.
const NAV = window.PTS_NAV = { up: p => { let m; if ((m = p.match(/^\/s\/([\w-]+)\/review$/))) return "#/s/" + m[1]; if (p !== "/" && p !== "/login" && p !== "/logout") return "#/"; return null; },
  mark(path) { let st = history.state; if (!st || st.i == null) { const c = sessionStorage.getItem("pts2-navi"), i = c == null ? 0 : +c + 1; history.replaceState({ ...(st || {}), i }, ""); sessionStorage.setItem("pts2-navmax", i); }
    NAV.i = history.state.i; sessionStorage.setItem("pts2-navi", NAV.i); NAV.path = path; NAV.paint(); },
  paint() { const b = $("#navback"), f = $("#navfwd"); if (!b) return; const mx = +(sessionStorage.getItem("pts2-navmax") || 0);
    b.disabled = !(NAV.i > 0 || NAV.up(NAV.path || "/")); f.disabled = !(NAV.i < mx); },
  back() { if (NAV.i > 0) history.back(); else { const u = NAV.up(NAV.path || "/"); if (u) location.hash = u; } }, fwd() { if (!$("#navfwd").disabled) history.forward(); } };
$("#navback").onclick = NAV.back; $("#navfwd").onclick = NAV.fwd;
// ---- v27 (t746): what you can do with a session, and the rename / delete dialogs (owner-checked on the server)
function sessActs(s) { const sid = s.id, open = s.status === "open";
  return `<div class="card sacts"><p class="small muted sahint">${open ? "Here you can add photos of this bag’s parts, check what was found, and keep the lot list. You can also rename or delete the session." : "This session is finished. You can look at its lot list, download it, rename the session or delete it."}</p>
  <div class="sabtns"><button type="button" class="btn" id="ren" data-act="ren">✏️ Rename</button>${open ? `<a class="btn" id="addph" href="/alpha2/capture/?session=${encodeURIComponent(sid)}&return=session">📷 Add photos</a><button type="button" class="btn" data-act="qr">📱 Phone QR</button>` : ""}${open ? `<a class="btn" id="revbtn" href="#/s/${sid}/review">✅ Review parts</a>` : ""}</div><div class="sadel"><button type="button" class="btn danger small" id="delsess" data-act="del">🗑 Delete session</button></div></div>`; }
// t772: on wide screens the session's actions live in a "⋯ Session" menu next to the title (the bar above is for phones)
function sessMenu(s) { const sid = s.id, open = s.status === "open";
  return `<span class="smquick">${open ? `<a class="btn smq" href="/alpha2/capture/?session=${encodeURIComponent(sid)}&return=session">📷 Add photos</a>` : ""}<a class="btn smq" href="#/s/${sid}/review">${open ? "✅ Review parts" : "📋 Lot list"}</a></span><span class="smenu"><button type="button" class="btn smb" id="smb" aria-haspopup="menu" aria-expanded="false">⚙ Session options <span aria-hidden="true">▾</span></button><div class="menu" id="smm" role="menu" hidden>
  <button type="button" role="menuitem" data-act="ren">✏️ Rename</button>${open ? `<a role="menuitem" href="/alpha2/capture/?session=${encodeURIComponent(sid)}&return=session">📷 Add photos</a><button type="button" role="menuitem" data-act="qr">📱 Phone QR</button>` : ""}<a role="menuitem" href="#/s/${sid}/review">${open ? "✅ Review parts" : "📋 Lot list"}</a>${open ? `<button type="button" role="menuitem" class="w-blk" data-act="newqr">🔄 New QR code</button>` : ""}<button type="button" role="menuitem" class="w-blk" data-act="relay">↔ Reset layout</button><button type="button" role="menuitem" class="danger" data-act="del">🗑 Delete session</button></div></span>`; }
function wireActs(s) { const sid = s.id, nm = () => $("#sname")?.textContent || s.name || "Session " + sid.slice(-4);
  const A = { ren: () => sessEdit(sid, nm(), n => { $("#sname").textContent = n || "Session " + sid.slice(-4); s.name = n; }), qr: b => qrPop(sid, $("#phst") || b), del: null, relay: () => resetLayout(),
    newqr: async () => { if (!confirm("Make a new code? The old QR code for this session stops working.")) return; const i = $("#sqri"); if (i) await sessQR(sid, true, i); else { $("#qrpop") || qrPop(sid, $("#phst") || $("#smb")); await sessQR(sid, true); } toast("New QR code made"); } };
  menuWire($("#smb"), $("#smm"));
  A.del = async () => { const ph = await fetch(`${BASE}/api/session/${encodeURIComponent(sid)}/photos`, { credentials: "same-origin", cache: "no-store" }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
    sessDelete(sid, nm(), Math.max((ph.photos || []).length, nLocal(sid)), () => { RPH.sid = null; location.replace("#/"); }); };
  $$("[data-act]").forEach(b => b.addEventListener("click", e => { $("#smm") && ($("#smm").hidden = true); A[b.dataset.act]?.(b.closest(".smenu") ? $("#smb") : b); })); }
function dlg(html) { const d = document.createElement("dialog"); d.className = "pdlg"; d.innerHTML = html; document.body.append(d); d.addEventListener("close", () => d.remove()); d.showModal(); return d; }
function sessEdit(sid, name, done) { const d = dlg(`<form method="dialog"><h3>Rename session</h3><label>Name<input name="n" maxlength="60" value="${esc(name)}"></label><p class="err" role="alert"></p><div class="row2"><button value="cancel" class="btn ghost" formnovalidate>Cancel</button><button value="ok" class="btn gold" id="dsave">Save</button></div></form>`);
  d.querySelector("form").onsubmit = async e => { if (e.submitter?.value !== "ok") return; e.preventDefault(); const n = d.querySelector("input").value.trim();
    const r = await api("session/" + sid, { action: "rename", name: n }); if (!r.ok) { d.querySelector(".err").textContent = r.error || "Could not save"; return; } d.close(); toast("Saved"); done(n); }; }
// t776: soft delete; the session is kept for 30 days and can be restored from "Recently deleted" on the home page
function nLocal(sid) { try { return new Set(SPH.list(sid)).size; } catch (e) { return 0; } }
function sessDelete(sid, name, nph, done) { const d = dlg(`<form method="dialog"><div class="dhead"><span class="dico" aria-hidden="true">!</span><h3 id="dtitle">Delete “${esc(name)}”?</h3></div><p class="dbody">This removes the session, its lot list and its ${nph} photo${nph === 1 ? "" : "s"} from your list, and its QR code stops working. You can restore it from <b>Recently deleted</b> on the home page for 30 days.</p><p class="err" role="alert"></p><div class="row2"><button value="cancel" class="btn ghost" id="dcancel">Cancel</button><button value="ok" class="btn danger" id="dok">Delete session</button></div></form>`);
  d.setAttribute("aria-labelledby", "dtitle"); d.querySelector("#dcancel").focus();
  d.addEventListener("click", e => { if (e.target === d) d.close(); });   // a click on the dim area cancels (Esc cancels natively)
  d.querySelector("form").onsubmit = async e => { if (e.submitter?.value !== "ok") return; e.preventDefault(); const r = await api("session/" + sid, { action: "delete" });
    if (!r.ok && r._status !== 404) { d.querySelector(".err").textContent = r.error || "Could not delete"; return; } d.close(); toast("Session deleted. You can restore it from Recently deleted."); done(); }; }
async function delList() { const j = await api("sessions/deleted"); const box = document.getElementById("rdel"); if (!box || !j.sessions || !j.sessions.length) return;
  box.innerHTML = `<details class="rdel"><summary>Recently deleted (${j.sessions.length})</summary><p class="small muted">Deleted sessions are kept for 30 days.</p>${j.sessions.map(s => `<div class="card row rdrow" data-sid="${s.id}"><span class="grow"><b>${esc(s.name || "Session " + s.id.slice(-4))}</b><br><span class="small muted">Deleted ${esc(ctime(s.deleted_at))} · ${s.photos || 0} photo${s.photos === 1 ? "" : "s"} · ${s.lots} card${s.lots === 1 ? "" : "s"}</span></span><button type="button" class="btn small rrest">Restore</button></div>`).join("")}</details>`;
  box.querySelectorAll(".rdrow").forEach(r => r.querySelector(".rrest").onclick = async () => { const x = await api("session/" + r.dataset.sid, { action: "restore" }); if (x.ok) { toast("Session restored"); route(); } else toast(x.error || "Could not restore"); }); }
function goneHTML(j) { return `<div class="card"><h2>${j._status === 404 ? "Session not found" : j._status === 403 ? "Not your session" : "Could not open this session"}</h2><p>${esc(j.error || "")}${j._status === 404 ? " It may have been deleted in another tab." : ""}</p><a class="btn gold wide" href="#/">Back to my sessions</a></div>`; }

// v19: this session's own QR code. It opens the capture page on a phone, joined to this session (the phone must be signed in to this account).
// t770: the session's one QR code, in a small popover ("Phone QR")
function qrPop(sid, anchor) { let p = document.getElementById("qrpop"); if (p) { p.remove(); return; }
  p = document.createElement("div"); p.id = "qrpop"; p.className = "card qrpop"; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Phone QR");
  p.innerHTML = `<div class="row"><b class="grow">📱 Add photos from a phone</b><button type="button" class="btn small ghost iconb" id="qrx" aria-label="Close">✕</button></div><div class="sqr" id="sqr" aria-label="QR code for this session"></div><p class="muted small qrhint">Scan with your phone’s camera · session <b>${esc(sid.slice(-4))}</b></p>`;
  document.body.append(p); const r = anchor?.getBoundingClientRect?.(), W = Math.min(300, innerWidth - 16);
  p.style.width = W + "px"; p.style.top = (scrollY + (r ? r.bottom + 6 : 80)) + "px"; p.style.left = Math.max(8, Math.min(innerWidth - W - 8, r ? r.left : 8)) + "px";
  const close = () => { p.remove(); document.removeEventListener("pointerdown", out, true); document.removeEventListener("keydown", esc_); }, out = e => { if (!p.contains(e.target) && !(anchor && anchor.contains(e.target))) close(); }, esc_ = e => { if (e.key === "Escape") close(); };
  setTimeout(() => document.addEventListener("pointerdown", out, true)); document.addEventListener("keydown", esc_); addEventListener("hashchange", close, { once: true }); $("#qrx").onclick = close; sessQR(sid); }
// a small dropdown menu: toggles on its button, closes on outside click, Esc or a route change
function menuWire(btn, m) { if (!btn || !m) return; const set = o => { m.hidden = !o; btn.setAttribute("aria-expanded", o ? "true" : "false"); };
  btn.onclick = e => { e.stopPropagation(); const o = m.hidden; $$(".menu").forEach(x => { if (x !== m) x.hidden = true; }); set(o); if (o) m.querySelector("a,button")?.focus(); };
  document.addEventListener("click", e => { if (!m.hidden && !m.contains(e.target) && e.target !== btn) set(false); });
  m.addEventListener("keydown", e => { if (e.key === "Escape") { set(false); btn.focus(); } }); m.addEventListener("click", e => { if (e.target.closest("a,button")) set(false); }); }
async function sessQR(sid, fresh, el) { const box = el || document.getElementById("sqr"); if (!box) return;
  if (!window.qrcode) await new Promise(r => { const sc = document.createElement("script"); sc.src = "/alpha2/vendor/qrcode.min.js"; sc.onload = sc.onerror = r; document.head.append(sc); });
  const j = await api("session/" + encodeURIComponent(sid) + "/phonelink", fresh ? { fresh: true } : {}); if (!j.token || !window.qrcode) { box.textContent = "QR code not available right now."; return; }
  const link = `${location.origin}/alpha2/capture/?join=${j.token}`, q = qrcode(0, "M"); q.addData(link); q.make(); box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); box.dataset.link = link;
  const b = document.getElementById("sqnew"); if (b) b.onclick = () => { if (confirm("Make a new code? The old QR code for this session stops working.")) { sessQR(sid, true); const i = document.getElementById("sqri"); if (i && i !== box) setTimeout(() => sessQR(sid, false, i), 1500); } };
  if (fresh && box.id !== "sqri" && document.getElementById("sqri")) setTimeout(() => sessQR(sid, false, document.getElementById("sqri")), 800); }

// ---- t773: main navigation. Tabs follow the route (active state, dropdowns), an account menu (name + Log out), and a drawer on phones.
// Every item is a plain link, so back / forward work as usual.
const NAVM = window.PTS_NAVM = { open: [], path: "/",
  tabs() { const p = NAVM.path, on = t => (t === "home" ? p === "/" : t === "sess" ? /^\/s\//.test(p) : /^\/(help|privacy)$/.test(p)) ? ' aria-current="page" class="tab on"' : ' class="tab"';
    const sl = NAVM.list().map(s => `<a role="menuitem" href="#/s/${s.id}"${NAVM.cur() === s.id ? ' aria-current="page"' : ""}>${NAVM.row(s)}</a>`).join("");
    return [`<a href="#/"${on("home")}>Home</a>`,
      `<span class="tabdd"><button type="button"${on("sess")} id="tb_s" aria-haspopup="menu" aria-expanded="false">Sessions ▾</button><div class="menu" id="tm_s" role="menu" hidden>${sl || '<span class="small muted mi">No open sessions</span>'}<a role="menuitem" href="#/" data-new="1">+ New session</a></div></span>`,
      `<span class="tabdd"><button type="button"${on("help")} id="tb_h" aria-haspopup="menu" aria-expanded="false">Help ▾</button><div class="menu" id="tm_h" role="menu" hidden><a role="menuitem" href="#/help">How it works</a><a role="menuitem" href="#/privacy">Privacy</a></div></span>`].join(""); },
  paint() { const t = $("#tabs"); if (!t) return; t.hidden = !ME; t.innerHTML = ME ? NAVM.tabs() : ""; menuWire($("#tb_s"), $("#tm_s")); menuWire($("#tb_h"), $("#tm_h"));
    const sl = NAVM.list().map(s => `<a href="#/s/${s.id}">${NAVM.row(s)}</a>`).join(""), d = $("#dlinks");
    if (d) d.innerHTML = ME ? `<a href="#/"${NAVM.path === "/" ? ' aria-current="page"' : ""}>Home</a><p class="dsub">Open sessions</p>${sl || '<span class="small muted">None</span>'}<a href="#/" data-new="1">+ New session</a><p class="dsub">Help</p><a href="#/help"${NAVM.path === "/help" ? ' aria-current="page"' : ""}>How it works</a><a href="#/privacy"${NAVM.path === "/privacy" ? ' aria-current="page"' : ""}>Privacy</a>` : `<a href="#/login">Sign in</a><a href="#/privacy">Privacy</a>`; },
  mark(p) { NAVM.path = p; NAVM.drawer(false); NAVM.paint(); if (ME && p !== "/" && (!NAVM.got || /^\/s\//.test(p))) NAVM.load(); },   // t788: was fetched once per page load, so a session made later (New session) never showed
  load() { if (NAVM.busy) return; NAVM.busy = 1; api("sessions").then(j => { if (j.sessions) { NAVM.now = j.now; NAVM.at = Date.now(); NAVM.sess(j.sessions.filter(s => !s.deleted_at && s.status === "open")); } }).catch(() => {}).finally(() => { NAVM.busy = 0; }); },   // t799a: got is set only when the list is in
  cur() { const m = NAVM.path.match(/^\/s\/([\w-]+)/); return m ? m[1] : null; },
  list() { const c = NAVM.cur(), o = [...NAVM.open].sort((a, b) => String(b.started || "").localeCompare(String(a.started || ""))), i = o.findIndex(s => s.id === c); if (i > 0) o.unshift(o.splice(i, 1)[0]); return o.slice(0, 8); },
  row(s) { return `<b>${esc(s.id.slice(-4))}</b> · ${esc(ctime(s.started))} · ${+s.photos || 0} photo${+s.photos === 1 ? "" : "s"}${NAVM.cur() === s.id ? ' <i class="mcur">current</i>' : ""}`; },
  sess(open) { NAVM.got = 1; NAVM.open = open; NAVM.paint(); STABS.paint(); },
  drawer(o) { const d = $("#drawer"), b = $("#hamb"); if (!d) return; d.hidden = !o; b.setAttribute("aria-expanded", o ? "true" : "false"); document.body.classList.toggle("noscroll", !!o); if (o) d.querySelector("a,button")?.focus(); } };
menuWire($("#acctb"), $("#acctm"));
$("#hamb").onclick = () => NAVM.drawer($("#drawer").hidden); $("#dclose").onclick = () => NAVM.drawer(false);
$("#drawer").addEventListener("click", e => { if (e.target.id === "drawer") NAVM.drawer(false); if (e.target.closest("a")) NAVM.drawer(false); });
addEventListener("keydown", e => { if (e.key === "Escape" && !$("#drawer").hidden) NAVM.drawer(false); });
// t788: "+ New session" in the Sessions menu / phone drawer creates a session and opens it (it used to only go to the home page)
let NEWBUSY = false; document.addEventListener("click", async e => { const a = e.target.closest("a[data-new]"); if (!a) return; e.preventDefault(); if (NEWBUSY) return; NEWBUSY = true;
  try { const r = await api("sessions", {}); if (r.ok) location.hash = "#/s/" + r.id; else toast(r.error || "Could not start a session"); } finally { NEWBUSY = false; } });
// t808-6: in-session "Estimate" bar + Finish line: same estWeight as everywhere, x YOUR rate from GET pay (display only). Counts approved lots and cards still to check, minus dropped ones.
let SBT = 0, SBR; function sumBar(sid) { clearTimeout(SBT); SBT = setTimeout(async () => { if (!$("#sumbar") && !$("#ffw")) return; const [j, p] = await Promise.all([api("session/" + sid), SBR ? SBR : (SBR = api("pay").catch(() => ({})))]);
  const D = window.PTS_DROPS || new Set(), ls = [...(j.lots || []), ...(j.check || []).filter(c => !D.has(+c.id))], w = await estWeight(ls), lb = w.g / G_OZ / 16, mode = payMode(j.s), vv = mode === "value" ? await estValue(ls) : null, pay = vv ? vv.pay : computePotentialPay(lb, p.rate_per_lb);
  const t = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; }, oz = w.g / G_OZ, ws = oz >= 16 ? `${lb.toFixed(2)} lb` : `${oz.toFixed(1)} oz`;
  t("sb_w", ws); t("sb_p", money(pay)); t("ffp", money(pay)); const fw = $("#ffw span"); if (fw) fw.textContent = ws;
  const m = $("#sb_m"); if (m) { m.hidden = !w.miss; m.textContent = w.miss ? ` · ${w.miss} part${w.miss === 1 ? " has" : "s have"} no weight` : ""; } const sf = $("#sb_f"); if (sf) { const wg = j.s && j.s.weighed_g; sf.hidden = !wg; sf.innerHTML = wg ? ` · <b>Final ${money(computePotentialPay(wg / 453.59237, p.rate_per_lb))}</b> <span class="muted small">(scale ${fmtW(wg)})</span>` : ""; }
  const prev = window.PTS_SUM && window.PTS_SUM.sid === sid ? window.PTS_SUM.pay : null; window.PTS_SUM = { sid, g: w.g, pay, miss: w.miss, mode, priceMiss: vv ? vv.miss : 0 }; if (vv || window.PTS_PMARK) markPrices(vv); if (prev != null && window.PTS_SUM_MODE !== mode) window.PTS_SUM_MODE = mode, renderMeter(null); else window.PTS_SUM_MODE = mode, renderMeter(prev); }, 250); }
// t809-17: earnings goal meter. The amount is ALWAYS window.PTS_SUM.pay (the shared estimate above: server weights already x0.85, x your rate) - the meter never does its own math.
// The goal is saved per sorter in this browser only (pts2-goal-<user>); a new phone/browser starts with no goal.
const meKey = k => "pts2-" + k + "-" + ((typeof ME !== "undefined" && ME && ((ME.user && (ME.user.id || ME.user.username)) || ME.id || ME.username)) || "anon");
function getGoal() { const v = +(localStorage.getItem(meKey("goal")) || 0); return v > 0 ? v : null; }
function setGoal(v) { if (v > 0) localStorage.setItem(meKey("goal"), String(Math.round(v * 100) / 100)); else localStorage.removeItem(meKey("goal")); }
function meterHTML() { return `<div class="mtop"><span class="mbig" role="status" aria-live="polite">Est. <b id="sb_p">…</b><span id="sb_gl" hidden> of <b id="sb_gv"></b> goal</span></span><span class="mpop" id="sb_pop" aria-hidden="true"></span>
  <span class="mw"><span id="sb_w">…</span><span id="sb_m" class="small" hidden></span><span id="sb_f" hidden></span></span><span class="mmode"><label class="sr" for="sb_mode">How you are paid</label><select id="sb_mode" class="mmsel" title="${PAY_MODES[payMode()]}">${Object.entries(PAY_MODES).map(([k, v]) => `<option value="${k}" title="${v}"${payMode() === k ? " selected" : ""}>${matchMedia("(max-width:600px)").matches ? PAY_SHORT[k] : v}</option>`).join("")}</select></span>
  <span class="mgoal"><button type="button" class="mgbtn" id="sb_ge">✎ Set a goal</button><form id="sb_gf" class="mgform" hidden novalidate><label class="sr">Earnings goal in dollars</label><span class="mgd">$</span><input type="number" id="sb_gi" min="1" step="1" inputmode="decimal" placeholder="100" aria-label="Earnings goal in dollars"><button class="mgok">Save</button><button type="button" class="mgno">Cancel</button><span class="mgerr small" id="sb_ger" role="alert"></span></form></span></div>
  <div class="mtrack" id="sb_tr" hidden role="progressbar" aria-label="Progress to your goal" aria-valuemin="0" aria-valuemax="100"><div class="mfill" id="sb_fill"></div><i style="left:25%"></i><i style="left:50%"></i><i style="left:75%"></i><span class="mpct" id="sb_pct"></span></div>
  <div class="mnote small" id="sb_n"></div>`; }
function renderMeter(prev) { const S = window.PTS_SUM || {}, pay = S.pay, goal = getGoal(), $i = id => document.getElementById(id); if (!$i("sb_tr")) return;
  if (!$i("sb_ge").dataset.on) wireGoal();
  $i("sb_gl").hidden = !goal; if (goal) $i("sb_gv").textContent = "$" + (goal % 1 ? goal.toFixed(2) : goal); $i("sb_ge").textContent = goal ? "✎" : "✎ Set a goal"; $i("sb_ge").title = goal ? "Edit goal" : "Set a goal"; $i("sb_ge").setAttribute("aria-label", goal ? "Edit goal" : "Set a goal"); $i("sb_ge").classList.toggle("icon", !!goal);
  const tr = $i("sb_tr"), n = $i("sb_n"); tr.hidden = !goal; const m = document.getElementById("sumbar");
  if (goal && pay != null) { const f = Math.max(0, Math.min(1, pay / goal)), pc = Math.floor(f * 100); $i("sb_fill").style.width = f * 100 + "%"; $i("sb_pct").textContent = pc + "%"; tr.setAttribute("aria-valuenow", String(pc));
    const done = pay >= goal; m.classList.toggle("won", done); n.innerHTML = done ? "<b>Goal reached! 🎉</b>" : `Only <b>${money(Math.round((goal - pay) * 100) / 100)}</b> to go`;
    const wk = meKey("goalwon"); if (done && localStorage.getItem(wk) !== String(goal)) { localStorage.setItem(wk, String(goal)); celebrate(m); } }
  else { m.classList.remove("won"); n.textContent = pay == null ? "" : ""; }
  { const pm = S.mode === "value" && S.priceMiss ? `<span class="mpm">+${S.priceMiss} part${S.priceMiss === 1 ? "" : "s"} waiting for price</span>` : ""; if (pm) n.innerHTML += (n.innerHTML ? " · " : "") + pm; n.hidden = !goal && !pm; }
  { const ms = $i("sb_mode"); if (ms && !ms.dataset.on) { ms.dataset.on = "1"; ms.onchange = () => { setPayMode(ms.value); window.PTS_SUM && (window.PTS_SUM.pay = null); const sid = (location.hash.match(/#\/s\/([\w-]+)/) || [])[1]; if (sid) sumBar(sid); }; } if (ms) { ms.value = S.mode || payMode(); ms.title = PAY_MODES[ms.value]; } }
  if (prev != null && pay != null && pay > prev + 0.004) { const pp = $i("sb_pop"); pp.textContent = "+" + money(Math.round((pay - prev) * 100) / 100); pp.classList.remove("go"); void pp.offsetWidth; pp.classList.add("go"); window.PTS_LASTPOP = pp.textContent; } }
// t810-20: approving a card pops what that card adds (same weight / value maths as the meter; nothing pops for a part with no weight or price)
document.addEventListener("click", e => { const b = e.target.closest(".pcard .ok, #cards .ok"), c = b && b.closest("[data-part]"); if (!c || !$("#sumbar")) return;
  const l = { part: c.dataset.part, color: c.dataset.color === "" || c.dataset.color == null ? null : +c.dataset.color, qty: +c.dataset.qty || 1 };
  (async () => { const mode = (window.PTS_SUM || {}).mode || payMode(); let add = 0;
    if (mode === "value") add = (await estValue([l])).pay; else { const p = await (SBR || (SBR = api("pay").catch(() => ({})))), w = await estWeight([l]); add = computePotentialPay(w.g / G_OZ / 16, p.rate_per_lb); }
    const pp = document.getElementById("sb_pop"); if (!pp) return; pp.textContent = add > 0.004 ? "+" + money(Math.round(add * 100) / 100) : "✓"; pp.classList.remove("go"); void pp.offsetWidth; pp.classList.add("go"); window.PTS_LASTPOP = pp.textContent; window.PTS_APPROVEPOP = { mode, add }; })(); }, true);
// t809-19: in value mode, a card whose part+color has no market price says so (it is not counted as $0)
function markPrices(vv) { window.PTS_PMARK = 1; document.querySelectorAll(".pmiss").forEach(e => e.remove()); if (!vv) return;
  document.querySelectorAll("#cards [data-part], .lot.row[data-part]").forEach(c => { if (!vv.missing.has(wkey(c.dataset.part, c.dataset.color === "" ? null : c.dataset.color)) && !vv.missing.has(wkey(c.dataset.part, c.dataset.color))) return; const t = c.querySelector(".nm") || c.querySelector(".grow") || c; t.insertAdjacentHTML("afterend", '<span class="pmiss small">price missing</span>'); }); }
function celebrate(m) { window.PTS_CELEBRATED = (window.PTS_CELEBRATED || 0) + 1; if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; m.classList.add("glow"); const c = document.createElement("div"); c.className = "mconf"; c.setAttribute("aria-hidden", "true");
  c.innerHTML = Array.from({ length: 18 }, (_, i) => `<i style="left:${5 + i * 5.2}%;animation-delay:${(i % 6) * 60}ms;background:${["#F2B233", "#0E4A4F", "#FFF5DA", "#e07a2e"][i % 4]}"></i>`).join(""); m.appendChild(c); setTimeout(() => { c.remove(); m.classList.remove("glow"); }, 1800); }
function wireGoal() { const $i = id => document.getElementById(id), b = $i("sb_ge"), f = $i("sb_gf"), inp = $i("sb_gi"), er = $i("sb_ger"); b.dataset.on = "1";
  const open = v => { f.hidden = !v; b.hidden = v; er.textContent = ""; if (v) { inp.value = getGoal() || ""; inp.focus(); inp.select(); } };
  b.onclick = () => open(true); f.querySelector(".mgno").onclick = () => { open(false); b.focus(); };
  inp.onkeydown = e => { if (e.key === "Escape") { open(false); b.focus(); } };
  f.onsubmit = e => { e.preventDefault(); const v = +String(inp.value).replace(/[$,\s]/g, ""); if (!(v > 0) || !isFinite(v)) { er.textContent = "Enter an amount above $0."; inp.focus(); return; } setGoal(Math.min(v, 100000)); open(false); renderMeter(null); b.focus(); }; }
window.PTS_SUMBAR = sumBar;
// ---- t759/t780: home dashboard. Pay is per sorter: the server sends only YOUR rate and YOUR weight (GET pay); nothing is built in here.
function computePotentialPay(weight_lb, rate) { return weight_lb == null || rate == null ? null : Math.round(weight_lb * rate * 100) / 100; }
const money = n => n == null ? "—" : "$" + n.toFixed(2);
async function fillPay() { const box = document.getElementById("paybox"); if (!box) return; let p; try { p = await api("pay"); } catch (e) { return; } if (!document.body.contains(box)) return;
  const amt = computePotentialPay(p.weight_lb, p.rate_per_lb), set = (id, v) => { const n = document.querySelector(`#${id} b`); if (n) n.textContent = v; };
  set("pay_a", money(amt)); set("pay_r", p.rate_per_lb == null ? "—" : money(p.rate_per_lb) + "/lb"); set("pay_w", p.weight_lb == null ? "—" : p.weight_lb.toFixed(2) + " lb");
  document.getElementById("pay_note").textContent = !p.weights_loaded ? "Part weights are not loaded yet, so weight and pay show —." : p.missing ? `${p.missing} part${p.missing === 1 ? "" : "s"} without weight, needs review (not counted in the weight).` : "Estimate. Final pay uses the scale weight at drop-off.";
  const pf = document.getElementById("pay_f"); if (pf && p.final_pay != null) { pf.hidden = false; set("pay_f", money(p.final_pay)); document.getElementById("pay_note").textContent += ` Final (scale weight, no cut) for ${p.weighed_sessions} session${p.weighed_sessions === 1 ? "" : "s"}: ${money(p.final_pay)}.`; }   // t808-7
  for (const x of p.sessions || []) { const n = document.querySelector(`.sest[data-sid="${x.id}"]`); if (n) n.innerHTML = sessPayHTML(x); }   // t808-8
  window.PTS_PAY = { ...p, amount: amt }; }
// t808-8: one line per session: estimate (x0.85) and, when staff entered a scale weight, the Final pay (no cut)
function sessPayHTML(x) {   // t909: estimated and weighed pay on separate labeled lines
  const est = `<span class="payln"><span class="payk">Estimated:</span> ${x.est_g ? fmtW(x.est_g) : "no weight yet"} · ${money(x.est_pay ?? x.pay)}</span>`;
  const wd = x.final_pay != null ? `<span class="payln"><span class="payk">Weighed (final):</span> <b class="final">${money(x.final_pay)}</b> <span class="muted">(scale ${fmtW(x.weighed_lb * 453.59237)})</span></span>` : `<span class="payln muted"><span class="payk">Weighed (final):</span> pending, staff weigh it on the scale</span>`;
  return est + wd; }

function dashHTML(ss) { const live = ss, sum = k => live.reduce((a, s) => a + (+s[k] || 0), 0), open = live.filter(s => s.status === "open").length, done = live.length - open;
  const wg = live.filter(s => s.weighed_g).reduce((a, s) => a + s.weighed_g, 0), st = { sessions: live.length, open, done, photos: sum("photos"), lots: sum("lots"), pcs: sum("pcs"), checking: sum("checking"), weighed_g: wg };
  const tile = (n, l, id) => `<div class="stile" id="${id}"><b>${n}</b><span class="small muted">${l}</span></div>`;
  return `<section class="card dash" aria-labelledby="dashh"><h2 id="dashh">Your sorting</h2><div class="stiles">${tile(st.sessions, "sessions", "st_s")}${tile(st.open, "open", "st_o")}${tile(st.done, "finished", "st_d")}${tile(st.photos, "photos", "st_p")}${tile(st.lots, "lots", "st_l")}${tile(st.pcs, "pieces", "st_pc")}${tile(st.checking, "cards to check", "st_c")}${tile(wg ? fmtW(wg) : "—", "weighed", "st_w")}</div></section>
  <section class="card dash pay" id="paybox" aria-labelledby="payh"><h2 id="payh">Estimated pay</h2><div class="stiles">${tile("—", "estimated pay", "pay_a")}${tile("—", "your rate", "pay_r")}${tile("—", "est. weight", "pay_w")}<div class="stile" id="pay_f" hidden><b>—</b><span class="small muted">final pay (weighed)</span></div></div><p class="small muted" id="pay_note">Loading…</p></section>`; }
addEventListener("hashchange", () => route()); route();

// t786: phone presence on the computer's QR panel. Polls every 5 s while the tab is visible (paused when hidden, stops when the page changes).
// Connected = the phone checked in (server last_seen) within PH_LIVE s, measured against the server's own clock; otherwise "Phone disconnected". No idle state.
const PH_LIVE = () => +(localStorage.getItem("pts2-idle-s") || 0) || 30;
function phPresence(sid) { if (window.top !== window || !$("#phst")) return; const gen = window.PH_GEN = (window.PH_GEN || 0) + 1; const ago = s => s < 60 ? `${Math.max(1, Math.round(s))}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
  let tm = 0, J = null, key = "", EVER = null; const panel = $("#phst").closest(".qrpanel");
  const paint = () => { const el = $("#phst"); if (!el || !J) return; if (J.joined) EVER = { seen: J.seen, at: J.now }; const st = !J.joined ? (EVER ? "off" : "wait") : J.seen && J.now - J.seen <= PH_LIVE() ? "on" : "off";   // t788: a phone that left has no row; this page remembers it was here
    const quiet = st === "on" && J.now - Math.max(J.photo || 0, J.joined || 0) > 300, ls = J.seen || EVER?.seen, sub = st === "off" && ls ? `last seen ${ago(J.now - ls)}` : "";
    window.PTS_PHONE = { st, quiet, ...J }; const k = st + "|" + quiet + "|" + sub; if (k === key) return; key = k;   // re-render only on a real change
    el.className = "phst " + st; el.dataset.st = st; $("#phstt").textContent = st === "wait" ? "Waiting for phone…" : st === "on" ? "📱 Phone connected" : "📱 Phone disconnected";
    $("#phsta").textContent = sub; $("#phquiet").hidden = !quiet; const mo = $("#phmore"); mo.hidden = st === "on"; mo.textContent = st === "off" ? "Reconnect phone" : "Connect phone"; panel.classList.toggle("phon", st === "on");
    if (st === "on") $("#qrpop")?.remove();   // connected: the QR pop-up closes itself
    };   // t906: the QR pop-up opens only when asked   // brand-new session: open the QR once
  $("#phmore").onclick = e => { e.preventDefault(); e.stopPropagation(); qrPop(sid, $("#phst")); };
  $("#phst").onclick = e => { if (J && $("#phst").dataset.st !== "on" && !e.target.closest("#phmore")) qrPop(sid, $("#phst")); };
  const tick = async () => { clearTimeout(tm); if (!$("#phst") || gen !== window.PH_GEN || !location.hash.startsWith("#/s/" + sid)) return; /* t788: a loop from a session left via the tabs stops */ if (document.visibilityState === "visible") { try { const j = await api("session/" + encodeURIComponent(sid) + "/presence"); if (j && j.now) J = j; } catch (e) {} paint(); }
    tm = setTimeout(tick, 5000); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && $("#phst")) tick(); }); tick(); }

// t788: session tabs under the header: every open session, its photo and card counts, a green dot where a phone is connected.
// Switching is a hash change (no page reload). Another tab can take the phone with one tap ("Move phone here").
const STABS = window.PTS_STABS = { live: s => s.phone_seen && NAVM.now && NAVM.now - s.phone_seen <= PH_LIVE(),
  paint() { const el = $("#stabs"); if (!el) return; /* t799a: nothing until the session list is in */ if (!NAVM.got) { el.innerHTML = ""; return; } const c = NAVM.cur(), L = [...NAVM.open].sort((a, b) => String(b.started || "").localeCompare(String(a.started || ""))), any = L.some(STABS.live);
    el.innerHTML = L.map(x => { const on = STABS.live(x), cards = (+x.lots || 0) + (+x.checking || 0), cu = x.id === c;
      return `<span class="stab${cu ? " cur" : ""}${on ? " ph" : ""}" data-sid="${esc(x.id)}"><a href="#/s/${esc(x.id)}"${cu ? ' aria-current="page"' : ""}>${on ? '<span class="sdot" title="Phone connected"></span>' : ""}<b>${esc(x.name || "Session " + x.id.slice(-4))}</b>${on ? ' <span aria-label="phone">📱</span>' : ""}<small>${+x.photos || 0} photo${+x.photos === 1 ? "" : "s"} · ${cards} card${cards === 1 ? "" : "s"}</small></a>${!on && any ? `<button type="button" class="smv" data-mv="${esc(x.id)}" title="Move the connected phone to this session">📱 Move phone here</button>` : ""}</span>`; }).join("") + `<a class="stab snew" href="#/" data-new="1">+ New session</a>`;
    PTS_STABS.n = L.length; },
  async move(sid, b) { if (b) b.disabled = true; const r = await api(`session/${sid}/movephone`, {}).catch(() => ({})); if (r.ok) toast("Phone will switch here at its next check-in (within 10 s)"); else toast(r.error || "Could not move the phone"); PTS_STABS.lastMove = r; setTimeout(() => NAVM.load(), 11000); } };
document.addEventListener("click", e => { const b = e.target.closest("[data-mv]"); if (b) { e.preventDefault(); STABS.move(b.dataset.mv, b); } });
setInterval(() => { if ($("#stabs") && document.visibilityState === "visible") NAVM.load(); }, 10000);

// ---- t808-10: "Add photos" on the session page opens the camera as an overlay on this page (no separate page, nothing to go back to).
// The overlay is the capture page in embed mode; each photo is uploaded at once and this page's photo sync (rphPoll) shows it in the
// thumbnail column and finds its parts. ✕ / Done / Esc close it and stop the camera; the browser keeps the camera permission for the visit.
const CAMO = window.PTS_CAMO = { open: false, opens: 0 };
function camOpen(sid) { if (CAMO.open) return; CAMO.open = true; CAMO.opens++; const o = document.createElement("div"); o.className = "camov caminl"; o.id = "camov"; o.setAttribute("role", "region"); o.setAttribute("aria-label", "Camera");   // t808-14: inline on the session page (no full-screen layer, no new page)
  o.innerHTML = `<iframe title="Camera" allow="camera; fullscreen" src="/alpha2/capture/?session=${encodeURIComponent(sid)}&return=session&embed=1"></iframe>`; main.before(o);   /* outside main so page redraws never remove it */ document.body.classList.add("camov-on"); o.scrollIntoView({ block: "start", behavior: "smooth" });
  const poll = setInterval(() => { if (!document.getElementById("camov")) return clearInterval(poll); RPH.etag = ""; rphPoll(); }, 1500); CAMO.poll = poll; }
function camShut() { const o = document.getElementById("camov"); if (!o) return; try { o.querySelector("iframe").contentWindow.postMessage({ pts: "camstop" }, location.origin); } catch (e) {}
  setTimeout(() => o.remove(), 50); clearInterval(CAMO.poll); CAMO.open = false; document.body.classList.remove("camov-on"); setTimeout(() => { RPH.etag = ""; rphPoll(); }, 300); }
addEventListener("message", e => { if (e.origin === location.origin && e.data?.pts === "camclose") camShut(); });
addEventListener("keydown", e => { if (e.key === "Escape" && CAMO.open) camShut(); });
addEventListener("hashchange", () => { if (CAMO.open) camShut(); });
document.addEventListener("click", e => { const a = e.target.closest && e.target.closest('a[href^="/alpha2/capture/?session="]'); if (!a) return;
  const sid = new URL(a.href, location.href).searchParams.get("session"); if (!sid) return; e.preventDefault();
  if (location.hash === "#/s/" + sid) return camOpen(sid);   // t808-14: from any other screen go to the session page first, then open the camera there
  location.hash = "#/s/" + sid; let n = 0; const w = setInterval(() => { if (document.querySelector(".scol1 .card.upload") || ++n > 40) { clearInterval(w); if (location.hash === "#/s/" + sid) camOpen(sid); } }, 150); }, true);

// ---- t808-11: staff "re-find parts" for one photo. Runs the part finder here on the photo, then the server adds only boxes that are new
// (existing hand-drawn / kept boxes and the box log are kept; nothing is deleted). New boxes wait for the sorter's review.
V.adminPhotos = async sid => { const j = await api("admin/photos?sid=" + encodeURIComponent(sid)); if (j.error) { main.innerHTML = `<div class="card"><h2>Staff only</h2></div>`; return; }
  const row = p => `<div class="card aprow" data-seq="${p.seq}"><img class="apimg" alt="Photo ${p.seq}" loading="lazy" src="/alpha2/api/admin/photo/${encodeURIComponent(sid)}/${p.seq}.jpg"><div class="grow"><b>Photo ${p.seq}</b> <span class="small muted">${esc(ctime(isFinite(+p.at) && +p.at > 0 ? new Date(+p.at).toISOString() : p.at))}</span><br>
    <span class="small">${p.done ? "Parts found ✓" : `<b class="err">Parts not found yet</b>`} · ${p.cards} card${p.cards === 1 ? "" : "s"} · ${p.kept} kept · ${p.drawn} drawn</span><br><span class="small muted aprf">${p.refind ? `Re-find: ${p.refind} new box${p.refind === 1 ? "" : "es"}, by ${esc(p.refind_by || "")}, ${esc(new Date(p.refind_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))}` : ""}</span></div>
    <button type="button" class="btn small gold aprun">Re-find parts</button></div>`;
  main.innerHTML = `<p><a href="#/admin">‹ Staff</a></p><h1>Photos · ${esc(j.session.name || "Session " + sid.slice(-4))}</h1><p class="small muted">Re-find parts runs the part finder again on one photo. Boxes already there (drawn, kept or changed by the sorter) are kept; only new boxes are added, for the sorter to check. Nothing is deleted.</p>${j.photos.map(row).join("") || `<div class="card">No photos.</div>`}`;
  main.querySelectorAll(".aprow").forEach(r => { const seq = +r.dataset.seq, b = r.querySelector(".aprun"), o = r.querySelector(".aprf");
    b.onclick = async () => { b.disabled = true; o.textContent = "Getting the part finder ready…"; try { await PTSFinder.load();
        const blob = await fetch(`/alpha2/api/admin/photo/${encodeURIComponent(sid)}/${seq}.jpg`, { credentials: "same-origin" }).then(x => { if (!x.ok) throw new Error("photo " + x.status); return x.blob(); });
        const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" }), sc = Math.min(1, 3200 / Math.max(bmp.width, bmp.height)), cvs = document.createElement("canvas"); cvs.width = Math.round(bmp.width * sc); cvs.height = Math.round(bmp.height * sc); cvs.getContext("2d").drawImage(bmp, 0, 0, cvs.width, cvs.height);
        o.textContent = "Finding parts…"; const parts = await PTSFinder.detect(cvs);
        const w = await api("admin/refind", { sid, seq, boxes: parts.map(p => p.box), w: cvs.width, h: cvs.height, finder: PTSFinder.VER || "" }); if (w.error) throw new Error(w.error);
        window.PTS_REFIND = w; o.textContent = `Found ${w.found} · ${w.already} already boxed · ${w.added} new added (${w.total_refind} waiting for review)`; toast(`Re-find: ${w.added} new box${w.added === 1 ? "" : "es"}`); }
      catch (e) { o.textContent = "Re-find failed: " + (e.message || e); } finally { b.disabled = false; } }; }); };
// t809-17: the top bar sticks just under the site header (never over it); the photo column sticks under both. Heights are measured, not guessed.
(() => { const set = () => { const h = document.querySelector(".top"), b = document.querySelector(".stopbar"), r = document.documentElement.style; r.setProperty("--hdrh", (h ? h.offsetHeight : 56) + "px"); r.setProperty("--sbh", (b && getComputedStyle(b).position === "sticky" ? b.offsetHeight : 0) + "px"); };
  const ro = new ResizeObserver(set); const watch = () => { set(); const h = document.querySelector(".top"), b = document.querySelector(".stopbar"); if (h) ro.observe(h); if (b) ro.observe(b); };
  new MutationObserver(watch).observe(document.body, { childList: true, subtree: false }); addEventListener("resize", set); addEventListener("hashchange", () => setTimeout(watch, 50)); watch(); setInterval(set, 2000); })();

// t822: drawers. Pick a cabinet, scan the drawer barcode (typed fallback), its code + date stay pinned; Close drawer -> next drawer or finish
const DRWUI = (() => { let SID = null, CODE = null;
  const day = () => new Date().toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" });
  const html = j => { const d = j.drawer; if (!d || !d.ready) return ""; CODE = d.code;
    return d.code ? `<div id="drw" class="drw on" role="status"><span class="drwc">🗄 <b class="mono">${esc(d.code)}</b> · ${esc(day())}</span><button type="button" class="btn small" id="drwclose">Close drawer</button></div>`
      : `<div id="drw" class="drw card"><b>Open a drawer</b><div class="drwrow"><input id="drwcab" list="drwcabs" placeholder="Cabinet" autocomplete="off" aria-label="Cabinet" value="${esc(localStorage.getItem("pts2-cab") || "")}"><datalist id="drwcabs"></datalist>
        <button type="button" class="btn small" id="drwscan" hidden>📷 Scan</button></div><video id="drwvid" class="drwvid" hidden></video>
        <form class="drwrow" id="drwf"><input id="drwcode" placeholder="or type the drawer code" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Drawer code"><button class="btn small gold">Open</button></form>
        <p class="small muted">Cards you approve go into this drawer's lot list.</p></div>`; };
  const open = async code => { const cab = ($("#drwcab")?.value || "").trim(); if (cab) localStorage.setItem("pts2-cab", cab);
    const r = await api("session/" + SID, { action: "drawer", code, cabinet: cab }); if (!r.ok) return toast(r.error || "Could not open the drawer");
    const w = []; if (r.known === false) w.push("This code is not on the drawer list."); if (!r.cabinet_ok) w.push(`It is not in cabinet ${cab}.`); if (r.closed) w.push(`It was closed ${fmtCT(r.closed.raw) || r.closed.at}.`);
    toast(w.length ? `Opened ${r.code}. Heads up: ${w.join(" ")}` : `Drawer ${r.code} open`, w.length ? 6000 : 2200); rerender(); };
  const closeDlg = () => { const d = document.createElement("div"); d.className = "modal drwdlg"; d.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="Close drawer"><h3>Close drawer <span class="mono">${esc(CODE)}</span>?</h3><p class="small muted">Its lots stay in this session's lot list.</p>
      <button type="button" class="btn gold wide" data-k="next">Close &amp; start new drawer</button><button type="button" class="btn wide" data-k="end">Close drawer &amp; finish session</button><button type="button" class="btn ghost wide" data-k="x">Cancel</button></div>`;
    document.body.append(d); d.onclick = async e => { const k = e.target.closest("[data-k]")?.dataset.k; if (!k && e.target !== d) return; d.remove(); if (!k || k === "x") return;
      let r = await api("session/" + SID, { action: "close_drawer" }); if (r.waiting) { if (!(await askDlg({ title: `${r.waiting} card${r.waiting === 1 ? "" : "s"} still waiting`, msg: `${r.error} Close the drawer anyway? They stay in the session to check later.`, ok: "Close drawer anyway" }))) return; r = await api("session/" + SID, { action: "close_drawer", force: true }); }
      if (!r.ok) return r.waiting ? null : toast(r.error || "Could not close the drawer"); toast(`Drawer ${r.closed} closed`, 2200);
      if (k === "end") { await rerender(); $("#ff")?.scrollIntoView({ block: "center" }); $("#ff button")?.focus(); } else rerender(); }; };
  const wire = (sid, j) => { SID = sid; if (!j.drawer?.ready) return;
    $("#drwclose") && ($("#drwclose").onclick = closeDlg);
    const f = $("#drwf"); if (f) { f.onsubmit = e => { e.preventDefault(); const v = $("#drwcode").value.trim(); if (v) open(v); };
      attachScan($("#drwscan"), $("#drwvid"), v => open(String(v).trim()));
      api("drawers/cabinets").then(c => { const dl = $("#drwcabs"); if (dl && c.cabinets) dl.innerHTML = c.cabinets.map(x => `<option value="${esc(x)}">`).join(""); }).catch(() => {}); } };
  // duplicate prompt before a card joins the drawer (part + color already in this drawer elsewhere)
  const dupAsk = r => new Promise(ok => { const pc = x => `${x.n} lot${x.n === 1 ? "" : "s"}, ${x.q} pcs`, li = [];
    if (r.store?.n) li.push(`Already in store inventory for this drawer: ${pc(r.store)}`); if (r.open?.n) li.push(`Not exported yet (other sessions): ${pc(r.open)}`); if (r.exported?.n) li.push(`Exported since the store copy: ${pc(r.exported)}`); if (r.store?.n && !r.into && !r.open?.n && !r.exported?.n) li.push("These are already in store inventory, so they can't be merged here.");   // t910
    const d = document.createElement("div"); d.className = "modal drwdlg";
    d.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="Already in this drawer"><h3>Already in drawer <span class="mono">${esc(r.drawer)}</span></h3><ul class="small">${li.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      ${r.into ? `<button type="button" class="btn gold wide" data-k="into">Add to existing lot</button>` : ""}<button type="button" class="btn wide" data-k="new">Keep as a new lot</button><button type="button" class="btn ghost wide" data-k="x">Cancel</button></div>`;
    document.body.append(d); d.onclick = e => { const k = e.target.closest("[data-k]")?.dataset.k; if (!k && e.target !== d) return; d.remove(); ok(k === "into" ? { into: r.into } : k === "new" ? { decided: true } : null); }; });
  return { html, wire, dupAsk, code: () => CODE };
})();

// t822: export per drawer (drawer code in Remarks on every row); flags a drawer already exported
function drwExports(j) { const sid = j.s.id, by = new Map(); for (const l of j.lots) { const k = (l.drawer_code || "").toLowerCase(); if (!by.has(k)) by.set(k, { code: l.drawer_code, n: 0, x: 0, at: "" }); const g = by.get(k); g.n++; if (l.exported_at) { g.x++; if (l.exported_at > g.at) g.at = l.exported_at; } }
  if (!by.size) return ""; return [...by.values()].map(g => !g.code ? `<p class="small warn">${g.n} lot${g.n === 1 ? " has" : "s have"} no drawer. Reopen and approve them into a drawer to export.</p>`
    : `<div class="card drwx"><b>🗄 <span class="mono">${esc(g.code)}</span></b> <span class="small muted">${g.n} lot${g.n === 1 ? "" : "s"}</span>${g.x ? ` <span class="small xflag">already exported for ${esc(g.code)}${g.x < g.n ? ` (${g.x} of ${g.n} lots)` : ""} · ${esc(ctime(g.at))}</span>` : ""}
      <div class="row2"><a class="btn gold" href="${BASE}/api/session/${sid}/export.csv?drawer=${encodeURIComponent(g.code)}" download>⬇ Spreadsheet (CSV)</a><a class="btn" href="${BASE}/api/session/${sid}/export.bsx?drawer=${encodeURIComponent(g.code)}" download>⬇ Inventory file</a></div></div>`).join(""); }
// t822: staff-only drawer lookup on the admin page (the server checks the role; sorter screens have no link to it)
{ const A0 = V.admin; V.admin = async () => { await A0(); const m = $("#main") || document.querySelector("main"); if (!m || /Staff only/.test(m.textContent.slice(0, 40))) return;
  const c = document.createElement("div"); c.className = "card drwadm"; c.innerHTML = `<h3>Drawer lookup</h3><form class="drwrow" id="dlf" style="display:flex;gap:6px"><input id="dlc" placeholder="Drawer code" autocomplete="off" style="flex:1"><button class="btn small">Look up</button></form><div id="dlr" class="small"></div>`;
  m.prepend(c); { const h = document.createElement("h1"); h.textContent = "Staff"; m.prepend(h); }   // t912: page title above the drawer lookup
  const show = async code => { const r = await api("admin/drawer?code=" + encodeURIComponent(code)), o = $("#dlr"); if (r.error) { o.textContent = r.error; return; } if (!r.lots.length && !r.closes.length && !(r.store || []).length) { o.innerHTML = `<p class="muted">Nothing found for <b class="mono">${esc(r.code)}</b>: no lots, closes or store rows. Check the code.</p>`; return; }   // t912
    const open = r.closes.find(x => !x.reopened_at);
    o.innerHTML = `<p><b class="mono">${esc(r.code)}</b> · ${r.lots.length} lot${r.lots.length === 1 ? "" : "s"}${r.store ? ` · store copy: ${r.store.length} row${r.store.length === 1 ? "" : "s"}` : " · store copy not available yet"}</p>
      ${r.closes.length ? `<p>${r.closes.map(x => `Closed ${esc(ctime(x.closed_at))} by ${esc(x.closed_by)}${x.reopened_at ? ` · reopened ${esc(ctime(x.reopened_at))} by ${esc(x.reopened_by)}` : ""}`).join("<br>")}</p>` : "<p class=muted>Never closed.</p>"}
      ${open ? `<button type="button" class="btn small" id="dlre">Reopen drawer</button>` : ""}
      <table class="small"><tr><th>Part</th><th>Color</th><th>Qty</th><th>Sorter</th><th>Session</th><th>Exported</th></tr>${r.lots.map(l => `<tr><td class="mono">${esc(l.part)}</td><td>${esc(cname(l.color))}</td><td>${l.qty}</td><td>${esc(l.username)}</td><td>${esc(l.session_name || l.session_id)}</td><td>${l.exported_at ? esc(ctime(l.exported_at)) : ""}</td></tr>`).join("")}</table>`;
    const b = $("#dlre"); if (b) b.onclick = async () => { const x = await api("admin/drawer", { code: r.code, action: "reopen" }); toast(x.ok ? "Drawer reopened" : x.error || "failed"); show(r.code); }; };
  $("#dlf").onsubmit = e => { e.preventDefault(); const v = $("#dlc").value.trim(); if (v) show(v); else $("#dlr").textContent = "Type or scan a drawer code first."; }; }; }
