"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-md p-10 text-center">
      <h1 className="text-2xl font-bold">אירעה שגיאה</h1>
      <p className="mt-2 text-slate-600">משהו השתבש בטעינת הדף. הנתונים שלך שמורים.</p>
      <button onClick={reset} className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-white">
        נסו שוב
      </button>
    </main>
  );
}
