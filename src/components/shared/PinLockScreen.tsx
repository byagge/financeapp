"use client";

import { Delete, Fingerprint, ScanFace } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  PIN_LENGTH,
  biometricKind,
  isBiometricEnabled,
  verifyBiometric,
  verifyPin,
} from "@/lib/appLock";
import { cn } from "@/lib/utils";

export function PinLockScreen({
  userId,
  mode = "unlock",
  title,
  hint,
  onSuccess,
  onCancel,
  showBiometric = true,
}: {
  userId: string;
  mode?: "unlock" | "setup" | "confirm" | "verify";
  title?: string;
  hint?: string;
  onSuccess: (pin: string) => void;
  onCancel?: () => void;
  showBiometric?: boolean;
}) {
  const t = useTranslations("pin");
  const [digits, setDigits] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const bio = biometricKind();
  const bioAvailable =
    showBiometric &&
    mode === "unlock" &&
    typeof window !== "undefined" &&
    isBiometricEnabled(userId);
  const submitting = useRef(false);

  const fail = useCallback((msg: string) => {
    setError(msg);
    setShake(true);
    setDigits("");
    window.setTimeout(() => setShake(false), 420);
  }, []);

  const submitPin = useCallback(
    async (pin: string) => {
      if (submitting.current) return;
      submitting.current = true;
      setBusy(true);
      setError("");
      try {
        if (mode === "unlock" || mode === "verify") {
          const ok = await verifyPin(userId, pin);
          if (!ok) {
            fail(t("wrong"));
            return;
          }
        }
        onSuccess(pin);
        setDigits("");
      } finally {
        submitting.current = false;
        setBusy(false);
      }
    },
    [fail, mode, onSuccess, t, userId]
  );

  useEffect(() => {
    if (digits.length !== PIN_LENGTH) return;
    void submitPin(digits);
  }, [digits, submitPin]);

  const tryBiometric = useCallback(async () => {
    if (!bioAvailable || busy) return;
    setBusy(true);
    setError("");
    try {
      await verifyBiometric(userId);
      onSuccess("");
    } catch {
      fail(t("bioFailed"));
    } finally {
      setBusy(false);
    }
  }, [bioAvailable, busy, fail, onSuccess, t, userId]);

  useEffect(() => {
    if (mode !== "unlock" || !bioAvailable) return;
    const id = window.setTimeout(() => {
      void tryBiometric();
    }, 350);
    return () => window.clearTimeout(id);
  }, [bioAvailable, mode]); // eslint-disable-line react-hooks/exhaustive-deps -- auto once on mount

  function press(d: string) {
    if (busy || digits.length >= PIN_LENGTH) return;
    setError("");
    setDigits((prev) => (prev + d).slice(0, PIN_LENGTH));
  }

  function backspace() {
    if (busy) return;
    setError("");
    setDigits((prev) => prev.slice(0, -1));
  }

  const heading =
    title ||
    (mode === "setup"
      ? t("createTitle")
      : mode === "confirm"
        ? t("confirmTitle")
        : mode === "verify"
          ? t("verifyTitle")
          : t("unlockTitle"));

  return (
    <div className="fixed inset-0 z-[300] flex flex-col bg-background text-foreground">
      <div className="flex-1 flex flex-col items-center justify-center px-6 pt-[max(2rem,env(safe-area-inset-top))]">
        <h1 className="text-[22px] font-bold tracking-[-0.02em] text-center">
          {heading}
        </h1>
        {hint && (
          <p className="mt-2 text-[14px] text-muted text-center max-w-xs">{hint}</p>
        )}

        <div
          className={cn(
            "mt-10 flex items-center gap-4",
            shake && "animate-pin-shake"
          )}
        >
          {Array.from({ length: PIN_LENGTH }).map((_, i) => (
            <span
              key={i}
              className={cn(
                "w-3.5 h-3.5 rounded-full border-2 transition-colors",
                i < digits.length
                  ? "bg-primary border-primary"
                  : "border-line-strong bg-transparent"
              )}
            />
          ))}
        </div>

        <div className="mt-4 h-5 text-[13px] font-medium text-[#EF4444]">
          {error || "\u00A0"}
        </div>
      </div>

      <div className="px-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-w-sm mx-auto w-full">
        <div className="grid grid-cols-3 gap-y-3 gap-x-4">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <KeyBtn key={d} onClick={() => press(d)} disabled={busy}>
              {d}
            </KeyBtn>
          ))}

          <KeyBtn
            onClick={() => void tryBiometric()}
            disabled={busy || !bioAvailable}
            aria-label={bio === "face" ? t("faceId") : t("fingerprint")}
            muted={!bioAvailable}
          >
            {bioAvailable ? (
              bio === "face" ? (
                <ScanFace className="w-7 h-7" strokeWidth={1.6} />
              ) : (
                <Fingerprint className="w-7 h-7" strokeWidth={1.6} />
              )
            ) : (
              <span className="w-7 h-7" />
            )}
          </KeyBtn>

          <KeyBtn onClick={() => press("0")} disabled={busy}>
            0
          </KeyBtn>

          <KeyBtn
            onClick={backspace}
            disabled={busy}
            aria-label={t("delete")}
          >
            <Delete className="w-7 h-7" strokeWidth={1.6} />
          </KeyBtn>
        </div>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="mt-5 w-full py-3 text-[15px] font-semibold text-muted-strong"
          >
            {t("cancel")}
          </button>
        )}
      </div>
    </div>
  );
}

function KeyBtn({
  children,
  onClick,
  disabled,
  muted,
  "aria-label": ariaLabel,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  muted?: boolean;
  "aria-label"?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        "aspect-square max-h-[76px] rounded-full flex items-center justify-center",
        "text-[28px] font-semibold tabular-nums select-none",
        "bg-card active:bg-surface disabled:opacity-40",
        "border border-line-strong/60 shadow-sm",
        muted && "opacity-0 pointer-events-none border-transparent shadow-none"
      )}
    >
      {children}
    </button>
  );
}
