"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { cn } from "./ui";

const ITEMS: { href: string; label: string; icon: string }[] = [
  { href: "/dashboard", label: "לוח בקרה", icon: "◧" },
  { href: "/scholarships", label: "מלגות", icon: "★" },
  { href: "/applications", label: "הבקשות שלי", icon: "✎" },
  { href: "/missing", label: "מידע חסר", icon: "!" },
  { href: "/profile", label: "הפרופיל שלי", icon: "☺" },
  { href: "/documents", label: "מסמכים", icon: "▤" },
  { href: "/notifications", label: "התראות", icon: "◔" },
  { href: "/assistant", label: "עוזר אישי", icon: "✦" },
  { href: "/studies", label: "ניסויים בתשלום", icon: "⚗" },
  { href: "/discovery", label: "איתור מלגות", icon: "⌕" },
  { href: "/settings", label: "הגדרות", icon: "⚙" },
];

export function NavLinks({ unread, missing, studies = false }: { unread: number; missing: number; studies?: boolean }) {
  const path = usePathname();
  const ref = useRef<HTMLElement>(null);
  // The phone menu is a <details>; close it once the new page is shown.
  useEffect(() => {
    const d = ref.current?.closest("details");
    if (d) d.open = false;
  }, [path]);
  return (
    <nav ref={ref} className="flex flex-col gap-1">
      {ITEMS.filter((i) => studies || i.href !== "/studies").map((i) => {
        const active = path === i.href || path.startsWith(`${i.href}/`);
        const count = i.href === "/notifications" ? unread : i.href === "/missing" ? missing : 0;
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-100",
            )}
          >
            <span aria-hidden className="w-5 text-center text-base">
              {i.icon}
            </span>
            <span className="flex-1">{i.label}</span>
            {count > 0 && <span className="rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold text-white">{count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
