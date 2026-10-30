// t808-6: THE training rule, shared by every screen and the server export (copy in functions/alpha2/api/[[path]].js).
// Positives: boxes the sorter kept, adjusted or drew. Negatives: finder boxes the sorter deleted (never positives).
// Never used: boxes of a dropped card (f:"dropped", train:false) - neither their crop nor their label.
// t808-16: a turned box: "b" = its upright bounding box (older readers keep working), "rb" = the turned box itself ({ b: unrotated box, a: degrees around its centre })
function uprightBox(b, a) { const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, t = a * Math.PI / 180, c = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => [cx + (x - cx) * Math.cos(t) - (y - cy) * Math.sin(t), cy + (x - cx) * Math.sin(t) + (y - cy) * Math.cos(t)]), xs = c.map(p => p[0]), ys = c.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round); }
function trainingBoxes(log) { const pos = [], neg = []; for (const x of Array.isArray(log) ? log : []) { if (!x || x.train === false || x.f === "dropped") continue; if (x.f === "kept" || x.f === "adjusted" || x.f === "drawn") pos.push(x.a ? { b: uprightBox(x.b, x.a), f: x.f, card: x.card, rb: { b: x.b, a: x.a } } : { b: x.b, f: x.f, card: x.card }); else if (x.f === "deleted") neg.push({ b: x.b }); } return { positives: pos, negatives: neg }; }
// t808-10: training-ready = the session is finished (status "done"). The old per-photo "Fully boxed" flag is ignored.
function sessReady(s) { return !!s && s.status === "done"; }
if (typeof window !== "undefined") { window.trainingBoxes = trainingBoxes; window.sessReady = sessReady; }
