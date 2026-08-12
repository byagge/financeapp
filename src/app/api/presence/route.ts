import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/api";
import { nowISO } from "@/lib/utils";

export async function POST() {
  const authResult = await requireUser();
  if ("error" in authResult) return authResult.error;

  db.update(users)
    .set({ lastOnlineAt: nowISO() })
    .where(eq(users.id, authResult.userId))
    .run();

  return NextResponse.json({ ok: true });
}
