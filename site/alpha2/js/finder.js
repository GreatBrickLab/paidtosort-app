// Part finder (t808E): the shape (contour) finder in shape.js on OpenCV (opencv.js, loaded on the first photo). No model.
// Settings: "Shape finder" (default) or "Custom" (sensitivity = colour-distance threshold: Find fewer 60 .. Find more 16; default 32; t808F).
// Sorters add the parts it misses by drawing boxes; boxes can be moved / resized; every final box is logged per photo (box data).
window.PTSFinder = (() => {
  const VER = "shape-cv-2", FVER = "finder-shape-2", CV = "/alpha2/vendor/opencv/opencv.js?v=1", DEF = 32;
  let ready = null; const stats = { load_ms: null, infer_ms: null, post_ms: null, boxes: 0 };
  const API = { VER, FVER, stats, onprogress: null };
  function load() { if (ready) return ready; const t = performance.now();
    ready = new Promise((res, rej) => { if (window.cv && cv.Mat) return res(); const s = document.createElement("script"); s.src = CV; s.async = true;
      s.onload = () => { if (window.cv && cv.Mat) res(); else if (window.cv instanceof Promise) cv.then(m => { window.cv = m; res(); }); else cv.onRuntimeInitialized = () => res(); };
      s.onerror = () => rej(new Error("could not load the part finder")); document.head.appendChild(s); })
      .then(() => { stats.load_ms = Math.round(performance.now() - t); }).catch(e => { ready = null; throw e; });
    return ready; }
  const PRESETS = { current: { name: "Shape finder", thresh: DEF }, custom: { name: "Custom", thresh: DEF } };
  const thrOf = v => Math.round(60 - 44 * Math.max(0, Math.min(100, +v)) / 100), sensOf = t => Math.round((60 - t) / 44 * 1000) / 10;
  function params(set) { set = set || {}; const k = PRESETS[set.preset] ? set.preset : "current", b = PRESETS[k];
    return { key: k, name: b.name, thresh: k === "custom" && set.thresh != null ? Math.max(16, Math.min(60, +set.thresh)) : b.thresh }; }
  const SAVED = () => { const L = window.PTS_LAYOUT && window.PTS_LAYOUT.finder; if (L && typeof L === "object") return L; try { return JSON.parse(localStorage.getItem("pts2-finder-" + ((typeof ME !== "undefined" && ME && (ME.id || ME.username)) || "anon")) || "null") || {}; } catch (e) { return {}; } };
  async function detect(canvas, opt = {}) { await load(); const p = opt.params || params(opt.settings || SAVED()), t = performance.now();
    const parts = PTSShape.detect(canvas, { thresh: p.thresh }); stats.infer_ms = Math.round(performance.now() - t); stats.preset = p.name; stats.params = p; stats.boxes = parts.length;
    return parts.map(r => ({ ...r, score: null })); }
  async function boxes(canvas, opt = {}) { return (await detect(canvas, opt)).map(r => ({ s: 1, b: r.box })); }
  return Object.assign(API, { PRESETS, params, thrOf, sensOf, saved: SAVED, load, detect, boxes }); })();
