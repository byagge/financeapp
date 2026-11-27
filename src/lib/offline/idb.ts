/** Minimal promisified IndexedDB helpers (no extra deps). */

export function openDb(
  name: string,
  version: number,
  onUpgrade: (db: IDBDatabase, oldVersion: number) => void
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = (event) => {
      onUpgrade(req.result, event.oldVersion);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("idb_open"));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("idb_request"));
  });
}

export async function idbGet<T>(
  db: IDBDatabase,
  store: string,
  key: IDBValidKey
): Promise<T | undefined> {
  const tx = db.transaction(store, "readonly");
  return reqToPromise(tx.objectStore(store).get(key)) as Promise<T | undefined>;
}

export async function idbPut(
  db: IDBDatabase,
  store: string,
  value: unknown,
  key?: IDBValidKey
): Promise<void> {
  const tx = db.transaction(store, "readwrite");
  if (key !== undefined) {
    tx.objectStore(store).put(value, key);
  } else {
    tx.objectStore(store).put(value);
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("idb_put"));
  });
}

export async function idbDelete(
  db: IDBDatabase,
  store: string,
  key: IDBValidKey
): Promise<void> {
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).delete(key);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("idb_delete"));
  });
}

export async function idbGetAll<T>(
  db: IDBDatabase,
  store: string
): Promise<T[]> {
  const tx = db.transaction(store, "readonly");
  return reqToPromise(tx.objectStore(store).getAll()) as Promise<T[]>;
}

export async function idbClear(db: IDBDatabase, store: string): Promise<void> {
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).clear();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("idb_clear"));
  });
}
