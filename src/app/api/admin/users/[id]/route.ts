import { NextResponse } from "next/server";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  categories,
  people,
  transactions,
  userCurrencies,
  users,
} from "@/db/schema";
import { requireAdmin } from "@/lib/api";
import { groupBalancesByCurrency } from "@/lib/balances";
import { canSeeUserInAdmin } from "@/lib/roles";
import { decryptField } from "@/lib/security/crypto";
import { decryptTxRow } from "@/lib/secureData";
import type { TxItem } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const authResult = await requireAdmin(req);
  if ("error" in authResult) return authResult.error;

  const { id } = await ctx.params;
  const user = db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      locale: users.locale,
      createdAt: users.createdAt,
      lastOnlineAt: users.lastOnlineAt,
    })
    .from(users)
    .where(eq(users.id, id))
    .get();

  if (!user) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Never expose a peer or someone above this admin.
  if (!canSeeUserInAdmin(authResult.role, user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from") || undefined;
  const to = searchParams.get("to") || undefined;

  const conditions = [eq(transactions.userId, id)];
  if (from) conditions.push(gte(transactions.date, from));
  if (to) conditions.push(lte(transactions.date, to));

  const rows = db
    .select({
      id: transactions.id,
      name: transactions.name,
      income: transactions.income,
      expense: transactions.expense,
      currency: transactions.currency,
      exchangeRate: transactions.exchangeRate,
      note: transactions.note,
      date: transactions.date,
      createdAt: transactions.createdAt,
      personId: transactions.personId,
      categoryId: transactions.categoryId,
      personName: people.name,
      personColor: people.avatarColor,
      categoryName: categories.name,
    })
    .from(transactions)
    .leftJoin(people, eq(transactions.personId, people.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(and(...conditions))
    .orderBy(desc(transactions.date), desc(transactions.createdAt))
    .all()
    .map((r) => decryptTxRow(r));

  const income = rows.reduce(
    (s, r) => s + (r.income || 0) * (r.exchangeRate || 1),
    0
  );
  const expense = rows.reduce(
    (s, r) => s + (r.expense || 0) * (r.exchangeRate || 1),
    0
  );

  const wallet = db
    .select({ currency: userCurrencies.currency })
    .from(userCurrencies)
    .where(eq(userCurrencies.userId, id))
    .all()
    .map((r) => r.currency);

  const items = rows as TxItem[];
  const balances = groupBalancesByCurrency(items, wallet);

  const kgsIncome = sql`${transactions.income} * ${transactions.exchangeRate}`;
  const kgsExpense = sql`${transactions.expense} * ${transactions.exchangeRate}`;

  const byPeople = db
    .select({
      personId: transactions.personId,
      personName: people.name,
      avatarColor: people.avatarColor,
      income: sql<number>`coalesce(sum(${kgsIncome}), 0)`,
      expense: sql<number>`coalesce(sum(${kgsExpense}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(transactions)
    .leftJoin(people, eq(transactions.personId, people.id))
    .where(and(...conditions))
    .groupBy(transactions.personId, people.name, people.avatarColor)
    .all()
    .map((r) => ({
      personId: r.personId,
      personName: r.personName ? decryptField(r.personName) : null,
      avatarColor: r.avatarColor || "#A5B4FC",
      income: Number(r.income),
      expense: Number(r.expense),
      total: Number(r.income) - Number(r.expense),
      count: Number(r.count),
    }))
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total));

  const allTime = db
    .select({
      income: sql<number>`coalesce(sum(${transactions.income} * ${transactions.exchangeRate}), 0)`,
      expense: sql<number>`coalesce(sum(${transactions.expense} * ${transactions.exchangeRate}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(transactions)
    .where(eq(transactions.userId, id))
    .get();

  const allIncome = Number(allTime?.income ?? 0);
  const allExpense = Number(allTime?.expense ?? 0);

  return NextResponse.json({
    user: { ...user, name: decryptField(user.name) },
    items,
    summary: {
      income,
      expense,
      total: income - expense,
      count: rows.length,
    },
    allTime: {
      income: allIncome,
      expense: allExpense,
      total: allIncome - allExpense,
      count: Number(allTime?.count ?? 0),
    },
    balances,
    byPeople,
  });
}
