import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "מלגות — איתור והגשה חכמה של מלגות",
    short_name: "מלגות",
    description: "איתור מלגות, בדיקת זכאות והגשת בקשות לסטודנטים בישראל",
    lang: "he",
    dir: "rtl",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f8fafc",
    theme_color: "#2554eb",
    categories: ["education", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "מלגות מתאימות", url: "/scholarships", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "הבקשות שלי", url: "/applications", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "מידע חסר", url: "/missing", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
