import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md p-10 text-center">
      <h1 className="text-2xl font-bold">הדף לא נמצא</h1>
      <p className="mt-2 text-slate-600">ייתכן שהקישור שגוי או שהפריט נמחק.</p>
      <Link href="/dashboard" className="mt-4 inline-block text-brand-700 underline">
        חזרה ללוח הבקרה
      </Link>
    </main>
  );
}
