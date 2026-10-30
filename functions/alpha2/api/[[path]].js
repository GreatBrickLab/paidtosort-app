// Paid to Sort alpha 2 API. D1 binding DB (users, sessions, lots), secret SECRET. Every query is scoped to the signed-in user.
import { checkPw, readCookie, setCookie, CLEAR } from "../../../lib/alpha2/auth.js";
import PRICES from "../../../lib/alpha2/prices.js";
import { inventoryXml, lotsFromCards, validPart } from "../../../lib/alpha2/invfile.js";
const HDR = { "content-type": "application/json", "x-robots-tag": "noindex, nofollow", "cache-control": "no-store" };
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { ...HDR, ...h } }), E = (m, s = 400, x = {}) => J({ error: m, ...x }, s);
const now = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const LOCK_AFTER = 5, LOCK_MIN = 15, WHY = { expired: "Your sign-in expired. Please sign in again.", signed_out: "You were signed out. Please sign in again." };
const LIMIT = { cards: 80, crop: 60000, image: 3e6, name: 60 };
let PRES_OK = false, PAIR_OK = false, SPH_OK = false, DEL_OK = false; const PH_LEASE = 45000, PAIR_TTL = 150, REJOIN_TTL = 12 * 3600;   // a claimed link can be rejoined by its phone for 12 hours, until Unlink/Stop   // pairing codes: seconds an unused code stays valid
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n / 2))].map(b => b.toString(16).padStart(2, "0")).join("");
let DRW_OK = false;
const DUP_SQL = `SELECT 'bricqer_copy' AS grp, b.lot_id AS id, NULL AS session_id, b.drawer_code, b.part_no AS part, b.color_id AS color, b.condition, b.qty, b.as_of AS ts FROM bricqer_drawer_lots b WHERE b.drawer_code = ?1 COLLATE NOCASE AND b.part_no = ?2 AND b.color_id = ?3
UNION ALL SELECT 'other_session_unexported', CAST(l.id AS TEXT), l.session_id, l.drawer_code, l.part, l.color, NULL, l.qty, l.created FROM lots l WHERE l.drawer_code = ?1 COLLATE NOCASE AND l.part = ?2 AND l.color = ?3 AND l.session_id <> ?4 AND l.exported_at IS NULL
UNION ALL SELECT 'exported_since_copy', CAST(l.id AS TEXT), l.session_id, l.drawer_code, l.part, l.color, NULL, l.qty, l.exported_at FROM lots l WHERE l.drawer_code = ?1 COLLATE NOCASE AND l.part = ?2 AND l.color = ?3 AND l.exported_at > (SELECT as_of FROM bricqer_copy_meta WHERE source = 'bricqer_per_lot_bsx')`;   // t822: drawer columns (added on staging by Parts and Orders) are probed, never created here; the store copy was taken Oct 22
let PAY_OK = false; const DEFAULT_RATE = 1.00;   // example default pay per lb (set your own); server-side only, never sent to anyone but its own sorter
const payOf = (lb, rate) => lb == null || rate == null ? null : Math.round(lb * rate * 100) / 100;   // computePotentialPay: weight x rate, to cents
// t780: what to do with a card whose part has no weight (has_weight=0 or unmatched). Policy now: EXCLUDE it from the weight and flag it
// ('N parts without weight, needs review'). To switch to an alternate-id/category-average estimate, return grams here instead of null.
const missingWeight = r => r.g == null ? null : r.g;
// t808-7: x EST_LOW (0.85) is applied HERE ONLY, so pay, GET weights, the bar and Finish all get the same low estimate. t808-6: THE weight lookup (pay and the app's estimate both use it, so they cannot disagree): exact color first, then any-color, catalog before alternate id
const GSQL = (p, c) => `(select grams * ${EST_LOW} from part_weights w where w.part = ${p} and (w.color = ${c} or w.color is null) and not (w.src like 'base_mold:%' and w.part like '%stk%') order by w.color is null, w.src = 'alt' limit 1)`;
let WEIGHTS = null;   // part -> grams (static file, read once per isolate) for the export's weight column
const weights = async (env, url) => WEIGHTS || (WEIGHTS = await env.ASSETS.fetch(new URL("/alpha2/data/weights.json", url)).then(r => r.json()).then(w => { for (const k in w) w[k] *= EST_LOW; return w; }).catch(() => ({})));
const VALUE_RATE = 0.05;   // t809-19: pay by value = 5% of the 6-month average used price
const EST_LOW = 0.85;   // deliberately low estimate; real pay comes from a scale weight
let CNAME = null;   // color id -> name, from the same palette file the app uses
const colorNames = async (env, url) => CNAME || (CNAME = await env.ASSETS.fetch(new URL("/alpha2/data/palette.json", url)).then(r => r.json()).then(p => Object.fromEntries(p.map(c => [c.id, c.name]))).catch(() => ({})));
const lotOut = l => ({ drawer_code: l.drawer_code ?? null, exported_at: l.exported_at ?? null, id: l.id, part: l.part, name: l.name, color: l.color, qty: l.qty, confidence: l.confidence, alts: JSON.parse(l.alts || "[]"), color_guesses: JSON.parse(l.guesses || "[]"), crop: l.crop, status: l.status, checked_at: l.checked_at });
const csvCell = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const ctime = t => t ? new Date(t.replace(" ", "T") + "Z").toLocaleString("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }) + " CT" : "";

// t808: the recognizer's color ids are BL ids (checked: Red 5, Black 11, Yellow 3, LBG 86, DBG 85). We keep a color only when the
// staging color_map has a row whose bl_color_id equals that id AND whose name matches (normalized); else drop it. No table -> no colors.
let CMAP = null, CMAP_ST = "unread"; const cnorm = x => String(x || "").toLowerCase().replace(/grey/g, "gray").replace(/[^a-z0-9]/g, "");
async function recColors(DB, cs) { if (!Array.isArray(cs) || !cs.length) return [];
  if (!CMAP) { try { const r = await DB.prepare("SELECT bl_color_id, name FROM color_map").all(); CMAP = new Set((r.results || []).map(x => x.bl_color_id + "|" + cnorm(x.name))); CMAP_ST = "ok"; } catch (e) { CMAP_ST = "missing"; return []; } }
  return cs.slice(0, 5).map(c => ({ id: String(c.id), name: String(c.name || ""), score: +c.score || 0 })).filter(c => /^\d+$/.test(c.id) && CMAP.has(c.id + "|" + cnorm(c.name))); }
export async function onRequest({ request: req, env, params, waitUntil }) {
  const url = new URL(req.url), path = (params.path || []).join("/"), M = req.method, DB = env.ALPHA2_DB, secret = env.ALPHA2_SECRET;
  if (!secret) return E("server not configured", 500);
  let body = {}; if (M === "POST") { if (+(req.headers.get("content-length") || 0) > 4e6) return E("too big", 413); if (/^image\/jpeg/.test(req.headers.get("content-type") || "")) body = { bin: new Uint8Array(await req.arrayBuffer()), name: req.headers.get("x-name") || "", part: decodeURIComponent(req.headers.get("x-part") || "") }; else body = await req.json().catch(() => ({})); }
  const one = (q, ...a) => DB.prepare(q).bind(...a).first(), all = async (q, ...a) => (await DB.prepare(q).bind(...a).all()).results, run = (q, ...a) => DB.prepare(q).bind(...a).run();
  async function pairInit() { if (PAIR_OK) return;  await run("create table if not exists pairs(token text primary key, code text unique, session_id text, user_id integer, created integer, exp integer, claimed integer default 0, phone_key text, offer text, answer text, ended integer default 0)"); for (const c of ["snap integer default 0", "saved integer default 0", "done integer default 0", "rejoin integer default 0", "wake integer default 0"]) { try { await run("alter table pairs add column " + c); } catch (e) {} } PAIR_OK = true; }
  async function presence(sid, dev, joined, leave) { const d = String(dev || "").replace(/[^a-z0-9]/gi, "").slice(0, 16) || "nodev", t = Math.floor(Date.now() / 1000); await presInit();   // t786/t787: phone_presence only
    await run("delete from phone_presence where user_id = ? and last_seen < ?", me.id, t - 86400);
    if (joined) await run("insert into phone_presence(session_id, user_id, device, joined_at, last_seen) values(?,?,?,?,?) on conflict(session_id, user_id, device) do update set joined_at = excluded.joined_at, last_seen = excluded.last_seen", sid, me.id, d, t, t);
    else if (leave) await run("delete from phone_presence where session_id = ? and user_id = ? and device = ?", sid, me.id, d);   // t788: leave removes the row; last_seen is only ever the server clock
    else await run("update phone_presence set last_seen = ? where session_id = ? and user_id = ? and device = ?", t, sid, me.id, d); }
  async function presInit() { if (PRES_OK) return; await run("create table if not exists phone_presence(session_id TEXT, user_id INTEGER, device TEXT, joined_at INTEGER, last_seen INTEGER, PRIMARY KEY(session_id, user_id, device))"); await run("create index if not exists phone_presence_seen on phone_presence(session_id, last_seen)"); PRES_OK = true; }

  if (path === "login" && M === "POST") {
    const un = String(body.username || "").trim().toLowerCase(), u = await one("select * from users where username = ?", un);
    if (u?.locked_until && Date.parse(u.locked_until + "Z") > Date.now()) return E(`Too many wrong passwords. Try again in ${LOCK_MIN} minutes.`, 429, { reason: "locked" });
    if (!u || !(await checkPw(String(body.password || ""), u.pw_hash))) {
      if (u) { const n = u.failed + 1, lock = n >= LOCK_AFTER; await run("update users set failed = ?, locked_until = ? where id = ?", lock ? 0 : n, lock ? new Date(Date.now() + LOCK_MIN * 6e4).toISOString().replace("T", " ").slice(0, 19) : null, u.id);
        if (lock) return E(`Too many wrong passwords. Try again in ${LOCK_MIN} minutes.`, 429, { reason: "locked" }); }
      return E("Wrong username or password.", 401); }
    if (u.failed || u.locked_until) await run("update users set failed = 0, locked_until = null where id = ?", u.id);
    return J({ ok: true }, 200, { "set-cookie": await setCookie(secret, u) });
  }
  if (path === "logout") { const c = await readCookie(req, secret); if (c.uid && body.everywhere) await run("update users set token_ver = token_ver + 1 where id = ?", c.uid); return J({ ok: true }, 200, { "set-cookie": CLEAR }); }


  // ---- phone pairing (a phone streams its camera live to the capture page on a computer). Signaling only; the video itself never reaches the server.
  // one row per code, single use, unused codes expire after PAIR_TTL seconds. Phone calls carry only the phone key it got when it claimed the code.
  if (path.startsWith("pair/") && M === "POST") {
    await pairInit();
    const t = Math.floor(Date.now() / 1000), pk = String(body.pk || "");
    if (path === "pair/claim") {
      const k = String(body.t || "").trim(), code = k.toUpperCase().replace(/[^A-Z0-9]/g, "");
      const r = k ? await one("select * from pairs where token = ? or code = ?", k, code) : null;
      if (!r || r.ended && !r.claimed) return E("This code is not valid any more. Make a new code on the computer.", 410, { reason: "invalid" });
      if (r.claimed) return E("This code was already used. Make a new code on the computer.", 409, { reason: "used" });
      if (r.exp < t) return E("This code has expired. Make a new code on the computer.", 410, { reason: "expired" });
      const key = rnd(32), u = await run("update pairs set claimed = 1, phone_key = ? where token = ? and claimed = 0 and ended = 0 and exp >= ?", key, r.token, t);
      if (!u.meta.changes) return E("This code was already used. Make a new code on the computer.", 409, { reason: "used" });
      return J({ ok: true, pk: key, session: r.session_id });
    }
    if (path === "pair/rejoin") {   // reconnect: the phone that claimed this code (proved by its phone key) asks for a fresh connection to the same computer and session
      const r = pk.length === 32 ? await one("select token, claimed, ended, created from pairs where phone_key = ?", pk) : null;
      if (!r || !r.claimed || r.ended) return E("This link has ended. Scan a new QR code on the computer.", 410, { reason: "ended" });
      if (r.created + REJOIN_TTL < t) { await run("update pairs set ended = 1, offer = null, answer = null where token = ?", r.token); return E("This link has expired. Scan a new QR code on the computer.", 410, { reason: "expired" }); }
      await run("update pairs set offer = null, answer = null, rejoin = coalesce(rejoin, 0) + 1 where token = ? and ended = 0", r.token); return J({ ok: true });
    }
    if (/^pair\/(offer|poll|end|snap|done)$/.test(path)) {
      const r = pk.length === 32 ? await one("select token, answer, ended, snap, saved, done, created, wake from pairs where phone_key = ?", pk) : null; if (!r) return E("This link has ended.", 410, { reason: "ended" });
      if (path === "pair/offer") { if (r.ended) return E("The computer ended the link.", 410, { reason: "ended" }); await run("update pairs set offer = ? where token = ?", String(body.sdp || "").slice(0, 20000), r.token); return J({ ok: true }); }
      if (path === "pair/end") { await run("update pairs set ended = 1, offer = null, answer = null where token = ?", r.token); return J({ ok: true }); }
      if (path === "pair/done") { if (r.ended) return E("The computer ended the link.", 410, { reason: "ended" }); await run("update pairs set done = coalesce(done, 0) + 1 where token = ?", r.token); return J({ ok: true }); }   // Done pressed on the phone (fallback when the data channel is down)
      if (path === "pair/snap") { if (r.ended) return E("The computer ended the link.", 410, { reason: "ended" }); await run("update pairs set snap = snap + 1 where token = ?", r.token); return J({ ok: true, snap: (r.snap || 0) + 1 }); }
      return J({ answer: r.answer, ended: !!r.ended || r.created + REJOIN_TTL < t, snap: r.snap || 0, saved: r.saved || 0, wake: r.wake || 0 });
    }
  }
  // t780: weights import + pay-admin grant, only with the PAY_IMPORT_KEY secret (set on the preview only; production has none, so this is a 404 there)
  if (path.startsWith("import/") && M === "POST") {
    const k = req.headers.get("x-import-key") || "", K = env.PAY_IMPORT_KEY || "";
    if (!K || k.length !== K.length || [...k].reduce((a, c, i) => a | (c.charCodeAt(0) ^ K.charCodeAt(i)), 0)) return E("not found", 404);
    await payInit();
    if (path === "import/weights") {
      if (body.reset) await run("delete from part_weights");
      const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 500).filter(r => Array.isArray(r) && validPart(String(r[0])) && +r[1] > 0);
      if (rows.length) await DB.batch(rows.map(r => DB.prepare("insert into part_weights(part, color, grams, src) values(?, null, ?, ?) on conflict do nothing").bind(String(r[0]), +r[1], r[2] === "alt" ? "alt" : "part")));
      return J({ ok: true, n: rows.length, total: (await one("select count(*) n from part_weights")).n });
    }
    if (path === "import/admin") { const u = await one("select id from users where username = ?", String(body.username || "").trim().toLowerCase()); if (!u) return E("no such user", 404);
      await run(body.revoke ? "delete from pay_admins where uid = ?" : "insert or ignore into pay_admins(uid) values(?)", u.id); return J({ ok: true }); }
    return E("not found", 404);
  }
  const ck = await readCookie(req, secret); if (!ck.uid) return E(WHY[ck.why] || "Please sign in.", 401, { reason: ck.why });
  const me = await one("select id, username, display, token_ver from users where id = ?", ck.uid);
  if (!me) return E("Please sign in.", 401, { reason: "none" }, CLEAR);
  if (me.token_ver !== ck.ver) return new Response(JSON.stringify({ error: WHY.signed_out, reason: "signed_out" }), { status: 401, headers: { ...HDR, "set-cookie": CLEAR } });
  // t776: soft delete. sessions.deleted_at marks a deleted session; it stays restorable (rows + photos kept) and is hidden everywhere else
  if (!DEL_OK) { try { await run("alter table sessions add column deleted_at integer"); } catch (e) {} DEL_OK = true; }
  const mySessAny = id => one("select * from sessions where id = ? and user_id = ?", String(id), me.id);
  const mySess = id => one("select * from sessions where id = ? and user_id = ? and deleted_at is null", String(id), me.id);
  // t822: drawers. Ready only when every staging column exists (read-only probe; this code never adds tables or columns)
  const drwReady = async () => { if (DRW_OK) return true; try { await all("select current_drawer_code from sessions limit 0"); await all("select drawer_code, exported_at, added_by from lots limit 0"); await all("select drawer_code from sphotos limit 0");
    await all("select id, drawer_code, session_id, closed_by, closed_at, reopened_by, reopened_at from drawer_closes limit 0"); DRW_OK = true; } catch (e) {} return DRW_OK; };
  const NO_DRW = () => E("Drawers are not ready on this server yet.", 503, { reason: "drawers_not_ready" });
  const cleanCode = c => String(c ?? "").replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 64);
  const lastClose = code => one("select closed_by, closed_at, session_id from drawer_closes where lower(drawer_code) = lower(?) and reopened_at is null order by id desc limit 1", code);
  if (path === "drawers/cabinets" && M === "GET") { if (!(await drwReady())) return NO_DRW(); const set = new Map();
    // t906: only cabinets with well-formed drawer codes (CAB-<n><letter>, e.g. CAB1-3A); junk codes typed in tests are not suggested (no data deleted)
    const WF = /^([a-z0-9]{3,8})-\d{1,2}[a-z]$/i, add = code => { const m = WF.exec(String(code || "").trim()); if (!m) return; const k = m[1]; if (/^([a-z]?\d{4}|[a-z]\d{2})[ensw]$/i.test(k) && !set.has(k.toLowerCase())) set.set(k.toLowerCase(), k); };
    let wf = false; try { for (const r of await all("select distinct code from drawer_codes where well_formed = 1")) { add(r.code); wf = true; } } catch (e) {}
    if (!wf) { let reg = 0; try { for (const r of await all("select distinct cabinet from drawer_codes where cabinet is not null")) { const k = String(r.cabinet).trim(); if (/^([a-z]?\d{4}|[a-z]\d{2})[ensw]$/i.test(k) && !set.has(k.toLowerCase())) { set.set(k.toLowerCase(), k); reg++; } } } catch (e) {} if (!reg) for (const r of await all("select distinct drawer_code from lots where drawer_code is not null limit 5000")) add(r.drawer_code); }
    return J({ cabinets: [...set.values()].sort((a, b) => a.localeCompare(b, "en", { numeric: true })) }); }
  let m;

  // ---- phone pairing, computer side (signed in): make a code for one of my sessions, watch it, answer the phone, end it
  if (path.startsWith("pair/") && M === "POST") {
    const t = Math.floor(Date.now() / 1000);
    if (path === "pair/new") {
      const s = await mySess(body.session); if (!s) return E("session not found", 404);
      await run("delete from pairs where (claimed = 0 and exp < ?) or (ended = 1 and exp < ?) or created < ? or (user_id = ? and session_id = ? and claimed = 0)", t - 900, t - 900, t - REJOIN_TTL - 3600, me.id, s.id);   // claimed, still-open links stay so the phone can rejoin
      const token = rnd(32), A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", b = crypto.getRandomValues(new Uint8Array(6)), code = [...b].map(x => A[x % 32]).join("");
      await run("insert into pairs(token, code, session_id, user_id, created, exp) values(?,?,?,?,?,?)", token, code, s.id, me.id, t, t + PAIR_TTL);
      return J({ token, code, ttl: PAIR_TTL });
    }
    const r = await one("select * from pairs where token = ? and user_id = ?", String(body.token || ""), me.id); if (!r) return E("not found", 404);
    if (path === "pair/saved") { await run("update pairs set saved = ? where token = ?", Number(body.n) || 0, r.token); return J({ ok: true }); }
    if (path === "pair/status") return J({ rejoin: r.rejoin || 0, snap: r.snap || 0, done: r.done || 0, claimed: !!r.claimed, offer: r.answer ? null : r.offer, ended: !!r.ended, expired: !r.claimed && r.exp < t, left: Math.max(0, r.exp - t) });
    if (path === "pair/answer") { await run("update pairs set answer = ? where token = ? and ended = 0", String(body.sdp || "").slice(0, 20000), r.token); return J({ ok: true }); }
    if (path === "pair/wake") { if (r.ended || !r.claimed) return E("ended", 410, { reason: "ended" }); await run("update pairs set wake = coalesce(wake, 0) + 1 where token = ?", r.token); return J({ ok: true }); }   // computer: ask a still-open phone page to rejoin
    if (path === "pair/cancel") { await run("update pairs set ended = 1, offer = null, answer = null where token = ?", r.token); return J({ ok: true }); }
    return E("not found", 404);
  }
  // ---- t780: pay. Individual per sorter (pay_rates, default rate in DEFAULT_RATE); part weights in part_weights (loaded by scripts/import_weights.py).
  // A sorter only ever sees their own rate and pay. Only pay admins (pay_admins table) can read or change another sorter's rate.
  if (path === "pay" || path.startsWith("admin/")) {
    await payInit();
    const isAdmin = !!(await one("select uid from pay_admins where uid = ?", me.id));
    const rateOf = async uid => { const r = await one("select rate_per_lb from pay_rates where uid = ?", uid); return r ? r.rate_per_lb : DEFAULT_RATE; };
    if (path === "admin/drawer") { if (!isAdmin) return E("Staff only.", 403); if (!(await drwReady())) return NO_DRW();   // t822: staff drawer lookup + reopen (server-checked role)
      const code = cleanCode(M === "GET" ? new URL(req.url).searchParams.get("code") : body.code); if (!code) return E("drawer code missing");
      if (M === "POST" && body.action === "reopen") { const ex = await one("select 1 x from drawer_closes where lower(drawer_code) = lower(?) limit 1", code).catch(() => null) || await one("select 1 x from lots where lower(drawer_code) = lower(?) limit 1", code).catch(() => null) || await one("select 1 x from drawer_codes where drawer_code = ? collate nocase limit 1", code).catch(() => null); if (!ex) return E("No such drawer", 404); const r = await run("update drawer_closes set reopened_by = ?, reopened_at = ? where lower(drawer_code) = lower(?) and reopened_at is null", me.username, now(), code); return J({ ok: true, reopened: r.meta?.changes || 0 }); }
      const lots = await all("select l.id, l.part, l.name, l.color, l.qty, l.status, l.drawer_code, l.added_by, l.exported_at, l.checked_at, l.session_id, x.name session_name, u.username from lots l join sessions x on x.id = l.session_id join users u on u.id = x.user_id where lower(l.drawer_code) = lower(?) and x.deleted_at is null order by l.part, l.color limit 500", code);
      const closes = await all("select drawer_code, session_id, closed_by, closed_at, reopened_by, reopened_at from drawer_closes where lower(drawer_code) = lower(?) order by id desc limit 50", code);
      let store = null; try { store = await all("select * from bricqer_drawer_lots where lower(drawer_code) = lower(?) limit 200", code); } catch (e) {}
      return J({ code, lots, closes, store }); }
    if (path === "pay" && M === "GET") {
      const rate = await rateOf(me.id), loaded = (await one("select count(*) n from part_weights")).n > 0;
      const rows = await all(`select l.session_id sid, l.qty, ${GSQL("l.part", "l.color")} g from lots l join sessions s on s.id = l.session_id where s.user_id = ? and s.deleted_at is null and l.status in ('check','ok')`, me.id);
      const per = {}; for (const r of rows) { const x = per[r.sid] || (per[r.sid] = { grams: 0, missing: 0, cards: 0 }); x.cards++; const g = missingWeight(r); if (g == null) x.missing++; else x.grams += r.qty * g; }
      const sess = Object.entries(per).map(([id, x]) => { const lb = loaded ? x.grams / 453.59237 : null; return { id, est_g: loaded ? Math.round(x.grams * 1000) / 1000 : null, weight_lb: lb == null ? null : Math.round(lb * 1000) / 1000, missing: x.missing, pay: payOf(lb, rate) }; });
      const tg = sess.reduce((a, x) => a + (per[x.id].grams), 0), lb = loaded ? tg / 453.59237 : null;
      // t808-7: weight_lb / pay = ESTIMATE (catalog x 0.85, set low). final_pay = admin scale weight (weighed_g) x rate, no cut; it replaces the estimate for that session in pay_due
      for (const w of await all("select id, weighed_g from sessions where user_id = ? and deleted_at is null and weighed_g is not null", me.id)) { let x = sess.find(y => y.id === w.id); if (!x) sess.push(x = { id: w.id, weight_lb: null, missing: 0, pay: null }); x.weighed_lb = Math.round(w.weighed_g / 453.59237 * 1000) / 1000; x.final_pay = payOf(w.weighed_g / 453.59237, rate); }
      sess.forEach(x => { x.est_pay = x.pay; x.basis = x.final_pay != null ? "weighed" : "estimate"; });
      const fin = sess.filter(x => x.final_pay != null), due = rate == null ? null : Math.round(sess.reduce((a, x) => a + (x.final_pay ?? x.pay ?? 0), 0) * 100) / 100;
      return J({ rate_per_lb: rate, currency: "USD", weights_loaded: loaded, est_factor: EST_LOW, weight_lb: lb == null ? null : Math.round(lb * 1000) / 1000, missing: sess.reduce((a, x) => a + x.missing, 0), pay: payOf(lb, rate), est_pay: payOf(lb, rate), final_pay: fin.length ? Math.round(fin.reduce((a, x) => a + x.final_pay, 0) * 100) / 100 : null, weighed_sessions: fin.length, pay_due: due, sessions: sess, admin: isAdmin });
    }
    if (!isAdmin) return E("Only the owner can do that.", 403);
    if (path === "admin/pay_rates" && M === "GET") return J({ default: DEFAULT_RATE, rates: await all("select u.id, u.username, coalesce(r.rate_per_lb, ?) rate_per_lb from users u left join pay_rates r on r.uid = u.id order by u.id", DEFAULT_RATE) });
    // t808-8: staff scale weight. GET admin/sessions = sessions with estimate (same GSQL x0.85) and final pay; POST admin/weigh {sid, weighed_g|null} sets/clears it
    if (path === "admin/sessions" && M === "GET") {
      const Q = x => `select s.id, s.name, s.status, s.started, s.ended, s.weighed_g, ${x} s.user_id, u.username from sessions s join users u on u.id = s.user_id where s.deleted_at is null order by s.started desc limit 200`;
      let ss; try { ss = await all(Q("s.weighed_by, s.weighed_at,")); } catch (e) { ss = await all(Q("")); }   // t808-9
      const ids = ss.map(x => x.id), per = {};
      if (ids.length) for (const r of await all(`select l.session_id sid, l.qty, ${GSQL("l.part", "l.color")} g from lots l where l.session_id in (${ids.map(() => "?").join(",")}) and l.status in ('check','ok')`, ...ids)) { const x = per[r.sid] || (per[r.sid] = { g: 0, missing: 0 }); const g = missingWeight(r); if (g == null) x.missing++; else x.g += r.qty * g; }
      const rates = {}; for (const x of ss) if (!(x.user_id in rates)) rates[x.user_id] = await rateOf(x.user_id);
      return J({ est_factor: EST_LOW, sessions: ss.map(x => { const e = per[x.id] || { g: 0, missing: 0 }, rate = rates[x.user_id]; return { id: x.id, name: x.name, status: x.status, started: x.started, ended: x.ended, username: x.username, rate_per_lb: rate, est_g: Math.round(e.g * 1000) / 1000, missing: e.missing, est_pay: payOf(e.g / 453.59237, rate), weighed_g: x.weighed_g, weighed_by: x.weighed_by ?? null, weighed_at: x.weighed_at ?? null, final_pay: x.weighed_g == null ? null : payOf(x.weighed_g / 453.59237, rate) }; }) });
    }
    // t808-11: staff "re-find parts" for one photo. Staff's browser runs the same part finder on the photo and sends the boxes; the server keeps
    // every existing box and box-log entry, and stores only boxes that do not overlap one already there, in the photo's card -2 row
    // (existing pboxes table; f:"refind" = new auto box waiting for the sorter's review, not used for training). Nothing is deleted.
    if (path === "admin/photos" && M === "GET") { await sphInit(); const s = await one("select id, user_id, name, status from sessions where id = ? and deleted_at is null", String(url.searchParams.get("sid") || "")); if (!s) return E("no such session", 404);
      const ph = await all("select seq, name, at, src, done, claim is not null claimed from sphotos where sid = ? and uid = ? and deleted_at is null order by seq", s.id, s.user_id), bx = await all("select name, card, boxes from pboxes where sid = ? and uid = ?", s.id, s.user_id);
      return J({ session: { id: s.id, name: s.name, status: s.status }, photos: ph.map(p => { const mine = bx.filter(b => b.name === p.name), lg = mine.find(b => b.card === -1), rf = mine.find(b => b.card === -2), L = lg ? JSON.parse(lg.boxes || "[]") : [], F = rf ? JSON.parse(rf.boxes || "[]") : [];
        return { seq: p.seq, at: p.at, src: p.src, done: !!p.done, claimed: !!p.claimed, cards: mine.filter(b => b.card > 0).length, log: L.length, kept: L.filter(x => x.f === "kept" || x.f === "adjusted").length, drawn: L.filter(x => x.f === "drawn").length, refind: F.length, refind_at: F.length ? F[F.length - 1].at : null, refind_by: F.length ? F[F.length - 1].by : null }; }) }); }
    if ((m = path.match(/^admin\/photo\/([\w-]+)\/(\d+)\.jpg$/)) && M === "GET") { await sphInit(); const s = await one("select id, user_id from sessions where id = ? and deleted_at is null", m[1]); if (!s) return E("not found", 404);
      const r = await one("select name from sphotos where seq = ? and sid = ? and uid = ?", +m[2], s.id, s.user_id); if (!r || !env.ALPHA2_IMG) return E("not found", 404);
      const b = await env.ALPHA2_IMG.get(`photo/${s.user_id}/${s.id}/${r.name}`, "arrayBuffer"); if (!b) return E("not found", 404); return new Response(b, { headers: { ...HDR, "content-type": "image/jpeg", "cache-control": "private, max-age=60" } }); }
    if (path === "admin/refind" && M === "POST") { await sphInit(); const s = await one("select id, user_id from sessions where id = ? and deleted_at is null", String(body.sid || "")); if (!s) return E("no such session", 404);
      const p = await one("select name from sphotos where seq = ? and sid = ? and uid = ? and deleted_at is null", +body.seq, s.id, s.user_id); if (!p) return E("no such photo", 404);
      const ok4 = b => Array.isArray(b) && b.length === 4 && b.every(v => Number.isFinite(+v)); const got = (Array.isArray(body.boxes) ? body.boxes : []).filter(ok4).slice(0, 200).map(b => b.map(v => Math.round(+v)));
      const iou = (a, b) => { const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), i = w * h, u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i; return u > 0 ? i / u : 0; };
      const rows = await all("select card, boxes, hand from pboxes where sid = ? and uid = ? and name = ?", s.id, s.user_id, p.name), have = [];
      for (const r of rows) for (const x of JSON.parse(r.boxes || "[]")) { const b = Array.isArray(x) ? x : x && x.b; if (ok4(b)) have.push(b.map(Number)); if (x && ok4(x.o)) have.push(x.o.map(Number)); }
      const rf = rows.find(r => r.card === -2), old = rf ? JSON.parse(rf.boxes || "[]") : [], t = Date.now(), add = got.filter(b => !have.some(h => iou(b, h) > 0.5)).map(b => ({ b, f: "refind", train: false, by: me.username, at: t }));
      const hand = [{ v: 1, finder: String(body.finder || "").slice(0, 40), w: +body.w || null, h: +body.h || null, runs: ((rf && JSON.parse(rf.hand || "[]")[0]?.runs) || 0) + 1, at: t }];
      if (add.length || rf) await run("insert into pboxes(sid, uid, name, card, boxes, hand, at) values(?, ?, ?, -2, ?, ?, ?) on conflict(name, card) do update set boxes = excluded.boxes, hand = excluded.hand, at = excluded.at", s.id, s.user_id, p.name, JSON.stringify([...old, ...add]), JSON.stringify(hand), t);
      return J({ ok: true, found: got.length, already: got.length - add.length, added: add.length, total_refind: old.length + add.length }); }
    if (path === "admin/weigh" && M === "POST") {
      const s = await one("select id, user_id from sessions where id = ? and deleted_at is null", String(body.sid || "")); if (!s) return E("no such session", 404);
      const g = body.weighed_g === null || body.weighed_g === "" ? null : Number(body.weighed_g); if (g != null && !(g > 0 && g < 1e6)) return E("weight must be more than 0 g");
      // t808-9: who/when in sessions.weighed_by / weighed_at (nullable, added by Parts and Orders on staging); cleared on Clear. Falls back if a DB lacks them.
      const gv = g == null ? null : Math.round(g * 100) / 100, by = g == null ? null : me.username, at = g == null ? null : new Date().toISOString();
      try { await run("update sessions set weighed_g = ?, weighed_by = ?, weighed_at = ? where id = ?", gv, by, at, s.id); } catch (e) { await run("update sessions set weighed_g = ? where id = ?", gv, s.id); }
      const rate = await rateOf(s.user_id); return J({ ok: true, weighed_g: g, weighed_by: by, weighed_at: at, final_pay: g == null ? null : payOf(g / 453.59237, rate) });
    }
    if (path === "admin/pay_rate" && M === "POST") {
      const rate = Number(body.rate_per_lb), u = await one("select id from users where username = ?", String(body.username || "").trim().toLowerCase());
      if (!u) return E("no such sorter", 404); if (!(rate >= 0 && rate <= 100)) return E("rate must be 0 to 100 per lb");
      await run("insert into pay_rates(uid, rate_per_lb, updated_at, updated_by) values(?,?,?,?) on conflict(uid) do update set rate_per_lb = excluded.rate_per_lb, updated_at = excluded.updated_at, updated_by = excluded.updated_by", u.id, Math.round(rate * 100) / 100, now(), me.id);
      return J({ ok: true });
    }
    return E("not found", 404);
  }
  // t807: colors a part is known in (staging tables part_known_colors / color_popularity), read-only; missing tables -> known:false
  if (path.startsWith("colors/") && M === "GET") { const part = decodeURIComponent(path.slice(7)).slice(0, 40), cand = [part]; const m = part.match(/^(\d+[a-z]?)(pb|pr|pat)\d+/); if (m) cand.push(m[1]);
    for (const q of cand) { try { const rows = await all("select k.color_id as id, k.popularity as pop from part_known_colors k left join color_popularity p on p.color_id = k.color_id where k.part = ? order by coalesce(k.popularity, 0) desc, coalesce(p.rank, 9999)", q);
      if (rows.length) return J({ part, from: q, known: true, colors: rows.map(r => ({ id: +r.id, pop: +r.pop || 0 })) }, 200); } catch (e) { return J({ part, known: false, colors: [] }); } }
    return J({ part, known: false, colors: [] }); }
  if (path === "me") { let admin = false; try { admin = !!(await one("select uid from pay_admins where uid = ?", me.id)); } catch (e) {}   // t804: read only; no table yet -> not an admin
    return J({ user: { username: me.username, display: me.display || me.username, admin } }); }

  // ---- identify: one photo crop -> top 5 matches (proxy; the browser never talks to the recognition service)
  if (path === "identify" && M === "POST") {
    const b64 = String(body.image || "").replace(/^data:image\/\w+;base64,/, ""); if (!b64 || b64.length > LIMIT.image) return E("bad image");
    if (env.IDENTIFY_MOCK) return J({ items: mockIdentify(b64) });
    const fd = new FormData(); fd.append("query_image", new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/jpeg" }), "crop.jpg");
    const r = await fetch("https://api.brickognize.com/predict/?predict_color=true&top_k_colors=5", { method: "POST", body: fd, headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!r) return E("identification timed out", 504); if (!r.ok) return E("identification error " + r.status, 502);
    const js = await r.json(); return J({ items: (js.items || []).slice(0, 5).map(it => ({ id: String(it.id), name: it.name, score: +it.score || 0, type: it.type || "part" })), colors: await recColors(DB, js.colors), cmap: CMAP_ST });   // t808: recognizer colors, kept only when color_map has that BL id under the same name
  }
  // ---- reference picture of a part (the "our match" tile); cached at the edge for a week
  if ((m = path.match(/^ref\/([A-Za-z0-9._-]{1,40})$/)) && M === "GET") {
    if (env.IDENTIFY_MOCK) return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" rx="12" fill="#eef3f2"/><text x="80" y="86" font-size="20" text-anchor="middle" fill="#0E4A4F" font-family="sans-serif">${m[1].replace(/[^\w.-]/g, "")}</text></svg>`, { headers: { "content-type": "image/svg+xml", "cache-control": "max-age=3600" } });
    const src = `https://storage.googleapis.com/brickognize-static/thumbnails/v4.0/part/${encodeURIComponent(m[1])}/0.webp`;
    const r = await fetch(src, { cf: { cacheTtl: 604800, cacheEverything: true } }).catch(() => null);
    if (!r || !r.ok) return new Response("", { status: 404 });
    return new Response(r.body, { headers: { "content-type": r.headers.get("content-type") || "image/webp", "cache-control": "public, max-age=604800" } });
  }

  // ---- sessions
  // per-session phone link (v19): a random token tied to this session and its owner; the phone must be signed in as the owner
  if ((m = path.match(/^session\/([\w-]+)\/phonelink$/)) && M === "POST") {
    const s = await mySess(m[1]); if (!s) return E("not found", 404); const ts = Math.floor(Date.now() / 1000);
    await run("create table if not exists joins(token text primary key, session_id text, user_id integer, created integer, exp integer)");
    if (body.action === "revoke") { await run("delete from joins where session_id = ? and user_id = ?", s.id, me.id); return J({ ok: true }); }
    await run("delete from joins where exp < ?", ts);
    let r = body.fresh ? null : await one("select token, exp from joins where session_id = ? and user_id = ? and exp > ? order by created desc limit 1", s.id, me.id, ts + 3600);
    if (!r) { if (body.fresh) await run("delete from joins where session_id = ? and user_id = ?", s.id, me.id); r = { token: rnd(32), exp: ts + 7 * 86400 }; await run("insert into joins(token, session_id, user_id, created, exp) values(?, ?, ?, ?, ?)", r.token, s.id, me.id, ts, r.exp); }
    return J({ ok: true, token: r.token, exp: r.exp, code: s.id.slice(-4) });
  }
  if (path === "join" && M === "POST") {
    const ts = Math.floor(Date.now() / 1000), tk = String(body.t || "");
    await run("create table if not exists joins(token text primary key, session_id text, user_id integer, created integer, exp integer)");
    const r = /^[0-9a-f]{32}$/.test(tk) ? await one("select * from joins where token = ?", tk) : null;
    if (!r || r.exp < ts) return E("This QR code is not valid any more. Show the session's QR code again.", 410, { reason: "invalid" });
    if (r.user_id !== me.id) return E("This QR code belongs to another account. Sign in with that account.", 403, { reason: "other" });
    const s = await mySess(r.session_id); if (!s) return E("That session was deleted.", 410, { reason: "gone" });
    await presence(s.id, body.dev, true);
    return J({ ok: true, session: s.id, code: s.id.slice(-4), open: s.status === "open" });
  }
  // t786/t787: phone presence. A phone that joined by the session QR has one phone_presence row (joined_at, last_seen = last ping);
  // rows older than a day are pruned on write. Also counted: an open live-camera link (pairs) and the newest phone photo (sphotos).
  if ((m = path.match(/^session\/([\w-]+)\/movephone$/)) && M === "POST") {   // t788: record a pending move of this user's connected phone(s) to this session; the phone picks it up on its next check-in
    const s = await mySess(m[1]); if (!s || s.status !== "open") return E("not found", 404); await presInit(); const t = Math.floor(Date.now() / 1000);
    const ph = await all("select session_id, device from phone_presence where user_id = ? and last_seen >= ? and session_id <> ?", me.id, t - 30, s.id); if (!ph.length) return E("No phone is connected right now.", 409);
    for (const p of ph) await env.ALPHA2_IMG.put(`mv/${me.id}/${p.device}`, s.id, { expirationTtl: 600 }); return J({ ok: true, phones: ph.length, from: [...new Set(ph.map(p => p.session_id))] }); }
  if ((m = path.match(/^session\/([\w-]+)\/presence$/))) {
    const s = await mySess(m[1]); if (!s) return E("not found", 404); const ts = Math.floor(Date.now() / 1000);
    if (M === "POST") { await presence(s.id, body.dev, false, !!body.leave); const out = { ok: true, now: ts };
      if (!body.leave && env.ALPHA2_IMG) { const d = String(body.dev || "").replace(/[^a-z0-9]/gi, "").slice(0, 16) || "nodev", k = `mv/${me.id}/${d}`, mv = await env.ALPHA2_IMG.get(k);   // t788: pending "Move phone here"
        if (mv && mv !== s.id) { const ns = await mySess(mv); await env.ALPHA2_IMG.delete(k); if (ns && ns.status === "open") { await presence(ns.id, d, true); await presence(s.id, d, false, true); out.move = { session: ns.id, name: ns.name || "Session " + ns.id.slice(-4) }; } } }
      return J(out); }
    await pairInit(); await sphInit();
    await presInit(); const r = await one("select count(*) n, max(joined_at) joined, max(last_seen) seen from phone_presence where session_id = ? and user_id = ?", s.id, me.id);
    const l = await one("select max(created) joined from pairs where session_id = ? and user_id = ? and claimed = 1 and ended = 0", s.id, me.id);
    const p = await one("select max(at) at from sphotos where sid = ? and uid = ? and src = 'phone' and deleted_at is null", s.id, me.id);
    const photo = p && p.at ? Math.floor(p.at / 1000) : null, joined = Math.max(r?.joined || 0, l?.joined || 0) || null;
    return J({ now: ts, phones: r?.n || 0, joined, seen: r?.seen || null, photo }); }
  // t782: the signed-in sorter's own screen layout (one small JSON object). Table user_layouts is created by Parts and Orders; until it exists -> 503 and the app keeps it in the browser.
  if (path === "layout" && (M === "GET" || M === "PUT" || M === "DELETE")) {
    const missing = e => /no such table/i.test(String(e && e.message || e)); try {
      try { await run("create table if not exists user_layouts(user_id INTEGER PRIMARY KEY, layout_json TEXT NOT NULL, updated_at TEXT NOT NULL)"); } catch (e) {}   // same definition as Parts and Orders' table (no-op)
      if (M === "DELETE") { await run("delete from user_layouts where user_id = ?", me.id); return J({ ok: true }); }
      if (M === "GET") { const r = await one("select layout_json, updated_at from user_layouts where user_id = ?", me.id); if (!r) return J({ layout: null, defaults: true }); let L = null; try { L = JSON.parse(r.layout_json); } catch (e) {} return L && typeof L === "object" ? J({ layout: L, updated_at: r.updated_at }) : J({ layout: null, defaults: true }); }   // t804: nothing saved yet -> 200 with defaults (was 404)
      const txt = await req.text(); if (txt.length > 4096) return E("layout too big", 413); let L; try { L = JSON.parse(txt); } catch (e) { return E("bad layout"); } if (L && L.layout) L = L.layout;
      if (!L || typeof L !== "object" || Array.isArray(L) || L.v !== 1) return E("bad layout"); const out = JSON.stringify(L); if (out.length > 4096) return E("layout too big", 413);
      await run("insert into user_layouts(user_id, layout_json, updated_at) values(?, ?, ?) on conflict(user_id) do update set layout_json = excluded.layout_json, updated_at = excluded.updated_at", me.id, out, now()); return J({ ok: true });
    } catch (e) { if (missing(e)) return M === "GET" ? J({ layout: null, defaults: true }) : E("layout storage not available yet", 503); throw e; } }
  if (path === "sessions" && M === "GET") { await sphInit(); await presInit(); return J({ now: Math.floor(Date.now() / 1000), sessions: await all(`select s.*, (select max(last_seen) from phone_presence where session_id = s.id and user_id = s.user_id) phone_seen, (select count(*) from lots where session_id = s.id and status = 'ok') lots, (select coalesce(sum(qty), 0) from lots where session_id = s.id and status = 'ok') pcs,
      (select count(*) from lots where session_id = s.id and status = 'check') checking, (select count(*) from sphotos where sid = s.id and uid = s.user_id and deleted_at is null) photos from sessions s where user_id = ? and deleted_at is null order by started desc limit 50`, me.id) }); }
  if (path === "sessions/deleted" && M === "GET") { await sphInit(); return J({ sessions: await all(`select s.*, (select count(*) from lots where session_id = s.id) lots, (select count(*) from sphotos where sid = s.id and uid = s.user_id) photos from sessions s where user_id = ? and deleted_at is not null and deleted_at > ? order by deleted_at desc limit 50`, me.id, new Date(Date.now() - 30 * 864e5).toISOString().replace("T", " ").slice(0, 19)) }); }
  if (path === "sessions" && M === "POST") {
    const d = new Date(), id = "S-" + d.toISOString().slice(2, 10).replace(/-/g, "") + "-" + Math.random().toString(36).slice(2, 6).toUpperCase();
    await run("insert into sessions(id, user_id, name, started, status) values(?, ?, ?, ?, 'open')", id, me.id, String(body.name || "").trim().slice(0, LIMIT.name) || null, now());
    return J({ ok: true, id });
  }
  if ((m = path.match(/^session\/([\w-]+)$/))) {
    const sa = await mySessAny(m[1]);
    if (sa && sa.deleted_at != null) {   // t776: only restore, or a hard purge limited to test-named sessions (test cleanup)
      if (body.action === "restore") { await run("update sessions set deleted_at = null where id = ?", sa.id); return J({ ok: true, restored: true }); }
      if (body.action !== "purge") return E("This session was deleted. You can restore it from Recently deleted.", 404, { reason: "gone", restorable: true });
    }
    if (sa && body.action === "purge") { if (!/^t\d+\w* test \(delete me\)( renamed)?$/.test(sa.name || "")) return E("Only test sessions can be removed for good.", 403);
      await sphInit(); let kv = 0; if (env.ALPHA2_IMG) { let cur; do { const l = await env.ALPHA2_IMG.list({ prefix: `photo/${me.id}/${sa.id}/`, cursor: cur }); for (const k of l.keys) { await env.ALPHA2_IMG.delete(k.name); kv++; } cur = l.list_complete ? null : l.cursor; } while (cur); }
      await run("create table if not exists joins(token text primary key, session_id text, user_id integer, created integer, exp integer)"); await run("delete from joins where session_id = ? and user_id = ?", sa.id, me.id);
      await sphInit(); await DB.batch([DB.prepare("delete from pboxes where sid = ? and uid = ?").bind(sa.id, me.id), DB.prepare("delete from sphotos where sid = ? and uid = ?").bind(sa.id, me.id), DB.prepare("delete from lots where session_id = ?").bind(sa.id), DB.prepare("delete from sessions where id = ?").bind(sa.id)]); return J({ ok: true, purged: true, photos: kv }); }
    const s = sa; if (!s) { const o = await one("select user_id from sessions where id = ?", String(m[1])); return o ? E("This session belongs to another account.", 403, { reason: "other" }) : E("Session not found.", 404, { reason: "gone" }); }
    if (M === "GET") { const ls = (await all("select * from lots where session_id = ? order by id", s.id)).map(lotOut); const drw = (await drwReady()) ? { ready: true, code: s.current_drawer_code || null, exported: await all("select drawer_code, max(exported_at) at, count(*) n from lots where session_id = ? and exported_at is not null group by lower(drawer_code)", s.id) } : { ready: false };
      return J({ s, drawer: drw, check: ls.filter(l => l.status === "check"), lots: ls.filter(l => l.status === "ok") }); }
    const a = body.action;
    if (a === "rename") { await run("update sessions set name = ? where id = ?", String(body.name || "").trim().slice(0, LIMIT.name) || null, s.id); return J({ ok: true }); }
    if (a === "drawer") { if (!(await drwReady())) return NO_DRW(); if (s.status !== "open") return E("This session is finished.", 409);   // t822: open (or rejoin) a drawer by its scanned code
      let code = cleanCode(body.code); if (!code) return E("Scan or type the drawer code."); let known = null;
      try { const k = await one("select drawer_code from drawer_codes where drawer_code = ? collate nocase limit 1", code); known = !!k; if (k) code = k.drawer_code; } catch (e) {}   // t823: the listed spelling wins
      const cab = cleanCode(body.cabinet), cabOk = !cab || code.toLowerCase().startsWith(cab.toLowerCase() + "-") || code.toLowerCase() === cab.toLowerCase();
      const cl = await lastClose(code);
      await run("update sessions set current_drawer_code = ? where id = ?", code, s.id);
      return J({ ok: true, code, known, cabinet_ok: cabOk, closed: cl ? { at: ctime(cl.closed_at), raw: cl.closed_at, mine: cl.closed_by === me.username } : null }); }
    if (a === "close_drawer") { if (!(await drwReady())) return NO_DRW(); const code = s.current_drawer_code; if (!code) return E("No drawer is open.", 409);
      const n = await one("select count(*) n from lots where session_id = ? and status = 'check' and lower(coalesce(drawer_code, ?)) = lower(?)", s.id, code, code);
      if (body.dry) return J({ ok: true, waiting: n.n });
      if (n.n && !body.force) return E(`${n.n} card${n.n === 1 ? " is" : "s are"} still waiting to be checked.`, 409, { waiting: n.n });
      await run("insert into drawer_closes(drawer_code, session_id, closed_by, closed_at) values(?, ?, ?, ?)", code, s.id, me.username, now());
      await run("update sessions set current_drawer_code = null where id = ?", s.id); return J({ ok: true, closed: code }); }
    if (a === "weigh") return E("Only staff can enter the scale weight.", 403, { reason: "staff_only" });   // t808-8: scale weight is staff-only (POST admin/weigh)
    if (a === "finish") { const n = await one("select count(*) n from lots where session_id = ? and status = 'check'", s.id);
      if (body.dry) return J({ ok: true, waiting: n.n });
      if (n.n && !body.force) return E(`${n.n} card${n.n === 1 ? " is" : "s are"} still waiting to be checked.`, 409, { waiting: n.n });
      if (n.n) await run("delete from lots where session_id = ? and status = 'check'", s.id);
      await run("update sessions set status = 'done', ended = ?, weighed_g = weighed_g where id = ?", now(), s.id)   /* t808-8: body.weighed_g ignored; staff only */; return J({ ok: true }); }
    if (a === "reopen") { await run("update sessions set status = 'open', ended = null where id = ?", s.id); return J({ ok: true }); }
    if (a === "delete") { try { await run("update sessions set deleted_at = ?, deleted_by_user = ?, deleted_by_device = ? where id = ?", now(), me.id, String(body.by || "").slice(0, 40) || null, s.id); } catch (e) { await run("update sessions set deleted_at = ? where id = ?", now(), s.id); } return J({ ok: true, soft: true }); }   // t776: soft delete only; restore within 30 days
    return E("unknown action");
  }
  // photo from the capture page (/alpha2/capture/): the square crop, stored in ALPHA2_IMG under photo/<user>/<session>/<name>
  async function payInit() { if (PAY_OK) return; await DB.batch([DB.prepare("create table if not exists pay_rates(uid integer primary key, rate_per_lb real not null, updated_at text, updated_by integer)"), DB.prepare("create table if not exists pay_admins(uid integer primary key)"), DB.prepare("create table if not exists part_weights(part text not null, color text, grams real not null, src text)"), DB.prepare("create unique index if not exists part_weights_pc on part_weights(part, coalesce(color, ''))")]); PAY_OK = true; }
  async function sphInit() { if (SPH_OK) return; await run("create table if not exists sphotos(seq integer primary key autoincrement, sid text, uid integer, name text unique, at integer, src text, by text, claim text, claimed_at integer, done integer default 0)"); await run("create index if not exists sphotos_sid on sphotos(sid, uid)"); try { await run("alter table sphotos add column deleted_at integer"); } catch (e) {} await run("create table if not exists pboxes(sid text, uid integer, name text, card integer, boxes text, hand text, at integer, primary key(name, card))"); SPH_OK = true; }
  if ((m = path.match(/^session\/([\w-]+)\/photo$/)) && M === "POST") {
    const s = await mySess(m[1]); if (!s) return E("session not found", 404);
    if (!env.ALPHA2_IMG) return E("photo storage not configured", 500);
    let bytes; if (body.bin) { bytes = body.bin; if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8 || bytes.length > LIMIT.image * 0.75) return E("bad image"); }   // v20: the phone's JPEG as sent, no re-encode
    else { const b64 = String(body.image || "").replace(/^data:image\/jpeg;base64,/, ""); if (!b64 || b64.length > LIMIT.image) return E("bad image"); bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); }
    const name = /^[A-Za-z0-9-]{1,32}(_[A-Za-z0-9-]{1,32})?_\d{8}-\d{6}(-[a-z0-9]{1,16})?\.jpg$/.test(String(body.name || "")) ? String(body.name) : `${s.id}_${now().replace(/[-:]/g, "").replace(" ", "-")}.jpg`;
    const key = `photo/${me.id}/${s.id}/${name}`;
    await env.ALPHA2_IMG.put(key, bytes, { metadata: { user: me.id, session: s.id, part: String(body.part || "").slice(0, 40), at: now() } });
    // v27 (t743u): every stored photo is also listed, so the session's other screens can show it. A photo the computer got over the phone link
    // (src "link") or took itself ("self") is already being processed there; the others wait for the first screen that claims them.
    await sphInit(); const src = String(body.src || req.headers.get("x-src") || "pc").slice(0, 8), by = String(body.by || req.headers.get("x-by") || "").slice(0, 24), own = src === "link" || src === "self";
    await run("insert or ignore into sphotos(sid, uid, name, at, src, by, claim, claimed_at, done) values(?, ?, ?, ?, ?, ?, ?, ?, ?)", s.id, me.id, name, Date.now(), src, by, own ? by || src : null, own ? Date.now() : null, own ? 1 : 0);
    if (s.current_drawer_code && (await drwReady())) await run("update sphotos set drawer_code = ? where name = ? and drawer_code is null", s.current_drawer_code, name);   // t822
    const row = await one("select seq from sphotos where name = ?", name);
    return J({ ok: true, name, key, seq: row?.seq });
  }
  if ((m = path.match(/^session\/([\w-]+)\/photos$/)) && M === "GET") {   // the session's photo list, oldest first (ETag: unchanged -> 304)
    const s = await mySess(m[1]); if (!s) return E("session not found", 404); await sphInit();
    const rows = await all("select seq, name, at, src, by, claim, claimed_at, done from sphotos where sid = ? and uid = ? and deleted_at is null order by seq", s.id, me.id), st = Date.now() - PH_LEASE;
    const tag = `"p${rows.length}-${rows.at(-1)?.seq || 0}-${rows.filter(r => r.claim).length}-${rows.filter(r => r.done).length}-${rows.filter(r => r.claim && !r.done && r.claimed_at < st).length}"`;   // t808-11: a claim going stale changes the tag, so screens notice and retry
    if ((req.headers.get("if-none-match") || "").replace(/^W\//, "") === tag) return new Response(null, { status: 304, headers: { ...HDR, etag: tag } });
    return J({ photos: rows }, 200, { etag: tag });
  }
  if ((m = path.match(/^session\/([\w-]+)\/photos\/(\d+)\.jpg$/)) && M === "GET") {
    const s = await mySess(m[1]); if (!s) return E("session not found", 404); await sphInit();
    const r = await one("select name from sphotos where seq = ? and sid = ? and uid = ?", +m[2], s.id, me.id); if (!r || !env.ALPHA2_IMG) return E("not found", 404);
    const b = await env.ALPHA2_IMG.get(`photo/${me.id}/${s.id}/${r.name}`, "arrayBuffer"); if (!b) return E("not found", 404);
    return new Response(b, { headers: { "content-type": "image/jpeg", "x-robots-tag": "noindex, nofollow", "cache-control": "private, max-age=86400" } });
  }
  // t765: delete one photo (soft: the row is marked, the stored image is kept); its boxes go with it
  if ((m = path.match(/^session\/([\w-]+)\/photos\/delete$/)) && M === "POST") {
    const s = await mySess(m[1]); if (!s) return E("session not found", 404); await sphInit(); if (s.status !== "open") return E("This session is finished. Reopen it to make changes.", 409);
    const n = String(body.name || ""), dev = String(body.by || "").slice(0, 40) || null, t0 = Date.now(); let r;
    // t808: who deleted it, when the test DB has those columns (else the plain soft delete)
    try { r = await run("update sphotos set deleted_at = ?, deleted_by_user = ?, deleted_by_device = ? where sid = ? and uid = ? and name = ? and deleted_at is null", t0, me.id, dev, s.id, me.id, n); }
    catch (e) { r = await run("update sphotos set deleted_at = ? where sid = ? and uid = ? and name = ? and deleted_at is null", t0, s.id, me.id, n); }
    // t808: the server takes the photo's cards with it (any device, also the leave-page beacon): one piece fewer per box, a card left at 0 goes
    let cards = 0, gone = 0; if (r.meta?.changes) { for (const b of await all("select card, boxes from pboxes where sid = ? and uid = ? and name = ?", s.id, me.id, n)) {
      const k = (JSON.parse(b.boxes || "[]") || []).length, l = await one("select id, qty from lots where id = ? and session_id = ?", b.card, s.id); if (!l || !k) continue;
      const others = (await all("select boxes from pboxes where sid = ? and uid = ? and card = ? and name <> ?", s.id, me.id, b.card, n)).reduce((a, x) => a + (JSON.parse(x.boxes || "[]") || []).length, 0), left = (+l.qty || 0) - k;
      cards++; if (left < 1 && !others) { await run("delete from lots where id = ?", l.id); gone++; } else await run("update lots set qty = ? where id = ?", Math.max(1, left), l.id); } }
    await run("delete from pboxes where sid = ? and uid = ? and name = ?", s.id, me.id, n); return J({ ok: true, deleted: r.meta?.changes || 0, cards, gone });
  }
  // t766: the boxes found on a photo, per card, kept with the session so every screen can show them (the phone may have found them)
  if ((m = path.match(/^session\/([\w-]+)\/boxes$/))) {
    const s = await mySess(m[1]); if (!s) return E("session not found", 404); await sphInit();
    if (M === "GET") return J({ boxes: (await all("select b.name, b.card, b.boxes, b.hand from pboxes b join sphotos p on p.name = b.name where b.sid = ? and b.uid = ? and p.deleted_at is null", s.id, me.id)).map(r => ({ name: r.name, card: r.card, boxes: JSON.parse(r.boxes || "[]"), hand: JSON.parse(r.hand || "[]") })) });
    if (M === "POST") { const recs = (Array.isArray(body.recs) ? body.recs : [body]).slice(0, 100);
      for (const x of recs) { const n = String(x.name || ""), c = +x.card | 0; if (!n || !c) continue; const bx = Array.isArray(x.boxes) ? x.boxes.slice(0, 200) : [], hd = Array.isArray(x.hand) ? x.hand.slice(0, 200) : [];
        if (!bx.length) await run("delete from pboxes where sid = ? and uid = ? and name = ? and card = ?", s.id, me.id, n, c);
        else await run("insert into pboxes(sid, uid, name, card, boxes, hand, at) values(?, ?, ?, ?, ?, ?, ?) on conflict(name, card) do update set boxes = excluded.boxes, hand = excluded.hand, at = excluded.at", s.id, me.id, n, c, JSON.stringify(bx), JSON.stringify(hd), Date.now()); }
      return J({ ok: true }); }
  }
  // t808-6: read-only weights for the app's estimate, same lookup as GET pay. GET weights?q=part~color,part~color (max 400)
  if (path === "weights" && M === "GET") { await payInit(); const q = String(url.searchParams.get("q") || "").split(",").filter(Boolean).slice(0, 400).map(x => { const i = x.lastIndexOf("~"); return i < 0 ? [x, null] : [x.slice(0, i), x.slice(i + 1) || null]; });
    if (!q.length) return J({ grams: {} }); const rows = await all(`select x.key k, ${GSQL("json_extract(x.value, '$[0]')", "json_extract(x.value, '$[1]')")} g from json_each(?) x`, JSON.stringify(q)); const out = {}; rows.forEach(r => { const [p, c] = q[r.k]; out[p + "~" + (c ?? "")] = r.g; }); return J({ grams: out }); }
  // t809-19: 6-month average used price per part+color from part_prices (read-only). No row / null avg6m_used = missing (null), never $0.
  // t811-21: only part+colors also listed in &log= are upserted (the app sends each once per session per part+color), so refreshes don't count.
  // Each missing part+color is remembered in missing_prices (same name format and upsert as missing_pictures: <part>_<color>, insert or hits+1/last_seen); rows only.
  if (path === "prices" && M === "GET") { const q = String(url.searchParams.get("q") || "").split(",").filter(Boolean).slice(0, 400).map(x => { const i = x.lastIndexOf("~"); return i < 0 ? [x, ""] : [x.slice(0, i), x.slice(i + 1)]; });
    if (!q.length) return J({ usd: {}, rate: VALUE_RATE }); const rows = await all("select x.key k, pp.avg6m_used u from json_each(?) x left join part_prices pp on pp.part_no = json_extract(x.value, '$[0]') and pp.color_id = cast(json_extract(x.value, '$[1]') as integer)", JSON.stringify(q));
    const LOG = new Set(String(url.searchParams.get("log") || "").split(",").filter(Boolean).slice(0, 400)), out = {}, miss = []; rows.forEach(r => { const [p, c] = q[r.k], u = r.u == null ? null : +r.u; out[p + "~" + c] = u > 0 ? u : null; if (!(u > 0) && /^[A-Za-z0-9.-]{1,40}$/.test(p) && /^\d{1,4}$/.test(c) && LOG.has(p + "~" + c)) miss.push(p + "_" + c); });
    if (miss.length) { const t = Math.floor(Date.now() / 1000), w = DB.batch(miss.map(n => DB.prepare("INSERT INTO missing_prices(name, first_seen, last_seen, hits) VALUES(?, ?, ?, 1) ON CONFLICT(name) DO UPDATE SET last_seen=excluded.last_seen, hits=hits+1, fetched_at=NULL").bind(n, t, t))).catch(() => {}); if (waitUntil) waitUntil(w); else await w; }
    return J({ usd: out, rate: VALUE_RATE }); }
  // t808-6: owner-only, read-only training export: only kept/adjusted/drawn boxes are positives; deleted finder boxes are negatives; dropped never appear
  if ((m = path.match(/^session\/([\w-]+)\/training$/)) && M === "GET") { const s = await mySess(m[1]); if (!s) return E("session not found", 404); await sphInit();
    const rows = await all("select b.name, b.boxes from pboxes b join sphotos p on p.name = b.name where b.sid = ? and b.uid = ? and b.card = -1 and p.deleted_at is null", s.id, me.id);
    const ready = sessReady(s);   // t808-10: a session's photos and boxes are training-ready only once the session is finished (status done); old per-photo "fully" flags are ignored
    return J({ ready, status: s.status, photos: rows.map(r => ({ name: r.name, ready, ...trainingBoxes(JSON.parse(r.boxes || "[]")) })) }); }
  if ((m = path.match(/^session\/([\w-]+)\/photos\/claim$/)) && M === "POST") {   // first screen to claim a photo processes it (exactly once); stale claims (lease 45 s without a heartbeat, not done) can be retaken
    const s = await mySess(m[1]); if (!s) return E("session not found", 404); await sphInit();
    const by = String(body.by || "").slice(0, 24) || "?", names = (Array.isArray(body.names) ? body.names : []).slice(0, 50).map(String), won = [], t = Date.now();
    for (const n of names) { if (body.done) { await run("update sphotos set done = 1 where sid = ? and uid = ? and name = ? and claim = ?", s.id, me.id, n, by); won.push(n); continue; }
      // t901: short lease + heartbeat. The screen finding parts renews its claim every 10 s (beat); a claim not renewed for PH_LEASE (45 s) is over and any screen
      // (this one after a refresh, another tab or device) may take it. A live claim is never taken, also not by another tab of the same device.
      if (body.beat) { const r = await run("update sphotos set claimed_at = ? where sid = ? and uid = ? and name = ? and claim = ? and done = 0", t, s.id, me.id, n, by); if (r.meta?.changes) won.push(n); continue; }
      const r = body.strict ? await run("update sphotos set claim = ?, claimed_at = ? where sid = ? and uid = ? and name = ? and done = 0 and (claim is null or claimed_at < ?)", by, t, s.id, me.id, n, t - PH_LEASE)
        : await run("update sphotos set claim = ?, claimed_at = ? where sid = ? and uid = ? and name = ? and (claim is null or (done = 0 and claimed_at < ?) or (claim = ? and done = 0 and claimed_at > ?))", by, t, s.id, me.id, n, t - PH_LEASE, by, t - 30000);   // own upload, claimed seconds ago
      if (r.meta?.changes) won.push(n); }
    return J({ ok: true, won });
  }
  // new cards from one photo (unrecognised crops never reach here; "?" rows are skipped anyway)
  if ((m = path.match(/^session\/([\w-]+)\/cards$/)) && M === "POST") {
    const s = await mySess(m[1]); if (!s || s.status !== "open") return E("session not open");
    const cards = (Array.isArray(body.cards) ? body.cards : []).slice(0, LIMIT.cards), ids = [], t = now(), DRWC = (await drwReady()) ? (s.current_drawer_code || "") : null;
    for (const c of cards) {
      if (!validPart(c.part)) { ids.push(null); continue; }
      const crop = typeof c.crop === "string" && c.crop.startsWith("data:image/") && c.crop.length < LIMIT.crop ? c.crop : null;
      const tw = DRWC ? await one("select id from lots where session_id = ? and status = 'check' and part = ? and color = ? and lower(coalesce(drawer_code, '')) = lower(?) order by id limit 1", s.id, String(c.part), +c.color || 0, DRWC) : await one("select id from lots where session_id = ? and status = 'check' and part = ? and color = ? order by id limit 1", s.id, String(c.part), +c.color || 0);   // t748: same part + color in this session = one card with a count
      if (tw) { await run("update lots set qty = min(999, qty + ?), crop = coalesce(crop, ?) where id = ?", Math.max(1, Math.min(999, +c.qty || 1)), crop, tw.id); ids.push(tw.id); continue; }
      const r = await DB.prepare("insert into lots(session_id, part, name, color, qty, confidence, alts, guesses, crop, status, created) values(?,?,?,?,?,?,?,?,?, 'check', ?) returning id")
        .bind(s.id, String(c.part), String(c.name || "").slice(0, 120), +c.color || 0, Math.max(1, Math.min(999, +c.qty || 1)), +c.confidence || 0,
          JSON.stringify((c.alts || []).slice(0, 4).map(a => ({ id: String(a.id).slice(0, 40), name: String(a.name || "").slice(0, 120), score: +a.score || 0 }))),
          JSON.stringify((c.color_guesses || []).slice(0, 5).map(Number).filter(Number.isFinite)), crop, t).first();
      if (DRWC != null) await run("update lots set drawer_code = ?, added_by = ? where id = ?", DRWC || null, me.username, r.id);   // t822
      ids.push(r.id); }
    return J({ ok: true, ids, added: ids.filter(Boolean).length });
  }
  // one card / lot: confirm (merges into the lot with the same part + color), edit qty / color / part, drop / delete
  if ((m = path.match(/^lot\/(\d+)$/)) && M === "POST") {
    const l = await one("select l.* from lots l join sessions s on s.id = l.session_id where l.id = ? and s.user_id = ?", +m[1], me.id); if (!l) return E("not found", 404);
    const s = await mySess(l.session_id); if (s.status !== "open") return E("This session is finished. Reopen it to make changes.", 409);
    const a = body.action;
    if (a === "edit") { const qty = body.qty != null ? Math.max(1, Math.min(9999, +body.qty | 0)) : l.qty, color = body.color != null ? +body.color | 0 : l.color;
      const part = body.part != null ? String(body.part) : l.part; if (!validPart(part)) return E("bad part number");
      const name = body.part != null ? String(body.name || "").slice(0, 120) : l.name;
      if (l.status === "ok" || (l.status === "check" && (part !== l.part || color !== l.color))) { const tw = await one(`select id, qty from lots where session_id = ? and status = ? and part = ? and color = ? and id <> ?${l.drawer_code !== undefined ? " and lower(coalesce(drawer_code, '')) = lower(coalesce(?, '')) and exported_at is null" : ""}`, l.session_id, l.status, part, color, l.id, ...(l.drawer_code !== undefined ? [l.drawer_code] : []));   // t748: a corrected card joins its group
        if (tw) { await DB.batch([DB.prepare("update lots set qty = qty + ? where id = ?").bind(qty, tw.id), DB.prepare("delete from lots where id = ?").bind(l.id)]); return J({ ok: true, merged_into: tw.id, id: tw.id, part, name, color, qty: tw.qty + qty }); } }
      await run("update lots set qty = ?, color = ?, part = ?, name = ? where id = ?", qty, color, part, name, l.id); return J({ ok: true, id: l.id, part, name, color, qty }); }
    if (a === "confirm" && (await drwReady())) { if (l.status !== "check") return E("already confirmed", 409); const qty = body.qty != null ? Math.max(1, +body.qty | 0) : l.qty;   // t822: lots belong to a drawer
      const dr = l.drawer_code || s.current_drawer_code; if (!dr) return E("Scan a drawer first.", 409, { reason: "no_drawer" });
      if (body.into) { const t = await one("select l.id, l.qty from lots l join sessions x on x.id = l.session_id where l.id = ? and x.user_id = ? and x.deleted_at is null and l.status = 'ok' and l.exported_at is null and l.part = ? and l.color = ? and lower(l.drawer_code) = lower(?)", +body.into | 0, me.id, l.part, l.color, dr);
        if (!t) return E("That lot can't take more parts now.", 409);
        await DB.batch([DB.prepare("update lots set qty = qty + ?, checked_at = ?, crop = coalesce(crop, ?) where id = ?").bind(qty, now(), l.crop, t.id), DB.prepare("delete from lots where id = ?").bind(l.id)]); return J({ ok: true, lot: t.id, merged: true, into: true }); }
      if (body.dupcheck && !body.decided) {   // Parts and Orders' tested query (staging/drawer_dup_check.sql); counted, never listed
        const rows = (await DB.prepare(DUP_SQL).bind(dr, l.part, +l.color | 0, l.session_id).all()).results || [], store = { n: 0, q: 0 }, seen = new Map();
        for (const r of rows) { if (r.grp === "bricqer_copy") { store.n++; store.q += +r.qty || 0; } else if (!seen.has(r.id)) seen.set(r.id, r); }
        const ids = [...seen.keys()], own = ids.length ? await all(`select l.id, l.exported_at, x.user_id, x.deleted_at, l.status from lots l join sessions x on x.id = l.session_id where l.id in (${ids.map(() => "?").join(",")})`, ...ids.map(Number)) : [];
        const sum = { open: { n: 0, q: 0 }, exported: { n: 0, q: 0 } }; let into = null;
        for (const o of own) { if (o.deleted_at != null || o.status !== "ok" || o.id === l.id) continue; const k = o.exported_at ? "exported" : "open"; sum[k].n++; sum[k].q += +seen.get(String(o.id)).qty || 0; if (k === "open" && o.user_id === me.id && !into) into = o.id; }
        if (store.n || sum.open.n || sum.exported.n) return J({ ok: false, dup: true, drawer: dr, store, open: sum.open, exported: sum.exported, into }, 409); }
      const tw = await one("select id from lots where session_id = ? and status = 'ok' and part = ? and color = ? and lower(drawer_code) = lower(?) and exported_at is null", l.session_id, l.part, l.color, dr);
      if (tw) { await DB.batch([DB.prepare("update lots set qty = qty + ?, checked_at = ?, crop = coalesce(crop, ?) where id = ?").bind(qty, now(), l.crop, tw.id), DB.prepare("delete from lots where id = ?").bind(l.id)]); return J({ ok: true, lot: tw.id, merged: true }); }
      await run("update lots set status = 'ok', qty = ?, checked_at = ?, drawer_code = ?, added_by = coalesce(added_by, ?) where id = ?", qty, now(), dr, me.username, l.id); return J({ ok: true, lot: l.id, merged: false }); }
    if (a === "confirm") { if (l.status !== "check") return E("already confirmed", 409); const qty = body.qty != null ? Math.max(1, +body.qty | 0) : l.qty;
      const tw = await one("select id from lots where session_id = ? and status = 'ok' and part = ? and color = ?", l.session_id, l.part, l.color);
      if (tw) { await DB.batch([DB.prepare("update lots set qty = qty + ?, checked_at = ?, crop = coalesce(crop, ?) where id = ?").bind(qty, now(), l.crop, tw.id), DB.prepare("delete from lots where id = ?").bind(l.id)]); return J({ ok: true, lot: tw.id, merged: true }); }
      await run("update lots set status = 'ok', qty = ?, checked_at = ? where id = ?", qty, now(), l.id); return J({ ok: true, lot: l.id, merged: false }); }
    if (a === "delete") { await run("delete from lots where id = ?", l.id);   // t808-6: Drop takes the card's boxes with it; the photo's box log keeps them as "dropped" (never trained on)
      if (body.drop) { try { await sphInit(); for (const r of await all("select name, boxes, hand from pboxes where sid = ? and uid = ? and card = ?", l.session_id, me.id, l.id)) { const bx = JSON.parse(r.boxes || "[]"), hd = JSON.parse(r.hand || "[]"), lg = await one("select boxes, hand from pboxes where name = ? and card = -1", r.name);
          if (lg) { const L = JSON.parse(lg.boxes || "[]"); bx.forEach((b, j) => { const e = L.find(x => x.card === l.id && JSON.stringify(x.b) === JSON.stringify(b)); if (e) { if (e.f !== "dropped") { e.was = e.f; e.f = "dropped"; e.train = false; } } else L.push({ b, card: l.id, f: "dropped", was: hd[j] ? "drawn" : "kept", train: false }); }); L.forEach(x => { if (x.card === l.id && x.f !== "dropped") { x.was = x.f; x.f = "dropped"; x.train = false; } }); await run("update pboxes set boxes = ?, at = ? where name = ? and card = -1", JSON.stringify(L), Date.now(), r.name); }
          await run("delete from pboxes where sid = ? and uid = ? and name = ? and card = ?", l.session_id, me.id, r.name, l.id); } } catch (e) {} }
      return J({ ok: true }); }
    return E("unknown action");
  }
  // ---- export: the verified lot list as a spreadsheet (CSV) or an inventory file (.bsx), weights estimated from the parts catalog
  if ((m = path.match(/^session\/([\w-]+)\/export\.(csv|bsx)$/)) && M === "GET") {
    const s = await mySess(m[1]); if (!s) return E("not found", 404);
    const dq = new URL(req.url).searchParams.get("drawer"), dOn = await drwReady();
    const ls = dOn ? await all(`select id, part, name, color, qty, drawer_code, exported_at from lots where session_id = ? and status = 'ok'${dq ? " and lower(drawer_code) = lower(?)" : ""} order by part, color`, ...(dq ? [s.id, dq] : [s.id])) : await all("select part, name, color, qty from lots where session_id = ? and status = 'ok' order by part, color", s.id), cn = await colorNames(env, req.url);
    if (dOn) { const nd = ls.filter(l => !l.drawer_code).length; if (nd) return E(`${nd} lot${nd === 1 ? " has" : "s have"} no drawer. Every exported row needs its drawer code.`, 409, { reason: "no_drawer" });   // t822: no blank Remarks
      const ids = ls.filter(l => !l.exported_at).map(l => l.id), t = new Date().toISOString(); for (let i = 0; i < ids.length; i += 50) { const c = ids.slice(i, i + 50); await run(`update lots set exported_at = ? where id in (${c.map(() => "?").join(",")})`, t, ...c); } }
    const fn = `${s.id}${s.name ? "-" + s.name.replace(/[^\w-]+/g, "_").slice(0, 30) : ""}`;
    if (m[2] === "bsx") return new Response(inventoryXml(lotsFromCards(ls), { colorName: id => cn[id] || "", comments: s.id }), { headers: { "content-type": "application/xml; charset=utf-8", "content-disposition": `attachment; filename="${fn}.bsx"`, "x-robots-tag": "noindex" } });
    const W = await weights(env, req.url), G_OZ = 28.349523125; let tot = 0, known = 0;
    let val = 0;
    const rows = [["part", "name", "color id", "color", "qty", "est. low weight each (oz)", "est. low weight (oz)", "used avg each ($)", "used avg total ($)", "few sales"]];
    if (dOn) rows[0].push("remarks (drawer)", "comments (session)");
    for (const l of dOn ? lotsFromCards(ls) : ls) { const g = W[l.part], pr = PRICES[`${l.part}|${l.color}`]; if (g) { tot += g * l.qty; known++; } if (pr) val += pr[0] * l.qty;
      rows.push([l.part, l.name, l.color, cn[l.color] || "", l.qty, g ? (g / G_OZ).toFixed(3) : "", g ? (g * l.qty / G_OZ).toFixed(2) : "", pr ? pr[0].toFixed(3) : "", pr ? (pr[0] * l.qty).toFixed(2) : "", pr && pr[1] ? "yes" : "", ...(dOn ? [l.remarks, s.id] : [])]); }
    if (dOn) { const dfn = `${s.id}${dq ? "-drawer-" + String(dq).replace(/[^\w-]+/g, "_").slice(0, 24) : ""}`;   // t904: drawer CSV = header + lot rows only (store import); session in the filename and the comments column. BOM kept: Excel reads UTF-8 names right only with it
      return new Response("\ufeff" + rows.map(r => r.map(csvCell).join(",")).join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${dfn}.csv"`, "x-robots-tag": "noindex" } }); }
    rows.push([], ["session", s.id], ["name", s.name || ""], ["started", ctime(s.started)], ["finished", ctime(s.ended)], ["lots", ls.length], ["pieces", ls.reduce((a, l) => a + l.qty, 0)],
      ["estimated (low) weight (lb, catalog x 0.85)", (tot / G_OZ / 16).toFixed(3)], ["lots without a catalog weight", ls.length - known], ["used avg total ($)", val.toFixed(2)], ["weighed - real (lb)", s.weighed_g ? (s.weighed_g / G_OZ / 16).toFixed(3) : ""]);
    return new Response("\ufeff" + rows.map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n", { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${fn}.csv"`, "x-robots-tag": "noindex" } });
  }
  return E("not found", 404);
}
// test mode (IDENTIFY_MOCK): a stable answer per crop, so tests never call the recognition service
function mockIdentify(b64) { let h = 0; for (let i = 0; i < b64.length; i += 97) h = (h * 31 + b64.charCodeAt(i)) >>> 0;
  const P = [["3001", "Brick 2 x 4"], ["3023", "Plate 1 x 2"], ["3024", "Plate 1 x 1"], ["3710", "Plate 1 x 4"], ["3069b", "Tile 1 x 2 with Groove"], ["3004", "Brick 1 x 2"]];
  if (h % 9 === 0) return [];   // some crops are not recognised
  const a = P[h % P.length], b = P[(h >> 3) % P.length], sc = 0.55 + (h % 40) / 100;
  return [{ id: a[0], name: a[1], score: sc, type: "part" }, ...(b[0] !== a[0] ? [{ id: b[0], name: b[1], score: sc - 0.15, type: "part" }] : [])]; }

// t808-6: THE training rule (same code as site/alpha2/js/training.js). Positives: kept, adjusted, drawn. Negatives: deleted finder boxes. Never: dropped (train:false).
function sessReady(s) { return !!s && s.status === "done"; }   // t808-10: same rule as site/alpha2/js/training.js
// t808-16: a turned box: "b" = its upright bounding box (older readers keep working), "rb" = the turned box itself ({ b: unrotated box, a: degrees around its centre })
function uprightBox(b, a) { const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, t = a * Math.PI / 180, c = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => [cx + (x - cx) * Math.cos(t) - (y - cy) * Math.sin(t), cy + (x - cx) * Math.sin(t) + (y - cy) * Math.cos(t)]), xs = c.map(p => p[0]), ys = c.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round); }
function trainingBoxes(log) { const pos = [], neg = []; for (const x of Array.isArray(log) ? log : []) { if (!x || x.train === false || x.f === "dropped") continue; if (x.f === "kept" || x.f === "adjusted" || x.f === "drawn") pos.push(x.a ? { b: uprightBox(x.b, x.a), f: x.f, card: x.card, rb: { b: x.b, a: x.a } } : { b: x.b, f: x.f, card: x.card }); else if (x.f === "deleted") neg.push({ b: x.b }); } return { positives: pos, negatives: neg }; }
