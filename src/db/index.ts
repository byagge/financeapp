import Database from "better-sqlite3";
import { hashSync } from "bcryptjs";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "fs";
import path from "path";
import { nanoid } from "nanoid";
import * as schema from "./schema";
import { encryptField, isEncrypted } from "@/lib/security/crypto";

const dataDir = path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "finance.db");

type AppDb = ReturnType<typeof drizzle<typeof schema>>;

type GlobalDb = {
  sqlite?: Database.Database;
  drizzle?: AppDb;
  migrated?: boolean;
  encryptedFields?: boolean;
};

const globalForDb = globalThis as unknown as GlobalDb;

function isBuildPhase() {
  return process.env.NEXT_PHASE === "phase-production-build";
}

function columnExists(sqlite: Database.Database, table: string, column: string) {
  const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return cols.some((c) => c.name === column);
}

function ensureSchema(sqlite: Database.Database) {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      locale TEXT NOT NULL DEFAULT 'ru',
      created_at TEXT NOT NULL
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

    CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_people_user ON people(user_id);
    CREATE INDEX IF NOT EXISTS idx_categories_user ON categories(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_currencies_user ON user_currencies(user_id);
  `);

  if (!columnExists(sqlite, "users", "role")) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'`);
  }
  if (!columnExists(sqlite, "transactions", "currency")) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN currency TEXT NOT NULL DEFAULT 'KGS'`);
  }
  if (!columnExists(sqlite, "transactions", "exchange_rate")) {
    sqlite.exec(
      `ALTER TABLE transactions ADD COLUMN exchange_rate REAL NOT NULL DEFAULT 1`
    );
  }
  if (!columnExists(sqlite, "users", "last_online_at")) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN last_online_at TEXT`);
  }
  if (!columnExists(sqlite, "users", "session_version")) {
    sqlite.exec(
      `ALTER TABLE users ADD COLUMN session_version TEXT NOT NULL DEFAULT '1'`
    );
  }

  if (!isBuildPhase() && !globalForDb.encryptedFields) {
    migrateEncryptedFields(sqlite);
    globalForDb.encryptedFields = true;
  }

  if (!isBuildPhase() && !globalForDb.migrated) {
    ensureAdmin(sqlite);
    globalForDb.migrated = true;
  }
}

function migrateEncryptedFields(sqlite: Database.Database) {
  const keyReady = Boolean(process.env.DATA_ENCRYPTION_KEY || process.env.AUTH_SECRET);
  if (!keyReady) return;

  const users = sqlite.prepare(`SELECT id, name FROM users`).all() as {
    id: string;
    name: string;
  }[];
  const updUser = sqlite.prepare(`UPDATE users SET name = ? WHERE id = ?`);
  for (const row of users) {
    if (!isEncrypted(row.name)) updUser.run(encryptField(row.name), row.id);
  }

  const people = sqlite.prepare(`SELECT id, name FROM people`).all() as {
    id: string;
    name: string;
  }[];
  const updPerson = sqlite.prepare(`UPDATE people SET name = ? WHERE id = ?`);
  for (const row of people) {
    if (!isEncrypted(row.name)) updPerson.run(encryptField(row.name), row.id);
  }

  const cats = sqlite.prepare(`SELECT id, name FROM categories`).all() as {
    id: string;
    name: string;
  }[];
  const updCat = sqlite.prepare(`UPDATE categories SET name = ? WHERE id = ?`);
  for (const row of cats) {
    if (!isEncrypted(row.name)) updCat.run(encryptField(row.name), row.id);
  }

  const txs = sqlite.prepare(`SELECT id, name, note FROM transactions`).all() as {
    id: string;
    name: string;
    note: string;
  }[];
  const updTx = sqlite.prepare(
    `UPDATE transactions SET name = ?, note = ? WHERE id = ?`
  );
  for (const row of txs) {
    const name = isEncrypted(row.name) ? row.name : encryptField(row.name);
    const note = isEncrypted(row.note) ? row.note : encryptField(row.note || "");
    if (name !== row.name || note !== row.note) updTx.run(name, note, row.id);
  }
}

function ensureAdmin(sqlite: Database.Database) {
  const email = (process.env.ADMIN_EMAIL || "admin@finance.local").toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || "admin1234";
  const name = process.env.ADMIN_NAME || "Admin";

  const existing = sqlite
    .prepare(`SELECT id, role FROM users WHERE email = ?`)
    .get(email) as { id: string; role: string } | undefined;

  if (existing) {
    if (existing.role !== "superadmin") {
      sqlite
        .prepare(`UPDATE users SET role = 'superadmin' WHERE id = ?`)
        .run(existing.id);
    }
    return;
  }

  const admin = sqlite
    .prepare(
      `SELECT id FROM users WHERE role IN ('superadmin', 'admin', 'manager') LIMIT 1`
    )
    .get() as { id: string } | undefined;
  if (admin) return;

  try {
    sqlite
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, role, locale, created_at)
         VALUES (?, ?, ?, ?, 'superadmin', 'ru', ?)`
      )
      .run(nanoid(), encryptField(name), email, hashSync(password, 12), new Date().toISOString());
  } catch (err) {
    // Parallel Next.js build workers may race on first insert.
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
    if (code.includes("CONSTRAINT") || String(err).includes("UNIQUE")) return;
    throw err;
  }
}

function createConnection() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const sqlite = new Database(dbPath, { timeout: 15000 });
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 15000");
  ensureSchema(sqlite);
  return sqlite;
}

function getSqlite() {
  if (!globalForDb.sqlite) {
    globalForDb.sqlite = createConnection();
  } else {
    ensureSchema(globalForDb.sqlite);
  }
  return globalForDb.sqlite;
}

function getDb(): AppDb {
  if (!globalForDb.drizzle) {
    globalForDb.drizzle = drizzle(getSqlite(), { schema });
  }
  return globalForDb.drizzle;
}

/** Lazy DB: avoid opening SQLite while Next.js build workers collect page data. */
export const db: AppDb = new Proxy({} as AppDb, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance as object, prop, receiver);
    return typeof value === "function"
      ? (value as (...args: unknown[]) => unknown).bind(instance)
      : value;
  },
});
