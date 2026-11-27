import {
  ensureOfflineUser,
  isOnline,
  listOutbox,
  markFullSync,
  removeOutbox,
  replaceCategories,
  replaceCurrencies,
  replacePeople,
  saveRates,
  saveWeather,
  updateOutbox,
  replaceTransactions,
  type CurrencyRow,
  type OutboxOp,
  type WeatherCache,
} from "./store";
import { networkJson } from "./api";
import type { PersonItem, RatesResponse, TxResponse } from "@/lib/types";

let draining = false;

export async function pullFullSnapshot(userId: string) {
  if (!isOnline()) return;
  await ensureOfflineUser(userId);
  try {
    const city =
      (typeof localStorage !== "undefined" &&
        localStorage.getItem("finance.weatherCity")) ||
      "bishkek";

    const [txs, people, currencies, categories, rates, weather] =
      await Promise.all([
        networkJson<TxResponse>("/api/transactions"),
        networkJson<{ items: PersonItem[] }>("/api/people"),
        networkJson<{ items: CurrencyRow[] }>("/api/currencies"),
        networkJson<{ items: { id: string; name: string }[] }>(
          "/api/categories"
        ),
        networkJson<RatesResponse>("/api/exchange-rates"),
        networkJson<WeatherCache>(
          `/api/weather?city=${encodeURIComponent(city)}`
        ).catch(() => null),
      ]);
    // Drain local creates/edits first is caller's job; snapshot replaces reads.
    await replaceTransactions(txs.items || []);
    await replacePeople(people.items || []);
    await replaceCurrencies(currencies.items || []);
    await replaceCategories(categories.items || []);
    await saveRates(rates);
    if (weather?.cityId) {
      await saveWeather({
        ...weather,
        fetchedAt: weather.fetchedAt || new Date().toISOString(),
      });
    }
    await markFullSync();
    window.dispatchEvent(new Event("finance-offline-pulled"));
  } catch {
    /* keep previous cache */
  }
}

async function replayOp(op: OutboxOp) {
  const init: RequestInit = {
    method: op.method,
    headers: { "Content-Type": "application/json" },
  };
  if (op.body != null && op.method !== "DELETE") {
    init.body = JSON.stringify(op.body);
  }
  try {
    await networkJson(op.url, init);
  } catch (err) {
    // Idempotent: already created on server
    const msg = err instanceof Error ? err.message : "";
    if (
      msg.includes("already") ||
      msg.includes("exists") ||
      msg.includes("Currency already")
    ) {
      return;
    }
    throw err;
  }
}

export async function drainOutbox(): Promise<{ ok: number; fail: number }> {
  if (!isOnline() || draining) return { ok: 0, fail: 0 };
  draining = true;
  let ok = 0;
  let fail = 0;
  try {
    const ops = await listOutbox();
    for (const op of ops) {
      try {
        await replayOp(op);
        await removeOutbox(op.id);
        ok += 1;
      } catch {
        op.attempts += 1;
        await updateOutbox(op);
        fail += 1;
        // Stop on first hard failure to preserve order
        break;
      }
    }
    if (ok > 0) {
      window.dispatchEvent(new Event("finance-synced"));
    }
  } finally {
    draining = false;
  }
  return { ok, fail };
}

async function syncCycle(userId: string) {
  // Push local changes first so a full replace cannot wipe unsynced rows.
  const { fail } = await drainOutbox();
  // Only replace local snapshot when outbox is clean.
  if (fail === 0) await pullFullSnapshot(userId);
}

export function startOfflineSync(userId: string) {
  void syncCycle(userId);

  function onOnline() {
    void syncCycle(userId);
  }
  function onVisible() {
    if (document.visibilityState === "visible" && isOnline()) {
      void syncCycle(userId);
    }
  }

  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisible);

  const interval = window.setInterval(() => {
    if (isOnline()) void drainOutbox();
  }, 30_000);

  return () => {
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisible);
    window.clearInterval(interval);
  };
}
