"use client";

import { CloudOff, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useOfflineOptional } from "@/components/providers/OfflineProvider";

export function OfflineBanner() {
  const t = useTranslations("offline");
  const offline = useOfflineOptional();
  if (!offline) return null;

  const { online, pending, syncing, syncNow } = offline;
  if (online && pending === 0) return null;

  return (
    <div className="fixed top-0 inset-x-0 z-[250] flex justify-center pointer-events-none pt-[max(0.5rem,env(safe-area-inset-top))] px-3">
      <div className="pointer-events-auto max-w-lg w-full rounded-2xl bg-[#111827] text-white shadow-lg px-3.5 py-2.5 flex items-center gap-2.5">
        <CloudOff className="w-4 h-4 shrink-0 opacity-90" />
        <div className="flex-1 min-w-0 text-[13px] font-medium leading-snug">
          {!online
            ? t("bannerOffline")
            : t("bannerPending", { count: pending })}
        </div>
        {online && pending > 0 && (
          <button
            type="button"
            onClick={() => void syncNow()}
            disabled={syncing}
            className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`}
            />
            {t("sync")}
          </button>
        )}
      </div>
    </div>
  );
}
