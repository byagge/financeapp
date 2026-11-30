"use client";

import {
  ArrowLeft,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Avatar } from "@/components/shared/Avatar";
import { FullScreenLoader } from "@/components/shared/FullScreenLoader";
import { PeriodPills } from "@/components/mobile/PeriodPills";
import { TransactionList } from "@/components/mobile/TransactionList";
import { TransactionSheet } from "@/components/shared/TransactionSheet";
import { useRouter } from "@/i18n/routing";
import type { CurrencyBalance } from "@/lib/balances";
import { formatBalance, formatMoney } from "@/lib/format";
import { dateFnsLocale } from "@/lib/locale";
import { defaultPeriodFilter, type PeriodFilter } from "@/lib/period";
import { isAdminRole, roleLabelKey } from "@/lib/roles";
import { fetchJson, type TxItem } from "@/lib/types";
import { cn } from "@/lib/utils";

type AdminUserDetail = {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    locale: string;
    createdAt: string;
    lastOnlineAt: string | null;
  };
  items: TxItem[];
  summary: { income: number; expense: number; total: number; count: number };
  allTime: { income: number; expense: number; total: number; count: number };
  balances: CurrencyBalance[];
  byPeople: {
    personId: string | null;
    personName: string | null;
    avatarColor: string;
    income: number;
    expense: number;
    total: number;
    count: number;
  }[];
};

const AVATAR_COLORS = [
  "#5B8A7A",
  "#4F6F8A",
  "#8A6B5B",
  "#6B5B8A",
  "#8A5B6B",
  "#5B7A8A",
];

function colorForId(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h + id.charCodeAt(i) * 17) % AVATAR_COLORS.length;
  return AVATAR_COLORS[h];
}

function formatLastOnline(
  value: string | null | undefined,
  locale: string,
  neverLabel: string,
  onlineLabel: string
) {
  if (!value) return neverLabel;
  try {
    const date = parseISO(value);
    if (Date.now() - date.getTime() < 90_000) return onlineLabel;
    return formatDistanceToNow(date, {
      addSuffix: true,
      locale: dateFnsLocale(locale),
    });
  } catch {
    return neverLabel;
  }
}

