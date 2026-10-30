// Prints an INSERT for a new user with a PBKDF2 hash compatible with lib/alpha2/auth.js.
// Usage: node scripts/create_user.mjs <username> <password> > user.sql
//        npx wrangler d1 execute paidtosort --local --file=user.sql
import { hashPw } from "../lib/alpha2/auth.js";
const [u, p] = process.argv.slice(2);
if (!u || !p) { console.error("usage: node scripts/create_user.mjs <username> <password>"); process.exit(1); }
const q = s => "'" + String(s).replace(/'/g, "''") + "'";
console.log(`insert into users(username, display, pw_hash) values(${q(u.toLowerCase())}, ${q(u)}, ${q(await hashPw(p))});`);
