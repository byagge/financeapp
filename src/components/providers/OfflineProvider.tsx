"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { clearAllOfflineData, isOnline, outboxCount } from "@/lib/offline/store";
import { startOfflineSync, drainOutbox, pullFullSnapshot } from "@/lib/offline/sync";
import { warmAppShell } from "@/lib/offline/warmShell";
import { useLocale } from "next-intl";

type OfflineContextValue = {
  online: boolean;
  pending: number;
  syncing: boolean;
  refreshPending: () => Promise<void>;
  syncNow: () => Promise<void>;
};

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function useOffline() {
  const ctx = useContext(OfflineContext);
  if (!ctx) {
    throw new Error("useOffline must be used within OfflineProvider");
  }
  return ctx;
}

export function useOfflineOptional() {
  return useContext(OfflineContext);
}

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const userId = session?.user?.id || "";
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshPending = useCallback(async () => {
    try {
      setPending(await outboxCount());
    } catch {
      setPending(0);
    }
  }, []);

  const bumpQueries = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["transactions"] });
    void queryClient.invalidateQueries({ queryKey: ["people"] });
    void queryClient.invalidateQueries({ queryKey: ["user-currencies"] });
    void queryClient.invalidateQueries({ queryKey: ["categories"] });
    void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    void queryClient.invalidateQueries({ queryKey: ["exchange-rates"] });
    void queryClient.invalidateQueries({ queryKey: ["weather"] });
  }, [queryClient]);

  const syncNow = useCallback(async () => {
    if (!isOnline()) return;
    setSyncing(true);
    try {
      await drainOutbox();
      if (userId) await pullFullSnapshot(userId);
      await refreshPending();
      bumpQueries();
    } finally {
      setSyncing(false);
    }
  }, [bumpQueries, refreshPending, userId]);

  useEffect(() => {
    setOnline(isOnline());
    function onOnline() {
      setOnline(true);
      void syncNow();
    }
    function onOffline() {
      setOnline(false);
    }
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [syncNow]);

  useEffect(() => {
    void refreshPending();
    function onOutbox() {
      void refreshPending();
      bumpQueries();
    }
    function onPulled() {
      void refreshPending();
      bumpQueries();
    }
    window.addEventListener("finance-outbox", onOutbox);
    window.addEventListener("finance-synced", onOutbox);
    window.addEventListener("finance-offline-pulled", onPulled);
    return () => {
      window.removeEventListener("finance-outbox", onOutbox);
      window.removeEventListener("finance-synced", onOutbox);
      window.removeEventListener("finance-offline-pulled", onPulled);
    };
  }, [bumpQueries, refreshPending]);

  useEffect(() => {
    if (status === "loading") return;
    if (status !== "authenticated" || !userId) {
      return;
    }
    void warmAppShell(locale);
    return startOfflineSync(userId);
  }, [status, userId, locale]);

  useEffect(() => {
    // Never wipe IndexedDB on a flaky/offline session check — only after a
    // confirmed online sign-out.
    if (status === "unauthenticated" && online) {
      void clearAllOfflineData();
    }
  }, [status, online]);

  const value = useMemo(
    () => ({
      online,
      pending,
      syncing,
      refreshPending,
      syncNow,
    }),
    [online, pending, syncing, refreshPending, syncNow]
  );

  return (
    <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>
  );
}
