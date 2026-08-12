"use client";

import { ChevronLeft, ChevronRight, Eye, EyeOff } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useAppLock } from "@/components/providers/AppLockProvider";
import {
  ThemePreference,
  useTheme,
} from "@/components/providers/ThemeProvider";
import { LocaleFlag } from "@/components/shared/LocaleFlag";
import { PinLockScreen } from "@/components/shared/PinLockScreen";
import {
  localeFlagCountry,
  localeNativeName,
  locales,
  type AppLocale,
} from "@/i18n/locales";
import { Link, useRouter } from "@/i18n/routing";
import { useHideBalance } from "@/hooks/useHideBalance";
import { useWeatherCity } from "@/hooks/useWeather";
import {
  biometricKind,
  biometricErrorCode,
  clearPin,
  disableBiometric,
  hasPin,
  isBiometricAvailable,
  isBiometricEnabled,
  isSecureAppContext,
  registerBiometric,
  setPin,
} from "@/lib/appLock";
import {
  WEATHER_CITIES,
  cityLabel,
  type WeatherCityId,
} from "@/lib/weatherCities";

type PinFlow =
  | null
  | "setup"
  | "confirm"
  | "disable"
  | "change-verify"
  | "change-setup"
  | "change-confirm";

export function SettingsPage() {
  const t = useTranslations("settings");
  const tProfile = useTranslations("profile");
  const tCommon = useTranslations("common");
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const { data: session, update } = useSession();
  const { hidden, setHidden } = useHideBalance();
  const { preference, setPreference } = useTheme();
  const { cityId, setCityId } = useWeatherCity();
  const { refreshPinState } = useAppLock();
  const qc = useQueryClient();
  const userId = session?.user?.id || "";

  const [langOpen, setLangOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  const [passOpen, setPassOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [passMsg, setPassMsg] = useState("");
  const [passError, setPassError] = useState("");
  const [savingPass, setSavingPass] = useState(false);

  const [pinOn, setPinOn] = useState(false);
  const [bioOn, setBioOn] = useState(false);
  const [bioSupported, setBioSupported] = useState(false);
  const [bioKind, setBioKind] = useState<"face" | "fingerprint">("fingerprint");
  const [bioBusy, setBioBusy] = useState(false);
  const [bioMsg, setBioMsg] = useState("");
  const [bioError, setBioError] = useState("");
  const [pinFlow, setPinFlow] = useState<PinFlow>(null);
  const [pendingPin, setPendingPin] = useState("");
  const [pinMismatch, setPinMismatch] = useState(false);

  useEffect(() => {
    if (!userId) return;
    setPinOn(hasPin(userId));
    setBioOn(isBiometricEnabled(userId));
    setBioKind(biometricKind());
    void isBiometricAvailable().then(setBioSupported);
  }, [userId, pinFlow]);

  function bioErrorText(code: string) {
    switch (code) {
      case "cancelled":
        return t("bioCancelled");
      case "unsupported":
        return t("bioUnsupported");
      case "insecure":
        return t("bioInsecure");
      case "already":
        return t("bioAlready");
      case "noPin":
        return t("bioNeedPin");
      default:
        return t("bioFailed");
    }
  }

  async function toggleBiometric(enable: boolean) {
    if (!userId || bioBusy) return;
    setBioBusy(true);
    setBioError("");
    setBioMsg("");
    try {
      if (enable) {
        await registerBiometric(
          userId,
          session?.user?.email || userId,
          session?.user?.name || "User"
        );
        setBioOn(true);
        setBioMsg(t("bioEnabled"));
        refreshPinState();
      } else {
        await disableBiometric(userId);
        setBioOn(false);
        setBioMsg("");
        refreshPinState();
      }
    } catch (err) {
      const code = biometricErrorCode(err);
      if (code !== "cancelled") setBioError(bioErrorText(code));
      setBioOn(isBiometricEnabled(userId));
    } finally {
      setBioBusy(false);
    }
  }

  async function changeLocale(next: AppLocale) {
    await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: next }),
    });
    await update({ locale: next });
    setLangOpen(false);
    router.replace("/settings", { locale: next });
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setSavingPass(true);
    setPassError("");
    setPassMsg("");
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPassError(
          data.error === "invalidPassword"
            ? tProfile("invalidPassword")
            : tCommon("error")
        );
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setPassMsg(tProfile("passwordSaved"));
      setTimeout(() => setPassOpen(false), 800);
    } catch {
      setPassError(tCommon("error"));
    } finally {
      setSavingPass(false);
    }
  }

  const themeLabel =
    preference === "light"
      ? t("themeLight")
      : preference === "dark"
        ? t("themeDark")
        : t("themeSystem");

  const langLabel = localeNativeName[locale];

  const cityDisplay = cityLabel(
    WEATHER_CITIES.find((c) => c.id === cityId) || WEATHER_CITIES[0],
    locale
  );

  const themeOptions: { id: ThemePreference; label: string }[] = [
    { id: "system", label: t("themeSystem") },
    { id: "light", label: t("themeLight") },
    { id: "dark", label: t("themeDark") },
  ];

  function pickCity(next: Exclude<WeatherCityId, "auto">) {
    setCityId(next);
    setCityOpen(false);
    qc.invalidateQueries({ queryKey: ["weather"] });
  }

  async function handlePinSuccess(pin: string) {
    if (!userId) return;
    setPinMismatch(false);

    if (pinFlow === "setup") {
      setPendingPin(pin);
      setPinFlow("confirm");
      return;
    }

    if (pinFlow === "confirm") {
      if (pin !== pendingPin) {
        setPinMismatch(true);
        setPendingPin("");
        setPinFlow("setup");
        return;
      }
      await setPin(userId, pin);
      setPinOn(true);
      setPinFlow(null);
      setPendingPin("");
      refreshPinState();
      setBioError("");
      setBioMsg(t("bioAfterPin"));
      return;
    }

    if (pinFlow === "disable") {
      clearPin(userId);
      setPinOn(false);
      setBioOn(false);
      setPinFlow(null);
      refreshPinState();
      return;
    }

    if (pinFlow === "change-verify") {
      setPinFlow("change-setup");
      return;
    }

    if (pinFlow === "change-setup") {
      setPendingPin(pin);
      setPinFlow("change-confirm");
      return;
    }

    if (pinFlow === "change-confirm") {
      if (pin !== pendingPin) {
        setPinMismatch(true);
        setPendingPin("");
        setPinFlow("change-setup");
        return;
      }
      await setPin(userId, pin);
      setPinFlow(null);
      setPendingPin("");
      refreshPinState();
    }
  }

  const pinOverlay =
    pinFlow && userId ? (
      <PinLockScreen
        key={`${pinFlow}-${pinMismatch ? "m" : "ok"}`}
        userId={userId}
        mode={
          pinFlow === "disable" || pinFlow === "change-verify"
            ? "verify"
            : pinFlow === "confirm" || pinFlow === "change-confirm"
              ? "confirm"
              : "setup"
        }
        title={
          pinMismatch
            ? t("pinMismatch")
            : pinFlow === "disable"
              ? t("pinDisableTitle")
              : pinFlow === "change-verify"
                ? t("pinCurrentTitle")
                : undefined
        }
        hint={
          pinFlow === "setup" || pinFlow === "change-setup"
            ? t("pinCreateHint")
            : pinFlow === "confirm" || pinFlow === "change-confirm"
              ? t("pinConfirmHint")
              : undefined
        }
        showBiometric={false}
        onSuccess={(pin) => void handlePinSuccess(pin)}
        onCancel={() => {
          setPinFlow(null);
          setPendingPin("");
          setPinMismatch(false);
        }}
      />
    ) : null;

  return (
    <div className="space-y-5 pb-6 max-w-lg">
      {pinOverlay}
      <header className="flex items-center gap-2 pt-1 -ml-1">
        <Link
          href="/more"
          className="w-10 h-10 flex items-center justify-center text-[#16A34A]"
          aria-label={tCommon("back")}
        >
          <ChevronLeft className="w-7 h-7" strokeWidth={2} />
        </Link>
        <h1 className="text-[20px] font-bold tracking-[-0.02em]">{t("title")}</h1>
      </header>

      <section>
        <h2 className="text-[13px] font-semibold text-muted px-1 mb-2">
          {t("interface")}
        </h2>
        <div className="bg-card rounded-[22px] overflow-hidden shadow-card divide-y divide-line">
          <button
            type="button"
            onClick={() => setLangOpen(true)}
            className="w-full flex items-center gap-3 px-4 py-4 text-left active:bg-surface"
          >
            <LocaleFlag country={localeFlagCountry[locale]} size={24} />
            <span className="flex-1 font-medium text-[15px]">{t("language")}</span>
            <span className="text-[14px] text-muted">{langLabel}</span>
            <ChevronRight className="w-4 h-4 text-muted shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => setThemeOpen(true)}
            className="w-full flex items-center gap-3 px-4 py-4 text-left active:bg-surface"
          >
            <span className="flex-1 font-medium text-[15px]">{t("theme")}</span>
            <span className="text-[14px] text-muted">{themeLabel}</span>
            <ChevronRight className="w-4 h-4 text-muted shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => setCityOpen(true)}
            className="w-full flex items-center gap-3 px-4 py-4 text-left active:bg-surface"
          >
            <span className="flex-1 font-medium text-[15px]">{t("city")}</span>
            <span className="text-[14px] text-muted shrink-0 max-w-[40%] truncate">
              {cityDisplay}
            </span>
            <ChevronRight className="w-4 h-4 text-muted shrink-0" />
          </button>
        </div>
      </section>

      <section>
        <h2 className="text-[13px] font-semibold text-muted px-1 mb-2">
          {t("security")}
        </h2>
        <div className="bg-card rounded-[22px] overflow-hidden shadow-card divide-y divide-line">
          <button
            type="button"
            onClick={() => {
              setPassOpen(true);
              setPassMsg("");
              setPassError("");
              setShowCurrent(false);
              setShowNew(false);
              setCurrentPassword("");
              setNewPassword("");
            }}
            className="w-full flex items-center gap-3 px-4 py-4 text-left active:bg-surface"
          >
            <span className="flex-1 font-medium text-[15px]">{t("password")}</span>
            <span className="text-[14px] text-muted">{t("change")}</span>
            <ChevronRight className="w-4 h-4 text-muted shrink-0" />
          </button>

          <div className="flex items-center gap-3 px-4 py-4">
            <div className="flex-1 min-w-0">
              <div className="font-medium text-[15px]">{t("pin")}</div>
              <div className="text-[12px] text-muted mt-0.5">
                {t("pinHint")}
              </div>
            </div>
            <Toggle
              checked={pinOn}
              onChange={(v) => {
                if (v) {
                  setPinFlow("setup");
                  setPendingPin("");
                } else if (pinOn) {
                  setPinFlow("disable");
                }
              }}
            />
          </div>

          {pinOn && (
            <button
              type="button"
              onClick={() => {
                setPinFlow("change-verify");
                setPendingPin("");
              }}
              className="w-full flex items-center gap-3 px-4 py-4 text-left active:bg-surface"
            >
              <span className="flex-1 font-medium text-[15px]">{t("changePin")}</span>
              <ChevronRight className="w-4 h-4 text-muted shrink-0" />
            </button>
          )}

          {pinOn && (
            <div className="px-4 py-4 space-y-2">
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-[15px]">
                    {bioKind === "face" ? t("faceId") : t("fingerprint")}
                  </div>
                  <div className="text-[12px] text-muted mt-0.5">
                    {bioSupported
                      ? t("biometricHint")
                      : isSecureAppContext()
                        ? t("bioUnsupported")
                        : t("bioInsecure")}
                  </div>
                </div>
                <Toggle
                  checked={bioOn}
                  onChange={(v) => {
                    if (!bioSupported && v) {
                      setBioError(
                        isSecureAppContext()
                          ? t("bioUnsupported")
                          : t("bioInsecure")
                      );
                      return;
                    }
                    void toggleBiometric(v);
                  }}
                />
              </div>
              {bioBusy && (
                <p className="text-[12px] text-muted">{t("bioPrompt")}</p>
              )}
              {bioMsg && !bioError && (
                <p className="text-[12px] text-[#16A34A]">{bioMsg}</p>
              )}
              {bioError && (
                <p className="text-[12px] text-[#EF4444]">{bioError}</p>
              )}
            </div>
          )}

          <div className="flex items-center gap-3 px-4 py-4">
            <div className="flex-1 min-w-0">
              <div className="font-medium text-[15px]">{t("hideBalance")}</div>
              <div className="text-[12px] text-muted mt-0.5">
                {t("hideBalanceHint")}
              </div>
            </div>
            <Toggle checked={hidden} onChange={setHidden} />
          </div>
        </div>
      </section>

      {langOpen && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-[100] bg-black/40"
            aria-label={tCommon("close")}
            onClick={() => setLangOpen(false)}
          />
          <div className="fixed inset-x-0 bottom-0 z-[110] mx-auto max-w-xl rounded-t-[24px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl animate-sheet">
            <div className="mx-auto w-10 h-1 rounded-full bg-line-strong mb-4" />
            <div className="font-bold text-[18px] mb-4">{t("language")}</div>
            <div className="space-y-2 max-h-[60dvh] overflow-y-auto">
              {locales.map((code) => {
                const active = locale === code;
                const label = localeNativeName[code];
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => changeLocale(code)}
                    className={`w-full rounded-2xl py-3.5 px-4 font-semibold border flex items-center gap-3 text-left ${
                      active
                        ? "bg-[#16A34A] text-white border-[#16A34A]"
                        : "bg-background border-transparent text-foreground"
                    }`}
                  >
                    <LocaleFlag country={localeFlagCountry[code]} size={26} />
                    <span className="flex-1">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {themeOpen && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-[100] bg-black/40"
            aria-label={tCommon("close")}
            onClick={() => setThemeOpen(false)}
          />
          <div className="fixed inset-x-0 bottom-0 z-[110] mx-auto max-w-xl rounded-t-[24px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl animate-sheet">
            <div className="mx-auto w-10 h-1 rounded-full bg-line-strong mb-4" />
            <div className="font-bold text-[18px] mb-4">{t("theme")}</div>
            <div className="space-y-2">
              {themeOptions.map((opt) => {
                const active = preference === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setPreference(opt.id);
                      setThemeOpen(false);
                    }}
                    className={`w-full rounded-2xl py-3.5 font-semibold border ${
                      active
                        ? "bg-[#16A34A] text-white border-[#16A34A]"
                        : "bg-background border-transparent text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {cityOpen && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-[100] bg-black/40"
            aria-label={tCommon("close")}
            onClick={() => setCityOpen(false)}
          />
          <div className="fixed inset-x-0 bottom-0 z-[110] mx-auto max-w-xl rounded-t-[24px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl animate-sheet">
            <div className="mx-auto w-10 h-1 rounded-full bg-line-strong mb-4" />
            <div className="font-bold text-[18px] mb-4">{t("city")}</div>
            <div className="space-y-2 max-h-[55dvh] overflow-y-auto">
              {WEATHER_CITIES.map((c) => {
                const active = cityId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => pickCity(c.id)}
                    className={`w-full rounded-2xl py-3.5 px-4 font-semibold border text-left ${
                      active
                        ? "bg-[#16A34A] text-white border-[#16A34A]"
                        : "bg-background border-transparent text-foreground"
                    }`}
                  >
                    {cityLabel(c, locale)}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {passOpen && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-[100] bg-black/40"
            aria-label={tCommon("close")}
            onClick={() => setPassOpen(false)}
          />
          <div className="fixed inset-x-0 bottom-0 z-[110] mx-auto max-w-xl rounded-t-[24px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl animate-sheet">
            <div className="mx-auto w-10 h-1 rounded-full bg-line-strong mb-4" />
            <div className="font-bold text-[18px] mb-4">{tProfile("changePassword")}</div>
            <form onSubmit={savePassword} className="space-y-3">
              <div className="relative">
                <input
                  type={showCurrent ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={tProfile("currentPassword")}
                  required
                  autoComplete="current-password"
                  className="w-full bg-background rounded-xl pl-4 pr-12 py-3.5 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted"
                  aria-label={showCurrent ? "Hide password" : "Show password"}
                >
                  {showCurrent ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showNew ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={tProfile("newPassword")}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className="w-full bg-background rounded-xl pl-4 pr-12 py-3.5 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted"
                  aria-label={showNew ? "Hide password" : "Show password"}
                >
                  {showNew ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
              {passError && (
                <p className="text-sm text-[#EF4444]">{passError}</p>
              )}
              {passMsg && <p className="text-sm text-[#16A34A]">{passMsg}</p>}
              <button
                type="submit"
                disabled={savingPass}
                className="w-full rounded-full py-3.5 font-semibold text-white bg-[#16A34A] disabled:opacity-60"
              >
                {savingPass ? "…" : tProfile("savePassword")}
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-[48px] h-[28px] rounded-full transition-colors shrink-0 ${
        checked ? "bg-[#16A34A]" : "bg-line-strong"
      }`}
    >
      <span
        className={`absolute top-[3px] left-[3px] w-[22px] h-[22px] rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[20px]" : "translate-x-0"
        }`}
      />
    </button>
  );
}
