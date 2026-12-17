import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/api";
import { nowISO } from "@/lib/utils";

export async function POST(req: Request) {
  const authResult = await requireUser(req);
  if ("error" in authResult) return authResult.error;

  db.update(users)
    .set({ lastOnlineAt: nowISO() })
    .where(eq(users.id, authResult.userId))
    .run();

  return NextResponse.json({ ok: true });
}
