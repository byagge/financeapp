import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { db } from "@/db";
import { categories, transactions, users } from "@/db/schema";
import { requireAdmin } from "@/lib/api";
import { adminRank, canManageUser, canSeeUserInAdmin } from "@/lib/roles";
import { decryptField } from "@/lib/security/crypto";
import { encName } from "@/lib/secureData";
import { nowISO } from "@/lib/utils";

const createSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email(),
  password: z.string().min(10).max(100),
  locale: z.enum(["ru", "uz", "uz-Latn", "ky", "en"]).optional(),
});

const DEFAULT_CATEGORIES = [
  { ru: "Зарплата", uz: "Маош" },
  { ru: "Еда", uz: "Овқат" },
  { ru: "Транспорт", uz: "Транспорт" },
  { ru: "Прочее", uz: "Бошқа" },
];

export async function GET(req: Request) {
  const authResult = await requireAdmin(req);
  if ("error" in authResult) return authResult.error;

  const items = db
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
    .orderBy(asc(users.createdAt))
    .all()
    .filter((u) => canSeeUserInAdmin(authResult.role, u.role));

  const totals = db
    .select({
      userId: transactions.userId,
      txCount: sql<number>`count(*)`,
      income: sql<number>`coalesce(sum(${transactions.income} * ${transactions.exchangeRate}), 0)`,
      expense: sql<number>`coalesce(sum(${transactions.expense} * ${transactions.exchangeRate}), 0)`,
    })
    .from(transactions)
    .groupBy(transactions.userId)
    .all();

  const byUser = new Map(
    totals.map((t) => [
      t.userId,
      {
        txCount: Number(t.txCount ?? 0),
        income: Number(t.income ?? 0),
        expense: Number(t.expense ?? 0),
      },
    ])
  );

  return NextResponse.json({
    items: items.map((u) => {
      const stats = byUser.get(u.id) || { txCount: 0, income: 0, expense: 0 };
      return {
        ...u,
        name: decryptField(u.name),
        txCount: stats.txCount,
        income: stats.income,
        expense: stats.expense,
        total: stats.income - stats.expense,
      };
    }),
  });
}

export async function POST(req: Request) {
  const authResult = await requireAdmin(req);
  if ("error" in authResult) return authResult.error;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid data" }, { status: 400 });
    }

    const email = parsed.data.email.toLowerCase().trim();
    const existing = db.select().from(users).where(eq(users.email, email)).get();
    if (existing) {
      return NextResponse.json({ error: "exists" }, { status: 409 });
    }

    const id = nanoid();
    const passwordHash = await hash(parsed.data.password, 12);
    const locale = parsed.data.locale ?? "ru";
    const createdAt = nowISO();

    // Admins can only create employees (users below everyone).
    db.insert(users)
      .values({
        id,
        name: encName(parsed.data.name),
        email,
        passwordHash,
        role: "user",
        locale,
        createdAt,
      })
      .run();

    for (const cat of DEFAULT_CATEGORIES) {
      db.insert(categories)
        .values({
          id: nanoid(),
          userId: id,
          name: encName(locale === "uz" ? cat.uz : cat.ru),
          createdAt,
        })
        .run();
    }

    return NextResponse.json(
      {
        id,
        name: parsed.data.name.trim(),
        email,
        role: "user",
        locale,
        createdAt,
        lastOnlineAt: null,
        txCount: 0,
        income: 0,
        expense: 0,
        total: 0,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const authResult = await requireAdmin(req);
  if ("error" in authResult) return authResult.error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  if (id === authResult.userId) {
    return NextResponse.json({ error: "Cannot delete yourself" }, { status: 400 });
  }

  const target = db.select().from(users).where(eq(users.id, id)).get();
  if (!target) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!canManageUser(authResult.role, target.role, authResult.userId, id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Viewer must be strictly above target (not self — already blocked).
  if (adminRank(authResult.role) >= adminRank(target.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (target.role === "superadmin") {
    const supersLeft = db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(and(eq(users.role, "superadmin"), ne(users.id, id)))
      .get();
    if (Number(supersLeft?.count ?? 0) < 1) {
      return NextResponse.json({ error: "Cannot delete last admin" }, { status: 400 });
    }
  }

  db.delete(users).where(eq(users.id, id)).run();
  return NextResponse.json({ ok: true });
}
