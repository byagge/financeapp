"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "next-auth/react";
import { useState } from "react";
import { AppLockProvider } from "@/components/providers/AppLockProvider";
import { DisplayCurrencyProvider } from "@/components/providers/DisplayCurrencyProvider";
import { PresenceHeartbeat } from "@/components/shared/PresenceHeartbeat";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: true,
          },
        },
      })
  );

  return (
    <SessionProvider>
      <QueryClientProvider client={client}>
        <DisplayCurrencyProvider>
          <AppLockProvider>
            <PresenceHeartbeat />
            {children}
          </AppLockProvider>
        </DisplayCurrencyProvider>
      </QueryClientProvider>
    </SessionProvider>
  );
}
