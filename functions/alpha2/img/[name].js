// Colored part pictures (<part>_<color>.webp) from the ALPHA2_IMG KV namespace (key img/<name>), edge-cached; a missing picture answers 204 (no console 404) and the app falls back.
const OK = /^[A-Za-z0-9.-]{1,40}_\d{1,4}\.webp$/;
export async function onRequestGet({ request, params, env, waitUntil }) {
  const name = String(params.name || "");
  if (!OK.test(name) || !env.ALPHA2_IMG) return new Response("not found", { status: 404, headers: { "cache-control": "public, max-age=30", "x-robots-tag": "noindex" } });
  const cache = caches.default, key = new Request(new URL(request.url).origin + "/alpha2/img/" + name);
  const hit = await cache.match(key); if (hit) return hit;
  const o = await env.ALPHA2_IMG.get("img/" + name, { type: "arrayBuffer", cacheTtl: 30 });
  if (!o) { if (env.ALPHA2_DB) waitUntil(missing(env.ALPHA2_DB, name.slice(0, -5)).catch(() => {})); return new Response(null, { status: 204, headers: { "cache-control": "public, max-age=30", "x-robots-tag": "noindex" } }); }
  const r = new Response(o, { headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable", "x-robots-tag": "noindex" } });
  waitUntil(cache.put(key, r.clone())); return r;
}
// t788: remember missing pictures (<part>_<color>, valid names only) so they can be fetched later; written after the 404 is sent.
let MP_OK = false;
async function missing(db, name) { const t = Math.floor(Date.now() / 1000);
  if (!MP_OK) { await db.batch([db.prepare("CREATE TABLE IF NOT EXISTS missing_pictures(name TEXT PRIMARY KEY, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 1, fetched_at INTEGER)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_missing_pictures_open ON missing_pictures(fetched_at, hits)")]); MP_OK = true; }
  await db.prepare("INSERT INTO missing_pictures(name, first_seen, last_seen, hits) VALUES(?, ?, ?, 1) ON CONFLICT(name) DO UPDATE SET last_seen=excluded.last_seen, hits=hits+1, fetched_at=NULL").bind(name, t, t).run(); }
