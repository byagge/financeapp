"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { BASE_CURRENCY, fromKgs } from "@/lib/currency";
import { useExchangeRates } from "@/hooks/useExchangeRates";

const STORAGE_KEY = "finance.displayCurrency";

type Ctx = {
  currency: string;
  setCurrency: (c: string) => void;
  convertFromKgs: (amountKgs: number) => number;
  ratesReady: boolean;
};

const DisplayCurrencyContext = createContext<Ctx | null>(null);

function normalizeCurrency(code: string) {
  return code.trim().toUpperCase();
}

function readStored(): string {
  if (typeof window === "undefined") return BASE_CURRENCY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && /^[A-Za-z]{3}$/.test(raw.trim())) {
      return normalizeCurrency(raw);
    }
  } catch {
    /* ignore */
  }
  return BASE_CURRENCY;
}

export function DisplayCurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<string>(BASE_CURRENCY);
  const [hydrated, setHydrated] = useState(false);
  const { data } = useExchangeRates();

  useEffect(() => {
    setCurrencyState(readStored());
    setHydrated(true);
  }, []);

  const setCurrency = useCallback((c: string) => {
    const next = normalizeCurrency(c);
    setCurrencyState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const convertFromKgs = useCallback(
    (amountKgs: number) => {
      if (!data?.rates || currency === BASE_CURRENCY) return amountKgs;
      return fromKgs(amountKgs, currency, data.rates);
    },
    [currency, data?.rates]
  );

  const value = useMemo(
    () => ({
      currency,
      setCurrency,
      convertFromKgs,
      ratesReady: hydrated && Boolean(data?.rates),
    }),
    [currency, setCurrency, convertFromKgs, hydrated, data?.rates]
  );

  return (
    <DisplayCurrencyContext.Provider value={value}>
      {children}
    </DisplayCurrencyContext.Provider>
  );
}

export function useDisplayCurrency() {
  const ctx = useContext(DisplayCurrencyContext);
  if (!ctx) {
    throw new Error("useDisplayCurrency must be used within DisplayCurrencyProvider");
  }
  return ctx;
}
