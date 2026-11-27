import type { AnalyticsReport } from "@/hooks/useFinance";
import type { PersonItem, TxItem, TxResponse } from "@/lib/types";
import { getAllPeople, getAllTransactions } from "./store";

function matchesParams(
  tx: TxItem,
  params: URLSearchParams
): boolean {
  const date = params.get("date");
  const from = params.get("from");
  const to = params.get("to");
  const personId = params.get("personId");
  const categoryId = params.get("categoryId");
  const type = params.get("type");
  const q = params.get("q")?.trim().toLowerCase();

  if (date && tx.date !== date) return false;
  if (from && tx.date < from) return false;
  if (to && tx.date > to) return false;
  if (personId === "none" && tx.personId) return false;
  if (personId && personId !== "none" && tx.personId !== personId) return false;
  if (categoryId && tx.categoryId !== categoryId) return false;
  if (type === "income" && !(tx.income > 0)) return false;
  if (type === "expense" && !(tx.expense > 0)) return false;
  if (q) {
    const hay = [
      tx.name,
      tx.note,
      tx.date,
      tx.currency,
      tx.personName || "",
      tx.categoryName || "",
      String(tx.income),
      String(tx.expense),
    ]
      .join(" ")
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function summarize(items: TxItem[]) {
  const income = items.reduce(
    (s, t) => s + (t.income || 0) * (t.exchangeRate || 1),
    0
  );
  const expense = items.reduce(
    (s, t) => s + (t.expense || 0) * (t.exchangeRate || 1),
    0
  );
  return { income, expense, total: income - expense };
}

export async function localTransactionsResponse(
  url: string
): Promise<TxResponse> {
  const all = await getAllTransactions();
  const qs = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
  const params = new URLSearchParams(qs);
  const items = all
    .filter((tx) => matchesParams(tx, params))
    .sort((a, b) => {
      const d = b.date.localeCompare(a.date);
      if (d) return d;
      return b.createdAt.localeCompare(a.createdAt);
    });
  return { items, summary: summarize(items) };
}

export async function localPeopleResponse(): Promise<{ items: PersonItem[] }> {
  const people = await getAllPeople();
  const txs = await getAllTransactions();
  const byPerson = new Map<string, { income: number; expense: number }>();
  for (const tx of txs) {
    if (!tx.personId) continue;
    const cur = byPerson.get(tx.personId) || { income: 0, expense: 0 };
    cur.income += (tx.income || 0) * (tx.exchangeRate || 1);
    cur.expense += (tx.expense || 0) * (tx.exchangeRate || 1);
    byPerson.set(tx.personId, cur);
  }
  const items = people
    .map((p) => {
      const agg = byPerson.get(p.id) || { income: 0, expense: 0 };
      return {
        ...p,
        income: agg.income,
        expense: agg.expense,
        total: agg.income - agg.expense,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { items };
}

export async function localAnalytics(
  params: { from?: string; to?: string; date?: string }
): Promise<AnalyticsReport> {
  const all = await getAllTransactions();
  const sp = new URLSearchParams();
  if (params.date) sp.set("date", params.date);
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  if (!params.date && !params.from && !params.to) {
    const today = new Date().toISOString().slice(0, 10);
    sp.set("date", today);
  }
  const items = all.filter((tx) => matchesParams(tx, sp));

  const incomeItems = items.filter((t) => t.income > 0);
  const expenseItems = items.filter((t) => t.expense > 0);
  const income = incomeItems.reduce(
    (s, t) => s + t.income * (t.exchangeRate || 1),
    0
  );
  const expense = expenseItems.reduce(
    (s, t) => s + t.expense * (t.exchangeRate || 1),
    0
  );
  const maxIncome = incomeItems.reduce(
    (m, t) => Math.max(m, t.income * (t.exchangeRate || 1)),
    0
  );
  const maxExpense = expenseItems.reduce(
    (m, t) => Math.max(m, t.expense * (t.exchangeRate || 1)),
    0
  );

  const peopleMap = new Map<
    string,
    {
      personId: string | null;
      personName: string | null;
      avatarColor: string;
      income: number;
      expense: number;
      count: number;
    }
  >();
  const dateMap = new Map<
    string,
    { date: string; income: number; expense: number; count: number }
  >();

  for (const tx of items) {
    const key = tx.personId || "none";
    const p = peopleMap.get(key) || {
      personId: tx.personId,
      personName: tx.personName,
      avatarColor: tx.personColor || "#94A3B8",
      income: 0,
      expense: 0,
      count: 0,
    };
    p.income += (tx.income || 0) * (tx.exchangeRate || 1);
    p.expense += (tx.expense || 0) * (tx.exchangeRate || 1);
    p.count += 1;
    peopleMap.set(key, p);

    const d = dateMap.get(tx.date) || {
      date: tx.date,
      income: 0,
      expense: 0,
      count: 0,
    };
    d.income += (tx.income || 0) * (tx.exchangeRate || 1);
    d.expense += (tx.expense || 0) * (tx.exchangeRate || 1);
    d.count += 1;
    dateMap.set(tx.date, d);
  }

  const topIncome = [...incomeItems]
    .sort(
      (a, b) =>
        b.income * (b.exchangeRate || 1) - a.income * (a.exchangeRate || 1)
    )
    .slice(0, 5)
    .map((t) => ({
      id: t.id,
      name: t.name,
      amount: t.income * (t.exchangeRate || 1),
      date: t.date,
      note: t.note,
      personName: t.personName,
      personColor: t.personColor,
    }));

  const topExpense = [...expenseItems]
    .sort(
      (a, b) =>
        b.expense * (b.exchangeRate || 1) - a.expense * (a.exchangeRate || 1)
    )
    .slice(0, 5)
    .map((t) => ({
      id: t.id,
      name: t.name,
      amount: t.expense * (t.exchangeRate || 1),
      date: t.date,
      note: t.note,
      personName: t.personName,
      personColor: t.personColor,
    }));

  return {
    summary: {
      income,
      expense,
      total: income - expense,
      count: items.length,
      incomeCount: incomeItems.length,
      expenseCount: expenseItems.length,
      maxIncome,
      maxExpense,
      avgIncome: incomeItems.length ? income / incomeItems.length : 0,
      avgExpense: expenseItems.length ? expense / expenseItems.length : 0,
      avgTx: items.length ? (income + expense) / items.length : 0,
    },
    byPeople: [...peopleMap.values()].map((p) => ({
      ...p,
      total: p.income - p.expense,
    })),
    byDate: [...dateMap.values()]
      .map((d) => ({ ...d, total: d.income - d.expense }))
      .sort((a, b) => b.date.localeCompare(a.date)),
    topIncome,
    topExpense,
  };
}
