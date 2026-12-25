import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { unreadCount } from "@/lib/notifications";
import { NavLinks } from "@/components/nav";
import { logoutAction } from "@/app/actions";
import { db } from "@/lib/db";
import { applications } from "@/lib/db/schema";
import { PRE_SUBMISSION, aggregateMissing } from "@/lib/applications/compute";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [unread, apps] = await Promise.all([
    unreadCount(user.id),
    db.select().from(applications).where(and(eq(applications.userId, user.id), inArray(applications.status, PRE_SUBMISSION))),
  ]);
  const missing = aggregateMissing(apps.map((a) => ({ id: a.id, scholarshipName: "", missing: a.missing }))).length;
  const sidebar = (
    <>
      <NavLinks unread={unread} missing={missing} studies={user.showPaidStudies} />
      <div className="mt-6 border-t border-slate-200 pt-4 text-sm">
        <p className="truncate px-3 text-slate-600">{user.displayName || user.email}</p>
        <form action={logoutAction}>
          <button className="mt-2 w-full rounded-lg px-3 py-2 text-right text-slate-600 hover:bg-slate-100">התנתקות</button>
        </form>
      </div>
    </>
  );
  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-64 shrink-0 border-l border-slate-200 bg-white p-4 lg:block">
        <Link href="/dashboard" className="mb-6 flex items-center gap-2 px-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-lg font-bold text-white">מ</span>
          <span className="text-lg font-bold">מלגות</span>
        </Link>
        {sidebar}
      </aside>
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white lg:hidden">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between p-3">
            <span className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 font-bold text-white">מ</span>
              <span className="font-bold">מלגות</span>
            </span>
            <span className="flex items-center gap-2 text-sm text-slate-600">
              {unread > 0 && <span className="rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold text-white">{unread}</span>}
              <span aria-label="תפריט" className="text-2xl leading-none">☰</span>
            </span>
          </summary>
          <div className="max-h-[80vh] overflow-y-auto border-t border-slate-100 p-3">{sidebar}</div>
        </details>
      </header>
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
