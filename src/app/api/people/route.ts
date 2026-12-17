import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { db } from "@/db";
import { people, transactions } from "@/db/schema";
import { requireUser } from "@/lib/api";
import { decryptField } from "@/lib/security/crypto";
import { encName } from "@/lib/secureData";
import { nowISO, randomAvatarColor } from "@/lib/utils";

const schema = z.object({
  id: z.string().min(8).max(40).optional(),
  name: z.string().min(1).max(100),
  avatarColor: z.string().optional(),
});

export async function GET(req: Request) {
  const authResult = await requireUser(req);
  if ("error" in authResult) return authResult.error;

  const rows = db
    .select({
      id: people.id,
      name: people.name,
      avatarColor: people.avatarColor,
      createdAt: people.createdAt,
      income: sql<number>`coalesce(sum(${transactions.income} * ${transactions.exchangeRate}), 0)`,
      expense: sql<number>`coalesce(sum(${transactions.expense} * ${transactions.exchangeRate}), 0)`,
    })
    .from(people)
    .leftJoin(
      transactions,
      and(
        eq(transactions.personId, people.id),
        eq(transactions.userId, authResult.userId)
      )
    )
    .where(eq(people.userId, authResult.userId))
    .groupBy(people.id, people.name, people.avatarColor, people.createdAt)
    .all()
    .map((r) => ({
      ...r,
      name: decryptField(r.name),
      income: Number(r.income),
      expense: Number(r.expense),
      total: Number(r.income) - Number(r.expense),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));

  return NextResponse.json({ items: rows });
}

export async function POST(req: Request) {
  const authResult = await requireUser(req);
  if ("error" in authResult) return authResult.error;

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid data" }, { status: 400 });
  }

  const row = {
    id: parsed.data.id || nanoid(),
    userId: authResult.userId,
    name: encName(parsed.data.name),
    avatarColor: parsed.data.avatarColor || randomAvatarColor(),
    createdAt: nowISO(),
  };

  const existing = db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.id, row.id), eq(people.userId, authResult.userId)))
    .get();
  if (existing) {
    const existingRow = db.select().from(people).where(eq(people.id, row.id)).get();
    return NextResponse.json(
      existingRow ? { ...existingRow, name: decryptField(existingRow.name) } : existingRow,
      { status: 200 }
    );
  }

  db.insert(people).values(row).run();
  return NextResponse.json({ ...row, name: parsed.data.name.trim() }, { status: 201 });
}
