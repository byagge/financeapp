import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { people } from "@/db/schema";
import { requireUser } from "@/lib/api";
import { decryptField } from "@/lib/security/crypto";
import { encName } from "@/lib/secureData";

const schema = z.object({
  name: z.string().min(1).max(100).optional(),
  avatarColor: z.string().optional(),
});

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const authResult = await requireUser(req);
  if ("error" in authResult) return authResult.error;
  const { id } = await ctx.params;

  const existing = db
    .select()
    .from(people)
    .where(and(eq(people.id, id), eq(people.userId, authResult.userId)))
    .get();
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid data" }, { status: 400 });
  }

  const patch = { ...parsed.data };
  if (patch.name) patch.name = encName(patch.name);

  db.update(people)
    .set(patch)
    .where(and(eq(people.id, id), eq(people.userId, authResult.userId)))
    .run();

  const updated = db.select().from(people).where(eq(people.id, id)).get();
  return NextResponse.json(
    updated ? { ...updated, name: decryptField(updated.name) } : updated
  );
}

export async function DELETE(req: Request, ctx: Ctx) {
  const authResult = await requireUser(req);
  if ("error" in authResult) return authResult.error;
  const { id } = await ctx.params;

  const existing = db
    .select()
    .from(people)
    .where(and(eq(people.id, id), eq(people.userId, authResult.userId)))
    .get();
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  db.delete(people)
    .where(and(eq(people.id, id), eq(people.userId, authResult.userId)))
    .run();

  return NextResponse.json({ ok: true });
}
