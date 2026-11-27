"use client";

import { useQuery } from "@tanstack/react-query";
import { offlineGet } from "@/lib/offline/api";
import { buildTxQuery, type TxResponse } from "@/lib/types";

export function useTransactions(params: Record<string, string | undefined | null>) {
  const url = buildTxQuery(params);
  return useQuery({
    queryKey: ["transactions", params],
    queryFn: () => offlineGet<TxResponse>(url),
    networkMode: "offlineFirst",
    staleTime: 15_000,
  });
}

export function usePeople() {
  return useQuery({
    queryKey: ["people"],
    queryFn: () =>
      offlineGet<{ items: import("@/lib/types").PersonItem[] }>("/api/people"),
    networkMode: "offlineFirst",
    staleTime: 15_000,
  });
}

export function useUserCurrencies() {
  return useQuery({
    queryKey: ["user-currencies"],
    queryFn: () =>
      offlineGet<{ items: { id: string; currency: string; createdAt: string }[] }>(
        "/api/currencies"
      ),
    networkMode: "offlineFirst",
    staleTime: 30_000,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ["categories"],
    queryFn: () =>
      offlineGet<{ items: import("@/lib/types").CategoryItem[] }>("/api/categories"),
    networkMode: "offlineFirst",
    staleTime: 60_000,
  });
}

export type AnalyticsReport = {
  summary: {
    income: number;
    expense: number;
    total: number;
    count: number;
    incomeCount: number;
    expenseCount: number;
    maxIncome: number;
    maxExpense: number;
    avgIncome: number;
    avgExpense: number;
    avgTx: number;
  };
  byPeople: {
    personId: string | null;
    personName: string | null;
    avatarColor: string;
    income: number;
    expense: number;
    total: number;
    count: number;
  }[];
  byDate: {
    date: string;
    income: number;
    expense: number;
    total: number;
    count: number;
  }[];
  topIncome: {
    id: string;
    name: string;
    amount: number;
    date: string;
    note: string;
    personName: string | null;
    personColor: string | null;
  }[];
  topExpense: {
    id: string;
    name: string;
    amount: number;
    date: string;
    note: string;
    personName: string | null;
    personColor: string | null;
  }[];
};

export function useAnalytics(params: {
  from?: string;
  to?: string;
  date?: string;
}) {
  const sp = new URLSearchParams();
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  if (params.date) sp.set("date", params.date);
  sp.set("groupBy", "full");
  const qs = sp.toString();

  return useQuery({
    queryKey: ["analytics", params],
    queryFn: () => offlineGet<AnalyticsReport>(`/api/summary?${qs}`),
    networkMode: "offlineFirst",
    staleTime: 15_000,
  });
}