export function AdminUserPage({ userId }: { userId: string }) {
  const t = useTranslations("admin");
  const tHome = useTranslations("home");
  const locale = useLocale();
  const { data: session, status } = useSession();
  const router = useRouter();
  const qc = useQueryClient();
  const [period, setPeriod] = useState<PeriodFilter>(() =>
    defaultPeriodFilter("week")
  );
  const [selected, setSelected] = useState<TxItem | null>(null);

  useEffect(() => {
    if (status === "loading") return;
    if (!isAdminRole(session?.user?.role)) router.replace("/");
  }, [session, status, router]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-user", userId, period.from, period.to],
    queryFn: () =>
      fetchJson<AdminUserDetail>(
        `/api/admin/users/${encodeURIComponent(userId)}?from=${period.from}&to=${period.to}`
      ),
    enabled: isAdminRole(session?.user?.role),
  });

  const remove = useMutation({
    mutationFn: () =>
      fetchJson(`/api/admin/users?id=${encodeURIComponent(userId)}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      router.replace("/admin");
    },
  });

  const isOnline =
    data?.user.lastOnlineAt &&
    Date.now() - new Date(data.user.lastOnlineAt).getTime() < 90_000;

  const currencyBalances = useMemo(
    () => (data?.balances || []).filter((b) => b.count > 0 || b.total !== 0),
    [data?.balances]
  );

  if (status === "loading" || !isAdminRole(session?.user?.role)) {
    return <FullScreenLoader />;
  }

  if (isLoading && !data) {
    return <FullScreenLoader />;
  }

  if (error || !data) {
    return (
      <div className="py-16 text-center space-y-3">
        <p className="text-muted">{t("userNotFound")}</p>
        <button
          type="button"
          onClick={() => router.push("/admin")}
          className="text-primary font-semibold"
        >
          {t("backToList")}
        </button>
      </div>
    );
  }

  const { user, summary, allTime, items, byPeople } = data;
  const onlineLabel = formatLastOnline(
    user.lastOnlineAt,
    locale,
    t("neverOnline"),
    t("onlineNow")
  );

  return (
    <div className="space-y-5 pb-6 animate-fade-in max-w-2xl">
      <header className="flex items-start gap-3 pt-1">
        <button
          type="button"
          onClick={() => router.push("/admin")}
          className="mt-0.5 w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center shrink-0"
          aria-label={t("backToList")}
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0 flex items-center gap-3">
          <Avatar name={user.name} color={colorForId(user.id)} size={48} />
          <div className="min-w-0 flex-1">
            <h1 className="text-[18px] font-bold tracking-[-0.02em] truncate">
              {user.name}
            </h1>
            <p className="text-[13px] text-muted truncate">{user.email}</p>
            <p
              className={cn(
                "text-[12px] font-medium mt-0.5",
                isOnline ? "text-primary" : "text-muted"
              )}
            >
              {t("lastOnline")}: {onlineLabel}
            </p>
          </div>
          <span
            className={cn(
              "text-[11px] font-semibold rounded-full px-2.5 py-1 shrink-0",
              isAdminRole(user.role)
                ? "bg-primary-soft text-primary"
                : "bg-background text-muted-strong"
            )}
          >
            {t(roleLabelKey(user.role))}
          </span>
        </div>
        {user.id !== session?.user?.id && (
          <button
            type="button"
            className="mt-0.5 w-10 h-10 rounded-full hover:bg-danger-soft text-[#EF4444] flex items-center justify-center shrink-0"
            onClick={() => {
              if (confirm(t("confirmDelete"))) remove.mutate();
            }}
            aria-label={t("confirmDelete")}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </header>

      <div className="sticky top-0 z-30 -mx-5 px-5 py-2.5 bg-background/90 backdrop-blur-md">
        <PeriodPills value={period} onChange={setPeriod} />
      </div>

      <section className="balance-gradient relative text-white rounded-[28px] shadow-[0_18px_40px_rgba(22,163,74,0.28)] overflow-hidden px-5 pt-5 pb-5">
        <div className="text-[15px] text-white/85 font-medium">{t("balance")}</div>
        <div className="mt-1 text-[13px] text-white/65">{t("balanceHint")}</div>
        <div className="mt-4 text-[34px] leading-none font-bold tracking-[-0.03em] tabular-nums truncate">
          {formatBalance(summary.total, locale)}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-black/20 backdrop-blur-sm px-4 py-3.5">
            <div className="text-[14px] text-white/70">{tHome("income")}</div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className="text-[17px] font-semibold tabular-nums">
                {formatBalance(summary.income, locale)}
              </span>
              <TrendingUp className="w-4 h-4 text-[#86EFAC] shrink-0" />
            </div>
          </div>
          <div className="rounded-2xl bg-black/20 backdrop-blur-sm px-4 py-3.5">
            <div className="text-[14px] text-white/70">{tHome("expense")}</div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className="text-[17px] font-semibold tabular-nums">
                {formatBalance(summary.expense, locale)}
              </span>
              <TrendingDown className="w-4 h-4 text-[#FCA5A5] shrink-0" />
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 text-[13px] text-white/75">
          <span>
            {t("opsCount", { count: summary.count })}
          </span>
          <span>
            {t("allTimeTotal")}: {formatBalance(allTime.total, locale)}
          </span>
        </div>
      </section>

      {currencyBalances.length > 0 && (
        <section>
          <h2 className="font-semibold text-[16px] mb-2.5 px-0.5">
            {t("currencies")}
          </h2>
          <div className="flex gap-2 overflow-x-auto scrollbar-none -mx-1 px-1 pb-1">
            {currencyBalances.map((b) => (
              <div
                key={b.currency}
                className="shrink-0 min-w-[132px] bg-card rounded-2xl px-3.5 py-3 shadow-card border border-line"
              >
                <div className="text-[12px] text-muted font-medium">
                  {b.currency}
                </div>
                <div
                  className={cn(
                    "mt-1 text-[15px] font-semibold tabular-nums",
                    b.total >= 0 ? "text-[#16A34A]" : "text-[#EF4444]"
                  )}
                >
                  {formatMoney(b.total, locale, b.currency)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {byPeople.length > 0 && (
        <section>
          <h2 className="font-semibold text-[16px] mb-2.5 px-0.5">
            {t("people")}
          </h2>
          <div className="bg-card rounded-[24px] divide-y divide-line overflow-hidden shadow-card">
            {byPeople.slice(0, 6).map((p) => (
              <div
                key={p.personId || "none"}
                className="flex items-center gap-3 px-4 py-3"
              >
                <Avatar
                  name={p.personName || "—"}
                  color={p.avatarColor}
                  size={40}
                />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[14px] truncate">
                    {p.personName || t("noPerson")}
                  </div>
                  <div className="text-[12px] text-muted">
                    {t("opsCount", { count: p.count })}
                  </div>
                </div>
                <div
                  className={cn(
                    "text-[14px] font-semibold tabular-nums shrink-0",
                    p.total >= 0 ? "text-[#16A34A]" : "text-[#EF4444]"
                  )}
                >
                  {formatBalance(p.total, locale)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="font-semibold text-[18px] tracking-[-0.02em] mb-3 px-0.5">
          {t("transactions")}
        </h2>
        <TransactionList
          items={items}
          showHeader={false}
          onSelect={setSelected}
        />
      </section>

      {selected && (
        <TransactionSheet tx={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
