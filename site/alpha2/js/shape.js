// Shape (contour) part finder, t808F (shape-cv-2), on OpenCV (opencv.js). No model.
// 1) downscale to 640 px; 2) the surface colours = the biggest colour clusters (k-means on a 1/4 image, Lab; up to 3 with >= 12% of the photo); 3) foreground = colour distance to it > thresh
// OR closed edge outlines (Canny) filled (catches pale parts); 4) open/close; 5) outer contours, filtered by size, shape, fill and mean contrast (drops wood grain / shadows).
// Parts cut by the photo edge are kept unless large. Typical: < 0.3 s per photo after opencv.js has loaded.
window.PTSShape = (() => {
  const E = n => cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(n, n)), WT = [0.5, 2, 2];
  const op = (m, kind, n) => { const d = new cv.Mat(), k = E(n); cv.morphologyEx(m, d, kind, k); k.delete(); return d; };
  function detect(canvas, opt = {}) {
    const T = opt.thresh ?? 32, F = T / 32, MD = opt.minContrast ?? 12 * F,   // t811-21: the Find fewer/more level also scales contrast, min size and edge strength (identical at the default 32)
      WORK = opt.work ?? 640, K = 8, pad = 0.08;
    if (cv.setRNGSeed) cv.setRNGSeed(808);   // same photo, same boxes
    const W0 = canvas.width, H0 = canvas.height, s = WORK / Math.max(W0, H0);
    const full = cv.imread(canvas), sm = new cv.Mat(); cv.resize(full, sm, new cv.Size(Math.round(W0 * s), Math.round(H0 * s)), 0, 0, s < 1 ? cv.INTER_AREA : cv.INTER_LINEAR); full.delete();
    const rgb = new cv.Mat(); cv.cvtColor(sm, rgb, cv.COLOR_RGBA2RGB); sm.delete(); const W = rgb.cols, H = rgb.rows, N = W * H;
    const bl = new cv.Mat(), lab = new cv.Mat(); cv.GaussianBlur(rgb, bl, new cv.Size(3, 3), 0); cv.cvtColor(bl, lab, cv.COLOR_RGB2Lab); bl.delete();
    const labRaw = new cv.Mat(); cv.cvtColor(rgb, labRaw, cv.COLOR_RGB2Lab);
    // surface colour: k-means on a quarter-size image, biggest cluster
    const q = new cv.Mat(); cv.resize(lab, q, new cv.Size(Math.max(1, W >> 2), Math.max(1, H >> 2)), 0, 0, cv.INTER_AREA);
    const nq = q.rows * q.cols, QD = q.data, qa = new Float32Array(nq * 3); for (let p = 0; p < nq; p++) for (let c = 0; c < 3; c++) qa[3 * p + c] = QD[3 * p + c] * WT[c]; q.delete();
    const data = cv.matFromArray(nq, 3, cv.CV_32F, qa), lbl = new cv.Mat(), cen = new cv.Mat();
    cv.kmeans(data, K, lbl, new cv.TermCriteria(cv.TermCriteria_EPS + cv.TermCriteria_MAX_ITER, 20, 1), 2, cv.KMEANS_PP_CENTERS, cen);
    const cnt = new Array(K).fill(0), LB = lbl.data32S; for (let p = 0; p < nq; p++) cnt[LB[p]]++; const ord = [...cnt.keys()].sort((a, b) => cnt[b] - cnt[a]), SH = opt.share ?? 0.12, NS = opt.surfaces ?? 3;
    const SS = ord.filter((k, i) => i === 0 || (i < NS && cnt[k] >= SH * nq)).map(k => [0, 1, 2].map(c => cen.data32F[k * 3 + c]));   // surfaces: the biggest colour clusters (paper + table etc.)
    [data, lbl, cen].forEach(m => m.delete());
    const LD = lab.data, D = new Float32Array(N), fa = new Uint8Array(N);
    for (let p = 0; p < N; p++) { const l0 = LD[3 * p] * WT[0], l1 = LD[3 * p + 1] * WT[1], l2 = LD[3 * p + 2] * WT[2]; let mn = 1e9;
      for (const S of SS) { const a = l0 - S[0], b = l1 - S[1], c = l2 - S[2], v = a * a + b * b + c * c; if (v < mn) mn = v; } D[p] = Math.sqrt(mn); fa[p] = D[p] > T ? 255 : 0; }
    let m = cv.matFromArray(H, W, cv.CV_8U, fa);
    { const g = new cv.Mat(), gb = new cv.Mat(), ed = new cv.Mat(); cv.cvtColor(rgb, g, cv.COLOR_RGB2GRAY); cv.GaussianBlur(g, gb, new cv.Size(5, 5), 0); cv.Canny(gb, ed, 40 * F, 100 * F); g.delete(); gb.delete();
      const e2 = op(ed, cv.MORPH_CLOSE, 5); ed.delete(); const cs = new cv.MatVector(), hi = new cv.Mat(); cv.findContours(e2, cs, hi, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE); hi.delete();
      e2.setTo(new cv.Scalar(0)); cv.drawContours(e2, cs, -1, new cv.Scalar(255), -1); cs.delete(); const fo = op(e2, cv.MORPH_OPEN, 5); e2.delete(); const o = new cv.Mat(); cv.bitwise_or(m, fo, o); fo.delete(); m.delete(); m = o; }
    { const a = op(m, cv.MORPH_OPEN, 3); m.delete(); m = op(a, cv.MORPH_CLOSE, 5); a.delete(); }
    const cs = new cv.MatVector(), hi = new cv.Mat(); cv.findContours(m, cs, hi, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE); hi.delete();
    const minA = 0.0004 * F * F * N, out = [], one = new cv.Mat(H, W, cv.CV_8U);
    for (let i = 0; i < cs.size(); i++) { const c = cs.get(i), a = cv.contourArea(c), r = cv.boundingRect(c), x = r.x, y = r.y, w = r.width, h = r.height;
      const edge = x <= 1 || y <= 1 || x + w >= W - 1 || y + h >= H - 1;
      if (a < minA || w * h > 0.25 * N || Math.max(w, h) / Math.max(1, Math.min(w, h)) > 8 || (edge && w * h > 0.03 * N) || a / (w * h) < 0.3) { c.delete(); continue; }
      one.setTo(new cv.Scalar(0)); const v = new cv.MatVector(); v.push_back(c); cv.drawContours(one, v, 0, new cv.Scalar(255), -1); v.delete(); c.delete();
      const O = one.data; let sd = 0, n = 0; const px = [];
      for (let yy = y; yy < y + h; yy++) for (let xx = x, p = yy * W + x; xx < x + w; xx++, p++) if (O[p]) { sd += D[p]; n++; px.push(p); }
      if (!n || sd / n < MD) continue;
      out.push({ box: [x, y, x + w, y + h], px }); }
    cs.delete(); one.delete(); m.delete();
    const cy = o => (o.box[1] + o.box[3]) / 2; out.sort((u, v) => cy(u) - cy(v));   // reading order: rows, then left to right
    const rows = []; let cur = []; for (const o of out) { if (cur.length && cy(o) - cy(cur[0]) > 0.06 * H) { rows.push(cur); cur = []; } cur.push(o); } if (cur.length) rows.push(cur);
    const crop = (X0, Y0, X1, Y1) => { const c = document.createElement("canvas"), sc = Math.min(1, 800 / Math.max(X1 - X0, Y1 - Y0)); c.width = Math.max(1, Math.round((X1 - X0) * sc)); c.height = Math.max(1, Math.round((Y1 - Y0) * sc));
      c.getContext("2d").drawImage(canvas, X0, Y0, X1 - X0, Y1 - Y0, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.9); };
    const LR = labRaw.data, res = rows.flatMap(r => r.sort((u, v) => u.box[0] - v.box[0])).map(o => { const [x0, y0, x1, y1] = o.box, p = Math.max((x1 - x0) * pad, (y1 - y0) * pad, 8);
      const X0 = Math.max(0, (x0 - p) / s | 0), Y0 = Math.max(0, (y0 - p) / s | 0), X1 = Math.min(W0, (x1 + p) / s | 0), Y1 = Math.min(H0, (y1 + p) / s | 0), st = Math.max(1, Math.floor(o.px.length / 3000));
      const lab = []; for (let k = 0; k < o.px.length; k += st) { const q = o.px[k]; if (D[q] > T * 0.5) lab.push([LR[3 * q], LR[3 * q + 1], LR[3 * q + 2]]); }
      if (lab.length < 50) for (let k = 0; k < o.px.length; k += st) { const q = o.px[k]; lab.push([LR[3 * q], LR[3 * q + 1], LR[3 * q + 2]]); }
      return { box: [X0, Y0, X1, Y1], crop: typeof document !== "undefined" ? crop(X0, Y0, X1, Y1) : null, lab, group: null }; });
    [rgb, lab, labRaw].forEach(x => x.delete());
    return res;
  }
  return { detect };
})();
