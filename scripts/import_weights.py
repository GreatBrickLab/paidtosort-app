#!/usr/bin/env python3
"""t780: load part weights (grams per piece) into the D1 table part_weights.
Source: Parts and Orders' part_weights.csv (part_id, name, category, weight_g, has_weight, alternate_ids). Read-only; never modified.
Rows: one per part_id with src='part'; then one per alternate id with src='alt' (skipped if that id is already a real part).
has_weight=0 parts are left out, so cards for them count as 'without weight'. No color dimension (color stays NULL).
Usage: import_weights.py CSV OUT.sql             write SQL (for wrangler d1 execute --file)
       import_weights.py CSV --post BASE_URL      send in batches of 500 to BASE_URL/alpha2/api/import/weights
                                                  (needs the PAY_IMPORT_KEY secret in ~/.cloudflare/pts_import_key; the preview only)
"""
import csv, re, sys
src, out = sys.argv[1], sys.argv[2]
q = lambda s: "'" + s.replace("'", "''") + "'"
prim, alt = {}, {}
for r in csv.DictReader(open(src, newline="", encoding="utf-8")):
    if r["has_weight"] != "1": continue
    try: g = float(r["weight_g"])
    except ValueError: continue
    if g <= 0: continue
    prim[r["part_id"].strip()] = g
    for a in re.split(r"[,\s]+", r["alternate_ids"] or ""):
        if a: alt.setdefault(a, g)
rows = [(p, g, "part") for p, g in prim.items()] + [(a, g, "alt") for a, g in alt.items() if a not in prim]
if out == "--post":
    import json, os, time, urllib.request
    base, key = sys.argv[3].rstrip("/"), open(os.path.expanduser("~/.cloudflare/pts_import_key")).read().strip()
    for i in range(0, len(rows), 500):
        req = urllib.request.Request(base + "/alpha2/api/import/weights", data=json.dumps({"reset": i == 0, "rows": rows[i:i+500]}).encode(),
                                     headers={"content-type": "application/json", "x-import-key": key, "user-agent": "pts-import"})
        for t in range(4):
            try: res = json.load(urllib.request.urlopen(req, timeout=60)); break
            except Exception as e:
                if t == 3: raise
                time.sleep(2 + 3 * t)
        if i // 500 % 20 == 0: print(i + len(rows[i:i+500]), "sent, table has", res["total"], flush=True)
    print("done:", res["total"], "rows in part_weights"); sys.exit()
B = 400   # modest batches
with open(out, "w") as f:
    f.write("create table if not exists part_weights(part text not null, color text, grams real not null, src text);\n")
    f.write("create unique index if not exists part_weights_pc on part_weights(part, coalesce(color, ''));\ndelete from part_weights;\n")
    for i in range(0, len(rows), B):
        f.write("insert into part_weights(part, color, grams, src) values " + ",".join(f"({q(p)},NULL,{g},{q(s)})" for p, g, s in rows[i:i+B]) + " on conflict do nothing;\n")
print(f"{len(prim)} parts, {len(rows)-len(prim)} alternate ids, {len(rows)} rows -> {out}")
