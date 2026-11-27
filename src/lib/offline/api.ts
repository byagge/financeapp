import { nanoid } from "nanoid";
import type { PersonItem, RatesResponse, TxItem, TxResponse } from "@/lib/types";
import {
  deleteCurrencyLocal,
  deletePersonLocal,
  deleteTransactionLocal,
  enqueueOutbox,
  getAllCurrencies,
  getAllPeople,
  getAllTransactions,
  getTransaction,
  isOnline,
  listOutbox,
  loadRates,
  loadWeather,
  putCurrency,
  putPerson,
  putTransaction,
  removeOutbox,
  replaceCategories,
  replaceCurrencies,
  replacePeople,
  saveRates,
  saveWeather,
  updateOutbox,
  upsertTransactions,
  type CurrencyRow,
  type OutboxOp,
  type WeatherCache,
} from "./store";
import {
  localAnalytics,
  localPeopleResponse,
  localTransactionsResponse,
} from "./queryLocal";

export class OfflineError extends Error {
  constructor(message = "offline") {
    super(message);
    this.name = "OfflineError";
  }
}

async function networkJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || "Request failed");
  }
  return res.json();
}

function methodOf(init?: RequestInit) {
  return (init?.method || "GET").toUpperCase();
}

/** Read APIs with IndexedDB fallback when offline / network fails. */
export async function offlineGet<T>(url: string): Promise<T> {
  const path = url.split("?")[0];

  if (isOnline()) {
    try {
      const data = await networkJson<T>(url);
      await cacheGetResult(url, data);
      return data;
    } catch (err) {
      const local = await tryLocalGet<T>(url);
      if (local !== null) return local;
      throw err;
    }
  }

  const local = await tryLocalGet<T>(url);
  if (local !== null) return local;
  throw new OfflineError();
}

async function cacheGetResult(url: string, data: unknown) {
  const path = url.split("?")[0];
  try {
    if (path === "/api/transactions") {
      const body = data as TxResponse;
      if (body?.items) await upsertTransactions(body.items);
      return;
    }
    if (path.startsWith("/api/transactions/") && path !== "/api/transactions") {
      const tx = data as TxItem;
      if (tx?.id) await putTransaction(tx);
      return;
    }
    if (path === "/api/people") {
      const body = data as { items: PersonItem[] };
      if (body?.items) await replacePeople(body.items);
      return;
    }
    if (path === "/api/currencies") {
      const body = data as { items: CurrencyRow[] };
      if (body?.items) await replaceCurrencies(body.items);
      return;
    }
    if (path === "/api/categories") {
      const body = data as { items: { id: string; name: string }[] };
      if (body?.items) await replaceCategories(body.items);
      return;
    }
    if (path === "/api/exchange-rates") {
      await saveRates(data as RatesResponse);
      return;
    }
    if (path === "/api/weather") {
      const w = data as WeatherCache;
      if (w?.cityId) {
        await saveWeather({
          ...w,
          fetchedAt: w.fetchedAt || new Date().toISOString(),
        });
      }
    }
  } catch {
    /* ignore cache write errors */
  }
}

async function tryLocalGet<T>(url: string): Promise<T | null> {
  const path = url.split("?")[0];
  try {
    if (path === "/api/transactions") {
      return (await localTransactionsResponse(url)) as T;
    }
    if (path.startsWith("/api/transactions/")) {
      const id = path.split("/").pop()!;
      const tx = await getTransaction(id);
      return tx ? (tx as T) : null;
    }
    if (path === "/api/people") {
      return (await localPeopleResponse()) as T;
    }
    if (path === "/api/currencies") {
      return { items: await getAllCurrencies() } as T;
    }
    if (path === "/api/categories") {
      const { getAllCategories } = await import("./store");
      return { items: await getAllCategories() } as T;
    }
    if (path === "/api/summary") {
      const qs = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
      const sp = new URLSearchParams(qs);
      return (await localAnalytics({
        from: sp.get("from") || undefined,
        to: sp.get("to") || undefined,
        date: sp.get("date") || undefined,
      })) as T;
    }
    if (path === "/api/exchange-rates") {
      const rates = await loadRates();
      return rates as T | null;
    }
    if (path === "/api/weather") {
      const qs = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
      const city = new URLSearchParams(qs).get("city") || undefined;
      const weather = await loadWeather(city || undefined);
      return weather as T | null;
    }
  } catch {
    return null;
  }
  return null;
}

