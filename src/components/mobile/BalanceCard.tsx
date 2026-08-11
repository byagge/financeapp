"use client";

import {
  ChevronRight,
  Eye,
  EyeOff,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import { useDisplayCurrency } from "@/components/providers/DisplayCurrencyProvider";
import { useHideBalance } from "@/hooks/useHideBalance";
import { getCurrencyInfo } from "@/lib/currency";
import { formatBalance } from "@/lib/format";
import { cn } from "@/lib/utils";

export function BalanceCard({
  total,
  income,
  expense,
  from,
  to,
}: {
  total: number;
  income: number;
  expense: number;
  from: string;
  to: string;
}) {
  const t = useTranslations("home");
  const locale = useLocale();
  const router = useRouter();
  const { hidden: compact, toggle } = useHideBalance();
  const { currency, convertFromKgs } = useDisplayCurrency();
  const currencyName = getCurrencyInfo(currency, locale)?.name || currency;

  const displayTotal = convertFromKgs(total);
  const displayIncome = convertFromKgs(income);
  const displayExpense = convertFromKgs(expense);

  function openBalances() {
    router.push(`/balances?from=${from}&to=${to}`);
  }

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={openBalances}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openBalances();
        }
      }}
      className={cn(
        "balance-gradient relative text-white shadow-[0_18px_40px_rgba(22,163,74,0.28)] active:scale-[0.985] cursor-pointer overflow-hidden",
        "transition-[border-radius,box-shadow] duration-300 ease-out",
        compact ? "rounded-[18px]" : "rounded-[28px]"
      )}
      aria-label={t("tapCurrencies")}
      aria-expanded={!compact}
    >
      <div
        className={cn(
          "relative z-10 flex items-center gap-2 transition-[padding] duration-300 ease-out",
          compact ? "px-3 py-2" : "px-5 pt-5 pb-0"
        )}
      >
        <div
          className={cn(
            "min-w-0 flex-1 transition-opacity duration-200",
            compact ? "opacity-100" : "opacity-0 absolute pointer-events-none"
          )}
        >
          <div className="text-[18px] leading-none font-bold tracking-[-0.03em] tabular-nums truncate">
            {formatBalance(displayTotal, locale, currency)}
          </div>
        </div>

        <div
          className={cn(
            "min-w-0 flex-1 transition-opacity duration-200",
            compact ? "opacity-0 absolute pointer-events-none" : "opacity-100"
          )}
        >
          <div className="text-[15px] text-white/85 font-medium">{t("balance")}</div>
          <div className="mt-1 text-[13px] text-white/65 leading-snug">
            {t("balanceHint", { currency: currencyName })}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
            className={cn(
              "rounded-full bg-white/15 flex items-center justify-center text-white transition-[width,height] duration-300",
              compact ? "w-8 h-8" : "w-10 h-10"
            )}
            aria-label={compact ? t("show") : t("hide")}
          >
            {compact ? (
              <EyeOff className="w-4 h-4" />
            ) : (
              <Eye className="w-5 h-5" />
            )}
          </button>
          <div
            className={cn(
              "rounded-full bg-white/15 flex items-center justify-center transition-[width,height] duration-300",
              compact ? "w-8 h-8" : "w-10 h-10"
            )}
          >
            <ChevronRight
              className={cn("text-white", compact ? "w-4 h-4" : "w-5 h-5")}
              strokeWidth={2.2}
            />
          </div>
        </div>
      </div>

      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-out",
          compact ? "grid-rows-[0fr]" : "grid-rows-[1fr]"
        )}
      >
        <div className="overflow-hidden min-h-0">
          <div
            className={cn(
              "relative z-10 px-5 pb-5 transition-opacity duration-200",
              compact ? "opacity-0" : "opacity-100"
            )}
          >
            <div className="mt-5 text-[36px] leading-none font-bold tracking-[-0.03em] truncate">
              {formatBalance(displayTotal, locale, currency)}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-black/20 backdrop-blur-sm px-4 py-3.5">
                <div className="text-[14px] text-white/70">{t("income")}</div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="text-[17px] font-semibold tabular-nums">
                    {formatBalance(displayIncome, locale, currency)}
                  </span>
                  <TrendingUp className="w-4 h-4 text-[#86EFAC] shrink-0" />
                </div>
              </div>
              <div className="rounded-2xl bg-black/20 backdrop-blur-sm px-4 py-3.5">
                <div className="text-[14px] text-white/70">{t("expense")}</div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="text-[17px] font-semibold tabular-nums">
                    {formatBalance(displayExpense, locale, currency)}
                  </span>
                  <TrendingDown className="w-4 h-4 text-[#FCA5A5] shrink-0" />
                </div>
              </div>
            </div>

            <div className="mt-4 w-full flex items-center justify-between gap-3 rounded-2xl bg-card text-primary px-4 py-3.5 font-semibold text-[15px]">
              <span className="leading-snug">{t("tapCurrencies")}</span>
              <span className="w-8 h-8 rounded-full bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <ChevronRight className="w-5 h-5" strokeWidth={2.4} />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
