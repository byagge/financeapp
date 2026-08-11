"use client";

import { Download, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

const DISMISS_KEY = "finance:install-prompt-dismissed";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone() {
  if (typeof window === "undefined") return true;
  const mq = window.matchMedia("(display-mode: standalone)").matches;
  const ios = "standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return mq || ios;
}

export function InstallAppPrompt() {
  const t = useTranslations("install");
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    try {
      if (localStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      /* ignore */
    }

    function onBeforeInstall(e: Event) {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setVisible(true);
    }

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  if (!visible || !deferred) return null;

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    try {
      await deferred.userChoice;
    } catch {
      /* ignore */
    }
    setDeferred(null);
    setVisible(false);
  }

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
    setVisible(false);
    setDeferred(null);
  }

  return (
    <div className="lg:hidden fixed inset-x-0 z-[45] px-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] pointer-events-none">
      <div className="app-shell pointer-events-auto mx-auto flex items-center gap-3 rounded-[20px] bg-card border border-line-strong shadow-[0_12px_32px_rgba(17,24,39,0.12)] px-3.5 py-3">
        <span className="w-10 h-10 rounded-2xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
          <Download className="w-5 h-5" strokeWidth={2.2} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-semibold leading-snug">{t("title")}</div>
          <div className="text-[12px] text-muted mt-0.5 leading-snug">{t("hint")}</div>
        </div>
        <button
          type="button"
          onClick={install}
          className="shrink-0 rounded-full bg-primary text-white text-[13px] font-semibold px-3.5 py-2"
        >
          {t("action")}
        </button>
        <button
          type="button"
          onClick={dismiss}
          className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted"
          aria-label={t("dismiss")}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