type MutateOptions = {
  /** Apply optimistic local change before network/outbox */
  optimistic?: () => Promise<void> | void;
  entity?: OutboxOp["entity"];
  entityId?: string;
  /** Skip queue — fail offline (admin/password) */
  onlineOnly?: boolean;
};

/** Mutations: try network; if offline, queue + keep local change. */
export async function offlineMutate<T>(
  url: string,
  init: RequestInit,
  options: MutateOptions = {}
): Promise<T> {
  const method = methodOf(init);
  if (method === "GET") {
    return offlineGet<T>(url);
  }
  const writeMethod = method as OutboxOp["method"];

  let nextInit = init;
  const path = url.split("?")[0];

  // Always attach client ids for creates (idempotent sync).
  if (
    writeMethod === "POST" &&
    init.body &&
    (path === "/api/transactions" ||
      path === "/api/people" ||
      path === "/api/currencies")
  ) {
    try {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      if (!body.id) body.id = nanoid();
      nextInit = { ...init, body: JSON.stringify(body) };
      if (!options.entityId) {
        options = {
          ...options,
          entityId: String(
            path === "/api/currencies" ? body.currency || body.id : body.id
          ),
        };
      }
    } catch {
      /* keep init */
    }
  }

  if (options.onlineOnly) {
    if (!isOnline()) throw new OfflineError();
    return networkJson<T>(url, nextInit);
  }

  let localResult: T | null = null;

  if (options.optimistic) {
    await options.optimistic();
  }

  if (isOnline()) {
    try {
      const data = await networkJson<T>(url, nextInit);
      // Mirror successful writes into IDB
      if (writeMethod === "POST" && path === "/api/transactions") {
        const row = data as TxItem;
        if (row?.id) await putTransaction(await enrichTx(row));
      }
      if (writeMethod === "PATCH" && path.startsWith("/api/transactions/")) {
        const row = data as TxItem;
        if (row?.id) await putTransaction(await enrichTx(row));
      }
      if (writeMethod === "DELETE" && path.startsWith("/api/transactions/")) {
        await deleteTransactionLocal(path.split("/").pop()!);
      }
      if (writeMethod === "POST" && path === "/api/people") {
        const row = data as PersonItem & { avatarColor?: string };
        await putPerson({
          id: row.id,
          name: row.name,
          avatarColor: row.avatarColor || "#5B8A7A",
          income: 0,
          expense: 0,
          total: 0,
        });
      }
      if (writeMethod === "DELETE" && path.startsWith("/api/people/")) {
        await deletePersonLocal(path.split("/").pop()!);
      }
      if (writeMethod === "POST" && path === "/api/currencies") {
        const row = data as CurrencyRow;
        if (row?.currency) await putCurrency(row);
      }
      if (writeMethod === "DELETE" && path === "/api/currencies") {
        const currency = new URL(url, "http://local").searchParams.get(
          "currency"
        );
        if (currency) await deleteCurrencyLocal(currency);
      }
      return data;
    } catch (err) {
      const networkish =
        (typeof navigator !== "undefined" && !navigator.onLine) ||
        (err instanceof TypeError) ||
        (err instanceof Error &&
          /failed to fetch|networkerror|load failed/i.test(err.message));
      if (networkish) {
        localResult = await synthesizeLocalResult<T>(url, nextInit);
        await queueMutation(url, nextInit, options);
        return localResult;
      }
      throw err;
    }
  }

  localResult = await synthesizeLocalResult<T>(url, nextInit);
  await queueMutation(url, nextInit, options);
  return localResult;
}

async function enrichTx(row: TxItem): Promise<TxItem> {
  if (row.personName != null || !row.personId) return row;
  const people = await getAllPeople();
  const person = people.find((p) => p.id === row.personId);
  return {
    ...row,
    personName: person?.name || null,
    personColor: person?.avatarColor || null,
  };
}

