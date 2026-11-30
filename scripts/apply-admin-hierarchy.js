/**
 * Set admin hierarchy and rename mid-level login.
 * Usage: cd /opt/finance && node scripts/apply-admin-hierarchy.js
 *
 * Levels:
 *   admin@finance.arix.vu              → superadmin (sees all)
 *   555@finance.arix.vu (was 996…)     → admin      (sees manager + users)
 *   107@finance.app                    → manager    (sees users)
 *   everyone else                      → user
 */
const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(path.join(process.cwd(), "data", "finance.db"));

const OLD_MID = "996554665555@finance.arix.vu";
const NEW_MID = "555@finance.arix.vu";

const mid = db.prepare("SELECT id, email FROM users WHERE email IN (?, ?)").all(OLD_MID, NEW_MID);
if (mid.length > 1) {
  console.error("Both old and new mid emails exist — resolve manually", mid);
  process.exit(1);
}

if (mid[0] && mid[0].email === OLD_MID) {
  const clash = db.prepare("SELECT id FROM users WHERE email = ?").get(NEW_MID);
  if (clash) {
    console.error("Target email already taken:", NEW_MID);
    process.exit(1);
  }
  db.prepare("UPDATE users SET email = ? WHERE id = ?").run(NEW_MID, mid[0].id);
  console.log("renamed", OLD_MID, "→", NEW_MID);
}

const updates = [
  ["admin@finance.arix.vu", "superadmin"],
  [NEW_MID, "admin"],
  ["107@finance.app", "manager"],
];

for (const [email, role] of updates) {
  const row = db.prepare("SELECT id, email, role FROM users WHERE email = ?").get(email);
  if (!row) {
    console.warn("missing user", email);
    continue;
  }
  db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, row.id);
  console.log("role", email, row.role, "→", role);
}

console.log(
  JSON.stringify(
    db.prepare("SELECT name, email, role FROM users ORDER BY created_at").all(),
    null,
    2
  )
);
db.close();
