import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import {
  ThemeProvider,
  themeInitScript,
} from "@/components/providers/ThemeProvider";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin", "cyrillic"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

/** Runs before React — drops broken SW/caches after server migrate/redeploy. */
const swBootstrapScript = `
(function(){
  try {
    var BUILD = ${JSON.stringify(
      process.env.NEXT_PUBLIC_APP_BUILD || "dev"
    )};
    var KEY = "finance-app-build";
    var MIGRATE = "finance-sw-migrate-2026-08";
    var prev = localStorage.getItem(KEY);
    var needNuke =
      (prev && prev !== BUILD) ||
      !localStorage.getItem(MIGRATE);

    function finish(ok) {
      try {
        localStorage.setItem(KEY, BUILD);
        localStorage.setItem(MIGRATE, "1");
      } catch (e) {}
      if (ok) location.reload();
    }

    // Offline cold start: never unregister SW — that would brick the app
    // until the network comes back.
    if (needNuke && "serviceWorker" in navigator) {
      if (typeof navigator.onLine === "boolean" && !navigator.onLine) {
        return;
      }
      navigator.serviceWorker.getRegistrations().then(function(regs){
        return Promise.all(regs.map(function(r){ return r.unregister(); }));
      }).then(function(){
        if (!window.caches) return;
        return caches.keys().then(function(keys){
          return Promise.all(keys.map(function(k){ return caches.delete(k); }));
        });
      }).then(function(){
        finish(true);
      }).catch(function(){
        finish(false);
      });
      return;
    }
    localStorage.setItem(KEY, BUILD);
    localStorage.setItem(MIGRATE, "1");
  } catch (e) {}
})();
`;

export const metadata: Metadata = {
  title: "Финансы",
  description: "Финансовый учёт — приход, расход, итоги",
  applicationName: "Финансы",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Финансы",
  },
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
  },
  manifest: "/manifest.webmanifest",
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-status-bar-style": "black-translucent",
    "apple-mobile-web-app-title": "Финансы",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      {
        url: "/icons/apple-touch-icon-152.png",
        sizes: "152x152",
        type: "image/png",
      },
      {
        url: "/icons/apple-touch-icon-167.png",
        sizes: "167x167",
        type: "image/png",
      },
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
    shortcut: [{ url: "/icons/icon-192.png", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#16A34A" },
    { media: "(prefers-color-scheme: dark)", color: "#14532D" },
  ],
  interactiveWidget: "resizes-content",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru" data-theme="light" suppressHydrationWarning>
      <head>
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link
          rel="apple-touch-icon"
          sizes="180x180"
          href="/icons/apple-touch-icon.png"
        />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
        <meta name="apple-mobile-web-app-title" content="Финансы" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="format-detection" content="telephone=no" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: swBootstrapScript }} />
      </head>
      <body className={`${manrope.variable} antialiased bg-background text-foreground`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
