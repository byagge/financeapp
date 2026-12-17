"use client";

import { ChevronRight, Plus, Search, Shield, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Avatar } from "@/components/shared/Avatar";
import { FullScreenLoader } from "@/components/shared/FullScreenLoader";
import { useRouter } from "@/i18n/routing";
import { formatBalance } from "@/lib/format";
import { dateFnsLocale } from "@/lib/locale";
import { isAdminRole, roleLabelKey } from "@/lib/roles";
import { fetchJson } from "@/lib/types";
import { cn } from "@/lib/utils";

type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  locale: string;
  createdAt: string;
  lastOnlineAt: string | null;
  txCount: number;
  income: number;
  expense: number;
  total: number;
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

export function AdminPage() {
  const t = useTranslations("admin");
  const tAuth = useTranslations("auth");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { data: session, status } = useSession();
  const router = useRouter();
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (status === "loading") return;
    if (!isAdminRole(session?.user?.role)) {
      router.replace("/");
    }
  }, [session, status, router]);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => fetchJson<{ items: AdminUser[] }>("/api/admin/users"),
    enabled: isAdminRole(session?.user?.role),
    refetchInterval: 30_000,
  });

  const create = useMutation({
    mutationFn: () =>
      fetchJson<AdminUser>("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      }),
    onSuccess: (created) => {
      setName("");
      setEmail("");
      setPassword("");
      setOpen(false);
      setError("");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      router.push(`/admin/${created.id}`);
    },
    onError: (err: Error) => {
      setError(err.message === "exists" ? tAuth("exists") : tCommon("error"));
    },
  });

  const items = data?.items || [];
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [items, query]);

  if (status === "loading" || !isAdminRole(session?.user?.role)) {
    return <FullScreenLoader />;
  }

  return (
    <div className="space-y-5 max-w-2xl pb-4 animate-fade-in">
      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold tracking-[-0.02em] flex items-center gap-2">
            <Shield className="w-5 h-5 text-primary shrink-0" />
            {t("title")}
          </h1>
          <p className="text-[13px] text-muted mt-1">
            {t("subtitle")}
            {items.length > 0 ? ` · ${t("employeesCount", { count: items.length })}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-11 h-11 rounded-full bg-primary text-white flex items-center justify-center shrink-0 shadow-[0_10px_24px_rgba(22,163,74,0.28)]"
          aria-label={t("create")}
        >
          <Plus className="w-5 h-5" strokeWidth={2.4} />
        </button>
      </div>

      <div className="flex items-center gap-2 bg-card border border-line rounded-2xl px-3.5 py-3 shadow-card">
        <Search className="w-4 h-4 text-muted shrink-0" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          className="min-w-0 flex-1 bg-transparent outline-none text-[15px] placeholder:text-muted"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="text-muted p-0.5"
            aria-label={tCommon("close")}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="bg-card rounded-[24px] p-8 text-center text-muted">…</div>
      ) : filtered.length === 0 ? (
        <div className="bg-card rounded-[24px] p-8 text-center text-muted">
          {items.length === 0 ? t("empty") : t("searchEmpty")}
        </div>
      ) : (
        <div className="bg-card rounded-[24px] divide-y divide-line overflow-hidden shadow-card">
          {filtered.map((u) => {
            const onlineLabel = formatLastOnline(
              u.lastOnlineAt,
              locale,
              t("neverOnline"),
              t("onlineNow")
            );
            const isOnline =
              u.lastOnlineAt &&
              Date.now() - new Date(u.lastOnlineAt).getTime() < 90_000;

            return (
              <button
                key={u.id}
                type="button"
                onClick={() => router.push(`/admin/${u.id}`)}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-background hover:bg-background/70 transition-colors"
              >
                <div className="relative shrink-0">
                  <Avatar name={u.name} color={colorForId(u.id)} size={48} />
                  {isOnline && (
                    <span className="absolute bottom-0.5 right-0.5 w-3 h-3 rounded-full bg-[#16A34A] border-2 border-card" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <div className="font-semibold truncate text-[15px]">
                      {u.name}
                    </div>
                    <span
                      className={cn(
                        "text-[10px] font-semibold rounded-full px-2 py-0.5 shrink-0",
                        isAdminRole(u.role)
                          ? "bg-primary-soft text-primary"
                          : "bg-background text-muted-strong"
                      )}
                    >
                      {t(roleLabelKey(u.role))}
                    </span>
                  </div>
                  <div className="text-[12px] text-muted truncate mt-0.5">
                    {u.email}
                  </div>
                  <div
                    className={cn(
                      "mt-1 text-[11px] font-medium truncate",
                      isOnline ? "text-primary" : "text-muted"
                    )}
                  >
                    {onlineLabel}
                    {u.txCount > 0 ? ` · ${t("opsCount", { count: u.txCount })}` : ""}
                  </div>
                </div>
                <div className="text-right shrink-0 pl-1">
                  <div
                    className={cn(
                      "text-[14px] font-semibold tabular-nums",
                      u.total >= 0 ? "text-[#16A34A]" : "text-[#EF4444]"
                    )}
                  >
                    {formatBalance(u.total, locale)}
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted ml-auto mt-1 opacity-50" />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label={tCommon("close")}
            onClick={() => {
              setOpen(false);
              setError("");
            }}
          />
          <form
            className="relative z-10 w-full max-w-md bg-card rounded-t-[28px] sm:rounded-[28px] p-5 space-y-3 shadow-card animate-fade-in"
            onSubmit={(e) => {
              e.preventDefault();
              setError("");
              create.mutate();
            }}
          >
            <div className="flex items-center justify-between gap-3 mb-1">
              <h2 className="text-[18px] font-bold tracking-[-0.02em]">
                {t("createTitle")}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setError("");
                }}
                className="w-9 h-9 rounded-full bg-background flex items-center justify-center text-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] text-muted -mt-1 mb-1">{t("createHint")}</p>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tAuth("name")}
              required
              className="w-full min-w-0 bg-background rounded-xl px-4 py-3.5 outline-none"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={tAuth("email")}
              required
              className="w-full min-w-0 bg-background rounded-xl px-4 py-3.5 outline-none"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tAuth("password")}
              required
              minLength={10}
              className="w-full min-w-0 bg-background rounded-xl px-4 py-3.5 outline-none"
            />
            {error && <p className="text-sm text-[#EF4444]">{error}</p>}
            <button
              type="submit"
              disabled={create.isPending}
              className="w-full rounded-2xl px-4 py-3.5 font-semibold text-white bg-primary disabled:opacity-60"
            >
              {create.isPending ? "…" : t("save")}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
