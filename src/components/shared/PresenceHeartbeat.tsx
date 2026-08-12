"use client";

import { useSession } from "next-auth/react";
import { useEffect } from "react";

/** Keep `lastOnlineAt` fresh for the admin panel. */
export function PresenceHeartbeat() {
  const { status } = useSession();

  useEffect(() => {
    if (status !== "authenticated") return;

    let cancelled = false;

    async function ping() {
      if (cancelled || document.visibilityState === "hidden") return;
      try {
        await fetch("/api/presence", { method: "POST" });
      } catch {
        /* ignore offline */
      }
    }

    void ping();
    const id = window.setInterval(() => void ping(), 60_000);

    function onVis() {
      if (document.visibilityState === "visible") void ping();
    }
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [status]);

  return null;
}
