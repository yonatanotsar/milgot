"use client";
import { useEffect } from "react";
import { reloadIfOutdated } from "@/components/app-freshness";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // The most common cause: a new version was published while the app was open. Then a reload fixes it by itself.
    void reloadIfOutdated();
    // Report to the server log (no personal data) so the problem can be found and fixed.
    fetch("/api/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: error.message, digest: error.digest, path: window.location.pathname }),
    }).catch(() => undefined);
  }, [error]);
  return (
    <main className="mx-auto max-w-md p-10 text-center">
      <h1 className="text-2xl font-bold">אירעה שגיאה</h1>
      <p className="mt-2 text-slate-600">משהו השתבש בטעינת הדף. הנתונים שלך שמורים.</p>
      <p className="mt-2 text-sm text-slate-500">אם האפליקציה הייתה פתוחה זמן רב, ייתכן שיצאה בינתיים גרסה חדשה — טעינה מחדש של הדף תפתור זאת.</p>
      <div className="mt-4 flex justify-center gap-2">
        <button onClick={() => window.location.reload()} className="rounded-lg bg-brand-600 px-4 py-2 text-white">
          טעינה מחדש
        </button>
        <button onClick={reset} className="rounded-lg border border-slate-300 px-4 py-2">
          נסו שוב
        </button>
      </div>
    </main>
  );
}
