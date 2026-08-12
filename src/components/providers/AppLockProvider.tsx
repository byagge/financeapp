"use client";

import { useSession } from "next-auth/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { PinLockScreen } from "@/components/shared/PinLockScreen";
import {
  clearHiddenMark,
  hasPin,
  isSessionUnlocked,
  markLocked,
  markUnlocked,
  noteHidden,
  shouldRelockAfterBackground,
} from "@/lib/appLock";

type AppLockContextValue = {
  pinEnabled: boolean;
  locked: boolean;
  refreshPinState: () => void;
  unlock: () => void;
  lock: () => void;
};

const AppLockContext = createContext<AppLockContextValue | null>(null);

export function useAppLock() {
  const ctx = useContext(AppLockContext);
  if (!ctx) {
    throw new Error("useAppLock must be used within AppLockProvider");
  }
  return ctx;
}

export function AppLockProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const userId = session?.user?.id || "";
  const [pinEnabled, setPinEnabled] = useState(false);
  const [locked, setLocked] = useState(false);
  const [ready, setReady] = useState(false);

  const refreshPinState = useCallback(() => {
    if (!userId) {
      setPinEnabled(false);
      setLocked(false);
      setReady(true);
      return;
    }
    const enabled = hasPin(userId);
    setPinEnabled(enabled);
    if (!enabled) {
      setLocked(false);
    } else if (shouldRelockAfterBackground(userId) || !isSessionUnlocked(userId)) {
      markLocked(userId);
      setLocked(true);
    } else {
      clearHiddenMark(userId);
      setLocked(false);
    }
    setReady(true);
  }, [userId]);

  useEffect(() => {
    if (status === "loading") return;
    refreshPinState();
  }, [status, refreshPinState]);

  useEffect(() => {
    function onChange() {
      refreshPinState();
    }
    window.addEventListener("finance-pin-change", onChange);
    window.addEventListener("finance-lock", onChange);
    window.addEventListener("finance-unlock", onChange);
    return () => {
      window.removeEventListener("finance-pin-change", onChange);
      window.removeEventListener("finance-lock", onChange);
      window.removeEventListener("finance-unlock", onChange);
    };
  }, [refreshPinState]);

  useEffect(() => {
    if (!userId || !pinEnabled) return;

    function onVisibility() {
      if (document.visibilityState === "hidden") {
        noteHidden(userId);
        return;
      }
      if (shouldRelockAfterBackground(userId)) {
        markLocked(userId);
        setLocked(true);
      } else {
        clearHiddenMark(userId);
      }
    }

    function onPageHide() {
      noteHidden(userId);
    }

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [userId, pinEnabled]);

  const unlock = useCallback(() => {
    if (!userId) return;
    markUnlocked(userId);
    setLocked(false);
  }, [userId]);

  const lock = useCallback(() => {
    if (!userId) return;
    markLocked(userId);
    setLocked(true);
  }, [userId]);

  const value = useMemo(
    () => ({
      pinEnabled,
      locked: pinEnabled && locked,
      refreshPinState,
      unlock,
      lock,
    }),
    [pinEnabled, locked, refreshPinState, unlock, lock]
  );

  const showLock =
    status === "authenticated" && ready && pinEnabled && locked && Boolean(userId);

  return (
    <AppLockContext.Provider value={value}>
      {children}
      {showLock && (
        <PinLockScreen
          userId={userId}
          mode="unlock"
          onSuccess={() => unlock()}
        />
      )}
    </AppLockContext.Provider>
  );
}
