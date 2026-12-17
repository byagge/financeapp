import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { isAdminRole } from "@/lib/roles";
import { originAllowed } from "@/lib/security/headers";
import { hitLimit } from "@/lib/security/rateLimit";

export async function requireUser(req?: Request) {
  if (req) {
    if (!originAllowed(req)) {
      return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    }
    const limited = hitLimit(
      `api:${req.headers.get("x-forwarded-for") || "local"}`,
      180,
      60_000
    );
    if (!limited.ok) {
      return {
        error: NextResponse.json(
          { error: "Too many requests" },
          { status: 429, headers: { "Retry-After": String(limited.retryAfter) } }
        ),
      };
    }
  }

  const session = await auth();
  if (!session?.user?.id) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const row = db
    .select({
      id: users.id,
      role: users.role,
      sessionVersion: users.sessionVersion,
    })
    .from(users)
    .where(eq(users.id, session.user.id))
    .get();

  if (!row) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const tokenVersion = session.user.sessionVersion || "1";
  if (String(row.sessionVersion || "1") !== String(tokenVersion)) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  return {
    userId: row.id,
    session,
    role: row.role || "user",
  };
}

export async function requireAdmin(req?: Request) {
  const result = await requireUser(req);
  if ("error" in result) return result;
  if (!isAdminRole(result.role)) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return result;
}