async function queueMutation(
  url: string,
  init: RequestInit,
  options: MutateOptions
) {
  const method = methodOf(init) as OutboxOp["method"];
  let body: unknown;
  if (init.body && typeof init.body === "string") {
    try {
      body = JSON.parse(init.body);
    } catch {
      body = init.body;
    }
  }

  // Coalesce: if creating then later patching same entity still in outbox
  if (method === "DELETE" && options.entityId) {
    const pending = await listOutbox();
    for (const op of pending) {
      if (op.entityId === options.entityId && op.method === "POST") {
        await removeOutbox(op.id);
        return;
      }
      if (op.entityId === options.entityId && op.method === "PATCH") {
        await removeOutbox(op.id);
      }
    }
  }

  if (method === "PATCH" && options.entityId) {
    const pending = await listOutbox();
    const create = pending.find(
      (op) => op.entityId === options.entityId && op.method === "POST"
    );
    if (create) {
      create.body = {
        ...(typeof create.body === "object" && create.body
          ? (create.body as object)
          : {}),
        ...(typeof body === "object" && body ? (body as object) : {}),
      };
      await updateOutbox(create);
      return;
    }
  }

  await enqueueOutbox({
    id: nanoid(),
    method,
    url,
    body,
    entity: options.entity || "transaction",
    entityId: options.entityId || nanoid(),
  });
}

async function synthesizeLocalResult<T>(
  url: string,
  init: RequestInit
): Promise<T> {
  const method = methodOf(init);
  const path = url.split("?")[0];

  if (method === "POST" && path === "/api/transactions" && init.body) {
    const body = JSON.parse(String(init.body)) as Partial<TxItem> & {
      id?: string;
    };
    const people = await getAllPeople();
    const person = people.find((p) => p.id === body.personId);
    const row: TxItem = {
      id: body.id || nanoid(),
      name: body.name || "",
      income: body.income || 0,
      expense: body.expense || 0,
      currency: (body.currency || "KGS").toUpperCase(),
      exchangeRate: body.exchangeRate || 1,
      note: body.note || "",
      date: body.date || new Date().toISOString().slice(0, 10),
      createdAt: body.createdAt || new Date().toISOString(),
      personId: body.personId || null,
      categoryId: body.categoryId || null,
      personName: person?.name || null,
      personColor: person?.avatarColor || null,
      categoryName: null,
    };
    await putTransaction(row);
    return row as T;
  }

  if (method === "PATCH" && path.startsWith("/api/transactions/")) {
    const id = path.split("/").pop()!;
    const existing = await getTransaction(id);
    const patch = JSON.parse(String(init.body || "{}")) as Partial<TxItem>;
    const people = await getAllPeople();
    const person = people.find(
      (p) => p.id === (patch.personId !== undefined ? patch.personId : existing?.personId)
    );
    const row: TxItem = {
      ...(existing || {
        id,
        name: "",
        income: 0,
        expense: 0,
        currency: "KGS",
        exchangeRate: 1,
        note: "",
        date: new Date().toISOString().slice(0, 10),
        createdAt: new Date().toISOString(),
        personId: null,
        categoryId: null,
        personName: null,
        personColor: null,
        categoryName: null,
      }),
      ...patch,
      id,
      personName:
        patch.personId !== undefined
          ? person?.name || null
          : existing?.personName || null,
      personColor:
        patch.personId !== undefined
          ? person?.avatarColor || null
          : existing?.personColor || null,
    };
    await putTransaction(row);
    return row as T;
  }

  if (method === "DELETE" && path.startsWith("/api/transactions/")) {
    const id = path.split("/").pop()!;
    await deleteTransactionLocal(id);
    return { ok: true } as T;
  }

  if (method === "POST" && path === "/api/people" && init.body) {
    const body = JSON.parse(String(init.body)) as {
      id?: string;
      name: string;
      avatarColor?: string;
    };
    const row: PersonItem = {
      id: body.id || nanoid(),
      name: body.name,
      avatarColor: body.avatarColor || "#5B8A7A",
      income: 0,
      expense: 0,
      total: 0,
    };
    await putPerson(row);
    return row as T;
  }

  if (method === "DELETE" && path.startsWith("/api/people/")) {
    const id = path.split("/").pop()!;
    await deletePersonLocal(id);
    return { ok: true } as T;
  }

  if (method === "POST" && path === "/api/currencies" && init.body) {
    const body = JSON.parse(String(init.body)) as {
      id?: string;
      currency: string;
    };
    const row: CurrencyRow = {
      id: body.id || nanoid(),
      currency: body.currency.toUpperCase(),
      createdAt: new Date().toISOString(),
    };
    await putCurrency(row);
    return row as T;
  }

  if (method === "DELETE" && path === "/api/currencies") {
    const currency = new URL(url, "http://local").searchParams.get("currency");
    if (currency) await deleteCurrencyLocal(currency);
    return { ok: true } as T;
  }

  return { ok: true, offline: true } as T;
}

