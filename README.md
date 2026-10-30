# Paid to Sort

Paid to Sort is a web app for LEGO® resellers that helps sort bulk lots into drawers. A sorter takes a photo of a part with a phone camera (or a webcam), the app identifies the part and color, the sorter confirms it, and the app records which drawer the lot goes in. Finished sessions can be exported as drawer CSVs or BrickStore (.bsx) inventory files for your store.

**Status: alpha, under active development.** Expect rough edges and breaking changes.

Great Brick Lab gives Paid to Sort away free for shops to host themselves. **Great Brick Lab does not host it for other shops** and offers no hosted service or support contract.

## Features (alpha 2)
- Phone or webcam capture, including linking a phone to a computer by QR code
- Part and color identification through an external recognition API, with manual correction
- Bulk-to-drawer sorting sessions, drawer codes, open and closed drawers
- Weight-based estimates and optional per-sorter pay tracking
- Export to CSV and BrickStore XML (.bsx)

## Stack
- Front end: plain HTML, CSS, and JavaScript (no framework, no build step) in `site/alpha2/`
- Back end: Cloudflare Pages Functions in JavaScript (`functions/alpha2/`, `lib/alpha2/`)
- Storage: Cloudflare D1 (SQLite) for users, sessions, and lots; Cloudflare KV for photos and part pictures
- Python only for optional helper scripts (`scripts/`)

## Run it yourself (free Cloudflare account)
Requirements: Node.js 18+ and a free Cloudflare account.

```sh
git clone https://github.com/GreatBrickLab/paidtosort-app.git
cd paidtosort-app
npx wrangler login

# 1. Create the database and KV namespace
npx wrangler d1 create paidtosort
npx wrangler kv namespace create ALPHA2_IMG

# 2. Configure
cp wrangler.toml.example wrangler.toml    # paste the database_id and KV id printed above
cp .dev.vars.example .dev.vars            # set ALPHA2_SECRET to a long random string

# 3. Schema and a first user
npx wrangler d1 execute paidtosort --local --file=schema.sql
node scripts/create_user.mjs myname 'a-strong-password' > user.sql
npx wrangler d1 execute paidtosort --local --file=user.sql && rm user.sql

# 4. Run locally, then open http://localhost:8788/alpha2/
npx wrangler pages dev
```

`IDENTIFY_MOCK=1` in `.dev.vars` returns fake identification results so you can try the flow without calling the recognition service.

### Deploy
```sh
npx wrangler d1 execute paidtosort --remote --file=schema.sql
npx wrangler pages project create paidtosort
npx wrangler pages secret put ALPHA2_SECRET --project-name=paidtosort
npx wrangler pages deploy site --project-name=paidtosort
```
Create remote users the same way with `--remote`. `PAY_IMPORT_KEY` is optional; set it only if you want the bulk import endpoints (`/alpha2/api/import/*`).

## Bring your own catalog
This repository ships **no real part catalog, color list, prices, weights, part pictures, or 3D models**. Those usually come from third-party databases with their own terms, so each shop must supply its own data that it has the right to use. The files below hold a tiny, clearly fake sample (`demo1`, `demo2`, `demo3`) so you can see the shape:

| File | Contents |
| --- | --- |
| `site/alpha2/data/palette.json` | Colors: `[{id, name, rgb, trans, lab}]` |
| `site/alpha2/data/pc/<abc>.json` | Part catalog shards keyed by the first 3 characters of the part number: `{"<part>": ["<name>", [colorIds]]}` |
| `site/alpha2/data/weights.json` | Grams per piece: `{"<part>": grams}` (also loadable into D1 with `scripts/import_weights.py`) |
| `site/alpha2/data/mold-variants.json` | Look-alike mold variants to offer as alternatives |
| `lib/alpha2/prices.js` | `{"<part>|<colorId>": [avgUsedPrice, thinSales]}` (or fill the D1 `part_prices` table) |
| `site/alpha2/3d/index.json` + `<part>_<color>.glb` | Optional 3D models |
| KV `ALPHA2_IMG`, key `img/<part>_<color>.webp` | Optional part pictures served by `/alpha2/img/` |

Part identification calls an external recognition API (see `functions/alpha2/api/[[path]].js`); check that service's terms before using it in production.

## License
GNU Affero General Public License v3.0 (AGPL-3.0). See [LICENSE](LICENSE). If you run a modified version for others over a network, you must offer them its source. Bundled third-party libraries keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Contributing and security
See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md).

## Trademark
LEGO® is a trademark of the LEGO Group, which does not sponsor, authorize, or endorse this project. Paid to Sort is not affiliated with or endorsed by the LEGO Group. BrickLink and BrickStore are named only to describe file compatibility.
