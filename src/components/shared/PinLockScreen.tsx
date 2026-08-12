"use client";

import { Delete, Fingerprint, ScanFace } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  PIN_LENGTH,
  biometricErrorCode,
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
  const [bioReady, setBioReady] = useState(false);
  const bio = biometricKind();
  const submitting = useRef(false);

  useEffect(() => {
    setBioReady(
      showBiometric && mode === "unlock" && isBiometricEnabled(userId)
    );
  }, [showBiometric, mode, userId]);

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
    if (!bioReady || busy) return;
    setBusy(true);
    setError("");
    try {
      await verifyBiometric(userId);
      onSuccess("");
    } catch (err) {
      const code = biometricErrorCode(err);
      if (code === "cancelled") {
        setError("");
      } else if (code === "insecure") {
        fail(t("bioInsecure"));
      } else {
        fail(t("bioFailed"));
      }
    } finally {
      setBusy(false);
    }
  }, [bioReady, busy, fail, onSuccess, t, userId]);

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
        {!hint && bioReady && (
          <p className="mt-2 text-[14px] text-muted text-center max-w-xs">
            {bio === "face" ? t("tapFaceId") : t("tapFingerprint")}
          </p>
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
            disabled={busy || !bioReady}
            aria-label={bio === "face" ? t("faceId") : t("fingerprint")}
            muted={!bioReady}
            accent={bioReady}
          >
            {bioReady ? (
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
  accent,
  "aria-label": ariaLabel,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  muted?: boolean;
  accent?: boolean;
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
        accent && "text-primary border-primary/40 bg-primary-soft",
        muted && "opacity-0 pointer-events-none border-transparent shadow-none"
      )}
    >
      {children}
    </button>
  );
}