/** Helpers used by UI for offline-safe CRUD. */
export async function createTransactionOffline(payload: {
  id?: string;
  name: string;
  income: number;
  expense: number;
  currency: string;
  exchangeRate: number;
  note: string;
  date: string;
  personId: string | null;
  categoryId: string | null;
}) {
  const id = payload.id || nanoid();
  const body = { ...payload, id };
  return offlineMutate(typeof window !== "undefined" ? "/api/transactions" : "/api/transactions", {
    method: "POST",
    body: JSON.stringify(body),
  }, {
    entity: "transaction",
    entityId: id,
    optimistic: async () => {
      const people = await getAllPeople();
      const person = people.find((p) => p.id === payload.personId);
      await putTransaction({
        id,
        name: payload.name,
        income: payload.income,
        expense: payload.expense,
        currency: payload.currency.toUpperCase(),
        exchangeRate: payload.exchangeRate,
        note: payload.note,
        date: payload.date,
        createdAt: new Date().toISOString(),
        personId: payload.personId,
        categoryId: payload.categoryId,
        personName: person?.name || null,
        personColor: person?.avatarColor || null,
        categoryName: null,
      });
    },
  });
}

export async function patchTransactionOffline(
  id: string,
  payload: Record<string, unknown>
) {
  return offlineMutate(`/api/transactions/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  }, {
    entity: "transaction",
    entityId: id,
    optimistic: async () => {
      const existing = await getTransaction(id);
      if (!existing) return;
      const people = await getAllPeople();
      const personId =
        payload.personId === undefined
          ? existing.personId
          : (payload.personId as string | null);
      const person = people.find((p) => p.id === personId);
      await putTransaction({
        ...existing,
        ...payload,
        id,
        personId: personId ?? null,
        personName:
          payload.personId !== undefined
            ? person?.name || null
            : existing.personName,
        personColor:
          payload.personId !== undefined
            ? person?.avatarColor || null
            : existing.personColor,
      } as TxItem);
    },
  });
}

export async function deleteTransactionOffline(id: string) {
  return offlineMutate(`/api/transactions/${id}`, { method: "DELETE" }, {
    entity: "transaction",
    entityId: id,
    optimistic: () => deleteTransactionLocal(id),
  });
}

export async function createPersonOffline(payload: {
  id?: string;
  name: string;
  avatarColor?: string;
}) {
  const id = payload.id || nanoid();
  return offlineMutate("/api/people", {
    method: "POST",
    body: JSON.stringify({ ...payload, id }),
  }, {
    entity: "person",
    entityId: id,
    optimistic: async () => {
      await putPerson({
        id,
        name: payload.name,
        avatarColor: payload.avatarColor || "#5B8A7A",
        income: 0,
        expense: 0,
        total: 0,
      });
    },
  });
}

export async function deletePersonOffline(id: string) {
  return offlineMutate(`/api/people/${id}`, { method: "DELETE" }, {
    entity: "person",
    entityId: id,
    optimistic: () => deletePersonLocal(id),
  });
}

export async function addCurrencyOffline(currency: string) {
  const id = nanoid();
  const code = currency.toUpperCase();
  return offlineMutate("/api/currencies", {
    method: "POST",
    body: JSON.stringify({ id, currency: code }),
  }, {
    entity: "currency",
    entityId: code,
    optimistic: async () => {
      await putCurrency({
        id,
        currency: code,
        createdAt: new Date().toISOString(),
      });
    },
  });
}

export { getAllTransactions, networkJson };
