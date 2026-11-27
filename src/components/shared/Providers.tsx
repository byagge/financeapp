"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "next-auth/react";
import { useState } from "react";
import { AppLockProvider } from "@/components/providers/AppLockProvider";
import { DisplayCurrencyProvider } from "@/components/providers/DisplayCurrencyProvider";
import { OfflineProvider } from "@/components/providers/OfflineProvider";
import {
  OfflineAuthFetchPatch,
  SessionCacheSync,
} from "@/components/providers/OfflineSessionBridge";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { PresenceHeartbeat } from "@/components/shared/PresenceHeartbeat";
import { ServiceWorkerUpdater } from "@/components/shared/ServiceWorkerUpdater";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: true,
            networkMode: "offlineFirst",
            retry: 1,
          },
          mutations: {
            networkMode: "offlineFirst",
          },
        },
      })
  );

  return (
    <OfflineAuthFetchPatch>
      <SessionProvider refetchWhenOffline={false}>
        <SessionCacheSync>
          <QueryClientProvider client={client}>
            <DisplayCurrencyProvider>
              <OfflineProvider>
                <AppLockProvider>
                  <PresenceHeartbeat />
                  <ServiceWorkerUpdater />
                  <OfflineBanner />
                  {children}
                </AppLockProvider>
              </OfflineProvider>
            </DisplayCurrencyProvider>
          </QueryClientProvider>
        </SessionCacheSync>
      </SessionProvider>
    </OfflineAuthFetchPatch>
  );
}
