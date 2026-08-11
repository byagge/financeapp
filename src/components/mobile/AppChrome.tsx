"use client";

import { BottomNav } from "@/components/mobile/BottomNav";
import { InstallAppPrompt } from "@/components/shared/InstallAppPrompt";
import { usePathname } from "@/i18n/routing";
import { cn } from "@/lib/utils";
import { useEffect } from "react";

function useIosStandaloneClass() {
  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      ("standalone" in navigator &&
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    document.documentElement.classList.toggle("ios-standalone", standalone);
    document.body.classList.toggle("ios-standalone", standalone);
  }, []);
}

export function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hideBottomNav = pathname.startsWith("/transactions/new");
  useIosStandaloneClass();

  return (
    <>
      <main
        className={cn(
          "app-shell flex-1 w-full px-5 lg:max-w-6xl lg:px-8 lg:py-8 lg:pb-8",
          "pt-[max(1rem,env(safe-area-inset-top))]",
          hideBottomNav
            ? "pb-[max(1.5rem,env(safe-area-inset-bottom))]"
            : "pb-[calc(8rem+env(safe-area-inset-bottom))]"
        )}
      >
        {children}
      </main>
      <InstallAppPrompt />
      {!hideBottomNav && <BottomNav />}
    </>
  );
}
