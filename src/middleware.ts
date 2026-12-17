import { NextRequest, NextResponse } from "next/server";
import NextAuth from "next-auth";
import createMiddleware from "next-intl/middleware";
import { authConfig } from "@/lib/auth.config";
import { defaultLocale, localePrefixPattern } from "@/i18n/locales";
import { routing } from "@/i18n/routing";
import { applySecurityHeaders, originAllowed } from "@/lib/security/headers";
import { hitLimit } from "@/lib/security/rateLimit";

const { auth } = NextAuth(authConfig);
const intlMiddleware = createMiddleware(routing);

const publicPaths = ["/login"];
const publicApi = ["/api/auth"];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";

  if (pathname.startsWith("/api")) {
    const limited = hitLimit(`mw:${ip}`, 240, 60_000);
    if (!limited.ok) {
      return applySecurityHeaders(
        NextResponse.json(
          { error: "Too many requests" },
          { status: 429, headers: { "Retry-After": String(limited.retryAfter) } }
        )
      );
    }

    const isPublicApi = publicApi.some(
      (p) => pathname === p || pathname.startsWith(`${p}/`)
    );
    if (!isPublicApi && !req.auth?.user?.id) {
      return applySecurityHeaders(
        NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      );
    }
    if (!originAllowed(req)) {
      return applySecurityHeaders(
        NextResponse.json({ error: "Forbidden" }, { status: 403 })
      );
    }
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "no-store");
    return applySecurityHeaders(res);
  }

  if (pathname.startsWith("/_next") || pathname.includes(".")) {
    return applySecurityHeaders(NextResponse.next());
  }

  const localeMatch = pathname.match(localePrefixPattern);
  const locale = localeMatch?.[1] ?? defaultLocale;
  const stripped = pathname.replace(/^\/(uz-Latn|ru|uz|ky|en)/, "") || "/";
  const isPublic = publicPaths.some(
    (p) => stripped === p || stripped.startsWith(`${p}/`)
  );

  const isLoggedIn = !!req.auth?.user?.id;

  if (!isLoggedIn && !isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = `/${locale}/login`;
    return applySecurityHeaders(NextResponse.redirect(url));
  }

  if (isLoggedIn && isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = `/${locale}`;
    return applySecurityHeaders(NextResponse.redirect(url));
  }

  return applySecurityHeaders(
    intlMiddleware(req as unknown as NextRequest) as NextResponse
  );
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons|sw.js|workbox|manifest.webmanifest).*)",
  ],
};
