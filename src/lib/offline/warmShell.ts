/** Prefetch main app routes so cold start works without network. */
export async function warmAppShell(locale: string) {
  if (typeof window === "undefined") return;
  const paths = [
    `/${locale}`,
    `/${locale}/history`,
    `/${locale}/people`,
    `/${locale}/analytics`,
    `/${locale}/more`,
    `/${locale}/settings`,
    `/${locale}/balances`,
    `/${locale}/transactions/new`,
    "/manifest.webmanifest",
  ];

  await Promise.all(
    paths.map(async (path) => {
      try {
        await fetch(path, { credentials: "same-origin" });
      } catch {
        /* ignore */
      }
    })
  );
}
