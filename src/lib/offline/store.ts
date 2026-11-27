import type {
  CategoryItem,
  PersonItem,
  RatesResponse,
  TxItem,
} from "@/lib/types";
import {
  idbClear,
  idbDelete,
  idbGet,
  idbGetAll,
  idbPut,
  openDb,
} from "./idb";

const DB_NAME = "finance-offline-v1";
const DB_VERSION = 1;

export type OutboxOp = {
  id: string;
  method: "POST" | "PATCH" | "DELETE";
  url: string;
  body?: unknown;
  entity: "transaction" | "person" | "currency" | "category";
  entityId: string;
  createdAt: string;
  attempts: number;
};

export type WeatherCache = {
  cityId: string;
  temp: number;
  code: number;
  kind: string;
  isDay: boolean;
  icon: string;
  names: Record<string, string>;
  forecast?: {
    date: string;
    tempMax: number;
    tempMin: number;
    code: number;
    kind: string;
    icon: string;
  }[];
  fetchedAt: string;
};

export type CurrencyRow = {
  id: string;
  currency: string;
  createdAt: string;
};

type Meta = {
  userId: string | null;
  lastFullSyncAt: string | null;
};

let dbPromise: Promise<IDBDatabase> | null = null;

function getDb() {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("no_idb"));
  }
  if (!dbPromise) {
    dbPromise = openDb(DB_NAME, DB_VERSION, (db) => {
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta");
      }
      if (!db.objectStoreNames.contains("transactions")) {
        db.createObjectStore("transactions", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("people")) {
        db.createObjectStore("people", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("currencies")) {
        db.createObjectStore("currencies", { keyPath: "currency" });
      }
      if (!db.objectStoreNames.contains("categories")) {
        db.createObjectStore("categories", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("outbox")) {
        db.createObjectStore("outbox", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("kv")) {
        db.createObjectStore("kv");
      }
    });
  }
  return dbPromise;
}

async function getMeta(): Promise<Meta> {
  const db = await getDb();
  return (
    (await idbGet<Meta>(db, "meta", "main")) || {
      userId: null,
      lastFullSyncAt: null,
    }
  );
}

async function setMeta(patch: Partial<Meta>) {
  const db = await getDb();
  const prev = await getMeta();
  await idbPut(db, "meta", { ...prev, ...patch }, "main");
}

export async function ensureOfflineUser(userId: string) {
  const meta = await getMeta();
  if (meta.userId && meta.userId !== userId) {
    await clearAllOfflineData();
  }
  await setMeta({ userId });
}

export async function clearAllOfflineData() {
  const db = await getDb();
  await Promise.all([
    idbClear(db, "transactions"),
    idbClear(db, "people"),
    idbClear(db, "currencies"),
    idbClear(db, "categories"),
    idbClear(db, "outbox"),
    idbClear(db, "kv"),
  ]);
  await idbPut(db, "meta", { userId: null, lastFullSyncAt: null }, "main");
}

export async function upsertTransactions(items: TxItem[]) {
  if (!items.length) return;
  const db = await getDb();
  const tx = db.transaction("transactions", "readwrite");
  const store = tx.objectStore("transactions");
  for (const item of items) store.put(item);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("upsert_tx"));
  });
}

/** Full replace — used after online snapshot so deleted remote rows disappear locally. */
export async function replaceTransactions(items: TxItem[]) {
  const db = await getDb();
  await idbClear(db, "transactions");
  if (!items.length) return;
  const tx = db.transaction("transactions", "readwrite");
  const store = tx.objectStore("transactions");
  for (const item of items) store.put(item);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("replace_tx"));
  });
}

export async function putTransaction(item: TxItem) {
  const db = await getDb();
  await idbPut(db, "transactions", item);
}

export async function getTransaction(id: string) {
  const db = await getDb();
  return idbGet<TxItem>(db, "transactions", id);
}

export async function deleteTransactionLocal(id: string) {
  const db = await getDb();
  await idbDelete(db, "transactions", id);
}

