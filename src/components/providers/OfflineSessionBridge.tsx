"use client";

import { useSession } from "next-auth/react";
import { useLayoutEffect, useEffect, type ReactNode } from "react";
import {
  clearSessionCache,
  readSessionCache,
  writeSessionCache,
} from "@/lib/offline/sessionCache";

function isAuthSessionUrl(url: string) {
  try {
    const u = new URL(url, window.location.origin);
    return u.pathname === "/api/auth/session";
  } catch {
    return false;
  }
}

/**
 * Must wrap SessionProvider: patches fetch in useLayoutEffect before
 * SessionProvider's mount effect calls /api/auth/session.
 */
export function OfflineAuthFetchPatch({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const original = window.fetch.bind(window);

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (!isAuthSessionUrl(url)) {
        return original(input, init);
      }

      try {
        const res = await original(input, init);
        if (res.ok) {
          try {
            const data = (await res.clone().json()) as Record<
              string,
              unknown
            > | null;
            if (data && typeof data === "object" && data.user) {
              writeSessionCache(data as never);
            } else if (navigator.onLine) {
              clearSessionCache();
            }
          } catch {
            /* ignore parse */
          }
          return res;
        }
        if (!navigator.onLine) {
          const cached = readSessionCache();
          if (cached) {
            return new Response(JSON.stringify(cached), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
        }
        return res;
      } catch (err) {
        const cached = readSessionCache();
        if (cached && !navigator.onLine) {
          return new Response(JSON.stringify(cached), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        throw err;
      }
    };

    return () => {
      window.fetch = original;
    };
  }, []);

  return <>{children}</>;
}

/** Keeps localStorage session mirror in sync for the next cold start. */
export function SessionCacheSync({ children }: { children: ReactNode }) {
  const { data, status } = useSession();

  useEffect(() => {
    if (status === "authenticated" && data?.user?.id) {
      writeSessionCache(data);
      return;
    }
    if (status === "unauthenticated" && navigator.onLine) {
      clearSessionCache();
    }
  }, [data, status]);

  return <>{children}</>;
}
