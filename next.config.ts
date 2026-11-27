import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import withPWAInit from "@ducanh2912/next-pwa";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/** Bumped on each production build so clients drop stale Workbox caches. */
const APP_BUILD =
  process.env.NEXT_PUBLIC_APP_BUILD ||
  process.env.SOURCE_DATE_EPOCH ||
  Date.now().toString(36);

const SHELL_ROUTES = [
  "/ru",
  "/ru/history",
  "/ru/people",
  "/ru/analytics",
  "/ru/more",
  "/ru/settings",
  "/ru/balances",
  "/ru/transactions/new",
  "/ru/login",
  "/en",
  "/uz",
  "/uz-Latn",
  "/ky",
];

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  fallbacks: {
    // Last resort HTML when a navigation is not in any cache.
    document: "/ru",
  },
  extendDefaultRuntimeCaching: true,
  workboxOptions: {
    skipWaiting: true,
    clientsClaim: true,
    cleanupOutdatedCaches: true,
    cacheId: `finance-${APP_BUILD}`,
    // Warm these URLs into precache so cold start works offline.
    additionalManifestEntries: SHELL_ROUTES.map((url) => ({
      url,
      revision: APP_BUILD,
    })),
    runtimeCaching: [
      {
        urlPattern: /\/api\/auth\/session$/i,
        handler: "NetworkFirst",
        options: {
          cacheName: "finance-auth-session",
          networkTimeoutSeconds: 3,
          expiration: {
            maxEntries: 4,
            maxAgeSeconds: 60 * 60 * 24 * 30,
          },
        },
      },
      {
        urlPattern: /\/api\/(exchange-rates|weather)(\?.*)?$/i,
        handler: "NetworkFirst",
        options: {
          cacheName: "finance-public-apis",
          networkTimeoutSeconds: 8,
          expiration: {
            maxEntries: 48,
            maxAgeSeconds: 60 * 60 * 24 * 7,
          },
        },
      },
      {
        // Prefer cached app documents quickly when the network is gone.
        urlPattern: ({ request, sameOrigin }) =>
          sameOrigin && request.mode === "navigate",
        handler: "NetworkFirst",
        options: {
          cacheName: "finance-navigations",
          networkTimeoutSeconds: 3,
          expiration: {
            maxEntries: 64,
            maxAgeSeconds: 60 * 60 * 24 * 30,
          },
        },
      },
    ],
  },
});

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  env: {
    NEXT_PUBLIC_APP_BUILD: APP_BUILD,
  },
};

export default withPWA(withNextIntl(nextConfig));
