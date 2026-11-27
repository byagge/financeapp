export type TxItem = {
  id: string;
  name: string;
  income: number;
  expense: number;
  currency: string;
  exchangeRate: number;
  note: string;
  date: string;
  createdAt: string;
  personId: string | null;
  categoryId: string | null;
  personName: string | null;
  personColor: string | null;
  categoryName: string | null;
};

export type TxResponse = {
  items: TxItem[];
  summary: { income: number; expense: number; total: number };
};

export type PersonItem = {
  id: string;
  name: string;
  avatarColor: string;
  income: number;
  expense: number;
  total: number;
};

export type CategoryItem = {
  id: string;
  name: string;
};

export type RatesResponse = {
  base: string;
  date: string;
  rates: Record<string, number>;
  source: string;
};

export function buildTxQuery(params: Record<string, string | undefined | null>) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) sp.set(k, v);
  });
  const qs = sp.toString();
  return `/api/transactions${qs ? `?${qs}` : ""}`;
}

function inferOfflineEntity(url: string): {
  entity?: "transaction" | "person" | "currency" | "category";
  entityId?: string;
} {
  const path = url.split("?")[0];
  if (path.startsWith("/api/transactions/")) {
    return { entity: "transaction", entityId: path.split("/").pop() };
  }
  if (path === "/api/transactions") return { entity: "transaction" };
  if (path.startsWith("/api/people/")) {
    return { entity: "person", entityId: path.split("/").pop() };
  }
  if (path === "/api/people") return { entity: "person" };
  if (path.startsWith("/api/categories/")) {
    return { entity: "category", entityId: path.split("/").pop() };
  }
  if (path === "/api/categories") return { entity: "category" };
  if (path === "/api/currencies") {
    const currency = new URL(url, "http://local").searchParams.get("currency");
    return { entity: "currency", entityId: currency || undefined };
  }
  return {};
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const { offlineGet, offlineMutate } = await import("@/lib/offline/api");
  const method = (init?.method || "GET").toUpperCase();
  if (method === "GET" || !init?.method) {
    return offlineGet<T>(url);
  }
  const onlineOnly =
    url.startsWith("/api/admin") ||
    url.startsWith("/api/presence") ||
    url.startsWith("/api/profile");
  return offlineMutate<T>(url, init, {
    onlineOnly,
    ...inferOfflineEntity(url),
  });
}
