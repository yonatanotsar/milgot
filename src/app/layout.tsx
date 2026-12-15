import type { Metadata, Viewport } from "next";
import "@fontsource/heebo/300.css";
import "@fontsource/heebo/400.css";
import "@fontsource/heebo/500.css";
import "@fontsource/heebo/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "מלגות — איתור והגשה חכמה של מלגות",
  description: "מערכת אישית לאיתור מלגות, בדיקת זכאות והגשת בקשות אוטומטית לסטודנטים בישראל",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#2554eb" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
