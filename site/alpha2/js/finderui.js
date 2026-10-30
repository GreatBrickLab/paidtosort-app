// "Box finder" bar per photo (t808E: shape finder only). Setting: Shape finder or Custom (one "Find fewer .. Find more" slider),
// "Re-run on this photo" and a Compare view (default boxes in orange, the Custom ones in cyan, with counts) + Apply. Saved per sorter (LAYOUT.finder + this browser).
window.PTSFinderUI = (() => { const B = () => window.PTSFinder, OR = "#F28C28", CY = "#00B8D4";
  const LKF = () => "pts2-finder-" + ((typeof ME !== "undefined" && ME && (ME.id || ME.username)) || "anon");
  const get = () => { const s = B().saved() || {}; return { preset: B().PRESETS[s.preset] ? s.preset : "current", thresh: s.thresh != null ? +s.thresh : 32 }; };
  function save(set) { const f = { preset: set.preset, thresh: set.thresh };
    try { localStorage.setItem(LKF(), JSON.stringify(f)); } catch (e) {}
    if (typeof saveLayout === "function" && typeof LAYOUT !== "undefined") (async () => { if (!LAYOUT || !window.PTS_LAYOUT_SRC) { try { await (window.PTS_LAYOUT_P || loadLayout()); } catch (e) {} } saveLayout({ ...(LAYOUT || {}), finder: f }, true); })(); else window.PTS_LAYOUT = { ...(window.PTS_LAYOUT || {}), finder: f }; }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // o: { canvas: async () => full-size canvas of the stored photo, apply: async params => {}, note: optional text }
  function mount(host, o) { const P = B().PRESETS; let set = get(), cmp = false, busy = false;
    host.insertAdjacentHTML("beforeend", `<div class="fbar"><label class="fsel"><span>Box finder</span><select class="fpre" aria-label="Box finder">${Object.entries(P).map(([k, p]) => `<option value="${k}">${esc(p.name)}</option>`).join("")}</select></label>
      <button type="button" class="btn small ghost fcmp" aria-pressed="false">Compare</button><button type="button" class="btn small ghost frun">↻ Re-run on this photo</button>
      <div class="fcus" hidden><label class="frow"><span>Find fewer</span><input type="range" class="fthr" min="0" max="100" step="1" aria-label="Find fewer to find more"><span>Find more</span><b class="fthrv"></b></label>
        </div>
      <div class="fcview" hidden><div class="small fclab" role="status"></div><canvas class="fccv"></canvas><div class="fcbtn"><button type="button" class="btn small gold fapply">Apply</button><button type="button" class="btn small ghost fclose">Close</button></div></div>
      <span class="small fmsg" role="status"></span></div>`);
    const bar = host.querySelector(".fbar:last-of-type"), q = s => bar.querySelector(s), sel = q(".fpre"), msg = t => { q(".fmsg").textContent = t || ""; };
    const cur = () => B().params(set), sync = () => { sel.value = set.preset; q(".fcus").hidden = set.preset !== "custom"; q(".fthr").value = B().sensOf(set.thresh); q(".fthrv").textContent = "level " + Math.round(+q(".fthr").value); };
    let pv = null; const changed = () => { sync(); save(set); if (cmp) compare(); };
    // t808-14: before, moving the slider only saved the level (nothing re-ran). Now letting go of it previews the boxes at that level on this photo (Apply puts them on the photo)
    const preview = () => { clearTimeout(pv); pv = setTimeout(() => { if (!cmp) { cmp = true; q(".fcmp").setAttribute("aria-pressed", "true"); q(".fcmp").classList.add("gold"); } compare(); }, 250); };
    sel.onchange = () => { set.preset = sel.value; changed(); };
    q(".fthr").oninput = () => { set.thresh = B().thrOf(q(".fthr").value); sync(); }; q(".fthr").onchange = () => { changed(); preview(); };
    async function compare() { const view = q(".fcview"), cv = q(".fccv"); view.hidden = false; q(".fclab").innerHTML = `<span class="spin fspin"></span> Finding parts…`;
      try { const c = await o.canvas(), a = B().params({ preset: "current" }), b = cur(), [A, Bx] = [await B().boxes(c, { params: a }), await B().boxes(c, { params: b })];
        const sc = Math.min(1, 1400 / Math.max(c.width, c.height)); cv.width = Math.round(c.width * sc); cv.height = Math.round(c.height * sc); const g = cv.getContext("2d"); g.drawImage(c, 0, 0, cv.width, cv.height);
        const lw = Math.max(2, cv.width / 300), paint = (L, col, dash) => { g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash); L.forEach(d => { const [x0, y0, x1, y1] = d.b.map(v => v * sc); g.strokeRect(x0, y0, x1 - x0, y1 - y0); }); g.setLineDash([]); };
        paint(A, OR, []); paint(Bx, CY, [lw * 3, lw * 2]);
        q(".fclab").innerHTML = `<b style="color:${OR}">■ ${esc(a.name)}: ${A.length} part${A.length === 1 ? "" : "s"} found</b> · <b style="color:${CY}">▪ ${esc(b.name)}${b.key === "custom" ? " (level " + Math.round(+q(".fthr").value) + ")" : ""}: ${Bx.length} part${Bx.length === 1 ? "" : "s"} found</b>${b.key === "custom" ? " · tap Apply to use them on this photo" : ""}`;
        window.PTS_FCMP = { current: A.length, other: Bx.length, name: b.name }; }
      catch (e) { q(".fclab").textContent = "Could not compare: " + e.message; } }
    const RUNL = "↻ Re-run on this photo", run = async () => { if (busy) return; busy = true; q(".frun").disabled = q(".fapply").disabled = true; q(".frun").innerHTML = `<span class="spin fspin"></span> Finding parts…`; q(".fmsg").classList.remove("fok"); msg("Finding parts…");
      try { const r = await o.apply(cur()); msg(r === false ? "" : r || "Done"); if (r) q(".fmsg").classList.add("fok"); if (r !== false) { cmp = false; q(".fcmp").setAttribute("aria-pressed", "false"); q(".fcmp").classList.remove("gold"); q(".fcview").hidden = true; } }
      catch (e) { msg("Something went wrong: " + e.message); console.error(e); } finally { busy = false; q(".frun").disabled = q(".fapply").disabled = false; q(".frun").textContent = RUNL; } };
    q(".fcmp").onclick = () => { cmp = !cmp; q(".fcmp").setAttribute("aria-pressed", String(cmp)); q(".fcmp").classList.toggle("gold", cmp); if (cmp) compare(); else q(".fcview").hidden = true; };
    q(".fclose").onclick = () => q(".fcmp").onclick(); q(".frun").onclick = run; q(".fapply").onclick = run;
    const L = window.PTS_FLAST; if (L && L.t && Date.now() - L.at < 20000) { msg(L.t); q(".fmsg").classList.add("fok"); }   // t808-14: the page redraws after a re-run; the result stays on the new bar
    sync(); return { bar, compare, get settings() { return { ...set }; } }; }
  return { mount, get, save };
})();
