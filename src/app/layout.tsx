import type { Metadata, Viewport } from "next";
import "@fontsource/heebo/300.css";
import "@fontsource/heebo/400.css";
import "@fontsource/heebo/500.css";
import "@fontsource/heebo/700.css";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/pwa";
import { AppFreshness } from "@/components/app-freshness";

export const metadata: Metadata = {
  title: "מלגות — איתור והגשה חכמה של מלגות",
  description: "מערכת אישית לאיתור מלגות, בדיקת זכאות והגשת בקשות אוטומטית לסטודנטים בישראל",
  applicationName: "מלגות",
  appleWebApp: { capable: true, title: "מלגות", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#2554eb" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body className="min-h-screen">
        {children}
        <ServiceWorkerRegister />
        <AppFreshness />
      </body>
    </html>
  );
}
