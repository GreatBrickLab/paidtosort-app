-- Paid to Sort Alpha 2: D1 schema (SQLite). Apply with:
--   npx wrangler d1 execute paidtosort --local  --file=schema.sql
--   npx wrangler d1 execute paidtosort --remote --file=schema.sql
-- Some helper tables (pairs, joins, phone_presence, user_layouts, pay_*, part_weights,
-- sphotos, pboxes, missing_pictures) are also created on demand by the API.
-- Reconstructed from the queries in functions/alpha2; open an issue if a column is missing.

create table if not exists users(
  id integer primary key autoincrement,
  username text unique not null collate nocase,
  display text,
  pw_hash text not null,            -- pbkdf2_sha256$<iter>$<salt>$<hash>, see lib/alpha2/auth.js
  token_ver integer not null default 0,
  failed integer not null default 0,
  locked_until text
);

create table if not exists sessions(
  id text primary key,
  user_id integer not null references users(id),
  name text,
  started text,
  ended text,
  status text not null default 'open',   -- open | done
  current_drawer_code text,
  weighed_g real, weighed_by integer, weighed_at text,
  deleted_at integer, deleted_by_user integer, deleted_by_device text
);

create table if not exists lots(
  id integer primary key autoincrement,
  session_id text not null references sessions(id),
  part text, name text, color text, qty integer not null default 1,
  confidence real, alts text, guesses text, crop text,
  status text not null default 'check',  -- check | ok
  created text, checked_at text,
  drawer_code text, added_by integer, exported_at text, remarks text
);
create index if not exists lots_session on lots(session_id);
create index if not exists lots_drawer on lots(drawer_code);

create table if not exists drawer_codes(drawer_code text primary key collate nocase, code text, cabinet text, well_formed integer default 0);
create table if not exists drawer_closes(id integer primary key autoincrement, drawer_code text, session_id text, closed_by integer, closed_at text, reopened_by integer, reopened_at text);

-- Optional catalog/price tables (empty is fine; the app falls back to site/alpha2/data/*)
create table if not exists color_map(bl_color_id integer primary key, name text);
create table if not exists color_popularity(color_id integer primary key, rank integer);
create table if not exists part_known_colors(part text, color_id integer, popularity integer, primary key(part, color_id));
create table if not exists part_prices(part_no text, color_id integer, avg6m_used real, primary key(part_no, color_id));
create table if not exists missing_prices(name text primary key, first_seen integer not null, last_seen integer not null, hits integer not null default 1, fetched_at integer);

-- Optional: a copy of your store's existing drawer inventory, used to warn about duplicates
create table if not exists bricqer_drawer_lots(lot_id text primary key, drawer_code text, part text, color text, condition text, qty integer, as_of text);
create table if not exists bricqer_copy_meta(source text primary key, as_of text);
