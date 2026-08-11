"use client";

import { Download, Share, X } from "lucide-react";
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
  const ios =
    "standalone" in navigator &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return mq || ios;
}

function isIosSafari() {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const webkit = /WebKit/i.test(ua);
  const notChrome = !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Android/i.test(ua);
  return iOS && webkit && (notChrome || /Safari/i.test(ua));
}

export function InstallAppPrompt() {
  const t = useTranslations("install");
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [mode, setMode] = useState<"android" | "ios" | null>(null);

  useEffect(() => {
    if (isStandalone()) return;
    try {
      if (localStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      /* ignore */
    }

    if (isIosSafari()) {
      const timer = window.setTimeout(() => setMode("ios"), 1200);
      return () => window.clearTimeout(timer);
    }

    function onBeforeInstall(e: Event) {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setMode("android");
    }

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  if (!mode) return null;
  if (mode === "android" && !deferred) return null;

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    try {
      await deferred.userChoice;
    } catch {
      /* ignore */
    }
    setDeferred(null);
    setMode(null);
  }

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
    setMode(null);
    setDeferred(null);
  }

  return (
    <div className="lg:hidden fixed inset-x-0 z-[45] px-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] pointer-events-none">
      <div className="app-shell pointer-events-auto mx-auto flex items-center gap-3 rounded-[20px] bg-card border border-line-strong shadow-[0_12px_32px_rgba(17,24,39,0.12)] px-3.5 py-3">
        <span className="w-10 h-10 rounded-2xl bg-primary-soft text-primary flex items-center justify-center shrink-0 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/favicon-32.png"
            alt=""
            width={40}
            height={40}
            className="w-full h-full object-cover"
          />
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-semibold leading-snug">{t("title")}</div>
          <div className="text-[12px] text-muted mt-0.5 leading-snug">
            {mode === "ios" ? t("iosHint") : t("hint")}
          </div>
        </div>
        {mode === "android" ? (
          <button
            type="button"
            onClick={install}
            className="shrink-0 rounded-full bg-primary text-white text-[13px] font-semibold px-3.5 py-2 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {t("action")}
          </button>
        ) : (
          <span className="shrink-0 rounded-full bg-primary-soft text-primary text-[12px] font-semibold px-2.5 py-1.5 inline-flex items-center gap-1">
            <Share className="w-3.5 h-3.5" />
            {t("iosShare")}
          </span>
        )}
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
