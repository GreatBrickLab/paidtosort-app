// t808-16: box editor helpers shared by the wide photo panel and the phone photo panel.
// A box is [x0,y0,x1,y1] (the unrotated rectangle) plus an angle a in degrees, turning around the box centre.
// hit() finds which handle is under the pointer (rotate knob, 4 corners, 4 edges, or the body); drag() gives the new box + angle; paint() draws a rotated box and its handles.
window.BOXED = (() => {
  const R = d => d * Math.PI / 180, ctr = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const toL = (b, a, p) => { const [cx, cy] = ctr(b), t = -R(a || 0), dx = p[0] - cx, dy = p[1] - cy; return [cx + dx * Math.cos(t) - dy * Math.sin(t), cy + dx * Math.sin(t) + dy * Math.cos(t)]; };
  const corners = (b, a) => { const [cx, cy] = ctr(b), t = R(a || 0); return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => [cx + (x - cx) * Math.cos(t) - (y - cy) * Math.sin(t), cy + (x - cx) * Math.sin(t) + (y - cy) * Math.cos(t)]); };
  // the upright bounding box of a rotated box (what older readers and the training export's "b" get)
  const upright = (b, a) => { if (!a) return b.slice(0, 4); const c = corners(b, a), xs = c.map(p => p[0]), ys = c.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round); };
  // u = image units per screen px; handles get a ~20 px hit area, the rotate knob sits 28 px above the top edge
  function hit(b, a, p, u) { const L = toL(b, a, p), [x, y] = L, tol = 12 * u, cx = (b[0] + b[2]) / 2, ky = b[1] - 28 * u;
    if (Math.hypot(x - cx, y - ky) < 14 * u) return { k: "rot" };
    const nx = Math.abs(x - b[0]) < tol ? 0 : Math.abs(x - b[2]) < tol ? 2 : -1, ny = Math.abs(y - b[1]) < tol ? 1 : Math.abs(y - b[3]) < tol ? 3 : -1;
    const inX = x > b[0] - tol && x < b[2] + tol, inY = y > b[1] - tol && y < b[3] + tol;
    if (nx >= 0 && ny >= 0) return { k: "cn", sx: nx, sy: ny };
    if (nx >= 0 && inY) return { k: "ed", sx: nx, sy: -1 }; if (ny >= 0 && inX) return { k: "ed", sx: -1, sy: ny };
    if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) return { k: "mv" }; return null; }
  const CUR = { rot: "grab", mv: "move", cn: s => (s.sx === s.sy - 1 || (s.sx === 2 && s.sy === 3) ? "nwse-resize" : "nesw-resize"), ed: s => s.sx >= 0 ? "ew-resize" : "ns-resize" };
  const cursor = h => !h ? "" : typeof CUR[h.k] === "function" ? CUR[h.k](h) : CUR[h.k];
  // h = hit, b0/a0 = box at pointer down, p0/p = pointer down / now (image units), W/H = image size. Returns { b, a }
  function drag(h, b0, a0, p0, p, W, H) { a0 = a0 || 0; const [cx, cy] = ctr(b0);
    if (h.k === "rot") { let a = Math.atan2(p[1] - cy, p[0] - cx) * 180 / Math.PI + 90; a = ((a + 540) % 360) - 180; for (const s of [0, 90, -90, 180, -180]) if (Math.abs(a - s) < 4) a = s; if (a === -180) a = 180; return { b: b0.slice(), a: Math.round(a) }; }
    if (h.k === "mv") { let dx = p[0] - p0[0], dy = p[1] - p0[1]; dx = Math.max(-b0[0], Math.min(W - b0[2], dx)); dy = Math.max(-b0[1], Math.min(H - b0[3], dy)); return { b: [b0[0] + dx, b0[1] + dy, b0[2] + dx, b0[3] + dy], a: a0 }; }
    const L = toL(b0, a0, p), nb = b0.slice(); if (h.sx >= 0) nb[h.sx] = L[0]; if (h.sy >= 0) nb[h.sy] = L[1];
    const r = [Math.min(nb[0], nb[2]), Math.min(nb[1], nb[3]), Math.max(nb[0], nb[2]), Math.max(nb[1], nb[3])];
    if (!a0) return { b: [Math.max(0, r[0]), Math.max(0, r[1]), Math.min(W, r[2]), Math.min(H, r[3])], a: 0 };
    // rotated: the opposite side stays put on screen -> move the centre accordingly
    const lc = ctr(r), t = R(a0), dx = lc[0] - cx, dy = lc[1] - cy, ncx = cx + dx * Math.cos(t) - dy * Math.sin(t), ncy = cy + dx * Math.sin(t) + dy * Math.cos(t), hw = (r[2] - r[0]) / 2, hh = (r[3] - r[1]) / 2;
    return { b: [ncx - hw, ncy - hh, ncx + hw, ncy + hh], a: a0 }; }
  // draw the box outline turned by a (context already in image units); sel = also draw handles; u = image units per screen px
  function path(g, b, a) { const c = corners(b, a); g.beginPath(); g.moveTo(...c[0]); c.slice(1).forEach(q => g.lineTo(...q)); g.closePath(); }
  function handles(g, b, a, u) { const [cx, cy] = ctr(b); g.save(); g.translate(cx, cy); g.rotate(R(a || 0)); g.translate(-cx, -cy);
    const s = 9 * u, e = 7 * u, dot = (x, y, r) => { g.fillStyle = "#fff"; g.strokeStyle = "#0E4A4F"; g.lineWidth = 2 * u; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.strokeRect(x - r, y - r, 2 * r, 2 * r); };
    g.strokeStyle = "#fff"; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(cx, b[1]); g.lineTo(cx, b[1] - 28 * u); g.stroke();
    [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].forEach(([x, y]) => dot(x, y, s));
    [[cx, b[1]], [cx, b[3]], [b[0], cy], [b[2], cy]].forEach(([x, y]) => dot(x, y, e));
    g.beginPath(); g.arc(cx, b[1] - 28 * u, 11 * u, 0, 7); g.fillStyle = "#0E4A4F"; g.fill(); g.strokeStyle = "#fff"; g.stroke();
    g.fillStyle = "#fff"; g.font = `bold ${14 * u}px system-ui,sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("⟳", cx, b[1] - 28 * u + u); g.textAlign = "start"; g.textBaseline = "alphabetic"; g.restore(); }
  const HINT = "Drag to move · corners to resize · ⟳ to rotate";
  return { hit, drag, path, handles, upright, cursor, corners, HINT }; })();
// t809-17: photo controls as small glass groups on the photo's edges/corners (shared by the wide photo panel and the phone photo panel).
// The layer is kept inside the photo's DISPLAYED image rect (target canvas ∩ its scroll box), recomputed on resize/load/scroll.
// Groups fade to 40% when idle; mouse near them or a touch wakes them. On touch, the first tap on empty photo while faded only wakes them.
// A grip (⠿) drags a group to any of 8 edge/corner spots, where it snaps; spots are saved in this browser (pts2-ctlpos-<who>); reset() puts them back.
window.PHCTL = (() => { const SPOTS = ["tl", "tc", "tr", "ml", "mr", "bl", "bc", "br"];
  const LKC = k => "pts2-ctlpos-" + k + "-" + ((typeof ME !== "undefined" && ME && ((ME.user && (ME.user.id || ME.user.username)) || ME.id || ME.username)) || "anon");
  const load = k => { try { return JSON.parse(localStorage.getItem(LKC(k)) || "{}") || {}; } catch (e) { return {}; } };
  const all = new Set();
  // wrap: positioned box holding the photo; target(): the canvas; clip(): its scroll/crop box (or null); groups: [{ id, at, html }]; o.onBox(e): true when a pointer-down is on a box/handle
  function mount(wrap, target, clip, groups, o) { o = o || {}; const key = o.key || "wide", DESK = () => key === "wide" && matchMedia("(min-width:1000px)").matches, L = document.createElement("div"); L.className = "phc idle";
    L.innerHTML = SPOTS.map(s => `<div class="phs" data-s="${s}"></div>`).join("") + `<div class="phtoast" role="status" aria-live="polite"></div>`; wrap.appendChild(L);
    const G = {}; for (const g of groups) { const d = document.createElement("div"); d.className = "phg"; d.dataset.g = g.id; d.innerHTML = `<span class="phgrip" title="Drag to move these controls" aria-hidden="true">⠿</span>${g.html}`; G[g.id] = d; }
    const put = () => { const P = load(key); for (const g of groups) { const s = SPOTS.includes(P[g.id]) ? P[g.id] : g.at; L.querySelector(`.phs[data-s="${s}"]`).appendChild(G[g.id]); } };
    put();
    const place = () => { const t = target(); if (!t || !wrap.isConnected) return; const a = t.getBoundingClientRect(), c = clip && clip() ? clip().getBoundingClientRect() : a, w = wrap.getBoundingClientRect();
      const x0 = Math.max(a.left, c.left), y0 = Math.max(a.top, c.top), x1 = Math.min(a.right, c.right), y1 = Math.min(a.bottom, c.bottom); if (x1 - x0 < 20 || y1 - y0 < 20) { L.style.display = "none"; return; } L.style.display = "";
      Object.assign(L.style, { left: x0 - w.left + "px", top: y0 - w.top + "px", width: x1 - x0 + "px", height: y1 - y0 + "px" }); L.classList.toggle("phsm", x1 - x0 < 360); };
    let it = 0; const wake = ms => { L.classList.remove("idle"); clearTimeout(it); it = setTimeout(() => { if (!L.matches(":hover") && !L.querySelector(".wppop:not([hidden])") && !L.classList.contains("drag")) L.classList.add("idle"); else wake(1500); }, ms || 2500); };
    // mouse: wake when the pointer is within 70 px of a group
    wrap.addEventListener("pointermove", e => { if (e.pointerType !== "mouse") return; for (const g of Object.values(G)) { const r = g.getBoundingClientRect(); if (r.width && e.clientX > r.left - 70 && e.clientX < r.right + 70 && e.clientY > r.top - 70 && e.clientY < r.bottom + 70) return wake(); } });
    L.addEventListener("pointerenter", () => wake()); L.addEventListener("focusin", () => wake(4000));
    // touch/pen: while faded, the first tap on empty photo only wakes the controls (boxes/handles still work)
    let eat = false; wrap.addEventListener("pointerdown", e => { if (e.pointerType === "mouse") { if (!DESK()) return;   // t818: desktop mouse gets the phone's tap-to-reappear: a click on a faded group only brings it back (the grip still drags at once); any click on the photo wakes them
        if (L.classList.contains("idle") && e.target.closest(".phg") && !e.target.closest(".phgrip,.wppop")) { e.stopImmediatePropagation(); e.preventDefault(); eat = true; window.PTS_WAKE = (window.PTS_WAKE || 0) + 1; wake(3500); return; } wake(3500); return; } if (e.target.closest(".phg,.wppop")) { wake(4000); return; }
      if (L.classList.contains("idle") && !(o.onBox && o.onBox(e))) { e.stopImmediatePropagation(); e.preventDefault(); eat = true; window.PTS_WAKE = (window.PTS_WAKE || 0) + 1; wake(3500); return; } wake(3500); }, true);
    const swallow = e => { if (eat) { e.stopImmediatePropagation(); e.preventDefault(); if (e.type === "click") eat = false; } };
    ["pointerup", "click"].forEach(t => wrap.addEventListener(t, swallow, true));
    // long-press shows the label on touch
    L.addEventListener("pointerdown", e => { const b = e.target.closest("button[data-l]"); if (!b || e.pointerType === "mouse") return; const t = setTimeout(() => { b.classList.add("lbl"); setTimeout(() => b.classList.remove("lbl"), 1600); }, 450); b.addEventListener("pointerup", () => clearTimeout(t), { once: true }); });
    // drag a group by its grip; snap to the nearest spot (thirds of the photo)
    for (const [id, g] of Object.entries(G)) { const gr = g.querySelector(".phgrip"); gr.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); gr.setPointerCapture(e.pointerId); const r0 = g.getBoundingClientRect(), dx = e.clientX - r0.left, dy = e.clientY - r0.top; L.classList.add("drag"); g.classList.add("moving");
      const mv = ev => { g.style.position = "fixed"; g.style.left = ev.clientX - dx + "px"; g.style.top = ev.clientY - dy + "px"; };
      const up = ev => { gr.removeEventListener("pointermove", mv); L.classList.remove("drag"); g.classList.remove("moving"); g.style.position = g.style.left = g.style.top = ""; const R = L.getBoundingClientRect(), fx = (ev.clientX - R.left) / R.width, fy = (ev.clientY - R.top) / R.height;
        const cx = fx < 1 / 3 ? "l" : fx > 2 / 3 ? "r" : "c", cy = fy < 1 / 3 ? "t" : fy > 2 / 3 ? "b" : "m"; let s = cy + cx; if (s === "mc") s = fx < .5 ? "ml" : "mr"; if (s === "mr" || s === "ml") s = s; const S = { tl: "tl", tc: "tc", tr: "tr", ml: "ml", mr: "mr", bl: "bl", bc: "bc", br: "br" }[s] || "tl";
        const P = load(key); P[id] = S; try { localStorage.setItem(LKC(key), JSON.stringify(P)); } catch (x) {} for (const m of all) m.put(); window.PTS_CTLPOS = { ...P }; wake(); };
      gr.addEventListener("pointermove", mv); gr.addEventListener("pointerup", up, { once: true }); gr.addEventListener("pointercancel", up, { once: true }); }); }
    let tt = 0; const toast = (t, ms) => { const n = L.querySelector(".phtoast"); n.textContent = t || ""; n.classList.toggle("on", !!t); clearTimeout(tt); if (t) tt = setTimeout(() => n.classList.remove("on"), ms || 2600); };
    const reset = () => { try { localStorage.removeItem(LKC(key)); } catch (e) {} for (const m of all) m.put(); window.PTS_CTLPOS = {}; toast("Controls moved back"); };
    const ro = new ResizeObserver(() => place()); ro.observe(wrap); const t0 = target(); if (t0) { ro.observe(t0); t0.addEventListener("load", place); } if (clip && clip()) clip().addEventListener("scroll", place, { passive: true }); addEventListener("resize", place);
    const m = { el: L, g: G, place, toast, wake, reset, put }; all.add(m); requestAnimationFrame(place); wake(3000); return m; }
  return { mount, SPOTS }; })();
