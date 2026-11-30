/**
 * Create schema if needed, then upsert hierarchy accounts.
 * Usage on server: cd /opt/finance && node scripts/upsert-users.js
 */
const { hashSync } = require("bcryptjs");
const Database = require("better-sqlite3");
const { nanoid } = require("nanoid");
const fs = require("fs");
const path = require("path");

const dataDir = path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "finance.db");

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.chmodSync(dataDir, 0o700);
}

const db = new Database(dbPath);

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    locale TEXT NOT NULL DEFAULT 'ru',
    created_at TEXT NOT NULL,
    last_online_at TEXT
  );

  CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    avatar_color TEXT NOT NULL DEFAULT '#5B8A7A',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    income REAL NOT NULL DEFAULT 0,
    expense REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'KGS',
    exchange_rate REAL NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT '',
    date TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_currencies (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    currency TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, currency)
  );
`);

const now = new Date().toISOString();
const hash = hashSync(process.env.UPSERT_PASSWORD || "554111107", 10);

function upsert(email, name, role) {
  email = email.toLowerCase().trim();
  const row = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (row) {
    db.prepare(
      "UPDATE users SET password_hash = ?, role = ?, name = ? WHERE id = ?"
    ).run(hash, role, name, row.id);
    return { email, role, action: "updated" };
  }
  const id = nanoid();
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, locale, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, name, email, hash, role, "ru", now);
  for (const c of ["Зарплата", "Еда", "Транспорт", "Прочее"]) {
    db.prepare(
      "INSERT INTO categories (id, user_id, name, created_at) VALUES (?, ?, ?, ?)"
    ).run(nanoid(), id, c, now);
  }
  return { email, role, action: "created" };
}

let adminEmail = "admin@finance.arix.vu";
try {
  const env = fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
  const m = env.match(/^ADMIN_EMAIL=(.*)$/m);
  if (m) adminEmail = m[1].trim();
} catch {
  /* ignore */
}

// Migrate old mid-level email if present
const oldMid = db
  .prepare("SELECT id FROM users WHERE email = ?")
  .get("996554665555@finance.arix.vu");
if (oldMid) {
  const clash = db.prepare("SELECT id FROM users WHERE email = ?").get("555@finance.arix.vu");
  if (!clash) {
    db.prepare("UPDATE users SET email = ? WHERE id = ?").run(
      "555@finance.arix.vu",
      oldMid.id
    );
  }
}

const result = {
  dbPath,
  superadmin: upsert(adminEmail, "Admin", "superadmin"),
  admin: upsert("555@finance.arix.vu", "Shakir", "admin"),
  manager: upsert("107@finance.app", "107", "manager"),
  users: db.prepare("SELECT email, role FROM users ORDER BY created_at").all(),
};
console.log(JSON.stringify(result, null, 2));
db.close();