export async function getAllTransactions() {
  const db = await getDb();
  return idbGetAll<TxItem>(db, "transactions");
}

export async function replacePeople(items: PersonItem[]) {
  const db = await getDb();
  await idbClear(db, "people");
  const tx = db.transaction("people", "readwrite");
  for (const item of items) tx.objectStore("people").put(item);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("replace_people"));
  });
}

export async function putPerson(item: PersonItem) {
  const db = await getDb();
  await idbPut(db, "people", item);
}

export async function deletePersonLocal(id: string) {
  const db = await getDb();
  await idbDelete(db, "people", id);
}

export async function getAllPeople() {
  const db = await getDb();
  return idbGetAll<PersonItem>(db, "people");
}

export async function replaceCurrencies(items: CurrencyRow[]) {
  const db = await getDb();
  await idbClear(db, "currencies");
  const tx = db.transaction("currencies", "readwrite");
  for (const item of items) tx.objectStore("currencies").put(item);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("replace_currencies"));
  });
}

export async function putCurrency(item: CurrencyRow) {
  const db = await getDb();
  await idbPut(db, "currencies", item);
}

export async function deleteCurrencyLocal(currency: string) {
  const db = await getDb();
  await idbDelete(db, "currencies", currency.toUpperCase());
}

export async function getAllCurrencies() {
  const db = await getDb();
  return idbGetAll<CurrencyRow>(db, "currencies");
}

export async function replaceCategories(items: CategoryItem[]) {
  const db = await getDb();
  await idbClear(db, "categories");
  const tx = db.transaction("categories", "readwrite");
  for (const item of items) tx.objectStore("categories").put(item);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("replace_categories"));
  });
}

export async function getAllCategories() {
  const db = await getDb();
  return idbGetAll<CategoryItem>(db, "categories");
}

export async function saveRates(rates: RatesResponse) {
  const db = await getDb();
  await idbPut(db, "kv", { value: rates, savedAt: Date.now() }, "rates");
}

export async function loadRates(): Promise<RatesResponse | null> {
  const db = await getDb();
  const row = await idbGet<{ value: RatesResponse }>(db, "kv", "rates");
  return row?.value || null;
}

export async function saveWeather(payload: WeatherCache) {
  const db = await getDb();
  await idbPut(db, "kv", { value: payload }, `weather:${payload.cityId}`);
  await idbPut(db, "kv", { value: payload }, "weather:last");
}

export async function loadWeather(
  cityId?: string
): Promise<WeatherCache | null> {
  const db = await getDb();
  if (cityId) {
    const row = await idbGet<{ value: WeatherCache }>(
      db,
      "kv",
      `weather:${cityId}`
    );
    if (row?.value) return row.value;
  }
  const last = await idbGet<{ value: WeatherCache }>(db, "kv", "weather:last");
  return last?.value || null;
}

export async function enqueueOutbox(
  op: Omit<OutboxOp, "attempts" | "createdAt"> & {
    attempts?: number;
    createdAt?: string;
  }
) {
  const db = await getDb();
  const full: OutboxOp = {
    ...op,
    attempts: op.attempts ?? 0,
    createdAt: op.createdAt || new Date().toISOString(),
  };
  await idbPut(db, "outbox", full);
  window.dispatchEvent(new Event("finance-outbox"));
  return full;
}

export async function listOutbox() {
  const db = await getDb();
  const items = await idbGetAll<OutboxOp>(db, "outbox");
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeOutbox(id: string) {
  const db = await getDb();
  await idbDelete(db, "outbox", id);
  window.dispatchEvent(new Event("finance-outbox"));
}

export async function updateOutbox(op: OutboxOp) {
  const db = await getDb();
  await idbPut(db, "outbox", op);
}

export async function outboxCount() {
  const items = await listOutbox();
  return items.length;
}

export async function markFullSync() {
  await setMeta({ lastFullSyncAt: new Date().toISOString() });
}

export async function getLastFullSyncAt() {
  const meta = await getMeta();
  return meta.lastFullSyncAt;
}

export function isOnline() {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine;
}
